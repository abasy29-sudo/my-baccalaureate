/* My Baccalaureate — audio library.
   Quran: streams MP3 files from cdn.mp3quran.net (nothing stored here).
   Focus sounds: synthesised in the browser with Web Audio, so there are no files at all. */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };

  var QKEY = 'mb-quran', FKEY = 'mb-focus';

  /* ── tabs ─────────────────────────────────────────────────────── */
  $$('.audio-tab').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var name = btn.getAttribute('data-tab');
      $$('.audio-tab').forEach(function (b) { b.classList.toggle('is-active', b === btn); });
      $$('.audio-panel').forEach(function (p) { p.hidden = p.id !== 'panel-' + name; p.classList.toggle('is-active', !p.hidden); });
    });
  });

  /* ── player bar ───────────────────────────────────────────────── */
  var bar = $('#playerBar'), audio = $('#pbAudio'), pbTitle = $('#pbTitle'), pbKicker = $('#pbKicker'),
      pbPlay = $('#pbPlay'), pbPrev = $('#pbPrev'), pbNext = $('#pbNext'), pbSeek = $('#pbSeek'),
      pbTime = $('#pbTime'), pbSpeed = $('#pbSpeed'), pbClose = $('#pbClose');
  var mode = null; /* 'quran' | 'focus' */

  function showBar() { if (bar) bar.hidden = false; document.body.classList.add('has-player'); }
  function hideBar() { if (bar) bar.hidden = true; document.body.classList.remove('has-player'); }

  /* ── Quran ────────────────────────────────────────────────────── */
  var grid = $('#surahGrid');
  var server = grid ? grid.getAttribute('data-server') : '';
  var reciterId = grid ? grid.getAttribute('data-reciter') : '';
  var reciterName = grid ? grid.getAttribute('data-reciter-name') : '';
  var surahButtons = $$('.surah', grid || document);
  var current = store.get(QKEY, null);

  function pad(n) { return String(n).length === 1 ? '00' + n : String(n).length === 2 ? '0' + n : String(n); }
  function fmt(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function markSurah(n) {
    surahButtons.forEach(function (b) { b.classList.toggle('is-playing', Number(b.getAttribute('data-surah')) === Number(n)); });
  }

  function playSurah(n, name, resumeAt) {
    if (!audio || !server) return;
    mode = 'focus' === mode ? mode : 'quran';
    mode = 'quran';
    audio.src = server + pad(n) + '.mp3';
    audio.playbackRate = Number(pbSpeed.value) || 1;
    current = { reciter: reciterId, surah: Number(n), name: name, time: resumeAt || 0, at: Date.now() };
    store.set(QKEY, current);
    markSurah(n);
    pbKicker.textContent = reciterName;
    pbTitle.textContent = name;
    showBar();
    setIcon(pbPlay, true);
    var started = audio.play();
    if (started && started.catch) started.catch(function () { setIcon(pbPlay, false); });
    if (resumeAt) {
      audio.addEventListener('loadedmetadata', function once() {
        audio.removeEventListener('loadedmetadata', once);
        if (resumeAt < audio.duration - 5) audio.currentTime = resumeAt;
      });
    }
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new window.MediaMetadata({ title: name, artist: reciterName, album: 'My Baccalaureate' });
      } catch (e) {}
    }
  }

  function stepSurah(dir) {
    if (!current) return;
    var n = Number(current.surah) + dir;
    if (n < 1 || n > 114) return;
    var btn = surahButtons.filter(function (b) { return Number(b.getAttribute('data-surah')) === n; })[0];
    playSurah(n, btn ? btn.getAttribute('data-name') : 'سورة ' + n, 0);
  }

  if (grid) {
    surahButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        playSurah(btn.getAttribute('data-surah'), btn.getAttribute('data-name'), 0);
      });
    });
    var search = $('#surahSearch');
    if (search) {
      search.addEventListener('input', function () {
        var q = search.value.trim();
        var shown = 0;
        surahButtons.forEach(function (b) {
          var hit = !q || b.getAttribute('data-name').indexOf(q) !== -1;
          b.hidden = !hit;
          if (hit) shown++;
        });
        var empty = $('#surahEmpty');
        if (empty) empty.hidden = shown !== 0;
      });
    }
    /* resume chip for the last listened surah */
    if (current && current.reciter === reciterId && current.surah) {
      markSurah(current.surah);
      pbKicker.textContent = reciterName;
      pbTitle.textContent = current.name;
      showBar();
      setIcon(pbPlay, false);
      pbTime.textContent = fmt(current.time || 0);
      var resumeBtn = document.createElement('button');
      resumeBtn.className = 'btn btn--ghost btn--sm player-bar__resume';
      resumeBtn.type = 'button';
      resumeBtn.textContent = 'كمّل من حيث وقفت';
      resumeBtn.addEventListener('click', function () { playSurah(current.surah, current.name, current.time || 0); });
      var nowEl = $('.player-bar__now');
      if (nowEl) nowEl.appendChild(resumeBtn);
    }
  }

  function setIcon(btn, playing) {
    if (!btn) return;
    btn.innerHTML = playing
      ? '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M9 5v14"/><path d="M15 5v14"/></svg>'
      : '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4l13 8-13 8z"/></svg>';
  }

  if (audio) {
    audio.addEventListener('timeupdate', function () {
      if (mode !== 'quran') return;
      pbTime.textContent = fmt(audio.currentTime);
      if (audio.duration) pbSeek.value = String(Math.round((audio.currentTime / audio.duration) * 1000));
      if (current && Math.floor(audio.currentTime) % 5 === 0) {
        current.time = Math.floor(audio.currentTime);
        store.set(QKEY, current);
      }
    });
    audio.addEventListener('play', function () { setIcon(pbPlay, true); });
    audio.addEventListener('pause', function () { setIcon(pbPlay, false); });
    audio.addEventListener('ended', function () { stepSurah(1); });
  }

  if (pbPlay) pbPlay.addEventListener('click', function () {
    if (mode === 'focus') { toggleFocus(); return; }
    if (!audio.src && current) { playSurah(current.surah, current.name, current.time || 0); return; }
    if (audio.paused) audio.play(); else audio.pause();
  });
  if (pbPrev) pbPrev.addEventListener('click', function () {
    if (mode === 'focus') { stopFocus(); return; }
    if (audio.currentTime > 4) { audio.currentTime = 0; return; }
    stepSurah(-1);
  });
  if (pbNext) pbNext.addEventListener('click', function () { if (mode !== 'focus') stepSurah(1); });
  if (pbSeek) pbSeek.addEventListener('input', function () {
    if (mode === 'quran' && audio.duration) audio.currentTime = (Number(pbSeek.value) / 1000) * audio.duration;
  });
  if (pbSpeed) pbSpeed.addEventListener('change', function () { audio.playbackRate = Number(pbSpeed.value) || 1; });
  if (pbClose) pbClose.addEventListener('click', function () {
    if (mode === 'quran') { if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); } }
    else stopFocus();
    hideBar();
  });

  /* ── focus sounds (synthesised) ───────────────────────────────── */
  var actx = null, master = null, running = null, timers = [], vol = 0.5, sleepUntil = 0, sleepTimer = null;
  var focusState = store.get(FKEY, null);
  if (focusState) {
    vol = typeof focusState.vol === 'number' ? focusState.vol : 0.5;
    sleepUntil = focusState.sleepUntil || 0;
    if (sleepUntil && sleepUntil < Date.now()) { sleepUntil = 0; store.del(FKEY); focusState = null; }
  }

  function ensureCtx() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!actx) {
      actx = new AC();
      master = actx.createGain();
      master.gain.value = vol;
      master.connect(actx.destination);
    }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }

  function noise(kind, seconds) {
    var len = Math.floor(actx.sampleRate * seconds);
    var buf = actx.createBuffer(1, len, actx.sampleRate);
    var data = buf.getChannelData(0);
    var last = 0;
    for (var i = 0; i < len; i++) {
      var w = Math.random() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; data[i] = last * 3.2; }
      else if (kind === 'pink') { last = 0.98 * last + 0.02 * w; data[i] = (w * 0.7 + last * 2); }
      else { data[i] = w; }
    }
    return buf;
  }

  function loopSource(kind, seconds) {
    var src = actx.createBufferSource();
    src.buffer = noise(kind, seconds || 6);
    src.loop = true;
    return src;
  }

  function chirp() {
    var t = actx.currentTime;
    var osc = actx.createOscillator(), g = actx.createGain();
    var base = 1800 + Math.random() * 1600;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * (0.6 + Math.random() * 0.9), t + 0.09);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.10 + Math.random() * 0.08, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(g).connect(master);
    osc.start(t); osc.stop(t + 0.2);
  }

  function crackle() {
    var t = actx.currentTime;
    var src = actx.createBufferSource(), g = actx.createGain(), hp = actx.createBiquadFilter();
    src.buffer = noise('white', 0.06);
    hp.type = 'highpass'; hp.frequency.value = 1200;
    g.gain.setValueAtTime(0.18 + Math.random() * 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    src.connect(hp).connect(g).connect(master);
    src.start(t); src.stop(t + 0.08);
  }

  function every(fn, min, max) {
    var tick = function () {
      if (!running) return;
      fn();
      timers.push(setTimeout(tick, min + Math.random() * (max - min)));
    };
    timers.push(setTimeout(tick, min + Math.random() * (max - min)));
  }

  function buildFocus(type) {
    var nodes = [];
    var out = actx.createGain();
    out.gain.value = 0.9;
    out.connect(master);

    if (type === 'rain') {
      var r = loopSource('white');
      var bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.6;
      var g = actx.createGain(); g.gain.value = 0.5;
      r.connect(bp).connect(g).connect(out);
      var lfo = actx.createOscillator(), lg = actx.createGain();
      lfo.frequency.value = 0.13; lg.gain.value = 0.12;
      lfo.connect(lg).connect(g.gain);
      nodes.push(r, lfo);
    } else if (type === 'sea') {
      var s = loopSource('brown');
      var lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
      var sg = actx.createGain(); sg.gain.value = 0.55;
      s.connect(lp).connect(sg).connect(out);
      var swell = actx.createOscillator(), swg = actx.createGain();
      swell.frequency.value = 0.075; swg.gain.value = 0.35;
      swell.connect(swg).connect(sg.gain);
      nodes.push(s, swell);
    } else if (type === 'fire') {
      var f = loopSource('brown');
      var flp = actx.createBiquadFilter(); flp.type = 'lowpass'; flp.frequency.value = 1100;
      var fg = actx.createGain(); fg.gain.value = 0.35;
      f.connect(flp).connect(fg).connect(out);
      nodes.push(f);
      every(crackle, 90, 700);
    } else if (type === 'wind') {
      var w = loopSource('white');
      var wbp = actx.createBiquadFilter(); wbp.type = 'bandpass'; wbp.frequency.value = 520; wbp.Q.value = 1.1;
      var wg = actx.createGain(); wg.gain.value = 0.45;
      w.connect(wbp).connect(wg).connect(out);
      var wlfo = actx.createOscillator(), wlg = actx.createGain();
      wlfo.frequency.value = 0.05; wlg.gain.value = 300;
      wlfo.connect(wlg).connect(wbp.frequency);
      var wlfo2 = actx.createOscillator(), wlg2 = actx.createGain();
      wlfo2.frequency.value = 0.09; wlg2.gain.value = 0.2;
      wlfo2.connect(wlg2).connect(wg.gain);
      nodes.push(w, wlfo, wlfo2);
    } else if (type === 'forest') {
      var fo = loopSource('pink');
      var flp2 = actx.createBiquadFilter(); flp2.type = 'lowpass'; flp2.frequency.value = 1400;
      var fog = actx.createGain(); fog.gain.value = 0.28;
      fo.connect(flp2).connect(fog).connect(out);
      nodes.push(fo);
      every(chirp, 1200, 5200);
    } else if (type === 'birds') {
      var bg = actx.createGain(); bg.gain.value = 0.05;
      var bs = loopSource('pink');
      var blp = actx.createBiquadFilter(); blp.type = 'lowpass'; blp.frequency.value = 900;
      bs.connect(blp).connect(bg).connect(out);
      nodes.push(bs);
      every(chirp, 400, 2200);
    } else {
      var wn = loopSource('white');
      var wng = actx.createGain(); wng.gain.value = 0.22;
      wn.connect(wng).connect(out);
      nodes.push(wn);
    }

    nodes.forEach(function (n) { if (n.start) n.start(); });
    return { out: out, nodes: nodes };
  }

  function stopFocus() {
    running = null;
    timers.forEach(clearTimeout); timers = [];
    if (focusNodes) {
      try { focusNodes.nodes.forEach(function (n) { if (n.stop) n.stop(); if (n.disconnect) n.disconnect(); }); } catch (e) {}
      try { focusNodes.out.disconnect(); } catch (e) {}
      focusNodes = null;
    }
    setFocusUI(null);
    if (mode === 'focus') { mode = null; hideBar(); }
    store.del(FKEY);
    sleepUntil = 0; updateSleepLabel();
  }

  var focusNodes = null;

  function startFocus(type, silent) {
    if (!ensureCtx()) return;
    stopFocusNodesOnly();
    running = type;
    focusNodes = buildFocus(type);
    setFocusUI(type);
    store.set(FKEY, { type: type, vol: vol, sleepUntil: sleepUntil || 0 });
    if (!silent) {
      mode = 'focus';
      pbKicker.textContent = 'صوت تركيز';
      pbTitle.textContent = focusLabel(type);
      showBar();
      setIcon(pbPlay, true);
    }
  }

  function stopFocusNodesOnly() {
    timers.forEach(clearTimeout); timers = [];
    if (focusNodes) {
      try { focusNodes.nodes.forEach(function (n) { if (n.stop) n.stop(); if (n.disconnect) n.disconnect(); }); } catch (e) {}
      try { focusNodes.out.disconnect(); } catch (e) {}
      focusNodes = null;
    }
    running = null;
  }

  function focusLabel(type) {
    var btn = document.querySelector('[data-focus="' + type + '"]');
    var label = btn ? btn.querySelector('.focus__label') : null;
    return label ? label.textContent : type;
  }

  function setFocusUI(type) {
    $$('.focus').forEach(function (b) {
      var on = b.getAttribute('data-focus') === type;
      b.classList.toggle('is-active', on);
      var state = b.querySelector('.focus__state');
      if (state) state.textContent = on ? 'شغال' : '';
    });
  }

  function toggleFocus() {
    if (running) { var was = running; stopFocusNodesOnly(); setFocusUI(null); setIcon(pbPlay, false); store.del(FKEY); return was; }
    var last = store.get(FKEY, null);
    var type = (last && last.type) || 'rain';
    startFocus(type, false);
  }

  $$('.focus').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var type = btn.getAttribute('data-focus');
      if (running === type) { stopFocus(); return; }
      startFocus(type, false);
    });
  });

  var volEl = $('#focusVol');
  if (volEl) {
    volEl.value = String(vol);
    volEl.addEventListener('input', function () {
      vol = Number(volEl.value);
      if (master) master.gain.value = vol;
      var s = store.get(FKEY, null);
      if (s) { s.vol = vol; store.set(FKEY, s); }
    });
  }

  /* ── sleep timer (stops everything) ───────────────────────────── */
  var sleepSel = $('#sleepSel'), sleepLeft = $('#sleepLeft');

  function updateSleepLabel() {
    if (!sleepLeft) return;
    if (!sleepUntil) { sleepLeft.textContent = ''; return; }
    var left = Math.max(0, sleepUntil - Date.now());
    var m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
    sleepLeft.textContent = 'باقي ' + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function tickSleep() {
    if (!sleepUntil) { updateSleepLabel(); return; }
    if (Date.now() >= sleepUntil) {
      sleepUntil = 0;
      if (audio) { audio.pause(); }
      stopFocusNodesOnly();
      setFocusUI(null);
      hideBar();
      store.del(FKEY);
      if (sleepSel) sleepSel.value = '0';
      updateSleepLabel();
      return;
    }
    updateSleepLabel();
  }
  setInterval(tickSleep, 1000);

  if (sleepSel) {
    sleepSel.addEventListener('change', function () {
      var mins = Number(sleepSel.value) || 0;
      sleepUntil = mins ? Date.now() + mins * 60000 : 0;
      var s = store.get(FKEY, null);
      if (s) { s.sleepUntil = sleepUntil; store.set(FKEY, s); }
      updateSleepLabel();
    });
  }

  /* ── resume a focus sound after navigation ────────────────────── */
  var saved = store.get(FKEY, null);
  if (saved && saved.type) {
    vol = typeof saved.vol === 'number' ? saved.vol : vol;
    if (volEl) volEl.value = String(vol);
    if (saved.sleepUntil) { sleepUntil = saved.sleepUntil; if (sleepSel) sleepSel.value = String(Math.round((sleepUntil - Date.now()) / 60000)); }
    updateSleepLabel();
    setFocusUI(saved.type);
    mode = 'focus';
    pbKicker.textContent = 'صوت تركيز';
    pbTitle.textContent = focusLabel(saved.type);
    showBar();
    startFocus(saved.type, true);
    var started = actx && actx.state === 'running';
    setIcon(pbPlay, started);
    if (!started) {
      var resume = function () {
        document.removeEventListener('pointerdown', resume);
        ensureCtx();
        setIcon(pbPlay, true);
      };
      document.addEventListener('pointerdown', resume, { once: true });
    }
  }
})();

