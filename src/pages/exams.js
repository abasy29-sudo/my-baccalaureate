'use strict';
const { esc, L, icon, layout, pageHead, badge } = require('../views');

const SOURCES = [
  { id: 'subject', ar: 'من مادة كاملة', en: 'A whole subject' },
  { id: 'lesson', ar: 'من درس معيّن', en: 'One lesson' },
  { id: 'mistakes', ar: 'من أخطائي', en: 'My mistakes' },
  { id: 'weak', ar: 'من نقاط ضعفي', en: 'My weak points' },
];

function examsPage(ctx, { attempts, subjects, lessons, counts, redoCount, models }) {
  const { lang } = ctx;
  const rows = attempts.map((a) => `<a class="list__item" href="/exam/${a.id}/result">
    <span class="list__ic">${icon('exam')}</span>
    <span class="list__text"><strong>${esc(a.title)}</strong>
      <small>${esc(new Date(a.submitted_at || a.started_at).toLocaleString(lang === 'en' ? 'en-GB' : 'ar-EG'))} · ${a.status === 'done' ? `${Math.round(a.score)}/${a.total}` : L(lang, 'لسه مفتوح', 'still open')}</small></span>
    ${a.status === 'done' ? badge(`${Math.round((a.score / Math.max(1, a.total)) * 100)}%`, a.score / Math.max(1, a.total) >= 0.5 ? 'brand' : 'muted') : badge(L(lang, 'مفتوح', 'Open'), 'muted')}
  </a>`).join('');
  const subjectOpts = subjects.map((s) => `<option value="${s.id}">${esc(lang === 'en' ? s.name_en : s.name_ar)}</option>`).join('');
  const lessonOpts = lessons.map((l) => `<option value="${l.id}">${esc(lang === 'en' ? (l.name_en || l.name_ar) : l.name_ar)}</option>`).join('');
  const quick = `
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'ابدأ بسرعة', 'Quick start')}</h3></div>
    <div class="grid grid--3">
      <form method="post" action="/exams/quick">
        <input type="hidden" name="mode" value="random">
        <button class="btn btn--primary" type="submit" style="width:100%">${icon('spark')}${L(lang, 'امتحان عشوائي', 'Random exam')}</button>
        <p class="hint">${L(lang, '١٠ أسئلة من كل المواد — ١٥ دقيقة', '10 questions from all subjects — 15 minutes')}</p>
      </form>
      <form method="post" action="/exams/quick">
        <input type="hidden" name="mode" value="redo">
        <button class="btn btn--ghost" type="submit" style="width:100%" ${redoCount ? '' : 'disabled'}>${icon('exam')}${L(lang, 'إعادة الغلط', 'Retry my mistakes')}</button>
        <p class="hint">${redoCount
          ? L(lang, `${redoCount} سؤال غلطت فيهم في آخر امتحان`, `${redoCount} wrong answer(s) in your last exam`)
          : L(lang, 'لسه مفيش امتحان خلصته', 'No finished exam yet')}</p>
      </form>
      <form method="post" action="/exams/quick">
        <input type="hidden" name="mode" value="model">
        <button class="btn btn--ghost" type="submit" style="width:100%">${icon('play')}${L(lang, 'نموذج شامل', 'Full model exam')}</button>
        <p class="hint">${L(lang, '٢٠ سؤال من كل المواد — ٣٠ دقيقة', '20 questions from all subjects — 30 minutes')}</p>
      </form>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px">
      ${subjects.map((s) => `<form method="post" action="/exams/quick" style="margin:0">
        <input type="hidden" name="mode" value="model"><input type="hidden" name="subject_id" value="${s.id}">
        <button class="btn btn--ghost btn--sm" type="submit">${L(lang, 'نموذج', 'Model')} · ${esc(lang === 'en' ? (s.name_en || s.name_ar) : s.name_ar)}</button>
      </form>`).join('')}
    </div>
  </section>`;
  const fixedModels = (models || []).length ? `
  <section class="card" style="margin-top:14px">
    <div class="card__head"><h3>${L(lang, 'النماذج الثابتة', 'Fixed models')}</h3></div>
    <p class="hint">${L(lang, 'نفس الأسئلة لكل الطلبة في نفس النموذج — عشان تناقشوها مع بعض.', 'The same questions for every student in a model, so you can discuss them together.')}</p>
    <div class="grid grid--3">
      ${subjects.map((s) => {
        const mine = (models || []).filter((m) => Number(m.subject_id) === Number(s.id));
        if (!mine.length) return '';
        return `<div class="card" style="padding:14px">
          <strong>${esc(lang === 'en' ? (s.name_en || s.name_ar) : s.name_ar)}</strong>
          <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap">
            ${mine.map((m) => `<form method="post" action="/exams/model" style="margin:0">
              <input type="hidden" name="model_id" value="${m.id}">
              <button class="btn btn--ghost btn--sm" type="submit">${L(lang, 'نموذج', 'Model')} ${m.model_no}</button>
            </form>`).join('')}
          </div>
        </div>`;
      }).join('')}
    </div>
  </section>` : '';
  const body = `
  ${pageHead(ctx, L(lang, 'الامتحانات', 'Exams'), L(lang, 'امتحانات مؤقتة من بنك الأسئلة: اختيار وصح/غلط وأكمل بيتصححوا لوحدهم، والمقالي بيتقيّم على معايير بكلمات مفتاحية.', 'Timed exams from the question bank: choice, true/false and fill are marked automatically; essays are scored on keyword criteria.'))}
  ${quick}
  ${fixedModels}
  <div class="grid grid--2 grid--wide">
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'امتحان مخصص', 'Custom exam')}</h3></div>
      <form method="post" action="/exams/start" class="form form--grid">
        <label class="field"><span>${L(lang, 'المصدر', 'Source')}</span>
          <select class="input" name="source">${SOURCES.map((s) => `<option value="${s.id}">${esc(L(lang, s.ar, s.en))}</option>`).join('')}</select></label>
        <label class="field"><span>${L(lang, 'المادة', 'Subject')}</span><select class="input" name="subject_id"><option value="">${L(lang, 'كل المواد', 'All subjects')}</option>${subjectOpts}</select></label>
        <label class="field"><span>${L(lang, 'الدرس', 'Lesson')}</span><select class="input" name="lesson_id"><option value="">—</option>${lessonOpts}</select></label>
        <label class="field"><span>${L(lang, 'عدد الأسئلة', 'Questions')}</span><input class="input" type="number" name="count" min="3" max="40" value="10"></label>
        <label class="field"><span>${L(lang, 'المدة (دقيقة)', 'Minutes')}</span><input class="input" type="number" name="minutes" min="3" max="180" value="20"></label>
        <div class="field field--wide"><button class="btn btn--primary" type="submit">${icon('play')}${L(lang, 'ابدأ الامتحان', 'Start exam')}</button></div>
      </form>
      <p class="hint">${L(lang, 'لو المصدر «من أخطائي» أو «من نقاط ضعفي»، بيتجاهل المادة والدرس ويجيب من أسئلتك الغلط.', 'With “my mistakes” or “my weak points”, subject and lesson are ignored and it pulls from the questions you got wrong.')}</p>
      <p class="hint">${L(lang, `في بنك الأسئلة دلوقتي ${counts.total} سؤال.`, `${counts.total} questions in the bank right now.`)}</p>
    </section>
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'امتحاناتي', 'My exams')}</h3><span class="tiny">${attempts.length}</span></div>
      ${attempts.length ? `<div class="list">${rows}</div>` : `<div class="empty">${icon('exam')}<p>${L(lang, 'مفيش امتحانات لسه.', 'No exams yet.')}</p></div>`}
    </section>
  </div>`;
  return layout(ctx, { title: L(lang, 'الامتحانات', 'Exams'), active: 'exams', body });
}

