'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { db, now } = require('./db');
const { config } = require('./config');

const COOKIE = 'mb_sid';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored) return false;
  const [scheme, salt, hash] = String(stored).split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const test = crypto.scryptSync(String(password), salt, 64).toString('hex');
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(test, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createSession(userId, userAgent) {
  const token = crypto.randomBytes(32).toString('hex');
  const created = new Date();
  const expires = new Date(created.getTime() + config.sessionDays * 86400 * 1000);
  db.prepare('INSERT INTO sessions(token, user_id, created_at, expires_at, user_agent) VALUES(?,?,?,?,?)')
    .run(token, userId, created.toISOString(), expires.toISOString(), String(userAgent || '').slice(0, 300));
  return { token, expires };
}

function destroySession(token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie;
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function userFromRequest(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE];
  if (!token) return { user: null, token: null, cookies };
  const row = db.prepare(`
    SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?
  `).get(token);
  if (!row) return { user: null, token: null, cookies };
  if (new Date(row.expires_at).getTime() < Date.now()) {
    destroySession(token);
    return { user: null, token: null, cookies };
  }
  if (row.blocked) return { user: null, token: null, cookies, blocked: true };
  const { expires_at, password_hash, google_sub, ...user } = row;
  return { user, token, cookies };
}

function sessionCookie(token, expires) {
  const bits = [
    `${COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Expires=${expires.toUTCString()}`,
  ];
  if (config.publicUrl.startsWith('https://')) bits.push('Secure');
  return bits.join('; ');
}
function clearCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

function touchUser(userId) {
  db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(now(), userId);
}

function audit(actor, action, detail) {
  db.prepare('INSERT INTO audit_log(actor_id, actor_email, action, detail, created_at) VALUES(?,?,?,?,?)')
    .run(actor ? actor.id : null, actor ? actor.email : null, action, String(detail || '').slice(0, 500), now());
}

/* ── recovery code ────────────────────────────────────────────────
   A short code that works as a second door into the account. Only an
   HMAC of it is stored, keyed with a server-side secret, so the database
   alone never reveals a code. */
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; /* no I, O, 0, 1 */
const RECOVERY_LENGTH = 12;
const RECOVERY_COOKIE = 'mb_newcode';

let cachedPepper = null;
function recoveryPepper() {
  if (cachedPepper) return cachedPepper;
  const fromEnv = (process.env.RECOVERY_PEPPER || '').trim();
  if (fromEnv) { cachedPepper = fromEnv; return cachedPepper; }
  const file = path.join(config.dataDir, 'recovery.pepper');
  try {
    if (fs.existsSync(file)) {
      const stored = fs.readFileSync(file, 'utf8').trim();
      if (stored) { cachedPepper = stored; return cachedPepper; }
    }
    const secret = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(file, secret, { mode: 0o600 });
    cachedPepper = secret;
    return cachedPepper;
  } catch (err) {
    console.error('recovery pepper could not be read or written:', err.message);
    cachedPepper = 'my-baccalaureate-fallback-pepper';
    return cachedPepper;
  }
}

function normalizeRecoveryCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
function formatRecoveryCode(raw) {
  return normalizeRecoveryCode(raw).replace(/(.{4})(?=.)/g, '$1-');
}
function generateRecoveryCode() {
  const bytes = crypto.randomBytes(RECOVERY_LENGTH);
  let out = '';
  for (let i = 0; i < RECOVERY_LENGTH; i += 1) out += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
  return formatRecoveryCode(out);
}
function hashRecoveryCode(code) {
  const normalized = normalizeRecoveryCode(code);
  if (normalized.length !== RECOVERY_LENGTH) return null;
  return crypto.createHmac('sha256', recoveryPepper()).update(normalized).digest('hex');
}
/** Makes a new code for the user and returns the plaintext exactly once. */
function issueRecoveryCode(userId) {
  const code = generateRecoveryCode();
  db.prepare('UPDATE users SET recovery_hash = ?, recovery_at = ? WHERE id = ?').run(hashRecoveryCode(code), now(), userId);
  return code;
}
function userByRecoveryCode(code) {
  const hash = hashRecoveryCode(code);
  if (!hash) return null;
  const row = db.prepare('SELECT * FROM users WHERE recovery_hash = ?').get(hash);
  if (!row) return null;
  const stored = Buffer.from(String(row.recovery_hash), 'hex');
  const given = Buffer.from(hash, 'hex');
  if (stored.length !== given.length || !crypto.timingSafeEqual(stored, given)) return null;
  return row;
}
/** Short-lived cookie that carries a freshly made code to the one page that shows it. */
function recoveryCookie(code) {
  const bits = [`${RECOVERY_COOKIE}=${code}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=600'];
  if (config.publicUrl.startsWith('https://')) bits.push('Secure');
  return bits.join('; ');
}
const clearRecoveryCookie = `${RECOVERY_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

module.exports = {
  hashPassword, verifyPassword, createSession, destroySession, parseCookies,
  userFromRequest, sessionCookie, clearCookie, touchUser, audit, COOKIE,
  generateRecoveryCode, issueRecoveryCode, userByRecoveryCode, formatRecoveryCode,
  recoveryCookie, clearRecoveryCookie, RECOVERY_COOKIE,
};
