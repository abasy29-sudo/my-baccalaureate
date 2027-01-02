'use strict';
/* ── بوت «Files zone pdf» — أدوات ملفات ────────────────────────────────
   دمج PDF، تقسيم (نطاق صفحات أو صفحة صفحة)، ضغط، صور ← PDF، PDF ← صور،
   تدوير الصفحات، وإعادة تسمية الملف الناتج.

   مفيش أي dependency: https المدمج في Node بس + أدوات النظام
   (qpdf / ghostscript / poppler-utils / imagemagick).
   بيشتغل بالـlong polling جوه نفس عملية المنصة، فمش محتاج دومين ولا webhook.
   لو التوكن مش موجود أو حصل خطأ، بيتقفل بهدوء والموقع بيفضل شغال عادي. */

const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const zlib = require('zlib');
const { spawn } = require('child_process');

const TOKEN = String(process.env.FILES_BOT_TOKEN || '').trim();
const MAX_IN = 20 * 1024 * 1024;        /* حد تيليجرام للاستقبال */
const MAX_OUT = 45 * 1024 * 1024;       /* أقل من حد الإرسال بـ50 ميجا */
const MAX_IMG_PAGES = 60;               /* حد صفحات التحويل لصور */
const ROOT = path.join(os.tmpdir(), 'filesbot');
const JOB_TIMEOUT = 180000;
const YT_MAX_DUR = 30 * 60;            /* أقصى مدة فيديو بالثواني */
const YT_MAX_SIZE = 45 * 1024 * 1024;  /* أقصى حجم نازّل */
const YT_COOLDOWN = 120000;            /* دقيقتين بين كل تحميل والتاني لنفس المستخدم */
const URL_RE = /(https?:\/\/[^\s<>"']+)/i;
const dlCooldown = new Map(); /* userId -> آخر وقت تحميل */

const SESSION_IDLE = 45 * 60 * 1000;    /* جلسة الملفات بتتقفل بعد ٤٥ دقيقة */

const MIME = { '.pdf': 'application/pdf', '.zip': 'application/zip', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' };

/* ── شرط الاشتراك في قناة التحديثات ──────────────────────────────── */
const CHANNEL = '@FilesZoneUpdates';
const CHANNEL_URL = 'https://t.me/FilesZoneUpdates';
const subCache = new Map(); /* userId -> { ok, at } */

async function isSubscribed(userId) {
  const key = String(userId);
  const c = subCache.get(key);
  if (c && Date.now() - c.at < 10 * 60 * 1000) return c.ok;
  try {
    const r = await apiCall('getChatMember', { chat_id: CHANNEL, user_id: userId }, 15000);
    const st = String((r && r.status) || '');
    const ok = ['creator', 'administrator', 'member'].indexOf(st) >= 0;
    subCache.set(key, { ok: ok, at: Date.now() });
    return ok;
  } catch (e) {
    /* لو الفحص نفسه فشل منقفلش البوت في وش الناس */
    console.log('[filesbot] subcheck err: ' + ((e && e.message) || e));
    return true;
  }
}

function gateText() {
  return '<b>قناة تحديثات بوت Files Zone 📣</b>\n\nقناة تحديثات بوت Files Zone: كل جديد في البوت من أدوات وميزات، أول بأول.\n\nاشترك الأول وبعدين دوس «تحققت ✅».';
}

function gateKb() {
  return kb([[{ text: '📣 اشترك في القناة', url: CHANNEL_URL }], btn('✅ تحققت', 'CHK')]);
}

/* ── أدوات صغيرة ──────────────────────────────────────────────────── */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const mb = (n) => (Number(n || 0) / 1048576).toFixed(2) + ' ميجا';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function safeName(name, fallback) {
  let s = String(name || '').trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').slice(0, 90);
  if (!s) s = fallback || 'file';
  return s;
}
function extOf(name) { return String(path.extname(String(name || '')) || '').toLowerCase(); }
function humanErr(e) { return String((e && e.message) || e || 'خطأ غير معروف').slice(0, 300); }

/* ── تشغيل أدوات النظام ───────────────────────────────────────────── */
function run(cmd, args, opts) {
  const o = opts || {};
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(cmd, args, { cwd: o.cwd || ROOT }); } catch (e) { return reject(e); }
    let err = '';
    let out = '';
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch (e) {} reject(new Error(cmd + ' خد وقت أطول من اللازم')); }, o.timeout || JOB_TIMEOUT);
    child.stdout.on('data', (c) => { if (out.length < 200000) out += c.toString(); });
    child.stderr.on('data', (c) => { if (err.length < 200000) err += c.toString(); });
    child.on('error', (e) => { clearTimeout(timer); reject(e && e.code === 'ENOENT' ? new Error('الأداة ' + cmd + ' مش متاحة على السيرفر') : e); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) return resolve({ out, err });
      const e = new Error((err || out || (cmd + ' فشل')).trim().split('\n').slice(-2).join(' '));
      e.code = code; e.stderr = err;
      reject(e);
    });
  });
}

/* ── تيليجرام ─────────────────────────────────────────────────────── */
function apiCall(method, payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    const body = Buffer.from(JSON.stringify(payload || {}));
    const req = https.request({
      hostname: 'api.telegram.org',
      path: '/bot' + TOKEN + '/' + method,
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': body.length },
      timeout: timeoutMs || 20000,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        let data = {};
        try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return reject(new Error('bad json from telegram')); }
        if (!data.ok) { const err = new Error((data.description || 'telegram error') + ' (' + method + ')'); err.code = data.error_code; return reject(err); }
        resolve(data.result);
      });
    });
    req.on('timeout', () => req.destroy(new Error('telegram timeout')));
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

/* تظبيط شكل الكيبورد: تيليجرام بيرفض أي صف مش object */
function fixMarkup(markup) {
  if (!markup || !Array.isArray(markup.inline_keyboard)) return markup;
  const rows = [];
  for (const row of markup.inline_keyboard) {
    const list = Array.isArray(row) ? row : [row];
    const flat = [];
    for (const b of list) { if (Array.isArray(b)) flat.push.apply(flat, b); else flat.push(b); }
    const ok = flat.filter((b) => b && typeof b === 'object' && !Array.isArray(b));
    if (ok.length) rows.push(ok);
  }
  return { inline_keyboard: rows };
}

function sendMessage(chatId, text, markup, extra) {
  const p = Object.assign({ chat_id: chatId, text: text, parse_mode: 'HTML', disable_web_page_preview: true }, extra || {});
  if (markup) p.reply_markup = fixMarkup(markup);
  return apiCall('sendMessage', p, 30000);
}

