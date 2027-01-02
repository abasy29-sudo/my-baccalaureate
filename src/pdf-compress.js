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

/* عدد صفحات الـPDF — بنقارن قبل وبعد، ولو اتغيّر بنرفض الناتج.
   الضغط مش مسموح يضيّع صفحة واحدة من محاضرة. */
function pdfPages(fullPath) {
  return new Promise((resolve) => {
    execFile(process.env.PDFINFO_PATH || 'pdfinfo', [fullPath], { timeout: 30000, maxBuffer: 1024 * 1024 }, (err, stdout) => {
      if (err) return resolve(null);
      const m = /Pages:\s+(\d+)/i.exec(String(stdout || ''));
      resolve(m ? Number(m[1]) : null);
    });
  });
}

function gsCompress(src, dest, opts) {
  const options = typeof opts === 'number' ? { timeoutMs: opts } : (opts || {});
  const q = Number(options.jpegQuality) || 0;
  const dpi = Number(options.resolution) || 0;
  const args = [
    '-sDEVICE=pdfwrite',
    '-dCompatibilityLevel=1.5',
    '-dPDFSETTINGS=/ebook',
    '-dDetectDuplicateImages=true',
    '-dNOPAUSE', '-dBATCH', '-dQUIET',
  ];
  /* جودة الصور: q75 مع ١٥٠ dpi — الصور تفضل مقروءة والنص واضح */
  if (q) {
    args.push('-dAutoFilterColorImages=false', '-dColorImageFilter=/DCTEncode', '-dJPEGQ=' + q);
    args.push('-dAutoFilterGrayImages=false', '-dGrayImageFilter=/DCTEncode');
  }
  if (dpi) {
    args.push('-dDownsampleColorImages=true', '-dColorImageDownsampleType=/Bicubic', '-dColorImageResolution=' + dpi);
    args.push('-dDownsampleGrayImages=true', '-dGrayImageDownsampleType=/Bicubic', '-dGrayImageResolution=' + dpi);
  }
  args.push('-sOutputFile=' + dest, src);
  const timeoutMs = options.timeoutMs;
  return new Promise((resolve) => {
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
  const pagesBefore = await pdfPages(fullPath);
  const r = await gsCompress(fullPath, tmp, { timeoutMs: options.timeoutMs, jpegQuality: options.jpegQuality, resolution: options.resolution });
  let after = 0;
  try { after = fs.statSync(tmp).size; } catch (e) { after = 0; }
  const pagesAfter = after ? await pdfPages(tmp) : null;
  if (!r.err && after && pagesBefore !== null && pagesAfter !== null && pagesBefore !== pagesAfter) {
    try { fs.unlinkSync(tmp); } catch (e) { /* already gone */ }
    return { changed: false, reason: 'page-count-changed', before, after, pagesBefore, pagesAfter };
  }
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

module.exports = { compressInPlace, gsCompress, pdfPages, MIN_BYTES, KEEP_RATIO };
