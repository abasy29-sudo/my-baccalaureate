/* In-site PDF viewer (PDF.js, bundled with the app). Zoom and download are ours. */
import * as pdfjs from '/static/vendor/pdfjs/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = '/static/vendor/pdfjs/pdf.worker.min.mjs';

const root = document.querySelector('.pdfview');
if (root) {
  const src = root.getAttribute('data-src');
  const host = root.querySelector('.pdfview__pages');
  const zoomLabel = root.querySelector('.pdfview__zoom');
  const pageLabel = root.querySelector('.pdfview__count');
  let doc = null;
  let scale = 1;
  let base = 1;

  const render = async () => {
    if (!doc) return;
    host.innerHTML = '';
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (let i = 1; i <= doc.numPages; i += 1) {
      const page = await doc.getPage(i);
      const viewport = page.getViewport({ scale: base * scale });
      const wrap = document.createElement('div');
      wrap.className = 'pdfview__page';
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;
      wrap.appendChild(canvas);
      host.appendChild(wrap);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
    }
    if (zoomLabel) zoomLabel.textContent = `${Math.round(scale * 100)}%`;
  };

  const fit = () => {
    if (!doc) return;
    const first = host.querySelector('canvas');
    const width = host.clientWidth - 24;
    if (first && width > 0) {
      base = width / (first.width / Math.min(window.devicePixelRatio || 1, 2));
      base = Math.max(base, 0.4);
    }
    scale = 1;
  };

  pdfjs.getDocument({ url: src }).promise.then(async (loaded) => {
    doc = loaded;
    if (pageLabel) pageLabel.textContent = `${doc.numPages} صفحة`;
    await render();
    fit();
    await render();
  }).catch(() => {
    host.innerHTML = '<p class="empty-inline">تعذّر عرض الملف هنا. استخدم زرار التحميل.</p>';
  });

  root.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.getAttribute('data-act');
    if (act === 'in') scale = Math.min(scale * 1.25, 4);
    if (act === 'out') scale = Math.max(scale / 1.25, 0.5);
    if (act === 'fit') fit();
    if (act === 'in' || act === 'out' || act === 'fit') await render();
  });
}
