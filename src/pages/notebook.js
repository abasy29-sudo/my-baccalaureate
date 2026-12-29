'use strict';
const { esc, L, icon, layout, pageHead, badge } = require('../views');

const PAPERS = [
  { id: 'ruled', ar: 'مسطر', en: 'Ruled' },
  { id: 'grid', ar: 'مربعات', en: 'Grid' },
  { id: 'dotted', ar: 'نقاط', en: 'Dotted' },
  { id: 'plain', ar: 'سادة', en: 'Plain' },
];

function notebooksPage(ctx, { notebooks, subjects, error }) {
  const { lang } = ctx;
  const subjectName = (id) => {
    const s = subjects.find((x) => Number(x.id) === Number(id));
    return s ? (lang === 'en' ? s.name_en : s.name_ar) : L(lang, 'بدون مادة', 'No subject');
  };
  const cards = notebooks.map((n) => `
    <a class="card nb-card" href="/notebook/${n.id}">
      <div class="nb-card__top">${icon('pen')}<span>${esc(n.title)}</span></div>
      <small>${esc(subjectName(n.subject_id))} · ${n.page_count} ${L(lang, 'صفحة', 'pages')}</small>
      <span class="tiny">${L(lang, 'آخر تعديل', 'Edited')} ${esc(new Date(n.updated_at).toLocaleDateString(lang === 'en' ? 'en-GB' : 'ar-EG'))}</span>
    </a>`).join('');

  const body = `
  ${pageHead(ctx, L(lang, 'كشكول الملاحظات', 'Notebook'), L(lang, 'كشكول لكل مادة: صفحات بخط وإبراز وصور، وحفظ تلقائي، وتصدير PDF.', 'A notebook per subject: pages with pen, highlighter and images, autosaved, exportable to PDF.'))}
  ${error ? `<div class="alert alert--error">${esc(error)}</div>` : ''}
  <div class="grid grid--2 grid--wide">
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'كشكول جديد', 'New notebook')}</h3></div>
      <form method="post" action="/notebook" class="form">
        <label class="field"><span>${L(lang, 'اسم الكشكول', 'Notebook name')}</span>
          <input class="input" name="title" required maxlength="80" placeholder="${L(lang, 'مثلاً: فيزياء — الكهربية', 'e.g. Physics — Electricity')}"></label>
        <label class="field"><span>${L(lang, 'المادة', 'Subject')}</span>
          <select class="input" name="subject_id"><option value="">${L(lang, 'بدون مادة', 'No subject')}</option>
            ${subjects.map((s) => `<option value="${s.id}">${esc(lang === 'en' ? s.name_en : s.name_ar)}</option>`).join('')}</select></label>
        <button class="btn btn--primary" type="submit">${icon('plus')}${L(lang, 'افتح كشكول', 'Open notebook')}</button>
      </form>
      <p class="hint">${L(lang, 'الكشكول محفوظ على السيرفر باسم حسابك، وبيتحفظ تلقائي وانت بتكتب.', 'Notebooks are saved on the server under your account, and autosave while you write.')}</p>
      <p class="hint"><a href="/whiteboard">${L(lang, 'أو افتح السبورة المستقلة', 'Or open the standalone whiteboard')}</a></p>
    </section>
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'كشاكيلي', 'My notebooks')}</h3><span class="tiny">${notebooks.length}</span></div>
      ${notebooks.length ? `<div class="nb-grid">${cards}</div>` : `<div class="empty">${icon('pen')}<p>${L(lang, 'مفيش كشاكيل لسه.', 'No notebooks yet.')}</p></div>`}
    </section>
  </div>`;
  return layout(ctx, { title: L(lang, 'كشكول الملاحظات', 'Notebook'), active: 'notebook', body });
}

