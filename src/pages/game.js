'use strict';
const { esc, L, icon, layout, pageHead } = require('../views');

/* ── لعبة الأسئلة: ١٠ أسئلة، ٢٠ ثانية للسؤال، نقاط حسب الصعوبة والسرعة ── */
function gamePage(ctx, data) {
  const { lang } = ctx;
  const subjects = Array.isArray(data.subjects) ? data.subjects : [];
  const cards = subjects.map((s) => `
    <button class="gz-card gz-subject bz-gm-subject" type="button" data-slug="${esc(s.slug)}" style="--s-tint:${esc(s.color)}33; --s-ink:${esc(s.color)}">
      <div class="gz-subject__top">
        <span class="gz-subject__icon">${icon(s.icon)}</span>
        <small>${s.count} ${L(lang, 'سؤال', 'questions')}</small>
      </div>
      <div><h4>${esc(L(lang, s.name_ar, s.name_en || s.name_ar))}</h4></div>
    </button>`).join('');

  const body = `
  ${pageHead(ctx, L(lang, 'ذاكر والعب', 'Study & play'), L(lang, '١٠ أسئلة · ٢٠ ثانية للسؤال · نقاط وستريك — أسئلة من بنك أسئلة المنصة.', '10 questions · 20 seconds each · points and streak — from the platform question bank.'))}

  <section class="bz-gm" id="bzGame" data-questions-api="/api/game/questions">
    <div class="bz-gm__stage" id="bzGmStage">
      <div class="bz-gm__setup" id="bzGmSetup">
        <h2>${L(lang, 'اختار المادة وابدأ', 'Pick a subject and start')}</h2>
        <div class="gz-subjects">
          ${cards}
          <button class="gz-card gz-subject bz-gm-subject" type="button" data-slug="all" style="--s-tint:rgba(0,212,255,.3); --s-ink:#9BE9FF">
            <div class="gz-subject__top"><span class="gz-subject__icon">${icon('spark')}</span><small>${L(lang, 'كل المواد', 'All subjects')}</small></div>
            <div><h4>${L(lang, 'خلط كل المواد', 'Mixed')}</h4></div>
          </button>
        </div>
        <p class="bz-gm__best" id="bzGmBest"></p>
      </div>

      <div class="bz-gm__play" id="bzGmPlay" hidden>
        <div class="bz-gm__hud">
          <span class="bz-gm__chip" id="bzGmQNo">1 / 10</span>
          <span class="bz-gm__chip bz-gm__chip--score" id="bzGmScore">0</span>
          <span class="bz-gm__chip bz-gm__chip--streak" id="bzGmStreak">🔥 0</span>
          <span class="bz-gm__timer" id="bzGmTimer"><b>20</b></span>
        </div>
        <div class="bz-gm__prompt" id="bzGmPrompt"></div>
        <div class="bz-gm__options" id="bzGmOptions"></div>
        <p class="bz-gm__feedback" id="bzGmFeedback" hidden></p>
      </div>

      <div class="bz-gm__result" id="bzGmResult" hidden>
        <div class="bz-gm__trophy">🏆</div>
        <h2 id="bzGmResTitle"></h2>
        <div class="bz-gm__stats">
          <div><b id="bzGmResScore">0</b><span>${L(lang, 'نقطة', 'points')}</span></div>
          <div><b id="bzGmResCorrect">0</b><span>${L(lang, 'صح', 'correct')}</span></div>
          <div><b id="bzGmResStreak">0</b><span>${L(lang, 'أطول ستريك', 'best streak')}</span></div>
        </div>
        <div class="bz-gm__actions">
          <button class="gz-btn gz-btn--primary" type="button" id="bzGmAgain">${L(lang, 'العب تاني', 'Play again')}</button>
          <button class="gz-btn gz-btn--ghost" type="button" id="bzGmOther">${L(lang, 'مادة تانية', 'Another subject')}</button>
        </div>
      </div>
    </div>
  </section>
  <script src="/static/js/game.js?v=${require('../config').config.assetVersion}" defer></script>`;
  return layout(ctx, { title: L(lang, 'ذاكر والعب', 'Study & play'), active: 'game', body });
}

module.exports = { gamePage };
