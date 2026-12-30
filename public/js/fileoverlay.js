/* Opens a file inside the page the student is already on, with no navigation and no extra step.
   PDFs are drawn with PDF.js onto canvases (one page at a time, as the student scrolls): an
   <iframe> with the browser's own viewer stays black inside the app's WebView and on Android
   Chrome, so the pages are painted here instead. */
(function () {
  var PDFJS_LOCAL = '/static/vendor/pdfjs5/pdf.min.mjs';
  var PDFJS_WORKER = '/static/vendor/pdfjs5/pdf.worker.min.mjs';
  var box = null;
  var frame = null;
  var pagesBox = null;
  var noteEl = null;
  var titleEl = null;
  var dlEl = null;
  var openLink = null;
  var lastFocus = null;
  var doc = null;
  var observer = null;
  var renderQueue = [];

  function build() {
    if (box) return box;
    box = document.createElement('div');
    box.className = 'fov';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.hidden = true;
    box.innerHTML = [
      '<div class="fov__bar">',
      '  <button type="button" class="fov__close" data-fov-close aria-label="إغلاق">',
      '    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
      '  </button>',
      '  <strong class="fov__title" data-fov-title></strong>',
      '  <span class="fov__count" data-fov-count></span>',
      '  <span class="fov__spacer"></span>',
      '  <a class="btn btn--ghost btn--sm" data-fov-open target="_blank" rel="noopener">افتح في صفحة منفصلة</a>',
      '  <a class="btn btn--primary btn--sm" data-fov-download>تحميل</a>',
      '</div>',
      '<div class="fov__stage">',
      '  <div class="fov__spin" data-fov-spin></div>',
      '  <div class="fov__note" data-fov-note hidden></div>',
      '  <iframe class="fov__frame" data-fov-frame title="" loading="eager" hidden></iframe>',
      '  <div class="fov__pages" data-fov-pages hidden></div>',
      '</div>'
    ].join('');
    document.body.appendChild(box);
    frame = box.querySelector('[data-fov-frame]');
    pagesBox = box.querySelector('[data-fov-pages]');
    noteEl = box.querySelector('[data-fov-note]');
    titleEl = box.querySelector('[data-fov-title]');
    dlEl = box.querySelector('[data-fov-download]');
    openLink = box.querySelector('[data-fov-open]');
    box.addEventListener('click', function (e) {
      if (e.target === box || e.target.closest('[data-fov-close]')) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && box && !box.hidden) close();
    });
    return box;
  }

  function spinner(on) {
    var spin = box.querySelector('[data-fov-spin]');
    if (spin) spin.hidden = !on;
  }

  function showNote(text) {
    if (!noteEl) return;
    noteEl.hidden = false;
    noteEl.textContent = text;
  }

  function reset() {
    spinner(true);
    if (noteEl) { noteEl.hidden = true; noteEl.textContent = ''; }
    if (observer) { observer.disconnect(); observer = null; }
    frame.hidden = true;
    frame.src = 'about:blank';
    pagesBox.hidden = true;
    pagesBox.innerHTML = '';
    doc = null;
    renderQueue = [];
    var count = box.querySelector('[data-fov-count]');
    if (count) count.textContent = '';
  }

  /* the browser's own viewer, only if PDF.js itself cannot be loaded */
  function fallbackFrame(id, title) {
    pagesBox.hidden = true;
    frame.hidden = false;
    frame.title = title;
    frame.src = '/files/' + id + '/content#view=FitH&pagemode=none&navpanes=0';
  }

  function renderPage(num, canvas, page) {
    var boxWidth = pagesBox.clientWidth || 360;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var base = page.getViewport({ scale: 1 });
    var scale = (boxWidth / base.width) * dpr;
    var viewport = page.getViewport({ scale: scale });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.style.width = '100%';
    canvas.style.height = 'auto';
    var ctx = canvas.getContext('2d');
    var task;
    try {
      task = page.render({ canvas: canvas, canvasContext: ctx, viewport: viewport });
    } catch (e) {
      task = page.render({ canvasContext: ctx, viewport: viewport });
    }
    return task.promise;
  }

  function mountPages() {
    var total = doc.numPages;
    var count = box.querySelector('[data-fov-count]');
    if (count) count.textContent = total + ' صفحة';
    pagesBox.hidden = false;
    spinner(false);
    for (var i = 1; i <= total; i++) {
      var wrap = document.createElement('div');
      wrap.className = 'fov__pagewrap';
      wrap.setAttribute('data-page', String(i));
      var canvas = document.createElement('canvas');
      canvas.className = 'fov__page';
      wrap.appendChild(canvas);
      pagesBox.appendChild(wrap);
    }
    if (!('IntersectionObserver' in window)) {
      renderQueue = Array.prototype.slice.call(pagesBox.children);
      renderNext();
      return;
    }
    observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var wrap = entry.target;
        if (wrap.getAttribute('data-done') === '1') { observer.unobserve(wrap); return; }
        renderQueue.push(wrap);
        renderNext();
      });
    }, { root: pagesBox, rootMargin: '600px 0px' });
    Array.prototype.forEach.call(pagesBox.children, function (wrap) { observer.observe(wrap); });
  }

  function renderNext() {
    if (!doc || !renderQueue.length) return;
    var wrap = renderQueue.shift();
    if (!wrap || wrap.getAttribute('data-done') === '1' || wrap.getAttribute('data-busy') === '1') return renderNext();
    wrap.setAttribute('data-busy', '1');
    var num = Number(wrap.getAttribute('data-page'));
    var canvas = wrap.querySelector('canvas');
    doc.getPage(num).then(function (page) {
      return renderPage(num, canvas, page);
    }).then(function () {
      wrap.setAttribute('data-done', '1');
      wrap.removeAttribute('data-busy');
      renderNext();
    }).catch(function () {
      wrap.removeAttribute('data-busy');
      wrap.textContent = 'الصفحة ' + num + ' مش عايزة تتعرض.';
      renderNext();
    });
  }

  /* PDF.js is served from this site itself (public/vendor/pdfjs5), so it works even on a
     network that blocks the CDNs */
  function loadPdfJs() {
    return new Promise(function (resolve) {
      if (window.pdfjsLib) return resolve(true);
      import(PDFJS_LOCAL).then(function (mod) {
        window.pdfjsLib = mod.default || mod;
        resolve(Boolean(window.pdfjsLib));
      }).catch(function () { resolve(false); });
    });
  }

  function openWithPdfJs(id, title) {
    spinner(true);
    return loadPdfJs().then(function (ok) {
      if (!ok) {
        spinner(false);
        showNote('مكتبة عرض الملفات مش متاحة دلوقتي. استخدم «افتح في صفحة منفصلة» أو «تحميل».');
        return fallbackFrame(id, title);
      }
      return startPdf(id, title);
    });
  }

  function startPdf(id, title) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    window.pdfjsLib.getDocument({
      url: '/files/' + id + '/content',
      isEvalSupported: false,
      withCredentials: true
    }).promise.then(function (loaded) {
      doc = loaded;
      mountPages();
    }).catch(function (err) {
      spinner(false);
      showNote('الملف مش عايز يتعرض جوه الصفحة (' + ((err && err.message) || 'خطأ') + '). استخدم «افتح في صفحة منفصلة» أو «تحميل».');
    });
  }

  function open(id, title) {
    build();
    lastFocus = document.activeElement;
    reset();
    titleEl.textContent = title || 'الملف';
    dlEl.href = '/files/' + id + '/content?download=1';
    openLink.href = '/files/' + id + '/content';
    box.hidden = false;
    document.documentElement.classList.add('fov-open');
    var closeBtn = box.querySelector('[data-fov-close]');
    if (closeBtn) closeBtn.focus();
    openWithPdfJs(id, title || 'الملف');
  }

  function close() {
    if (!box) return;
    box.hidden = true;
    document.documentElement.classList.remove('fov-open');
    reset();
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  /* a direct link to one file: /files#fov=25 opens it straight away */
  function openFromHash() {
    var m = /^#fov=(\d+)/.exec(location.hash || '');
    if (m) open(m[1], '');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', openFromHash);
  else openFromHash();

  document.addEventListener('click', function (e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest('a[href^="/library/f/"]');
    if (!a) return;
    var m = a.getAttribute('href').match(/^\/library\/f\/(\d+)/);
    if (!m) return;
    e.preventDefault();
    var t = (a.querySelector('strong') || a).textContent.replace(/\s+/g, ' ').trim();
    open(m[1], t);
  }, true);
})();
