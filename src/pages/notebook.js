'use strict';
const { esc, L, icon, layout, pageHead, badge } = require('../views');

function subjectName(subjects, id, lang) {
  const s = subjects.find((x) => Number(x.id) === Number(id));
  return s ? (lang === 'en' ? s.name_en : s.name_ar) : L(lang, 'بدون مادة', 'No subject');
}

/* ── notes list ───────────────────────────────────────────────────── */
function notesPage(ctx, { notes, subjects, subjectId, q, counts }) {
  const { lang } = ctx;
  const chips = [`<a class="chip ${!subjectId ? 'is-active' : ''}" href="/notebook${q ? `?q=${encodeURIComponent(q)}` : ''}">${L(lang, 'كل المواد', 'All subjects')}<small>${notes.length && !subjectId ? '' : ''}</small></a>`]
    .concat(subjects.map((s) => {
      const n = counts[s.id] || 0;
      return `<a class="chip ${Number(subjectId) === Number(s.id) ? 'is-active' : ''}" href="/notebook?subject=${s.id}${q ? `&q=${encodeURIComponent(q)}` : ''}">
        ${esc(lang === 'en' ? s.name_en : s.name_ar)}<small>${n}</small></a>`;
    })).join('');

  const cards = notes.map((n) => `
    <a class="card note-card" href="/notebook/n/${n.id}">
      <div class="note-card__head">
        <strong>${esc(n.title)}</strong>
        <span class="tiny">${esc(subjectName(subjects, n.subject_id, lang))}</span>
      </div>
      <p class="note-card__body">${esc((n.body || '').slice(0, 180))}${(n.body || '').length > 180 ? '…' : ''}</p>
      <span class="tiny">${L(lang, 'آخر تعديل', 'Edited')} ${esc(new Date(n.updated_at).toLocaleDateString(lang === 'en' ? 'en-GB' : 'ar-EG'))}</span>
    </a>`).join('');

  const body = `
  ${pageHead(ctx, L(lang, 'كشكول الملاحظات', 'Notebook'), L(lang, 'ملاحظاتك مرتبة بالمادة: عنوان، وبعده الكلام. اكتب وانسى — بيتحفظ لوحده.', 'Your notes by subject: a title, then the note itself. Just write — it saves itself.'))}
  ${ctx.query.err ? `<div class="alert alert--error">${esc(ctx.query.err)}</div>` : ''}
  <div class="chips note-chips">${chips}</div>
  <form class="card note-search" method="get" action="/notebook">
    ${subjectId ? `<input type="hidden" name="subject" value="${Number(subjectId)}">` : ''}
    <input class="input" type="search" name="q" value="${esc(q || '')}" placeholder="${L(lang, 'دوّر في ملاحظاتك…', 'Search your notes…')}" aria-label="${L(lang, 'بحث في الملاحظات', 'Search notes')}">
    <button class="btn btn--ghost btn--sm" type="submit">${icon('search')}${L(lang, 'بحث', 'Search')}</button>
  </form>

  <section class="card">
    <div class="card__head"><h3>${L(lang, 'ملاحظة جديدة', 'New note')}</h3></div>
    <form method="post" action="/notebook" class="form">
      <div class="field-row">
        <label class="field"><span>${L(lang, 'المادة', 'Subject')}</span>
          <select class="input" name="subject_id">
            <option value="">${L(lang, 'بدون مادة', 'No subject')}</option>
            ${subjects.map((s) => `<option value="${s.id}" ${Number(subjectId) === Number(s.id) ? 'selected' : ''}>${esc(lang === 'en' ? s.name_en : s.name_ar)}</option>`).join('')}
          </select></label>
        <label class="field field--wide"><span>${L(lang, 'الموضوع', 'Topic')}</span>
          <input class="input" name="title" required maxlength="120" placeholder="${L(lang, 'مثلاً: الدائرة الكهربية', 'e.g. The electric circuit')}"></label>
      </div>
      <label class="field"><span>${L(lang, 'الملاحظة', 'The note')}</span>
        <textarea class="input" name="body" rows="4" placeholder="${L(lang, 'قانون كذا… وبيتطبق كذا…', 'Ohm’s law says… and it applies when…')}"></textarea></label>
      <button class="btn btn--primary" type="submit">${icon('plus')}${L(lang, 'أضف الملاحظة', 'Add note')}</button>
    </form>
  </section>

  <section class="card">
    <div class="card__head"><h3>${q ? L(lang, `نتايج البحث عن «${q}»`, `Results for “${q}”`) : L(lang, 'ملاحظاتي', 'My notes')}</h3><span class="tiny">${notes.length}</span></div>
    ${notes.length ? `<div class="note-grid">${cards}</div>` : `<div class="empty">${icon('pen')}<p>${q ? L(lang, 'مفيش ملاحظة فيها الكلمة دي.', 'No note matches that.') : L(lang, 'مفيش ملاحظات لسه — ابدأ بملاحظة من فوق.', 'No notes yet — add one above.')}</p></div>`}
  </section>`;
  return layout(ctx, { title: L(lang, 'كشكول الملاحظات', 'Notebook'), active: 'notebook', body });
}

/* ── one note ─────────────────────────────────────────────────────── */
function notePage(ctx, { note, subjects, scripts }) {
  const { lang } = ctx;
  const body = `
  <div class="nb-bar">
    <a class="btn btn--ghost btn--sm" href="/notebook${note.subject_id ? `?subject=${note.subject_id}` : ''}">${icon('back')}${L(lang, 'الكشكول', 'Notebook')}</a>
    <span class="nb-save" id="noteSave">${L(lang, 'محفوظ', 'Saved')}</span>
    <form method="post" action="/notebook/n/${note.id}/delete" onsubmit="return confirm('${L(lang, 'حذف الملاحظة دي؟', 'Delete this note?')}')">
      <button class="iconbtn iconbtn--danger" title="${L(lang, 'حذف الملاحظة', 'Delete note')}">${icon('trash')}</button>
    </form>
  </div>
  <section class="card note-editor" data-note="${note.id}">
    <div class="note-editor__meta">
      <span class="badge badge--muted">${esc(subjectName(subjects, note.subject_id, lang))}</span>
      <span class="tiny">${L(lang, 'آخر تعديل', 'Edited')} <span id="noteWhen">${esc(new Date(note.updated_at).toLocaleString(lang === 'en' ? 'en-GB' : 'ar-EG'))}</span></span>
    </div>
    <input class="input note-title" id="noteTitle" name="title" value="${esc(note.title)}" maxlength="120" aria-label="${L(lang, 'الموضوع', 'Topic')}">
    <textarea class="input note-body" id="noteBody" name="body" rows="18" aria-label="${L(lang, 'الملاحظة', 'The note')}">${esc(note.body || '')}</textarea>
    <p class="hint">${L(lang, 'مفيش زرار حفظ — بيتحفظ تلقائي وانت بتكتب.', 'There is no save button — it saves as you type.')}</p>
  </section>`;
  return layout(ctx, { title: note.title, active: 'notebook', body, scripts: scripts || '' });
}

module.exports = { notesPage, notePage };
