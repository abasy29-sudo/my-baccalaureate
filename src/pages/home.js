'use strict';
const { esc, L, n, icon, layout, pageHead, progressBar, badge, subjectName, fmtDuration, fmtDate, fmtRelative, kindLabel, kindIcon, countdownCard } = require('../views');
const { motivationCard } = require('./motivations');

function heroCard(ctx, data) {
  const { lang } = ctx;
  const hour = new Date().getHours();
  const greet = hour < 12 ? L(lang, 'صباح الخير', 'Good morning') : hour < 18 ? L(lang, 'مساء الخير', 'Good afternoon') : L(lang, 'مساء الخير', 'Good evening');
  const date = new Date().toLocaleDateString(lang === 'en' ? 'en-GB' : 'ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
  const last = data.lastLecture;
  return `<section class="hero">
    <div class="hero__text">
      <p class="hero__eyebrow">${esc(date)}</p>
      <h2 class="hero__title">${greet}، ${esc(ctx.user.name.split(' ')[0])}</h2>
      <p class="hero__sub">${last
        ? L(lang, 'آخر محاضرة كنت واقف عندها مستنياك.', 'Your last lecture is waiting for you.')
        : L(lang, 'ابدأ بأول محاضرة أو افتح مكتبة البكالوريا.', 'Start with a lecture, or open the library.')}</p>
      <div class="hero__actions">
        ${last
          ? `<a class="btn btn--primary" href="/lectures/${last.id}">${icon('play')}${L(lang, 'استكمال المشاهدة', 'Continue watching')}</a>`
          : `<a class="btn btn--primary" href="/library">${icon('library')}${L(lang, 'مكتبة البكالوريا', 'Baccalaureate Library')}</a>`}
        <a class="btn btn--ghost" href="/lectures">${L(lang, 'كل المحاضرات', 'All lectures')}</a>
      </div>
    </div>
    <div class="hero__panel">
      ${last ? `
        <p class="mini-label">${L(lang, 'آخر محاضرة', 'Last lecture')}</p>
        <h3 class="hero__lecture">${esc(last.title)}</h3>
        <p class="hero__meta">${esc(last.subject_name || '')} · ${esc(last.teacher_name || '')}</p>
        ${progressBar(last.pct)}
        <p class="hero__meta" dir="ltr" style="text-align:start">${fmtDuration(last.position_sec)} / ${fmtDuration(last.duration_sec)}</p>
      ` : `<p class="mini-label">${L(lang, 'لسه مفتحتش محاضرة', 'No lecture yet')}</p>
      <h3 class="hero__lecture">${L(lang, 'المكتبة جاهزة', 'The library is ready')}</h3>
      <p class="hero__meta">${L(lang, 'اختار مادة وابدأ.', 'Pick a subject and start.')}</p>`}
    </div>
  </section>`;
}

function statCard(iconName, value, label) {
  return `<div class="stat"><span class="stat__ic">${icon(iconName)}</span><div><div class="stat__value">${esc(value)}</div><div class="stat__label">${esc(label)}</div></div></div>`;
}

function subjectCards(ctx, subjects) {
  const { lang } = ctx;
  return subjects.map((s) => `
    <a class="subject-card" href="/library/s/${esc(s.slug)}" style="--sub:${esc(s.color)}">
      <div class="subject-card__top">
        <span class="subject-card__ic">${icon(s.icon)}</span>
        <span class="subject-card__pct">${s.pct}%</span>
      </div>
      <h3>${esc(subjectName(s, lang))}</h3>
      <p class="subject-card__meta">${lang === 'en' ? `${n(lang, s.lessons, '', 'lesson')} · ${n(lang, s.files, '', 'file')}` : `${s.lessons} درس · ${s.files} ملف`}</p>
      ${progressBar(s.pct, s.color)}
    </a>`).join('');
}

function listRow(ctx, href, iconName, title, meta, trailing) {
  return `<a class="list__item" href="${href}">
    <span class="list__ic">${icon(iconName)}</span>
    <span class="list__text"><strong>${esc(title)}</strong><small>${esc(meta)}</small></span>
    ${trailing ? `<span class="list__trail">${trailing}</span>` : ''}
  </a>`;
}

function homePage(ctx, data) {
  const { lang } = ctx;
  const quick = [
    { href: '/library', icon: 'library', ar: 'المكتبة', en: 'Library' },
    { href: '/lectures', icon: 'play', ar: 'المحاضرات', en: 'Lectures' },
    { href: '/settings', icon: 'gear', ar: 'الإعدادات', en: 'Settings' },
    { href: ctx.user.role === 'admin' ? '/admin' : '/status', icon: ctx.user.role === 'admin' ? 'shield' : 'eye', ar: ctx.user.role === 'admin' ? 'لوحة المشرف' : 'حالة الموقع', en: ctx.user.role === 'admin' ? 'Admin panel' : 'Site status' },
  ];

  const body = `
  ${heroCard(ctx, data)}
  ${countdownCard(ctx)}
  ${motivationCard(ctx, data.today || '')}
  <div class="stats">
    ${statCard('play', `${data.stats.lecturesDone}/${data.stats.lecturesTotal}`, L(lang, 'محاضرات مكتملة', 'Lectures completed'))}
    ${statCard('clock', data.stats.watchLabel, L(lang, 'وقت مشاهدة', 'Watch time'))}
    ${statCard('pdf', data.stats.files, L(lang, 'ملف في المكتبة', 'Files in library'))}
    ${statCard('library', data.stats.lessons, L(lang, 'درس متاح', 'Lessons available'))}
  </div>

  <section class="section">
    <div class="section__head"><h2>${L(lang, 'تقدمك في المواد', 'Progress by subject')}</h2><a href="/library">${L(lang, 'المكتبة', 'Library')}</a></div>
    <div class="grid grid--4">${subjectCards(ctx, data.subjects)}</div>
  </section>

  <div class="grid grid--2">
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'أحدث الملفات', 'Latest files')}</h3><a href="/library">${L(lang, 'الكل', 'All')}</a></div>
      <div class="list">
        ${data.newFiles.length ? data.newFiles.map((f) => listRow(ctx, `/library/f/${f.id}`, kindIcon(f.kind), lang === 'en' ? (f.title_en || f.title_ar) : f.title_ar, `${kindLabel(f.kind, lang)} · ${f.subject_name || ''}`, `<span class="tiny">${fmtRelative(f.created_at, lang)}</span>`)).join('')
          : `<p class="empty-inline">${L(lang, 'لسه مفيش ملفات منشورة.', 'No published files yet.')}</p>`}
      </div>
    </section>
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'أحدث المحاضرات', 'Latest lectures')}</h3><a href="/lectures">${L(lang, 'الكل', 'All')}</a></div>
      <div class="list">
        ${data.newLectures.length ? data.newLectures.map((l) => listRow(ctx, `/lectures/${l.id}`, 'play', l.title, `${l.subject_name || ''} · ${fmtDuration(l.duration_sec)}`, `<span class="tiny">${fmtRelative(l.created_at, lang)}</span>`)).join('')
          : `<p class="empty-inline">${L(lang, 'لسه مفيش محاضرات منشورة.', 'No published lectures yet.')}</p>`}
      </div>
    </section>
  </div>

  <div class="grid grid--2">
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'آخر ملزمة فتحتها', 'Last file you opened')}</h3></div>
      ${data.lastFile ? listRow(ctx, `/library/f/${data.lastFile.id}`, kindIcon(data.lastFile.kind), lang === 'en' ? (data.lastFile.title_en || data.lastFile.title_ar) : data.lastFile.title_ar, `${kindLabel(data.lastFile.kind, lang)} · ${fmtRelative(data.lastFile.opened_at, lang)}`, `<span class="btn btn--sm btn--ghost">${L(lang, 'افتح', 'Open')}</span>`)
        : `<p class="empty-inline">${L(lang, 'لسه مفتحتش أي ملف. كل ملف تفتحه هيظهر هنا.', 'No file opened yet. Whatever you open shows up here.')}</p>`}
      <div class="card__head card__head--sub"><h3>${L(lang, 'الإشعارات', 'Notifications')}</h3><a href="/notifications">${L(lang, 'الكل', 'All')}</a></div>
      <div class="list">
        ${data.notifications.length ? data.notifications.map((n) => `<div class="list__item list__item--static"><span class="list__ic">${icon('bell')}</span><span class="list__text"><strong>${esc(n.title)}</strong><small>${esc(n.body || '')} · ${fmtRelative(n.created_at, lang)}</small></span></div>`).join('')
          : `<p class="empty-inline">${L(lang, 'مفيش إشعارات جديدة.', 'No new notifications.')}</p>`}
      </div>
    </section>
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'وصول سريع', 'Quick access')}</h3></div>
      <div class="quick">
        ${quick.map((q) => `<a class="quick__item" href="${q.href}"><span class="quick__ic">${icon(q.icon)}</span><span>${L(lang, q.ar, q.en)}</span></a>`).join('')}
      </div>
      <div class="callout">
        <strong>${L(lang, 'المراحل الجاية', 'Later phases')}</strong>
        <p>${L(lang, 'قارئ PDF، كشكول الملاحظات، Nexora AI، الامتحانات والمجتمع — كلها متخططة ولسه مش مبنية. تقدر تشوف حالة كل قسم من', 'PDF reader, notebook, Nexora AI, exams and community are planned but not built yet. See the state of every section in')} <a href="/status">${L(lang, 'صفحة الحالة', 'the status page')}</a>.</p>
      </div>
    </section>
  </div>`;
  return layout(ctx, { title: L(lang, 'الرئيسية', 'Home'), active: 'home', body });
}

module.exports = { homePage };
