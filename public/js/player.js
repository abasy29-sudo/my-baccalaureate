/* My Baccalaureate — lecture player (YouTube IFrame API + HTML5 video) */
(function () {
  const root = document.getElementById('player');
  if (!root) return;

  const kind = root.dataset.kind;
  const lectureId = Number(root.dataset.lecture);
  const startAt = Number(root.dataset.position) || 0;
  const stage = document.getElementById('stage');
  const overlay = document.getElementById('overlay');
  const bigPlay = document.getElementById('bigPlay');
  const flashEl = document.getElementById('flash');
  const playBtn = document.getElementById('playBtn');
  const seek = document.getElementById('seek');
  const played = document.getElementById('played');
  const knob = document.getElementById('knob');
  const timeLabel = document.getElementById('timeLabel');
  const volInput = document.getElementById('vol');
  const muteBtn = document.getElementById('muteBtn');
  const speedBtn = document.getElementById('speedBtn');
  const speedMenu = document.getElementById('speedMenu');
  const lockBtn = document.getElementById('lockBtn');
  const lockedBadge = document.getElementById('lockedBadge');
  const fsBtn = document.getElementById('fsBtn');
  const noteForm = document.getElementById('noteForm');
  const noteBody = document.getElementById('noteBody');
  const noteTimeEl = document.getElementById('noteTime');
  const notesEl = document.getElementById('notes');
  const noteCount = document.getElementById('noteCount');
  const favBtn = document.getElementById('favBtn');
  const favLabel = document.getElementById('favLabel');
  const doneBtn = document.getElementById('doneBtn');
  const doneLabel = document.getElementById('doneLabel');

  const ICON_PLAY = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M10 8.5 16 12l-6 3.5z"/></svg>';
  const ICON_PAUSE = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M10 8.5v7M14 8.5v7"/></svg>';
  const ICON_VOL = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3l4 3.5v-12L7 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6"/></svg>';
  const ICON_MUTE = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3l4 3.5v-12L7 9.5z"/><path d="m15.5 9.5 4 5M19.5 9.5l-4 5"/></svg>';

  let duration = Number(root.dataset.duration) || 0;
  let lastPos = startAt;
  let rate = 1;
  let lastVolume = 1;
  let ready = false;
  let seeking = false;
  let resumed = false;
  let idleTimer = null;

  function fmt(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const two = (n) => String(n).padStart(2, '0');
    return h > 0 ? h + ':' + two(m) + ':' + two(r) : m + ':' + two(r);
  }

  function flash(text) {
    flashEl.textContent = text;
    flashEl.classList.add('is-on');
    clearTimeout(flash._t);
    flash._t = setTimeout(() => flashEl.classList.remove('is-on'), 900);
  }

  /* ── adapters ─────────────────────────────────────────────────── */
  let yt = null;
  let bootHook = null;
  const video = document.getElementById('video');
  let adapter = null;

  function html5Adapter() {
    return {
      play: () => video.play().catch(() => {}),
      pause: () => video.pause(),
      playing: () => !video.paused && !video.ended,
      seek: (t) => { video.currentTime = Math.max(0, Math.min(t, (video.duration || duration || 0) - 0.2)); },
      time: () => video.currentTime || 0,
      length: () => video.duration || duration || 0,
      volume: () => video.volume,
      setVolume: (v) => { video.volume = Math.max(0, Math.min(1, v)); video.muted = video.volume === 0; },
      muted: () => video.muted,
      setMuted: (m) => { video.muted = m; },
      rate: (r) => { try { video.playbackRate = r; } catch (e) {} },
      buffered: () => {
        try { return video.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0; } catch (e) { return 0; }
      },
    };
  }

  function youtubeAdapter() {
    return {
      play: () => yt.playVideo(),
      pause: () => yt.pauseVideo(),
      playing: () => yt.getPlayerState && yt.getPlayerState() === 1,
      seek: (t) => yt.seekTo(Math.max(0, t), true),
      time: () => (yt.getCurrentTime ? yt.getCurrentTime() : 0),
      length: () => (yt.getDuration ? yt.getDuration() : duration),
      volume: () => (yt.getVolume ? yt.getVolume() / 100 : 1),
      setVolume: (v) => { if (yt.setVolume) { yt.setVolume(Math.round(Math.max(0, Math.min(1, v)) * 100)); if (v > 0) yt.unMute(); } },
      muted: () => (yt.isMuted ? yt.isMuted() : false),
      setMuted: (m) => { if (!yt) return; if (m) yt.mute(); else yt.unMute(); },
      rate: (r) => { if (yt.setPlaybackRate) yt.setPlaybackRate(Math.min(r, 2)); },
      buffered: () => { try { return yt.getVideoLoadedFraction() * (yt.getDuration() || 0); } catch (e) { return 0; } },
    };
  }

  /* ── UI refresh ───────────────────────────────────────────────── */
  function paint() {
    if (!adapter) return;
    const len = adapter.length() || duration || 0;
    const cur = adapter.time() || 0;
    if (len) duration = len;
    const pct = len ? Math.min(100, (cur / len) * 100) : 0;
    played.style.width = pct + '%';
    knob.style.insetInlineStart = pct + '%';
    seek.setAttribute('aria-valuenow', String(Math.round(pct)));
    timeLabel.textContent = fmt(cur) + ' / ' + fmt(len);
    noteTimeEl.textContent = fmt(cur);
    playBtn.innerHTML = adapter.playing() ? ICON_PAUSE : ICON_PLAY;
    if (overlay) overlay.hidden = adapter.playing() || seeking;
    if (adapter.muted() || adapter.volume() === 0) muteBtn.innerHTML = ICON_MUTE;
    else muteBtn.innerHTML = ICON_VOL;
  }

  setInterval(() => { if (ready) paint(); }, 400);

  /* ── progress persistence ─────────────────────────────────────── */
  let lastSaved = 0;
  let watchedAccum = 0;
  setInterval(() => { if (ready && adapter && adapter.playing()) watchedAccum += 1; }, 1000);

  function saveProgress(force) {
    if (!adapter || !lectureId) return;
    const cur = adapter.time() || 0;
    const len = adapter.length() || duration || 0;
    if (!force && Math.abs(cur - lastSaved) < 4) return;
    lastSaved = cur;
    const done = len > 0 && cur / len > 0.95 ? 1 : 0;
    const watched = Math.min(Math.round(watchedAccum), 600);
    watchedAccum = 0;
    const payload = JSON.stringify({ lectureId: lectureId, position: cur, duration: len, completed: done, watched });
    if (force && navigator.sendBeacon) {
      navigator.sendBeacon('/api/progress', new Blob([payload], { type: 'application/json' }));
    } else {
      fetch('/api/progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload }).catch(() => {});
    }
  }
  setInterval(() => { if (ready && adapter && adapter.playing()) saveProgress(false); }, 5000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveProgress(true); });
  window.addEventListener('pagehide', () => saveProgress(true));

  /* ── controls ─────────────────────────────────────────────────── */
  function togglePlay() {
    if (!adapter) { if (bootHook) bootHook(); return; }
    if (!adapter.playing() && window.__playWatch) window.__playWatch();
    if (adapter.playing()) adapter.pause(); else adapter.play();
    setTimeout(paint, 60);
    showControls();
  }
  playBtn.addEventListener('click', togglePlay);
  if (bigPlay) bigPlay.addEventListener('click', togglePlay);

  function nudge(delta) {
    if (!adapter) return;
    const len = adapter.length() || duration;
    const target = Math.max(0, Math.min(adapter.time() + delta, len - 0.5));
    adapter.seek(target);
    flash((delta > 0 ? '+' : '') + delta + 's');
    paint();
  }
  document.getElementById('back10').addEventListener('click', () => nudge(-10));
  document.getElementById('fwd10').addEventListener('click', () => nudge(10));

  function seekToFraction(f) {
    if (!adapter) return;
    const len = adapter.length() || duration;
    if (!len) return;
    adapter.seek(Math.max(0, Math.min(1, f)) * len);
    paint();
  }

  function pointerFraction(e) {
    const rect = seek.getBoundingClientRect();
    const rtl = getComputedStyle(document.documentElement).direction === 'rtl';
    let x = e.clientX - rect.left;
    if (rtl) x = rect.width - x;
    return Math.max(0, Math.min(1, x / rect.width));
  }

  seek.addEventListener('pointerdown', (e) => {
    seeking = true;
    try { seek.setPointerCapture(e.pointerId); } catch (err) { /* synthetic or already released */ }
    seekToFraction(pointerFraction(e));
  });
  seek.addEventListener('pointermove', (e) => { if (seeking) seekToFraction(pointerFraction(e)); });
  seek.addEventListener('pointerup', (e) => {
    seeking = false;
    seekToFraction(pointerFraction(e));
    saveProgress(true);
    paint();
  });

  volInput.addEventListener('input', () => {
    const v = Number(volInput.value);
    if (v > 0) lastVolume = v;
    if (adapter) { adapter.setVolume(v); adapter.setMuted(v === 0); }
    flash(Math.round(v * 100) + '%');
    paint();
  });
  muteBtn.addEventListener('click', () => {
    if (!adapter) return;
    const muted = adapter.muted() || adapter.volume() === 0;
    adapter.setMuted(!muted);
    adapter.setVolume(muted ? (lastVolume || 0.8) : 0);
    volInput.value = muted ? String(lastVolume || 0.8) : '0';
    paint();
  });

  speedBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    speedMenu.hidden = !speedMenu.hidden;
  });
  speedMenu.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-rate]');
    if (!btn) return;
    rate = Number(btn.dataset.rate);
    if (adapter) adapter.rate(rate);
    speedBtn.textContent = rate + '×';
    [...speedMenu.querySelectorAll('button')].forEach((b) => b.classList.toggle('is-active', Number(b.dataset.rate) === rate));
    speedMenu.hidden = true;
    flash(rate + '×');
  });
  document.addEventListener('click', () => { speedMenu.hidden = true; });

  document.getElementById('noteBtn').addEventListener('click', () => {
    noteBody.focus();
    flash(fmt(adapter ? adapter.time() : 0));
  });

  lockBtn.addEventListener('click', () => {
    root.classList.add('is-locked');
    lockedBadge.hidden = false;
    showControls(true);
  });
  lockedBadge.addEventListener('click', () => {
    root.classList.remove('is-locked');
    lockedBadge.hidden = true;
    showControls();
  });

  fsBtn.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (stage.requestFullscreen) stage.requestFullscreen();
    else if (stage.webkitRequestFullscreen) stage.webkitRequestFullscreen();
  });

  /* ── idle / controls visibility ───────────────────────────────── */
  function showControls(force) {
    root.classList.remove('is-idle');
    clearTimeout(idleTimer);
    if (force) return;
    idleTimer = setTimeout(() => {
      if (adapter && adapter.playing() && !root.classList.contains('is-locked')) root.classList.add('is-idle');
    }, 2600);
  }
  stage.addEventListener('mousemove', () => showControls());
  stage.addEventListener('touchstart', () => showControls(), { passive: true });

  /* ── gestures ─────────────────────────────────────────────────── */
  const hit = document.createElement('div');
  hit.className = 'player__hit';
  stage.appendChild(hit);

  let tapTimer = null;
  let pressTimer = null;
  let pointer = null;
  let gesture = null;

  hit.addEventListener('pointerdown', (e) => {
    if (root.classList.contains('is-locked')) {
      flash('🔒');
      return;
    }
    pointer = { x: e.clientX, y: e.clientY, t: Date.now(), time: adapter ? adapter.time() : 0, vol: adapter ? adapter.volume() : 1 };
    gesture = null;
    pressTimer = setTimeout(() => {
      if (!pointer) return;
      gesture = 'speed';
      if (adapter) adapter.rate(2);
      flash('2× ▶▶');
    }, 520);
  });

  hit.addEventListener('pointermove', (e) => {
    if (!pointer || root.classList.contains('is-locked')) return;
    const dx = e.clientX - pointer.x;
    const dy = e.clientY - pointer.y;
    if (!gesture && Math.abs(dx) > 26 && Math.abs(dx) > Math.abs(dy)) {
      gesture = 'seek';
      clearTimeout(pressTimer);
    }
    if (!gesture && Math.abs(dy) > 26 && Math.abs(dy) > Math.abs(dx)) {
      gesture = 'volume';
      clearTimeout(pressTimer);
    }
    if (gesture === 'seek' && adapter) {
      const rect = hit.getBoundingClientRect();
      const delta = (dx / rect.width) * (adapter.length() || duration || 0) * 0.6;
      flash((delta > 0 ? '+' : '') + Math.round(delta) + 's');
    }
    if (gesture === 'volume' && adapter) {
      const v = Math.max(0, Math.min(1, pointer.vol - dy / 180));
      adapter.setVolume(v);
      volInput.value = String(v);
      flash(Math.round(v * 100) + '%');
    }
  });

  hit.addEventListener('pointerup', (e) => {
    clearTimeout(pressTimer);
    if (!pointer) return;
    const dx = e.clientX - pointer.x;
    const held = Date.now() - pointer.t;
    if (gesture === 'speed') {
      if (adapter) adapter.rate(rate);
      flash(rate + '×');
    } else if (gesture === 'seek' && adapter) {
      const rect = hit.getBoundingClientRect();
      const delta = (dx / rect.width) * (adapter.length() || duration || 0) * 0.6;
      adapter.seek(Math.max(0, Math.min(pointer.time + delta, (adapter.length() || duration) - 0.5)));
      paint();
    } else if (!gesture && held < 500) {
      const rect = hit.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const third = rect.width / 3;
      if (tapTimer) {
        clearTimeout(tapTimer);
        tapTimer = null;
        if (x > rect.width - third) nudge(10);
        else if (x < third) nudge(-10);
        else togglePlay();
      } else {
        tapTimer = setTimeout(() => {
          tapTimer = null;
          togglePlay();
        }, 240);
      }
    }
    pointer = null;
    gesture = null;
  });
  hit.addEventListener('pointercancel', () => { clearTimeout(pressTimer); pointer = null; gesture = null; });

  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select')) return;
    if (e.key === ' ' || e.key === 'k') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); nudge(document.documentElement.dir === 'rtl' ? -10 : 10); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); nudge(document.documentElement.dir === 'rtl' ? 10 : -10); }
    else if (e.key === 'f') { fsBtn.click(); }
    else if (e.key === 'm') { muteBtn.click(); }
  });

  /* ── notes ────────────────────────────────────────────────────── */
  function addNoteNode(note) {
    const el = document.createElement('div');
    el.className = 'note-item';
    el.dataset.note = note.id;
    const btn = document.createElement('button');
    btn.className = 'note-item__time';
    btn.dataset.seek = note.at;
    btn.textContent = fmt(note.at);
    const p = document.createElement('p');
    p.textContent = note.body;
    const del = document.createElement('button');
    del.className = 'iconbtn iconbtn--sm';
    del.dataset.noteDelete = note.id;
    del.innerHTML = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4.5 7h15"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7 7.5 21h9L17.5 7"/></svg>';
    el.append(btn, p, del);
    notesEl.prepend(el);
    noteCount.textContent = String(Number(noteCount.textContent || 0) + 1);
  }

  noteForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const body = noteBody.value.trim();
    if (!body) return;
    const at = adapter ? adapter.time() : 0;
    fetch('/api/note', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lectureId: lectureId, at: at, body: body }),
    }).then((r) => r.json()).then((res) => {
      if (res.ok) { addNoteNode(res); noteBody.value = ''; }
    }).catch(() => {});
  });

  notesEl.addEventListener('click', (e) => {
    const seekBtn = e.target.closest('[data-seek]');
    if (seekBtn && adapter) { adapter.seek(Number(seekBtn.dataset.seek)); adapter.play(); paint(); return; }
    const delBtn = e.target.closest('[data-note-delete]');
    if (delBtn) {
      const id = Number(delBtn.dataset.noteDelete);
      fetch('/api/note/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: id }),
      }).then(() => {
        const row = notesEl.querySelector('[data-note="' + id + '"]');
        if (row) row.remove();
        noteCount.textContent = String(Math.max(0, Number(noteCount.textContent || 1) - 1));
      }).catch(() => {});
    }
  });

  /* ── favourite / complete ─────────────────────────────────────── */
  if (favBtn) {
    favBtn.addEventListener('click', () => {
      const next = favBtn.dataset.fav === '1' ? 0 : 1;
      fetch('/api/favorite', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lectureId: lectureId, value: next }),
      }).then((r) => r.json()).then((res) => {
        if (!res.ok) return;
        favBtn.dataset.fav = String(res.favorite);
        favLabel.textContent = res.favorite
          ? (document.documentElement.lang === 'en' ? 'In favourites' : 'في المفضلة')
          : (document.documentElement.lang === 'en' ? 'Add to favourites' : 'أضف للمفضلة');
      }).catch(() => {});
    });
  }
  if (doneBtn) {
    doneBtn.addEventListener('click', () => {
      const next = doneBtn.dataset.done === '1' ? 0 : 1;
      fetch('/api/complete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lectureId: lectureId, value: next }),
      }).then((r) => r.json()).then((res) => {
        if (!res.ok) return;
        doneBtn.dataset.done = String(res.completed);
        doneLabel.textContent = res.completed
          ? (document.documentElement.lang === 'en' ? 'Completed' : 'مكتملة')
          : (document.documentElement.lang === 'en' ? 'Mark complete' : 'علّمها كمكتملة');
      }).catch(() => {});
    });
  }

  /* ── boot ─────────────────────────────────────────────────────── */
  function afterReady() {
    ready = true;
    paint();
    if (kind !== 'youtube' && startAt > 5 && (!duration || startAt < duration - 5)) {
      setTimeout(() => {
        if (resumed) return;
        resumed = true;
        adapter.seek(startAt);
        flash(fmt(startAt));
      }, 500);
    }
  }

  /* brightness: a vertical drag on the left half, uploaded videos only */
  if (kind === 'file' && video && stage) {
    let bStart = null;
    let bValue = 1;
    stage.addEventListener('pointerdown', (ev) => {
      const rect = stage.getBoundingClientRect();
      const fromLeft = (ev.clientX - rect.left) / rect.width;
      if (fromLeft > 0.5) return;
      bStart = ev.clientY;
      bValue = Number(video.dataset.bright || 1);
      try { stage.setPointerCapture(ev.pointerId); } catch (e) {}
    });
    stage.addEventListener('pointermove', (ev) => {
      if (bStart === null) return;
      const next = Math.max(0.35, Math.min(1.6, bValue + (bStart - ev.clientY) / 220));
      video.style.filter = `brightness(${next.toFixed(2)})`;
      video.dataset.bright = String(next);
    });
    stage.addEventListener('pointerup', () => { bStart = null; });
  }

  if (kind === 'file' && video) {
    video.src = root.dataset.src;
    adapter = html5Adapter();
    video.addEventListener('loadedmetadata', () => { duration = video.duration || duration; afterReady(); });
    video.addEventListener('play', () => { paint(); showControls(); });
    video.addEventListener('pause', () => { paint(); saveProgress(true); showControls(true); });
    video.addEventListener('ended', () => {
      if (doneBtn && doneBtn.dataset.done !== '1') doneBtn.click();
      saveProgress(true);
    });
    video.addEventListener('error', () => { flash('⚠'); });
    if (video.readyState >= 1) afterReady();
  } else if (kind === 'youtube') {
    const ytId = root.dataset.yt;
    const host = document.getElementById('ytHost');
    const spinner = document.getElementById('spinner');
    const resumeBtn = document.getElementById('resumeBtn');
    const qualityBtn = document.getElementById('qualityBtn');
    let booted = false;

    const PARAMS = {
      rel: 0, modestbranding: 1, iv_load_policy: 3, cc_load_policy: 0, cc_lang_pref: 'ar',
      playsinline: 1, controls: 0, disablekb: 1, fs: 0, origin: location.origin, enablejsapi: 1, hl: 'ar',
    };

    function showFallback(code) {
      const box = document.getElementById('ytFail');
      if (!box) return;
      box.hidden = false;
      const why = document.getElementById('ytFailWhy');
      if (why) {
        why.textContent = (code === 101 || code === 150)
          ? 'صاحب الفيديو قافل التشغيل على مواقع تانية.'
          : code === 100
            ? 'الفيديو مش موجود أو اتحذف.'
            : 'المتصفح منع التشغيل أو الفيديو مش متاح دلوقتي.';
      }
      if (overlay) overlay.hidden = true;
      if (spinner) spinner.hidden = true;
    }

    function killCaptions() {
      try { if (yt && yt.unloadModule) yt.unloadModule('captions'); } catch (e) {}
      try {
        if (yt && yt.getIframe) {
          yt.getIframe().contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'unloadModule', args: ['captions'] }), '*');
        }
      } catch (e) {}
    }

    function fillQuality() {
      if (!qualityBtn || !yt || !yt.getAvailableQualityLevels) return;
      let levels = [];
      try { levels = yt.getAvailableQualityLevels() || []; } catch (e) { levels = []; }
      if (levels.length < 2 || !yt.setPlaybackQuality) { qualityBtn.hidden = true; return; }
      qualityBtn.hidden = false;
      let pop = document.getElementById('qualityMenu');
      if (!pop) {
        pop = document.createElement('div');
        pop.className = 'player__popup';
        pop.id = 'qualityMenu';
        pop.hidden = true;
        qualityBtn.parentNode.appendChild(pop);
        qualityBtn.addEventListener('click', () => { pop.hidden = !pop.hidden; });
      }
      const label = { highres: '4K', hd2160: '2160p', hd1440: '1440p', hd1080: '1080p', hd720: '720p', large: '480p', medium: '360p', small: '240p', tiny: '144p' };
      pop.innerHTML = levels.map((q) => `<button data-q="${q}">${label[q] || q}</button>`).join('');
      pop.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        try { yt.setPlaybackQuality(b.getAttribute('data-q')); } catch (e) {}
        pop.hidden = true;
      }));
    }

    function createPlayer() {
      yt = new window.YT.Player(host, {
        videoId: ytId,
        playerVars: PARAMS,
        events: {
          onReady: () => {
            adapter = youtubeAdapter();
            window.__ytPlayer = yt;
            try { yt.getIframe().classList.add('player__yt'); } catch (e) {}
            const skel = document.getElementById('ytSkel');
            if (skel) skel.remove();
            if (spinner) spinner.hidden = true;
            adapter.setVolume(Number(volInput.value));
            adapter.rate(rate);
            killCaptions();
            fillQuality();
            afterReady();
            if (pendingPlay) { pendingPlay = false; forcePlay(); }
            if (resumeBtn) {
              const dur = adapter.length() || duration || 0;
              if (startAt > 30 && (!dur || startAt < dur - 20)) resumeBtn.hidden = false;
            }
          },
          onError: (ev) => showFallback(ev && ev.data),
          onStateChange: (ev) => {
            paint();
            if (ev.data === 1) {
              if (playWatchdog) { clearTimeout(playWatchdog); playWatchdog = null; }
              if (overlay) overlay.hidden = true;
              if (resumeBtn) resumeBtn.hidden = true;
              if (spinner) spinner.hidden = true;
              killCaptions();
            }
            if (ev.data === 3 && spinner) spinner.hidden = false;
            if (ev.data === 0) {
              if (doneBtn && doneBtn.dataset.done !== '1') doneBtn.click();
              saveProgress(true);
            }
          },
        },
      });
    }

    let pendingPlay = false;
    let playWatchdog = null;

    /* some browsers refuse an unmuted start; a muted start is always allowed,
       so start muted and unmute as soon as it is playing */
    function forcePlay() {
      if (!adapter) return;
      const want = Number(volInput.value) || 1;
      try { adapter.play(); } catch (e) {}
      setTimeout(() => {
        if (adapter && adapter.playing()) return;
        try {
          adapter.setMuted(true);
          adapter.play();
          setTimeout(() => {
            if (adapter && adapter.playing()) { adapter.setMuted(false); adapter.setVolume(want); }
          }, 900);
        } catch (e) {}
      }, 900);
    }

    function boot() {
      if (booted) return;
      booted = true;
      if (spinner) spinner.hidden = false;
      const create = () => createPlayer();
      if (window.YT && window.YT.Player) return create();
      window.onYouTubeIframeAPIReady = create;
      if (!document.getElementById('yt-api')) {
        const tag = document.createElement('script');
        tag.id = 'yt-api';
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.onerror = () => showFallback(0);
        document.head.appendChild(tag);
      }
    }

    /* every play attempt gets a watchdog: a video that refuses to start must say so */
    window.__playWatch = function () {
      if (playWatchdog) clearTimeout(playWatchdog);
      playWatchdog = setTimeout(() => {
        if (adapter && !adapter.playing()) showFallback(0);
      }, 8000);
    };

    /* the cover's play button: queue the play and boot, with a watchdog */
    bootHook = function () {
      pendingPlay = true;
      boot();
      if (playWatchdog) clearTimeout(playWatchdog);
      playWatchdog = setTimeout(() => {
        if (adapter && !adapter.playing()) showFallback(0);
      }, 8000);
    };

    const retryBtn = document.getElementById('ytRetry');
    if (retryBtn) {
      retryBtn.addEventListener('click', () => {
        const box = document.getElementById('ytFail');
        if (box) box.hidden = true;
        booted = false;
        boot();
      });
    }

    if (resumeBtn) {
      resumeBtn.addEventListener('click', () => {
        if (adapter) { adapter.seek(startAt); forcePlay(); }
        resumeBtn.hidden = true;
        if (overlay) overlay.hidden = true;
      });
    }
    /* the frame never takes the touch: our own interface does */
    if (stage) {
      stage.addEventListener('click', (ev) => {
        if (!adapter) {
          ev.preventDefault();
          pendingPlay = true;
          boot();
          if (playWatchdog) clearTimeout(playWatchdog);
          playWatchdog = setTimeout(() => {
            if (adapter && !adapter.playing()) showFallback(0);
          }, 8000);
          return;
        }
        if (ev.target.closest && (ev.target.closest('button') || ev.target.closest('input') || ev.target.closest('.player__controls') || ev.target.closest('.player__popup'))) return;
        togglePlay();
      });
    }

    if (host && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => { if (e.isIntersecting) { io.disconnect(); boot(); } });
      }, { rootMargin: '400px 0px' });
      io.observe(host);
    } else {
      boot();
    }
  }
})();
