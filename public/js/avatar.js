/* Profile photo: the phone or laptop picture is cropped to a square, shrunk to 320px and
   shown in a preview before anything is saved. The crop happens on the device, so the
   server only ever receives the small square. */
(function () {
  'use strict';
  var input = document.getElementById('avatarFile');
  var form = document.getElementById('avatarForm');
  if (!input || !form) return;
  var hidden = document.getElementById('avatarData');
  var preview = document.getElementById('avatarPreview');
  var err = document.getElementById('avatarErr');
  var saveBtn = document.getElementById('avatarSave');
  var clearBtn = document.getElementById('avatarClear');
  var MAX_MB = 12;

  function showError(msg) {
    if (!err) return;
    err.textContent = msg || '';
    err.hidden = !msg;
  }

  input.addEventListener('change', function () {
    showError('');
    var file = input.files && input.files[0];
    if (!file) return;
    if (!/^image\//.test(file.type)) { showError('اختار صورة (JPG أو PNG أو WebP).'); input.value = ''; return; }
    if (file.size > MAX_MB * 1024 * 1024) {
      showError('الصورة كبيرة (' + Math.round(file.size / 1048576) + ' ميجا). الحد الأقصى ' + MAX_MB + ' ميجا.');
      input.value = '';
      return;
    }
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      var side = Math.min(img.naturalWidth, img.naturalHeight);
      var sx = Math.round((img.naturalWidth - side) / 2);
      var sy = Math.round((img.naturalHeight - side) / 2);
      var canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 320;
      var c = canvas.getContext('2d');
      c.fillStyle = '#0b1220';
      c.fillRect(0, 0, 320, 320);
      c.drawImage(img, sx, sy, side, side, 0, 0, 320, 320);
      var data = canvas.toDataURL('image/jpeg', 0.86);
      URL.revokeObjectURL(url);
      if (hidden) hidden.value = data;
      if (preview) { preview.src = data; preview.hidden = false; }
      if (saveBtn) saveBtn.disabled = false;
    };
    img.onerror = function () { showError('مش قادر أقرا الصورة دي، جرّب صورة تانية.'); URL.revokeObjectURL(url); };
    img.src = url;
  });

  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      if (!window.confirm('ترجع للحرف الملوّن؟')) return;
      form.querySelector('input[name="action"]').value = 'avatar.delete';
      form.submit();
    });
  }
})();
