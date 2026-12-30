/* Opens a file inside the page the student is already on, with no navigation and no extra step.
   On a computer the browser's own PDF viewer fills the overlay. On a phone that viewer is blank
   (Chrome on Android) or shows a single page (Safari), so there the same file is shown as a
   column of page pictures rendered by the server, which scrolls and zooms like a normal page. */
(function () {
  var box = null;
  var frame = null;
  var pagesBox = null;
  var noteEl = null;
  var titleEl = null;
  var dlEl = null;
  var openLink = null;
  var lastFocus = null;
  var currentId = null;
  var pagesLoaded = 0;

  function onPhone() {
    if (/Android|iPhone|iPad|iPod|Mobile|Opera Mini/i.test(navigator.userAgent)) return true;
    return navigator.maxTouchPoints > 1 && window.matchMedia('(max-width: 900px)').matches;
  }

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
      '  <span class="fov__spacer"></span>',
      '  <a class="btn btn--ghost btn--sm" data-fov-open target="_blank" rel="noopener">افتح في صفحة منفصلة</a>',
      '  <a class="btn btn--primary btn--sm" data-fov-download>تحميل</a>',
      '</div>',
      '<div class="fov__stage">',
      '  <div class="fov__spin" data-fov-spin></div>',
      '  <div class="fov__note" data-fov-note hidden></div>',
      '  <iframe class="fov__frame" data-fov-frame title="" loading="eager"></iframe>',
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
    frame.addEventListener('load', function () {
      if (frame.getAttribute('src') === 'about:blank') return;
      var spin = box.querySelector('[data-fov-spin]');
      if (spin) spin.hidden = true;
    });
    box.addEventListener('click', function (e) {
      if (e.target === box || e.target.closest('[data-fov-close]')) close();
      var shot = e.target.closest('[data-fov-shot]');
      if (shot) {
        var wrap = shot.parentNode;
        if (wrap) wrap.classList.toggle('is-zoomed');
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && box && !box.hidden) close();
    });
    return box;
  }

  function reset() {
    var spin = box.querySelector('[data-fov-spin]');
    if (spin) spin.hidden = false;
    if (noteEl) { noteEl.hidden = true; noteEl.textContent = ''; }
    frame.style.display = 'none';
    pagesBox.style.display = 'none';
    pagesBox.innerHTML = '';
    pagesLoaded = 0;
  }

  function openFrame(id, title) {
    reset();
    frame.style.display = 'block';
    frame.title = title;
    frame.src = '/files/' + id + '/content#view=FitH&pagemode=none&navpanes=0';
  }

  function openPages(id, title) {
    reset();
    pagesBox.style.display = 'flex';
    var spin = box.querySelector('[data-fov-spin]');
    fetch('/files/' + id + '/pages', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (meta) {
        if (spin) spin.hidden = true;
        if (!meta || !meta.pages) return pagesUnavailable();
        var frag = document.createDocumentFragment();
        for (var i = 1; i <= meta.pages; i++) {
          var wrap = document.createElement('div');
          wrap.className = 'fov__pagewrap';
          var img = document.createElement('img');
          img.className = 'fov__page';
          img.setAttribute('data-fov-shot', '1');
          img.loading = i <= 3 ? 'eager' : 'lazy';
          img.decoding = 'async';
          img.alt = title + ' — صفحة ' + i;
          img.src = '/files/' + id + '/pages/' + i + '?w=1400';
          wrap.appendChild(img);
          frag.appendChild(wrap);
          pagesLoaded++;
        }
        pagesBox.appendChild(frag);
        box.setAttribute('data-pages', String(meta.pages));
      })
      .catch(function () {
        if (spin) spin.hidden = true;
        pagesUnavailable();
      });
  }

  function pagesUnavailable() {
    if (!noteEl) return;
    noteEl.hidden = false;
    noteEl.textContent = 'الملف مش بيتعرض جوه الصفحة على الجهاز ده. استخدم «افتح في صفحة منفصلة» أو «تحميل».';
    if (openLink) openLink.classList.add('btn--primary');
  }

  function open(id, title) {
    build();
    currentId = id;
    lastFocus = document.activeElement;
    titleEl.textContent = title || 'الملف';
    dlEl.href = '/files/' + id + '/content?download=1';
    openLink.href = '/files/' + id + '/content';
    var forcePages = /(?:^|[#&?])pages=1/.test(location.hash + location.search);
    if (forcePages || onPhone()) openPages(id, title || 'الملف');
    else openFrame(id, title || 'الملف');
    box.hidden = false;
    document.documentElement.classList.add('fov-open');
    var closeBtn = box.querySelector('[data-fov-close]');
    if (closeBtn) closeBtn.focus();
  }

  function close() {
    if (!box) return;
    box.hidden = true;
    document.documentElement.classList.remove('fov-open');
    frame.src = 'about:blank';
    pagesBox.innerHTML = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  /* a direct link to one file: /files#fov=25 opens it straight away */
  function openFromHash() {
    var m = /^#fov=(\d+)$/.exec(location.hash || '');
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
