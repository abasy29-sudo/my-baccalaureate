/* Lecture-exam paper behaviour: countdown, autosave, progress, safe submit. */
(function () {
  'use strict';
  var form = document.getElementById('lx-form');
  var timer = document.getElementById('lx-timer');
  var progress = document.getElementById('lx-progress');
  var submitBtn = document.getElementById('lx-submit');
  if (!form) return;

  /* ---- countdown ---- */
  var remaining = Number(timer && timer.getAttribute('data-server-remaining')) || 0;
  var endsAt = timer && timer.getAttribute('data-ends-at');
  if (endsAt) {
    var drift = Date.parse(endsAt) - Date.now();
    if (isFinite(drift)) remaining = Math.max(0, Math.round(drift / 1000));
  }
  var submitted = false;

  function two(n) { return String(n).padStart(2, '0'); }

  function paintTimer() {
    if (!timer) return;
    var m = Math.floor(remaining / 60);
    var s = remaining % 60;
    timer.textContent = two(m) + ':' + two(s);
    timer.classList.toggle('is-low', remaining <= 300);
  }

  function tick() {
    if (submitted) return;
    remaining -= 1;
    if (remaining <= 0) {
      remaining = 0;
      paintTimer();
      submitted = true;
      if (timer) timer.textContent = 'انتهى الوقت';
      form.submit();
      return;
    }
    paintTimer();
  }

  paintTimer();
  setInterval(tick, 1000);

  /* ---- progress ---- */
  var questions = Array.prototype.slice.call(document.querySelectorAll('.lx-q'));

  function answered(card) {
    var radio = card.querySelector('input[type="radio"]:checked');
    if (radio) return true;
    var area = card.querySelector('textarea');
    return !!(area && area.value.trim().length > 0);
  }

  function paintProgress() {
    if (!progress) return;
    var done = questions.filter(answered).length;
    progress.textContent = 'أجبت ' + done + ' من ' + questions.length;
  }

  /* ---- autosave ---- */
  var saveUrl = form.getAttribute('data-autosave');
  var dirty = false;
  var saving = false;
  var status = document.createElement('span');
  status.className = 'tiny';
  status.style.marginInlineStart = '8px';
  if (progress && progress.parentNode) progress.parentNode.appendChild(status);

  function collect() {
    var answers = {};
    questions.forEach(function (card) {
      var radio = card.querySelector('input[type="radio"]:checked');
      var area = card.querySelector('textarea');
      if (radio) answers[radio.name] = radio.value;
      else if (area && area.value.trim()) answers[area.name] = area.value;
    });
    return answers;
  }

  function save(force) {
    if (!saveUrl || saving || submitted) return;
    if (!dirty && !force) return;
    saving = true;
    status.textContent = 'بيتحفظ…';
    fetch(saveUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ answers: collect() })
    }).then(function (res) {
      if (res.status === 409) {
        status.textContent = 'الوقت خلص';
        submitted = true;
        window.location.href = window.location.pathname.replace(/\/a\/([^/]+)$/, '/a/$1/result');
        return null;
      }
      return res.ok ? res.json() : null;
    }).then(function (data) {
      if (data && data.ok) {
        dirty = false;
        status.textContent = 'اتحفظ ✓';
        setTimeout(function () { if (!dirty) status.textContent = ''; }, 2500);
      }
    }).catch(function () {
      status.textContent = 'مش قادر يحفظ — هنجرب تاني';
      dirty = true;
    }).then(function () { saving = false; });
  }

  form.addEventListener('input', function (event) {
    dirty = true;
    paintProgress();
    clearTimeout(save._t);
    save._t = setTimeout(function () { save(true); }, 1200);
  });
  form.addEventListener('change', function () { paintProgress(); save(true); });
  setInterval(function () { save(false); }, 10000);
  paintProgress();

  /* ---- submit ---- */
  form.addEventListener('submit', function (event) {
    if (submitted) { event.preventDefault(); return; }
    var done = questions.filter(answered).length;
    var missing = questions.length - done;
    var msg = missing > 0
      ? 'فاضل ' + missing + ' سؤال من غير إجابة. تسلّم الامتحان نهائي؟'
      : 'كل الأسئلة اتجاوبت. تسلّم الامتحان نهائي؟';
    if (!window.confirm(msg)) { event.preventDefault(); return; }
    submitted = true;
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'بيتسلّم…'; }
  });

  window.addEventListener('beforeunload', function (event) {
    if (!submitted && dirty) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
})();
