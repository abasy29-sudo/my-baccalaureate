/* Notebook editor: typed text plus ink (pen, highlighter, eraser) on real pages, autosaved to
   the server. Strokes are stored as small JSON so a page stays tiny. */
(function () {
  'use strict';
  var pagesBox = document.getElementById('nbPages');
  if (!pagesBox) return;
  var saveEl = document.getElementById('nbSave');
  var tools = document.getElementById('nbTools');
  var colorBox = document.getElementById('nbColors');
  var widthInput = document.getElementById('nbWidth');
  var paperSel = document.getElementById('nbPaper');
  var imgInput = document.getElementById('nbImage');
  var addBtn = document.getElementById('nbAddPage');
  var delBtn = document.getElementById('nbDelPage');
  var printBtn = document.getElementById('nbPrint');
  var undoBtn = document.getElementById('nbUndo');
  var clearBtn = document.getElementById('nbClear');
  var listBox = document.getElementById('nbPageList');
  var tool = 'text';
  var color = '#111827';
  var current = pagesBox.querySelector('.nb-page');
  var strokes = [];
  var drawing = null;
  var undoStack = [];
  var saveTimer = null;

  function pageEls() { return Array.prototype.slice.call(pagesBox.querySelectorAll('.nb-page')); }
  function canvasOf(page) { return page.querySelector('.nb-ink'); }
  function textOf(page) { return page.querySelector('.nb-text'); }

  function setSaved(state) {
    if (!saveEl) return;
    saveEl.textContent = state === 'saving' ? 'بيتحفظ…' : state === 'error' ? 'مش اتحفظ' : 'محفوظ';
    saveEl.classList.toggle('is-saving', state === 'saving');
    saveEl.classList.toggle('is-error', state === 'error');
  }

  function fitCanvas(page) {
    var c = canvasOf(page);
    var rect = c.getBoundingClientRect();
    var dpr = window.devicePixelRatio || 1;
    c.width = Math.max(1, Math.round(rect.width * dpr));
    c.height = Math.max(1, Math.round(rect.height * dpr));
    redraw(page);
  }
  function loadStrokes(page) {
    var raw = page.getAttribute('data-ink') || '';
    try { strokes = raw ? JSON.parse(raw) : []; } catch (e) { strokes = []; }
    if (!Array.isArray(strokes)) strokes = [];
  }
  function redraw(page) {
    var c = canvasOf(page);
    var ctx = c.getContext('2d');
    var w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    strokes.forEach(function (s) {
      if (!s.pts || s.pts.length < 1) return;
      ctx.globalAlpha = s.tool === 'highlight' ? 0.32 : 1;
      ctx.strokeStyle = s.tool === 'eraser' ? 'rgba(0,0,0,1)' : s.color;
      ctx.globalCompositeOperation = s.tool === 'eraser' ? 'destination-out' : 'source-over';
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

  function scheduleSave() {
    setSaved('saving');
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 900);
  }
  function saveNow() {
    if (!current) return;
    var body = {
      id: Number(current.getAttribute('data-id')),
      html: textOf(current).innerHTML.slice(0, 200000),
      ink: JSON.stringify(strokes).slice(0, 400000),
      paper: current.getAttribute('data-paper')
    };
    current.setAttribute('data-ink', body.ink);
    fetch('/api/notebook/page', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      setSaved(r.ok ? 'saved' : 'error');
    }).catch(function () { setSaved('error'); });
  }

  function selectPage(page) {
    if (!page) return;
    current = page;
    pageEls().forEach(function (p) { p.hidden = p !== page; });
    Array.prototype.forEach.call(listBox.querySelectorAll('.nb-page-tab'), function (b) {
      b.classList.toggle('is-active', Number(b.getAttribute('data-page')) === Number(page.getAttribute('data-id')));
    });
    paperSel.value = page.getAttribute('data-paper') || 'ruled';
    loadStrokes(page);
    undoStack = [];
    fitCanvas(page);
  }

  function pointerPos(canvas, ev) {
    var r = canvas.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))];
  }

  pagesBox.addEventListener('pointerdown', function (ev) {
    var canvas = ev.target.closest('.nb-ink');
    if (!canvas || tool === 'text') return;
    ev.preventDefault();
    var page = canvas.closest('.nb-page');
    current = page;
    canvas.setPointerCapture(ev.pointerId);
    drawing = { tool: tool, color: tool === 'eraser' ? '#000' : color, w: Number(widthInput.value), pts: [pointerPos(canvas, ev)] };
    strokes.push(drawing);
    redraw(page);
  });
  pagesBox.addEventListener('pointermove', function (ev) {
    if (!drawing) return;
    var canvas = ev.target.closest('.nb-ink') || current.querySelector('.nb-ink');
    if (!canvas) return;
    drawing.pts.push(pointerPos(canvas, ev));
    redraw(current);
  });
  function endStroke() {
    if (!drawing) return;
    undoStack.push(drawing);
    drawing = null;
    scheduleSave();
  }
  pagesBox.addEventListener('pointerup', endStroke);
  pagesBox.addEventListener('pointercancel', endStroke);
  pagesBox.addEventListener('pointerleave', endStroke);

  if (tools) tools.addEventListener('click', function (ev) {
    var btn = ev.target.closest('.nb-tool');
    if (!btn) return;
    tool = btn.getAttribute('data-tool');
    Array.prototype.forEach.call(tools.querySelectorAll('.nb-tool'), function (b) { b.classList.toggle('is-active', b === btn); });
    pagesBox.classList.toggle('is-inking', tool !== 'text');
    if (current) fitCanvas(current);
  });
  if (colorBox) colorBox.addEventListener('click', function (ev) {
    var sw = ev.target.closest('.nb-swatch');
    if (!sw) return;
    color = sw.getAttribute('data-color');
    Array.prototype.forEach.call(colorBox.querySelectorAll('.nb-swatch'), function (b) { b.classList.toggle('is-active', b === sw); });
    if (tool === 'text') { tool = 'pen'; pagesBox.classList.add('is-inking'); }
  });
  if (paperSel) paperSel.addEventListener('change', function () {
    if (!current) return;
    current.setAttribute('data-paper', paperSel.value);
    var sheet = current.querySelector('.nb-sheet');
    sheet.className = 'nb-sheet nb-sheet--' + paperSel.value;
    fitCanvas(current);
    scheduleSave();
  });
  pagesBox.addEventListener('input', function (ev) {
    if (ev.target.classList.contains('nb-text')) scheduleSave();
  });
  if (undoBtn) undoBtn.addEventListener('click', function () {
    if (!current || !strokes.length) return;
    strokes.pop();
    redraw(current);
    scheduleSave();
  });
  if (clearBtn) clearBtn.addEventListener('click', function () {
    if (!current) return;
    strokes = [];
    redraw(current);
    scheduleSave();
  });
  if (imgInput) imgInput.addEventListener('change', function () {
    var file = imgInput.files && imgInput.files[0];
    if (!file || !current) return;
    var data = new FormData();
    data.append('image', file);
    setSaved('saving');
    fetch('/api/notebook/image', { method: 'POST', body: data })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.url) { setSaved('error'); return; }
        var img = document.createElement('img');
        img.src = j.url;
        img.className = 'nb-img';
        textOf(current).appendChild(img);
        scheduleSave();
      })
      .catch(function () { setSaved('error'); });
    imgInput.value = '';
  });
  if (addBtn) addBtn.addEventListener('click', function () {
    fetch('/api/notebook/page/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notebook: Number(pagesBox.getAttribute('data-notebook')) })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.id) return;
      var page = document.createElement('section');
      page.className = 'nb-page';
      page.setAttribute('data-id', j.id);
      page.setAttribute('data-paper', 'ruled');
      page.setAttribute('data-ink', '');
      page.innerHTML = '<div class="nb-sheet nb-sheet--ruled"><div class="nb-text" contenteditable="true" spellcheck="true"></div><canvas class="nb-ink" width="1000" height="1414"></canvas></div>';
      pagesBox.appendChild(page);
      var n = pageEls().length;
      var tab = document.createElement('button');
      tab.className = 'nb-page-tab';
      tab.type = 'button';
      tab.setAttribute('data-page', j.id);
      tab.setAttribute('data-index', n - 1);
      tab.innerHTML = '<span>' + n + '</span>';
      listBox.appendChild(tab);
      selectPage(page);
    });
  });
  if (delBtn) delBtn.addEventListener('click', function () {
    if (!current) return;
    if (pageEls().length === 1) { alert('لازم تفضل صفحة واحدة على الأقل'); return; }
    if (!confirm('حذف الصفحة دي؟')) return;
    var id = Number(current.getAttribute('data-id'));
    fetch('/api/notebook/page/delete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: id })
    }).then(function () {
      var tab = listBox.querySelector('.nb-page-tab[data-page="' + id + '"]');
      if (tab) tab.remove();
      current.remove();
      selectPage(pageEls()[0]);
    });
  });
  if (printBtn) printBtn.addEventListener('click', function () {
    saveNow();
    setTimeout(function () { window.print(); }, 300);
  });
  if (listBox) listBox.addEventListener('click', function (ev) {
    var tab = ev.target.closest('.nb-page-tab');
    if (!tab) return;
    var id = tab.getAttribute('data-page');
    var page = pagesBox.querySelector('.nb-page[data-id="' + id + '"]');
    selectPage(page);
  });

  window.addEventListener('resize', function () { if (current) fitCanvas(current); });
  window.addEventListener('beforeunload', function () { if (saveTimer) saveNow(); });

  selectPage(current);
})();
