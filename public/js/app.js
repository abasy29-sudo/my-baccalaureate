/* My Baccalaureate — shell behaviour (theme, drawer, prefs) */
(function () {
  const root = document.documentElement;
  const themeBtn = document.querySelector('[data-theme-toggle]');
  const menuBtn = document.getElementById('menuBtn');
  const sidebar = document.getElementById('sidebar');
  const scrim = document.getElementById('scrim');

  function applyTheme(theme) {
    root.dataset.theme = theme;
    try { localStorage.setItem('mb-theme', theme); } catch (e) {}
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#05070f' : '#f4f6fc');
    if (themeBtn) themeBtn.innerHTML = theme === 'dark'
      ? '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4"/></svg>'
      : '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/></svg>';
  }

  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      fetch('/api/prefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme: next }),
      }).catch(() => {});
    });
  }

  function closeDrawer() {
    if (sidebar) sidebar.classList.remove('is-open');
    if (scrim) scrim.hidden = true;
  }
  if (menuBtn) {
    menuBtn.addEventListener('click', () => {
      const open = sidebar.classList.toggle('is-open');
      scrim.hidden = !open;
    });
  }
  if (scrim) scrim.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });

  // flash messages that came back in the URL get cleaned up
  if (location.search.includes('notice=') || location.search.includes('error=') || location.search.includes('err=')) {
    const url = new URL(location.href);
    ['notice', 'error', 'err'].forEach((k) => url.searchParams.delete(k));
    history.replaceState({}, '', url.pathname + (url.searchParams.toString() ? '?' + url.searchParams : ''));
  }
})();

/* ── install the app (PWA) ─────────────────────────────────────────── */
(function () {
  var deferred = null;
  var chip = null;
  window.__mbInstallable = false;

  function removeChip() { if (chip && chip.parentNode) chip.parentNode.removeChild(chip); chip = null; }

  function showChip() {
    if (chip || !deferred) return;
    chip = document.createElement('div');
    chip.className = 'install-chip';
    chip.innerHTML = '<span class="install-chip__txt">ثبّت التطبيق على جهازك</span>'
      + '<button type="button" class="btn btn--primary btn--sm" data-install-go>ثبّت</button>'
      + '<button type="button" class="install-chip__x" data-install-no aria-label="إغلاق">×</button>';
    document.body.appendChild(chip);
    chip.addEventListener('click', function (e) {
      if (e.target.closest('[data-install-no]')) { removeChip(); return; }
      if (e.target.closest('[data-install-go]')) {
        var p = deferred;
        deferred = null;
        removeChip();
        if (p) p.prompt().then(function () { return p.userChoice; }).catch(function () {});
      }
    });
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    window.__mbInstallable = true;
    showChip();
  });
  window.addEventListener('appinstalled', function () { window.__mbInstallable = false; removeChip(); });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function () {});
    });
  }

  /* ── كمّل سماع: شريط صغير في كل صفحة يرجعك للصوت اللي وقفته ───── */
  (function audioResume() {
    if (location.pathname.indexOf('/audio') === 0) return;
    let st = null;
    try { st = JSON.parse(localStorage.getItem('mb-quran') || 'null'); } catch (e) { st = null; }
    if (!st || !st.surah || !(st.time > 20)) return;
    const mm = Math.floor(st.time / 60), ss = String(Math.floor(st.time % 60)).padStart(2, '0');
    const chip = document.createElement('div');
    chip.className = 'bz-resume';
    chip.innerHTML = '<button type="button" class="bz-resume__go">▶ <span></span></button>'
      + '<button type="button" class="bz-resume__x" aria-label="إخفاء">×</button>';
    chip.querySelector('.bz-resume__go span').textContent = 'كمّل سماع ' + (st.name || 'الصوت') + ' — ' + mm + ':' + ss;
    chip.querySelector('.bz-resume__go').addEventListener('click', () => {
      location.href = '/audio?tab=quran&surah=' + encodeURIComponent(st.surah) + '&t=' + Math.floor(st.time);
    });
    chip.querySelector('.bz-resume__x').addEventListener('click', () => {
      try { localStorage.removeItem('mb-quran'); } catch (e) {}
      chip.remove();
    });
    document.body.appendChild(chip);
  })();

  /* ── أوفلاين: شريط صغير بيقول للطالب إنه بيشوف نسخة مخزّنة، وبيختفي أول ما النت يرجع ── */
  (function () {
    if (!('onLine' in navigator)) return;
    var bar = null;
    function show() {
      if (bar) return;
      bar = document.createElement('div');
      bar.className = 'bz-offline';
      bar.setAttribute('role', 'status');
      bar.innerHTML = '<b>أنت أوفلاين</b> — بتشوف الصفحات اللي فتحتها قبل كده. أول ما النت يرجع كل حاجة تتحدّث لوحدها.';
      document.body.appendChild(bar);
    }
    function hide() {
      if (!bar) return;
      bar.remove();
      bar = null;
    }
    if (!navigator.onLine) setTimeout(show, 400);
    window.addEventListener('offline', show);
    window.addEventListener('online', hide);
  })();

})();