function sendDocument(chatId, filePath, caption, fileName) {
  return new Promise((resolve, reject) => {
    let stat;
    try { stat = fs.statSync(filePath); } catch (e) { return reject(new Error('الملف مش موجود على السيرفر')); }
    if (!stat.isFile() || stat.size === 0) return reject(new Error('الملف فاضي'));
    if (stat.size > MAX_OUT) { const e = new Error('الملف الناتج أكبر من ' + mb(MAX_OUT)); e.code = 'TOO_BIG'; e.size = stat.size; return reject(e); }

    const name = safeName(fileName || path.basename(filePath), 'file');
    const mime = MIME[extOf(name)] || 'application/octet-stream';
    const boundary = '----FilesZone' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    const field = (n, v) => Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="' + n + '"\r\n\r\n' + v + '\r\n', 'utf8');
    const head = Buffer.concat([
      field('chat_id', String(chatId)),
      field('caption', caption || ''),
      field('parse_mode', 'HTML'),
      Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="document"; filename="' + name.replace(/"/g, '') + '"\r\nContent-Type: ' + mime + '\r\n\r\n', 'utf8'),
    ]);
    const tail = Buffer.from('\r\n--' + boundary + '--\r\n', 'utf8');
    const total = head.length + stat.size + tail.length;

    const req = https.request({
      hostname: 'api.telegram.org',
      path: '/bot' + TOKEN + '/sendDocument',
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data; boundary=' + boundary, 'content-length': total },
      timeout: 240000,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        let data = {};
        try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return reject(new Error('bad json on upload')); }
        if (!data.ok) { const err = new Error(data.description || 'upload failed'); err.code = data.error_code; return reject(err); }
        resolve(data.result);
      });
    });
    req.on('timeout', () => req.destroy(new Error('رفع الملف خد وقت أطول من اللازم')));
    req.on('error', reject);
    req.write(head);
    const stream = fs.createReadStream(filePath);
    stream.on('error', (e) => { try { req.destroy(e); } catch (err) {} reject(e); });
    stream.pipe(req, { end: false });
    stream.on('end', () => { req.write(tail); req.end(); });
  });
}

function sendVideo(chatId, filePath, caption) {
  return new Promise((resolve, reject) => {
    let stat;
    try { stat = fs.statSync(filePath); } catch (e) { return reject(new Error('الملف مش موجود')); }
    if (stat.size > MAX_OUT) { const e = new Error('الفيديو أكبر من حد الإرسال'); e.code = 'TOO_BIG'; return reject(e); }
    const boundary = '----FilesZoneV' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    const field = (n, v) => Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="' + n + '"\r\n\r\n' + v + '\r\n', 'utf8');
    const head = Buffer.concat([
      field('chat_id', String(chatId)),
      field('caption', caption || ''),
      field('parse_mode', 'HTML'),
      field('supports_streaming', 'true'),
      Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="video"; filename="' + path.basename(filePath).replace(/"/g, '') + '"\r\nContent-Type: video/mp4\r\n\r\n', 'utf8'),
    ]);
    const tail = Buffer.from('\r\n--' + boundary + '--\r\n', 'utf8');
    const total = head.length + stat.size + tail.length;
    const req = https.request({
      hostname: 'api.telegram.org',
      path: '/bot' + TOKEN + '/sendVideo',
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data; boundary=' + boundary, 'content-length': total },
      timeout: 300000,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        let data = {};
        try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return reject(new Error('bad json on video upload')); }
        if (!data.ok) { const err = new Error(data.description || 'video upload failed'); err.code = data.error_code; return reject(err); }
        resolve(data.result);
      });
    });
    req.on('timeout', () => req.destroy(new Error('رفع الفيديو خد وقت أطول من اللازم')));
    req.on('error', reject);
    req.write(head);
    const stream = fs.createReadStream(filePath);
    stream.on('error', (e) => { try { req.destroy(e); } catch (err) {} reject(e); });
    stream.pipe(req, { end: false });
    stream.on('end', () => { req.write(tail); req.end(); });
  });
}

function ytErrorText(stderr) {
  const t = String(stderr || '');
  if (/DRM|digital rights/i.test(t)) return 'الفيديو محمي بـDRM — مش مدعوم ومش بنحاول نكسر الحماية.';
  if (/Sign in to confirm|not a bot|login required|logged-in|requires authentication|Private video|This video is unavailable|Video unavailable/i.test(t)) return 'الموقع طالب تسجيل دخول أو تحقق بشري، فمقدرتش أنزّله من السيرفر. جرّب لينك تاني أو نزّله من عندك.';
  if (/Unsupported URL|no video|No video formats|is not a valid URL/i.test(t)) return 'اللينك ده مش مدعوم أو مفيش فيديو فيه.';
  if (/maximum file size|File is larger than max-filesize/i.test(t)) return 'الفيديو أكبر من ٤٥ ميجا حتى في أقل جودة.';
  if (/match filter|does not pass filter|duration/i.test(t)) return 'الفيديو أطول من ٣٠ دقيقة — الحد المسموح.';
  if (/HTTP Error 4\d\d|Forbidden|not available in your country|geo/i.test(t)) return 'الموقع رفض التحميل (ممنوع أو محجوب جغرافيًا).';
  return 'التحميل فشل. اللينك ممكن يكون محتاج تسجيل دخول أو مش مدعوم.';
}

async function handleLink(chatId, userId, url) {
  const last = Number(dlCooldown.get(String(userId)) || 0);
  if (Date.now() - last < YT_COOLDOWN) {
    const left = Math.ceil((YT_COOLDOWN - (Date.now() - last)) / 1000);
    return sendMessage(chatId, '⏳ استنى ' + left + ' ثانية بين كل تحميل والتاني.');
  }
  dlCooldown.set(String(userId), Date.now());
  const s = sessionFor(chatId);
  const wait = await sendMessage(chatId, '⏳ بنزّل الفيديو...').catch(() => null);
  const outTpl = path.join(s.dir, 'v-' + uid() + '.%(ext)s');
  try {
    const maxB = String(YT_MAX_SIZE);
    /* ١) نقرا المدة الأول — عشان مننزّلش حاجة أطول من الحد */
    const meta = await run('yt-dlp', ['--no-playlist', '--no-warnings', '-O', '%(duration)s', '--', url], { timeout: 60000 });
    const dur = parseFloat(String(meta.out || '').trim());
    if (Number.isFinite(dur) && dur > YT_MAX_DUR) {
      throw new Error('الفيديو مدته ' + Math.round(dur / 60) + ' دقيقة — الحد ٣٠ دقيقة.');
    }
    /* ٢) التنزيل */
    const args = [
      '--no-playlist', '--no-warnings', '--no-progress', '--no-part',
      '-f', 'bv*[filesize<' + maxB + ']+ba/b[filesize<' + maxB + ']/bv*+ba/b',
      '--merge-output-format', 'mp4',
      '--max-filesize', maxB,
      '-o', outTpl, '--', url,
    ];
    await run('yt-dlp', args, { timeout: 300000 });
    const made = fs.readdirSync(s.dir).filter((f) => f.indexOf('v-') === 0 && f.indexOf('.part') < 0);
    if (!made.length) throw new Error('مفيش ملف نزل — اللينك غالبًا مش فيديو أو الموقع رفض التحميل.');
    const file = path.join(s.dir, made[made.length - 1]);
    const size = fs.statSync(file).size;
    if (size > MAX_OUT) throw new Error('الفيديو ' + mb(size) + ' — أكبر من حد الإرسال.');
    const cap = '🎬 فيديو (' + mb(size) + ')';
    try {
      await sendVideo(chatId, file, cap);
    } catch (e) {
      await sendDocument(chatId, file, cap, 'video.mp4');
    }
    try { fs.unlinkSync(file); } catch (e) {}
  } catch (e) {
    const msg = (e && e.stderr) ? ytErrorText(e.stderr) : humanErr(e);
    await sendMessage(chatId, '⚠️ ' + esc(msg)).catch(() => {});
  } finally {
    if (wait && wait.message_id) apiCall('deleteMessage', { chat_id: chatId, message_id: wait.message_id }).catch(() => {});
  }
}

