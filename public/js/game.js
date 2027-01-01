/* لعبة الأسئلة — ١٠ أسئلة، ٢٠ ثانية للسؤال، نقاط حسب الصعوبة + مكافأة سرعة + ستريك.
   مفيش أي ملفات صوت خارجية: النغمات بتتولد في المتصفح بـ WebAudio. */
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

  var TOTAL = 10, SECONDS = 20;
  var POINTS = { easy: 10, medium: 15, hard: 25 };
  var questions = [], idx = 0, score = 0, streak = 0, best = 0, correct = 0;
  var timer = null, left = SECONDS, locked = false, slug = 'all', muted = false;
  var audioCtx = null;

  function bestKey(s) { return 'bz-game-best-' + s; }
  function showBest() {
    var v = 0;
    try { v = Number(localStorage.getItem(bestKey(slug)) || 0); } catch (e) {}
    if (bestEl) bestEl.textContent = v ? 'أعلى نتيجة عندك في ' + (slug === 'all' ? 'كل المواد' : slug) + ': ' + v + ' نقطة' : '';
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

  function setTimer(sec) {
    var pct = Math.max(0, Math.min(100, (sec / SECONDS) * 100));
    timerEl.style.setProperty('--p', pct + '%');
    timerEl.querySelector('b').textContent = sec;
    timerEl.classList.toggle('is-low', sec <= 5);
  }

  function startTimer() {
    left = SECONDS; setTimer(left);
    clearInterval(timer);
    timer = setInterval(function () {
      left -= 1; setTimer(left);
      if (left <= 3 && left > 0) beep(520, 0.05, 'square');
      if (left <= 0) { clearInterval(timer); answer(-1); }
    }, 1000);
  }

  function render() {
    var q = questions[idx];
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
    var btns = optionsEl.querySelectorAll('.bz-gm__opt');
    btns.forEach(function (b, i) {
      if (i === q.answerIndex) b.classList.add('is-right');
      else if (i === pick) b.classList.add('is-wrong');
      b.disabled = true;
    });
    if (right) {
      correct += 1; streak += 1;
      if (streak > best) best = streak;
      var base = POINTS[q.difficulty] || 15;
      var timeBonus = Math.round((left / SECONDS) * 8);
      var streakBonus = streak >= 3 ? 5 : 0;
      score += base + timeBonus + streakBonus;
      beep(760, 0.12, 'sine'); setTimeout(function () { beep(980, 0.1, 'sine'); }, 110);
      feedback.textContent = 'صح ✅ ' + (q.explanation || '');
    } else {
      streak = 0;
      beep(220, 0.18, 'sawtooth');
      feedback.textContent = (pick === -1 ? 'الوقت خلص ⏰ ' : 'غلط ❌ ') + (q.explanation || ('الإجابة الصح: ' + q.options[q.answerIndex]));
    }
    feedback.hidden = false;
    scoreEl.textContent = score;
    streakEl.textContent = '🔥 ' + streak;
    setTimeout(function () {
      idx += 1;
      if (idx >= questions.length) finish(); else render();
    }, 1400);
  }

  function finish() {
    play.hidden = true;
    result.hidden = false;
    var pct = Math.round((correct / questions.length) * 100);
    document.getElementById('bzGmResScore').textContent = score;
    document.getElementById('bzGmResCorrect').textContent = correct + '/' + questions.length;
    document.getElementById('bzGmResStreak').textContent = best;
    document.getElementById('bzGmResTitle').textContent = pct >= 80 ? 'وحش! ' + pct + '٪ صح 🔥' : pct >= 50 ? 'حلو — ' + pct + '٪ صح، تقدر أحسن' : 'يلا نجرّب تاني — ' + pct + '٪ صح';
    var prev = 0;
    try { prev = Number(localStorage.getItem(bestKey(slug)) || 0); } catch (e) {}
    if (score > prev) { try { localStorage.setItem(bestKey(slug), String(score)); } catch (e) {} }
    beep(660, 0.14); setTimeout(function () { beep(880, 0.14); }, 150); setTimeout(function () { beep(1100, 0.2); }, 300);
  }

  function start(withSlug) {
    slug = withSlug || 'all';
    setup.hidden = true; result.hidden = true; play.hidden = false;
    promptEl.textContent = 'بنجهز الأسئلة…';
    optionsEl.innerHTML = '';
    fetch(root.getAttribute('data-questions-api') + '?subject=' + encodeURIComponent(slug) + '&n=' + TOTAL, { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        questions = (j && j.questions) || [];
        if (!questions.length) {
          play.hidden = true; setup.hidden = false;
          if (bestEl) bestEl.textContent = 'مفيش أسئلة كفاية في المادة دي لسه — جرّب مادة تانية.';
          return;
        }
        idx = 0; score = 0; streak = 0; best = 0; correct = 0;
        scoreEl.textContent = '0'; streakEl.textContent = '🔥 0';
        render();
      })
      .catch(function () {
        play.hidden = true; setup.hidden = false;
        if (bestEl) bestEl.textContent = 'مش قادرين نجيب الأسئلة دلوقتي — جرّب تاني.';
      });
  }

  document.querySelectorAll('.bz-gm-subject').forEach(function (b) {
    b.addEventListener('click', function () { start(b.getAttribute('data-slug')); });
  });
  var again = document.getElementById('bzGmAgain');
  if (again) again.addEventListener('click', function () { start(slug); });
  var other = document.getElementById('bzGmOther');
  if (other) other.addEventListener('click', function () { result.hidden = true; setup.hidden = false; showBest(); });
  showBest();
})();
