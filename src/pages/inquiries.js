'use strict';
const { esc, L, icon, layout, pageHead, badge, fmtDate, fmtRelative, mediaGrid } = require('../views');

const KINDS = [
  { id: 'question', ar: 'استفسار', en: 'Question', ic: 'chat' },
  { id: 'video', ar: 'مشكلة في الفيديو', en: 'Video problem', ic: 'video' },
  { id: 'site', ar: 'مشكلة في الموقع', en: 'Site problem', ic: 'gear' },
  { id: 'idea', ar: 'اقتراح', en: 'Suggestion', ic: 'spark' },
];
const STATUS = {
  new: { ar: 'جديد', en: 'New', cls: 'badge--brand' },
  replied: { ar: 'تم الرد', en: 'Replied', cls: 'badge--muted' },
  closed: { ar: 'مقفول', en: 'Closed', cls: 'badge--muted' },
};
const kindLabel = (lang, k) => {
  const row = KINDS.find((x) => x.id === k);
  return row ? L(lang, row.ar, row.en) : L(lang, 'استفسار', 'Question');
};

/* the form under a lecture or at the end of a section */
function inquiryForm(ctx, opts = {}) {
  const { lang } = ctx;
  return `<details class="inquiry-box" ${opts.open ? 'open' : ''}>
    <summary>${icon('chat')}${L(lang, 'استفسار أو شكوى', 'Question or complaint')}</summary>
    <form method="post" action="/inquiries" enctype="multipart/form-data" class="inquiry-form">
      <input type="hidden" name="lecture_id" value="${opts.lectureId || ''}">
      <input type="hidden" name="subject_id" value="${opts.subjectId || ''}">
      <input type="hidden" name="page" value="${esc(opts.page || '')}">
      <label class="field"><span>${L(lang, 'النوع', 'Type')}</span>
        <select class="input" name="kind">${KINDS.map((k) => `<option value="${k.id}">${esc(L(lang, k.ar, k.en))}</option>`).join('')}</select>
      </label>
      <label class="field"><span>${L(lang, 'إيميل أو تليفون للتواصل (اختياري)', 'Email or phone for a follow-up (optional)')}</span>
        <input class="input" type="text" name="contact" maxlength="120" value="${esc(opts.contact || '')}" placeholder="${L(lang, 'لو حابب نرد عليك بره الموقع', 'If you want the reply outside the site')}">
      </label>
      <label class="field"><span>${L(lang, 'اكتب استفسارك', 'Your message')}</span>
        <textarea class="input input--area" name="body" rows="3" maxlength="1500" required placeholder="${L(lang, 'قول إيه اللي حصل بالتفصيل…', 'Say what happened in detail…')}"></textarea>
      </label>
      <label class="field"><span>${L(lang, 'صور توضّح المشكلة (اختياري — حتى 4)', 'Pictures of the problem (optional — up to 4)')}</span>
        <input class="input input--file" type="file" name="images" accept="image/*" multiple>
      </label>
      <div class="inquiry-form__foot">
        <span class="tiny">${L(lang, 'بيتسجّل مع اسمك والتاريخ أوتوماتيك.', 'Saved with your name and the date automatically.')}</span>
        <button class="btn btn--primary btn--sm" type="submit">${L(lang, 'ابعت', 'Send')}</button>
      </div>
    </form>
  </details>`;
}

function inquiryItem(ctx, q, opts = {}) {
  const { lang } = ctx;
  const st = STATUS[q.status] || STATUS.new;
  return `<article class="inquiry" data-id="${q.id}">
    <div class="inquiry__head">
      <span class="badge ${st.cls}">${esc(L(lang, st.ar, st.en))}</span>
      <span class="badge badge--muted">${esc(kindLabel(lang, q.kind))}</span>
      <strong class="inquiry__who">${esc(q.user_name || '')}</strong>
      <span class="tiny">${esc(fmtDate(q.created_at, lang))}</span>
    </div>
    ${q.lecture_title ? `<a class="inquiry__lec" href="/lectures/${q.lecture_id}">${icon('video')}${esc(q.lecture_title)}</a>` : q.page ? `<span class="tiny inquiry__lec">${esc(q.page)}</span>` : ''}
    <p class="inquiry__body">${esc(q.body)}</p>
    ${mediaGrid(q.media)}
    ${opts.admin && q.contact ? `<p class="tiny">${icon('mail')}${esc(q.contact)}</p>` : ''}
    ${q.reply ? `<div class="inquiry__reply">
        <span class="tiny">${L(lang, 'رد المشرف', 'Admin reply')} · ${esc(fmtRelative(q.replied_at, lang))}</span>
        <p>${esc(q.reply)}</p>
      </div>` : ''}
    ${opts.admin && q.status !== 'closed' ? `<form class="inquiry__replyform" method="post" action="/admin/inquiries">
        <input type="hidden" name="action" value="reply"><input type="hidden" name="id" value="${q.id}">
        <textarea class="input input--area" name="reply" rows="2" maxlength="1500" required placeholder="${L(lang, 'اكتب الرد اللي هيظهر للطالب…', 'Write the reply the student will see…')}">${esc(q.reply || '')}</textarea>
        <div class="inquiry__actions">
          <button class="btn btn--primary btn--sm" type="submit">${L(lang, 'ابعت الرد', 'Send reply')}</button>
        </div>
      </form>` : ''}
    ${opts.admin && q.status !== 'closed' ? `<form class="inquiry__close" method="post" action="/admin/inquiries">
        <input type="hidden" name="action" value="close"><input type="hidden" name="id" value="${q.id}">
        <button class="btn btn--ghost btn--sm" type="submit">${L(lang, 'اقفل', 'Close')}</button>
      </form>` : ''}
    ${!opts.admin && q.reply && q.status !== 'closed' ? `<form class="inquiry__close" method="post" action="/inquiries/${q.id}/close">
        <button class="btn btn--ghost btn--sm" type="submit">${icon('check')}${L(lang, 'اقفل الاستفسار', 'Close this inquiry')}</button>
      </form>` : ''}
  </article>`;
}

