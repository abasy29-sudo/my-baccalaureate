/* حوار الدرس: رسايل بتظهر واحدة ورا التانية زي شات حقيقي، مع تشغيل/إيقاف وسرعة. */
(function () {
  'use strict';
  var root = document.getElementById('bzLesson');
  if (!root) return;
  var stream = document.getElementById('bzLsStream');
  var typing = document.getElementById('bzLsTyping');
  var playBtn = document.getElementById('bzLsPlay');
  var nextBtn = document.getElementById('bzLsNext');
  var restartBtn = document.getElementById('bzLsRestart');
  var progEl = document.getElementById('bzLsProg');
  var barEl = document.getElementById('bzLsBar');
  var cta = document.getElementById('bzLsCta');
  var notif = document.getElementById('bzLsNotif');

  var script = [];
  try { script = JSON.parse(root.getAttribute('data-script') || '[]'); } catch (e) { script = []; }
  if (!script.length) return;

  var teacherName = root.getAttribute('data-teacher') || 'أستاذ المادة';
  var askerName = root.getAttribute('data-asker') || 'أحمد';
  var teacherImg = root.getAttribute('data-timg') || '';
  var PEOPLE = {
    teacher: { name: teacherName, role: 'شرح', initial: 'أ', img: teacherImg },
    yusuf: { name: askerName, role: 'طالب', initial: 'أ', img: '/static/img/teachers/student.jpg' },
    /* توافق مع أي سكريبت قديم */
    salma: { name: teacherName, role: 'شرح', initial: 'أ', img: teacherImg },
    kareem: { name: askerName, role: 'طالب', initial: 'أ', img: '/static/img/teachers/student.jpg' }
  };
  var STICKERS = { clap: '/static/img/stickers/clap.svg', idea: '/static/img/stickers/idea.svg',
    ok: '/static/img/stickers/ok.svg', think: '/static/img/stickers/think.svg',
    wrong: '/static/img/stickers/wrong.svg', done: '/static/img/stickers/done.svg' };
  var i = 0, playing = false, speed = 1, timer = null;

  /* أوقات الرسايل: بتبدأ من وقت قبل دلوقتي وتزيد دقيقة/دقيقتين كل رسالة
     عشان تبان محادثة حقيقية مش كلها نفس الدقيقة. */
  var START = Date.now() - script.length * 95 * 1000;
  var stamp = 0, k = 0;
  function nextTime() {
    stamp += (k++ % 2 === 0) ? 95 : 130; /* ٩٥ ثانية / ١٣٠ ثانية بالتبادل */
    var d = new Date(START + stamp * 1000);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function paintProgress() {
    if (progEl) progEl.textContent = i + ' من ' + script.length;
    if (barEl) barEl.style.width = Math.round((i / script.length) * 100) + '%';
  }
  function addMessage(m) {
    var who = PEOPLE[m.from] || PEOPLE.teacher;
    var row = document.createElement('div');
    row.className = 'bz-ls__msg bz-ls__msg--' + ((m.from === 'yusuf' || m.from === 'kareem') ? 'me' : 'them');
    row.innerHTML =
      '<span class="bz-ls__msg-ava">' + (who.img
        ? '<img src="' + esc(who.img) + '" alt="" loading="lazy" onerror="this.style.display=\'none\';this.parentNode.textContent=\'' + esc(who.initial) + '\';">'
        : esc(who.initial)) + '</span>' +
      '<div class="bz-ls__bubble">' +
        '<b class="bz-ls__who">' + esc(who.name) + ' <small>' + esc(who.role) + '</small></b>' +
        '<p>' + esc(m.text) + '</p>' +
        '<span class="bz-ls__meta">' + nextTime() + ((m.from === 'yusuf' || m.from === 'kareem') ? ' <i class="bz-ls__tick">✓✓</i>' : '') + '</span>' +
      '</div>';
    stream.appendChild(row);
    if (m.sticker && STICKERS[m.sticker]) {
      var st = document.createElement('div');
      st.className = 'bz-ls__sticker bz-ls__sticker--' + ((m.from === 'yusuf' || m.from === 'kareem') ? 'me' : 'them');
      st.innerHTML = '<span><img src="' + STICKERS[m.sticker] + '" alt=""></span>';
      stream.appendChild(st);
      requestAnimationFrame(function () { st.classList.add('is-in'); });
      setTimeout(function () { stream.scrollTo({ top: stream.scrollHeight, behavior: 'smooth' }); }, 220);
    }
    requestAnimationFrame(function () {
      row.classList.add('is-in');
      stream.scrollTo({ top: stream.scrollHeight, behavior: 'smooth' });
    });
  }
  function step() {
    if (i >= script.length) return finish();
    if (typing) typing.hidden = false;
    var delay = ((script[i].from === 'yusuf' || script[i].from === 'kareem') ? 1400 : 2100) / speed;
    setTimeout(function () {
      if (typing) typing.hidden = true;
      addMessage(script[i]);
      i += 1;
      paintProgress();
      if (i >= script.length) return finish();
      if (playing) timer = setTimeout(step, (1500 / speed));
    }, delay);
  }
  function finish() {
    playing = false;
    clearTimeout(timer);
    if (typing) typing.hidden = true;
    if (playBtn) playBtn.querySelector('span').textContent = 'خلص الحوار';
    if (cta) cta.hidden = false;
    paintProgress();
  }
  function play() {
    if (i >= script.length) return restart();
    playing = true;
    if (playBtn) playBtn.querySelector('span').textContent = 'إيقاف';
    step();
  }
  function pause() {
    playing = false;
    clearTimeout(timer);
    if (playBtn) playBtn.querySelector('span').textContent = 'تشغيل';
  }
  function restart() {
    pause();
    stream.innerHTML = '';
    i = 0;
    if (cta) cta.hidden = true;
    paintProgress();
    play();
  }

  if (playBtn) playBtn.addEventListener('click', function () { playing ? pause() : play(); });
  if (nextBtn) nextBtn.addEventListener('click', function () {
    clearTimeout(timer);
    playing = false;
    if (i >= script.length) return;
    if (typing) typing.hidden = true;
    addMessage(script[i]); i += 1; paintProgress();
    if (playBtn) playBtn.querySelector('span').textContent = 'تشغيل';
    if (i >= script.length) finish();
  });
  if (restartBtn) restartBtn.addEventListener('click', restart);
  Array.prototype.forEach.call(document.querySelectorAll('.bz-ls__speed'), function (b) {
    b.addEventListener('click', function () {
      speed = Number(b.getAttribute('data-speed')) || 1;
      Array.prototype.forEach.call(document.querySelectorAll('.bz-ls__speed'), function (x) { x.classList.toggle('is-on', x === b); });
    });
  });
  if (notif) setTimeout(function () { notif.classList.add('is-gone'); }, 9000);

  paintProgress();
  setTimeout(function () {
    var card = document.getElementById('bzLesson');
    if (card && card.getBoundingClientRect().top < 0) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    play();
  }, 600);
})();
