'use strict';
/* ضغط ملفات الـPDF اللي على الفوليوم بـghostscript.
   الفوليوم ٥٠٠ ميجا بس، وملفات المحاضرات بتاخد معظمها. الضغط بيحصل على نسخة
   مؤقتة جنب الأصل، ولو الناتج مش أصغر بوضوح (أو gs فشل) بنمسح المؤقت ونسيب
   الأصل زي ما هو. مفيش حذف لأي محتوى، والاسم والمسار ما بيتغيّرش. */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const MIN_BYTES = 1.5 * 1024 * 1024; /* أصغر من كده مش مستاهل وقت المعالج */
const KEEP_RATIO = 0.92; /* لازم يوفّر ٨٪ على الأقل وإلا بنسيب الأصل */
const TIMEOUT_MS = 180000;

function gsCompress(src, dest, timeoutMs) {
  return new Promise((resolve) => {
    const args = [
      '-sDEVICE=pdfwrite',
      '-dCompatibilityLevel=1.5',
      '-dPDFSETTINGS=/ebook',
      '-dDetectDuplicateImages=true',
      '-dNOPAUSE', '-dBATCH', '-dQUIET',
      '-sOutputFile=' + dest,
      src,
    ];
    execFile(process.env.GS_PATH || 'gs', args, { timeout: timeoutMs || TIMEOUT_MS, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ err, stderr: String(stderr || '') });
    });
  });
}

/* بيرجع { changed, before, after, reason } */
async function compressInPlace(fullPath, opts) {
  const options = opts || {};
  let before = 0;
  try { before = fs.statSync(fullPath).size; } catch (e) { return { changed: false, reason: 'missing' }; }
  if (before < (options.minBytes || MIN_BYTES)) return { changed: false, reason: 'small', before };
  const tmp = path.join(path.dirname(fullPath), '.gz-' + path.basename(fullPath) + '-' + Date.now().toString(36));
  const r = await gsCompress(fullPath, tmp, options.timeoutMs);
  let after = 0;
  try { after = fs.statSync(tmp).size; } catch (e) { after = 0; }
  if (r.err || !after || after > before * (options.keepRatio || KEEP_RATIO)) {
    try { fs.unlinkSync(tmp); } catch (e) { /* already gone */ }
    return { changed: false, reason: r.err ? 'gs-failed' : 'no-gain', before, after };
  }
  try {
    fs.renameSync(tmp, fullPath);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (e2) { /* already gone */ }
    return { changed: false, reason: 'rename-failed', before };
  }
  return { changed: true, before, after };
}

module.exports = { compressInPlace, gsCompress, MIN_BYTES, KEEP_RATIO };
