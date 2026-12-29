/* Exam countdown: ticks once a second, always computed from the clock so a page left
   in the background still shows the right numbers when you come back. */
(function () {
  'use strict';
  var cards = Array.prototype.slice.call(document.querySelectorAll('[data-countdown]'));
  if (!cards.length) return;

  var states = cards.map(function (card) {
    return {
      card: card,
      target: new Date(card.getAttribute('data-countdown')).getTime(),
      d: card.querySelector('[data-cd="d"]'),
      h: card.querySelector('[data-cd="h"]'),
      m: card.querySelector('[data-cd="m"]'),
      s: card.querySelector('[data-cd="s"]'),
      grid: card.querySelector('[data-cd-grid]'),
      done: card.querySelector('[data-cd-done]')
    };
  });

  function pad(v) { return v < 10 ? '0' + v : String(v); }

  function tick() {
    var now = Date.now();
    states.forEach(function (st) {
      var left = st.target - now;
      if (!isFinite(st.target)) return;
      if (left <= 0) {
        if (st.grid) st.grid.hidden = true;
        if (st.done) st.done.hidden = false;
        return;
      }
      var sec = Math.floor(left / 1000);
      var days = Math.floor(sec / 86400);
      var hours = Math.floor((sec % 86400) / 3600);
      var mins = Math.floor((sec % 3600) / 60);
      var secs = sec % 60;
      if (st.d) st.d.textContent = String(days);
      if (st.h) st.h.textContent = pad(hours);
      if (st.m) st.m.textContent = pad(mins);
      if (st.s) st.s.textContent = pad(secs);
    });
  }

  tick();
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });
})();
