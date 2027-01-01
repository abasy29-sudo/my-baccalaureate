'use strict';
/* ── دروس «ذاكر والعب»: كل درس = امتحان جاهز عندنا، وبيتبني منه حوار شرح + جولة ١٥ سؤال. ── */

const SUBJECT_ORDER = ['arabic', 'history', 'physics', 'english'];

/* ستيكرات المحادثة: إيموجي كبير بشكل ستيكر على كارت بهوية المنصة */
const STICKERS = {
  clap: '/static/img/stickers/clap.svg',
  idea: '/static/img/stickers/idea.svg',
  ok: '/static/img/stickers/ok.svg',
  think: '/static/img/stickers/think.svg',
  wrong: '/static/img/stickers/wrong.svg',
  done: '/static/img/stickers/done.svg'
};

/* اسم الدرس للعرض: بنشيل أي بادئة من نوع «امتحان/اختبار/كويز …» لأن دي أسامي امتحانات مش دروس. */
function lessonTitle(raw) {
  let t = String(raw == null ? '' : raw).trim();
  if (!t) return 'الدرس';
  const parts = t.split(/\s*[—–]\s*|\s+-\s+/).filter(Boolean);
  if (parts.length > 1 && /^(امتحان|اختبار|كويز|أسئلة|اسئلة|مراجعة|تدريب|نموذج)/.test(parts[0])) {
    t = parts.slice(1).join(' — ').trim();
  }
  t = t.replace(/^(امتحان شامل|امتحان|اختبار|كويز)\s+/, '').trim();
  return t || 'الدرس';
}

const SUBJECT_AR = { arabic: 'اللغة العربية', history: 'التاريخ', physics: 'الفيزياء', english: 'اللغة الإنجليزية' };

function mcqOnly(exam) {
  return (exam.questions || []).filter((q) => q.type === 'mcq' && Array.isArray(q.options) && q.options.length >= 2 && q.answer);
}

