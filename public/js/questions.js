/* Question bank: answer a question, get it checked on the server, see the right answer.
   A wrong answer is saved to My Mistakes by the server, not by the page. */
(function () {
  'use strict';
  var cards = document.querySelectorAll('.q-card[data-q]');
  if (!cards.length) return;

  function reveal(card, ok, answer, explanation) {
    var result = card.querySelector('.q-result');
    var box = card.querySelector('.q-answer');
    if (result) {
      result.hidden = false;
      result.className = 'q-result ' + (ok ? 'is-ok' : 'is-bad');
      result.textContent = ok ? 'صح ✅' : 'غلط — شوف الإجابة تحت';
    }
    if (box) {
      box.hidden = false;
      var t = box.querySelector('.q-answer__text');
      if (t) t.textContent = answer;
      var e = box.querySelector('.q-expl');
      if (e) e.textContent = explanation || '';
    }
    Array.prototype.forEach.call(card.querySelectorAll('.q-opt, .q-fill button, .q-fill input'), function (el) {
      el.disabled = true;
    });
  }

  function send(id, given, card) {
    fetch('/api/answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: Number(id), given: given })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || typeof j.correct === 'undefined') return;
      reveal(card, j.correct, j.answer, j.explanation);
    }).catch(function () {});
  }

  Array.prototype.forEach.call(cards, function (card) {
    var id = card.getAttribute('data-q');
    card.addEventListener('click', function (ev) {
      var opt = ev.target.closest('.q-opt');
      if (!opt || opt.disabled) return;
      opt.classList.add('is-picked');
      send(id, opt.getAttribute('data-val'), card);
    });
    var form = card.querySelector('.q-fill');
    if (form) form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var input = form.querySelector('input');
      if (!input || !input.value.trim()) return;
      send(id, input.value, card);
    });
  });
})();
