/* The date in the top bar. Egypt's clock, Arabic wording, and it rolls over on its own
   the moment the day changes — no refresh, no server round trip. */
(function () {
  'use strict';
  var full = document.querySelector('[data-today-full]');
  var short = document.querySelector('[data-today-short]');
  var compact = document.querySelector('[data-today-compact]');
  if (!full || !short) return;

  function fmt(fullDate) {
    try {
      return new Intl.DateTimeFormat('ar-EG', {
        timeZone: 'Africa/Cairo',
        weekday: 'long', day: 'numeric', month: 'long',
        year: fullDate ? 'numeric' : undefined
      }).format(new Date());
    } catch (e) { return ''; }
  }
  function key() {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    } catch (e) { return String(new Date().getDate()); }
  }

  var current = key();
  function compactText() {
    try {
      return new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long' }).format(new Date());
    } catch (e) { return ''; }
  }
  function paint() {
    var f = fmt(true), s = fmt(false), c = compactText();
    if (f) full.textContent = f;
    if (s) short.textContent = s;
    if (c && compact) compact.textContent = c;
  }
  paint();
  setInterval(function () {
    var k = key();
    if (k !== current) { current = k; paint(); }
  }, 30000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) paint(); });
})();
