'use strict';
const { esc, L, n, icon, layout, pageHead, progressBar, subjectName, kindLabel, kindIcon, fmtSize, fmtDate, fmtDuration } = require('../views');

function libraryIndex(ctx, subjects) {
  const { lang } = ctx;
  const totalFiles = subjects.reduce((a, s) => a + s.files, 0);
  const totalLessons = subjects.reduce((a, s) => a + s.lessons, 0);
  const body = `
  ${pageHead(ctx, L(lang, 'مكتبة البكالوريا', 'Baccalaureate Library'),
    lang === 'en'
      ? `${n(lang, subjects.length, '', 'subject')} · ${n(lang, totalLessons, '', 'lesson')} · ${n(lang, totalFiles, '', 'file')} — subject → term → unit → lesson → files`
      : `${subjects.length} مواد · ${totalLessons} درس · ${totalFiles} ملف — مادة ← ترم ← وحدة ← درس ← ملفات`,
    ctx.user.role === 'admin' ? `<a class="btn btn--primary" href="/admin/library">${icon('plus')}${L(lang, 'إدارة المكتبة', 'Manage library')}</a>` : '')}
  <div class="grid grid--4">
    ${subjects.map((s) => `
      <a class="subject-card subject-card--lg" href="/library/s/${esc(s.slug)}" style="--sub:${esc(s.color)}">
        <div class="subject-card__top">
          <span class="subject-card__ic">${icon(s.icon)}</span>
          <span class="subject-card__pct">${s.pct}%</span>
        </div>
        <h3>${esc(subjectName(s, lang))}</h3>
        <p class="subject-card__meta">${lang === 'en' ? `${n(lang, s.lessons, '', 'lesson')} · ${n(lang, s.files, '', 'file')} · ${n(lang, s.lectures, '', 'lecture')}` : `${s.lessons} درس · ${s.files} ملف · ${s.lectures} محاضرة`}</p>
        ${progressBar(s.pct, s.color)}
        <span class="subject-card__cta">${L(lang, 'افتح المادة', 'Open subject')} ${icon('arrow')}</span>
      </a>`).join('')}
  </div>
  <section class="card card--note">
    <div class="card__head"><h3>${L(lang, 'إزاي المكتبة مرتبة', 'How the library is organised')}</h3></div>
    <p class="muted">${L(lang, 'كل مادة فيها الترم الأول والثاني. جوه الترم الوحدات أو الفصول، وجوه كل وحدة الدروس، وكل درس فيه ملفاته (شرح، تدريبات، مراجعات، امتحانات، نماذج استرشادية، ملخصات، قوانين) ومحاضراته. الملفات اللي المشرف لسه مرفعهاش مش بتظهر.', 'Each subject has term 1 and term 2. Inside a term are units or chapters, inside those the lessons, and each lesson holds its files (explanations, exercises, reviews, exams, guidance models, summaries, law sheets) and its lectures. Files the admin has not published do not appear.')}</p>
  </section>`;
  return layout(ctx, { title: L(lang, 'المكتبة', 'Library'), active: 'library', body });
}

