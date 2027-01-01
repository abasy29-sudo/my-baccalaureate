/* ذاكر معايا — مؤقت جلسة + حضور بسيط (polling كل ١٥ ثانية، مفيش websockets) */
(function () {
  'use strict';
  var box = document.getElementById('bzStudy');
  if (!box) return;
  var clock = document.getElementById('bzStClock');
  var phase = document.getElementById('bzStPhase');
  var ring = document.getElementById('bzStRing');
  var startBtn = document.getElementById('bzStStart');
  var pauseBtn = document.getElementById('bzStPause');
  var stopBtn = document.getElementById('bzStStop');
  var presets = document.querySelectorAll('.bz-st__preset');
  var custom = document.getElementById('bzStCustom');
  var people = document.getElementById('bzStPeople');
  var KEY = 'bz-study-session';
  var minutes = 25, endsAt = 0, paused = false, leftMs = 0, tick = null, audioCtx = null, finished = false;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function paint() {
    var ms = paused ? leftMs : Math.max(0, endsAt - Date.now());
    var total = ms / 1000;
    clock.textContent = pad(Math.floor(total / 60)) + ':' + pad(Math.floor(total % 60));
    var pct = minutes ? Math.max(0, Math.min(100, (total / (minutes * 60)) * 100)) : 0;
    ring.style.setProperty('--p', pct + '%');
    if (!paused && ms <= 0 && endsAt) finish(true);
  }
  function beep() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      [660, 880, 1100].forEach(function (f, i) {
        var o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.frequency.value = f; g.gain.value = 0.05;
        o.connect(g); g.connect(audioCtx.destination);
        o.start(audioCtx.currentTime + i * 0.18); o.stop(audioCtx.currentTime + i * 0.18 + 0.15);
      });
    } catch (e) {}
  }
  function save(state) { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function clear() { try { localStorage.removeItem(KEY); } catch (e) {} }

  function start(min) {
    minutes = Math.max(5, Math.min(120, Number(min) || 25));
    endsAt = Date.now() + minutes * 60000;
    paused = false; finished = false;
    save({ minutes: minutes, endsAt: endsAt });
    startBtn.hidden = true; pauseBtn.hidden = false; stopBtn.hidden = false;
    phase.textContent = 'مركّز 📚';
    fetch('/api/study/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ minutes: minutes }) }).catch(function () {});
    clearInterval(tick); tick = setInterval(paint, 1000); paint();
  }
  function finish(auto) {
    if (finished) return;
    finished = true;
    clearInterval(tick); clear(); beep();
    var spent = auto ? minutes : Math.max(1, Math.round((minutes * 60000 - Math.max(0, endsAt - Date.now())) / 60000));
    fetch('/api/study/finish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ minutes: spent }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && typeof j.today === 'number') {
          var t = document.querySelector('.bz-st__stat--today b'); if (t) t.textContent = j.today;
        }
        if (j && typeof j.streak === 'number') {
          var s = document.querySelector('.bz-st__stat--streak b'); if (s) s.textContent = j.streak;
        }
        if (j && typeof j.weekHours === 'number') {
          var w = document.querySelector('.bz-st__stat--week b'); if (w) w.textContent = j.weekHours;
        }
        if (j && typeof j.todayMinutes === 'number') {
          var tm = document.querySelector('.bz-st__stat--todaym b'); if (tm) tm.textContent = j.todayMinutes + ' د';
        }
        if (j && typeof j.totalHours === 'number') {
          var th = document.querySelector('.bz-st__stat--total b'); if (th) th.textContent = j.totalHours;
        }
        /* الرسم الأسبوعي وآخر الجلسات بيتحدّثوا من نفس رد السيرفر */
        if (j && Array.isArray(j.week)) {
          var max = Math.max.apply(null, j.week.map(function (x) { return x.minutes || 0; }).concat([30]));
          var bars = document.querySelectorAll('.bz-st__bar');
          Array.prototype.forEach.call(bars, function (el, i) {
            var w2 = j.week[i]; if (!w2) return;
            var fill = el.querySelector('.bz-st__bar-fill');
            if (fill) fill.style.height = Math.max(4, Math.round(((w2.minutes || 0) / max) * 100)) + '%';
            var b2 = el.querySelector('b'); if (b2) b2.textContent = w2.minutes || 0;
          });
        }
        if (j && Array.isArray(j.recent)) {
          var host = document.getElementById('bzStRecent');
          if (host) {
            host.innerHTML = j.recent.length ? j.recent.map(function (r) {
              return '<div class="gz-task"><span class="gz-check" style="border:0;background:rgba(255,255,255,.08)">⏱</span><span class="gz-task__title">' + r.minutes + ' دقيقة مذاكرة</span><span class="gz-task__tag">' + String(r.ended_at || '').slice(0, 16).replace('T', ' ') + '</span></div>';
            }).join('') : '<p class="gz-meta">لسه مفيش جلسات محفوظة.</p>';
          }
        }
      }).catch(function () {});
    startBtn.hidden = false; pauseBtn.hidden = true; stopBtn.hidden = true;
    phase.textContent = auto ? 'خلصت الجلسة 🎉' : 'وقفت';
    clock.textContent = pad(minutes) + ':00';
  }

  presets.forEach(function (b) {
    b.addEventListener('click', function () {
      presets.forEach(function (x) { x.classList.remove('is-active'); });
      b.classList.add('is-active');
      minutes = Number(b.getAttribute('data-min')) || 25;
      clock.textContent = pad(minutes) + ':00';
    });
  });
  if (custom) custom.addEventListener('change', function () {
    var v = Number(custom.value); if (v >= 5 && v <= 120) { minutes = v; clock.textContent = pad(v) + ':00'; }
  });
  startBtn.addEventListener('click', function () { start(minutes); });
  pauseBtn.addEventListener('click', function () {
    if (paused) { endsAt = Date.now() + leftMs; paused = false; phase.textContent = 'مركّز 📚'; pauseBtn.textContent = 'وقّف مؤقت'; }
    else { leftMs = Math.max(0, endsAt - Date.now()); paused = true; phase.textContent = 'موقّف مؤقتًا'; pauseBtn.textContent = 'كمّل'; }
    paint();
  });
  stopBtn.addEventListener('click', function () { finish(false); });

  var saved = load();
  if (saved && saved.endsAt > Date.now()) {
    minutes = saved.minutes || 25; endsAt = saved.endsAt;
    startBtn.hidden = true; pauseBtn.hidden = false; stopBtn.hidden = false;
    phase.textContent = 'مركّز 📚';
    clearInterval(tick); tick = setInterval(paint, 1000); paint();
  } else if (saved) { clear(); }

  function paintPeople(list) {
    if (!list || !list.length) {
      people.innerHTML = '<span class="bz-st__empty">لسه مفيش حد — كن أول واحد.</span>';
      return;
    }
    people.innerHTML = list.map(function (p) {
      return '<span class="bz-st__person"><b>' + (p.name || 'طالب').replace(/[<>&]/g, '') + '</b><small>' + p.minutes + ' د</small></span>';
    }).join('');
  }
  function ping() {
    fetch('/api/study/presence', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (j) { paintPeople((j && j.people) || []); })
      .catch(function () {});
  }
  ping();
  setInterval(ping, 15000);
})();
