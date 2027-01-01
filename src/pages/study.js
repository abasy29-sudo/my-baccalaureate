'use strict';
const { esc, L, icon, layout, pageHead } = require('../views');

/* ── ذاكر معايا: بومودورو + حضور بسيط + ستريك ───────────────────────── */
function studyPage(ctx, data) {
  const { lang } = ctx;
  const d = data || {};
  const stat = (v, label, cls) => `<div class="bz-st__stat ${cls || ''}"><b>${esc(String(v))}</b><span>${esc(label)}</span></div>`;
  const body = `
  ${pageHead(ctx, L(lang, 'ذاكر معايا', 'Study with me'), L(lang, 'جلسة تركيز بمؤقت، وبتشوف مين بيذاكر معاك دلوقتي.', 'A focus session with a timer, and who is studying with you right now.'))}

  <section class="gz-card bz-st" id="bzStudy">
    <div class="bz-st__timer-wrap">
      <div class="bz-st__ring" id="bzStRing"><b id="bzStClock">25:00</b><span id="bzStPhase">${L(lang, 'جاهز', 'Ready')}</span></div>
      <div class="bz-st__presets">
        <button class="gz-btn gz-btn--ghost bz-st__preset is-active" type="button" data-min="25">25</button>
        <button class="gz-btn gz-btn--ghost bz-st__preset" type="button" data-min="50">50</button>
        <button class="gz-btn gz-btn--ghost bz-st__preset" type="button" data-min="15">15</button>
        <input class="bz-st__custom" id="bzStCustom" type="number" min="5" max="120" placeholder="${L(lang, 'دقيقة', 'min')}" aria-label="${L(lang, 'مدة مخصصة', 'Custom length')}">
      </div>
      <div class="bz-st__actions">
        <button class="gz-btn gz-btn--primary" type="button" id="bzStStart">${L(lang, 'ابدأ جلسة', 'Start session')}</button>
        <button class="gz-btn gz-btn--ghost" type="button" id="bzStPause" hidden>${L(lang, 'وقّف مؤقت', 'Pause')}</button>
        <button class="gz-btn gz-btn--ghost" type="button" id="bzStStop" hidden>${L(lang, 'خلصت', 'Finish')}</button>
      </div>
      <p class="bz-st__hint" id="bzStHint">${L(lang, 'المؤقت بيكمل لو قفلت الصفحة ورجعت — بنحفظ وقت البداية.', 'The timer keeps going if you leave and come back — we save the start time.')}</p>
    </div>

    <div class="bz-st__side">
      <div class="bz-st__stats">
        ${stat(d.today || 0, L(lang, 'جلسات النهاردة', 'sessions today'), 'bz-st__stat--today')}
        ${stat((d.streak || 0) + ' 🔥', L(lang, 'سلسلة أيام', 'day streak'), 'bz-st__stat--streak')}
        ${stat(d.weekHours || 0, L(lang, 'ساعات الأسبوع', 'hours this week'), 'bz-st__stat--week')}
      </div>
      <div class="bz-st__now">
        <h3>${L(lang, 'اللي بذاكر دلوقتي', 'Studying right now')}</h3>
        <div class="bz-st__people" id="bzStPeople"><span class="bz-st__empty">${L(lang, 'لسه مفيش حد — كن أول واحد.', 'Nobody yet — be the first.')}</span></div>
      </div>
    </div>
  </section>
  <div class="bz-dua-grid">
    <section class="gz-card bz-dua">
      <span class="bz-dua__tag">${L(lang, 'قبل ما تذاكر', 'Before you study')}</span>
      <p>اللهم إني أسألك فهم النبيين، وحفظ المرسلين والملائكة المقربين. اللهم اجعل ألسنتنا عامرة بذكرك، إنك على كل شيء قدير، وحسبي الله ونعم الوكيل.</p>
    </section>
    <section class="gz-card bz-dua">
      <span class="bz-dua__tag">${L(lang, 'بعد المذاكرة', 'After studying')}</span>
      <p>اللهم إني أستودعك ما قرأت وما حفظت وما تعلمت، فرده عند حاجتي إليه، إنك على كل شيء قدير، وحسبي الله ونعم الوكيل.</p>
    </section>
    <section class="gz-card bz-dua">
      <span class="bz-dua__tag">${L(lang, 'لتسهيل الحفظ', 'To make memorising easier')}</span>
      <p>اللهم افتح لي أبواب حكمتك، وامنن عليّ بالحفظ والفهم. سبحانك لا علم لنا إلا ما علمتنا، إنك أنت العليم الحكيم. ربّ اشرح لي صدري ويسّر لي أمري، واحلل عقدة من لساني يفقه قولي.</p>
    </section>
  </div>
  <script src="/static/js/study.js?v=${require('../config').config.assetVersion}" defer></script>`;
  return layout(ctx, { title: L(lang, 'ذاكر معايا', 'Study with me'), active: 'study', body });
}

module.exports = { studyPage };
