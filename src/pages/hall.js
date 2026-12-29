'use strict';
const { config } = require('../config');
const { esc, L, icon, layout, pageHead } = require('../views');

const DURATIONS = [25, 45, 60, 90];

function hallPage(ctx, snap, subjects) {
  const { lang } = ctx;
  const mine = snap.mine;

  const deskCards = [];
  for (let i = 1; i <= snap.capacity; i++) {
    const who = snap.desks.find((d) => d.desk === i);
    if (who) {
      deskCards.push(`
      <div class="desk is-taken ${who.mine ? 'is-mine' : ''} ${who.onBreak ? 'is-break' : ''}" data-desk="${i}">
        <span class="desk__no">${L(lang, 'مقعد', 'Desk')} ${i}</span>
        <span class="desk__who"><span class="dot" style="background:${esc(who.avatar || '#2f6bff')}"></span>${esc(who.name)}${who.mine ? ` · ${L(lang, 'إنت', 'you')}` : ''}</span>
        <span class="desk__subject">${esc(who.subject)}</span>
        <span class="desk__time" data-ends-at="${who.endsAt}" data-break="${who.onBreak ? '1' : '0'}">${who.onBreak ? L(lang, 'في استراحة', 'On a break') : '—'}</span>
      </div>`);
    } else {
      deskCards.push(`
      <div class="desk" data-desk="${i}">
        <span class="desk__no">${L(lang, 'مقعد', 'Desk')} ${i}</span>
        <span class="desk__empty">${L(lang, 'فاضي', 'Empty')}</span>
      </div>`);
    }
  }

  const joinForm = `
    <section class="card" id="joinCard">
      <div class="card__head"><h3>${L(lang, 'خد مقعدك', 'Take a desk')}</h3><span class="badge badge--muted">${snap.online} / ${snap.capacity}</span></div>
      <form class="form form--grid" id="joinForm">
        <label class="field"><span>${L(lang, 'المادة', 'Subject')}</span>
          <select class="input" name="subject" required>
            ${subjects.map((s) => `<option value="${s.id}">${esc(L(lang, s.name_ar, s.name_en))}</option>`).join('')}
            <option value="">${L(lang, 'مذاكرة حرة', 'Free study')}</option>
          </select></label>
        <div class="field"><span>${L(lang, 'مدة الجلسة', 'Session length')}</span>
          <div class="chips chips--tight">
            ${DURATIONS.map((m, i) => `<label class="chip chip--pick"><input type="radio" name="minutes" value="${m}" ${i === 1 ? 'checked' : ''}><span>${m} ${L(lang, 'دقيقة', 'min')}</span></label>`).join('')}
          </div>
        </div>
        <button class="btn btn--primary" type="submit">${icon('room')} ${L(lang, 'اقعد وابدأ', 'Sit down and start')}</button>
      </form>
      <p class="hint">${L(lang, 'المقاعد حقيقية: كل مقعد مشغول فيه طالب فاتح الصفحة دلوقتي. مفيش طلاب وهميين.', 'The desks are real: every occupied desk is a student on this page right now. No fake students.')}</p>
    </section>`;

  const myCard = !mine ? '' : `
    <section class="card card--mine" id="myCard" data-ends-at="${mine.endsAt}" data-break="${mine.onBreak ? '1' : '0'}">
      <div class="card__head"><h3>${L(lang, 'جلستك', 'Your session')}</h3><span class="badge badge--brand">${L(lang, 'مقعد', 'Desk')} ${mine.desk}</span></div>
      <div class="my-session">
        <div class="my-session__time" id="myTime">—</div>
        <div class="my-session__meta">
          <strong>${esc(mine.subject)}</strong>
          <small id="myState">${mine.onBreak ? L(lang, 'في استراحة', 'On a break') : L(lang, 'شغال', 'Focusing')}</small>
        </div>
      </div>
      <div class="my-session__actions">
        <button class="btn btn--ghost" type="button" id="breakBtn">${mine.onBreak ? L(lang, 'رجعت أذاكر', 'Back to study') : L(lang, 'استراحة', 'Take a break')}</button>
        <button class="btn btn--ghost" type="button" id="leaveBtn">${L(lang, 'أقوم من المقعد', 'Leave the desk')}</button>
      </div>
    </section>`;

  const body = `
  ${pageHead(ctx, L(lang, 'ركن المذاكرة', 'Study room'), L(lang, 'قاعة واحدة، مقاعد حقيقية. تختار مادتك وتقعد، والعداد بيشوفه اللي معاك في القاعة.', 'One hall, real desks. Pick your subject, sit down, and everyone in the hall sees your countdown.'))}
  <div class="hall">
    ${mine ? myCard : joinForm}
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'القاعة', 'The hall')}</h3><span class="badge badge--muted" id="hallCount">${snap.online} ${L(lang, 'طالب', 'students')}</span></div>
      <div class="desk-grid" id="deskGrid">${deskCards.join('')}</div>
      <p class="hint">${L(lang, 'العداد بيتمشي على جهازك، والقاعة بتتحدّث كل ثواني. اللي يقفل الصفحة أو تخلص مدته بيقوم من مقعده.', 'The countdown runs on your own device and the hall refreshes every few seconds. Closing the page or running out of time gives the desk back.')}</p>
    </section>
  </div>`;

  return layout(ctx, {
    title: L(lang, 'ركن المذاكرة', 'Study room'),
    active: 'study',
    body,
    scripts: `<script src="/static/js/hall.js?v=${config.assetVersion}" defer></script>`,
  });
}

module.exports = { hallPage, DURATIONS };
