'use strict';
const { config } = require('../config');
const { esc, L, icon, layout, pageHead } = require('../views');

function subjectName(subjects, id, lang) {
  const s = subjects.find((x) => Number(x.id) === Number(id));
  return s ? (lang === 'en' ? s.name_en : s.name_ar) : L(lang, 'بدون مادة', 'No subject');
}
function termName(term, lang) {
  if (term === 'term2') return L(lang, 'الترم الثاني', 'Term 2');
  if (term === 'term1') return L(lang, 'الترم الأول', 'Term 1');
  return L(lang, 'الترمين', 'Both terms');
}
function fileUrl(p) {
  const s = String(p || '').trim();
  if (!s) return '';
  return s.startsWith('uploads/') ? '/' + s : s;
}

/* ── the mind maps page ───────────────────────────────────────────── */
function mindmapsPage(ctx, { maps, subjects, subjectId, term, counts, total }) {
  const { lang } = ctx;
  const qs = (extra) => {
    const p = new URLSearchParams();
    const s = extra && extra.subject !== undefined ? extra.subject : subjectId;
    const t = extra && extra.term !== undefined ? extra.term : term;
    if (s) p.set('subject', String(s));
    if (t) p.set('term', t);
    const out = p.toString();
    return '/mindmaps' + (out ? '?' + out : '');
  };

  const subjectChips = [`<a class="chip ${!subjectId ? 'is-active' : ''}" href="${qs({ subject: '' })}">${L(lang, 'كل المواد', 'All subjects')}<small>${total}</small></a>`]
    .concat(subjects.map((s) => `<a class="chip ${Number(subjectId) === Number(s.id) ? 'is-active' : ''}" href="${qs({ subject: s.id })}">${esc(lang === 'en' ? s.name_en : s.name_ar)}<small>${counts[s.id] || 0}</small></a>`))
    .join('');

  const termTabs = ['', 'term1', 'term2'].map((t) => `
    <a class="term-tab ${term === t ? 'is-active' : ''}" href="${qs({ term: t })}">${esc(t ? termName(t, lang) : L(lang, 'الكل', 'All'))}</a>`).join('');

  const cards = maps.map((m) => {
    const url = fileUrl(m.image_path);
    const isPdf = m.kind === 'pdf' || /\.pdf$/i.test(url);
    const title = L(lang, m.title_ar, m.title_en || m.title_ar);
    const meta = [subjectName(subjects, m.subject_id, lang), termName(m.term, lang), m.lesson].filter(Boolean).join(' · ');
    return `
    <a class="mm-card" href="${esc(url || '#')}" data-id="${m.id}" data-viewer="${isPdf ? 'pdf' : 'image'}" data-src="${esc(url)}" data-title="${esc(title)}" data-meta="${esc(meta)}">
      <span class="mm-card__thumb">
        ${url && !isPdf
          ? `<img src="${esc(url)}" alt="${esc(title)}" width="480" height="360" loading="lazy" decoding="async">`
          : `<span class="mm-card__pdf">${icon(isPdf ? 'pdf' : 'map')}<b>${esc(title)}</b><small>${esc(subjectName(subjects, m.subject_id, lang))}</small></span>`}
      </span>
      <span class="mm-card__body">
        <strong>${esc(title)}</strong>
        <small>${esc(meta)}</small>
      </span>
    </a>`;
  }).join('');

  const empty = `
    <div class="mm-empty">
      <span class="mm-empty__ic">${icon('map')}</span>
      <h3>${L(lang, 'مفيش خرائط لسه', 'No mind maps yet')}</h3>
      <p>${L(lang, 'القسم جاهز، وأول ما تنزل خرائط المنهج (صور أو PDF) هتظهر هنا مرتبة بالمادة والترم. مفيش حاجة ناقصة في الصفحة — المحتوى نفسه اللي لسه مش موجود.', 'The section is ready. As soon as the curriculum maps go up (images or PDF) they appear here sorted by subject and term. Nothing is broken — the content itself is not there yet.')}</p>
    </div>`;

  const body = `
  ${pageHead(ctx, L(lang, 'خرائط ذهنية', 'Mind maps'), L(lang, 'خرائط المنهج بالمادة والترم. اضغط أي خريطة تكبر وتتنقل فيها بزوم — على الموبايل كمان.', 'Curriculum maps by subject and term. Tap any map to zoom and pan, on mobile too.'))}
  <div class="chips mm-chips">${subjectChips}</div>
  <div class="term-tabs mm-terms">${termTabs}</div>
  <section class="card">
    <div class="card__head">
      <h3>${L(lang, 'الخرائط', 'Maps')}</h3>
      <span class="badge badge--muted">${maps.length}</span>
    </div>
    ${maps.length ? `<div class="mm-grid">${cards}</div>` : empty}
  </section>

  <div class="mm-viewer" id="mmViewer" hidden>
    <div class="mm-viewer__bar">
      <strong id="mmTitle"></strong>
      <div class="mm-viewer__tools">
        <button class="iconbtn" type="button" id="mmOut" aria-label="${L(lang, 'تصغير', 'Zoom out')}">−</button>
        <span class="mm-zoom" id="mmZoom">100%</span>
        <button class="iconbtn" type="button" id="mmIn" aria-label="${L(lang, 'تكبير', 'Zoom in')}">+</button>
        <button class="iconbtn" type="button" id="mmReset" aria-label="${L(lang, 'الحجم الأصلي', 'Reset zoom')}">${icon('search')}</button>
        <a class="iconbtn" id="mmOpen" href="#" target="_blank" rel="noopener" aria-label="${L(lang, 'فتح في تاب جديد', 'Open in new tab')}">${icon('external')}</a>
        <button class="iconbtn" type="button" id="mmClose" aria-label="${L(lang, 'إغلاق', 'Close')}">${icon('close')}</button>
      </div>
    </div>
    <div class="mm-viewer__stage" id="mmStage">
      <img id="mmImg" alt="" draggable="false">
      <iframe id="mmFrame" title="" hidden></iframe>
    </div>
    <div class="mm-viewer__hint">${L(lang, 'اسحب للتنقل، وقرّب بصوابعك على الموبايل.', 'Drag to pan, pinch with two fingers on mobile.')}</div>
  </div>`;

  return layout(ctx, {
    title: L(lang, 'خرائط ذهنية', 'Mind maps'),
    active: 'mindmaps',
    body,
    scripts: `<script src="/static/js/mindmaps.js?v=${config.assetVersion}" defer></script>`,
  });
}

module.exports = { mindmapsPage };