function examPage(ctx, { attempt, exam, questions, endsAt }) {
  const { lang } = ctx;
  const items = questions.map((q, i) => {
    const opts = (() => { try { const o = JSON.parse(q.options || '[]'); return Array.isArray(o) ? o : []; } catch (e) { return []; } })();
    let input;
    if (q.type === 'essay') {
      input = `<textarea class="input" name="q${q.id}" rows="6" placeholder="${L(lang, 'اكتب إجابتك بالتفصيل', 'Write your answer')}"></textarea>`;
    } else if (opts.length) {
      input = `<div class="q-opts">${opts.map((o) => `<label class="q-radio"><input type="radio" name="q${q.id}" value="${esc(o)}"><span>${esc(o)}</span></label>`).join('')}</div>`;
    } else {
      input = `<input class="input" name="q${q.id}" placeholder="${L(lang, 'اكتب إجابتك', 'Your answer')}">`;
    }
    return `<article class="card q-card">
      <div class="q-card__meta"><span class="tiny">${i + 1}</span>${badge(q.type === 'essay' ? L(lang, 'مقالي', 'Essay') : L(lang, 'موضوعي', 'Objective'), 'muted')}</div>
      <p class="q-card__prompt">${esc(q.prompt)}</p>
      ${input}
    </article>`;
  }).join('');
  const body = `
  <div class="nb-bar exam-bar">
    <strong class="nb-bar__title">${esc(exam.title)}</strong>
    <span class="exam-timer" id="examTimer" data-ends="${esc(endsAt)}">--:--</span>
  </div>
  <form method="post" action="/exam/${attempt.id}/submit" class="q-list" id="examForm">
    ${items}
    <div class="page-actions"><button class="btn btn--primary" type="submit">${icon('check')}${L(lang, 'سلّم الامتحان', 'Submit exam')}</button></div>
  </form>`;
  return layout(ctx, { title: exam.title, active: 'exams', body, scripts: '<script src="/static/js/exam.js?v=1" defer></script>' });
}

