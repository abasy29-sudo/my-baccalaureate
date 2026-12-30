'use strict';
const fs = require('fs');
const path = require('path');
const { esc, L, layout, pageHead } = require('../views');

const DIR = path.join(__dirname, '..', '..', 'public', 'interactive');
const PAGES = path.join(DIR, 'pages');

/* سجل الصفحات التفاعلية: public/interactive/index.json */
function loadIndex() {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8'));
    if (!data || !Array.isArray(data.subjects)) return null;
    return data;
  } catch (e) {
    console.error('[interactive] bad index', e && e.message);
    return null;
  }
}

/* صفحة واحدة بالslug — بترجع {html} أو null */
function findPage(slug) {
  const data = loadIndex();
  if (!data) return null;
  const want = String(slug || '').trim();
  for (const subject of data.subjects) {
    for (const page of subject.pages || []) {
      if (page.slug !== want) continue;
      const file = path.join(PAGES, path.basename(String(page.file || '')));
      if (!fs.existsSync(file)) return null;
      return { page, subject, html: fs.readFileSync(file, 'utf8') };
    }
  }
  return null;
}

function interactiveIndexPage(ctx) {
  const { lang } = ctx;
  const data = loadIndex() || { subjects: [] };
  const total = (data.subjects || []).reduce((n, s) => n + (s.pages || []).length, 0);
  const sections = (data.subjects || []).map((subject) => {
    const pages = subject.pages || [];
    const cards = pages.length
      ? `<div class="ir-grid">${pages.map((p) => `
          <a class="ir-card" href="/interactive/${esc(p.slug)}">
            <strong>${esc(lang === 'en' ? (p.title_en || p.title_ar) : p.title_ar)}</strong>
            ${p.desc_ar ? `<small>${esc(p.desc_ar)}</small>` : ''}
            <span class="ir-go">${L(lang, 'افتح المراجعة', 'Open review')} ←</span>
          </a>`).join('')}</div>`
      : `<p class="empty-inline">${L(lang, 'لسه مفيش مراجعات في المادة دي.', 'No reviews in this subject yet.')}</p>`;
    return `<section class="ir-subject">
      <h2 class="ir-subject__title">${esc(lang === 'en' ? (subject.name_en || subject.name_ar) : subject.name_ar)}</h2>
      ${cards}
    </section>`;
  }).join('');

  const body = `
${pageHead(ctx, L(lang, data.title_ar || 'مراجعات تفاعلية', data.title_en || 'Interactive reviews'), L(lang, `مراجعات جاهزة تفتح على طول — ${total} مراجعة، مقسّمة بالمادة.`, `Ready-to-open reviews — ${total} in total, grouped by subject.`))}
<style>
.ir-subject{margin:0 0 22px}
.ir-subject__title{font-size:16px;margin:0 0 10px;opacity:.9}
.ir-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}
.ir-card{display:flex;flex-direction:column;gap:6px;padding:14px;border-radius:14px;border:1px solid rgba(120,160,255,.25);background:rgba(120,160,255,.08);text-decoration:none;color:inherit}
.ir-card:hover{background:rgba(120,160,255,.16)}
.ir-card strong{font-size:15px}
.ir-card small{opacity:.7;font-size:12px;line-height:1.6}
.ir-go{margin-top:6px;font-size:12px;opacity:.85}
</style>
${sections}`;

  return layout(ctx, { title: L(lang, data.title_ar || 'مراجعات تفاعلية', data.title_en || 'Interactive reviews'), body });
}

module.exports = { loadIndex, findPage, interactiveIndexPage };
