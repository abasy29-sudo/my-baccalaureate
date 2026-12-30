'use strict';
const { esc, L, icon, layout, pageHead, badge, avatar, avatarRow, mediaGrid } = require('../views');

function timeAgo(iso, lang) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return L(lang, 'الآن', 'now');
  if (mins < 60) return L(lang, `قبل ${mins} دقيقة`, `${mins}m ago`);
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return L(lang, `قبل ${hrs} ساعة`, `${hrs}h ago`);
  const days = Math.round(hrs / 24);
  return L(lang, `قبل ${days} يوم`, `${days}d ago`);
}

function communityPage(ctx, { posts, subjects, subjectId, savedOnly, mineOnly }) {
  const { lang } = ctx;
  const subjectOpts = subjects.map((s) => `<option value="${s.id}" ${Number(subjectId) === Number(s.id) ? 'selected' : ''}>${esc(lang === 'en' ? s.name_en : s.name_ar)}</option>`).join('');
  const items = posts.map((p) => {
    const subject = subjects.find((s) => Number(s.id) === Number(p.subject_id));
    return `<article class="card post" id="post-${p.id}" data-post="${p.id}">
      <header class="post__head">
        ${avatarRow(p)}
        <div class="post__who"><strong>${esc(p.author_name)}</strong>
          <small>${esc(timeAgo(p.created_at, lang))}${subject ? ' · ' + esc(lang === 'en' ? subject.name_en : subject.name_ar) : ''}</small></div>
        ${p.user_id === ctx.user.id ? `<form method="post" action="/community/delete" onsubmit="return confirm('${L(lang, 'حذف البوست؟', 'Delete this post?')}')"><input type="hidden" name="id" value="${p.id}"><button class="iconbtn iconbtn--danger">${icon('trash')}</button></form>` : ''}
      </header>
      <p class="post__body">${esc(p.body)}</p>
      ${mediaGrid(p.media && p.media.length ? p.media : (p.image_url ? [p.image_url] : []))}
      <div class="post__actions">
        <form method="post" action="/community/like"><input type="hidden" name="id" value="${p.id}">
          <button class="post__btn ${p.liked ? 'is-on' : ''}">${icon('spark')}${p.likes}${p.liked ? ' · ' + L(lang, 'معجب', 'liked') : ''}</button></form>
        <form method="post" action="/community/save"><input type="hidden" name="id" value="${p.id}">
          <button class="post__btn ${p.saved ? 'is-on' : ''}">${icon('flag')}${p.saved ? L(lang, 'محفوظ', 'Saved') : L(lang, 'احفظ', 'Save')}</button></form>
        <form method="post" action="/community/report"><input type="hidden" name="id" value="${p.id}">
          <button class="post__btn">${icon('shield')}${L(lang, 'بلّغ', 'Report')}</button></form>
      </div>
      <div class="post__comments">
        ${p.comments.map((c) => `<div class="comment">
          ${avatarRow(c, 'avatar--sm')}
          <div><strong>${esc(c.author_name)}</strong>${c.author_role === 'admin' ? `<span class="badge badge--brand badge--xs">${L(lang, 'الإدارة', 'Admin')}</span>` : ''}<span class="tiny">${esc(timeAgo(c.created_at, lang))}</span><p>${esc(c.body)}</p>${mediaGrid(c.media)}</div>
        </div>`).join('')}
        <form method="post" action="/community/comment" enctype="multipart/form-data" class="comment-form">
          <input type="hidden" name="id" value="${p.id}">
          <input class="input" name="body" maxlength="1000" placeholder="${L(lang, 'اكتب تعليق…', 'Write a comment…')}">
          <label class="comment-form__file" title="${L(lang, 'أرفق صورة', 'Attach a picture')}">${icon('plus')}<input type="file" name="images" accept="image/*" multiple></label>
          <button class="btn btn--ghost btn--sm">${L(lang, 'تعليق', 'Comment')}</button>
        </form>
      </div>
    </article>`;
  }).join('');

  const body = `
  ${pageHead(ctx, L(lang, 'مجتمع البكالوريا', 'Baccalaureate community'), L(lang, 'اسأل، شارك، وساعد غيرك. اسمك ولوّن صورتك بس — مفيش إيميلات ظاهرة لأي حد.', 'Ask, share, help. Only your name and avatar colour show — no emails are visible to anyone.'))}
  ${ctx.query.err ? `<div class="alert alert--error">${esc(ctx.query.err)}</div>` : ''}
  <div class="grid grid--2 grid--wide comm-top">
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'بوست جديد', 'New post')}</h3></div>
      <form method="post" action="/community/post" enctype="multipart/form-data" class="form">
        <label class="field"><span>${L(lang, 'المادة', 'Subject')}</span>
          <select class="input" name="subject_id"><option value="">${L(lang, 'عام', 'General')}</option>${subjectOpts}</select></label>
        <label class="field"><span>${L(lang, 'اكتب سؤالك أو مشاركتك', 'What do you want to say?')}</span>
          <textarea class="input" name="body" rows="4" required maxlength="4000"></textarea></label>
        <label class="field"><span>${L(lang, 'صور (اختياري — حتى 4)', 'Pictures (optional — up to 4)')}</span><input class="input input--file" type="file" name="images" accept="image/*" multiple></label>
        <button class="btn btn--primary" type="submit">${icon('plus')}${L(lang, 'انشر', 'Post')}</button>
      </form>
    </section>
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'تصفية', 'Filter')}</h3></div>
      <form method="get" action="/community" class="form">
        <label class="field"><span>${L(lang, 'المادة', 'Subject')}</span>
          <select class="input" name="subject"><option value="">${L(lang, 'كل المواد', 'All subjects')}</option>${subjectOpts}</select></label>
        <div class="page-actions">
          <button class="btn btn--ghost btn--sm">${L(lang, 'اعرض', 'Show')}</button>
          <a class="btn btn--ghost btn--sm ${savedOnly ? 'is-on' : ''}" href="/community?saved=1">${L(lang, 'المحفوظة', 'Saved')}</a>
          <a class="btn btn--ghost btn--sm ${mineOnly ? 'is-on' : ''}" href="/community?mine=1">${L(lang, 'بوستاتي', 'Mine')}</a>
        </div>
      </form>
    </section>
  </div>
  ${posts.length ? `<div class="post-list">${items}</div>` : `<div class="card"><div class="empty">${icon('chat')}<p>${L(lang, 'مفيش بوستات هنا لسه.', 'No posts here yet.')}</p></div></div>`}`;
  return layout(ctx, { title: L(lang, 'مجتمع البكالوريا', 'Community'), active: 'community', body });
}

module.exports = { communityPage, timeAgo };
