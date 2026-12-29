/* instant filter on the lectures page: the GET form still works without JS */
(function () {
  var input = document.querySelector('.lec-tools input[type="search"]');
  var cards = Array.prototype.slice.call(document.querySelectorAll('.lecture-card[data-search]'));
  if (!input || !cards.length) return;
  var chapters = Array.prototype.slice.call(document.querySelectorAll('.chapter'));
  var blocks = Array.prototype.slice.call(document.querySelectorAll('.subj-block'));
  function norm(s) { return (s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim(); }
  function apply() {
    var q = norm(input.value);
    cards.forEach(function (c) { c.hidden = q ? norm(c.getAttribute('data-search')).indexOf(q) === -1 : false; });
    chapters.forEach(function (ch) {
      var any = Array.prototype.some.call(ch.querySelectorAll('.lecture-card'), function (c) { return !c.hidden; });
      ch.hidden = !any;
    });
    blocks.forEach(function (b) {
      var any = Array.prototype.some.call(b.querySelectorAll('.chapter'), function (c) { return !c.hidden; });
      b.hidden = !any;
    });
  }
  input.addEventListener('input', apply);
})();
