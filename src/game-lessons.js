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

function autoScript(exam, max = 6) {
  const qs = mcqOnly(exam);
  const title = lessonTitle(exam.title);
  const unit = exam.unit || '';
  const msgs = [];
  const push = (from, text, sticker) => {
    const t = String(text || '').trim();
    if (!t) return;
    if (from === 'yusuf' && msgs.length && msgs[msgs.length - 1].from === 'yusuf') return;
    if (from === 'teacher' && msgs.length && msgs[msgs.length - 1].from === 'teacher' && msgs[msgs.length - 1].text === t) return;
    msgs.push(sticker ? { from, text: t, sticker } : { from, text: t });
  };
  const ASK = [
    'استنى، إيه الفرق بين الحالتين دول بالظبط؟',
    'ممكن مثال تاني؟ المثال ده قرّبلي الفكرة.',
    'ولو الشرط ده ناقص، بيحصل إيه؟',
    'طيب ليه ده بيحصل؟ عايز أفهم السبب مش أحفظه.',
    'الأرقام دي بتتحسب إزاي؟',
    'أرتّبهم في دماغي إزاي بالترتيب؟',
    'ده معناه إن القاعدة ثابتة في كل الحالات؟'
  ];
  let lastAsk = -1;
  const ask = (idea, i) => {
    let idx = -1;
    if (/أما|لكن|بينما|في المقابل/.test(idea)) idx = 0;
    else if (/مثال|مثل|زي|مثلًا/.test(idea)) idx = 1;
    else if (/شرط|بشرط|لا بد|لازم/.test(idea)) idx = 2;
    else if (/سبب|لأن|بسبب|نتيجة/.test(idea)) idx = 3;
    else if (/أول|ثاني|ثالث|خطوة|مرحلة/.test(idea)) idx = 5;
    if (idx < 0 || idx === lastAsk) idx = (lastAsk + 1 + (i % 2)) % ASK.length;
    if (idx === lastAsk) idx = (idx + 1) % ASK.length;
    lastAsk = idx;
    return ASK[idx];
  };
  const TRANS = ['طيب خدني للنقطة اللي بعدها.', 'تمام، وبعدين؟', 'فهمت دي، وإيه اللي بعدها؟', 'آه دلوقتي وضحت، كمّل.'];
  push('teacher', `أهلاً يا أحمد 👋 النهاردة درسنا «${title}»${unit ? ` — ${unit}` : ''}. هبدأ بالفكرة الكبيرة، وأي حاجة تقف قدامك قولّي.`);
  push('yusuf', 'تمام يا مستر، نبدأ من إيه؟');

  const beats = [];
  const seen = new Set();
  for (const q of qs) {
    if (beats.length >= max) break;
    const expl = String(q.explanation || q.explanation_ar || '').trim();
    if (expl.length < 50) continue;
    const clean = expl
      .replace(/^(الإجابة|الاختيار)\s*(الصح|الصحيحة)\s*[:：]?\s*/i, '')
      .replace(/^(في|من)\s+(هذه|هذا)\s+السؤال[^.]*\.\s*/i, '')
      .trim();
    const sentences = clean.split(/(?<=[.!؟])\s+/)
      .filter((x) => x && x.length > 25)
      .filter((x) => !/في جملة|الاختيار|الإجابة الصح|كما في|في المثال|هذه الجملة|الجملة الآتية|الخيار|وهذا هو المعنى|وردت هذه المعلومة|ما بعدها في النص/.test(x));
    if (!sentences.length) continue;
    const key = sentences[0].slice(0, 30);
    if (seen.has(key)) continue;
    seen.add(key);
    beats.push(sentences.slice(0, 2));
  }
  beats.forEach((sentences, i) => {
    if (i > 0) push('yusuf', TRANS[i % TRANS.length]);
    const idea = sentences[0].slice(0, 240);
    push('teacher', idea, i === 0 ? 'idea' : (i === 2 ? 'clap' : ''));
    push('yusuf', ask(idea, i));
    if (sentences[1]) push('teacher', sentences[1].slice(0, 240));
  });
  push('yusuf', 'تمام يا مستر، كده الصورة وضحت.');
  push('teacher', `خلّينا نثبّت بقى: تحت الشات فيه ١٥ سؤال على «${title}» نطبّق عليهم ونشوف إيه اللي ثبت وإيه اللي محتاج مراجعة.`, 'done');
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
