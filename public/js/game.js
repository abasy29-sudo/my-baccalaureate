/* «ذاكر والعب» — جولة عادية / تحدي ٦٠ ثانية / تحدي الأخطاء.
   النقاط والستريك بيتحسبوا هنا، والتقدّم (XP، مستوى، شارات) بيتحفظ على السيرفر. */
(function () {
  'use strict';
  var root = document.getElementById('bzGame');
  if (!root) return;

  var setup = document.getElementById('bzGmSetup');
  var play = document.getElementById('bzGmPlay');
  var result = document.getElementById('bzGmResult');
  var promptEl = document.getElementById('bzGmPrompt');
  var optionsEl = document.getElementById('bzGmOptions');
  var feedback = document.getElementById('bzGmFeedback');
  var qNo = document.getElementById('bzGmQNo');
  var scoreEl = document.getElementById('bzGmScore');
  var streakEl = document.getElementById('bzGmStreak');
  var timerEl = document.getElementById('bzGmTimer');
  var bestEl = document.getElementById('bzGmBest');

  var MODES = {
    normal: { count: 10, perQuestion: 20, total: 0 },
    blitz: { count: 40, perQuestion: 0, total: 60 },
    mistakes: { count: 20, perQuestion: 25, total: 0 }
  };
  var POINTS = { easy: 10, medium: 15, hard: 25 };
  var questions = [], idx = 0, score = 0, streak = 0, best = 0, correct = 0, answered = 0;
  var timer = null, left = 20, locked = false, slug = 'all', mode = 'normal', muted = false;
  var mistakes = [], cleared = [], blitzLeft = 0, blitzTimer = null;
  var audioCtx = null;

  function bestKey(m, s) { return 'bz-game-best-' + m + '-' + s; }
  function showBest() {
    var v = 0;
    try { v = Number(localStorage.getItem(bestKey(mode, slug)) || 0); } catch (e) {}
    if (bestEl) bestEl.textContent = v ? 'أعلى نتيجة عندك في ' + modeLabel(mode) + ': ' + v + ' نقطة' : '';
  }
  function modeLabel(m) {
    return m === 'blitz' ? 'تحدي ٦٠ ثانية' : m === 'mistakes' ? 'تحدي الأخطاء' : m === 'lesson' ? 'جولة الدرس' : 'الجولة العادية';
  }

  function beep(freq, dur, type) {
    if (muted) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.value = 0.06;
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + dur);
    } catch (e) { /* الصوت مش متاح */ }
  }

  function setTimer(sec, max) {
    var pct = Math.max(0, Math.min(100, (sec / Math.max(1, max || 20)) * 100));
    if (!timerEl) return;
    timerEl.style.setProperty('--p', pct + '%');
    timerEl.querySelector('b').textContent = sec;
    timerEl.classList.toggle('is-low', sec <= 5);
  }

  function startTimer() {
    var per = MODES[mode].perQuestion;
    clearInterval(timer);
    if (!per) { timerEl.querySelector('b').textContent = blitzLeft; return; }
    left = per; setTimer(left, per);
    timer = setInterval(function () {
      left -= 1; setTimer(left, per);
      if (left <= 3 && left > 0) beep(520, 0.05, 'square');
      if (left <= 0) { clearInterval(timer); answer(-1); }
    }, 1000);
  }

  function render() {
    var q = questions[idx];
    if (!q) { finish(); return; }
    locked = false;
    feedback.hidden = true;
    qNo.textContent = (idx + 1) + ' / ' + questions.length;
    promptEl.textContent = q.prompt;
    optionsEl.innerHTML = '';
    q.options.forEach(function (opt, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'bz-gm__opt';
      b.textContent = opt;
      b.addEventListener('click', function () { answer(i); });
      optionsEl.appendChild(b);
    });
    startTimer();
  }

  function answer(pick) {
    if (locked) return;
    locked = true;
    clearInterval(timer);
    var q = questions[idx];
    var right = pick === q.answerIndex;
    answered += 1;
    var btns = optionsEl.querySelectorAll('.bz-gm__opt');
    Array.prototype.forEach.call(btns, function (b, i) {
      if (i === q.answerIndex) b.classList.add('is-right');
      else if (i === pick) b.classList.add('is-wrong');
      b.disabled = true;
    });
    if (right) {
      correct += 1; streak += 1;
      if (streak > best) best = streak;
      var base = POINTS[q.difficulty] || 15;
      var per = MODES[mode].perQuestion || 10;
      var timeBonus = Math.round((Math.max(0, left) / per) * 8);
      var streakBonus = streak >= 3 ? 5 : 0;
      score += base + timeBonus + streakBonus;
      if (mode === 'mistakes') cleared.push(q.id);
      beep(760, 0.12, 'sine'); setTimeout(function () { beep(980, 0.1, 'sine'); }, 110);
      feedback.textContent = 'صح ✅ ' + (q.explanation || '');
    } else {
      streak = 0;
      if (mode !== 'mistakes') mistakes.push({ id: q.id, subject: q.subject || '' });
      beep(220, 0.18, 'sawtooth');
      feedback.textContent = (pick === -1 ? 'الوقت خلص ⏰ ' : 'غلط ❌ ') + (q.explanation || ('الإجابة الصح: ' + q.options[q.answerIndex]));
    }
    feedback.hidden = false;
    scoreEl.textContent = score;
    streakEl.textContent = '🔥 ' + streak;
    setTimeout(function () {
      idx += 1;
      if (mode === 'blitz' && blitzLeft <= 0) return finish();
      if (idx >= questions.length) finish(); else render();
    }, mode === 'blitz' ? 700 : 1300);
  }

  function finish() {
    clearInterval(timer);
    clearInterval(blitzTimer);
    play.hidden = true;
    result.hidden = false;
    var pct = answered ? Math.round((correct / answered) * 100) : 0;
    document.getElementById('bzGmResScore').textContent = score;
    document.getElementById('bzGmResCorrect').textContent = correct + '/' + answered;
    document.getElementById('bzGmResStreak').textContent = best;
    document.getElementById('bzGmResTitle').textContent = pct >= 80 ? 'وحش! ' + pct + '٪ صح 🔥' : pct >= 50 ? 'حلو — ' + pct + '٪ صح، تقدر أحسن' : 'يلا نجرّب تاني — ' + pct + '٪ صح';
    var prev = 0;
    try { prev = Number(localStorage.getItem(bestKey(mode, slug)) || 0); } catch (e) {}
    if (score > prev) { try { localStorage.setItem(bestKey(mode, slug), String(score)); } catch (e) {} }
    beep(660, 0.14); setTimeout(function () { beep(880, 0.14); }, 150); setTimeout(function () { beep(1100, 0.2); }, 300);

    var xpEl = document.getElementById('bzGmResXp');
    var nb = document.getElementById('bzGmNewBadges');
    if (xpEl) xpEl.textContent = 'بنحفظ نتيجتك…';
    if (nb) nb.innerHTML = '';
    fetch(root.getAttribute('data-result-api'), {
      method: 'POST',
      headers: { 'content-type': 'application/json', Accept: 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ mode: mode, subject: slug, correct: correct, answered: answered, bestStreak: best, score: score, mistakes: mistakes, cleared: cleared })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.ok) { if (xpEl) xpEl.textContent = 'مش قادرين نحفظ النتيجة — جرّب تاني.'; return; }
      if (xpEl) xpEl.textContent = '+' + j.gained + ' XP · المستوى ' + j.level + (j.levelUp ? ' — طلعت مستوى جديد! 🎉' : '');
      if (nb && j.newBadges && j.newBadges.length) {
        nb.innerHTML = j.newBadges.map(function (b) { return '<span class="bz-badge is-on is-new"><b>' + b.ar + '</b></span>'; }).join('');
      }
      paintBadges(j.badges || []);
      loadBoard();
    }).catch(function () { if (xpEl) xpEl.textContent = 'مش قادرين نحفظ النتيجة — جرّب تاني.'; });
  }

  function paintBadges(list) {
    var host = document.getElementById('bzGmBadges');
    if (!host) return;
    var have = {};
    list.forEach(function (b) { have[b.key] = true; });
    Array.prototype.forEach.call(host.querySelectorAll('.bz-badge'), function (el) {
      var key = el.getAttribute('data-key');
      if (key && have[key]) el.classList.add('is-on');
    });
  }

  function loadBoard() {
    var tb = document.getElementById('bzGmBoard');
    if (!tb) return;
    fetch(root.getAttribute('data-board-api'), { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var rows = (j && j.rows) || [];
        if (!rows.length) { tb.innerHTML = '<tr><td colspan="5"><p class="empty-inline">لسه محدش لعب — كن أول واحد.</p></td></tr>'; return; }
        tb.innerHTML = rows.map(function (r) {
          return '<tr class="' + (r.me ? 'is-me' : '') + '"><td>' + r.rank + '</td><td>' + (r.me ? '🎯 ' : '') + escapeHtml(r.name) + '</td><td>' + r.xp + '</td><td>' + r.level + '</td><td>' + r.games + '</td></tr>';
        }).join('');
      }).catch(function () {});
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  var lessonExam = '';
  try {
    var qp = new URLSearchParams(window.location.search);
    lessonExam = qp.get('lesson') || '';
  } catch (e) { lessonExam = ''; }

  function start(withSlug, withMode) {
    slug = withSlug || 'all';
    mode = withMode || 'normal';
    if (lessonExam) mode = 'lesson';
    setup.hidden = true; result.hidden = true; play.hidden = false;
    promptEl.textContent = 'بنجهز الأسئلة…';
    optionsEl.innerHTML = '';
    mistakes = []; cleared = []; answered = 0; correct = 0; score = 0; streak = 0; best = 0; idx = 0;
    scoreEl.textContent = '0'; streakEl.textContent = '🔥 0';
    var cfg = MODES[mode];
    var api = root.getAttribute('data-questions-api') + '?subject=' + encodeURIComponent(slug) + '&n=' + (mode === 'lesson' ? 15 : cfg.count) + '&mode=' + mode + (lessonExam ? '&exam=' + encodeURIComponent(lessonExam) : '');
    fetch(api, { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        questions = (j && j.questions) || [];
        if (!questions.length) {
          play.hidden = true; setup.hidden = false;
          if (bestEl) bestEl.textContent = (j && j.empty === 'mistakes') ? 'مفيش أخطاء مسجلة عندك — العب جولة عادية الأول.' : 'مفيش أسئلة كفاية في المادة دي لسه — جرّب مادة تانية.';
          return;
        }
        if (mode === 'blitz') {
          blitzLeft = 60;
          setTimer(blitzLeft, 60);
          blitzTimer = setInterval(function () {
            blitzLeft -= 1;
            setTimer(blitzLeft, 60);
            timerEl.querySelector('b').textContent = blitzLeft;
            if (blitzLeft <= 0) { clearInterval(blitzTimer); finish(); }
          }, 1000);
        }
        render();
      })
      .catch(function () {
        play.hidden = true; setup.hidden = false;
        if (bestEl) bestEl.textContent = 'مش قادرين نجيب الأسئلة دلوقتي — جرّب تاني.';
      });
  }

  var currentMode = 'normal';
  Array.prototype.forEach.call(document.querySelectorAll('.bz-gm-mode'), function (b) {
    b.addEventListener('click', function () {
      if (b.disabled) return;
      currentMode = b.getAttribute('data-mode') || 'normal';
      Array.prototype.forEach.call(document.querySelectorAll('.bz-gm-mode'), function (x) { x.classList.toggle('is-active', x === b); });
      showBest();
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('.bz-gm-subject'), function (b) {
    b.addEventListener('click', function () { start(b.getAttribute('data-slug'), currentMode); });
  });
  var again = document.getElementById('bzGmAgain');
  if (again) again.addEventListener('click', function () { start(slug, mode); });
  var other = document.getElementById('bzGmOther');
  if (other) other.addEventListener('click', function () { result.hidden = true; setup.hidden = false; showBest(); });
  showBest();
  loadBoard();
  if (lessonExam) {
    var setupEl = document.getElementById('bzGmSetup');
    if (setupEl) setupEl.hidden = true;
    start('all', 'lesson');
  }
})();