function examResultPage(ctx, { attempt, rows }) {
  const { lang } = ctx;
  const pct = Math.round((attempt.score / Math.max(1, attempt.total)) * 100);
  const items = rows.map((r) => `<article class="card q-card">
    <div class="q-card__meta">
      ${r.is_correct ? badge(L(lang, 'صح', 'Correct'), 'brand') : badge(L(lang, 'غلط', 'Wrong'), 'muted')}
      ${r.type === 'essay' ? badge(`${Math.round((r.score || 0) * 100)}%`, 'muted') : ''}
    </div>
    <p class="q-card__prompt">${esc(r.prompt)}</p>
    <p class="q-line"><strong>${L(lang, 'إجابتك', 'Your answer')}:</strong> <span class="${r.is_correct ? 'q-right' : 'q-wrong'}">${esc(r.given || '—')}</span></p>
    <p class="q-line"><strong>${L(lang, 'الصح', 'Correct')}:</strong> <span class="q-right">${esc(r.answer || '—')}</span></p>
    ${r.explanation ? `<p class="q-expl">${esc(r.explanation)}</p>` : ''}
    ${r.feedback ? `<p class="q-expl">${esc(r.feedback)}</p>` : ''}
  </article>`).join('');
  const body = `
  ${pageHead(ctx, L(lang, 'نتيجة الامتحان', 'Exam result'), esc(attempt.title || ''),
    `<form method="post" action="/exams/start"><input type="hidden" name="source" value="weak"><input type="hidden" name="count" value="10"><input type="hidden" name="minutes" value="20"><button class="btn btn--primary">${icon('exam')}${L(lang, 'امتحان على نقاط ضعفي', 'Exam on my weak points')}</button></form>`)}
  <section class="card exam-score">
    <div class="exam-score__value">${Math.round(attempt.score)}<small>/${attempt.total}</small></div>
    <div class="exam-score__meta">${pct}% · ${esc(new Date(attempt.submitted_at || attempt.started_at).toLocaleString(lang === 'en' ? 'en-GB' : 'ar-EG'))}</div>
    <div class="page-actions">
      <a class="btn btn--ghost" href="/exams">${L(lang, 'كل الامتحانات', 'All exams')}</a>
      <a class="btn btn--ghost" href="/mistakes">${L(lang, 'أخطائي', 'My mistakes')}</a>
    </div>
  </section>
  <div class="q-list">${items}</div>`;
  return layout(ctx, { title: L(lang, 'نتيجة الامتحان', 'Exam result'), active: 'exams', body });
}

module.exports = { examsPage, examPage, examResultPage, SOURCES };
