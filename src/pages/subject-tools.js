'use strict';
/* صفحات أدوات المادة — الخمس أدوات جوه صفحة كل مادة في المكتبة. */
const { esc, L, icon, layout, pageHead, subjectName, progressBar } = require('../views');
const st = require('../subject-tools');

const META = {
  summary: { ar: 'ملخص سريع', en: 'Quick summary', ic: 'book', arHint: 'المادة كلها في صفحة: الترمات والوحدات والدروس وأكتر الأجزاء اللي فيها أسئلة.', enHint: 'The whole subject in one page: terms, units, lessons and where the questions are.' },
  cards: { ar: 'بطاقات مراجعة', en: 'Flashcards', ic: 'cards', arHint: 'وش البطاقة سؤال، وضهرها الإجابة الصح. من أسئلة المادة نفسها.', enHint: 'Question on the front, correct answer on the back, taken from the subject’s own questions.' },
  practice: { ar: 'أسئلة تدريب', en: 'Practice questions', ic: 'check', arHint: '١٠ أسئلة من المادة، تشوف الإجابة والشرح بعد ما تجاوب.', enHint: '10 questions from the subject, with the answer and explanation revealed after you try.' },
  quiz: { ar: 'امتحان سريع', en: 'Quick exam', ic: 'clock', arHint: '٥ أسئلة في ١٠ دقايق من المادة، وبيتصحح فورًا.', enHint: '5 questions in 10 minutes from the subject, graded straight away.' },
  map: { ar: 'خريطة المادة', en: 'Subject map', ic: 'grid', arHint: 'شكل المادة كله: ترم ← وحدة ← درس، وكل وحدة فيها كام درس وكام محاضرة.', enHint: 'The shape of the subject: term → unit → lesson, with lesson and lecture counts.' },
};

function href(slug, kind) { return `/library/s/${esc(slug)}/tools/${kind}`; }

/* سطر عدد الوحدة: مفيش دروس في المنصة دلوقتي، فبنكتب المحاضرات بدل «٠ درس» */
function unitLine(lang, lessons, lectures) {
  const lec = lang === 'en' ? `${lectures} lecture${lectures === 1 ? '' : 's'}` : `${lectures} محاضرة`;
  if (!lessons) return lec;
  return (lang === 'en' ? `${lessons} lesson${lessons === 1 ? '' : 's'}` : `${lessons} درس`) + ' · ' + lec;
}

/* الكروت اللي بتظهر جوه صفحة المادة */
function grid(ctx, subject) {
  const { lang } = ctx;
  const c = st.counts(subject.id);
  const disabled = { cards: c.questions < 1, practice: c.questions < 3, quiz: c.questions < 5 };
  return `<section class="section" id="subject-tools">
    <div class="section__head"><h2>${L(lang, 'أدوات المادة', 'Subject tools')}</h2>
      <span class="muted">${esc(unitLine(lang, c.lessons, c.lectures))} · ${L(lang, `${c.questions} سؤال`, `${c.questions} questions`)}</span></div>
    <div class="grid grid--3">
      ${st.KINDS.map((kind) => {
        const m = META[kind];
        const off = disabled[kind];
        return `<${off ? 'div' : 'a'} class="card tool-card${off ? ' tool-card--off' : ''}"${off ? '' : ` href="${href(subject.slug, kind)}"`} style="--sub:${esc(subject.color)}">
          <span class="tool-card__ic">${icon(m.ic)}</span>
          <h3>${esc(lang === 'en' ? m.en : m.ar)}</h3>
          <p class="muted">${esc(lang === 'en' ? m.enHint : m.arHint)}</p>
          <span class="tool-card__cta">${off
            ? L(lang, 'لسه محتاج أسئلة في المادة', 'Needs questions in this subject first')
            : L(lang, 'افتح الأداة', 'Open tool')} ${off ? '' : icon('arrow')}</span>
        </${off ? 'div' : 'a'}>`;
      }).join('')}
    </div>
  </section>`;
}

