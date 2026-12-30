/* Opens a file inside the page the student is already on: a full-screen overlay with the
   browser's own viewer (fit width), no navigation and no extra step. */
(function () {
  var box = null;
  var frame = null;
  var titleEl = null;
  var dlEl = null;
  var openLink = null;
  var lastFocus = null;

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
      '<div class="fov__stage"><div class="fov__spin" data-fov-spin></div><iframe class="fov__frame" data-fov-frame title="" loading="eager"></iframe></div>'
    ].join('');
    document.body.appendChild(box);
    frame = box.querySelector('[data-fov-frame]');
    titleEl = box.querySelector('[data-fov-title]');
    dlEl = box.querySelector('[data-fov-download]');
    openLink = box.querySelector('[data-fov-open]');
    frame.addEventListener('load', function () {
      var spin = box.querySelector('[data-fov-spin]');
      if (spin) spin.hidden = true;
    });
    box.addEventListener('click', function (e) {
      if (e.target === box || e.target.closest('[data-fov-close]')) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && box && !box.hidden) close();
    });
    return box;
  }

  function open(id, title) {
    build();
    var spin = box.querySelector('[data-fov-spin]');
    if (spin) spin.hidden = false;
    lastFocus = document.activeElement;
    titleEl.textContent = title || 'الملف';
    frame.title = title || 'الملف';
    frame.src = '/files/' + id + '/content#view=FitH&pagemode=none&navpanes=0';
    dlEl.href = '/files/' + id + '/content?download=1';
    openLink.href = '/files/' + id + '/content';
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
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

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