function notebookEditorPage(ctx, { notebook, pages, scripts }) {
  const { lang } = ctx;
  const paper = PAPERS.map((p) => `<option value="${p.id}">${esc(L(lang, p.ar, p.en))}</option>`).join('');
  const pageList = pages.map((p, i) => `
    <button class="nb-page-tab ${i === 0 ? 'is-active' : ''}" type="button" data-page="${p.id}" data-index="${i}">
      <span>${i + 1}</span>
    </button>`).join('');
  const pagesData = pages.map((p) => `
    <section class="nb-page" data-id="${p.id}" data-paper="${esc(p.paper)}" data-ink="${esc(p.ink || '')}" ${p !== pages[0] ? 'hidden' : ''}>
      <div class="nb-sheet nb-sheet--${esc(p.paper)}">
        <div class="nb-text" contenteditable="true" spellcheck="true">${p.html || ''}</div>
        <canvas class="nb-ink" width="1000" height="1414"></canvas>
      </div>
    </section>`).join('');

  const body = `
  <div class="nb-bar">
    <a class="btn btn--ghost btn--sm" href="/notebook">${icon('back')}${L(lang, 'الكشاكيل', 'Notebooks')}</a>
    <strong class="nb-bar__title">${esc(notebook.title)}</strong>
    <span class="nb-save" id="nbSave">${L(lang, 'محفوظ', 'Saved')}</span>
    <button class="btn btn--ghost btn--sm" type="button" id="nbPrint">${icon('download')}${L(lang, 'تصدير PDF', 'Export PDF')}</button>
    <form method="post" action="/notebook/${notebook.id}/delete" onsubmit="return confirm('${L(lang, 'حذف الكشكول كله؟', 'Delete this whole notebook?')}')">
      <button class="iconbtn iconbtn--danger" title="${L(lang, 'حذف الكشكول', 'Delete notebook')}">${icon('trash')}</button>
    </form>
  </div>

  <div class="nb-tools" id="nbTools">
    <div class="nb-toolgroup">
      <button class="nb-tool is-active" type="button" data-tool="text" title="${L(lang, 'كتابة', 'Type')}">${icon('pen')}</button>
      <button class="nb-tool" type="button" data-tool="pen" title="${L(lang, 'قلم', 'Pen')}">${icon('edit')}</button>
      <button class="nb-tool" type="button" data-tool="highlight" title="${L(lang, 'تظليل', 'Highlighter')}">${icon('spark')}</button>
      <button class="nb-tool" type="button" data-tool="eraser" title="${L(lang, 'ممحاة', 'Eraser')}">${icon('close')}</button>
    </div>
    <div class="nb-toolgroup" id="nbColors">
      ${['#111827', '#dc2626', '#2563eb', '#16a34a', '#ca8a04', '#7c3aed', '#0891b2', '#db2777'].map((c, i) => `<button class="nb-swatch ${i === 0 ? 'is-active' : ''}" type="button" data-color="${c}" style="--sw:${c}" title="${c}"></button>`).join('')}
    </div>
    <label class="nb-thick"><span>${L(lang, 'السُمك', 'Thickness')}</span>
      <input type="range" id="nbWidth" min="1" max="24" value="3"></label>
    <label class="nb-thick"><span>${L(lang, 'الورق', 'Paper')}</span>
      <select class="input input--tiny" id="nbPaper">${paper}</select></label>
    <label class="btn btn--ghost btn--sm nb-imgbtn">${icon('upload')}${L(lang, 'صورة', 'Image')}
      <input type="file" id="nbImage" accept="image/*" hidden></label>
    <div class="nb-toolgroup">
      <button class="btn btn--ghost btn--sm" type="button" id="nbUndo">${L(lang, 'تراجع', 'Undo')}</button>
      <button class="btn btn--ghost btn--sm" type="button" id="nbClear">${L(lang, 'مسح الرسم', 'Clear ink')}</button>
    </div>
    <div class="nb-toolgroup nb-pages">
      <button class="iconbtn" type="button" id="nbAddPage" title="${L(lang, 'صفحة جديدة', 'New page')}">${icon('plus')}</button>
      <button class="iconbtn iconbtn--danger" type="button" id="nbDelPage" title="${L(lang, 'حذف الصفحة', 'Delete page')}">${icon('trash')}</button>
    </div>
  </div>

  <div class="nb-wrap">
    <div class="nb-pagelist" id="nbPageList">${pageList}</div>
    <div class="nb-pages" id="nbPages" data-notebook="${notebook.id}">${pagesData}</div>
  </div>
  <p class="hint nb-printnote">${L(lang, 'تصدير PDF بيفتح نافذة الطباعة — اختار «حفظ كـ PDF». ده بيحفظ اللي شايفه بالظبط زي ما هو.', 'Export PDF opens the print dialog — choose “Save as PDF”. It keeps the page exactly as you see it.')}</p>`;
  return layout(ctx, { title: esc(notebook.title), active: 'notebook', body, scripts: scripts || '' });
}

