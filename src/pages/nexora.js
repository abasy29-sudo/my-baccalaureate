'use strict';
const { config } = require('../config');
const { esc, L, icon, layout, pageHead, badge } = require('../views');

function nexoraPage(ctx, { messages, ready, model }) {
  const { lang } = ctx;

  const bubbles = messages.map((m) => {
    const mine = m.role === 'user';
    return `<div class="nx-msg ${mine ? 'nx-msg--me' : 'nx-msg--ai'}">
      ${mine ? '' : `<span class="nx-msg__ava">${icon('spark')}</span>`}
      <div class="nx-msg__body">${esc(m.content).replace(/\n/g, '<br>')}${m.image_path ? `<img class="nx-img" src="${esc(m.image_path)}" alt="${esc(m.content)}" loading="lazy">` : ''}</div>
    </div>`;
  }).join('');

  const body = `
  ${pageHead(ctx, L(lang, 'Nexora — المساعد الدراسي', 'Nexora — study assistant'),
    L(lang, 'اسأل في أي حاجة في المنهج، اطلب شرح درس، أو خلّيه يصحّح إجابتك. أي سؤال تغلط فيه بيتحفظ لوحده في «أخطائي».',
      'Ask anything in the curriculum, ask for a lesson explained, or have it mark your answer. Anything you get wrong is saved to “My mistakes”.'),
    ready ? badge(L(lang, 'متصل', 'online'), 'ok') : badge(L(lang, 'محتاج مفتاح', 'needs a key'), 'warn'))}

  <div class="nx">
    <section class="card nx__chat">
      <div class="nx__log" id="nxLog" aria-live="polite">
        ${bubbles || `<div class="nx-empty">
          <span class="nx-empty__ic">${icon('spark')}</span>
          <p>${L(lang, 'ابدا بسؤال زي: «اشرح لي الحركة الدائرية في ٥ سطور».', 'Start with something like: “explain circular motion in five lines”.')}</p>
        </div>`}
      </div>
      <div class="nx__live" id="nxLive">
        <button type="button" class="btn btn--ghost nx__mic" id="nxMic" ${ready ? '' : 'disabled'}>${icon('audio')} ${L(lang, 'اتكلم معايا', 'Talk to me')}</button>
        <span class="nx__live-status" id="nxLiveStatus" hidden></span>
        <button type="button" class="btn btn--ghost btn--sm nx__live-stop" id="nxStop" hidden>${L(lang, 'اقفل المكالمة', 'End')}</button>
      </div>
      <div class="nx__quick">
        <button type="button" class="chip nx-quick" data-fill="اشرح لي درس الحركة الدائرية ببساطة">${L(lang, 'اشرح درس', 'Explain a lesson')}</button>
        <button type="button" class="chip nx-quick" data-fill="حل المسألة دي خطوة بخطوة: ">${L(lang, 'حل مسألة', 'Solve a problem')}</button>
        <button type="button" class="chip nx-quick" data-open="check">${L(lang, 'صحّح إجابتي', 'Mark my answer')}</button>
        <button type="button" class="chip nx-quick nx-img-btn" id="nxImageBtn" ${ready ? '' : 'disabled'}>${L(lang, 'اعمل صورة', 'Make a picture')}</button>
      </div>
      <form class="nx__composer" id="nxForm">
        <textarea class="input nx__input" id="nxInput" rows="1" placeholder="${L(lang, 'اكتب سؤالك هنا…', 'Type your question…')}" maxlength="2000" ${ready ? '' : 'disabled'}></textarea>
        <button class="btn btn--primary nx__send" type="submit" ${ready ? '' : 'disabled'}>${icon('arrow')}<span>${L(lang, 'ابعت', 'Send')}</span></button>
      </form>
      <p class="nx__hint">${ready
        ? L(lang, "الموديل: " + model + " — الردود ممكن تغلط، راجعها. المكالمة الصوتية بتفتح المايك وتسيبك تتكلم وتسمع الرد صوت.",
          "Model: " + model + " — answers can be wrong, check them. A voice call opens your mic so you can talk and hear the answer.")
        : L(lang, "المساعد محتاج مفتاح Gemini في إعدادات السيرفر عشان يشتغل.", "The assistant needs a Gemini key on the server to work.")}</p>
    </section>

    <aside class="card nx__check ${ready ? '' : 'is-disabled'}" id="nxCheck">
      <div class="card__head"><h3>${L(lang, 'صحّح إجابتي', 'Mark my answer')}</h3></div>
      <form id="nxCheckForm" class="form form--tight">
        <label class="field"><span>${L(lang, 'السؤال', 'Question')}</span>
          <textarea class="input" name="question" rows="2" maxlength="1200" required placeholder="${L(lang, 'مثال: عرّف الحركة التوافقية البسيطة', 'e.g. define simple harmonic motion')}"></textarea></label>
        <label class="field"><span>${L(lang, 'إجابتك', 'Your answer')}</span>
          <textarea class="input" name="answer" rows="3" maxlength="2000" required></textarea></label>
        <label class="field"><span>${L(lang, 'الإجابة الصح (اختياري)', 'Correct answer (optional)')}</span>
          <input class="input" name="correct" maxlength="800"></label>
        <button class="btn btn--primary btn--sm" type="submit" ${ready ? '' : 'disabled'}>${icon('check')} ${L(lang, 'صحّح', 'Mark it')}</button>
      </form>
      <div class="nx__verdict" id="nxVerdict" hidden></div>
      <p class="nx__hint">${L(lang, 'لو الإجابة غلط، السؤال وإجابتك والإجابة الصح بيتحفظوا في «أخطائي» تلقائيًا.', 'A wrong answer is saved to “My mistakes” with your answer and the right one.')}</p>
    </aside>
  </div>
  <script src="/static/js/nexora.js?v=${config.assetVersion}" defer></script>`;

  return layout(ctx, { title: L(lang, 'Nexora', 'Nexora'), active: 'nexora', body });
}

module.exports = { nexoraPage };
