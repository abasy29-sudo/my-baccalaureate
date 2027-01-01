'use strict';
const { esc, L, n, icon, layout, pageHead, progressBar, badge, subjectName, fmtDuration, fmtDate, fmtRelative, kindLabel, kindIcon, countdownCard } = require('../views');
const { motivationCard } = require('./motivations');
const { config } = require('../config');

function gzBar(pct) {
  const v = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  return `<div class="gz-bar"><i style="width:${v}%"></i></div>`;
}

function preStudyCard(lang) {
  return `<section class="gz-card gz-card--lift" style="display:flex;gap:18px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:18px 20px">
    <div style="flex:1;min-width:240px">
      <span class="gz-kicker">${L(lang, 'قبل ما تذاكر', 'Before you study')}</span>
      <p style="margin:8px 0 0;line-height:1.95;font-size:14px">اللهم إني أسألك فهم النبيين، وحفظ المرسلين والملائكة المقربين. اللهم اجعل ألسنتنا عامرة بذكرك، إنك على كل شيء قدير، وحسبي الله ونعم الوكيل.</p>
    </div>
    <a class="gz-btn gz-btn--primary" href="/study">${icon('clock')}${L(lang, 'ذاكر معايا', 'Study with me')}</a>
  </section>`;
}

function gzSubjectCards(ctx, subjects) {
  const { lang } = ctx;
  return subjects.map((s) => `
    <a class="gz-card gz-subject" href="/library/s/${esc(s.slug)}" style="--s-tint:${esc(s.color)}33; --s-ink:${esc(s.color)}">
      <div class="gz-subject__top">
        <span class="gz-subject__icon">${icon(s.icon)}</span>
        <small>${(() => {
          const lec = Number(s.lectures) || 0;
          const fil = Number(s.files) || 0;
          if (lec > 0) return lang === 'en' ? `${lec} lecture${lec === 1 ? '' : 's'}` : `${lec} محاضرة`;
          if (fil > 0) return lang === 'en' ? `${fil} file${fil === 1 ? '' : 's'}` : `${fil} ملف`;
          return lang === 'en' ? 'Coming soon' : 'قريبًا';
        })()}</small>
      </div>
      <div>
        <h4>${esc(subjectName(s, lang))}</h4>
        ${gzBar(s.pct)}
      </div>
    </a>`).join('');
}

function gzRow(ctx, href, iconName, title, meta, trailing) {
  return `<a class="gz-task" href="${href}" style="text-decoration:none;color:inherit">
    <span class="gz-check" style="border:0;background:rgba(255,255,255,.08);color:var(--gz-accent)">${icon(iconName)}</span>
    <span class="gz-task__title">${esc(title)}</span>
    <span class="gz-task__tag">${meta}</span>
    ${trailing ? `<span class="gz-task__tag">${trailing}</span>` : ''}
  </a>`;
}

