'use strict';
const { esc, L, icon, layout, pageHead } = require('../views');

/* ── «ذاكر والعب»: جولات أسئلة + تحدي ٦٠ ثانية + تحدي الأخطاء،
      وXP ومستويات وشارات ولوحة صدارة (كله محفوظ على السيرفر). ── */
function gamePage(ctx, data) {
  const { lang } = ctx;
  const subjects = Array.isArray(data.subjects) ? data.subjects : [];
  const prof = data.profile || {};
  const prog = prof.progress || { level: 1, pct: 0, into: 0, span: 250 };
  const earned = new Set((prof.badges || []).map((b) => b.key));
  const allBadges = prof.allBadges || [];

  const groups = data.lessonGroups || [];
  const lessonsOf = (slug) => (groups.find((g) => g.slug === slug) || {}).lessons || [];
  const cards = subjects.map((s) => {
    const n = lessonsOf(s.slug).length;
    return `
    <a class="gz-card gz-subject bz-gm-subject" href="/game?subject=${encodeURIComponent(s.slug)}" style="--s-tint:${esc(s.color)}33; --s-ink:${esc(s.color)}">
      <div class="gz-subject__top">
        <span class="gz-subject__icon">${icon(s.icon)}</span>
        <small>${n ? L(lang, `${n} درس`, `${n} lessons`) : L(lang, `${s.count} سؤال`, `${s.count} questions`)}</small>
      </div>
      <div><h4>${esc(L(lang, s.name_ar, s.name_en || s.name_ar))}</h4></div>
    </a>`;
  }).join('');

  const group = data.group || null;
  const lessonsHtml = group ? group.lessons.map((l) => `
    <a class="gz-card bz-ls-row" href="/game/lesson/${encodeURIComponent(l.id)}">
      <span class="bz-ls-row__ic">${icon('chat')}</span>
      <span class="bz-ls-row__txt">
        <b>${esc(l.title)}</b>
        <small>${esc(l.unit || '')}${l.teacher ? ' · ' + esc(l.teacher) : ''}</small>
      </span>
      <span class="bz-ls-row__tag">${l.questions} ${L(lang, 'سؤال', 'q')}</span>
      <span class="bz-ls-row__go">${icon('next')}</span>
    </a>`).join('') : '';

  const badgeGrid = allBadges.map((b) => `
    <div class="bz-badge ${earned.has(b.key) ? 'is-on' : ''}" data-key="${esc(b.key)}" title="${esc(L(lang, b.hint_ar, b.hint_en || b.hint_ar))}">
      <span class="bz-badge__ic">${icon(b.icon || 'spark')}</span>
      <b>${esc(L(lang, b.ar, b.en))}</b>
      <small>${esc(L(lang, b.hint_ar, b.hint_en || b.hint_ar))}</small>
    </div>`).join('');

  const body = `
  ${pageHead(ctx, L(lang, 'ذاكر والعب', 'Study & play'), L(lang, 'جولات سريعة من بنك أسئلة المنصة: جولة عادية، تحدي ٦٠ ثانية، وتحدي أخطائك — ونقاط ومستويات وشارات ولوحة صدارة.', 'Quick rounds from the platform question bank: normal round, 60-second blitz, and your-mistakes challenge — with XP, levels, badges and a leaderboard.'))}

  <div class="bz-gm-top">
    <section class="gz-card bz-gm-level">
      <div class="bz-gm-level__row">
        <span class="bz-gm-level__badge">${prog.level}</span>
        <div>
          <b>${L(lang, 'مستواك', 'Your level')}</b>
          <small>${Number(prof.xp) || 0} XP · ${L(lang, 'ترتيبك', 'rank')} #${Number(prof.rank) || '—'}</small>
        </div>
      </div>
      <div class="gz-bar"><i style="width:${prog.pct}%"></i></div>
      <small class="tiny">${L(lang, `فاضل ${Math.max(0, (prog.span || 0) - (prog.into || 0))} XP للمستوى ${prog.level + 1}`, `${Math.max(0, (prog.span || 0) - (prog.into || 0))} XP to level ${prog.level + 1}`)}</small>
    </section>
    <section class="gz-card bz-gm-mini">
      <div><b>${Number(prof.games) || 0}</b><span>${L(lang, 'جولة', 'rounds')}</span></div>
      <div><b>${Number(prof.correct) || 0}</b><span>${L(lang, 'إجابة صح', 'correct')}</span></div>
      <div><b>${Number(prof.bestStreak) || 0}</b><span>${L(lang, 'أطول ستريك', 'best streak')}</span></div>
      <div><b>${(prof.badges || []).length}</b><span>${L(lang, 'شارة', 'badges')}</span></div>
    </section>
  </div>

  ${group ? `<section class="gz-card bz-gm-section">
    <div class="gz-head"><h2>${esc(group.name_ar)} — ${L(lang, 'الدروس', 'Lessons')}</h2><a href="/game">${L(lang, 'كل المواد', 'All subjects')}</a></div>
    <p class="tiny">${L(lang, 'كل درس بيبدأ بمحادثة شرح بين سلمى وكريم، وبعدها ١٥ سؤال على نفس الدرس.', 'Each lesson starts with a Salma & Kareem explainer chat, then 15 questions on the same lesson.')}</p>
    <div class="bz-ls__list">${lessonsHtml || `<p class="gz-meta">${L(lang, 'لسه مفيش دروس جاهزة في المادة دي.', 'No lessons ready in this subject yet.')}</p>`}</div>
  </section>` : ''}
  ${data.missing ? `<section class="gz-card bz-gm-section"><div class="gz-head"><h2>${L(lang, 'الدرس مش موجود', 'Lesson not found')}</h2></div><p class="gz-meta">${L(lang, 'الدرس ده مش موجود أو اتشال. ارجع لقائمة الدروس.', 'That lesson does not exist. Back to the lessons list.')}</p><a class="gz-btn gz-btn--ghost" href="/game">${L(lang, 'ذاكر والعب', 'Study & play')}</a></section>` : ''}

  <section class="bz-gm" id="bzGame" data-exam="${esc((data.group && data.group.slug) ? '' : '')}" data-questions-api="/api/game/questions" data-result-api="/api/game/result" data-profile-api="/api/game/profile" data-board-api="/api/game/leaderboard">
    <div class="bz-gm__stage" id="bzGmStage">
      <div class="bz-gm__setup" id="bzGmSetup">
        <div class="bz-gm__modes">
          <button class="gz-btn gz-btn--primary bz-gm-mode" type="button" data-mode="normal">${icon('play')}${L(lang, 'جولة عادية', 'Normal round')}<small>${L(lang, '١٠ أسئلة · ٢٠ ثانية للسؤال', '10 questions · 20s each')}</small></button>
          <button class="gz-btn gz-btn--ghost bz-gm-mode" type="button" data-mode="blitz">${icon('clock')}${L(lang, 'تحدي ٦٠ ثانية', '60-second blitz')}<small>${L(lang, 'أكبر عدد صح في دقيقة', 'as many as you can in a minute')}</small></button>
          <button class="gz-btn gz-btn--ghost bz-gm-mode" type="button" data-mode="mistakes" ${(prof.mistakes || 0) ? '' : 'disabled'}>${icon('flag')}${L(lang, 'تحدي الأخطاء', 'Mistake challenge')}<small>${(prof.mistakes || 0) ? L(lang, `${prof.mistakes} سؤال غلطت فيهم`, `${prof.mistakes} questions you got wrong`) : L(lang, 'لسه مفيش أخطاء', 'no mistakes yet')}</small></button>
        </div>
        <h2>${L(lang, 'اختار المادة', 'Pick a subject')}</h2>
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
        <p class="bz-gm__xp" id="bzGmResXp"></p>
        <div class="bz-gm__newbadges" id="bzGmNewBadges"></div>
        <div class="bz-gm__actions">
          <button class="gz-btn gz-btn--primary" type="button" id="bzGmAgain">${L(lang, 'العب تاني', 'Play again')}</button>
          <button class="gz-btn gz-btn--ghost" type="button" id="bzGmOther">${L(lang, 'مادة تانية', 'Another subject')}</button>
        </div>
      </div>
    </div>
  </section>

  <section class="gz-card bz-gm-section">
    <div class="gz-head"><h2>${L(lang, 'الشارات', 'Badges')}</h2><span class="tiny">${(prof.badges || []).length} / ${allBadges.length}</span></div>
    <div class="bz-badges" id="bzGmBadges">${badgeGrid}</div>
  </section>

  <section class="gz-card bz-gm-section">
    <div class="gz-head"><h2>${L(lang, 'لوحة الصدارة', 'Leaderboard')}</h2><a href="/game">${L(lang, 'تحديث', 'Refresh')}</a></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>#</th><th>${L(lang, 'الطالب', 'Student')}</th><th>XP</th><th>${L(lang, 'المستوى', 'Level')}</th><th>${L(lang, 'جولات', 'Rounds')}</th></tr></thead>
      <tbody id="bzGmBoard"><tr><td colspan="5"><p class="empty-inline">${L(lang, 'بيتحمّل…', 'Loading…')}</p></td></tr></tbody></table></div>
  </section>

  <script src="/static/js/game.js?v=${require('../config').config.assetVersion}" defer></script>`;
  return layout(ctx, { title: L(lang, 'ذاكر والعب', 'Study & play'), active: 'game', body });
}

module.exports = { gamePage };
