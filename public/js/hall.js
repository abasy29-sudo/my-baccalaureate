/* Study hall — live desks. Presence comes from the server, ticking is local. */
(function () {
  'use strict';
  var grid = document.getElementById('deskGrid');
  if (!grid) return;
  var countEl = document.getElementById('hallCount');
  var myCard = document.getElementById('myCard');
  var myTime = document.getElementById('myTime');
  var L = document.documentElement.lang === 'en';
  var T = {
    desk: L ? 'Desk' : 'مقعد',
    empty: L ? 'Empty' : 'فاضي',
    you: L ? 'you' : 'إنت',
    brk: L ? 'On a break' : 'في استراحة',
    students: L ? 'students' : 'طالب',
    done: L ? 'Time is up' : 'خلص الوقت'
  };

  function clock(ms) {
    if (ms < 0) ms = 0;
    var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    s = s % 60;
    var mm = (m < 10 ? '0' : '') + m, ss = (s < 10 ? '0' : '') + s;
    return h ? h + ':' + mm + ':' + ss : mm + ':' + ss;
  }

  function tick() {
    var now = Date.now();
    var els = document.querySelectorAll('[data-ends-at]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var ends = Number(el.getAttribute('data-ends-at'));
      var onBreak = el.getAttribute('data-break') === '1';
      if (!ends) continue;
      if (el.id === 'myCard') {
        var mine = document.getElementById('myTime');
        if (mine) {
          mine.textContent = onBreak ? T.brk : clock(ends - now);
          if (!onBreak && ends - now <= 0) mine.textContent = T.done;
        }
        continue;
      }
      if (el.classList.contains('desk__time')) {
        el.textContent = onBreak ? T.brk : clock(ends - now);
        if (!onBreak && ends - now <= 0) el.textContent = T.done;
      }
    }
  }

  function render(snap) {
    if (countEl) countEl.textContent = snap.online + ' ' + T.students;
    var byDesk = {};
    snap.desks.forEach(function (d) { byDesk[d.desk] = d; });
    var html = '';
    for (var i = 1; i <= snap.capacity; i++) {
      var d = byDesk[i];
      if (d) {
        html += '<div class="desk is-taken' + (d.mine ? ' is-mine' : '') + (d.onBreak ? ' is-break' : '') + '" data-desk="' + i + '">' +
          '<span class="desk__no">' + T.desk + ' ' + i + '</span>' +
          '<span class="desk__who"><span class="dot" style="background:' + (d.avatar || '#2f6bff') + '"></span>' +
          escapeHtml(d.name) + (d.mine ? ' · ' + T.you : '') + '</span>' +
          '<span class="desk__subject">' + escapeHtml(d.subject) + '</span>' +
          '<span class="desk__time" data-ends-at="' + d.endsAt + '" data-break="' + (d.onBreak ? '1' : '0') + '">' +
          (d.onBreak ? T.brk : '—') + '</span></div>';
      } else {
        html += '<div class="desk" data-desk="' + i + '"><span class="desk__no">' + T.desk + ' ' + i + '</span>' +
          '<span class="desk__empty">' + T.empty + '</span></div>';
      }
    }
    grid.innerHTML = html;
    tick();
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function post(url, data) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data || {}),
      credentials: 'same-origin'
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }

  function refresh() {
    fetch('/api/hall', { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (snap) {
        if (!snap || !snap.desks) return;
        render(snap);
        /* someone joined or left while I was watching: my own card follows the server */
        var wasMine = Boolean(myCard);
        var nowMine = Boolean(snap.mine);
        if (wasMine !== nowMine) window.location.reload();
      })
      .catch(function () {});
  }

  var joinForm = document.getElementById('joinForm');
  if (joinForm) {
    joinForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var subject = joinForm.querySelector('[name=subject]').value;
      var minutes = (joinForm.querySelector('[name=minutes]:checked') || {}).value || 45;
      post('/api/hall/join', { subject: subject, minutes: Number(minutes) }).then(function (res) {
        if (res && res.ok) window.location.reload();
        else alert(res && res.error === 'full' ? (L ? 'The hall is full.' : 'القاعة كاملة.') : (L ? 'Could not take a desk.' : 'مقدرتش أقعدك.'));
      });
    });
  }

  var breakBtn = document.getElementById('breakBtn');
  if (breakBtn) {
    breakBtn.addEventListener('click', function () {
      var onBreak = myCard && myCard.getAttribute('data-break') === '1';
      post('/api/hall/break', { on: !onBreak }).then(function () { window.location.reload(); });
    });
  }

  var leaveBtn = document.getElementById('leaveBtn');
  if (leaveBtn) {
    leaveBtn.addEventListener('click', function () {
      post('/api/hall/leave', {}).then(function () { window.location.reload(); });
    });
  }

  setInterval(tick, 1000);
  setInterval(refresh, 4000);
  tick();
})();
