'use strict';
const fs = require('fs');
const path = require('path');
const { esc, L, layout, pageHead } = require('../views');

const DATA_DIR = path.join(__dirname, '..', '..', 'public', 'mindmaps-data');

/* خريطة مادة واحدة من ملف JSON في public/mindmaps-data/<key>.json */
function loadMap(key) {
  const k = String(key || '').trim();
  if (!/^[a-z0-9-]{2,32}$/.test(k)) return null;
  const file = path.join(DATA_DIR, k + '.json');
  if (!fs.existsSync(file)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!data || !Array.isArray(data.terms)) return null;
    return data;
  } catch (e) {
    console.error('[mindmap] bad json', k, e && e.message);
    return null;
  }
}

/* شجرة واحدة متصلة لكل مادة: المادة → الوحدات → الدروس → الفروع */
function combinedTree(data) {
  const strip = (t) => String(t || '').replace(/^الدرس\s+[^:]{1,20}:\s*/, '').trim();
  const rootTitle = String(data.title || '').replace(/^خرائط ذهنية\s*—\s*/, '').trim() || data.subject || '';
  const children = (data.terms || []).map((term) => ({
    id: 'term-' + (term.id || term.title),
    title: term.title,
    children: (term.units || []).map((unit) => ({
      id: 'unit-' + (unit.id || unit.title),
      title: unit.title,
      children: (unit.lessons || []).map((lesson) => ({
        id: String(lesson.id),
        title: strip(lesson.title),
        children: (lesson.tree && lesson.tree.children) || [],
      })),
    })),
  }));
  /* لو الترم واحد بس، منعرضوش كعقدة زيادة — الوحدات تبقى تحت جذر المادة على طول */
  const top = children.length === 1 ? children[0].children : children;
  return { id: 'root', title: rootTitle, children: top };
}

function lessonCount(data) {
  return (data.terms || []).reduce((n, t) => n + (t.units || []).reduce((m, u) => m + (u.lessons || []).length, 0), 0);
}

