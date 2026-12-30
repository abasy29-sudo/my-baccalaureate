/* خرائط ذهنية تفاعلية: رسم شجرة SVG، تكبير/سحب/طي، وتحميل PNG. بيانات الصفحة في #mmData */
(function () {
  'use strict';
  var dataEl = document.getElementById('mmData');
  var svg = document.getElementById('mmSvg');
  var stage = document.getElementById('mmStage');
  var emptyEl = document.getElementById('mmEmpty');
  var titleEl = document.getElementById('mmTitle');
  if (!dataEl || !svg || !stage) return;

  var data;
  try { data = JSON.parse(dataEl.textContent || '{}'); } catch (e) { return; }

  var NS = 'http://www.w3.org/2000/svg';
  var FONT = 13, LH = 18, PAD = 9, MAXW = 230, COL_GAP = 52, ROW_GAP = 12;
  var state = { tree: null, collapsed: {}, vertical: false, focus: null, byId: {} };

  var mctx = document.createElement('canvas').getContext('2d');
  function wrap(text, max) {
    mctx.font = FONT + 'px system-ui, "Segoe UI", Tahoma, sans-serif';
    var words = String(text || '').split(/\s+/), lines = [], cur = '';
    for (var i = 0; i < words.length; i++) {
      var t = cur ? cur + ' ' + words[i] : words[i];
      if (mctx.measureText(t).width > max && cur) { lines.push(cur); cur = words[i]; }
      else cur = t;
      while (mctx.measureText(cur).width > max && cur.length > 12) { lines.push(cur.slice(0, -1)); cur = cur.slice(-1); }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }

  /* عقد الشجرة: قياس + ترتيب */
  function build(node, depth, path, out) {
    var lines = wrap(node.title || node.t || '', MAXW);
    var noteLines = node.note ? wrap(node.note, MAXW - 6) : [];
    var w = 0, i;
    mctx.font = FONT + 'px system-ui, "Segoe UI", Tahoma, sans-serif';
    for (i = 0; i < lines.length; i++) w = Math.max(w, mctx.measureText(lines[i]).width);
    mctx.font = (FONT - 2) + 'px system-ui, "Segoe UI", Tahoma, sans-serif';
    for (i = 0; i < noteLines.length; i++) w = Math.max(w, mctx.measureText(noteLines[i]).width);
    w = Math.min(MAXW, Math.max(96, w)) + PAD * 2;
    var h = lines.length * LH + noteLines.length * (LH - 4) + PAD * 2;
    var kids = (node.children || []).filter(Boolean);
    var isCollapsed = !!state.collapsed[path];
    var item = { id: path, depth: depth, title: lines, note: noteLines, w: w, h: h, kids: [], collapsed: isCollapsed, raw: node, dataId: node.id || null, parent: null };
    if (node.id) state.byId[String(node.id)] = item;
    out.push(item);
    if (!isCollapsed) {
      for (var k = 0; k < kids.length; k++) { var kid = build(kids[k], depth + 1, path + '.' + k, out); kid.parent = item; item.kids.push(kid); }
    }
    return item;
  }

  function layoutTree(root) {
    var nodes = [], all = [];
    var top = build(root, 0, '0', all);
    /* عرض كل عمود */
    var colW = [];
    all.forEach(function (n) { colW[n.depth] = Math.max(colW[n.depth] || 0, n.w); });
    var xOff = [], acc = 0;
    for (var d = 0; d < colW.length; d++) { xOff[d] = acc; acc += (colW[d] || 0) + COL_GAP; }
    var cursor = 0;
    function place(node) {
      node.x = xOff[node.depth];
      if (!node.kids.length) { node.y = cursor; cursor += node.h + ROW_GAP; return; }
      var first = null, last = null;
      node.kids.forEach(function (k) { place(k); if (first === null) first = k.y; last = k.y + k.h; });
      node.y = (first + last) / 2 - node.h / 2;
      nodes.push.apply(nodes, node.kids);
    }
    place(top);
    nodes.push(top);
    var totalW = acc - COL_GAP;
    var totalH = Math.max(cursor - ROW_GAP, top.h);
    /* عربي: الجذر على اليمين والفروع تمتد لليسار */
    if (!state.vertical) { nodes.forEach(function (n) { n.x = totalW - n.x - n.w; }); }
    return { nodes: nodes, root: top, w: totalW, h: totalH };
  }

  function el(name, attrs) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) if (attrs.hasOwnProperty(k)) e.setAttribute(k, attrs[k]);
    return e;
  }

  function draw() {
    state.byId = {};
    var root = state.tree;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    if (!root) { svg.setAttribute('hidden', ''); emptyEl.hidden = false; return; }
    emptyEl.hidden = true; svg.removeAttribute('hidden');
    var L = layoutTree(root);
    var vertical = state.vertical;
    /* تحويل الإحداثيات: في الوضع العمودي نبدّل المحورين */
    var W = vertical ? L.h : L.w, H = vertical ? L.w : L.h;
    function px(n) { return vertical ? n.y : n.x; }
    function py(n) { return vertical ? n.x : n.y; }
    function nodeW(n) { return vertical ? n.h : n.w; }
    function nodeH(n) { return vertical ? n.w : n.h; }

    var g = el('g', { class: 'mm-vp' });
    /* الخطوط */
    L.nodes.forEach(function (n) {
      n.kids.forEach(function (k) {
        var rtl = !vertical;
        var x1 = rtl ? px(n) : px(n) + nodeW(n), y1 = py(n) + nodeH(n) / 2;
        var x2 = rtl ? px(k) + nodeW(k) : px(k), y2 = py(k) + nodeH(k) / 2;
        var mx = (x1 + x2) / 2;
        var d = vertical
          ? 'M' + y1 + ',' + x1 + ' C' + y1 + ',' + mx + ' ' + y2 + ',' + mx + ' ' + y2 + ',' + x2
          : 'M' + x1 + ',' + y1 + ' C' + mx + ',' + y1 + ' ' + mx + ',' + y2 + ' ' + x2 + ',' + y2;
        g.appendChild(el('path', { d: d, fill: 'none', stroke: 'currentColor', 'stroke-opacity': '0.28', 'stroke-width': '1.6' }));
      });
    });
    /* العقد */
    L.nodes.forEach(function (n) {
      var grp = el('g', { class: 'mm-node', 'data-path': n.id, transform: 'translate(' + px(n) + ',' + py(n) + ')' });
      var deep = n.depth === 0 ? 'is-root' : (n.depth === 1 ? 'is-l1' : '');
      grp.setAttribute('class', 'mm-node ' + deep);
      var rect = el('rect', { x: 0, y: 0, width: nodeW(n), height: nodeH(n), rx: 10, ry: 10 });
      rect.setAttribute('fill', n.depth === 0 ? 'rgba(120,160,255,.30)' : (n.depth === 1 ? 'rgba(120,160,255,.16)' : 'rgba(255,255,255,.05)'));
      rect.setAttribute('stroke', 'rgba(120,160,255,' + (n.depth === 0 ? '.8' : '.35') + ')');
      grp.appendChild(rect);
      var inner = el('g', { transform: vertical ? 'rotate(90,0,0)' : '' });
      var blockH = n.title.length * LH + n.note.length * (LH - 4);
      var y = Math.max(PAD, (nodeH(n) - blockH) / 2) + FONT - 2;
      n.title.forEach(function (line) {
        var t = el('text', { x: PAD, y: y, 'font-size': FONT, fill: 'currentColor', direction: 'rtl' });
        t.textContent = line; inner.appendChild(t); y += LH;
      });
      n.note.forEach(function (line) {
        var t = el('text', { x: PAD, y: y, 'font-size': FONT - 2, fill: 'currentColor', 'fill-opacity': '0.7', direction: 'rtl' });
        t.textContent = line; inner.appendChild(t); y += LH - 4;
      });
      grp.appendChild(inner);
      if (n.raw && n.raw.children && n.raw.children.length) {
        var cx = nodeW(n) - 12, cy = nodeH(n) - 12;
        var badge = el('circle', { cx: cx, cy: cy, r: 9, fill: 'rgba(120,160,255,.85)' });
        var sign = el('text', { x: cx, y: cy + 4, 'text-anchor': 'middle', 'font-size': 11, fill: '#08101f' });
        sign.textContent = n.collapsed ? String(n.raw.children.length) : '−';
        grp.appendChild(badge); grp.appendChild(sign);
      }
      grp.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (!(n.raw && n.raw.children && n.raw.children.length)) return;
        if (state.collapsed[n.id]) delete state.collapsed[n.id]; else state.collapsed[n.id] = 1;
        draw();
      });
      g.appendChild(grp);
    });

    var pad = 24;
    svg.setAttribute('viewBox', (-pad) + ' ' + (-pad) + ' ' + (W + pad * 2) + ' ' + (H + pad * 2));
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var outer = el('g', {});
    outer.appendChild(g);
    svg.appendChild(outer);
    svg.dataset.w = String(W + pad * 2);
    svg.dataset.h = String(H + pad * 2);
    fit();
  }

  function fit() {
    var w = Number(svg.dataset.w || 800), h = Number(svg.dataset.h || 600);
    var box = stage.getBoundingClientRect();
    var s = Math.min(box.width / w, box.height / h, 1.1);
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.style.transform = '';
    svg.setAttribute('data-scale', String(s));
  }

  /* سحب */
  var drag = null;
  stage.addEventListener('pointerdown', function (e) {
    if (e.target.closest && e.target.closest('.mm-node')) return;
    drag = { x: e.clientX, y: e.clientY, vb: (svg.getAttribute('viewBox') || '0 0 800 600').split(/\s+/).map(Number) };
    stage.setPointerCapture && stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var vb = drag.vb.slice();
    var box = stage.getBoundingClientRect();
    vb[0] = drag.vb[0] - (e.clientX - drag.x) * (vb[2] / box.width);
    vb[1] = drag.vb[1] - (e.clientY - drag.y) * (vb[3] / box.height);
    svg.setAttribute('viewBox', vb.join(' '));
  });
  stage.addEventListener('pointerup', function () { drag = null; });
  stage.addEventListener('pointercancel', function () { drag = null; });

  stage.addEventListener('wheel', function (e) {
    if (!svg.getAttribute('viewBox')) return;
    e.preventDefault();
    var vb = svg.getAttribute('viewBox').split(/\s+/).map(Number);
    var box = stage.getBoundingClientRect();
    var k = e.deltaY > 0 ? 1.12 : 0.89;
    var mx = vb[0] + (e.clientX - box.left) / box.width * vb[2];
    var my = vb[1] + (e.clientY - box.top) / box.height * vb[3];
    vb[2] *= k; vb[3] *= k;
    vb[0] = mx - (mx - vb[0]) * k;
    vb[1] = my - (my - vb[1]) * k;
    svg.setAttribute('viewBox', vb.join(' '));
  }, { passive: false });

  function zoom(k) {
    var vb = (svg.getAttribute('viewBox') || '0 0 800 600').split(/\s+/).map(Number);
    var cx = vb[0] + vb[2] / 2, cy = vb[1] + vb[3] / 2;
    vb[2] *= k; vb[3] *= k;
    vb[0] = cx - vb[2] / 2; vb[1] = cy - vb[3] / 2;
    svg.setAttribute('viewBox', vb.join(' '));
  }

  function setAll(v) {
    state.byId = {};
    var root = state.tree; if (!root) return;
    state.collapsed = {};
    if (v) {
      (function walk(n, path, depth) {
        if (depth >= 1 && n.children && n.children.length) state.collapsed[path] = 1;
        (n.children || []).forEach(function (c, i) { walk(c, path + '.' + i, depth + 1); });
      })(root, '0', 0);
    }
    draw();
  }

  function downloadPng() {
    if (!state.tree) return;
    var clone = svg.cloneNode(true);
    var w = Number(svg.dataset.w || 800), h = Number(svg.dataset.h || 600);
    clone.setAttribute('width', w); clone.setAttribute('height', h);
    clone.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    clone.removeAttribute('style');
    clone.setAttribute('xmlns', NS);
    var dark = document.documentElement.getAttribute('data-theme') !== 'light';
    var bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('x', 0); bg.setAttribute('y', 0); bg.setAttribute('width', w); bg.setAttribute('height', h);
    bg.setAttribute('fill', dark ? '#0b1020' : '#ffffff');
    clone.insertBefore(bg, clone.firstChild);
    clone.setAttribute('style', 'color:' + (dark ? '#e8eeff' : '#101828'));
    var src = new XMLSerializer().serializeToString(clone);
    var img = new Image();
    var scale = 2;
    img.onload = function () {
      var c = document.createElement('canvas');
      c.width = w * scale; c.height = h * scale;
      var ctx = c.getContext('2d');
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
      var a = document.createElement('a');
      a.download = 'mindmap-' + (state.lesson || 'lesson') + '.png';
      a.href = c.toDataURL('image/png');
      a.click();
    };
    img.onerror = function () { alert('PNG اتعذر يتعمل على المتصفح ده.'); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-mm]');
    if (!btn) return;
    var a = btn.getAttribute('data-mm');
    if (a === 'zoom-in') zoom(0.85);
    else if (a === 'zoom-out') zoom(1.18);
    else if (a === 'fit') fit();
    else if (a === 'expand') setAll(false);
    else if (a === 'collapse') setAll(true);
    else if (a === 'layout') { state.vertical = !state.vertical; btn.textContent = state.vertical ? 'أفقي' : 'عمودي'; draw(); }
    else if (a === 'png') downloadPng();
  });

  /* زوّم على عقدة معينة (درس/وحدة) مع فتح كل اللي فوقها */
  function focus(id, push) {
    if (!id) { draw(); return; }
    /* افتح كل الأجداد */
    var target = null;
    for (var attempt = 0; attempt < 12; attempt++) {
      target = state.byId[String(id)];
      if (target) break;
      var opened = false;
      (function walk(n) {
        if (!n.raw || !n.raw.children) return;
        if (state.collapsed[n.id]) {
          var hasIt = (function has(node) {
            if (!node || !node.children) return false;
            return node.children.some(function (c) { return String(c.id) === String(id) || has(c); });
          })(n.raw);
          if (hasIt) { delete state.collapsed[n.id]; opened = true; }
        }
        (n.kids || []).forEach(walk);
      })(state.tree ? build(state.tree, 0, '0', []) : null);
      draw();
      if (!opened) break;
    }
    target = state.byId[String(id)];
    if (!target) return;
    /* نفتح فروع الدرس نفسه كمان */
    if (state.collapsed[target.id]) { delete state.collapsed[target.id]; draw(); target = state.byId[String(id)] || target; }
    /* مقاس الإطار: حوالي ٣ أضعاف عرض العقدة */
    var pad = Math.max(260, target.w * 3.2);
    var cx = target.x + target.w / 2, cy = target.y + target.h / 2;
    var w = pad, h = pad * 0.72;
    svg.setAttribute('viewBox', (cx - w / 2) + ' ' + (cy - h / 2) + ' ' + w + ' ' + h);
    Array.prototype.forEach.call(document.querySelectorAll('.mm-lesson'), function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-lesson') === String(id));
    });
    var pk = document.getElementById('mmPick');
    if (pk) pk.value = String(id);
    if (push && history.replaceState) {
      var url = new URL(location.href);
      url.searchParams.set('lesson', id);
      history.replaceState(null, '', url.toString());
    }
  }

  Array.prototype.forEach.call(document.querySelectorAll('.mm-lesson'), function (b) {
    b.addEventListener('click', function () { focus(b.getAttribute('data-lesson'), true); });
  });

  var pick = document.getElementById('mmPick');
  if (pick) pick.addEventListener('change', function () { focus(pick.value, true); });

  /* الخريطة واحدة: نرسمها كلها مرة واحدة، والقايمة بتزوّم على الجزء المطلوب */
  state.tree = (data && data.tree) || null;
  if (titleEl) titleEl.textContent = (data && data.title) || '';
  var want = new URL(location.href).searchParams.get('lesson');
  /* نظرة عامة: نطوي فروع الدروس عشان الخريطة كلها تبان مرة واحدة */
  if (!want && state.tree) {
    (function walk(n, path, depth) {
      if (depth >= 2 && n.children && n.children.length) state.collapsed[path] = 1;
      (n.children || []).forEach(function (c, i) { walk(c, path + '.' + i, depth + 1); });
    })(state.tree, '0', 0);
  }
  draw();
  if (want) setTimeout(function () { focus(want, false); }, 60);
})();