function shell(ctx, subject, kind, inner) {
  const { lang } = ctx;
  const m = META[kind] || META.summary;
  return layout(ctx, {
    title: (lang === 'en' ? m.en : m.ar) + ' — ' + subjectName(subject, lang),
    active: 'library',
    body: `<nav class="crumbs"><a href="/library">${L(lang, 'المكتبة', 'Library')}</a>${icon('arrow')}
      <a href="/library/s/${esc(subject.slug)}">${esc(subjectName(subject, lang))}</a>${icon('arrow')}<span>${esc(lang === 'en' ? m.en : m.ar)}</span></nav>
      ${pageHead(ctx, lang === 'en' ? m.en : m.ar, esc(lang === 'en' ? m.enHint : m.arHint),
        `<a class="btn" href="/library/s/${esc(subject.slug)}">${L(lang, 'رجوع للمادة', 'Back to subject')}</a>`)}
      ${inner}`,
  });
}

function summaryBody(ctx, subject) {
  const { lang } = ctx;
  const o = st.outline(subject.id);
  const c = o.counts;
  if (!c.units && !c.lessons) {
    return `<div class="empty"><p>${L(lang, 'المادة دي لسه مفيهاش وحدات أو دروس.', 'This subject has no units or lessons yet.')}</p></div>`;
  }
  return `
  <div class="grid grid--4" style="margin-bottom:16px">
    ${[['units', L(lang, 'وحدة', 'Units'), c.units], ...(c.lessons ? [['lessons', L(lang, 'درس', 'Lessons'), c.lessons]] : []),
       ['lectures', L(lang, 'محاضرة', 'Lectures'), c.lectures], ['questions', L(lang, 'سؤال', 'Questions'), c.questions]]
      .map(([k, label, v]) => `<div class="card stat-card"><strong>${v}</strong><small>${esc(label)}</small></div>`).join('')}
  </div>
  ${o.tree.map((t) => `
    <section class="card" style="margin-bottom:14px">
      <div class="card__head"><h3>${esc(lang === 'en' ? (t.name_en || t.name_ar) : t.name_ar)}</h3></div>
      ${t.units.length ? t.units.map((u) => `
        <div style="margin:10px 0 14px">
          <strong>${esc(lang === 'en' ? (u.name_en || u.name_ar) : u.name_ar)}</strong>
          <span class="muted"> · ${esc(unitLine(lang, u.lessons.length, u.lectures))}${o.qmap.get(Number(u.id)) ? ` · ${o.qmap.get(Number(u.id))} ${L(lang, 'سؤال', 'questions')}` : ''}</span>
          ${u.lessons.length ? `<ul class="muted" style="margin:6px 0 0;padding-inline-start:20px">
            ${u.lessons.slice(0, 8).map((l) => `<li>${esc(lang === 'en' ? (l.name_en || l.name_ar) : l.name_ar)}</li>`).join('')}
            ${u.lessons.length > 8 ? `<li>${L(lang, `و${u.lessons.length - 8} درس كمان`, `and ${u.lessons.length - 8} more`)}</li>` : ''}
          </ul>` : ''}
        </div>`).join('')
        : `<p class="empty-inline">${L(lang, 'الترم ده لسه فاضي.', 'This term is empty.')}</p>`}
    </section>`).join('')}
  ${o.teachers.length ? `<section class="card"><div class="card__head"><h3>${L(lang, 'المدرسين', 'Teachers')}</h3></div>
    <p class="muted">${o.teachers.map((n) => esc(n)).join(' · ')}</p></section>` : ''}`;
}

function cardsBody(ctx, subject) {
  const { lang } = ctx;
  const rows = st.questionRows(subject.id, 20);
  if (!rows.length) return `<div class="empty"><p>${L(lang, 'مفيش أسئلة في المادة دي لسه.', 'No questions in this subject yet.')}</p></div>`;
  return `<div class="grid grid--3">
    ${rows.map((q, i) => `
      <details class="card tool-flip">
        <summary><span class="tool-flip__no">${String(i + 1).padStart(2, '0')}</span><span>${esc(q.prompt)}</span></summary>
        <div class="tool-flip__back">
          <strong>${L(lang, 'الإجابة', 'Answer')}: ${esc(q.answer)}</strong>
          ${q.explanation ? `<p class="muted">${esc(q.explanation)}</p>` : ''}
        </div>
      </details>`).join('')}
  </div>
  <p class="muted" style="margin-top:12px">${L(lang, 'دوس على أي بطاقة عشان تشوف الإجابة.', 'Tap a card to reveal the answer.')}</p>`;
}