function downloadFile(fileId, destPath) {
  return apiCall('getFile', { file_id: fileId }, 30000).then((info) => new Promise((resolve, reject) => {
    const url = 'https://api.telegram.org/file/bot' + TOKEN + '/' + info.file_path;
    const req = https.get(url, { timeout: 120000 }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('تنزيل الملف فشل (' + res.statusCode + ')')); }
      const ws = fs.createWriteStream(destPath);
      let size = 0;
      res.on('data', (c) => { size += c.length; if (size > MAX_IN + 1048576) { req.destroy(new Error('الملف أكبر من المسموح')); } });
      res.pipe(ws);
      ws.on('finish', () => resolve({ path: destPath, size: size }));
      ws.on('error', reject);
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('تنزيل الملف خد وقت أطول من اللازم')));
    req.on('error', reject);
  }));
}

/* ── الملفات والجلسات ─────────────────────────────────────────────── */
const sessions = new Map(); /* chatId -> { dir, files:[{name,size,path}], mode, at } */

function sessionFor(chatId) {
  let s = sessions.get(chatId);
  if (!s) { s = { dir: path.join(ROOT, 'c' + chatId + '-' + uid()), files: [], mode: null, at: Date.now() }; sessions.set(chatId, s); }
  s.at = Date.now();
  try { fs.mkdirSync(s.dir, { recursive: true }); } catch (e) {}
  return s;
}
function clearSession(chatId) {
  const s = sessions.get(chatId);
  sessions.delete(chatId);
  if (s && s.dir) { try { fs.rmSync(s.dir, { recursive: true, force: true }); } catch (e) {} }
}
function sweep() {
  const now = Date.now();
  for (const [id, s] of sessions) if (now - s.at > SESSION_IDLE) clearSession(id);
  try {
    for (const d of fs.readdirSync(ROOT)) {
      const p = path.join(ROOT, d);
      try { if (now - fs.statSync(p).mtimeMs > 2 * 3600 * 1000) fs.rmSync(p, { recursive: true, force: true }); } catch (e) {}
    }
  } catch (e) {}
}

