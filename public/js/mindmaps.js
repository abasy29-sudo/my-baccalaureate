/* Mind map viewer: zoom + pan, mouse and touch (pinch), no libraries. */
(function () {
  var viewer = document.getElementById('mmViewer');
  if (!viewer) return;
  var stage = document.getElementById('mmStage');
  var img = document.getElementById('mmImg');
  var frame = document.getElementById('mmFrame');
  var titleEl = document.getElementById('mmTitle');
  var zoomEl = document.getElementById('mmZoom');
  var openEl = document.getElementById('mmOpen');

  var scale = 1, tx = 0, ty = 0, mode = 'image';
  var dragging = false, lastX = 0, lastY = 0, pinchStart = 0, pinchScale = 1;

  function apply() {
    if (mode === 'image') {
      img.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
      zoomEl.textContent = Math.round(scale * 100) + '%';
    }
  }
  function setScale(next, cx, cy) {
    var s = Math.min(5, Math.max(0.4, next));
    if (cx != null && mode === 'image') {
      var rect = stage.getBoundingClientRect();
      var px = cx - rect.left - rect.width / 2;
      var py = cy - rect.top - rect.height / 2;
      tx = px - (px - tx) * (s / scale);
      ty = py - (py - ty) * (s / scale);
    }
    scale = s;
    apply();
  }
  function reset() { scale = 1; tx = 0; ty = 0; apply(); }

  function open(card) {
    var src = card.getAttribute('data-src') || card.getAttribute('href') || '';
    if (!src) return;
    mode = card.getAttribute('data-viewer') === 'pdf' ? 'pdf' : 'image';
    titleEl.textContent = card.getAttribute('data-title') || '';
    openEl.href = src;
    reset();
    if (mode === 'pdf') {
      img.hidden = true;
      img.removeAttribute('src');
      frame.hidden = false;
      frame.src = src + '#view=FitH';
      zoomEl.textContent = 'PDF';
      viewer.classList.add('is-pdf');
    } else {
      frame.hidden = true;
      frame.removeAttribute('src');
      img.hidden = false;
      img.src = src;
      img.alt = card.getAttribute('data-title') || '';
      viewer.classList.remove('is-pdf');
    }
    viewer.hidden = false;
    document.body.classList.add('no-scroll');
    document.getElementById('mmIn').focus();
  }
  function close() {
    viewer.hidden = true;
    frame.removeAttribute('src');
    document.body.classList.remove('no-scroll');
  }

  /* ?open=<id> opens one map directly, so a map can be linked to. */
  var want = new URLSearchParams(location.search).get('open');
  if (want) {
    var target = document.querySelector('.mm-card[data-id="' + want.replace(/[^0-9]/g, '') + '"]');
    if (target) open(target);
  }

  document.querySelectorAll('.mm-card').forEach(function (card) {
    card.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
      e.preventDefault();
      open(card);
    });
  });

  document.getElementById('mmClose').addEventListener('click', close);
  document.getElementById('mmIn').addEventListener('click', function () { setScale(scale + 0.25); });
  document.getElementById('mmOut').addEventListener('click', function () { setScale(scale - 0.25); });
  document.getElementById('mmReset').addEventListener('click', reset);

  stage.addEventListener('wheel', function (e) {
    if (mode !== 'image') return;
    e.preventDefault();
    setScale(scale * (e.deltaY < 0 ? 1.12 : 0.89), e.clientX, e.clientY);
  }, { passive: false });

  stage.addEventListener('pointerdown', function (e) {
    if (mode !== 'image') return;
    dragging = true;
    lastX = e.clientX; lastY = e.clientY;
    stage.setPointerCapture(e.pointerId);
    stage.classList.add('is-grabbing');
  });
  stage.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    tx += e.clientX - lastX; ty += e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    apply();
  });
  function endDrag(e) {
    dragging = false;
    stage.classList.remove('is-grabbing');
    if (e && e.pointerId != null && stage.hasPointerCapture && stage.hasPointerCapture(e.pointerId)) {
      stage.releasePointerCapture(e.pointerId);
    }
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('pointerleave', endDrag);

  stage.addEventListener('touchstart', function (e) {
    if (mode !== 'image') return;
    if (e.touches.length === 2) {
      pinchStart = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      pinchScale = scale;
      dragging = false;
    }
  }, { passive: true });
  stage.addEventListener('touchmove', function (e) {
    if (mode !== 'image' || e.touches.length !== 2 || !pinchStart) return;
    e.preventDefault();
    var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    setScale(pinchScale * (d / pinchStart),
      (e.touches[0].clientX + e.touches[1].clientX) / 2,
      (e.touches[0].clientY + e.touches[1].clientY) / 2);
  }, { passive: false });
  stage.addEventListener('touchend', function (e) {
    if (e.touches.length < 2) pinchStart = 0;
  }, { passive: true });

  document.addEventListener('keydown', function (e) {
    if (viewer.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === '+' || e.key === '=') setScale(scale + 0.25);
    else if (e.key === '-') setScale(scale - 0.25);
    else if (e.key === '0') reset();
  });
})();