function subjectPage(ctx, data) {
  const { lang } = ctx;
  const s = data.subject;
  const terms = data.terms.map((term) => `
    <section class="term">
      <h2 class="term__title">${esc(lang === 'en' ? term.name_en : term.name_ar)}</h2>
      ${term.units.length ? term.units.map((unit) => `
        <div class="unit">
          <h3 class="unit__title">${esc(lang === 'en' ? unit.name_en : unit.name_ar)}</h3>
          <div class="lessons">
            ${unit.lessons.length ? unit.lessons.map((lesson, idx) => `
              <a class="lesson-row" href="/library/l/${lesson.id}">
                <span class="lesson-row__no">${esc(String(idx + 1).padStart(2, '0'))}</span>
                <span class="lesson-row__text">
                  <strong>${esc(lang === 'en' ? lesson.name_en : lesson.name_ar)}</strong>
                  <small>${lang === 'en' ? `${n(lang, lesson.files, '', 'file')} · ${n(lang, lesson.lectures, '', 'lecture')}` : `${lesson.files} ملف · ${lesson.lectures} محاضرة`}</small>
                </span>
                ${icon('arrow', 'lesson-row__arrow')}
              </a>`).join('')
              : (unit.lectures && unit.lectures.length ? '' : `<p class="empty-inline">${L(lang, 'الوحدة دي لسه مفيهاش دروس.', 'No lessons in this unit yet.')}</p>`)}
            ${!unit.lessons.length && unit.lectures && unit.lectures.length ? `
            <div class="lessons">
              ${unit.lectures.map((le, idx) => `
                <a class="lesson-row" href="/lectures/${le.id}">
                  <span class="lesson-row__no">${esc(String(idx + 1).padStart(2, '0'))}</span>
                  <span class="lesson-row__text">
                    <strong>${esc(le.title)}</strong>
                    <small>${le.duration_sec ? fmtDuration(le.duration_sec) : L(lang, 'محاضرة', 'Lecture')}${le.teacher_name ? ' · ' + esc(le.teacher_name) : ''}</small>
                  </span>
                  ${icon('play', 'lesson-row__arrow')}
                </a>`).join('')}
            </div>` : ''}
          </div>
        </div>`).join('')
        : `<p class="empty-inline">${L(lang, 'الترم ده لسه فاضي. المشرف بيضيف الوحدات والدروس من لوحة المشرف.', 'This term is empty. The admin adds units and lessons from the admin panel.')}</p>`}
    </section>`).join('');

  const tLink = (t) => `/library/s/${esc(s.slug)}${t ? '?term=' + t : ''}`;
  const termTabs = `<div class="term-tabs" role="tablist">
    <a class="term-tab ${!data.term ? 'is-active' : ''}" href="${tLink('')}">${L(lang, 'الترمين', 'Both terms')}</a>
    <a class="term-tab ${data.term === 'term1' ? 'is-active' : ''}" href="${tLink('term1')}">${L(lang, 'الترم الأول', 'Term 1')}</a>
    <a class="term-tab ${data.term === 'term2' ? 'is-active' : ''}" href="${tLink('term2')}">${L(lang, 'الترم الثاني', 'Term 2')}</a>
  </div>`;
  const body = `
  <nav class="crumbs"><a href="/library">${L(lang, 'المكتبة', 'Library')}</a>${icon('arrow')}<span>${esc(subjectName(s, lang))}</span></nav>
  ${termTabs}
  <section class="subject-hero" style="--sub:${esc(s.color)}">
    <span class="subject-hero__ic">${icon(s.icon)}</span>
    <div>
      <h1>${esc(subjectName(s, lang))}</h1>
      <p>${lang === 'en'
        ? `${n(lang, data.stats.lessons, '', 'lesson')} · ${n(lang, data.stats.files, '', 'file')} · ${n(lang, data.stats.lectures, '', 'lecture')} · ${data.stats.done} completed`
        : `${data.stats.lessons} درس · ${data.stats.files} ملف · ${data.stats.lectures} محاضرة · ${data.stats.done} محاضرة مكتملة`}</p>
    </div>
    <div class="subject-hero__progress">${progressBar(data.stats.pct, s.color)}<small>${data.stats.pct}%</small></div>
  </section>
  ${data.lectures.length ? `
  <section class="section">
    <div class="section__head"><h2>${L(lang, 'محاضرات المادة', 'Lectures in this subject')}</h2><a href="/lectures?subject=${s.slug}">${L(lang, 'الكل', 'All')}</a></div>
    <div class="grid grid--3">${data.lectures.slice(0, 3).map((l) => lectureCard(ctx, l)).join('')}</div>
  </section>` : ''}
  ${terms || `<p class="empty-inline">${L(lang, 'المادة دي لسه فاضية.', 'This subject is still empty.')}</p>`}`;
  return layout(ctx, { title: subjectName(s, lang), active: 'library', body });
}

