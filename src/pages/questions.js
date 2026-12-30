'use strict';
const { esc, L, icon, layout, pageHead, badge } = require('../views');

const TYPES = [
  { id: 'mcq', ar: 'اختيار من متعدد', en: 'Multiple choice' },
  { id: 'tf', ar: 'صح / غلط', en: 'True / false' },
  { id: 'fill', ar: 'أكمل', en: 'Fill in' },
  { id: 'essay', ar: 'مقالي', en: 'Essay' },
];
const LEVELS = [
  { id: 'easy', ar: 'سهل', en: 'Easy' },
  { id: 'medium', ar: 'متوسط', en: 'Medium' },
  { id: 'hard', ar: 'صعب', en: 'Hard' },
];
const typeLabel = (id, lang) => { const t = TYPES.find((x) => x.id === id); return t ? L(lang, t.ar, t.en) : id; };
const levelLabel = (id, lang) => { const t = LEVELS.find((x) => x.id === id); return t ? L(lang, t.ar, t.en) : id; };

function optionsOf(q) {
  try { const o = JSON.parse(q.options || '[]'); return Array.isArray(o) ? o : []; } catch (e) { return []; }
}

/* ── student side ─────────────────────────────────────────────────── */
function questionsPage(ctx, { questions, subjects, lessons, subjectId, lessonId, term, termCounts }) {
  const { lang } = ctx;
  const cards = questions.map((q) => {
    const opts = optionsOf(q);
    const body = q.type === 'mcq' || q.type === 'tf'
      ? `<div class="q-opts">${opts.map((o) => `<button class="q-opt" type="button" data-q="${q.id}" data-val="${esc(o)}">${esc(o)}</button>`).join('')}</div>`
      : `<form class="q-fill" data-q="${q.id}"><input class="input" name="answer" placeholder="${L(lang, 'اكتب إجابتك', 'Type your answer')}" required><button class="btn btn--ghost btn--sm">${L(lang, 'تحقق', 'Check')}</button></form>`;
    return `<article class="card q-card" data-q="${q.id}">
      <div class="q-card__meta">
        ${badge(typeLabel(q.type, lang), 'muted')}${badge(levelLabel(q.difficulty, lang), 'brand')}
        ${q.subject_name ? `<span class="tiny">${esc(q.subject_name)}</span>` : ''}${q.lesson_name ? `<span class="tiny">· ${esc(q.lesson_name)}</span>` : ''}
      </div>
      <p class="q-card__prompt">${esc(q.prompt)}</p>
      ${q.image ? `<a class="q-img" href="/static/img/${esc(q.image)}" target="_blank" rel="noopener"><img src="/static/img/${esc(q.image)}" alt="${L(lang, 'صورة السؤال من الكتاب', 'Question picture from the book')}" loading="lazy"></a>` : ''}
      ${body}
      <div class="q-result" hidden></div>
      <div class="q-answer" hidden><strong>${L(lang, 'الإجابة', 'Answer')}:</strong> <span class="q-answer__text"></span><p class="q-expl"></p></div>
    </article>`;
  }).join('');
  const subjectOpts = subjects.map((s) => `<option value="${s.id}" ${Number(subjectId) === Number(s.id) ? 'selected' : ''}>${esc(lang === 'en' ? s.name_en : s.name_ar)}</option>`).join('');
  const lessonOpts = lessons.map((l) => `<option value="${l.id}" ${Number(lessonId) === Number(l.id) ? 'selected' : ''}>${esc(lang === 'en' ? (l.name_en || l.name_ar) : l.name_ar)}</option>`).join('');
  const body = `
  ${pageHead(ctx, L(lang, 'بنك الأسئلة', 'Question bank'), L(lang, 'أسئلة مرتبة بالمادة والدرس، وكل إجابة بتتصحح فورًا. أي غلط بيتسجل في «أخطائي» لوحده.', 'Questions by subject and lesson, checked instantly. Every wrong answer is saved to My Mistakes automatically.'))}
  <div class="term-tabs" role="tablist">
    <a class="term-tab ${!term ? 'is-active' : ''}" href="/questions${subjectId ? '?subject=' + subjectId : ''}">${L(lang, 'الترمين', 'Both terms')}</a>
    <a class="term-tab ${term === 'term1' ? 'is-active' : ''}" href="/questions?${[subjectId ? 'subject=' + subjectId : '', 'term=term1'].filter(Boolean).join('&')}">${L(lang, 'الترم الأول', 'Term 1')}<span>${(termCounts && termCounts.term1) || 0}</span></a>
    <a class="term-tab ${term === 'term2' ? 'is-active' : ''}" href="/questions?${[subjectId ? 'subject=' + subjectId : '', 'term=term2'].filter(Boolean).join('&')}">${L(lang, 'الترم الثاني', 'Term 2')}<span>${(termCounts && termCounts.term2) || 0}</span></a>
  </div>
  <form class="card q-filter" method="get" action="/questions">
    ${term ? `<input type="hidden" name="term" value="${esc(term)}">` : ''}
    <label class="field"><span>${L(lang, 'المادة', 'Subject')}</span><select class="input" name="subject"><option value="">${L(lang, 'كل المواد', 'All subjects')}</option>${subjectOpts}</select></label>
    <label class="field"><span>${L(lang, 'الدرس', 'Lesson')}</span><select class="input" name="lesson"><option value="">${L(lang, 'كل الدروس', 'All lessons')}</option>${lessonOpts}</select></label>
    <button class="btn btn--primary" type="submit">${L(lang, 'اعرض', 'Show')}</button>
  </form>
  ${questions.length ? `<div class="q-list">${cards}</div>` : `<div class="card"><div class="empty">${icon('bank')}<p>${L(lang, 'مفيش أسئلة في الاختيار ده لسه.', 'No questions here yet.')}</p></div></div>`}`;
  return layout(ctx, { title: L(lang, 'بنك الأسئلة', 'Question bank'), active: 'qbank', body });
}

