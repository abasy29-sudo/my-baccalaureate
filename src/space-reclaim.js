'use strict';
/* مهمة صيانة مرة واحدة: تفريغ كاش صور صفحات الـPDF (بيتولّد تاني لوحده)،
   وتقليم ملف الـWAL، وفحص الفيديوهات اللي على الفوليوم: كام واحد مش مربوط
   بأي محاضرة وكام ميجا — الفحص بس، مفيش أي حذف لفيديو. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

function dirSize(dir) {
  let total = 0;
  const walk = (d, depth) => {
    if (depth > 6) return;
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    ents.forEach((e) => {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full, depth + 1);
      else { try { total += fs.statSync(full).size; } catch (err) {} }
    });
  };
  walk(dir, 0);
  return total;
}

/* فحص الفيديوهات: كل فيديو على الفوليوم ليه محاضرة؟ وليه مصدر يوتيوب؟
   قراءة بس — مفيش أي حذف. */
function auditVideos({ db, dataDir, say }) {
  const mb = (n) => Math.round(Number(n) / 1048576 * 10) / 10;
  const videosDir = path.join(dataDir, 'videos');
  let rows = [];
  try { rows = db.prepare('SELECT id, title, youtube_id, video_path FROM lectures').all(); } catch (e) { rows = []; }
  const byBase = new Map();
  rows.forEach((r) => {
    if (!r.video_path) return;
    byBase.set(path.basename(String(r.video_path)), r);
  });
  let withYt = 0, withYtBytes = 0, noYt = 0, noYtBytes = 0, orphans = 0, orphanBytes = 0, total = 0, totalBytes = 0;
  const lines = [];
  try {
    fs.readdirSync(videosDir, { withFileTypes: true }).forEach((e) => {
      if (!e.isFile()) return;
      const full = path.join(videosDir, e.name);
      let st; try { st = fs.statSync(full); } catch (err) { return; }
      total += 1; totalBytes += st.size;
      const lec = byBase.get(e.name);
      if (!lec) {
        orphans += 1; orphanBytes += st.size;
        lines.push('orphan ' + e.name + ' ' + mb(st.size) + 'MB');
        return;
      }
      if (lec.youtube_id) {
        withYt += 1; withYtBytes += st.size;
        lines.push('yt ' + e.name + ' ' + mb(st.size) + 'MB lecture=' + lec.id + ' yt=' + lec.youtube_id);
      } else {
        noYt += 1; noYtBytes += st.size;
        lines.push('no-yt ' + e.name + ' ' + mb(st.size) + 'MB lecture=' + lec.id);
      }
    });
  } catch (e) { say('[audit] videos: ' + String((e && e.message) || e).slice(0, 80)); }
  lines.forEach((l) => say('[audit] ' + l));
  say('[audit] summary: ' + total + ' video(s) ' + mb(totalBytes) + 'MB | with youtube source ' + withYt
    + ' (' + mb(withYtBytes) + 'MB) | without youtube ' + noYt + ' (' + mb(noYtBytes) + 'MB) | orphan '
    + orphans + ' (' + mb(orphanBytes) + 'MB)');
  return { total, totalBytes, withYt, withYtBytes, noYt, noYtBytes, orphans, orphanBytes };
}

/* تجربة ضغط فيديو واحد (بدون لمس الأصل): نسخة في /tmp، H.265 على 720p،
   ومقارنة الحجم وجودة الصورة بـPSNR/SSIM. الأصل ما بيتغيّرش أبدًا. */
function runFfmpeg(args, timeoutMs) {
  return new Promise((resolve) => {
    execFile('ffmpeg', args, { timeout: timeoutMs || 600000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ err, out: String(stdout || ''), errText: String(stderr || '') });
    });
  });
}

