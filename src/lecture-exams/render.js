'use strict';
/**
 * Views for the lecture/unit/term exam engine.
 * Server-rendered strings, site class names, RTL Arabic UI.
 */
const { shell, esc } = require('./shell');

const KIND_LABEL = { lecture: 'امتحان محاضرة', unit: 'امتحان وحدة', term: 'امتحان ترم' };
const DIFF_LABEL = { medium: 'متوسط', hard: 'صعب', medium_hard: 'متوسط وصعب', easy: 'سهل' };

function num(value, digits = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  return String(Math.round(n * 10 ** digits) / 10 ** digits);
}

function minutesLabel(minutes, kind) {
  if (minutes === 90) return 'ساعة ونص';
  if (minutes === 120) return 'ساعتان';
  if (minutes === 180) return '٣ ساعات';
  return `${minutes} دقيقة`;
}

function durationLabel(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

function dateLabel(iso) {
  try {
    return new Date(iso).toLocaleString('ar-EG', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  } catch (err) {
    return iso;
  }
}

function diffBadge(difficulty) {
  const label = DIFF_LABEL[difficulty] || 'متوسط';
  return `<span class="badge ${difficulty === 'hard' ? 'badge--warn' : 'badge--muted'}">${esc(label)}</span>`;
}

function kindBadge(kind) {
  return `<span class="badge">${esc(KIND_LABEL[kind] || 'امتحان')}</span>`;
}

function deleteForm(attempt, opts) {
  return `<form method="post" action="${opts.basePath}/a/${attempt.id}/delete" class="lx-del" onsubmit="return confirm('تحذف المحاولة دي؟ مش هترجع تاني.');"><button class="btn btn--ghost btn--sm lx-del__btn" type="submit">حذف المحاولة</button></form>`;
}

function lockIcon() {
  return '<svg class="ic " viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.2"></rect><path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7"></path></svg>';
}

function checkIcon() {
  return '<svg class="ic " viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4.5 12.5 5 5L20 7"></path></svg>';
}

function playIcon() {
  return '<svg class="ic " viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M10 8.5 16 12l-6 3.5z"></path></svg>';
}

function startForms(exam, opts, primaryClass = 'btn--primary') {
  return (exam.durations || [90, 120]).map((d, i) => `
    <form method="post" action="${opts.basePath}/e/${encodeURIComponent(exam.slug)}/start" class="lx-start__form">
      <input type="hidden" name="minutes" value="${d}">
      <button class="btn ${i === 0 ? primaryClass : 'btn--ghost'} btn--sm" type="submit">${minutesLabel(d)}</button>
    </form>`).join('');
}

/* ---------------------------------------------------------------- hub ---- */
function examCard(exam, opts, openAttempt, variants = null) {
  const copies = Array.isArray(variants) && variants.length ? variants : [exam];
  const teachers = [...new Set(copies.map((v) => v.teacher).filter(Boolean))];
  const teacherLine = teachers.length ? ' · ' + teachers.join('، ') : (exam.teacher ? ' · ' + exam.teacher : '');
  const mcq = exam.questions.filter((q) => q.type === 'mcq').length;
  const essay = exam.questions.filter((q) => q.type === 'essay').length;
  return `
    <section class="card lx-exam">
      <div class="card__head">
        <h3>${esc(exam.title)}</h3>
        ${kindBadge(exam.kind)}
      </div>
      <p class="lx-sub">${esc(exam.subject)}${exam.kind !== 'lecture' && exam.scopeRef ? ' · ' + esc(exam.scopeRef) : ''}${exam.kind === 'lecture' && exam.lecture.chapter ? ' · ' + esc(exam.lecture.chapter) : ''}${esc(teacherLine)}</p>
      <div class="lx-meta">
        <span>${exam.questions.length} سؤال</span>
        <span>${mcq} اختياري + ${essay} مقالي</span>
        <span>${num(exam.marks.mcq, 0)} / ${num(exam.marks.essay, 0)} درجة</span>
        <span>${num(exam.totalMarks, 0)} درجة</span>
        ${exam.passages.length ? `<span>${exam.passages.length} صورة نص</span>` : ''}
        ${copies.length > 1 ? `<span>${copies.length} نسخ — نسخة لكل مدرس</span>` : ''}
      </div>
      <div class="lx-start">
        ${startForms(exam, opts)}
        <a class="btn btn--ghost btn--sm" href="${opts.basePath}/e/${encodeURIComponent(exam.slug)}">تفاصيل</a>
      </div>
      ${openAttempt ? `<p class="hint lx-open">عندك محاولة مفتوحة — <a href="${opts.basePath}/a/${openAttempt.id}">كمّلها</a></p>` : ''}
    </section>`;
}

function attemptsList(attempts, exams, opts) {
  if (!attempts.length) return '<div class="empty"><p>مفيش امتحانات لسه — ابدأ من فوق.</p></div>';
  return attempts.map((a) => {
    const exam = exams.find((e) => e.slug === a.examId);
    const title = exam ? exam.title : a.examId;
    const status = a.submittedAt
      ? `<span class="badge badge--ok">مُسلّم · ${num((a.result && a.result.total) || 0)}/${num((a.result && a.result.max) || 0, 0)}</span>`
      : '<span class="badge badge--warn">مفتوح</span>';
    const action = (a.submittedAt
      ? `<a class="btn btn--ghost btn--sm" href="${opts.basePath}/a/${a.id}/result">النتيجة</a>
         <a class="btn btn--ghost btn--sm" href="${opts.basePath}/a/${a.id}/answers">ملف الإجابات</a>`
      : `<a class="btn btn--primary btn--sm" href="${opts.basePath}/a/${a.id}">كمّل</a>`) + deleteForm(a, opts);
    return `
      <div class="lx-attempt">
        <div class="lx-attempt__main">
          <strong>${esc(title)}</strong>
          <span class="tiny">${minutesLabel(a.minutes)} · ${esc(dateLabel(a.startedAt))}</span>
        </div>
        <div class="lx-attempt__side">${status}${action}</div>
      </div>`;
  }).join('');
}

function hub({ exams, attempts, opts, subject = '', kind = '', notice = '' }) {
  const subjects = [...new Set(exams.map((e) => e.subjectSlug))];
  const subjectNames = new Map(exams.map((e) => [e.subjectSlug, e.subject]));
  const filtered = exams.filter((e) => (!subject || e.subjectSlug === subject) && (!kind || e.kind === kind));
  // The same lesson can arrive as one exam per teacher. Show the lesson once and
  // count the copies, so the page never looks like it has duplicates.
  const groupLessons = (list) => {
    const byKey = new Map();
    for (const exam of list) {
      const key = `${exam.subjectSlug}|${exam.kind}|${exam.title}`;
      const found = byKey.get(key);
      if (found) found.variants.push(exam);
      else byKey.set(key, { exam, variants: [exam] });
    }
    return [...byKey.values()];
  };
  const lectures = groupLessons(filtered.filter((e) => e.kind === 'lecture'));
  const comprehensive = groupLessons(filtered.filter((e) => e.kind !== 'lecture'));
  const openFor = (exam) => attempts.find((a) => a.examId === exam.slug && !a.submittedAt);

  const chips = [`<a class="chip ${subject ? '' : 'is-active'}" href="${opts.basePath}">كل المواد</a>`]
    .concat(subjects.map((s) => `<a class="chip ${subject === s ? 'is-active' : ''}" href="${opts.basePath}?subject=${encodeURIComponent(s)}">${esc(subjectNames.get(s) || s)}</a>`))
    .join('');

  const content = `
  <div class="page-head">
    <div>
      <h1 class="page-title">امتحانات المحاضرات والامتحانات الشاملة</h1>
      <p class="page-sub">امتحان إلكتروني مؤقّت لكل محاضرة (٤٠ سؤال)، وامتحانات شاملة على كل وحدة (٥٠ سؤال، ١٠ مقالي) وعلى الترم كامل (١٠٠ سؤال). الاختياري بيتصحح تلقائيًا، والمقالي بيتقارن بالإجابة النموذجية، وملف الإجابات بيتفتح بعد التسليم النهائي بس.</p>
    </div>
  </div>
  ${notice ? `<div class="alert alert--ok">${esc(notice)}</div>` : ''}
  <div class="chips">${chips}</div>

  <section class="lx-section"><h2 class="lx-section__title">امتحانات المحاضرات</h2>
    <p class="tiny">٤٠ سؤال: ٧ مقالي + ٣٣ اختياري · مدة ساعة ونص أو ساعتين</p></section>
  <div class="grid grid--2 grid--wide lx-grid">
    ${lectures.length ? lectures.map((g) => examCard(g.exam, opts, openFor(g.exam), g.variants)).join('') : '<div class="card"><div class="empty"><p>مفيش امتحانات محاضرات للمادة دي لسه.</p></div></div>'}
  </div>

  <section class="lx-section"><h2 class="lx-section__title">امتحانات شاملة</h2>
    <p class="tiny">امتحان على كل وحدة (٥٠ سؤال · ١٠ مقالي) وامتحان الترم كامل (١٠٠ سؤال · ٢٠ مقالي)</p></section>
  <div class="grid grid--2 grid--wide lx-grid">
    ${comprehensive.length ? comprehensive.map((g) => examCard(g.exam, opts, openFor(g.exam), g.variants)).join('') : '<div class="card"><div class="empty"><p>الامتحانات الشاملة لسه بتتجهّز — هتنزل هنا أول ما تخلص.</p></div></div>'}
  </div>

  <section class="card">
    <div class="card__head"><h3>امتحاناتي</h3><span class="tiny">${attempts.length}</span></div>
    ${attemptsList(attempts, exams, opts)}
  </section>`;
  return shell({ title: 'امتحانات المحاضرات والامتحانات الشاملة', content, opts });
}

/* ------------------------------------------------------------ landing ---- */
function landing({ exam, attempts, opts }) {
  const mcq = exam.questions.filter((q) => q.type === 'mcq').length;
  const essay = exam.questions.filter((q) => q.type === 'essay').length;
  const mine = attempts.filter((a) => a.submittedAt).slice(0, 6);
  const content = `
  <div class="page-head">
    <div>
      <h1 class="page-title">${esc(exam.title)}</h1>
      <p class="page-sub">${esc(exam.subject)} · ${esc(exam.lecture.lesson || exam.lecture.title)}${exam.teacher ? ' · ' + esc(exam.teacher) : ''}</p>
    </div>
    <a class="btn btn--ghost btn--sm" href="${opts.basePath}">كل الامتحانات</a>
  </div>
  ${exam.passages.length ? passageBlock(exam, opts) : ''}
  <div class="grid grid--2 grid--wide lx-grid">
    <section class="card">
      <div class="card__head"><h3>مواصفات الامتحان</h3>${kindBadge(exam.kind)}</div>
      <ul class="lx-spec">
        <li><b>${exam.questions.length}</b> سؤال: <b>${mcq}</b> اختياري + <b>${essay}</b> مقالي</li>
        <li>الدرجات: <b>${num(exam.marks.mcq, 0)}</b> اختياري + <b>${num(exam.marks.essay, 0)}</b> مقالي = <b>${num(exam.totalMarks, 0)}</b></li>
        <li>المستوى: ${esc(DIFF_LABEL[exam.difficulty] || 'متوسط وصعب')}</li>
        <li>المدة: ${(exam.durations || []).map((d) => minutesLabel(d)).join(' أو ')} — بتختارها قبل ما تبدأ</li>
        ${exam.passages.length ? `<li>${exam.passages.length} صورة نص من الكتاب معروضة فوق الأسئلة</li>` : ''}
        <li>المؤقّت بيشتغل من لحظة البداية، والتسليم بيتم تلقائي لو الوقت خلص</li>
        <li>ملف الإجابات التفصيلي <b>مقفول</b> لحد التسليم النهائي</li>
      </ul>
      <div class="lx-start lx-start--big">${startForms(exam, opts, 'btn--primary')}</div>
      ${exam.lecture.url ? `<p class="hint">المحاضرة على يوتيوب: <a href="${esc(exam.lecture.url)}" target="_blank" rel="noopener">${esc(exam.lecture.lesson || exam.lecture.title)}</a></p>` : ''}
    </section>
    <section class="card">
      <div class="card__head"><h3>قبل ما تبدأ</h3></div>
      ${exam.instructions ? `<p class="lx-instructions">${esc(exam.instructions)}</p>` : ''}
      <ol class="lx-rules">
        <li>الاختياري بيتصحح لوحده بعد التسليم.</li>
        <li>المقالي بيتقارن بالإجابة النموذجية ونقاط توزيع الدرجات.</li>
        <li>إجاباتك بتتحفظ تلقائيًا كل ١٠ ثواني.</li>
        <li>ملف الإجابات بيتفتح بعد التسليم بس — القفل على السيرفر مش زرار مخفي.</li>
      </ol>
      ${exam.sources.length ? `<div class="card__head card__head--sub"><h3>مصادر الأسئلة</h3></div><ul class="lx-spec">${exam.sources.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      <div class="card__head card__head--sub"><h3>محاولاتك السابقة</h3><span class="tiny">${mine.length}</span></div>
      ${mine.length ? mine.map((a) => `
        <div class="lx-attempt">
          <div class="lx-attempt__main">
            <strong>${num((a.result && a.result.total) || 0)}/${num((a.result && a.result.max) || 0, 0)}</strong>
            <span class="tiny">${minutesLabel(a.minutes)} · ${esc(dateLabel(a.startedAt))}</span>
          </div>
          <div class="lx-attempt__side">
            <a class="btn btn--ghost btn--sm" href="${opts.basePath}/a/${a.id}/result">النتيجة</a>
            <a class="btn btn--ghost btn--sm" href="${opts.basePath}/a/${a.id}/answers">ملف الإجابات</a>
            ${deleteForm(a, opts)}
          </div>
        </div>`).join('') : '<p class="hint">أول محاولة ليك.</p>'}
    </section>
  </div>`;
  return shell({ title: exam.title, content, opts });
}

/* ----------------------------------------------------------- passages ---- */
function passageFigure(p, exam, opts) {
  const src = `${opts.basePath}/exam-assets/${encodeURIComponent(exam.slug)}/${p.image.split('/').map(encodeURIComponent).join('/')}`;
  return `
      <figure class="lx-passage" id="passage-${esc(p.id)}">
        <figcaption>
          <strong>${esc(p.title || p.id)}</strong>
          ${p.source ? `<span class="tiny">${esc(p.source)}</span>` : ''}
          <a class="tiny" href="${src}" target="_blank" rel="noopener">تكبير</a>
        </figcaption>
        <img class="lx-passage__img" src="${src}" alt="${esc(p.title || 'صورة النص')}" loading="lazy">
      </figure>`;
}

function passageBlock(exam, opts, compact = false) {
  if (!exam.passages.length) return '';
  const items = exam.passages.map((p) => passageFigure(p, exam, opts)).join('');
  return `
    <section class="card lx-passage-card">
      <div class="card__head"><h3>${compact ? 'صور النص' : 'النص — صور من كتاب المدرسة'}</h3><span class="tiny">${exam.passages.length}</span></div>
      ${items}
    </section>`;
}

/* -------------------------------------------------------------- paper ---- */
function questionCard(q, saved, exam, opts) {
  const head = `
    <div class="lx-q__head">
      <span class="lx-q__n">${q.dispNo || q.no}</span>
      ${diffBadge(q.difficulty)}
      ${q.skill ? `<span class="badge badge--muted">${esc(q.skill)}</span>` : ''}
      ${q.type === 'essay' ? `<span class="badge badge--muted">${num(q.marks)} درجة</span>` : ''}
      ${q.passageId ? `<a class="lx-ref" href="#passage-${esc(q.passageId)}">المقطع ${esc(q.passageId.replace(/^p/, ''))}</a>` : ''}
    </div>`;
  if (q.type === 'mcq') {
    const optsHtml = (q.dispOptions || q.options).map((o) => `
      <label class="lx-opt">
        <input type="radio" name="q_${esc(q.id)}" value="${esc(o.key)}"${String(saved) === String(o.key) ? ' checked' : ''}>
        <span class="lx-opt__k">${esc(o.key)}</span>
        <span class="lx-opt__t" dir="auto">${esc(o.text)}</span>
      </label>`).join('');
    return `<article class="card lx-q" id="q-${esc(q.id)}">${head}<p class="lx-q__prompt" dir="auto">${esc(q.stem)}</p><div class="lx-opts">${optsHtml}</div></article>`;
  }
  return `<article class="card lx-q lx-q--essay" id="q-${esc(q.id)}">${head}
    <p class="lx-q__prompt" dir="auto">${esc(q.stem)}</p>
    <textarea class="input lx-essay" name="q_${esc(q.id)}" rows="7" placeholder="اكتب إجابتك هنا…">${esc(saved || '')}</textarea>
    <p class="hint">${q.minWords ? `الحد الأدنى ${q.minWords} كلمة · ` : ''}بيتحفظ تلقائيًا. المقالي بيتقارن بالإجابة النموذجية بعد التسليم.</p>
  </article>`;
}

function paper({ exam, attempt, opts, remaining }) {
  const subset = Array.isArray(attempt.subset) && attempt.subset.length ? attempt.subset : null;
  let publicQs = exam.publicQuestions;
  if (subset) publicQs = publicQs.filter((q) => subset.includes(q.id));
  // Shuffled paper: the attempt carries the question order and each question's option order,
  // so two students never see the same order and a reload keeps the same one.
  const order = Array.isArray(attempt.order) && attempt.order.length ? attempt.order : null;
  if (order) {
    const byId = new Map(publicQs.map((q) => [q.id, q]));
    const ordered = order.map((id) => byId.get(id)).filter(Boolean);
    for (const q of publicQs) if (!ordered.includes(q)) ordered.push(q);
    publicQs = ordered;
  }
  const optOrder = attempt.optOrder || {};
  publicQs = publicQs.map((q, i) => {
    const keys = optOrder[q.id];
    const dispOptions = Array.isArray(keys) && q.options ? keys.map((k) => q.options.find((o) => o.key === k)).filter(Boolean) : null;
    return { ...q, dispNo: i + 1, dispOptions };
  });
  const mcq = publicQs.filter((q) => q.type === 'mcq');
  const essay = publicQs.filter((q) => q.type === 'essay');
  const saved = attempt.answers || {};

  // A passage is shown once, right above the first question that refers to it —
  // not all the texts stacked at the top of the paper.
  const seenPassages = new Set();
  const withPassages = (list) => list.map((q) => {
    let lead = '';
    if (q.passageId && !seenPassages.has(q.passageId)) {
      const p = exam.passages.find((x) => x.id === q.passageId);
      if (p) {
        seenPassages.add(p.id);
        lead = `<section class="card lx-passage-card">${passageFigure(p, exam, opts)}</section>`;
      }
    }
    return lead + questionCard(q, saved[q.id], exam, opts);
  }).join('');
  const mcqHtml = withPassages(mcq);
  const essayHtml = withPassages(essay);
  const orphans = exam.passages.filter((p) => !seenPassages.has(p.id));
  const orphanHtml = orphans.length
    ? `<section class="card lx-passage-card"><div class="card__head"><h3>صور النص</h3></div>${orphans.map((p) => passageFigure(p, exam, opts)).join('')}</section>`
    : '';
  const content = `
  <div class="exam-bar lx-bar">
    <div class="lx-bar__main">
      ${kindBadge(exam.kind)}
      <strong>${esc(exam.title)}</strong>
      ${attempt.variant ? `<span class="badge badge--muted">نموذج ${esc(attempt.variant)}</span>` : ''}
      ${subset ? `<span class="badge badge--warn">تصحيح الغلط · ${subset.length} سؤال</span>` : ''}
      <span class="tiny lx-progress" id="lx-progress">أجبت ٠ من ${publicQs.length}</span>
    </div>
    <div class="lx-bar__side">
      <span class="exam-timer" id="lx-timer" data-ends-at="${attempt.endsAt}" data-server-remaining="${Math.round(remaining)}">${durationLabel(remaining)}</span>
      <button class="btn btn--primary btn--sm" type="submit" form="lx-form" id="lx-submit">سلّم الامتحان</button>
    </div>
  </div>
  <form id="lx-form" method="post" action="${opts.basePath}/a/${attempt.id}/submit" data-autosave="${opts.basePath}/a/${attempt.id}/autosave" data-exam="${esc(exam.slug)}">
    ${orphanHtml}
    <div class="lx-section">
      <h2 class="lx-section__title">القسم الأول — اختياري</h2>
      <p class="tiny">${mcq.length} سؤال · ${num(mcq.reduce((sum, q) => sum + Number(q.marks || 0), 0), 0)} درجة · بيتصحح تلقائيًا</p>
    </div>
    ${mcqHtml}
    <div class="lx-section">
      <h2 class="lx-section__title">القسم الثاني — مقالي</h2>
      <p class="tiny">${essay.length} أسئلة · ${num(essay.reduce((sum, q) => sum + Number(q.marks || 0), 0), 0)} درجة · بيتقارن بالإجابة النموذجية</p>
    </div>
    ${essayHtml}
    <div class="lx-submit-row">
      <button class="btn btn--primary" type="submit">سلّم الامتحان نهائي</button>
      <span class="tiny">بعد التسليم ملف الإجابات هيتفتح، ومش هتقدر تعدّل تاني.</span>
    </div>
  </form>
  <script src="${opts.basePath}/client.js"></script>`;
  return shell({ title: exam.title, content, opts });
}

/* ------------------------------------------------------------- result ---- */
function result({ exam, attempt, opts }) {
  const r = attempt.result || { mcq: {}, essay: {}, total: 0, max: exam.totalMarks, mcqDetail: [], essayDetail: [] };
  const byId = new Map(exam.questions.map((q) => [q.id, q]));
  const posOf = (id) => {
    const i = Array.isArray(attempt.order) ? attempt.order.indexOf(id) : -1;
    return i >= 0 ? i + 1 : null;
  };
  const mcqRows = r.mcqDetail.map((d) => {
    const q = byId.get(d.id);
    const picked = d.picked ? (q.options.find((o) => o.key === d.picked) || {}).text || d.picked : '—';
    const right = (q.options.find((o) => o.key === d.answer) || {}).text || d.answer;
    return `
      <div class="lx-review ${d.correct ? 'is-ok' : 'is-bad'}">
        <div class="lx-review__head">
          <span class="lx-q__n">${posOf(d.id) || d.no}</span>
          <span class="badge ${d.correct ? 'badge--ok' : 'badge--warn'}">${d.correct ? `صح · ${num(d.marks)}` : 'غلط'}</span>
          ${q.skill ? `<span class="badge badge--muted">${esc(q.skill)}</span>` : ''}
        </div>
        <p class="lx-review__prompt">${esc(q.stem)}</p>
        <p class="lx-review__line"><span class="tiny">إجابتك (${esc(d.picked || '—')}):</span> <b>${esc(picked)}</b></p>
        ${d.correct ? '' : `<p class="lx-review__line"><span class="tiny">الصح (${esc(d.answer)}):</span> <b class="lx-ok">${esc(right)}</b></p>`}
        <p class="lx-review__explain">${esc(q.explanation)}</p>
      </div>`;
  }).join('');

  const essayCards = r.essayDetail.map((d) => {
    const q = byId.get(d.id);
    const points = (q.markingPoints || []).map((p, k) => `
      <li class="${d.hits[k] ? 'is-ok' : 'is-miss'}">${d.hits[k] ? checkIcon() : '<span class="lx-dot"></span>'}<span>${esc(p.text)}</span><span class="lx-point-marks">${num(p.marks)}</span></li>`).join('');
    return `
      <article class="card lx-essay-review">
        <div class="lx-q__head">
          <span class="lx-q__n">${posOf(d.id) || d.no}</span>
          ${diffBadge(q.difficulty)}
          <span class="badge badge--muted">${num(d.marks)} درجة</span>
          <span class="badge ${d.adjusted ? 'badge--warn' : 'badge--ok'}">${d.adjusted ? 'درجة معدّلة' : 'مطابقة تلقائية'}</span>
        </div>
        <p class="lx-q__prompt" dir="auto">${esc(q.stem)}</p>
        <div class="lx-essay-grid">
          <div class="lx-essay-col"><h4>إجابتك</h4><p class="lx-answer">${esc(d.answer || '— لم تُجب —')}</p></div>
          <div class="lx-essay-col"><h4>الإجابة النموذجية</h4><p class="lx-answer lx-answer--model">${esc(q.model)}</p></div>
        </div>
        <h4 class="lx-kp-title">نقاط توزيع الدرجة (${d.hits.filter(Boolean).length}/${(q.markingPoints || []).length})</h4>
        <ul class="lx-kp">${points}</ul>
        <form class="lx-mark" method="post" action="${opts.basePath}/a/${attempt.id}/essay">
          <input type="hidden" name="qid" value="${esc(d.id)}">
          <label class="field"><span>درجة السؤال (من ${num(d.marks)})</span>
            <input class="input" type="number" name="mark" min="0" max="${num(d.marks)}" step="0.5" value="${num(d.mark)}">
          </label>
          <button class="btn btn--ghost btn--sm" type="submit">ثبّت الدرجة</button>
          <span class="tiny">المقترح: ${num(d.suggested)}</span>
        </form>
      </article>`;
  }).join('');

  const wrongCount = r.mcqDetail.filter((d) => !d.correct).length;
  const content = `
  <div class="page-head">
    <div>
      <h1 class="page-title">نتيجة الامتحان</h1>
      <p class="page-sub">${esc(exam.title)} · ${minutesLabel(attempt.minutes)}${attempt.variant ? ` · نموذج ${esc(attempt.variant)}` : ''}${r.retry ? ' · محاولة تصحيح الغلط' : ''}${attempt.autoSubmitted ? ' · <b>اتسلّم تلقائيًا لانتهاء الوقت</b>' : ''}</p>
    </div>
    <div class="lx-start">
      <a class="btn btn--ghost btn--sm" href="${opts.basePath}">كل الامتحانات</a>
      ${deleteForm(attempt, opts)}
    </div>
  </div>
  <div class="grid grid--2 grid--wide lx-grid">
    <section class="card exam-score">
      <div class="exam-score__value">${num(r.total)}<small> / ${num(r.max, 0)}</small></div>
      <p class="exam-score__meta">الدرجة الكلية — ${num((r.total / (r.max || 1)) * 100, 0)}٪</p>
      <div class="lx-score-split">
        <div><span class="tiny">اختياري</span><b>${num(r.mcq.score)} / ${num(r.mcq.marks, 0)}</b><span class="tiny">${r.mcq.correct} من ${r.mcq.total} صح</span></div>
        <div><span class="tiny">مقالي</span><b>${num(r.essay.score)} / ${num(r.essay.marks, 0)}</b><span class="tiny">${r.essay.count} أسئلة</span></div>
      </div>
    </section>
    <section class="card">
      <div class="card__head"><h3>ملف الإجابات التفصيلي</h3><span class="badge badge--ok">اتفتح</span></div>
      <p class="hint">بعد التسليم بقى متاح: كل سؤال بإجابته الصحيحة وشرح سبب الإجابة، والمقالي بإجابته النموذجية ونقاط الدرجة.</p>
      <div class="lx-start">
        <a class="btn btn--primary btn--sm" href="${opts.basePath}/a/${attempt.id}/answers">افتح ملف الإجابات</a>
        ${exam.answerKeyPdf ? `<a class="btn btn--ghost btn--sm" href="${opts.basePath}/a/${attempt.id}/answer-key.pdf" target="_blank" rel="noopener">PDF</a>` : ''}
        <a class="btn btn--ghost btn--sm" href="${opts.basePath}/e/${encodeURIComponent(exam.slug)}">امتحان تاني</a>
        ${wrongCount ? `<form method="post" action="${opts.basePath}/a/${attempt.id}/retry" style="display:inline"><button class="btn btn--primary btn--sm" type="submit">حل الأسئلة اللي غلطت فيها (${wrongCount})</button></form>` : ''}
      </div>
      <p class="hint">تصحيح المقالي مقترح من مطابقة نقاط الدرجة — راجعه وعدّل الدرجة لو محتاج.</p>
    </section>
  </div>
  <section class="lx-section"><h2 class="lx-section__title">القسم المقالي</h2><p class="tiny">إجابتك جنب الإجابة النموذجية ونقاط التصحيح</p></section>
  ${essayCards}
  <section class="lx-section"><h2 class="lx-section__title">القسم الاختياري</h2><p class="tiny">${r.mcq.correct} صح من ${r.mcq.total}</p></section>
  ${mcqRows}`;
  return shell({ title: 'نتيجة الامتحان', content, opts });
}

/* ------------------------------------------------------------ answers ---- */
function answers({ exam, attempt, opts }) {
  // Same rule as the paper: each passage sits right above the first question that uses it.
  const seen = new Set();
  const rows = exam.questions.map((q) => {
    let lead = '';
    if (q.passageId && !seen.has(q.passageId)) {
      const p = exam.passages.find((x) => x.id === q.passageId);
      if (p) {
        seen.add(p.id);
        lead = `<section class="card lx-passage-card">${passageFigure(p, exam, opts)}</section>`;
      }
    }
    const body = keyRow(q, opts);
    return lead + body;
  }).join('');

  const content = `
  <div class="page-head">
    <div>
      <h1 class="page-title">ملف الإجابات — ${esc(exam.title)}</h1>
      <p class="page-sub">السؤال + الإجابة بالتفصيل · ${esc(dateLabel(attempt.submittedAt))} · ${minutesLabel(attempt.minutes)}</p>
    </div>
    <div class="lx-start">
      ${exam.answerKeyPdf ? `<a class="btn btn--ghost btn--sm" href="${opts.basePath}/a/${attempt.id}/answer-key.pdf" target="_blank" rel="noopener">PDF</a>` : ''}
      <button class="btn btn--ghost btn--sm" type="button" onclick="window.print()">اطبع</button>
      <a class="btn btn--ghost btn--sm" href="${opts.basePath}/a/${attempt.id}/result">النتيجة</a>
    </div>
  </div>
  <section class="lx-key-wrap">${rows}</section>`;
  return shell({ title: 'ملف الإجابات', content, opts });
}

function keyRow(q, opts) {
  if (q.type === 'mcq') {
      const choices = q.options.map((o) => `
        <li class="${o.key === q.answer ? 'is-correct' : ''}">${o.key === q.answer ? checkIcon() : '<span class="lx-dot"></span>'}<span>${esc(o.text)}</span></li>`).join('');
      return `<article class="lx-key">
        <div class="lx-q__head"><span class="lx-q__n">${q.no}</span>${diffBadge(q.difficulty)}<span class="badge badge--muted">اختياري · ${num(q.marks)}</span>${q.skill ? `<span class="badge badge--muted">${esc(q.skill)}</span>` : ''}</div>
        <p class="lx-q__prompt" dir="auto">${esc(q.stem)}</p>
        <ul class="lx-kp lx-kp--choices">${choices}</ul>
        <p class="lx-review__explain">${esc(q.explanation)}</p>
      </article>`;
    }
    return `<article class="lx-key">
      <div class="lx-q__head"><span class="lx-q__n">${q.no}</span>${diffBadge(q.difficulty)}<span class="badge badge--muted">مقالي · ${num(q.marks)}</span>${q.skill ? `<span class="badge badge--muted">${esc(q.skill)}</span>` : ''}</div>
      <p class="lx-q__prompt" dir="auto">${esc(q.stem)}</p>
      <h4>الإجابة النموذجية</h4>
      <p class="lx-answer lx-answer--model">${esc(q.model)}</p>
      <h4 class="lx-kp-title">نقاط توزيع الدرجة</h4>
      <ul class="lx-kp">${(q.markingPoints || []).map((p) => `<li><span class="lx-dot"></span><span>${esc(p.text)}</span><span class="lx-point-marks">${num(p.marks)}</span></li>`).join('')}</ul>
      ${q.explanation ? `<p class="lx-review__explain">${esc(q.explanation)}</p>` : ''}
    </article>`;
}

/* ------------------------------------------------------------- locked ---- */
function locked({ exam, attempt, opts }) {
  const content = `
  <div class="page-head"><div><h1 class="page-title">ملف الإجابات — مقفول</h1>
  <p class="page-sub">${esc(exam.title)}</p></div></div>
  <section class="card lx-locked">
    <div class="lx-lock-ic">${lockIcon()}</div>
    <h2>مقفول لحد التسليم النهائي</h2>
    <p>ملف الإجابات فيه الإجابات الصحيحة وشرح كل سؤال والإجابة النموذجية للمقالي، وعشان كده مش بيتفتح غير بعد ما تسلّم الامتحان. السيرفر بيرفض الطلب قبل كده، مش بس الزرار.</p>
    <div class="lx-start">
      <a class="btn btn--primary btn--sm" href="${opts.basePath}/a/${attempt.id}">ارجع للامتحان</a>
      <a class="btn btn--ghost btn--sm" href="${opts.basePath}">كل الامتحانات</a>
    </div>
  </section>`;
  return shell({ title: 'ملف الإجابات — مقفول', content, opts });
}


/* ------------------------------------------------- النماذج الاسترشادية ---- */
const SUBJECT_AR = { arabic: 'اللغة العربية', history: 'التاريخ', english: 'اللغة الإنجليزية', physics: 'الفيزياء' };

function modelsHub({ models, subjects, opts, subject = '' }) {
  const list = models.filter((m) => !subject || m.subjectSlug === subject);
  const chips = [`<a class="chip ${subject ? '' : 'is-active'}" href="${opts.basePath}/models">كل المواد</a>`]
    .concat([...subjects.values()].map((s) => `<a class="chip ${subject === s.slug ? 'is-active' : ''}" href="${opts.basePath}/models?subject=${encodeURIComponent(s.slug)}">${esc(s.name)} <small>${s.count}</small></a>`))
    .join('');

  const cards = list.map((m) => `
    <section class="card lx-exam">
      <div class="card__head">
        <h3>${esc(m.title)}</h3>
        <span class="badge">${esc(m.subject)}</span>
      </div>
      <p class="lx-sub">${esc(m.scope || '')}${m.pages ? ' · ' + m.pages + ' صفحة' : ''}${m.minutes ? ' · ' + minutesLabel(m.minutes) : ''}${m.marks ? ' · ' + num(m.marks, 0) + ' درجة' : ''}</p>
      ${m.notes ? `<p class="hint">${esc(m.notes)}</p>` : ''}
      <div class="lx-start">
        <a class="btn btn--primary btn--sm" href="${opts.basePath}/models/f/${encodeURIComponent(m.id)}">افتح النموذج</a>
        <a class="btn btn--ghost btn--sm" href="${opts.basePath}/models/file/${encodeURIComponent(m.id)}/paper" target="_blank" rel="noopener">تحميل</a>
        ${m.answersFile ? `<a class="btn btn--ghost btn--sm" href="${opts.basePath}/models/file/${encodeURIComponent(m.id)}/answers" target="_blank" rel="noopener">ملف الإجابات</a>` : ''}
      </div>
    </section>`).join('');

  const pending = ['arabic', 'history', 'english', 'physics']
    .filter((slug) => !subjects.has(slug))
    .map((slug) => `<span class="chip chip--empty">${esc(SUBJECT_AR[slug] || slug)} — لسه</span>`)
    .join('');

  const content = `
  <div class="page-head">
    <div>
      <h1 class="page-title">النماذج الاسترشادية</h1>
      <p class="page-sub">نماذج امتحانات على شكل ورقة الامتحان الحقيقي، بخط اليد، لكل مادة على حدة. بتنزل مادة مادة أول ما تجهز.</p>
    </div>
    <a class="btn btn--ghost btn--sm" href="${opts.basePath}">امتحانات المحاضرات</a>
  </div>
  ${subjects.size ? `<div class="chips">${chips}</div>` : ''}
  <div class="grid grid--2 grid--wide lx-grid">
    ${cards || `<div class="card"><div class="empty"><p>لسه مفيش نماذج نزلت. أول ما نموذج مادة يجهز بيظهر هنا على طول.</p>${pending ? `<div class="chips chips--tight lx-pending">${pending}</div>` : ''}</div></div>`}
  </div>`;
  return shell({ title: 'النماذج الاسترشادية', content, opts, activeHref: `${opts.basePath}/models` });
}

function modelPage({ model, opts }) {
  const paper = `${opts.basePath}/models/file/${encodeURIComponent(model.id)}/paper`;
  const viewer = model.kind === 'pdf'
    ? `<iframe class="lx-model__frame" src="${paper}#view=FitH" title="${esc(model.title)}"></iframe>`
    : `<img class="lx-model__img" src="${paper}" alt="${esc(model.title)}">`;
  const content = `
  <div class="page-head">
    <div>
      <h1 class="page-title">${esc(model.title)}</h1>
      <p class="page-sub">${esc(model.subject)} · ${esc(model.scope || '')}${model.pages ? ' · ' + model.pages + ' صفحة' : ''}${model.minutes ? ' · ' + minutesLabel(model.minutes) : ''}${model.marks ? ' · ' + num(model.marks, 0) + ' درجة' : ''}</p>
    </div>
    <div class="lx-start">
      <a class="btn btn--ghost btn--sm" href="${opts.basePath}/models">كل النماذج</a>
      <a class="btn btn--primary btn--sm" href="${paper}" target="_blank" rel="noopener">تحميل / طبع</a>
      ${model.answersFile ? `<a class="btn btn--ghost btn--sm" href="${opts.basePath}/models/file/${encodeURIComponent(model.id)}/answers" target="_blank" rel="noopener">ملف الإجابات</a>` : ''}
    </div>
  </div>
  <section class="card lx-model">
    ${viewer}
  </section>`;
  return shell({ title: model.title, content, opts, activeHref: `${opts.basePath}/models` });
}

/* -------------------------------------------------------------- error ---- */
/* ------------------------------------------------------ review queue ---- */
function reviewQueue({ items, exams, opts }) {
  const rows = items.map((a) => {
    const exam = exams.get ? exams.get(a.examId) : null;
    const title = exam ? exam.title : a.examId;
    const essays = ((a.result && a.result.essayDetail) || []).length;
    const who = a.owner || a.uid || '';
    return `<div class="lx-review">
      <div class="lx-review__head">
        <span class="badge badge--warn">${essays} مقالي مستني تصحيح</span>
        <strong>${esc(title)}</strong>
      </div>
      <p class="lx-review__line"><span class="tiny">صاحب المحاولة:</span> <b>${esc(String(who).replace(/^u:/, ''))}</b> · <span class="tiny">${esc(dateLabel(a.submittedAt))}</span> · <span class="tiny">درجة مقترحة ${num((a.result && a.result.total) || 0)} / ${num((a.result && a.result.max) || 0, 0)}</span></p>
      <div class="lx-start"><a class="btn btn--primary btn--sm" href="${opts.basePath}/a/${a.id}/result">افتح وراجع</a></div>
    </div>`;
  }).join('');
  const content = `
  <div class="page-head">
    <div>
      <h1 class="page-title">تصحيح المقالي</h1>
      <p class="page-sub">المحاولات اللي فيها أسئلة مقالية لسه من غير درجة مثبتة</p>
    </div>
    <div class="lx-start"><a class="btn btn--ghost btn--sm" href="${opts.basePath}">كل الامتحانات</a></div>
  </div>
  ${items.length ? rows : '<section class="card"><p class="hint">مفيش حاجة مستنية تصحيح دلوقتي.</p></section>'}`;
  return shell({ title: 'تصحيح المقالي', content, opts });
}

function errorPage({ title, message, opts }) {
  const content = `
  <div class="page-head"><div><h1 class="page-title">${esc(title)}</h1></div></div>
  <section class="card lx-locked">
    <div class="lx-lock-ic">${lockIcon()}</div>
    <p>${esc(message)}</p>
    <div class="lx-start"><a class="btn btn--primary btn--sm" href="${opts.basePath}">كل الامتحانات</a></div>
  </section>`;
  return shell({ title, content, opts });
}

module.exports = { hub, landing, paper, result, answers, locked, errorPage, modelsHub, modelPage, reviewQueue, num, minutesLabel, dateLabel, durationLabel, KIND_LABEL };