/* the general form on «استفساراتي»: a question on its own, a subject or «عام», and an
   optional lecture — nothing else is required */
function generalForm(ctx, data) {
  const { lang } = ctx;
  const subjects = data.subjects || [];
  const lectures = data.lectures || [];
  return `<section class="card inquiry-new">
    <div class="card__head"><h3>${icon('chat')}${L(lang, 'استفسار جديد', 'New inquiry')}</h3></div>
    <form method="post" action="/inquiries" enctype="multipart/form-data" class="inquiry-form">
      <input type="hidden" name="page" value="/inquiries">
      <div class="inquiry-form__row">
        <label class="field"><span>${L(lang, 'القسم أو المادة', 'Subject')}</span>
          <select class="input" name="subject_id">
            <option value="0">${L(lang, 'عام — مش مرتبط بمادة', 'General — no subject')}</option>
            ${subjects.map((s) => `<option value="${s.id}">${esc(L(lang, s.name_ar, s.name_en || s.name_ar))}</option>`).join('')}
            <option value="-1">${L(lang, 'المنصة نفسها', 'The site itself')}</option>
          </select>
        </label>
        <label class="field"><span>${L(lang, 'النوع', 'Type')}</span>
          <select class="input" name="kind">${KINDS.map((k) => `<option value="${k.id}">${esc(L(lang, k.ar, k.en))}</option>`).join('')}</select>
        </label>
      </div>
      <label class="field"><span>${L(lang, 'محاضرة معيّنة (اختياري)', 'A specific lecture (optional)')}</span>
        <select class="input" name="lecture_id">
          <option value="0">${L(lang, 'مش مرتبط بمحاضرة', 'Not tied to a lecture')}</option>
          ${lectures.map((l) => `<option value="${l.id}">${esc((l.subject ? l.subject + ' — ' : '') + l.title)}</option>`).join('')}
        </select>
      </label>
      <label class="field"><span>${L(lang, 'إيميل أو تليفون للتواصل (اختياري)', 'Email or phone for a follow-up (optional)')}</span>
        <input class="input" type="text" name="contact" maxlength="120" placeholder="${L(lang, 'لو حابب نرد عليك بره الموقع', 'If you want the reply outside the site')}">
      </label>
      <label class="field"><span>${L(lang, 'اكتب استفسارك', 'Your question')}</span>
        <textarea class="input input--area" name="body" rows="4" maxlength="1500" required placeholder="${L(lang, 'اكتب سؤالك بالتفصيل…', 'Write your question in detail…')}"></textarea>
      </label>
      <label class="field"><span>${L(lang, 'صور توضّح المشكلة (اختياري — حتى 4)', 'Pictures of the problem (optional — up to 4)')}</span>
        <input class="input input--file" type="file" name="images" accept="image/*" multiple>
      </label>
      <div class="inquiry-form__foot">
        <span class="tiny">${L(lang, 'السؤال بس هو المطلوب، والباقي اختياري.', 'Only the question is required; the rest is optional.')}</span>
        <button class="btn btn--primary btn--sm" type="submit">${L(lang, 'ابعت الاستفسار', 'Send')}</button>
      </div>
    </form>
  </section>`;
}

function inquiriesPage(ctx, data) {
  const { lang } = ctx;
  const list = data.items.length
    ? data.items.map((q) => inquiryItem(ctx, q)).join('')
    : `<div class="card"><div class="empty">${icon('chat')}<p>${L(lang, 'مفيش استفسارات لسه.', 'No inquiries yet.')}</p><small>${L(lang, 'أي استفسار تكتبه تحت أي محاضرة هيظهر هنا مع رد المشرف.', 'Anything you write under a lecture shows up here with the admin reply.')}</small></div></div>`;
  const body = `
  ${pageHead(ctx, L(lang, 'استفساراتي', 'My inquiries'), L(lang, 'كل اللي بعتّه وردود المشرف عليه.', 'Everything you sent and the admin replies.'))}
  ${generalForm(ctx, data)}
  <div class="grid grid--1">${list}</div>`;
  return layout(ctx, { title: L(lang, 'استفساراتي', 'My inquiries'), active: 'inquiries', body });
}

module.exports = { KINDS, STATUS, kindLabel, inquiryForm, inquiryItem, inquiriesPage, generalForm };
