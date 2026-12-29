'use strict';
const { esc, L, icon, layout, pageHead, fmtDate } = require('../views');

const KIND_LABEL = {
  lecture: { ar: 'محاضرة', en: 'Lecture', ic: 'video' },
  card: { ar: 'بطاقة', en: 'Card', ic: 'cards' },
  motivation: { ar: 'صورة تحفيزية', en: 'Motivational picture', ic: 'star' },
  note: { ar: 'ملاحظة', en: 'Note', ic: 'note' },
};

function favButton(ctx, opts) {
  const { lang } = ctx;
  const on = Boolean(opts.on);
  return `<form class="fav-form" method="post" action="/favorites">
    <input type="hidden" name="kind" value="${esc(opts.kind)}">
    <input type="hidden" name="item_id" value="${Number(opts.itemId) || 0}">
    <input type="hidden" name="title" value="${esc(opts.title || '')}">
    <input type="hidden" name="href" value="${esc(opts.href || '')}">
    <input type="hidden" name="back" value="${esc(opts.back || '')}">
    <button class="iconbtn ${on ? 'is-on' : ''}" title="${on ? L(lang, 'شيل من المفضلة', 'Remove from favourites') : L(lang, 'أضف للمفضلة', 'Add to favourites')}" aria-label="${L(lang, 'المفضلة', 'Favourites')}">${icon('star')}</button>
  </form>`;
}

function favoritesPage(ctx, data) {
  const { lang } = ctx;
  const rows = data.items.map((f) => {
    const k = KIND_LABEL[f.kind] || { ar: 'عنصر', en: 'Item', ic: 'star' };
    return `<div class="fav-row">
      <span class="fav-row__ic">${icon(k.ic)}</span>
      <a class="fav-row__text" href="${esc(f.href || '#')}">
        <strong>${esc(f.title || L(lang, 'بدون عنوان', 'Untitled'))}</strong>
        <small>${esc(L(lang, k.ar, k.en))} · ${esc(fmtDate(f.created_at, lang))}</small>
      </a>
      <form method="post" action="/favorites">
        <input type="hidden" name="kind" value="${esc(f.kind)}">
        <input type="hidden" name="item_id" value="${Number(f.item_id) || 0}">
        <input type="hidden" name="back" value="/favorites">
        <button class="btn btn--ghost btn--sm" type="submit">${icon('trash')}${L(lang, 'شيل من المفضلة', 'Remove')}</button>
      </form>
    </div>`;
  }).join('');
  const body = `
  ${pageHead(ctx, L(lang, 'المفضلة', 'Favourites'), L(lang, 'كل اللي حفظته في مكان واحد.', 'Everything you saved, in one place.'))}
  ${data.items.length ? `<section class="card"><div class="card__head"><h3>${L(lang, 'المحفوظات', 'Saved items')}</h3><span class="tiny">${data.items.length}</span></div><div class="fav-list">${rows}</div></section>`
    : `<div class="card"><div class="empty">${icon('star')}<p>${L(lang, 'مفيش حاجة في المفضلة لسه.', 'Nothing in your favourites yet.')}</p><small>${L(lang, 'دوس على النجمة جنب أي محاضرة أو صورة عشان تحفظها هنا.', 'Tap the star next to a lecture or a picture to save it here.')}</small></div></div>`}`;
  return layout(ctx, { title: L(lang, 'المفضلة', 'Favourites'), active: 'favorites', body });
}

module.exports = { favoritesPage, favButton, KIND_LABEL };