function lectureCard(ctx, l) {
  const { lang } = ctx;
  const thumb = l.youtube_id
    ? `<img class="thumb__img" src="https://i.ytimg.com/vi/${esc(l.youtube_id)}/mqdefault.jpg" alt="" loading="lazy">`
    : `<span class="thumb__fallback">${icon('play')}</span>`;
  return `<a class="lecture-card" href="/lectures/${l.id}">
    <div class="thumb">${thumb}${l.duration_sec ? `<span class="thumb__time">${fmtDuration(l.duration_sec)}</span>` : ''}${l.completed ? `<span class="thumb__done">${icon('check')}</span>` : ''}</div>
    <div class="lecture-card__body">
      ${l.term ? `<span class="term-pill">${l.term === 'term2' ? L(lang, 'ترم تاني', 'Term 2') : L(lang, 'ترم أول', 'Term 1')}</span>` : ''}
      <h3>${esc(l.title)}</h3>
      <p>${esc(l.subject_name || '')}${l.teacher_name ? ` · ${esc(l.teacher_name)}` : ''}</p>
      ${l.pct ? progressBar(l.pct) : ''}
    </div>
  </a>`;
}

function lessonPage(ctx, data) {
  const { lang } = ctx;
  const { lesson, unit, term, subject, files, lectures } = data;
  const kinds = [...new Set(files.map((f) => f.kind))];
  const fileRow = (f) => `<a class="file-row" href="/library/f/${f.id}">
      <span class="file-row__ic">${icon(kindIcon(f.kind))}</span>
      <span class="file-row__text">
        <strong>${esc(lang === 'en' ? (f.title_en || f.title_ar) : f.title_ar)}</strong>
        <small>${esc(kindLabel(f.kind, lang))} · ${fmtSize(f.size)} · ${fmtDate(f.created_at, lang)}</small>
      </span>
      <span class="file-row__act">${f.allow_download ? icon('download') : icon('lock')}</span>
    </a>`;
  const body = `
  <nav class="crumbs"><a href="/library">${L(lang, 'المكتبة', 'Library')}</a>${icon('arrow')}<a href="/library/s/${esc(subject.slug)}">${esc(subjectName(subject, lang))}</a>${icon('arrow')}<span>${esc(lang === 'en' ? lesson.name_en : lesson.name_ar)}</span></nav>
  <div class="page-head">
    <div>
      <p class="page-eyebrow">${esc(lang === 'en' ? term.name_en : term.name_ar)} · ${esc(lang === 'en' ? unit.name_en : unit.name_ar)}</p>
      <h1 class="page-title">${esc(lang === 'en' ? lesson.name_en : lesson.name_ar)}</h1>
      ${lesson.description ? `<p class="page-sub">${esc(lesson.description)}</p>` : ''}
    </div>
  </div>
  <div class="grid grid--2 grid--wide">
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'ملفات الدرس', 'Lesson files')}</h3><span class="tiny">${lang === 'en' ? n(lang, files.length, '', 'file') : `${files.length} ملف`}</span></div>
      ${files.length ? kinds.map((k) => `<div class="kind-group"><p class="kind-group__label">${esc(kindLabel(k, lang))}</p>${files.filter((f) => f.kind === k).map(fileRow).join('')}</div>`).join('')
        : `<p class="empty-inline">${L(lang, 'لسه مفيش ملفات منشورة للدرس ده.', 'No published files for this lesson yet.')}</p>`}
    </section>
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'محاضرات الدرس', 'Lesson lectures')}</h3></div>
      ${lectures.length ? `<div class="list">${lectures.map((l) => `<a class="list__item" href="/lectures/${l.id}"><span class="list__ic">${icon('play')}</span><span class="list__text"><strong>${esc(l.title)}</strong><small>${esc(l.teacher_name || '')} · ${fmtDuration(l.duration_sec)}</small></span></a>`).join('')}</div>`
        : `<p class="empty-inline">${L(lang, 'مفيش محاضرات مربوطة بالدرس ده.', 'No lectures linked to this lesson.')}</p>`}
      <div class="callout callout--soft">
        <strong>${L(lang, 'ناقص حاجة؟', 'Something missing?')}</strong>
        <p>${L(lang, 'الملفات والمحاضرات بيضيفها المشرف من لوحة التحكم. لو ملف مش موجود، كلّمه.', 'Files and lectures are added by the admin from the admin panel.')}</p>
      </div>
    </section>
  </div>`;
  return layout(ctx, { title: lang === 'en' ? lesson.name_en : lesson.name_ar, active: 'library', body });
}

