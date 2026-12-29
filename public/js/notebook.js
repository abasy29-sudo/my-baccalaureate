/* One note: title and body save themselves as he types. No save button. */
(function () {
  'use strict';
  var box = document.querySelector('.note-editor[data-note]');
  if (!box) return;
  var id = Number(box.getAttribute('data-note'));
  var titleEl = document.getElementById('noteTitle');
  var bodyEl = document.getElementById('noteBody');
  var saveEl = document.getElementById('noteSave');
  var whenEl = document.getElementById('noteWhen');
  var timer = null;

  function setState(s) {
    if (!saveEl) return;
    saveEl.textContent = s === 'saving' ? 'بيتحفظ…' : s === 'error' ? 'مش اتحفظ' : 'محفوظ';
    saveEl.classList.toggle('is-saving', s === 'saving');
    saveEl.classList.toggle('is-error', s === 'error');
  }
  function save() {
    setState('saving');
    fetch('/api/notes/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: id, title: titleEl.value, body: bodyEl.value })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.ok) { setState('error'); return; }
      setState('saved');
      if (whenEl && j.at) whenEl.textContent = new Date(j.at).toLocaleString('ar-EG');
      if (titleEl.value.trim()) document.title = titleEl.value.trim() + ' · My Baccalaureate';
    }).catch(function () { setState('error'); });
  }
  function schedule() {
    setState('saving');
    if (timer) clearTimeout(timer);
    timer = setTimeout(save, 800);
  }
  [titleEl, bodyEl].forEach(function (el) {
    if (!el) return;
    el.addEventListener('input', schedule);
    el.addEventListener('blur', function () { if (timer) { clearTimeout(timer); save(); } });
  });
  window.addEventListener('beforeunload', function () { if (timer) save(); });
})();
