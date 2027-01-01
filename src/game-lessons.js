'use strict';
/* ── دروس «ذاكر والعب»: كل درس = امتحان جاهز عندنا، وبيتبني منه حوار شرح + جولة ١٥ سؤال. ── */

const SUBJECT_ORDER = ['arabic', 'history', 'physics', 'english'];
const SUBJECT_AR = { arabic: 'اللغة العربية', history: 'التاريخ', physics: 'الفيزياء', english: 'اللغة الإنجليزية' };

function mcqOnly(exam) {
  return (exam.questions || []).filter((q) => q.type === 'mcq' && Array.isArray(q.options) && q.options.length >= 2 && q.answer);
}

/* قائمة الدروس مجمّعة بالمادة، مرتبة بالترتيب اللي أحمد طلبه */
function build(exams) {
  const bySubject = new Map();
  /* «الدروس» = امتحانات المحاضرات بس؛ امتحانات الترم/الوحدة الكاملة مش دروس. */
  const all = (exams || []).filter((e) => e.kind === 'lecture');
  const source = all.length >= 3 ? all : (exams || []);
  for (const e of source) {
    const qs = mcqOnly(e);
    if (qs.length < 5) continue;
    const slug = e.subjectSlug || 'other';
    if (!bySubject.has(slug)) bySubject.set(slug, []);
    bySubject.get(slug).push({
      id: e.slug,
      title: e.title || 'درس',
      unit: e.unit || '',
      term: e.term || '',
      teacher: (e.teacher && (e.teacher.name_ar || e.teacher)) || '',
      questions: qs.length,
      subjectSlug: slug,
      subjectAr: e.subject || SUBJECT_AR[slug] || '',
    });
  }
  const list = [...bySubject.entries()].map(([slug, lessons]) => ({
    slug,
    name_ar: SUBJECT_AR[slug] || (lessons[0] && lessons[0].subjectAr) || slug,
    lessons: lessons.sort((a, b) => String(a.unit).localeCompare(String(b.unit), 'ar') || String(a.title).localeCompare(String(b.title), 'ar')),
  }));
  list.sort((a, b) => {
    const ia = SUBJECT_ORDER.indexOf(a.slug); const ib = SUBJECT_ORDER.indexOf(b.slug);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return list;
}

function byId(exams, id) {
  return (exams || []).find((e) => e.slug === id) || null;
}

/* الحوار: «سلمى» بتشرح و«كريم» بيسأل أسئلة الطالب الحقيقية من أسئلة الدرس نفسها */
function dialogue(exam, max = 7) {
  const qs = mcqOnly(exam);
  const title = exam.title || 'الدرس';
  const unit = exam.unit || '';
  const msgs = [];
  const push = (from, text) => msgs.push({ from, text: String(text || '').trim() });
  push('teacher', `أهلاً يا يوسف 👋 النهاردة درسنا «${title}»${unit ? ` — ${unit}` : ''}. هبدأ بأهم نقطة، وأي سؤال في دماغك اسألني.`);
  push('yusuf', `أنا فاهم العنوان يا أستاذ بس مش عارف أبدأ منين بصراحة… ممكن نبني الحكاية من الأول؟`);
  push('teacher', `بكل بساطة: الدرس ده بيدور حوالين ${unit || title}. خلّينا نشوف الأسئلة اللي بتتكرر في الامتحان ونجاوبها واحدة واحدة.`);
  let used = 0;
  for (const q of qs) {
    if (used >= max) break;
    const correct = (q.options || []).find((o) => o.key === q.answer) || null;
    const answerText = correct ? correct.text : '';
    const expl = String(q.explanation || '').trim();
    if (!answerText) continue;
    push('yusuf', `سؤال: ${String(q.stem || '').trim()}`);
    push('teacher', `${answerText}${expl ? ' — ' + expl : ''}`);
    used += 1;
  }
  push('teacher', `كده إحنا غطينا أهم ${used} نقط في «${title}». جاهز تجرّب ١٥ سؤال سريع عليه؟`);
  return msgs;
}

/* ١٥ سؤال للجولة: من نفس الدرس، بنوزّع على أول الاختياري */
function questionsFor(exam, n = 15) {
  return mcqOnly(exam).slice(0, n).map((q) => ({
    id: q.id,
    prompt: q.stem,
    options: (q.options || []).map((o) => o.text),
    answerIndex: Math.max(0, (q.options || []).findIndex((o) => o.key === q.answer)),
    explanation: q.explanation || '',
    difficulty: q.difficulty || 'medium',
    subject: exam.subject || '',
  }));
}

module.exports = { build, byId, dialogue, questionsFor, SUBJECT_AR };
