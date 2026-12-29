'use strict';
const { esc, L, icon, layout, pageHead, badge, avatar } = require('../views');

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
    return `<article class="card post" data-post="${p.id}">
      <header class="post__head">
        <span class="avatar" style="--av:${esc(p.avatar_color || '#2f6bff')}">${esc((p.author_name || '?').charAt(0))}</span>
        <div class="post__who"><strong>${esc(p.author_name)}</strong>
          <small>${esc(timeAgo(p.created_at, lang))}${subject ? ' · ' + esc(lang === 'en' ? subject.name_en : subject.name_ar) : ''}</small></div>
        ${p.user_id === ctx.user.id ? `<form method="post" action="/community/delete" onsubmit="return confirm('${L(lang, 'حذف البوست؟', 'Delete this post?')}')"><input type="hidden" name="id" value="${p.id}"><button class="iconbtn iconbtn--danger">${icon('trash')}</button></form>` : ''}
      </header>
      <p class="post__body">${esc(p.body)}</p>
      ${p.image_url ? `<img class="post__img" src="${esc(p.image_url)}" alt="" loading="lazy">` : ''}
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
          <span class="avatar avatar--sm" style="--av:${esc(c.avatar_color || '#2f6bff')}">${esc((c.author_name || '?').charAt(0))}</span>
          <div><strong>${esc(c.author_name)}</strong><span class="tiny">${esc(timeAgo(c.created_at, lang))}</span><p>${esc(c.body)}</p></div>
        </div>`).join('')}
        <form method="post" action="/community/comment" class="comment-form">
          <input type="hidden" name="id" value="${p.id}">
          <input class="input" name="body" required maxlength="1000" placeholder="${L(lang, 'اكتب تعليق…', 'Write a comment…')}">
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
        <label class="field"><span>${L(lang, 'صورة (اختياري)', 'Image (optional)')}</span><input class="input input--file" type="file" name="image" accept="image/*"></label>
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