async function transcodeTest({ db, dataDir, say }) {
  const mb = (n) => Math.round(Number(n) / 1048576 * 10) / 10;
  const v = await runFfmpeg(['-version'], 15000);
  if (v.err) { say('[tctest] ffmpeg not available: ' + String((v.err && v.err.message) || v.err).slice(0, 80)); return; }
  const dir = path.join(dataDir, 'videos');
  let name = null, size = 0;
  try {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
      if (!e.isFile() || name) return;
      const full = path.join(dir, e.name);
      try { const st = fs.statSync(full); name = e.name; size = st.size; } catch (err) {}
    });
  } catch (e) { say('[tctest] read videos: ' + (e && e.message)); return; }
  if (!name) { say('[tctest] no video found'); return; }
  const src = path.join(dir, name);
  const work = path.join(os.tmpdir(), 'tctest-' + Date.now().toString(36));
  fs.mkdirSync(work, { recursive: true });
  const out = path.join(work, 'out.mp4');
  say('[tctest] source ' + name + ' ' + mb(size) + 'MB');
  const r = await runFfmpeg(['-y', '-i', src, '-vf', 'scale=-2:720', '-c:v', 'libx265', '-crf', '28',
    '-preset', 'medium', '-tag:v', 'hvc1', '-c:a', 'copy', out], 900000);
  if (r.err) { say('[tctest] encode failed: ' + String((r.err && r.err.message) || r.err).slice(0, 120)); return; }
  let after = 0;
  try { after = fs.statSync(out).size; } catch (e) { after = 0; }
  const pct = size ? Math.round((1 - after / size) * 1000) / 10 : 0;
  say('[tctest] encoded ' + mb(after) + 'MB (' + pct + '% smaller)');

  /* المقاييس: SSIM وPSNR بين النسختين، والنتيجة تتكتب في ملف نصي */
  const metricLines = [];
  for (const kind of ['ssim', 'psnr']) {
    const q = await runFfmpeg(['-i', out, '-i', src, '-lavfi', '[0:v][1:v]' + kind, '-f', 'null', '-'], 900000);
    const line = (q.errText.split('\n').filter((l) => l.indexOf(kind.toUpperCase()) !== -1 && l.indexOf('All:') !== -1).pop()
      || q.errText.split('\n').filter((l) => l.indexOf(kind.toUpperCase()) !== -1).pop() || kind + ' n/a').trim();
    metricLines.push(line);
    say('[tctest] ' + line.slice(0, 160));
  }

  /* فريمين من الأصل وفريمين من النسخة: فريم عادي + فريم نص/سلايد، جنب بعض */
  const pub = path.join(process.cwd(), 'public', 'tcframes');
  try { fs.mkdirSync(pub, { recursive: true }); } catch (e) {}
  const durRes = await runFfmpeg(['-i', src], 20000);
  const dm = /Duration:\s+(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(durRes.errText || '');
  const dur = dm ? (Number(dm[1]) * 3600 + Number(dm[2]) * 60 + Number(dm[3])) : 0;
  const times = [Math.max(2, Math.round(dur * 0.08)), Math.max(4, Math.round(dur * 0.55))];
  const made = [];
  for (let i = 0; i < times.length; i += 1) {
    const t = times[i];
    const a = path.join(work, 'a' + i + '.png');
    const b = path.join(work, 'b' + i + '.png');
    const c = path.join(pub, 'compare-' + (i + 1) + '.png');
    await runFfmpeg(['-y', '-ss', String(t), '-i', src, '-frames:v', '1', a], 60000);
    await runFfmpeg(['-y', '-ss', String(t), '-i', out, '-frames:v', '1', b], 60000);
    const h = await runFfmpeg(['-y', '-i', a, '-i', b, '-filter_complex', 'hstack=inputs=2', c], 60000);
    if (!h.err) made.push('compare-' + (i + 1) + '.png@' + t + 's');
  }
  const metrics = ['source: ' + name + ' ' + mb(size) + 'MB', 'encoded: ' + mb(after) + 'MB (' + pct + '% smaller)',
    'frames: ' + times.join('s, ') + 's (left = original, right = compressed)'].concat(metricLines).join('\n') + '\n';
  try { fs.writeFileSync(path.join(pub, 'metrics.txt'), metrics); } catch (e) {}
  say('[tctest] frames written: ' + made.join(' ') + ' | metrics.txt');
  try { fs.rmSync(work, { recursive: true, force: true }); } catch (e) {}
  say('[tctest] temp removed, original untouched');
}

function reclaim({ db, dataDir, getSetting, setSetting, log }) {
  const say0 = log || ((m) => console.log(m));
  if (getSetting('video_audit_v1') !== '1') {
    try { auditVideos({ db, dataDir, say: say0 }); setSetting('video_audit_v1', '1'); } catch (e) { say0('[audit] ' + (e && e.message)); }
  }
  if (getSetting('video_transcode_test_v3') !== '1') {
    setSetting('video_transcode_test_v3', '1');
    say0('[tctest] starting');
    transcodeTest({ db, dataDir, say: say0 }).catch((e) => say0('[tctest] ' + (e && e.message)));
  }
  if (getSetting('space_reclaim_v1') === '1') return { skipped: true };
  const say = log || ((m) => console.log(m));
  const mb = (n) => Math.round(Number(n) / 1048576 * 10) / 10;

  /* ١) كاش صور صفحات الـPDF: بيتولّد تاني لما حد يفتح ملف، مش محتوى */
  let cacheFreed = 0;
  const pdfpages = path.join(dataDir, 'pdfpages');
  try {
    cacheFreed = dirSize(pdfpages);
    fs.rmSync(pdfpages, { recursive: true, force: true });
    fs.mkdirSync(pdfpages, { recursive: true });
  } catch (e) { say('[reclaim] pdfpages: ' + String((e && e.message) || e).slice(0, 80)); }

  /* ٢) تقليم الـWAL بعد checkpoint — مش بيلمس أي صف */
  let walFreed = 0;
  const wal = path.join(dataDir, 'app.db-wal');
  try { walFreed = fs.statSync(wal).size; } catch (e) { walFreed = 0; }
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  } catch (e) { say('[reclaim] wal: ' + String((e && e.message) || e).slice(0, 80)); }

  /* ٣) فحص الفيديوهات — قراءة بس، مفيش حذف */
  const videosDir = path.join(dataDir, 'videos');
  let files = 0, bytes = 0, unlinkedFiles = 0, unlinkedBytes = 0;
  try {
    const used = new Set(db.prepare("SELECT video_path FROM lectures WHERE video_path IS NOT NULL AND video_path <> ''").all()
      .map((r) => path.basename(String(r.video_path))));
    fs.readdirSync(videosDir, { withFileTypes: true }).forEach((e) => {
      if (!e.isFile()) return;
      const full = path.join(videosDir, e.name);
      let st; try { st = fs.statSync(full); } catch (err) { return; }
      files += 1; bytes += st.size;
      if (!used.has(e.name)) { unlinkedFiles += 1; unlinkedBytes += st.size; }
    });
  } catch (e) { say('[reclaim] videos: ' + String((e && e.message) || e).slice(0, 80)); }

  say('[reclaim] pdfpages freed=' + mb(cacheFreed) + 'MB | wal before=' + mb(walFreed) + 'MB | videos: '
    + files + ' file(s) ' + mb(bytes) + 'MB, unlinked ' + unlinkedFiles + ' file(s) ' + mb(unlinkedBytes) + 'MB');
  setSetting('space_reclaim_v1', '1');
  return { cacheFreed, walFreed, files, bytes, unlinkedFiles, unlinkedBytes };
}

module.exports = { reclaim, dirSize };