/* ── عمليات الملفات ──────────────────────────────────────────────── */
async function pageCount(file) {
  try {
    const r = await run('qpdf', ['--show-npages', file]);
    const n = parseInt(String(r.out).trim(), 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch (e) { return 0; }
}

function parseRanges(spec, max) {
  const s = String(spec || '').replace(/\s+/g, '').replace(/[–—]/g, '-');
  if (!s || !/^[0-9,\-]+$/.test(s)) throw new Error('الصيغة غلط. مثال: 1-5,8,10-12');
  const parts = s.split(',').filter(Boolean);
  if (!parts.length) throw new Error('مفيش صفحات محددة');
  const out = [];
  for (const p of parts) {
    const m = p.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) throw new Error('الصيغة غلط عند: ' + p);
    const a = parseInt(m[1], 10);
    const b = m[2] ? parseInt(m[2], 10) : a;
    if (a < 1 || b < a) throw new Error('نطاق غلط: ' + p);
    if (max && b > max) throw new Error('الملف فيه ' + max + ' صفحة بس، وأنت طلبت ' + b);
    out.push(m[2] ? a + '-' + b : String(a));
  }
  return out.join(',');
}

async function doMerge(s) {
  const pdfs = s.files.filter((f) => extOf(f.name) === '.pdf');
  if (pdfs.length < 2) throw new Error('محتاج ملفين PDF على الأقل عشان أدمجهم');
  const out = path.join(s.dir, 'merged.pdf');
  await run('pdfunite', pdfs.map((f) => f.path).concat([out]));
  const st = fs.statSync(out);
  if (!st.size) throw new Error('الدمج طلع ملف فاضي');
  return { path: out, name: 'مدمج.pdf', note: pdfs.length + ' ملفات' };
}

async function doSplitRange(s, spec) {
  const pdf = s.files[0];
  if (!pdf) throw new Error('ابعت ملف PDF الأول');
  const n = await pageCount(pdf.path);
  const pages = parseRanges(spec, n);
  const out = path.join(s.dir, 'split.pdf');
  await run('qpdf', [pdf.path, '--pages', '.', pages, '--', out]);
  return { path: out, name: safeName(path.parse(pdf.name).name) + '-مقسّم.pdf', note: 'صفحات: ' + pages };
}

async function doSplitEach(s) {
  const pdf = s.files[0];
  if (!pdf) throw new Error('ابعت ملف PDF الأول');
  const n = await pageCount(pdf.path);
  if (n > 200) throw new Error('الملف ' + n + ' صفحة — ده كتير على التقسيم صفحة صفحة. استخدم نطاق صفحات.');
  const outDir = path.join(s.dir, 'pages');
  fs.mkdirSync(outDir, { recursive: true });
  await run('pdfseparate', [pdf.path, path.join(outDir, 'صفحة-%d.pdf')]);
  const files = fs.readdirSync(outDir).filter((f) => f.endsWith('.pdf')).sort((a, b) => {
    const na = parseInt((a.match(/(\d+)/) || [])[1] || '0', 10); const nb = parseInt((b.match(/(\d+)/) || [])[1] || '0', 10); return na - nb;
  });
  if (!files.length) throw new Error('مفيش صفحات اتقسمت');
  const zip = path.join(s.dir, 'pages.zip');
  await run('zip', ['-q', '-j', zip].concat(files.map((f) => path.join(outDir, f))));
  return { path: zip, name: safeName(path.parse(pdf.name).name) + '-صفحات.zip', note: files.length + ' صفحة' };
}

async function doCompress(s, level) {
  const pdf = s.files[0];
  if (!pdf) throw new Error('ابعت ملف PDF الأول');
  const preset = level === 'screen' ? '/screen' : level === 'printer' ? '/printer' : '/ebook';
  const out = path.join(s.dir, 'compressed.pdf');
  await run('gs', ['-sDEVICE=pdfwrite', '-dCompatibilityLevel=1.5', '-dPDFSETTINGS=' + preset, '-dNOPAUSE', '-dQUIET', '-dBATCH',
    '-dDetectDuplicateImages=true', '-dCompressFonts=true', '-sOutputFile=' + out, pdf.path], { timeout: 240000 });
  const before = pdf.size; const after = fs.statSync(out).size;
  if (!after) throw new Error('الضغط طلع ملف فاضي');
  return { path: out, name: safeName(path.parse(pdf.name).name) + '-مضغوط.pdf', note: mb(before) + ' → ' + mb(after) };
}

async function doImgToPdf(s) {
  const imgs = s.files.filter((f) => ['.jpg', '.jpeg', '.png'].indexOf(extOf(f.name)) >= 0);
  if (!imgs.length) throw new Error('ابعت صور JPG أو PNG الأول');
  const out = path.join(s.dir, 'images.pdf');
  const r = imagesToPdf(imgs.map((f) => f.path), out);
  return { path: out, name: 'صور.pdf', note: r.pages + ' صورة' };
}

async function doPdfToImg(s, dpi) {
  const pdf = s.files[0];
  if (!pdf) throw new Error('ابعت ملف PDF الأول');
  const n = await pageCount(pdf.path);
  if (n > MAX_IMG_PAGES) throw new Error('الملف ' + n + ' صفحة — الحد ' + MAX_IMG_PAGES + ' صفحة في المرة. قسّمه الأول بنطاق صفحات.');
  const outDir = path.join(s.dir, 'img');
  fs.mkdirSync(outDir, { recursive: true });
  const res = dpi || '130';
  await run('pdftoppm', ['-jpeg', '-jpegopt', 'quality=82', '-r', res, pdf.path, path.join(outDir, 'p')], { timeout: 300000 });
  const files = fs.readdirSync(outDir).filter((f) => /\.jpe?g$/i.test(f)).sort();
  if (!files.length) throw new Error('مفيش صور اتطلعت');
  const zip = path.join(s.dir, 'images.zip');
  await run('zip', ['-q', '-j', zip].concat(files.map((f) => path.join(outDir, f))));
  const st = fs.statSync(zip);
  if (st.size > MAX_OUT) {
    const one = path.join(s.dir, files[0]);
    return { path: one, name: safeName(path.parse(pdf.name).name) + '-1.jpg', note: 'الصور كبيرة — بعت أول صفحة بس. جرّب جودة أقل أو نطاق صفحات أصغر.' };
  }
  return { path: zip, name: safeName(path.parse(pdf.name).name) + '-صور.zip', note: files.length + ' صورة' };
}

async function doRotate(s, deg) {
  const pdf = s.files[0];
  if (!pdf) throw new Error('ابعت ملف PDF الأول');
  const d = String(deg) === '180' ? '180' : String(deg) === '270' ? '270' : '90';
  const out = path.join(s.dir, 'rotated.pdf');
  await run('qpdf', ['--rotate=+' + d + ':1-z', pdf.path, out]);
  return { path: out, name: safeName(path.parse(pdf.name).name) + '-مدوّر.pdf', note: 'تدوير ' + d + '°' };
}

/* ── الشاشات ──────────────────────────────────────────────────────── */
const kb = (rows) => ({ inline_keyboard: rows });
const btn = (text, data) => [{ text: text, callback_data: data }];

function welcomeText() {
  return '<b>أدوات الملفات 📄</b>\n\nابعتلي ملفاتك أو لينك فيديو وأنا أظبطها:\n• دمج أكتر من PDF في ملف واحد\n• تقسيم PDF (نطاق صفحات أو صفحة صفحة)\n• ضغط وتصغير الحجم\n• صور JPG/PNG ← PDF واحد\n• PDF ← صور\n• تدوير الصفحات\n• تغيير اسم الملف الناتج\n• تحميل فيديو من لينك (يوتيوب/فيسبوك/انستجرام/تيك توك/X وغيرهم)\n• تريكات المواد كلها (عربي/فيزياء/إنجليزي/تاريخ) — صفحة لكل درس\n\nابعت ملف PDF أو صور (لحد ٢٠ ميجا للملف)، وبعدين اختار من الأزرار.\n\n📣 كل جديد وتحديثات البوت في القناة: <a href="https://t.me/FilesZoneUpdates">@FilesZoneUpdates</a>';
}

function welcomeKb() {
  return kb([
    btn('🚀 يلا بينا', 'GO'),
    btn('🧠 تريكات المواد كلها', 'T'),
    btn('🔗 دمج PDF', 'M'),
    btn('✂️ تقسيم PDF', 'S'),
    btn('🗜 ضغط PDF', 'C'),
    btn('🖼 صور ← PDF', 'I'),
    btn('🖼 PDF ← صور', 'P'),
    btn('🔄 تدوير صفحات', 'R'),
    btn('✏️ اسم الملف الناتج', 'N'),
    btn('🗑 تفريغ القائمة', 'X'),
    [{ text: '📣 قناة التحديثات', url: 'https://t.me/FilesZoneUpdates' }],
  ]);
}

/* ── تريكات المواد كلها ────────────────────────────────────────────── */
const TRICKS = [
  { id: 'ar', name: 'العربي', emoji: '📘', lessons: [
      { id: 'badal', name: 'البدل', body: 'شيل الأول وخلي التاني مكانه؛ لو المعنى مشي يبقى بدل. النعت ميمشيش لوحده والبدل يمشي. الأنواع: مطابق (مفيش ضمير راجع)، بعض من كل (ضمير + جزء ملموس)، اشتمال (ضمير + صفة أو معنى). تابع بعد اسم + مفيش حرف عطف + شوف الضمير.' },
      { id: 'naat', name: 'النعت', body: 'لازم يطابق الموصوف في أربع: التعريف والتنكير، التذكير والتأنيث، الإفراد والتثنية والجمع، الإعراب. حقيقي وسببي (فيه ضمير بيرجع للموصوف). ممكن ييجي جملة أو شبه جملة، فلو لقيت جملة بعد اسم نكرة شكّ فيها نعت.' },
      { id: 'atf', name: 'العطف', body: 'فيه حرف عطف بين الاتنين يبقى التاني معطوف، وبياخد إعراب المعطوف عليه. الواو جمع مطلق، الفاء تعقيب، ثم تراخي، أو اختيار، أم للاستفهام، بل الإضراب، لكن استدراك، لا نفي، حتى غاية. ولو اللي بعد الواو جملة تبقى واو الحال.' },
      { id: 'mamnoo', name: 'الممنوع من الصرف', body: 'بيتجر بالفتحة بدل الكسرة ومبياخدش تنوين. صيغة منتهى الجموع (مفاعل/مفاعيل) ممنوعة لوحدها. علم + سبب تاني (وزن الفعل، زيادة الألف والنون، عجمة، تأنيث). صفة + سبب (أفعل، فعلان). ولو دخلت أل أو بقى مضاف بيرجع للكسرة بس بيفضل من غير تنوين.' },
      { id: 'asmaa', name: 'الأسماء الخمسة', body: 'أب، أخ، حم، فو، ذو. ترفع بالواو وتنصب بالألف وتجر بالياء، بشرط الإضافة والإفراد والتكبير. فو بمعنى الفم ومفيهاش ميم، وذو بمعنى صاحب.' },
      { id: 'nosos', name: 'تريكات النصوص', body: 'اقرأ الأسئلة الأول. فيه أداة تشبيه يبقى تشبيه، والأداة اتشالت يبقى استعارة (تصريحية لو اللفظ للمشبه بيه، مكنية لو للمشبه). صفة وسكتت عن الموصوف يبقى كناية. جناس (لفظين شبه بعض ومعناهم مختلف)، طباق (متضادتين)، سجع (أواخر الجمل على حرف واحد). الأسلوب خبري أو إنشائي، وأغراض الخروج للإنشاء: تأكيد، تشويق، تحذير، تقرير، حسرة. الإجابة عن الصورة لازم: الصورة بالحرف + نوعها + أثرها. العاطفة تدعمها بكلمة من النص. أي سؤال «استخرج» انقل حرفيًا.' }
  ] },
  { id: 'phy', name: 'الفيزياء', emoji: '⚛️', lessons: [
      { id: 'phy1', name: 'تريكات الفيزياء', body: 'القانون قبل الأرقام ثم تحويل الوحدات ثم التعويض. حوّل الوحدات على طول (سم لمتر، جم لكجم). ارسم الشكل وحدد المعطيات والمطلوب. اختار معادلة الحركة بالمعطى الغائب. ارسم القوى وخد اتجاه الحركة موجب والوزن = mg. لو فيه سرعة أو ارتفاع ومفيش زمن استخدم الطاقة. توالي تيار واحد، توازي جهد واحد. راجع الوحدة بعد الناتج.' },
  ] },
  { id: 'en', name: 'الإنجليزي', emoji: '🔤', lessons: [
      { id: 'en1', name: 'تريكات الإنجليزي', body: 'اقرأ الجملة كاملة قبل الاختيار. الزمن من العلامة (yesterday, now, since, by the time). حروف الجر في جمل. Reading: الأسئلة الأول ودوّر على نفس الكلمة في النص. معنى الكلمة من السياق. Writing: مقدمة + فكرتين + خاتمة والربط أهم. لو اتنين شكلهم صح دور على الغلطة الصغيرة.' },
  ] },
  { id: 'hist', name: 'التاريخ', emoji: '🏛', lessons: [
      { id: 'hist1', name: 'تريكات التاريخ', body: 'كل تاريخ بحدث واحد. كل حدث = سبب + نتيجة. اذكر / اشرح / حلّل مش نفس الحاجة. الترتيب الزمني ابدأ بالأقدم. كل شخصية بحدث واحد. جدول: التاريخ / الحدث / السبب / النتيجة.' },
  ] },
];

function trickSubject(id) {
  for (const s of TRICKS) if (s.id === id) return s;
  return null;
}

function trickHomeText() {
  return '<b>تريكات المواد كلها 🧠</b>\n\nاختار المادة، وجوّاها صفحة لكل درس:\n' +
    TRICKS.map((s) => '• ' + s.emoji + ' ' + s.name + ' — ' + (s.lessons.length === 1 ? 'صفحة واحدة' : s.lessons.length + ' صفحات')).join('\n');
}

function trickHomeKb() {
  const rows = TRICKS.map((s) => btn(s.emoji + ' ' + s.name, 'T:s:' + s.id));
  rows.push(btn('🏠 القائمة الرئيسية', 'T:main'));
  return kb(rows);
}

function trickSubjectKb(sub) {
  const rows = sub.lessons.map((l, i) => btn((i + 1) + '. ' + l.name, 'T:l:' + sub.id + ':' + l.id));
  rows.push(btn('⬅️ المواد', 'T'));
  rows.push(btn('🏠 القائمة الرئيسية', 'T:main'));
  return kb(rows);
}

function trickLessonKb(sid, idx) {
  const sub = trickSubject(sid);
  const rows = [];
  const nav = [];
  if (idx > 0) nav.push({ text: '⬅️ اللي قبله', callback_data: 'T:l:' + sid + ':' + sub.lessons[idx - 1].id });
  if (idx < sub.lessons.length - 1) nav.push({ text: 'اللي بعده ➡️', callback_data: 'T:l:' + sid + ':' + sub.lessons[idx + 1].id });
  if (nav.length) rows.push(nav);
  rows.push(btn('📚 دروس ' + sub.name, 'T:s:' + sid));
  rows.push(btn('🏠 القائمة الرئيسية', 'T:main'));
  return kb(rows);
}

function trickRoute(chatId, data) {
  if (data === 'T:main') return sendMessage(chatId, welcomeText(), welcomeKb());
  const parts = String(data).split(':');
  if (parts.length < 2) return sendMessage(chatId, trickHomeText(), trickHomeKb());
  const sub = trickSubject(parts[2]);
  if (!sub) return sendMessage(chatId, trickHomeText(), trickHomeKb());
  if (parts[1] === 's') {
    return sendMessage(chatId, '<b>' + sub.emoji + ' تريكات ' + sub.name + '</b>\n\nاختار الدرس:', trickSubjectKb(sub));
  }
  if (parts[1] === 'l') {
    let idx = -1;
    for (let i = 0; i < sub.lessons.length; i++) if (sub.lessons[i].id === parts[3]) idx = i;
    if (idx < 0) return sendMessage(chatId, trickHomeText(), trickHomeKb());
    const l = sub.lessons[idx];
    return sendMessage(chatId, '<b>' + l.name + '</b>\n<i>' + sub.name + '</i>\n\n' + l.body, trickLessonKb(sub.id, idx));
  }
  return sendMessage(chatId, trickHomeText(), trickHomeKb());
}

function listLine(s) {
  if (!s.files.length) return 'مفيش ملفات في القائمة.';
  return s.files.map((f, i) => (i + 1) + '. ' + esc(f.name) + ' — ' + mb(f.size)).join('\n');
}

function sessionText(s) {
  const imgs = s.files.filter((f) => ['.jpg', '.jpeg', '.png'].indexOf(extOf(f.name)) >= 0).length;
  const pdfs = s.files.filter((f) => extOf(f.name) === '.pdf').length;
  let t = '<b>الملفات اللي عندي (' + s.files.length + ')</b>\n' + listLine(s);
  t += '\n\n📄 PDF: ' + pdfs + ' • 🖼 صور: ' + imgs;
  if (s.outName) t += '\n✏️ الاسم المطلوب للناتج: <b>' + esc(s.outName) + '</b>';
  t += '\n\nاختار العملية:';
  return t;
}

const sleep2 = (ms) => sleep(ms);

/* ── تنفيذ عملية ──────────────────────────────────────────────────── */
let chain = Promise.resolve();
function enqueue(fn) {
  const p = chain.then(fn, fn);
  chain = p.catch(() => {});
  return p;
}

function job(chatId, label, work) {
  return enqueue(async () => {
    const s = sessions.get(chatId);
    if (!s || !s.files.length) { return sendMessage(chatId, 'ضيف الملف اللي عايز تشتغل عليه 📎', kb([btn('🚀 يلا بينا', 'GO')])); }
    const wait = await sendMessage(chatId, '⏳ ' + label + '...').catch(() => null);
    try {
      const res = await work(s);
      const st = fs.statSync(res.path);
      if (st.size > MAX_OUT) throw new Error('الناتج ' + mb(st.size) + ' أكبر من حد الإرسال. جرّب جودة أقل أو نطاق صفحات أصغر.');
      let name = res.name || path.basename(res.path);
      if (s.outName) {
        const wantExt = extOf(name) || '.pdf';
        name = safeName(s.outName) + wantExt;
      }
      const cap = '✅ ' + esc(res.note || 'تم') + '\n📦 ' + mb(st.size);
      await sendDocument(chatId, res.path, cap, name);
      s.outName = null;
      if (s.mode === 'range' || s.mode === 'newname') s.mode = null;
    } catch (e) {
      await sendMessage(chatId, '⚠️ ' + esc(humanErr(e)), welcomeKb()).catch(() => {});
    } finally {
      if (wait && wait.message_id) apiCall('deleteMessage', { chat_id: chatId, message_id: wait.message_id }).catch(() => {});
      sweep();
    }
  });
}

/* ── استقبال ملف ──────────────────────────────────────────────────── */
async function addFile(chatId, fileId, name, size, isPhoto) {
  if (size && size > MAX_IN) {
    return sendMessage(chatId, '⚠️ الملف ' + mb(size) + ' — الحد ٢٠ ميجا. قسّمه أو اضغطه الأول.');
  }
  const s = sessionFor(chatId);
  if (s.files.length >= 12) return sendMessage(chatId, '⚠️ الحد ١٢ ملف في المرة. ادمجهم أو ابدأ من جديد (/reset).');
  const ext = extOf(name);
  if (!isPhoto && ['.pdf', '.jpg', '.jpeg', '.png'].indexOf(ext) < 0) {
    return sendMessage(chatId, '⚠️ النوع ده مش مدعوم. ابعت PDF أو صورة JPG/PNG.');
  }
  const dest = path.join(s.dir, s.files.length + '-' + safeName(name || ('photo' + (isPhoto ? '.jpg' : ''))));
  try {
    await downloadFile(fileId, dest);
  } catch (e) {
    return sendMessage(chatId, '⚠️ مقدرتش أنزّل الملف: ' + esc(humanErr(e)));
  }
  const real = fs.existsSync(dest) ? fs.statSync(dest).size : size;
  s.files.push({ name: name || path.basename(dest), size: real, path: dest });
  s.mode = null;
  return sendMessage(chatId, sessionText(s), welcomeKb());
}

/* ── معالجة التحديثات ────────────────────────────────────────────── */
async function handleUpdate(u) {
  if (u.callback_query) return handleCallback(u.callback_query);
  const m = u.message;
  if (!m) return;
  const chatId = m.chat && m.chat.id;
  const from = m.from || {};
  if (!chatId || from.is_bot) return;

  const text = String(m.text || '').trim();

  if (!(await isSubscribed(from.id))) {
    return sendMessage(chatId, gateText(), gateKb());
  }

  console.log('[filesbot] update chat=' + chatId + ' ' + (m.document ? 'doc:' + String(m.document.file_name || '').slice(0, 30) : m.photo ? 'photo' : 'text:' + text.slice(0, 20)));

  if (m.document) {
    const d = m.document;
    return addFile(chatId, d.file_id, d.file_name || ('file' + (extOf(d.file_name) || '.pdf')), d.file_size, false);
  }
  if (m.photo && m.photo.length) {
    const p = m.photo[m.photo.length - 1];
    return addFile(chatId, p.file_id, 'صورة-' + (Date.now() % 100000) + '.jpg', p.file_size, true);
  }

  if (!text) return;

  if (text === '/id') return sendMessage(chatId, '🆔 ' + from.id);

  const linkMatch = text.match(URL_RE);
  if (linkMatch) {
    return handleLink(chatId, from.id, linkMatch[1]);
  }

  if (text === '/start' || text === '/help') {
    const s = sessions.get(chatId);
    if (s && s.files.length) return sendMessage(chatId, sessionText(s), welcomeKb());
    return sendMessage(chatId, welcomeText(), welcomeKb());
  }
  if (text === '/reset' || text === '/cancel') { clearSession(chatId); return sendMessage(chatId, 'تم تفريغ القائمة 🗑\n\n' + welcomeText(), welcomeKb()); }
  if (text === '/files') { const s = sessionFor(chatId); return sendMessage(chatId, sessionText(s), welcomeKb()); }
  if (text === '/tricks' || text === '/تركات') return sendMessage(chatId, trickHomeText(), trickHomeKb());

  const s = sessions.get(chatId);
  if (!s) return sendMessage(chatId, welcomeText(), welcomeKb());

  if (s.mode === 'range') {
    s.mode = null;
    return job(chatId, 'بقتطع الصفحات', (ss) => doSplitRange(ss, text));
  }
  if (s.mode === 'newname') {
    s.mode = null;
    s.outName = safeName(text, 'file');
    return sendMessage(chatId, 'تمام، الناتج الجاي هيتسمى: <b>' + esc(s.outName) + '</b>', welcomeKb());
  }
  return sendMessage(chatId, 'اختار من الأزرار 👇\n\n' + sessionText(s), welcomeKb());
}

async function handleCallback(q) {
  const chatId = q.message && q.message.chat && q.message.chat.id;
  const from = q.from || {};
  const data = String(q.data || '');
  if (!chatId) return;
  console.log('[filesbot] callback chat=' + chatId + ' data=' + data.slice(0, 20));
  apiCall('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});

  if (data === 'CHK') {
    subCache.delete(String(from.id));
    if (await isSubscribed(from.id)) {
      return sendMessage(chatId, welcomeText(), welcomeKb());
    }
    return sendMessage(chatId, 'لسه مش مشترك في القناة 🙏\nاشترك وبعدين دوس «تحققت ✅».', gateKb());
  }
  if (!(await isSubscribed(from.id))) {
    return sendMessage(chatId, gateText(), gateKb());
  }

  if (data === 'T' || data.indexOf('T:') === 0) return trickRoute(chatId, data);

  const s = sessionFor(chatId);
  switch (data) {
    case 'GO': return sendMessage(chatId, s.files.length ? sessionText(s) : 'ضيف الملف اللي عايز تشتغل عليه 📎', welcomeKb());
    case 'M': return job(chatId, 'بدمج الملفات', doMerge);
    case 'S': return sendMessage(chatId, 'عايز تقسيم إزاي؟', kb([btn('📑 نطاق صفحات', 'S:R'), btn('📄 صفحة صفحة (zip)', 'S:E'), btn('⬅️ رجوع', 'B')]));
    case 'S:R': s.mode = 'range'; return sendMessage(chatId, 'اكتب الصفحات اللي عايزها. مثال: <code>1-5</code> أو <code>1-5,8,10-12</code>');
    case 'S:E': return job(chatId, 'بقسم صفحة صفحة', doSplitEach);
    case 'C': return sendMessage(chatId, 'مستوى الضغط؟', kb([btn('🪶 أصغر حجم', 'C:screen'), btn('⚖️ متوازن', 'C:ebook'), btn('✨ جودة أعلى', 'C:printer'), btn('⬅️ رجوع', 'B')]));
    case 'C:screen': return job(chatId, 'بضغط الملف', (ss) => doCompress(ss, 'screen'));
    case 'C:ebook': return job(chatId, 'بضغط الملف', (ss) => doCompress(ss, 'ebook'));
    case 'C:printer': return job(chatId, 'بضغط الملف', (ss) => doCompress(ss, 'printer'));
    case 'I': return job(chatId, 'بحوّل الصور لـPDF', doImgToPdf);
    case 'P': return sendMessage(chatId, 'جودة الصور؟', kb([btn('⚡ أوضح (أكبر)', 'P:200'), btn('🪶 أصغر حجم', 'P:100'), btn('⬅️ رجوع', 'B')]));
    case 'P:200': return job(chatId, 'بحوّل الصفحات لصور', (ss) => doPdfToImg(ss, '200'));
    case 'P:100': return job(chatId, 'بحوّل الصفحات لصور', (ss) => doPdfToImg(ss, '100'));
    case 'R': return sendMessage(chatId, 'تدوير بكام؟', kb([btn('↻ ٩٠°', 'R:90'), btn('↕️ ١٨٠°', 'R:180'), btn('↺ ٢٧٠°', 'R:270'), btn('⬅️ رجوع', 'B')]));
    case 'R:90': return job(chatId, 'بدوّر الصفحات', (ss) => doRotate(ss, 90));
    case 'R:180': return job(chatId, 'بدوّر الصفحات', (ss) => doRotate(ss, 180));
    case 'R:270': return job(chatId, 'بدوّر الصفحات', (ss) => doRotate(ss, 270));
    case 'N': s.mode = 'newname'; return sendMessage(chatId, 'اكتب الاسم اللي عايزه للملف الناتج (من غير الامتداد).');
    case 'X': clearSession(chatId); return sendMessage(chatId, 'تم تفريغ القائمة 🗑\n\n' + welcomeText(), welcomeKb());
    case 'B': return sendMessage(chatId, sessionText(s), welcomeKb());
    default: return;
  }
}

/* ── التشغيل ──────────────────────────────────────────────────────── */
let running = false;
let offset = 0;

async function loop() {
  running = true;
  try { await apiCall('deleteWebhook', { drop_pending_updates: false }); } catch (e) {}
  try {
    await apiCall('setMyCommands', {
      commands: [
        { command: 'start', description: 'أدوات الملفات' },
        { command: 'files', description: 'الملفات اللي عندي' },
        { command: 'tricks', description: 'تريكات المواد كلها' },
        { command: 'reset', description: 'تفريغ القائمة' },
        { command: 'id', description: 'رقم حسابي' },
      ],
    });
  } catch (e) {}
  console.log('[filesbot] polling started');
  let conflict = false;
  while (running) {
    try {
      const updates = await apiCall('getUpdates', { offset: offset, timeout: 25, allowed_updates: ['message', 'callback_query'] }, 40000);
      conflict = false;
      for (const u of (updates || [])) {
        offset = u.update_id + 1;
        handleUpdate(u).catch((e) => console.error('[filesbot] update', e && e.message));
      }
    } catch (e) {
      if (e && e.code === 409) {
        if (!conflict) { console.error('[filesbot] 409: نسخة تانية بتسحب التحديثات، هستنى'); conflict = true; }
        await sleep(60000); continue;
      }
      if (e && e.code === 401) { console.error('[filesbot] التوكن غلط أو متلغي (401) — البوت وقف'); running = false; break; }
      console.error('[filesbot] poll', e && e.message);
      await sleep(5000);
    }
  }
}

function start() {
  if (!TOKEN) { console.log('[filesbot] FILES_BOT_TOKEN مش متظبط — بوت الملفات مش هيشتغل'); return null; }
  if (running) return null;
  try { fs.mkdirSync(ROOT, { recursive: true }); } catch (e) {}
  setTimeout(() => { loop().catch((e) => console.error('[filesbot] fatal', e && e.message)); }, 4000);
  if (String(process.env.YTDLP_SELFTEST || '') === '1') {
    setTimeout(async () => {
      const url = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';
      try {
        const r = await run('yt-dlp', ['--no-playlist', '--no-warnings', '-O', '%(duration)s|%(title)s', '--', url], { timeout: 60000 });
        console.log('[filesbot] selftest meta OK: ' + String(r.out || '').slice(0, 80));
      } catch (e) {
        console.log('[filesbot] selftest meta FAIL: ' + String((e && e.message) || e).slice(0, 160));
      }
      try {
        const out = path.join(os.tmpdir(), 'selftest-' + Date.now() + '.%(ext)s');
        const maxB = String(YT_MAX_SIZE);
        await run('yt-dlp', ['--no-playlist', '--no-warnings', '--no-progress', '--no-part',
          '-f', 'bv*[filesize<' + maxB + ']+ba/b[filesize<' + maxB + ']/bv*+ba/b',
          '--merge-output-format', 'mp4', '--max-filesize', maxB, '-o', out, '--', url], { timeout: 180000 });
        const made = fs.readdirSync(os.tmpdir()).filter((f) => f.indexOf('selftest-') === 0);
        const sizes = made.map((f) => f + ':' + fs.statSync(path.join(os.tmpdir(), f)).size);
        console.log('[filesbot] selftest download OK: ' + sizes.join(', ').slice(0, 160));
        for (const f of made) { try { fs.unlinkSync(path.join(os.tmpdir(), f)); } catch (e) {} }
      } catch (e) {
        console.log('[filesbot] selftest download FAIL: ' + String((e && e.message) || e).slice(0, 200));
      }
    }, 10000);
  }
  setInterval(sweep, 15 * 60 * 1000);
  return { stop() { running = false; } };
}

module.exports = { start, apiCall, sendDocument, sendVideo, sendMessage, imagesToPdf, parseRanges, handleLink, ytErrorText, fixMarkup, TRICKS, trickHomeText, trickHomeKb, trickSubjectKb, trickLessonKb };

/* ── صور ← PDF (مكتوب بالإيد، بدون ImageMagick) ───────────────────── */
function jpegInfo(buf) {
  if (buf.length < 4 || buf[0] !== 0xFF || buf[1] !== 0xD8) return null;
  let i = 2;
  while (i < buf.length - 9) {
    if (buf[i] !== 0xFF) { i++; continue; }
    const mk = buf[i + 1];
    if (mk === 0xD8 || mk === 0xD9 || (mk >= 0xD0 && mk <= 0xD7) || mk === 0x01) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    if (mk >= 0xC0 && mk <= 0xCF && mk !== 0xC4 && mk !== 0xC8 && mk !== 0xCC) {
      return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5), comps: buf[i + 9] };
    }
    i += 2 + len;
  }
  return null;
}

