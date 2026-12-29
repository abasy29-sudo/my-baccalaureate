/* Standalone whiteboard: draw, undo, clear, download as PNG. Nothing is stored on the server. */
(function () {
  'use strict';
  var canvas = document.getElementById('wbCanvas');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var tools = document.getElementById('wbTools');
  var colors = document.getElementById('wbColors');
  var widthInput = document.getElementById('wbWidth');
  var paperSel = document.getElementById('wbPaper');
  var undoBtn = document.getElementById('wbUndo');
  var clearBtn = document.getElementById('wbClear');
  var saveBtn = document.getElementById('wbSave');
  var tool = 'pen', color = '#111827', strokes = [], drawing = null;

  function fit() {
    var rect = canvas.getBoundingClientRect();
    var dpr = window.devicePixelRatio || 1;
    var old = strokes;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    strokes = old;
    redraw();
  }
  function redraw() {
    var w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    strokes.forEach(function (s) {
      if (!s.pts.length) return;
      ctx.globalAlpha = s.tool === 'highlight' ? 0.3 : 1;
      ctx.globalCompositeOperation = s.tool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(1, s.w * (w / 1000));
      ctx.beginPath();
      s.pts.forEach(function (p, i) {
        var x = p[0] * w, y = p[1] * h;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] * w + 0.1, s.pts[0][1] * h + 0.1);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  function pos(ev) {
    var r = canvas.getBoundingClientRect();
    return [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height];
  }
  canvas.addEventListener('pointerdown', function (ev) {
    canvas.setPointerCapture(ev.pointerId);
    drawing = { tool: tool, color: tool === 'eraser' ? '#000' : color, w: Number(widthInput.value), pts: [pos(ev)] };
    strokes.push(drawing);
  });
  canvas.addEventListener('pointermove', function (ev) {
    if (!drawing) return;
    drawing.pts.push(pos(ev));
    redraw();
  });
  function end() { drawing = null; }
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  if (tools) tools.addEventListener('click', function (ev) {
    var b = ev.target.closest('.nb-tool');
    if (!b) return;
    tool = b.getAttribute('data-tool');
    Array.prototype.forEach.call(tools.querySelectorAll('.nb-tool'), function (x) { x.classList.toggle('is-active', x === b); });
  });
  if (colors) colors.addEventListener('click', function (ev) {
    var s = ev.target.closest('.nb-swatch');
    if (!s) return;
    color = s.getAttribute('data-color');
    Array.prototype.forEach.call(colors.querySelectorAll('.nb-swatch'), function (x) { x.classList.toggle('is-active', x === s); });
    tool = 'pen';
  });
  if (paperSel) paperSel.addEventListener('change', function () {
    canvas.setAttribute('data-paper', paperSel.value);
  });
  if (undoBtn) undoBtn.addEventListener('click', function () { strokes.pop(); redraw(); });
  if (clearBtn) clearBtn.addEventListener('click', function () { strokes = []; redraw(); });
  if (saveBtn) saveBtn.addEventListener('click', function () {
    var link = document.createElement('a');
    link.download = 'whiteboard.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  });
  window.addEventListener('resize', fit);
  fit();
})();
