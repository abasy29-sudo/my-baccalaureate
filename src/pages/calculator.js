'use strict';
const { config } = require('../config');
const { esc, L, icon, layout, pageHead } = require('../views');

/* كل زرار: [النص الظاهر، اللي بيتحط في المسألة، نص SHIFT، اللي بيتحط مع SHIFT، كلاس] */
const KEYS = [
  ['SHIFT', '@shift', '', '', 'k--util k--shift'],
  ['ALPHA', '@alpha', '', '', 'k--util'],
  ['DEG', '@mode', '', '', 'k--util', 'mode'],
  ['AC', '@clear', '', '', 'k--util k--danger'],
  ['DEL', '@del', '', '', 'k--util'],

  ['x²', '^2', 'x³', '^3', 'k--fn'],
  ['xʸ', '^', 'ˣ√', '@root', 'k--fn'],
  ['√', 'sqrt(', '∛', 'cbrt(', 'k--fn'],
  ['log', 'log(', '10ˣ', '10^', 'k--fn'],
  ['ln', 'ln(', 'eˣ', 'e^', 'k--fn'],

  ['sin', 'sin(', 'sin⁻¹', 'asin(', 'k--fn'],
  ['cos', 'cos(', 'cos⁻¹', 'acos(', 'k--fn'],
  ['tan', 'tan(', 'tan⁻¹', 'atan(', 'k--fn'],
  ['π', 'pi', 'e', 'e', 'k--fn'],
  ['%', '%', '|x|', 'abs(', 'k--fn'],

  ['(', '(', '', '', 'k--fn'],
  [')', ')', '', '', 'k--fn'],
  ['n!', '!', '', '', 'k--fn'],
  ['÷', '/', '', '', 'k--op'],
  ['×', '*', '', '', 'k--op'],

  ['7', '7', '', '', ''],
  ['8', '8', '', '', ''],
  ['9', '9', '', '', ''],
  ['M+', '@memplus', 'M−', '@memminus', 'k--util'],
  ['−', '-', '', '', 'k--op'],

  ['4', '4', '', '', ''],
  ['5', '5', '', '', ''],
  ['6', '6', '', '', ''],
  ['MC', '@memclear', '', '', 'k--util'],
  ['+', '+', '', '', 'k--op'],

  ['1', '1', '', '', ''],
  ['2', '2', '', '', ''],
  ['3', '3', '', '', ''],
  ['MR', '@memrecall', '', '', 'k--util'],
  ['EXP', '*10^', '', '', 'k--fn'],

  ['0', '0', '', '', ''],
  ['.', '.', '', '', ''],
  ['(−)', '-', '', '', 'k--fn'],
  ['Ans', 'ans', '', '', 'k--fn'],
  ['=', '@equals', '', '', 'k--eq'],
];

function keyButton(k, lang) {
  const [label, ins, sLabel, sIns, cls, tag] = k;
  const isShift = label === 'SHIFT';
  const isAlpha = label === 'ALPHA';
  const shown = label === 'DEG' ? L(lang, 'DEG', 'DEG') : label;
  const alt = sLabel ? `<span class="calc-key__alt">${esc(sLabel)}</span>` : '';
  const main = tag === 'mode'
    ? `<span class="calc-key__main" data-mode-label>${esc(shown)}</span>`
    : `<span class="calc-key__main">${esc(shown)}</span>`;
  return `<button type="button" class="calc-key ${cls || ''}" data-ins="${esc(ins)}" data-shift-ins="${esc(sIns || '')}"${isShift ? ' data-toggle="shift"' : ''}${isAlpha ? ' data-toggle="alpha"' : ''}${tag === 'mode' ? ' data-mode="1"' : ''}>${alt}${main}</button>`;
}

function calculatorPage(ctx, { history }) {
  const { lang } = ctx;
  const keys = KEYS.map((k) => keyButton(k, lang)).join('');

  const rows = (history || []).map((h) => `
    <li class="calc-hist__row">
      <button type="button" class="calc-hist__btn" data-reuse="${esc(h.expr)}" title="${L(lang, 'استخدم الناتج', 'Use this result')}">
        <span class="calc-hist__expr">${esc(h.pretty || h.expr)}</span>
        <span class="calc-hist__res">= ${esc(h.result)}</span>
      </button>
    </li>`).join('');

  const body = `
  ${pageHead(ctx, L(lang, 'الآلة الحاسبة العلمية', 'Scientific calculator'),
    L(lang, 'زي fx-991: اضغط SHIFT الأول عشان توصل للدوال العكسية (sin⁻¹ و 10ˣ و ∛). وتقدر تكتب من الكيبورد.',
      'Like the fx-991: press SHIFT first for inverse functions (sin⁻¹, 10ˣ, ∛). Keyboard works too.'))}

  <div class="calc-wrap">
    <section class="card calc" id="calc" data-deg="1">
      <div class="calc__status">
        <span class="calc__badge" data-calc-shift>SHIFT</span>
        <span class="calc__badge" data-calc-alpha>ALPHA</span>
        <span class="calc__badge is-on" data-calc-mem>M</span>
        <span class="calc__mode" data-calc-mode>${L(lang, 'DEG', 'DEG')}</span>
      </div>
      <div class="calc__screen">
        <div class="calc__expr" data-calc-expr dir="ltr"></div>
        <div class="calc__res" data-calc-res dir="ltr">0</div>
      </div>
      <div class="calc__keys" dir="ltr">${keys}</div>
      <p class="calc__hint">${L(lang, 'الكيبورد: الأرقام والعمليات عادي، Enter = يساوي، Esc = مسح، Backspace = مسح خانة.', 'Keyboard: digits and operators work, Enter = equals, Esc = clear, Backspace = delete.')}</p>
    </section>

    <aside class="card calc-hist">
      <div class="card__head">
        <h3>${L(lang, 'آخر العمليات', 'Recent')}</h3>
        <button type="button" class="btn btn--ghost btn--sm" data-clear-history>${L(lang, 'امسح', 'Clear')}</button>
      </div>
      <ul class="calc-hist__list" data-calc-history>${rows || `<li class="calc-hist__empty">${L(lang, 'لسه مفيش عمليات.', 'Nothing yet.')}</li>`}</ul>
    </aside>
  </div>
  <script src="/static/js/calculator.js?v=${config.assetVersion}" defer></script>`;

  return layout(ctx, { title: L(lang, 'الآلة الحاسبة', 'Calculator'), active: 'calculator', body });
}

module.exports = { calculatorPage };
