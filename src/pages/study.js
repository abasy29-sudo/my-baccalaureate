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
        ${stat((d.todayMinutes || 0) + ' د', L(lang, 'دقايق النهاردة', 'minutes today'), 'bz-st__stat--todaym')}
        ${stat(d.streak || 0, L(lang, 'سلسلة أيام', 'day streak'), 'bz-st__stat--streak')}
        ${stat(d.weekHours || 0, L(lang, 'ساعات الأسبوع', 'hours this week'), 'bz-st__stat--week')}
        ${stat(d.totalHours || 0, L(lang, 'إجمالي الساعات', 'total hours'), 'bz-st__stat--total')}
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
  <div class="bz-st__grid2">
    <section class="gz-card bz-st__week">
      <div class="gz-head"><h2>${L(lang, 'آخر ٧ أيام', 'Last 7 days')}</h2><span class="tiny">${L(lang, 'بالدقايق', 'in minutes')}</span></div>
      <div class="bz-st__bars">
        ${(d.week || []).map((w) => {
          const max = Math.max(30, ...(d.week || []).map((x) => x.minutes || 0));
          const h = Math.round(((w.minutes || 0) / max) * 100);
          return `<div class="bz-st__bar" title="${w.minutes} ${L(lang, 'دقيقة', 'min')}">
            <span class="bz-st__bar-fill" style="height:${Math.max(4, h)}%"></span>
            <small>${esc(L(lang, w.ar, w.en))}</small>
            <b>${w.minutes || 0}</b>
          </div>`;
        }).join('')}
      </div>
    </section>
    <section class="gz-card bz-st__recent">
      <div class="gz-head"><h2>${L(lang, 'آخر الجلسات', 'Recent sessions')}</h2></div>
      <div class="gz-tasks" id="bzStRecent">
        ${(d.recent || []).length ? (d.recent || []).map((r) => `<div class="gz-task"><span class="gz-check" style="border:0;background:rgba(255,255,255,.08);color:var(--gz-accent)">${icon('clock')}</span><span class="gz-task__title">${r.minutes} ${L(lang, 'دقيقة مذاكرة', 'min studied')}</span><span class="gz-task__tag">${esc(String(r.ended_at || '').slice(0, 16).replace('T', ' '))}</span></div>`).join('')
          : `<p class="gz-meta">${L(lang, 'لسه مفيش جلسات محفوظة.', 'No saved sessions yet.')}</p>`}
      </div>
    </section>
  </div>
  <script src="/static/js/study.js?v=${require('../config').config.assetVersion}" defer></script>`;
  return layout(ctx, { title: L(lang, 'ذاكر معايا', 'Study with me'), active: 'study', body });
}

module.exports = { studyPage };