function homePage(ctx, data) {
  const { lang } = ctx;
  const hour = new Date().getHours();
  const greet = hour < 12 ? L(lang, 'صباح الخير', 'Good morning') : L(lang, 'مساء الخير', 'Good evening');
  const last = data.lastLecture;
  const quick = [
    { href: '/nexora', icon: 'spark', ar: 'Bac AI', en: 'Bac AI' },
    { href: '/audio', icon: 'audio', ar: 'المكتبة الصوتية', en: 'Audio library' },
    { href: '/notebook', icon: 'pen', ar: 'الدفتر', en: 'Notebook' },
    { href: '/interactive', icon: 'spark', ar: 'مراجعات تفاعلية', en: 'Interactive reviews' },
    { href: '/lecture-exams', icon: 'exam', ar: 'امتحانات المحاضرات', en: 'Lecture exams' },
    { href: '/game', icon: 'spark', ar: 'ذاكر والعب', en: 'Study & play' },
    { href: '/study', icon: 'clock', ar: 'ذاكر معايا', en: 'Study with me' },
    { href: '/files', icon: 'pdf', ar: 'الملفات', en: 'Files' },
  ];
  if (config.telegramBotsEnabled) quick.splice(2, 0, { href: '/telegram-bots', icon: 'spark', ar: 'بوتاتنا على تليجرام', en: 'Our Telegram bots' });
  const chips = (data.subjects || []).slice(0, 3).map((s, i) => {
    const pos = ['a', 'b', 'c'][i];
    return `<span class="gz-chip-float gz-chip-float--${pos}" style="font-size:10px;padding:6px 10px">${esc(subjectName(s, lang))}</span>`;
  }).join('');

  const body = `
  <div class="gz-top-grid">
    <section class="gz-stats">
      <article class="gz-card gz-card--lift gz-stat">
        <div class="gz-stat__top"><span class="gz-stat__label">${L(lang, 'محاضرات مكتملة', 'Lectures done')}</span>
          <span class="gz-stat__icon">${icon('play')}</span></div>
        <div class="gz-stat__value">${data.stats.lecturesDone}<small>/ ${data.stats.lecturesTotal}</small></div>
      </article>
      <article class="gz-card gz-card--lift gz-stat">
        <div class="gz-stat__top"><span class="gz-stat__label">${L(lang, 'وقت المشاهدة', 'Watch time')}</span>
          <span class="gz-stat__icon">${icon('clock')}</span></div>
        <div class="gz-stat__value">${esc(data.stats.watchLabel)}</div>
      </article>
      <article class="gz-card gz-card--lift gz-stat">
        <div class="gz-stat__top"><span class="gz-stat__label">${L(lang, 'ملفات المكتبة', 'Library files')}</span>
          <span class="gz-stat__icon">${icon('pdf')}</span></div>
        <div class="gz-stat__value">${data.stats.files}</div>
      </article>
      <article class="gz-card gz-card--lift gz-stat">
        <div class="gz-stat__top"><span class="gz-stat__label">${L(lang, 'امتحانات متاحة', 'Exams')}</span>
          <span class="gz-stat__icon">${icon('exam')}</span></div>
        <div class="gz-stat__value">${data.stats.exams || 0}</div>
      </article>
    </section>

    <section class="gz-card gz-hero gz-fade">
      <div>
        <span class="gz-kicker">${L(lang, 'منصتك الدراسية', 'Your study space')}</span>
        <h1>${greet} يا ${esc(ctx.user.name.split(' ')[0])}، <b>${L(lang, 'نكمّل من حيث وقفت؟', 'shall we pick up where you left off?')}</b></h1>
        <p>${last
          ? L(lang, `آخر محاضرة: «${esc(last.title)}»${last.subject_name ? ' — ' + esc(last.subject_name) : ''}.`, `Last lecture: “${esc(last.title)}”.`)
          : L(lang, 'ابدأ بأول محاضرة أو افتح مكتبة البكالوريا.', 'Start with a lecture, or open the library.')}</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          ${last
            ? `<a class="gz-btn gz-btn--primary" href="/lectures/${last.id}">${icon('play')}${L(lang, 'متابعة المذاكرة', 'Continue studying')}</a>`
            : `<a class="gz-btn gz-btn--primary" href="/library">${icon('library')}${L(lang, 'مكتبة البكالوريا', 'Library')}</a>`}
          <a class="gz-btn gz-btn--ghost" href="/lectures">${L(lang, 'كل المحاضرات', 'All lectures')}</a>
        </div>
      </div>
      <div class="gz-hero__stage">
        <div class="gz-student">
          <span class="gz-student__crown">👑</span>
          <div class="gz-student__ava">${esc(ctx.user.name.charAt(0))}</div>
          <div class="gz-student__name">${esc(ctx.user.name)}</div>
          <div class="gz-student__meta">${L(lang, 'طالب', 'Student')} · 2027</div>
        </div>
        <div class="gz-books"><i></i><i></i><i></i></div>
        ${chips}
      </div>
    </section>
  </div>

  ${countdownCard(ctx)}

  ${last ? `
  <section class="gz-card gz-continue">
    <div class="gz-cover">${icon('play')}</div>
    <div>
      <div class="gz-meta">${esc(last.subject_name || '')}${last.teacher_name ? ' · ' + esc(last.teacher_name) : ''}</div>
      <h3>${esc(last.title)}</h3>
      ${gzBar(last.pct)}
      <div class="gz-meta" style="margin-top:6px">${L(lang, 'تمت مشاهدة', 'Watched')} ${Math.round(Number(last.pct) || 0)}%</div>
    </div>
    <a class="gz-btn gz-btn--primary" href="/lectures/${last.id}">${L(lang, 'استكمال', 'Continue')}</a>
  </section>` : ''}

  ${preStudyCard(lang)}

  ${motivationCard(ctx, data.today || '')}

  <section>
    <div class="gz-head"><h2>${L(lang, 'تقدمك في المواد', 'Progress by subject')}</h2><a href="/library">${L(lang, 'المكتبة', 'Library')}</a></div>
    <div class="gz-subjects">${gzSubjectCards(ctx, data.subjects)}</div>
  </section>

  <div class="gz-grid-2">
    <section class="gz-card gz-card__pad">
      <div class="gz-head"><h2>${L(lang, 'أحدث الملفات', 'Latest files')}</h2><a href="/library">${L(lang, 'الكل', 'All')}</a></div>
      <div class="gz-tasks">
        ${data.newFiles.length ? data.newFiles.map((f) => gzRow(ctx, `/library/f/${f.id}`, kindIcon(f.kind), lang === 'en' ? (f.title_en || f.title_ar) : f.title_ar, esc(f.subject_name || ''), `<span class="tiny">${fmtRelative(f.created_at, lang)}</span>`)).join('')
          : `<p class="gz-meta">${L(lang, 'لسه مفيش ملفات منشورة.', 'No published files yet.')}</p>`}
      </div>
    </section>
    <section class="gz-card gz-card__pad">
      <div class="gz-head"><h2>${L(lang, 'أحدث المحاضرات', 'Latest lectures')}</h2><a href="/lectures">${L(lang, 'الكل', 'All')}</a></div>
      <div class="gz-tasks">
        ${data.newLectures.length ? data.newLectures.map((l) => gzRow(ctx, `/lectures/${l.id}`, 'play', l.title, esc([l.subject_name, l.teacher_name].filter(Boolean).join(' · ')), `<span class="tiny">${fmtRelative(l.created_at, lang)}</span>`)).join('')
          : `<p class="gz-meta">${L(lang, 'لسه مفيش محاضرات منشورة.', 'No published lectures yet.')}</p>`}
      </div>
    </section>
  </div>

  <div class="gz-grid-2">
    <section class="gz-card gz-card__pad">
      <div class="gz-head"><h2>${L(lang, 'آخر ملزمة فتحتها', 'Last file you opened')}</h2></div>
      ${data.lastFile ? gzRow(ctx, `/library/f/${data.lastFile.id}`, kindIcon(data.lastFile.kind), lang === 'en' ? (data.lastFile.title_en || data.lastFile.title_ar) : data.lastFile.title_ar, fmtRelative(data.lastFile.opened_at, lang), `<span class="gz-btn gz-btn--ghost" style="height:28px;padding:0 10px;font-size:11px">${L(lang, 'افتح', 'Open')}</span>`)
        : `<p class="gz-meta">${L(lang, 'لسه مفتحتش أي ملف.', 'No file opened yet.')}</p>`}
      <div class="gz-head" style="margin-top:16px"><h2>${L(lang, 'الإشعارات', 'Notifications')}</h2><a href="/notifications">${L(lang, 'الكل', 'All')}</a></div>
      <div class="gz-tasks">
        ${data.notifications.length ? data.notifications.map((x) => `<div class="gz-task"><span class="gz-check" style="border:0;background:rgba(255,255,255,.08);color:var(--gz-accent)">${icon('bell')}</span><span class="gz-task__title">${esc(x.title)}</span><span class="gz-task__tag">${fmtRelative(x.created_at, lang)}</span></div>`).join('')
          : `<p class="gz-meta">${L(lang, 'مفيش إشعارات جديدة.', 'No new notifications.')}</p>`}
      </div>
    </section>
    <section class="gz-card gz-card__pad">
      <div class="gz-head"><h2>${L(lang, 'اختصارات سريعة', 'Quick access')}</h2></div>
      <div class="gz-shortcuts">
        ${quick.map((q) => `<a class="gz-short${q.href === '/nexora' ? ' gz-short--ai' : ''}" href="${q.href}">${icon(q.icon)}<span>${L(lang, q.ar, q.en)}</span></a>`).join('')}
      </div>
    </section>
  </div>`;
  return layout(ctx, { title: L(lang, 'الرئيسية', 'Home'), active: 'home', body, glass: true });
}

module.exports = { homePage };