/* ── mistakes ─────────────────────────────────────────────────────── */
function mistakesPage(ctx, rows) {
  const { lang } = ctx;
  const items = rows.map((m) => `<article class="card q-card">
    <div class="q-card__meta">${badge(L(lang, 'غلط', 'Missed'), 'muted')}
      ${m.subject_name ? `<span class="tiny">${esc(m.subject_name)}</span>` : ''}${m.lesson_name ? `<span class="tiny">· ${esc(m.lesson_name)}</span>` : ''}
      <span class="tiny">· ${L(lang, 'مرات الغلط', 'missed')} ${m.times}×</span>
      <span class="tiny">· ${esc(new Date(m.last_at).toLocaleDateString(lang === 'en' ? 'en-GB' : 'ar-EG'))}</span>
    </div>
    <p class="q-card__prompt">${esc(m.prompt)}</p>
    <p class="q-line"><strong>${L(lang, 'إجابتك', 'Your answer')}:</strong> <span class="q-wrong">${esc(m.given || '—')}</span></p>
    <p class="q-line"><strong>${L(lang, 'الصح', 'Correct')}:</strong> <span class="q-right">${esc(m.correct || '—')}</span></p>
    ${m.explanation ? `<p class="q-expl">${esc(m.explanation)}</p>` : ''}
  </article>`).join('');
  const body = `
  ${pageHead(ctx, L(lang, 'أخطائي', 'My mistakes'), L(lang, 'كل سؤال غلطت فيه بيتسجل هنا لوحده، بجوابك والصح والشرح.', 'Every question you got wrong lands here by itself, with your answer, the right one and the explanation.'),
    rows.length ? `<a class="btn btn--primary" href="/exam/mistakes">${icon('exam')}${L(lang, 'امتحان من أخطائي', 'Exam from my mistakes')}</a>` : '')}
  ${rows.length ? `<div class="q-list">${items}</div>` : `<div class="card"><div class="empty">${icon('flag')}<p>${L(lang, 'مفيش أخطاء مسجلة — جرّب تحل أسئلة من بنك الأسئلة.', 'No mistakes saved yet — try some questions from the bank.')}</p><a class="btn btn--ghost" href="/questions">${L(lang, 'بنك الأسئلة', 'Question bank')}</a></div></div>`}`;
  return layout(ctx, { title: L(lang, 'أخطائي', 'My mistakes'), active: 'mistakes', body });
}