/* ── الصفحة: قايمة دروس على الجنب + لوحة الخريطة ─────────────────── */
function mindmapTreePage(ctx, data) {
  const { lang } = ctx;
  const title = data.title || L(lang, 'خرائط ذهنية', 'Mind maps');
  const groups = (data.terms || []).map((term) => {
    const units = (term.units || []).map((unit) => {
      const lessons = (unit.lessons || []).map((lesson) => `
        <button class="mm-lesson" type="button" data-lesson="${esc(lesson.id)}">
          <span class="mm-lesson__t">${esc(lesson.title)}</span>
          ${lesson.tree ? '' : `<span class="mm-lesson__soon">${L(lang, 'لسه', 'soon')}</span>`}
        </button>`).join('');
      return `<div class="mm-unit">
        <p class="mm-unit__t">${esc(unit.title)}</p>
        ${lessons}
      </div>`;
    }).join('');
    return `<section class="mm-term"><h2 class="mm-term__t">${esc(term.title)}</h2>${units}</section>`;
  }).join('');

  const ref = data.reference && data.reference.url
    ? `<a class="mm-ref" href="${esc(data.reference.url)}" target="_blank" rel="noopener nofollow">${esc(data.reference.label || L(lang, 'خريطة خارجية (مرجع)', 'External map (reference)'))} ↗</a>`
    : '';

  const body = `
${pageHead(ctx, title, L(lang, `خريطة واحدة للمادة — ${lessonCount(data)} درس في شجرة واحدة. دوس على أي درس في القايمة يزوّم عليه، أو اسحب وقرّب في الخريطة.`, `One map for the whole subject — ${lessonCount(data)} lessons in a single tree.`), ref)}
<div class="mm-wrap">
  <aside class="mm-side">${groups}</aside>
  <section class="mm-main">
    <div class="mm-bar">
      <h2 class="mm-title" id="mmTitle">${esc(data.title || '')}</h2>
      <select class="mm-pick" id="mmPick" aria-label="${L(lang, 'اختار درس', 'Pick a lesson')}">
        ${(data.terms || []).map((term) => `<optgroup label="${esc(term.title)}">${(term.units || []).map((unit) => (unit.lessons || []).map((l) => `<option value="${esc(l.id)}">${esc(unit.title + ' · ' + l.title)}</option>`).join('')).join('')}</optgroup>`).join('')}
      </select>
      <div class="mm-tools">
        <button class="mm-btn" type="button" data-mm="zoom-in" title="${L(lang, 'تكبير', 'Zoom in')}">+</button>
        <button class="mm-btn" type="button" data-mm="zoom-out" title="${L(lang, 'تصغير', 'Zoom out')}">−</button>
        <button class="mm-btn" type="button" data-mm="fit" title="${L(lang, 'ملاءمة الشاشة', 'Fit')}">⤢</button>
        <button class="mm-btn" type="button" data-mm="expand">${L(lang, 'توسيع الكل', 'Expand all')}</button>
        <button class="mm-btn" type="button" data-mm="collapse">${L(lang, 'طي الكل', 'Collapse all')}</button>
        <button class="mm-btn" type="button" data-mm="layout">${L(lang, 'عمودي', 'Vertical')}</button>
        <button class="mm-btn" type="button" data-mm="png">PNG</button>
      </div>
    </div>
    <div class="mm-stage" id="mmStage">
      <div class="mm-empty" id="mmEmpty">${L(lang, 'مفيش بيانات خريطة للمادة دي لسه.', 'No map data for this subject yet.')}</div>
      <svg class="mm-svg" id="mmSvg" xmlns="http://www.w3.org/2000/svg" hidden></svg>
    </div>
  </section>
</div>
<style>
.mm-wrap{display:grid;grid-template-columns:300px minmax(0,1fr);gap:16px;align-items:start}
.mm-pick{display:none;width:100%;margin:0 0 8px;padding:8px 10px;border-radius:10px;border:1px solid rgba(120,160,255,.3);background:rgba(120,160,255,.10);color:inherit;font:inherit;font-size:13px}
@media(max-width:900px){
  .mm-wrap{grid-template-columns:1fr}
  .mm-side{display:none}
  .mm-main{order:-1}
  .mm-pick{display:block}
  .mm-stage{height:62vh;min-height:320px}
  .mm-bar{padding:8px}
  .mm-title{font-size:14px;flex:1 1 100%}
}
.mm-side{background:var(--card,#111726);border:1px solid var(--line,#22304d);border-radius:16px;padding:10px;max-height:74vh;overflow:auto}
.mm-term__t{font-size:13px;opacity:.7;margin:6px 8px}
.mm-unit{margin:0 0 10px}
.mm-unit__t{font-size:12px;opacity:.6;margin:8px}
.mm-lesson{display:flex;gap:6px;align-items:center;justify-content:space-between;width:100%;text-align:right;background:transparent;border:0;border-radius:10px;padding:8px 10px;color:inherit;font:inherit;font-size:13px;cursor:pointer}
.mm-lesson:hover{background:rgba(120,160,255,.12)}
.mm-lesson.is-active{background:rgba(120,160,255,.22)}
.mm-lesson__soon{font-size:10px;opacity:.5;border:1px solid currentColor;border-radius:6px;padding:0 5px}
.mm-main{background:var(--card,#111726);border:1px solid var(--line,#22304d);border-radius:16px;overflow:hidden}
.mm-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:10px 12px;border-bottom:1px solid var(--line,#22304d)}
.mm-title{margin:0;font-size:15px}
.mm-tools{display:flex;flex-wrap:wrap;gap:6px}
.mm-btn{background:rgba(120,160,255,.12);border:1px solid rgba(120,160,255,.28);color:inherit;border-radius:10px;padding:6px 10px;font:inherit;font-size:12px;cursor:pointer}
.mm-btn:hover{background:rgba(120,160,255,.22)}
.mm-stage{position:relative;height:70vh;min-height:380px;overflow:hidden;touch-action:none;background:radial-gradient(circle at 30% 20%,rgba(120,160,255,.08),transparent 60%)}
.mm-svg{position:absolute;inset:0;width:100%;height:100%;display:block;cursor:grab}
.mm-svg:active{cursor:grabbing}
.mm-empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:14px;opacity:.6;padding:20px;text-align:center}
.mm-ref{font-size:12px;opacity:.75;text-decoration:none;border:1px solid rgba(120,160,255,.3);border-radius:10px;padding:6px 10px;display:inline-block}
</style>`;

  return layout(ctx, {
    title,
    body,
    scripts: `<script id="mmData" type="application/json">${JSON.stringify({ title: title, reference: data.reference || null, tree: combinedTree(data) }).replace(/</g, '\\u003c')}</script>
<script src="/static/js/mindmap-tree.js?v=${require('../config').config.assetVersion}" defer></script>`,
  });
}

/* تطبيع عربي بسيط للمقارنة بين عنوان المحاضرة وعنوان الدرس في الخريطة */
function normAr(t) {
  return String(t || '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

/* هل للمحاضرة دي خريطة؟ بيرجع {key, lessonId, lessonTitle} أو null */
function findLesson(subjectSlug, lectureTitle) {
  const slug = String(subjectSlug || '').trim();
  if (!slug) return null;
  const map = loadMap(slug);
  if (!map) return null;
  const title = normAr(lectureTitle);
  if (!title) return null;
  let best = null;
  (map.terms || []).forEach((t) => (t.units || []).forEach((u) => (u.lessons || []).forEach((l) => {
    if (!l.tree) return;
    const keys = (l.match && l.match.length ? l.match : [l.title]).map(normAr).filter(Boolean);
    const hit = keys.some((k) => k.length >= 4 && title.indexOf(k) >= 0);
    if (hit && !best) best = { key: slug, lessonId: l.id, lessonTitle: l.title };
  })));
  return best;
}

module.exports = { loadMap, mindmapTreePage, lessonCount, findLesson, combinedTree };