/* Nasheeds play in Apple Music's or Spotify's own audio player, inside this page,
   loaded only when someone taps play. No video, nothing re-hosted. */
(function () {
  'use strict';
  var cards = document.querySelectorAll('.nasheed');
  var closeBtn = document.getElementById('anthemClose');
  if (closeBtn) {
    closeBtn.addEventListener('click', function () {
      var panel = document.getElementById('anthemPlayer');
      var slot = document.getElementById('anthemSlot');
      if (slot) slot.innerHTML = '';
      if (panel) panel.hidden = true;
      Array.prototype.forEach.call(document.querySelectorAll('.nasheed'), function (c) { c.classList.remove('is-playing'); });
    });
  }
  Array.prototype.forEach.call(cards, function (card) {
    var btn = card.querySelector('.nasheed__play');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var panel = document.getElementById('anthemPlayer');
      var slot = document.getElementById('anthemSlot');
      var title = document.getElementById('anthemTitle');
      if (!panel || !slot) return;
      var sp = card.getAttribute('data-spotify');
      var apAlbum = card.getAttribute('data-apple-album');
      var apTrack = card.getAttribute('data-apple-track');
      var frame = document.createElement('iframe');
      frame.title = card.getAttribute('data-title') || 'nasheed';
      if (apAlbum && apTrack) {
        frame.className = 'nasheed__frame nasheed__frame--audio';
        frame.src = 'https://embed.music.apple.com/eg/album/' + encodeURIComponent(apAlbum) +
          '?i=' + encodeURIComponent(apTrack) + '&theme=dark';
        frame.allow = 'autoplay; encrypted-media';
      } else if (sp) {
        frame.className = 'nasheed__frame nasheed__frame--audio';
        frame.src = 'https://open.spotify.com/embed/track/' + encodeURIComponent(sp) + '?theme=0';
        frame.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
      } else {
        return;
      }
      frame.setAttribute('loading', 'lazy');
      slot.innerHTML = '';
      slot.appendChild(frame);
      if (title) title.textContent = card.getAttribute('data-title') || '';
      panel.hidden = false;
      panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      Array.prototype.forEach.call(document.querySelectorAll('.nasheed'), function (c) {
        c.classList.toggle('is-playing', c === card);
      });
    });
  });
})();