function practiceBody(ctx, subject) {
  const { lang } = ctx;
  const rows = st.questionRows(subject.id, 10);
  if (!rows.length) return `<div class="empty"><p>${L(lang, 'مفيش أسئلة في المادة دي لسه.', 'No questions in this subject yet.')}</p></div>`;
  return `<ol class="practice-list">
    ${rows.map((q) => {
      const opts = st.parseOptions(q.options);
      return `<li class="card" style="margin-bottom:12px">
        <p><strong>${esc(q.prompt)}</strong></p>
        ${opts.length ? `<ul class="muted" style="padding-inline-start:20px">${opts.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}
        <details><summary>${L(lang, 'اعرض الإجابة', 'Show the answer')}</summary>
          <p><strong>${esc(q.answer)}</strong></p>
          ${q.explanation ? `<p class="muted">${esc(q.explanation)}</p>` : ''}
        </details>
      </li>`;
    }).join('')}
  </ol>`;
}

function quizBody(ctx, subject) {
  const { lang } = ctx;
  const c = st.counts(subject.id);
  if (c.questions < 5) return `<div class="empty"><p>${L(lang, 'الامتحان السريع محتاج ٥ أسئلة على الأقل في المادة.', 'The quick exam needs at least 5 questions in the subject.')}</p></div>`;
  return `<section class="card">
    <p>${L(lang, 'امتحان من ٥ أسئلة على المادة، مدته ١٠ دقايق، وبيتصحح أول ما تسلّم.', 'A 5-question exam on the subject, 10 minutes, graded as soon as you submit.')}</p>
    <form method="post" action="/exams/start">
      <input type="hidden" name="source" value="subject">
      <input type="hidden" name="subject_id" value="${subject.id}">
      <input type="hidden" name="count" value="5">
      <input type="hidden" name="minutes" value="10">
      <button class="btn btn--primary" type="submit">${L(lang, 'ابدأ الامتحان', 'Start the exam')}</button>
    </form>
  </section>`;
}

function mapBody(ctx, subject) {
  const { lang } = ctx;
  const tree = st.mapTree(subject.id);
  if (!tree.some((t) => t.units.length)) return `<div class="empty"><p>${L(lang, 'المادة دي لسه مفيهاش وحدات.', 'This subject has no units yet.')}</p></div>`;
  return tree.map((t) => `
    <section class="term">
      <h2 class="term__title">${esc(lang === 'en' ? (t.name_en || t.name_ar) : t.name_ar)}</h2>
      ${t.units.map((u) => `
        <div class="unit">
          <h3 class="unit__title">${esc(lang === 'en' ? (u.name_en || u.name_ar) : u.name_ar)}
            <small class="muted">${esc(unitLine(lang, u.lessons.length, u.lectures))}</small></h3>
          ${u.lessons.length ? `<div class="lessons">${u.lessons.map((l, i) => `
            <a class="lesson-row" href="/library/l/${l.id}">
              <span class="lesson-row__no">${esc(String(i + 1).padStart(2, '0'))}</span>
              <span class="lesson-row__text"><strong>${esc(lang === 'en' ? (l.name_en || l.name_ar) : l.name_ar)}</strong></span>
              ${icon('arrow', 'lesson-row__arrow')}
            </a>`).join('')}</div>` : `<p class="empty-inline">${L(lang, 'الوحدة دي فيها محاضرات بس.', 'This unit only has lectures.')}</p>`}
        </div>`).join('')}
    </section>`).join('');
}

function toolPage(ctx, subject, kind) {
  const { lang } = ctx;
  const k = st.KINDS.indexOf(kind) !== -1 ? kind : 'summary';
  const body = k === 'summary' ? summaryBody(ctx, subject)
    : k === 'cards' ? cardsBody(ctx, subject)
    : k === 'practice' ? practiceBody(ctx, subject)
    : k === 'quiz' ? quizBody(ctx, subject)
    : mapBody(ctx, subject);
  return shell(ctx, subject, k, body);
}

module.exports = { grid, toolPage, META };