function mistakesExamPage(ctx, rows) {
  const { lang } = ctx;
  const items = rows.map((m, i) => {
    const opts = optionsOf(m);
    const input = (opts.length && (m.type === 'mcq' || m.type === 'tf'))
      ? `<div class="q-opts">${opts.map((o) => `<label class="q-radio"><input type="radio" name="q${m.id}" value="${esc(o)}" required><span>${esc(o)}</span></label>`).join('')}</div>`
      : `<input class="input" name="q${m.id}" required placeholder="${L(lang, 'اكتب إجابتك', 'Your answer')}">`;
    return `<article class="card q-card">
      <div class="q-card__meta"><span class="tiny">${i + 1}</span>${badge(L(lang, 'مرات الغلط', 'missed') + ' ' + m.times + '×', 'muted')}</div>
      <p class="q-card__prompt">${esc(m.prompt)}</p>
      ${input}
    </article>`;
  }).join('');
  const body = `
  ${pageHead(ctx, L(lang, 'امتحان من أخطائي', 'Exam from my mistakes'), L(lang, 'الأسئلة اللي غلطت فيها بس. اللي تصلحه بيتشال من القائمة، واللي تغلط فيه تاني بيتسجل.', 'Only the questions you missed. Ones you get right leave the list; ones you miss again are saved.'))}
  <form method="post" action="/exam/mistakes" class="q-list">
    ${items}
    <div class="page-actions"><button class="btn btn--primary" type="submit">${icon('check')}${L(lang, 'سلّم الامتحان', 'Submit')}</button></div>
  </form>`;
  return layout(ctx, { title: L(lang, 'امتحان من أخطائي', 'Exam from my mistakes'), active: 'mistakes', body });
}

function mistakesExamResultPage(ctx, { correct, wrong, total }) {
  const { lang } = ctx;
  const body = `
  ${pageHead(ctx, L(lang, 'نتيجة الامتحان', 'Exam result'), L(lang, 'اتصحح على طول، وأخطاؤك اتحدّثت.', 'Graded right away, and your mistakes are updated.'))}
  <section class="card">
    <div class="stats">
      <div class="stat"><div><div class="stat__value">${correct}/${total}</div><div class="stat__label">${L(lang, 'صح', 'Correct')}</div></div></div>
      <div class="stat"><div><div class="stat__value">${wrong}</div><div class="stat__label">${L(lang, 'لسه محتاج مراجعة', 'Still to review')}</div></div></div>
    </div>
    <div class="page-actions"><a class="btn btn--primary" href="/mistakes">${L(lang, 'أخطائي', 'My mistakes')}</a><a class="btn btn--ghost" href="/questions">${L(lang, 'بنك الأسئلة', 'Question bank')}</a></div>
  </section>`;
  return layout(ctx, { title: L(lang, 'نتيجة الامتحان', 'Exam result'), active: 'mistakes', body });
}

