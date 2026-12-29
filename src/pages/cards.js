'use strict';
const { esc, L, icon, layout, pageHead, badge } = require('../views');

const BOX_DAYS = [1, 3, 7, 16, 35];

function cardsPage(ctx, { cards, subjects, stats, dueCount }) {
  const { lang } = ctx;
  const rows = cards.map((c) => `<article class="card fc-card">
    <div class="fc-card__side"><span class="tiny">${L(lang, 'الوجه', 'Front')}</span><strong>${esc(c.front)}</strong></div>
    <div class="fc-card__side"><span class="tiny">${L(lang, 'الظهر', 'Back')}</span><p>${esc(c.back)}</p></div>
    ${c.image_url ? `<img class="fc-card__img" src="${esc(c.image_url)}" alt="" loading="lazy">` : ''}
    <div class="fc-card__meta">
      ${badge(`${L(lang, 'صندوق', 'Box')} ${c.box}`, 'muted')}
      ${badge(c.due_at <= new Date().toISOString() ? L(lang, 'مستحقة', 'Due') : L(lang, 'مجدولة', 'Scheduled'), c.due_at <= new Date().toISOString() ? 'brand' : 'muted')}
      <form method="post" action="/cards/delete" onsubmit="return confirm('${L(lang, 'حذف البطاقة؟', 'Delete this card?')}')">
        <input type="hidden" name="id" value="${c.id}"><button class="iconbtn iconbtn--danger">${icon('trash')}</button>
      </form>
    </div>
  </article>`).join('');
  const body = `
  ${pageHead(ctx, L(lang, 'بطاقات المراجعة', 'Flashcards'), L(lang, 'بطاقة بسؤال وجواب، ومراجعة متباعدة: اللي تعرفه بيبعد، واللي تنساه بيرجع بسرعة.', 'A card with a question and an answer, reviewed with spacing: what you know moves away, what you forget comes back sooner.'),
    dueCount ? `<a class="btn btn--primary" href="/cards/review">${icon('play')}${L(lang, `راجع ${dueCount} بطاقة`, `Review ${dueCount} cards`)}</a>` : '')}
  <div class="stats fc-stats">
    <div class="stat"><div><div class="stat__value">${stats.total}</div><div class="stat__label">${L(lang, 'بطاقة', 'cards')}</div></div></div>
    <div class="stat"><div><div class="stat__value">${stats.due}</div><div class="stat__label">${L(lang, 'مستحقة النهاردة', 'due today')}</div></div></div>
    <div class="stat"><div><div class="stat__value">${stats.mastered}</div><div class="stat__label">${L(lang, 'متقنة', 'mastered')}</div></div></div>
    <div class="stat"><div><div class="stat__value">${stats.reviews}</div><div class="stat__label">${L(lang, 'مراجعة', 'reviews')}</div></div></div>
  </div>
  <div class="grid grid--2 grid--wide">
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'بطاقة جديدة', 'New card')}</h3></div>
      <form method="post" action="/cards" enctype="multipart/form-data" class="form">
        <label class="field"><span>${L(lang, 'المادة', 'Subject')}</span>
          <select class="input" name="subject_id"><option value="">${L(lang, 'بدون مادة', 'No subject')}</option>
            ${subjects.map((s) => `<option value="${s.id}">${esc(lang === 'en' ? s.name_en : s.name_ar)}</option>`).join('')}</select></label>
        <label class="field"><span>${L(lang, 'الوجه (السؤال)', 'Front (question)')}</span><textarea class="input" name="front" rows="2" required></textarea></label>
        <label class="field"><span>${L(lang, 'الظهر (الجواب)', 'Back (answer)')}</span><textarea class="input" name="back" rows="3"></textarea></label>
        <label class="field"><span>${L(lang, 'صورة (اختياري)', 'Image (optional)')}</span><input class="input input--file" type="file" name="image" accept="image/*"></label>
        <button class="btn btn--primary" type="submit">${icon('plus')}${L(lang, 'أضف البطاقة', 'Add card')}</button>
      </form>
      <form method="post" action="/cards/from-mistakes">
        <button class="btn btn--ghost btn--block" type="submit">${icon('flag')}${L(lang, 'اعمل بطاقات من أخطائي', 'Make cards from my mistakes')}</button>
      </form>
      <p class="hint">${L(lang, 'كل سؤال غلطت فيه بيتحول لبطاقة بوجهين: السؤال، والإجابة الصح مع الشرح.', 'Each question you got wrong becomes a card: the question on the front, the right answer and explanation on the back.')}</p>
    </section>
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'بطاقاتي', 'My cards')}</h3><span class="tiny">${cards.length}</span></div>
      ${cards.length ? `<div class="fc-list">${rows}</div>` : `<div class="empty">${icon('cards')}<p>${L(lang, 'مفيش بطاقات لسه.', 'No cards yet.')}</p></div>`}
    </section>
  </div>`;
  return layout(ctx, { title: L(lang, 'بطاقات المراجعة', 'Flashcards'), active: 'cards', body });
}

function reviewPage(ctx, { card, remaining, subjects, scripts }) {
  const { lang } = ctx;
  const subject = subjects.find((s) => Number(s.id) === Number(card.subject_id));
  const body = `
  <div class="nb-bar"><a class="btn btn--ghost btn--sm" href="/cards">${icon('back')}${L(lang, 'البطاقات', 'Cards')}</a>
    <span class="tiny">${L(lang, `فاضل ${remaining}`, `${remaining} left`)}</span></div>
  <section class="card fc-review" data-card="${card.id}">
    ${subject ? `<span class="badge badge--muted">${esc(lang === 'en' ? subject.name_en : subject.name_ar)}</span>` : ''}
    <p class="fc-review__front">${esc(card.front)}</p>
    ${card.image_url ? `<img class="fc-review__img" src="${esc(card.image_url)}" alt="" loading="lazy">` : ''}
    <div class="fc-review__back" id="fcBack" hidden><p>${esc(card.back)}</p></div>
    <div class="page-actions fc-review__actions" id="fcActions">
      <button class="btn btn--primary" type="button" id="fcShow">${L(lang, 'اعرض الجواب', 'Show answer')}</button>
    </div>
    <div class="page-actions fc-review__actions" id="fcGrade" hidden>
      <button class="btn btn--primary" type="button" data-known="1">${icon('check')}${L(lang, 'عرفت', 'Knew it')}</button>
      <button class="btn btn--ghost" type="button" data-known="0">${icon('close')}${L(lang, 'مش عارف', 'Did not know')}</button>
    </div>
  </section>`;
  return layout(ctx, { title: L(lang, 'مراجعة البطاقات', 'Review cards'), active: 'cards', body, scripts: scripts || '' });
}

module.exports = { cardsPage, reviewPage, BOX_DAYS };
