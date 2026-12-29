'use strict';
/* الآلة الحاسبة العلمية — كل الحساب في المتصفح، مفيش أي حاجة بتتبعت للسيرفر */
(function () {
  const root = document.getElementById('calc');
  if (!root) return;

  const exprEl = root.querySelector('[data-calc-expr]');
  const resEl = root.querySelector('[data-calc-res]');
  const shiftBadge = root.querySelector('[data-calc-shift]');
  const alphaBadge = root.querySelector('[data-calc-alpha]');
  const memBadge = root.querySelector('[data-calc-mem]');
  const modeLabel = root.querySelector('[data-calc-mode]');
  const modeKey = root.querySelector('[data-mode-label]');
  const histList = document.querySelector('[data-calc-history]');
  const STORE = 'mb-calc-history';

  let expr = '';
  let ans = 0;
  let mem = 0;
  let deg = true;
  let shift = false;
  let alpha = false;
  let error = false;

  /* ── pretty printing ─────────────────────────────────────────────── */
  function pretty(src) {
    return String(src)
      .replace(/sqrt\(/g, '√(')
      .replace(/cbrt\(/g, '∛(')
      .replace(/asin\(/g, 'sin⁻¹(')
      .replace(/acos\(/g, 'cos⁻¹(')
      .replace(/atan\(/g, 'tan⁻¹(')
      .replace(/\bpi\b/g, 'π')
      .replace(/\bans\b/g, 'Ans')
      .replace(/\*/g, '×')
      .replace(/\//g, '÷')
      .replace(/-/g, '−');
  }

  function fmt(n) {
    if (!isFinite(n)) return 'Math ERROR';
    if (Number.isNaN(n)) return 'Math ERROR';
    const abs = Math.abs(n);
    if (abs !== 0 && (abs >= 1e12 || abs < 1e-9)) return n.toExponential(6).replace(/e([+-])(\d+)/, 'e$1$2');
    let s = n.toPrecision(12);
    if (s.indexOf('e') === -1) {
      s = String(Number(s));
    }
    return s;
  }

  /* ── the parser: no eval anywhere ────────────────────────────────── */
  function tokenize(src) {
    const out = [];
    const s = String(src);
    let i = 0;
    const NAMES = ['asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'sqrt', 'cbrt', 'sin', 'cos', 'tan', 'log', 'ln', 'abs', 'ans', 'exp', 'pi', 'e'];
    while (i < s.length) {
      const c = s[i];
      if (c === ' ') { i++; continue; }
      if (/[0-9.]/.test(c)) {
        let j = i;
        while (j < s.length && /[0-9.]/.test(s[j])) j++;
        const num = Number(s.slice(i, j));
        if (!isFinite(num)) throw new Error('num');
        out.push(num);
        i = j;
        continue;
      }
      if (/[a-zA-Z]/.test(c)) {
        const rest = s.slice(i).toLowerCase();
        const hit = NAMES.filter((n) => rest.startsWith(n)).sort((a, b) => b.length - a.length)[0];
        if (!hit) throw new Error('name');
        out.push(hit);
        i += hit.length;
        continue;
      }
      if ('+-*/^()!%'.indexOf(c) !== -1) { out.push(c); i++; continue; }
      throw new Error('char');
    }
    return out;
  }

  function factorial(n) {
    if (n < 0 || Math.abs(n - Math.round(n)) > 1e-9 || n > 170) return NaN;
    let r = 1;
    for (let k = 2; k <= Math.round(n); k++) r *= k;
    return r;
  }

  function evaluate(src, useDeg) {
    const toks = tokenize(src);
    let p = 0;
    const peek = () => toks[p];
    const toRad = (v) => (useDeg ? (v * Math.PI) / 180 : v);
    const fromRad = (v) => (useDeg ? (v * 180) / Math.PI : v);

    function callFn(name, v) {
      switch (name) {
        case 'sin': return Math.sin(toRad(v));
        case 'cos': return Math.cos(toRad(v));
        case 'tan': return Math.tan(toRad(v));
        case 'asin': return fromRad(Math.asin(v));
        case 'acos': return fromRad(Math.acos(v));
        case 'atan': return fromRad(Math.atan(v));
        case 'sinh': return Math.sinh(v);
        case 'cosh': return Math.cosh(v);
        case 'tanh': return Math.tanh(v);
        case 'sqrt': return Math.sqrt(v);
        case 'cbrt': return Math.cbrt(v);
        case 'log': return Math.log10(v);
        case 'ln': return Math.log(v);
        case 'exp': return Math.exp(v);
        case 'abs': return Math.abs(v);
        default: throw new Error('fn');
      }
    }

    const isAtomStart = (t) => typeof t === 'number' || t === '(' ||
      ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'sqrt', 'cbrt', 'log', 'ln', 'abs', 'exp', 'pi', 'e', 'ans'].indexOf(t) !== -1;

    function parseExpr() {
      let v = parseTerm();
      while (peek() === '+' || peek() === '-') {
        const op = toks[p++];
        const r = parseTerm();
        v = op === '+' ? v + r : v - r;
      }
      return v;
    }
    function parseTerm() {
      let v = parseUnary();
      for (;;) {
        if (peek() === '*' || peek() === '/') {
          const op = toks[p++];
          const r = parseUnary();
          v = op === '*' ? v * r : v / r;
        } else if (isAtomStart(peek())) {
          v = v * parseUnary();
        } else break;
      }
      return v;
    }
    function parseUnary() {
      if (peek() === '-') { p++; return -parseUnary(); }
      if (peek() === '+') { p++; return parseUnary(); }
      return parsePower();
    }
    function parsePower() {
      const base = parsePostfix();
      if (peek() === '^') { p++; const e = parseUnary(); return Math.pow(base, e); }
      return base;
    }
    function parsePostfix() {
      let v = parseAtom();
      for (;;) {
        if (peek() === '!') { p++; v = factorial(v); }
        else if (peek() === '%') { p++; v = v / 100; }
        else break;
      }
      return v;
    }
    function parseAtom() {
      const t = toks[p];
      if (t === undefined) throw new Error('end');
      if (typeof t === 'number') { p++; return t; }
      if (t === '(') {
        p++;
        const v = parseExpr();
        if (toks[p] !== ')') throw new Error('paren');
        p++;
        return v;
      }
      if (t === 'pi') { p++; return Math.PI; }
      if (t === 'e') { p++; return Math.E; }
      if (t === 'ans') { p++; return ans; }
      p++;
      if (toks[p] === '(') {
        p++;
        const v = parseExpr();
        if (toks[p] !== ')') throw new Error('paren');
        p++;
        return callFn(t, v);
      }
      // sin 30 بدون أقواس
      const v = parsePower();
      return callFn(t, v);
    }

    const value = parseExpr();
    if (p < toks.length) throw new Error('trail');
    return value;
  }

  /* ── the screen ──────────────────────────────────────────────────── */
  function paint() {
    exprEl.textContent = pretty(expr) || '';
    shiftBadge.classList.toggle('is-on', shift);
    alphaBadge.classList.toggle('is-on', alpha);
    memBadge.classList.toggle('is-on', mem !== 0);
    modeLabel.textContent = deg ? 'DEG' : 'RAD';
    if (modeKey) modeKey.textContent = deg ? 'DEG' : 'RAD';
  }

  function show(value) {
    resEl.textContent = value;
    resEl.classList.toggle('is-error', value === 'Math ERROR');
  }

  function compute(live) {
    if (!expr.trim()) { show('0'); return; }
    try {
      const v = evaluate(expr, deg);
      if (!isFinite(v) || Number.isNaN(v)) { if (!live) show('Math ERROR'); return; }
      show(fmt(v));
      if (!live) ans = v;
    } catch (e) {
      if (!live) show('Math ERROR');
    }
  }

  /* ── history ─────────────────────────────────────────────────────── */
  function readHistory() {
    try { return JSON.parse(localStorage.getItem(STORE) || '[]').slice(0, 30); } catch (e) { return []; }
  }
  function writeHistory(list) {
    try { localStorage.setItem(STORE, JSON.stringify(list.slice(0, 30))); } catch (e) { /* ignore */ }
  }
  function paintHistory() {
    if (!histList) return;
    const list = readHistory();
    if (!list.length) {
      histList.innerHTML = '<li class="calc-hist__empty">لا يوجد شيء بعد.</li>';
      return;
    }
    histList.innerHTML = list.map((h) =>
      `<li class="calc-hist__row"><button type="button" class="calc-hist__btn" data-reuse="${h.expr.replace(/"/g, '&quot;')}">` +
      `<span class="calc-hist__expr">${pretty(h.expr).replace(/</g, '&lt;')}</span>` +
      `<span class="calc-hist__res">= ${String(h.result).replace(/</g, '&lt;')}</span></button></li>`).join('');
  }
  function pushHistory(exprSrc, result) {
    const list = readHistory();
    if (list[0] && list[0].expr === exprSrc) return;
    list.unshift({ expr: exprSrc, result });
    writeHistory(list);
    paintHistory();
  }

  /* ── the keys ────────────────────────────────────────────────────── */
  function insert(text) {
    if (error) { expr = ''; error = false; }
    expr += text;
    paint();
    compute(true);
  }

  function equals() {
    if (!expr.trim()) return;
    try {
      const v = evaluate(expr, deg);
      if (!isFinite(v) || Number.isNaN(v)) { error = true; show('Math ERROR'); return; }
      const out = fmt(v);
      show(out);
      ans = v;
      pushHistory(expr, out);
      error = false;
      expr = '';
      paint();
    } catch (e) {
      error = true;
      show('Math ERROR');
    }
  }

  function clearAll() {
    expr = '';
    error = false;
    paint();
    show('0');
  }

  function backspace() {
    if (error) return clearAll();
    expr = expr.replace(/(sqrt\(|cbrt\(|asin\(|acos\(|atan\(|sin\(|cos\(|tan\(|log\(|ln\(|abs\(|ans|pi|.$)$/u, '');
    paint();
    compute(true);
  }

  function handle(btn) {
    const ins = btn.getAttribute('data-ins') || '';
    const shiftIns = btn.getAttribute('data-shift-ins') || '';
    if (ins === '@shift') { shift = !shift; alpha = false; paint(); return; }
    if (ins === '@alpha') { alpha = !alpha; shift = false; paint(); return; }
    if (ins === '@mode') { deg = !deg; paint(); compute(true); return; }
    if (ins === '@clear') { clearAll(); return; }
    if (ins === '@del') { backspace(); return; }
    if (ins === '@equals') { equals(); return; }
    if (ins === '@memplus') { mem += Number(resEl.textContent) || 0; paint(); return; }
    if (ins === '@memminus') { mem -= Number(resEl.textContent) || 0; paint(); return; }
    if (ins === '@memrecall') { insert(fmt(mem)); return; }
    if (ins === '@memclear') { mem = 0; paint(); return; }
    if (ins === '@root') { insert('^(1/'); return; }

    let text = ins;
    if (shift && shiftIns) { text = shiftIns; shift = false; }
    if (alpha) { alpha = false; }
    insert(text);
    paint();
  }

  root.addEventListener('click', (e) => {
    const btn = e.target.closest('.calc-key');
    if (btn) { handle(btn); return; }
    const reuse = e.target.closest('[data-reuse]');
    if (reuse) { insert(reuse.getAttribute('data-reuse')); }
  });

  if (histList) {
    histList.addEventListener('click', (e) => {
      const reuse = e.target.closest('[data-reuse]');
      if (reuse) insert(reuse.getAttribute('data-reuse'));
    });
  }
  const clearHist = document.querySelector('[data-clear-history]');
  if (clearHist) clearHist.addEventListener('click', () => { writeHistory([]); paintHistory(); });

  /* ── keyboard ────────────────────────────────────────────────────── */
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (/^[0-9.]$/.test(k)) { insert(k); e.preventDefault(); return; }
    if (k === '+' || k === '-' || k === '*' || k === '/' || k === '(' || k === ')' || k === '^' || k === '%' || k === '!') {
      insert(k); e.preventDefault(); return;
    }
    if (k === 'Enter' || k === '=') { equals(); e.preventDefault(); return; }
    if (k === 'Backspace') { backspace(); e.preventDefault(); return; }
    if (k === 'Escape') { clearAll(); e.preventDefault(); return; }
    if (k === 'p') { insert('pi'); e.preventDefault(); return; }
    if (k === 's') { insert('sin('); e.preventDefault(); return; }
    if (k === 'c') { insert('cos('); e.preventDefault(); return; }
    if (k === 't') { insert('tan('); e.preventDefault(); return; }
    if (k === 'r') { insert('sqrt('); e.preventDefault(); return; }
    if (k === 'l') { insert('log('); e.preventDefault(); return; }
    if (k === 'n') { insert('ln('); e.preventDefault(); return; }
  });

  paint();
  paintHistory();
})();
