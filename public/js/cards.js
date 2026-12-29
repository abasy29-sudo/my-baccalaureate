/* Flashcard review: show the answer, then say whether he knew it. The server sets the next date. */
(function () {
  'use strict';
  var box = document.querySelector('.fc-review[data-card]');
  if (!box) return;
  var id = Number(box.getAttribute('data-card'));
  var showBtn = document.getElementById('fcShow');
  var gradeBox = document.getElementById('fcGrade');
  var back = document.getElementById('fcBack');
  var actions = document.getElementById('fcActions');
  if (showBtn) showBtn.addEventListener('click', function () {
    back.hidden = false;
    actions.hidden = true;
    gradeBox.hidden = false;
  });
  Array.prototype.forEach.call(gradeBox.querySelectorAll('button[data-known]'), function (b) {
    b.addEventListener('click', function () {
      b.disabled = true;
      fetch('/api/cards/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: id, known: b.getAttribute('data-known') === '1' })
      }).then(function () { location.reload(); }).catch(function () { b.disabled = false; });
    });
  });
})();