/* قائمة الدروس مجمّعة بالمادة، مرتبة بالترتيب اللي أحمد طلبه */
function build(exams) {
  const bySubject = new Map();
  /* «الدروس» = امتحانات المحاضرات. المواد اللي محاضراتها قليلة (زي الإنجليزي)
     بنكمّل دروسها من امتحانات الوحدات/الجداول الجاهزة بدل ما تفضل فاضية. */
  const bySub = new Map();
  for (const e of exams || []) {
    const slug = e.subjectSlug || 'other';
    bySub.set(slug, bySub.get(slug) || { lecture: [], other: [] });
    const bucket = e.kind === 'lecture' ? 'lecture' : (e.kind === 'term' ? null : 'other');
    if (bucket) bySub.get(slug)[bucket].push(e);
  }
  const source = [];
  for (const [, v] of bySub) {
    if (v.lecture.length >= 3) source.push(...v.lecture);
    else source.push(...v.lecture, ...v.other);
  }
  for (const e of source) {
    const qs = mcqOnly(e);
    if (qs.length < 5) continue;
    const slug = e.subjectSlug || 'other';
    if (!bySubject.has(slug)) bySubject.set(slug, []);
    bySubject.get(slug).push({
      id: e.slug,
      title: lessonTitle(e.title),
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

/* سكريبتات مكتوبة بإيد لكل درس (شرح حقيقي) — بتتقدّم على التوليد الآلي */
let WRITTEN = {};
try { WRITTEN = require('./game-lessons-scripts.json'); } catch (e) { WRITTEN = {}; }

function writtenScript(exam) {
  const s = WRITTEN && WRITTEN[exam.slug];
  if (!Array.isArray(s) || s.length < 6) return null;
  return s.map((m) => ({ from: m.from === 'yusuf' ? 'yusuf' : 'teacher', text: String(m.text || '').trim(),
    sticker: (m.sticker && STICKERS[m.sticker]) ? m.sticker : '' })).filter((m) => m.text);
}

/* شرح تدريجي مبني على شروح الدرس (مش نصوص أسئلة): الأستاذ يشرح فكرة،
   أحمد يسأل سؤال طبيعي، والأستاذ يوضّح — من غير أي نص سؤال امتحان. */
const ASKS = [
  'طيب ليه الكلام ده صح؟ مش فاهم السبب بصراحة.',
  'إزاي أفرّق بينهم في الامتحان بسرعة؟',
  'ممكن مثال تاني؟ المثال الأول قربلي الفكرة.',
  'ولو الشرط ناقص، بيحصل إيه؟',
  'الفرق بين الحالتين دول إيه بالظبط؟',
  'طيب الغلطة الشائعة هنا إيه؟',
  'لو نسيت القاعدة دي وقت الامتحان أعمل إيه؟',
];
const ACKS = ['فهمت، كمّل.', 'آه دلوقتي وضحت.', 'تمام يا مستر، خدني للنقطة اللي بعدها.'];

function autoScript(exam, max = 5) {
  const qs = mcqOnly(exam);
  const title = exam.title || 'الدرس';
  const unit = exam.unit || '';
  const msgs = [];
  const push = (from, text) => msgs.push({ from, text: String(text || '').trim() });
  push('teacher', `أهلاً يا أحمد 👋 النهاردة هنشرح «${title}»${unit ? ` من ${unit}` : ''}، خطوة خطوة. أي حاجة تقف قدامك قولّي.`);
  push('yusuf', `تمام يا مستر، بس أنا حاسس إن الدرس ده كبير… نبدأ من إيه؟`);
  push('teacher', `بنبدأ من الفكرة الكبيرة: ${unit || title}. الفكرة دي هي اللي كل حاجة بعدها بتتبني عليها، فلو ثبتت في دماغك الباقي يبقى تفاصيل.`);
  let beats = 0;
  const seen = new Set();
  for (const q of qs) {
    if (beats >= max) break;
    const expl = String(q.explanation || '').trim();
    if (expl.length < 40) continue;
    /* بناخد أول جملتين من الشرح كفكرة تعليمية، من غير أي ذكر للسؤال نفسه */
    const clean = expl.replace(/^(الإجابة|الاختيار)\s*(الصح|الصحيحة)\s*[:：]?\s*/i, '').trim();
    const key = clean.slice(0, 40);
    if (seen.has(key)) continue;
    seen.add(key);
    const sentences = clean.split(/(?<=[.!؟])\s+/)
      .filter((x) => x && !/في جملة|الاختيار|الإجابة الصح|كما في|في المثال|هذه الجملة|الجملة الآتية/.test(x));
    const idea = sentences.slice(0, 2).join(' ').slice(0, 260);
    if (idea.length < 30) continue;
    push('teacher', `نقطة ${beats + 1}: ${idea}`);
    push('yusuf', ASKS[beats % ASKS.length]);
    if (sentences.length > 2) push('teacher', `${sentences.slice(2, 4).join(' ').slice(0, 240)}`);
    else push('teacher', ACKS[beats % ACKS.length] + ' خلّينا نثبّتها بمثال بسيط قبل ما نكمّل.');
    beats += 1;
  }
  push('teacher', `كده خلّصنا «${title}». تحت الشات فيه ١٥ سؤال نطبّق عليهم ونشوف إيه اللي ثبت وإيه اللي محتاج مراجعة.`);
  return msgs;
}

/* الحوار: الأستاذ بيشرح وأحمد بيسأل — سكريبت مكتوب لو موجود، وإلا شرح آلي من شروح الدرس */
function dialogue(exam, max = 7) {
  const written = writtenScript(exam);
  if (written) return written;
  return autoScript(exam, max);
}

function legacyDialogue(exam, max = 7) {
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

module.exports = { lessonTitle, STICKERS, build, byId, dialogue, questionsFor, SUBJECT_AR };
