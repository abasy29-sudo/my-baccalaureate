/* تأكيد قبل حذف الحساب — رسالة واضحة قبل ما الفورم يتم */
(function () {
  'use strict';
  var form = document.querySelector('[data-bz-delete-form]');
  if (!form) return;
  form.addEventListener('submit', function (e) {
    var ok = window.confirm('هيتشال حسابك وكل بياناتك نهائيًا ومفيش رجوع. متأكد؟');
    if (!ok) { e.preventDefault(); }
  });
})();
