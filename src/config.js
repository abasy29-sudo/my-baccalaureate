'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function loadEnv() {
  const p = path.join(ROOT, '.env');
  if (!fs.existsSync(p)) return;
  for (const raw of fs.readFileSync(p, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^([A-Za-z0-9_]+)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
loadEnv();

const port = Number(process.env.PORT || 3000);

const config = {
  root: ROOT,
  port,
  dataDir: process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data'),
  publicDir: path.join(ROOT, 'public'),
  adminEmail: (process.env.ADMIN_EMAIL || '').trim(),
  googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  googleClientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  publicUrl: (process.env.PUBLIC_URL || `http://localhost:${port}`).replace(/\/$/, ''),
  aiApiKey: (process.env.GEMINI_API_KEY || process.env.AI_API_KEY || '').trim(),
  aiBaseUrl: (process.env.AI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').trim(),
  aiModel: (process.env.AI_MODEL || 'gemini-flash-latest').trim(),
  maxUploadBytes: Number(process.env.MAX_UPLOAD_MB || 200) * 1024 * 1024,
  sessionDays: 30,
  siteVersion: '1.0.0',
  telegramBotsEnabled: process.env.TELEGRAM_BOTS_ENABLED === 'true',
};

config.uploadsDir = path.join(config.dataDir, 'uploads');

/* Asset URLs carry this, so a deploy that changes the CSS or JS is fetched fresh instead of
   being served from a browser cache. It changes whenever app.css changes on disk. */
config.assetVersion = (() => {
  /* the newest change among the css and the browser scripts, so a changed script is
     fetched fresh instead of coming from a browser cache */
  try {
    let newest = fs.statSync(path.join(config.publicDir, 'css/app.css')).mtimeMs;
    const jsDir = path.join(config.publicDir, 'js');
    for (const f of fs.readdirSync(jsDir)) {
      if (!f.endsWith('.js')) continue;
      const m = fs.statSync(path.join(jsDir, f)).mtimeMs;
      if (m > newest) newest = m;
    }
    return `${config.siteVersion}.${Math.round(newest / 1000).toString(36)}`;
  } catch (err) {
    return config.siteVersion;
  }
})();

/** True only when ADMIN_EMAIL is a real address (not the Arabic placeholder). */
function isAdminEmail(email) {
  const a = config.adminEmail.toLowerCase();
  if (!a || !a.includes('@') || /[^\x00-\x7f]/.test(a)) return false;
  return String(email || '').trim().toLowerCase() === a;
}

config.googleEnabled = Boolean(config.googleClientId && config.googleClientSecret);
config.aiEnabled = Boolean(config.aiApiKey && config.aiBaseUrl && config.aiModel);
config.adminConfigured = isAdminEmail(config.adminEmail) || (config.adminEmail.includes('@') && !/[^\x00-\x7f]/.test(config.adminEmail));

module.exports = { config, isAdminEmail };