/* ── admin ────────────────────────────────────────────────────────── */
function adminQuestionsPage(ctx, data) {
  const { lang } = ctx;
  const rows = data.questions.map((q) => `<tr>
    <td><strong>${esc(q.prompt.slice(0, 90))}</strong><small>${esc(q.subject_name || '—')}${q.lesson_name ? ' · ' + esc(q.lesson_name) : ''}</small></td>
    <td>${esc(typeLabel(q.type, lang))}</td>
    <td>${esc(levelLabel(q.difficulty, lang))}</td>
    <td dir="ltr" class="tiny">${esc(String(q.answer).slice(0, 40))}</td>
    <td>${q.hidden ? badge(L(lang, 'مخفي', 'Hidden'), 'muted') : badge(L(lang, 'ظاهر', 'Live'), 'brand')}</td>
    <td class="t-actions">
      <form method="post" action="/admin/questions"><input type="hidden" name="action" value="question.toggle"><input type="hidden" name="id" value="${q.id}"><input type="hidden" name="hidden" value="${q.hidden ? '0' : '1'}"><button class="iconbtn">${icon(q.hidden ? 'check' : 'close')}</button></form>
      <form method="post" action="/admin/questions" onsubmit="return confirm('${L(lang, 'حذف السؤال؟', 'Delete this question?')}')"><input type="hidden" name="action" value="question.delete"><input type="hidden" name="id" value="${q.id}"><button class="iconbtn iconbtn--danger">${icon('trash')}</button></form>
    </td>
  </tr>`).join('');
  const body = `
  ${pageHead(ctx, L(lang, 'بنك الأسئلة', 'Question bank'), L(lang, 'ضيف الأسئلة واحدة واحدة أو الصق قائمة كاملة مرة واحدة.', 'Add questions one by one, or paste a whole list at once.'))}
  ${ctx.query.err ? `<div class="alert alert--error">${esc(ctx.query.err)}</div>` : ''}
  ${ctx.query.notice ? `<div class="alert alert--ok">${esc(ctx.query.notice)}</div>` : ''}
  <div class="grid grid--2 grid--wide">
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'سؤال جديد', 'New question')}</h3></div>
      <form method="post" action="/admin/questions" class="form form--grid">
        <input type="hidden" name="action" value="question.create">
        <label class="field"><span>${L(lang, 'المادة', 'Subject')}</span><select class="input" name="subject_id">${data.subjects.map((s) => `<option value="${s.id}">${esc(lang === 'en' ? s.name_en : s.name_ar)}</option>`).join('')}</select></label>
        <label class="field"><span>${L(lang, 'الدرس', 'Lesson')}</span><select class="input" name="lesson_id"><option value="">—</option>${data.lessons.map((l) => `<option value="${l.id}">${esc(lang === 'en' ? (l.name_en || l.name_ar) : l.name_ar)}</option>`).join('')}</select></label>
        <label class="field"><span>${L(lang, 'النوع', 'Type')}</span><select class="input" name="type">${TYPES.map((t) => `<option value="${t.id}">${esc(L(lang, t.ar, t.en))}</option>`).join('')}</select></label>
        <label class="field"><span>${L(lang, 'الصعوبة', 'Difficulty')}</span><select class="input" name="difficulty">${LEVELS.map((t) => `<option value="${t.id}">${esc(L(lang, t.ar, t.en))}</option>`).join('')}</select></label>
        <label class="field field--wide"><span>${L(lang, 'نص السؤال', 'Question')}</span><textarea class="input" name="prompt" rows="3" required></textarea></label>
        <label class="field field--wide"><span>${L(lang, 'الاختيارات (كل اختيار في سطر)', 'Options (one per line)')}</span><textarea class="input" name="options" rows="4" dir="auto"></textarea></label>
        <label class="field field--wide"><span>${L(lang, 'الإجابة الصحيحة', 'Correct answer')}</span><input class="input" name="answer" required dir="auto"></label>
        <label class="field field--wide"><span>${L(lang, 'الشرح (اختياري)', 'Explanation (optional)')}</span><textarea class="input" name="explanation" rows="2" dir="auto"></textarea></label>
        <div class="field field--wide"><button class="btn btn--primary">${icon('plus')}${L(lang, 'أضف السؤال', 'Add question')}</button></div>
      </form>
    </section>
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'استيراد قائمة', 'Import a list')}</h3></div>
      <p class="hint">${L(lang, 'سؤال في كل سطر بالشكل ده: السؤال | اختيار1 ; اختيار2 ; اختيار3 | الإجابة | الشرح. اختياري: ابدأ السطر بـ mcq: أو tf: أو fill: أو essay: لتحديد النوع.', 'One question per line: question | option1 ; option2 ; option3 | answer | explanation. Optional: start the line with mcq:, tf:, fill: or essay:.')}</p>
      <form method="post" action="/admin/questions" class="form">
        <input type="hidden" name="action" value="question.import">
        <label class="field"><span>${L(lang, 'المادة', 'Subject')}</span><select class="input" name="subject_id">${data.subjects.map((s) => `<option value="${s.id}">${esc(lang === 'en' ? s.name_en : s.name_ar)}</option>`).join('')}</select></label>
        <label class="field"><span>${L(lang, 'الدرس (اختياري)', 'Lesson (optional)')}</span><select class="input" name="lesson_id"><option value="">—</option>${data.lessons.map((l) => `<option value="${l.id}">${esc(lang === 'en' ? (l.name_en || l.name_ar) : l.name_ar)}</option>`).join('')}</select></label>
        <label class="field"><span>${L(lang, 'القائمة', 'The list')}</span><textarea class="input" name="bulk" rows="7" dir="auto" placeholder="ما هي وحدة قياس التيار؟ | أمبير ; فولت ; أوم | أمبير | التيار بيقاس بالأمبير."></textarea></label>
        <button class="btn btn--ghost">${icon('upload')}${L(lang, 'استورد', 'Import')}</button>
      </form>
    </section>
  </div>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'الأسئلة', 'Questions')}</h3><span class="tiny">${data.questions.length}</span></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>${L(lang, 'السؤال', 'Question')}</th><th>${L(lang, 'النوع', 'Type')}</th><th>${L(lang, 'الصعوبة', 'Level')}</th><th>${L(lang, 'الإجابة', 'Answer')}</th><th>${L(lang, 'الحالة', 'State')}</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="6"><p class="empty-inline">${L(lang, 'مفيش أسئلة لسه.', 'No questions yet.')}</p></td></tr>`}</tbody></table></div>
  </section>`;
  return layout(ctx, { title: L(lang, 'بنك الأسئلة', 'Question bank'), active: 'admin', body });
}

module.exports = { questionsPage, mistakesPage, mistakesExamPage, mistakesExamResultPage, adminQuestionsPage, optionsOf, TYPES, LEVELS };