function filePage(ctx, data) {
  const { lang } = ctx;
  const { file, subject, lesson, lecture } = data;
  const isPdf = file.mime === 'application/pdf';
  const isImage = file.mime.startsWith('image/');
  const title = lang === 'en' ? (file.title_en || file.title_ar) : file.title_ar;
  const viewer = isPdf
    ? `<div class="pdfview" data-src="/files/${file.id}/content">
        <div class="pdfview__bar">
          <button type="button" class="btn btn--ghost" data-act="out" title="${L(lang, 'تصغير', 'Zoom out')}">−</button>
          <span class="pdfview__zoom">100%</span>
          <button type="button" class="btn btn--ghost" data-act="in" title="${L(lang, 'تكبير', 'Zoom in')}">+</button>
          <button type="button" class="btn btn--ghost" data-act="fit">${L(lang, 'ملء العرض', 'Fit width')}</button>
          <span class="pdfview__count"></span>
        </div>
        <div class="pdfview__pages"></div>
      </div>`
    : isImage
      ? `<img class="viewer__img" src="/files/${file.id}/content" alt="${esc(title)}">`
      : `<div class="viewer__none">${icon('pdf')}<p>${L(lang, 'الملف ده مش PDF ولا صورة، تقدر تنزّله.', 'This file is neither PDF nor image. You can download it.')}</p></div>`;
  const body = `
  <nav class="crumbs"><a href="/library">${L(lang, 'المكتبة', 'Library')}</a>${icon('arrow')}${subject ? `<a href="/library/s/${esc(subject.slug)}">${esc(subjectName(subject, lang))}</a>${icon('arrow')}` : ''}${lesson ? `<a href="/library/l/${lesson.id}">${esc(lang === 'en' ? lesson.name_en : lesson.name_ar)}</a>${icon('arrow')}` : ''}<span>${esc(title)}</span></nav>
  <div class="file-head">
    <div class="file-head__main">
      <span class="file-head__ic">${icon(kindIcon(file.kind))}</span>
      <div>
        <h1 class="page-title">${esc(title)}</h1>
        <p class="page-sub">${esc(kindLabel(file.kind, lang))} · ${fmtSize(file.size)} · ${fmtDate(file.created_at, lang)}${lecture ? ` · ${L(lang, 'تابع لمحاضرة', 'from lecture')}: <a href="/lectures/${lecture.id}">${esc(lecture.title)}</a>` : ''}</p>
      </div>
    </div>
    <div class="page-actions">
      ${file.allow_download ? `<a class="btn btn--primary" href="/files/${file.id}/content?download=1">${icon('download')}${L(lang, 'تحميل', 'Download')}</a>` : `<span class="badge badge--muted">${icon('lock')}${L(lang, 'التحميل مقفول', 'Download disabled')}</span>`}
      <a class="btn btn--ghost" href="/files/${file.id}/content" target="_blank" rel="noopener">${icon('external')}${L(lang, 'افتح في صفحة منفصلة', 'Open in a separate page')}</a>
    </div>
  </div>
  <section class="viewer">${viewer}</section>`;
  const scripts = isPdf ? `<script type="module" src="/static/js/pdfview.js?v=${Date.now().toString(36)}"></script>` : '';
  return layout(ctx, { title, active: 'files', body, bodyClass: 'page-body--wide', scripts });
}