function whiteboardPage(ctx) {
  const { lang } = ctx;
  const body = `
  <div class="nb-bar">
    <a class="btn btn--ghost btn--sm" href="/notebook">${icon('back')}${L(lang, 'الكشاكيل', 'Notebooks')}</a>
    <strong class="nb-bar__title">${L(lang, 'السبورة', 'Whiteboard')}</strong>
    <span class="hint">${L(lang, 'مساحة حرة للرسم والحل — مش محفوظة على السيرفر. نزّلها صورة لو عايز تحتفظ بيها.', 'A free space to draw and solve — not saved on the server. Download it as an image to keep it.')}</span>
  </div>
  <div class="nb-tools" id="wbTools">
    <div class="nb-toolgroup">
      <button class="nb-tool is-active" type="button" data-tool="pen" title="${L(lang, 'قلم', 'Pen')}">${icon('edit')}</button>
      <button class="nb-tool" type="button" data-tool="highlight" title="${L(lang, 'تظليل', 'Highlighter')}">${icon('spark')}</button>
      <button class="nb-tool" type="button" data-tool="eraser" title="${L(lang, 'ممحاة', 'Eraser')}">${icon('close')}</button>
    </div>
    <div class="nb-toolgroup" id="wbColors">
      ${['#111827', '#dc2626', '#2563eb', '#16a34a', '#ca8a04', '#7c3aed', '#0891b2', '#ffffff'].map((c, i) => `<button class="nb-swatch ${i === 0 ? 'is-active' : ''}" type="button" data-color="${c}" style="--sw:${c}"></button>`).join('')}
    </div>
    <label class="nb-thick"><span>${L(lang, 'السُمك', 'Thickness')}</span><input type="range" id="wbWidth" min="1" max="24" value="4"></label>
    <label class="nb-thick"><span>${L(lang, 'الخلفية', 'Paper')}</span>
      <select class="input input--tiny" id="wbPaper"><option value="plain">${L(lang, 'سادة', 'Plain')}</option><option value="grid">${L(lang, 'مربعات', 'Grid')}</option><option value="dotted">${L(lang, 'نقاط', 'Dotted')}</option><option value="ruled">${L(lang, 'مسطر', 'Ruled')}</option></select></label>
    <div class="nb-toolgroup">
      <button class="btn btn--ghost btn--sm" type="button" id="wbUndo">${L(lang, 'تراجع', 'Undo')}</button>
      <button class="btn btn--ghost btn--sm" type="button" id="wbClear">${L(lang, 'مسح', 'Clear')}</button>
      <button class="btn btn--primary btn--sm" type="button" id="wbSave">${icon('download')}${L(lang, 'تنزيل صورة', 'Download image')}</button>
    </div>
  </div>
  <div class="wb-wrap"><canvas id="wbCanvas" class="wb-canvas"></canvas></div>
  <script src="/static/js/whiteboard.js?v=1" defer></script>`;
  return layout(ctx, { title: L(lang, 'السبورة', 'Whiteboard'), active: 'notebook', body });
}

module.exports = { notebooksPage, notebookEditorPage, whiteboardPage, PAPERS };
