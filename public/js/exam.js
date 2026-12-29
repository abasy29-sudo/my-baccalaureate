/* Exam timer: counts down to the deadline and submits the exam when time is up. */
(function () {
  'use strict';
  var el = document.getElementById('examTimer');
  var form = document.getElementById('examForm');
  if (!el || !form) return;
  var ends = new Date(el.getAttribute('data-ends')).getTime();
  var submitted = false;
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function tick() {
    var left = Math.max(0, Math.floor((ends - Date.now()) / 1000));
    el.textContent = pad(Math.floor(left / 60)) + ':' + pad(left % 60);
    el.classList.toggle('is-low', left <= 60);
    if (left <= 0 && !submitted) {
      submitted = true;
      form.submit();
    }
  }
  form.addEventListener('submit', function () { submitted = true; });
  tick();
  setInterval(tick, 1000);
})();