function pngDecode(buf) {
  if (buf.length < 26 || buf.readUInt32BE(0) !== 0x89504E47) return null;
  let i = 8, w = 0, h = 0, bd = 0, ct = 0, inter = 0;
  const idat = [];
  while (i + 8 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.toString('ascii', i + 4, i + 8);
    const data = buf.slice(i + 8, i + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bd = data[8]; ct = data[9]; inter = data[12]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    i += 12 + len;
  }
  if (!w || !h || inter !== 0 || (bd !== 8 && bd !== 16)) throw new Error('صيغة PNG دي مش مدعومة. حوّلها JPG.');
  const ch = ct === 0 ? 1 : ct === 2 ? 3 : ct === 4 ? 2 : ct === 6 ? 4 : 0;
  if (!ch) throw new Error('نوع PNG ده (indexed) مش مدعوم. حوّلها JPG.');
  const bpp = ch * (bd === 16 ? 2 : 1);
  const stride = w * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const px = Buffer.alloc(h * stride);
  let pos = 0;
  for (let y = 0; y < h; y++) {
    const ft = raw[pos++];
    const line = raw.slice(pos, pos + stride); pos += stride;
    const cur = px.slice(y * stride, (y + 1) * stride);
    const prev = y ? px.slice((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev ? prev[x] : 0;
      const c = (prev && x >= bpp) ? prev[x - bpp] : 0;
      let v = line[x];
      if (ft === 1) v = (v + a) & 255;
      else if (ft === 2) v = (v + b) & 255;
      else if (ft === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (ft === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      cur[x] = v;
    }
  }
  /* تحويل لـRGB (أو رمادي) ٨ بت */
  const step = bd === 16 ? 2 : 1;
  const rgb = Buffer.alloc(w * h * (ch === 1 || ch === 2 ? 1 : 3));
  let o = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const base = y * stride + x * bpp;
      if (ch === 1) rgb[o++] = px[base];
      else if (ch === 2) rgb[o++] = px[base];
      else {
        const r = px[base], g = px[base + step], b2 = px[base + 2 * step];
        const al = ch === 4 ? px[base + 3 * step] / 255 : 1;
        rgb[o++] = Math.round(r * al + 255 * (1 - al));
        rgb[o++] = Math.round(g * al + 255 * (1 - al));
        rgb[o++] = Math.round(b2 * al + 255 * (1 - al));
      }
    }
  }
  return { w, h, comps: ch === 1 || ch === 2 ? 1 : 3, filter: '/FlateDecode', data: zlib.deflateSync(rgb, { level: 6 }) };
}

function readImageForPdf(file) {
  const buf = fs.readFileSync(file);
  const j = jpegInfo(buf);
  if (j) return { w: j.w, h: j.h, comps: j.comps === 1 ? 1 : 3, filter: '/DCTDecode', data: buf };
  const p = pngDecode(buf);
  if (p) return p;
  throw new Error('الملف ' + path.basename(file) + ' مش JPG/PNG مقروء');
}

function imagesToPdf(files, outPath) {
  const imgs = files.map(readImageForPdf);
  const parts = [];
  let n = 0;
  const add = (body) => { n++; parts.push({ num: n, body }); return n; };
  add(Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'));
  add(Buffer.from('<< /Type /Pages /Kids [] /Count 0 >>'));
  const kids = [];
  for (const im of imgs) {
    const pw = 595.28;
    const ph = Math.min(2000, Math.round(im.h * (pw / im.w) * 100) / 100);
    const imgDict = '<< /Type /XObject /Subtype /Image /Width ' + im.w + ' /Height ' + im.h +
      ' /ColorSpace ' + (im.comps === 1 ? '/DeviceGray' : '/DeviceRGB') + ' /BitsPerComponent 8 /Filter ' + im.filter + ' /Length ' + im.data.length + ' >>';
    const imgNum = add(Buffer.concat([Buffer.from(imgDict + '\nstream\n', 'latin1'), im.data, Buffer.from('\nendstream', 'latin1')]));
    const content = 'q ' + pw + ' 0 0 ' + ph + ' 0 0 cm /Im0 Do Q';
    const cNum = add(Buffer.concat([Buffer.from('<< /Length ' + Buffer.byteLength(content) + ' >>\nstream\n' + content + '\nendstream', 'latin1')]));
    const pNum = add(Buffer.from('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] /Resources << /XObject << /Im0 ' + imgNum + ' 0 R >> >> /Contents ' + cNum + ' 0 R >>'));
    kids.push(pNum + ' 0 R');
  }
  parts[1].body = Buffer.from('<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + kids.length + ' >>');

  const out = [];
  const offsets = [];
  let size = 0;
  const push = (b) => { out.push(b); size += b.length; };
  push(Buffer.from('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n', 'latin1'));
  for (const p of parts) {
    offsets.push(size);
    push(Buffer.concat([Buffer.from(p.num + ' 0 obj\n', 'latin1'), p.body, Buffer.from('\nendobj\n', 'latin1')]));
  }
  const xrefPos = size;
  let xref = 'xref\n0 ' + (parts.length + 1) + '\n0000000000 65535 f \n';
  for (const off of offsets) xref += String(off).padStart(10, '0') + ' 00000 n \n';
  xref += 'trailer\n<< /Size ' + (parts.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF\n';
  push(Buffer.from(xref, 'latin1'));
  fs.writeFileSync(outPath, Buffer.concat(out));
  return { pages: imgs.length };
}
