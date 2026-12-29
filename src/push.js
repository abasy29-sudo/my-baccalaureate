'use strict';
/* Web Push: one VAPID key pair per installation, kept on the data volume so subscriptions
   stay valid across restarts. Sends go only to the account's own devices. */
const fs = require('fs');
const path = require('path');
const { config } = require('./config');
const { db, now } = require('./db');

let webpush = null;
let vapid = null;
let ready = false;

function keyPath() { return path.join(config.dataDir, 'vapid.json'); }

function loadKeys() {
  try {
    if (fs.existsSync(keyPath())) {
      const k = JSON.parse(fs.readFileSync(keyPath(), 'utf8'));
      if (k && k.publicKey && k.privateKey) return k;
    }
  } catch (e) { /* regenerate below */ }
  return null;
}

function init() {
  if (ready) return ready;
  try {
    webpush = require('web-push');
  } catch (e) {
    console.warn('push: web-push is not installed, notifications stay off');
    return false;
  }
  vapid = loadKeys();
  if (!vapid) {
    vapid = webpush.generateVAPIDKeys();
    try { fs.writeFileSync(keyPath(), JSON.stringify(vapid), { mode: 0o600 }); } catch (e) { console.warn('push: could not save keys', e.message); }
  }
  const subject = 'mailto:' + (config.adminEmail || 'admin@example.com');
  webpush.setVapidDetails(subject, vapid.publicKey, vapid.privateKey);
  ready = true;
  return true;
}

function publicKey() {
  return init() ? vapid.publicKey : '';
}

function saveSub(userId, sub, ua) {
  const endpoint = String((sub && sub.endpoint) || '').trim();
  const keys = (sub && sub.keys) || {};
  if (!endpoint || !keys.p256dh || !keys.auth) return false;
  db.prepare(`INSERT INTO push_subs(user_id, endpoint, p256dh, auth, ua, created_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, fails = 0`)
    .run(userId, endpoint, String(keys.p256dh), String(keys.auth), String(ua || '').slice(0, 200), now());
  return true;
}

function removeSub(endpoint) {
  db.prepare('DELETE FROM push_subs WHERE endpoint = ?').run(String(endpoint || ''));
}

function subsFor(userId) {
  return db.prepare('SELECT * FROM push_subs WHERE user_id = ?').all(userId);
}

/* payload: { title, body, url, tag, requireInteraction } */
async function send(userId, payload) {
  if (!init()) return { sent: 0, failed: 0 };
  const subs = subsFor(userId);
  let sent = 0, failed = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600, urgency: 'normal' });
      sent += 1;
      db.prepare('UPDATE push_subs SET fails = 0 WHERE id = ?').run(s.id);
    } catch (err) {
      failed += 1;
      const code = err && err.statusCode;
      if (code === 404 || code === 410) removeSub(s.endpoint);
      else db.prepare('UPDATE push_subs SET fails = fails + 1 WHERE id = ?').run(s.id);
    }
  }
  return { sent, failed };
}

module.exports = { init, publicKey, saveSub, removeSub, subsFor, send };