/* ── the files section: every published file, grouped under its subject ── */
function filesIndex(ctx, data) {
  const { lang } = ctx;
  const groups = data.groups;
  const total = groups.reduce((a, g) => a + g.files.length, 0);
  const isPlatform = (f) => f.kind === 'note' && String(f.title_ar || '').indexOf('مذكرة المحاضرة') === 0;
  const row = (f) => `<a class="lesson-row" href="/library/f/${f.id}">
      <span class="lesson-row__no">${icon(kindIcon(f.kind))}</span>
      <span class="lesson-row__text">
        <strong>${esc(lang === 'en' ? (f.title_en || f.title_ar) : f.title_ar)}</strong>
        <small>${esc(kindLabel(f.kind, lang))} · ${fmtSize(f.size)} · ${fmtDate(f.created_at, lang)}${f.lecture_title ? ' · ' + esc(f.lecture_title) : ''}</small>
      </span>
      ${icon('arrow', 'lesson-row__arrow')}
    </a>`;
  const body = `
  ${pageHead(ctx, L(lang, 'الملفات', 'Files'),
    lang === 'en' ? `${total} file(s) — grouped by subject` : `${total} ملف — مرتبين تحت كل مادة`,
    ctx.user.role === 'admin' ? `<a class="btn btn--primary" href="/admin/library">${icon('plus')}${L(lang, 'ارفع ملف', 'Upload file')}</a>` : '')}
  ${groups.map((g) => {
    const platform = g.files.filter(isPlatform);
    const teacherFiles = g.files.filter((f) => !isPlatform(f));
    const byTeacher = [];
    teacherFiles.forEach((f) => {
      const key = f.teacher_name || '';
      let bucket = byTeacher.find((b) => b.name === key);
      if (!bucket) { bucket = { name: key, files: [] }; byTeacher.push(bucket); }
      bucket.files.push(f);
    });
    byTeacher.sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1));
    const block = (title, files, note) => `
      <div class="files-block">
        <div class="files-block__head"><strong>${esc(title)}</strong><span class="badge badge--muted">${files.length}</span></div>
        ${files.length ? files.map(row).join('') : `<p class="empty-inline">${esc(note)}</p>`}
      </div>`;
    return `
    <section class="card" id="sub-${esc(g.slug)}">
      <div class="card__head">
        <h3>${esc(subjectName(g, lang))}</h3>
        <span class="badge badge--muted">${g.files.length} ${L(lang, 'ملف', 'files')}</span>
      </div>
      ${block(L(lang, 'مذكرات المنصة', 'Platform notes'), platform, L(lang, 'لسه مفيش مذكرات من المنصة في المادة دي.', 'No platform notes here yet.'))}
      ${byTeacher.length
        ? byTeacher.map((b) => block(b.name || L(lang, 'ملفات المدرسين', 'Teacher files'), b.files, '')).join('')
        : block(L(lang, 'ملفات المدرسين', 'Teacher files'), [], L(lang, 'لسه مفيش ملفات من المدرسين في المادة دي.', 'No teacher files here yet.'))}
    </section>`;
  }).join('')}
  <style>
    .pdfview{border:1px solid var(--line,#243049);border-radius:16px;overflow:hidden;background:#0b1220}
    .pdfview__bar{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--line,#243049);flex-wrap:wrap}
    .pdfview__zoom{min-width:52px;text-align:center;font-variant-numeric:tabular-nums}
    .pdfview__count{opacity:.7;font-size:13px;margin-inline-start:auto}
    .pdfview__pages{max-height:78vh;overflow:auto;padding:12px;display:flex;flex-direction:column;align-items:center;gap:12px;background:#111a2b}
    .pdfview__page{box-shadow:0 6px 24px rgba(0,0,0,.35);background:#fff;line-height:0}
    .pdfview__page canvas{max-width:100%;height:auto}
    .files-block{margin:14px 0 4px}
    .files-block__head{display:flex;align-items:center;gap:8px;margin:0 4px 8px;font-size:15px}
  </style>`;
  return layout(ctx, { title: L(lang, 'الملفات', 'Files'), active: 'files', body });
}

module.exports = { libraryIndex, subjectPage, lessonPage, filePage, filesIndex, lectureCard };
