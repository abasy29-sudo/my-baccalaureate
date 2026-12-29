/* Word dictionary: instant search, newest/A-Z order, and pronunciation through the
   browser's own speech engine. Nothing leaves the device; no external site is opened. */
(function () {
  'use strict';
  var list = document.getElementById('dictList');
  if (!list) return;
  var input = document.getElementById('dictSearch');
  var emptyMsg = document.getElementById('dictEmpty');
  var countEl = document.getElementById('dictCount');
  var sortBtns = Array.prototype.slice.call(document.querySelectorAll('[data-sort]'));
  var note = document.getElementById('dictSpeechNote');
  var cards = function () { return Array.prototype.slice.call(list.querySelectorAll('.dict-card')); };
  var all = cards();

  /* ── search + sort ─────────────────────────────────────────────── */
  function apply() {
    var q = (input && input.value || '').trim().toLowerCase();
    var shown = 0;
    all.forEach(function (c) {
      var hit = !q || (c.getAttribute('data-haystack') || '').indexOf(q) !== -1;
      c.hidden = !hit;
      if (hit) shown += 1;
    });
    if (emptyMsg) emptyMsg.hidden = shown !== 0 || !all.length;
    if (countEl) countEl.textContent = q ? shown + ' / ' + all.length : String(all.length);
  }
  if (input) {
    input.addEventListener('input', apply);
    input.addEventListener('search', apply);
  }
  sortBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      var mode = b.getAttribute('data-sort');
      sortBtns.forEach(function (x) { x.classList.toggle('is-active', x === b); });
      var ordered = all.slice().sort(function (a, b2) {
        if (mode === 'abc') {
          return String(a.getAttribute('data-word') || '').toLowerCase()
            .localeCompare(String(b2.getAttribute('data-word') || '').toLowerCase(), 'en');
        }
        return String(b2.getAttribute('data-created') || '').localeCompare(String(a.getAttribute('data-created') || ''))
          || Number(b2.getAttribute('data-id')) - Number(a.getAttribute('data-id'));
      });
      ordered.forEach(function (c) { list.appendChild(c); });
    });
  });

  /* ── pronunciation ─────────────────────────────────────────────── */
  var synth = window.speechSynthesis;
  var voices = [];
  var buttons = Array.prototype.slice.call(document.querySelectorAll('.dict-say'));

  function englishVoice() {
    var en = voices.filter(function (v) { return /^en([-_]|$)/i.test(v.lang || ''); });
    if (!en.length) return null;
    return en.filter(function (v) { return /^en[-_]US$/i.test(v.lang); })[0]
      || en.filter(function (v) { return /^en[-_]GB$/i.test(v.lang); })[0]
      || en[0];
  }

  function loadVoices() {
    voices = synth ? synth.getVoices() || [] : [];
    var v = englishVoice();
    buttons.forEach(function (b) {
      var off = !synth || !v;
      b.disabled = off;
      b.classList.toggle('is-off', off);
      b.title = off ? 'مفيش صوت إنجليزي على الجهاز' : 'اسمع النطق';
    });
    if (note) note.hidden = !!v;
  }

  if (synth) {
    loadVoices();
    if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', loadVoices);
    else synth.onvoiceschanged = loadVoices;
    setTimeout(loadVoices, 400);
    setTimeout(loadVoices, 1500);
  } else {
    loadVoices();
  }

  buttons.forEach(function (b) {
    b.addEventListener('click', function () {
      var word = b.getAttribute('data-say') || '';
      if (!synth || !word) return;
      var v = englishVoice();
      if (!v) { loadVoices(); return; }
      try { synth.cancel(); } catch (e) {}
      var u = new SpeechSynthesisUtterance(word);
      u.voice = v;
      u.lang = v.lang || 'en-US';
      u.rate = 0.9;
      u.pitch = 1;
      u.onstart = function () { b.classList.add('is-saying'); };
      u.onend = function () { b.classList.remove('is-saying'); };
      u.onerror = function () { b.classList.remove('is-saying'); };
      synth.speak(u);
    });
  });
})();
