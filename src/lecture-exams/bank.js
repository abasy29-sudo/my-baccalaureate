'use strict';
/**
 * Bank loader for the `mybac-exam/v1` format produced by the question-bank agent.
 *
 * Layout:
 *   exams/
 *     index.json                  (optional, gives order + display fields)
 *     <subject>/<exam-dir>/
 *       exam.json                 full exam, WITH answers
 *       exam.public.json          student copy, WITHOUT answers
 *       passages/p1.png ...       passage images
 *       answer-key.pdf            printable answer key (optional)
 *
 * The paper is rendered from exam.public.json; grading and the answer key read
 * exam.json. If exam.public.json leaks an answer field the loader strips it and
 * logs loudly, so the lock never depends on the bank being perfect.
 */
const fs = require('fs');
const path = require('path');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const KIND_DURATIONS = { lecture: [90, 120], unit: [120, 180], term: [180, 240] };

/**
 * Exam kind. The bank is expected to name it (`exam.kind` / `exam.type` /
 * `exam.exam_type`); if it doesn't we infer it from the question count so an
 * older file still lands in the right section of the page.
 */
function detectKind(meta, questions) {
  const raw = String(meta.kind || meta.type || meta.exam_type || meta.scope || '').toLowerCase();
  if (['lecture', 'lesson', 'unit', 'term'].includes(raw)) return raw === 'lesson' ? 'lecture' : raw;
  const n = questions.length;
  if (n >= 90) return 'term';
  if (n > 45) return 'unit';
  return 'lecture';
}

const SECRET_KEYS = ['answer', 'explanation_ar', 'model_answer_ar', 'marking_points', 'marking_notes_ar'];

function stripSecrets(questions) {
  return questions.map((q) => {
    const copy = { ...q };
    let leaked = false;
    for (const key of SECRET_KEYS) {
      if (key in copy) {
        leaked = true;
        delete copy[key];
      }
    }
    return { question: copy, leaked };
  });
}

function normaliseQuestion(q) {
  return {
    id: q.id,
    no: q.no,
    type: q.type,
    marks: Number(q.marks || 0),
    difficulty: q.difficulty || 'medium',
    skill: q.skill_ar || '',
    passageId: q.passage_id || null,
    stem: q.stem_ar || '',
    options: Array.isArray(q.options) ? q.options.map((o) => ({ key: o.key, text: o.text_ar || '' })) : [],
    answer: q.answer || null,
    explanation: q.explanation_ar || '',
    model: q.model_answer_ar || '',
    markingPoints: Array.isArray(q.marking_points)
      ? q.marking_points.map((p) => ({ text: p.point_ar || '', marks: Number(p.marks || 0) }))
      : [],
    minWords: q.min_words || null,
  };
}

function loadExam(dir, indexEntry) {
  const privatePath = path.join(dir, 'exam.json');
  if (!fs.existsSync(privatePath)) return null;
  const full = readJson(privatePath);
  const questions = Array.isArray(full.questions) ? full.questions : [];

  let publicQuestions = questions;
  let publicPath = path.join(dir, 'exam.public.json');
  if (fs.existsSync(publicPath)) {
    try {
      const pub = readJson(publicPath);
      if (Array.isArray(pub.questions) && pub.questions.length === questions.length) {
        publicQuestions = pub.questions;
      }
    } catch (err) {
      console.error(`[lecture-exams] ${publicPath}: ${err.message} — falling back to a stripped copy`);
    }
  }

  const checked = stripSecrets(publicQuestions);
  const leaks = checked.filter((c) => c.leaked).length;
  if (leaks) {
    console.error(`[lecture-exams] ${dir}: ${leaks} public questions carried answers — stripped before serving`);
  }

  const lecture = full.lecture || {};
  const meta = full.exam || {};
  const passages = (full.passages || []).map((p) => ({
    id: p.id,
    order: p.order || 0,
    title: p.title_ar || '',
    image: p.image || '',
    source: p.source_ar || '',
    text: p.text_ar || '',
  }));

  const mcqQuestions = questions.filter((q) => q.type === 'mcq');
  const essayQuestions = questions.filter((q) => q.type === 'essay');
  const kind = detectKind(meta, questions);
  const durationsRaw = Array.isArray(meta.duration_options_minutes) && meta.duration_options_minutes.length
    ? meta.duration_options_minutes.map(Number).filter(Boolean)
    : null;

  return {
    examId: full.exam_id,
    slug: full.exam_id,
    dir,
    title: meta.title_ar || lecture.title_ar || full.exam_id,
    subject: (full.subject && full.subject.name_ar) || '',
    subjectSlug: (full.subject && full.subject.slug) || '',
    teacher: (full.teacher && full.teacher.name_ar) || '',
    teacherChannel: (full.teacher && full.teacher.channel) || '',
    lecture: {
      youtubeId: lecture.youtube_id || '',
      title: lecture.title_ar || '',
      chapter: lecture.chapter_ar || '',
      unit: lecture.unit_ar || '',
      lesson: lecture.lesson_ar || '',
      url: lecture.url || (lecture.youtube_id ? `https://www.youtube.com/watch?v=${lecture.youtube_id}` : ''),
      durationSeconds: lecture.duration_seconds || null,
    },
    kind,
    kindLabel: meta.kind_label_ar || '',
    scopeRef: meta.scope_ref_ar || '',
    unit: meta.unit_ar || lecture.unit_ar || '',
    term: meta.term_ar || '',
    lectureIds: Array.isArray(meta.lecture_ids) ? meta.lecture_ids : [],
    durationsRaw,
    durations: durationsRaw || KIND_DURATIONS[kind] || [90, 120],
    difficulty: meta.difficulty || 'medium_hard',
    instructions: meta.instructions_ar || '',
    sources: meta.sources_ar || [],
    marks: {
      mcq: (meta.mcq && Number(meta.mcq.marks)) || mcqQuestions.reduce((s, q) => s + Number(q.marks || 0), 0),
      essay: (meta.essay && Number(meta.essay.marks)) || essayQuestions.reduce((s, q) => s + Number(q.marks || 0), 0),
    },
    totalMarks: Number(meta.total_marks || 0) || questions.reduce((s, q) => s + Number(q.marks || 0), 0),
    passages,
    questions: questions.map(normaliseQuestion),          // private — grading + answer key
    publicQuestions: checked.map((c) => normaliseQuestion(c.question)), // student copy
    answerKeyPdf: fs.existsSync(path.join(dir, 'answer-key.pdf')) ? path.join(dir, 'answer-key.pdf') : null,
    indexEntry: indexEntry || null,
  };
}

function loadBanks(rootDir) {
  const exams = new Map();
  let entries = [];

  const indexPath = path.join(rootDir, 'index.json');
  if (fs.existsSync(indexPath)) {
    try {
      const index = readJson(indexPath);
      entries = (index.exams || []).map((e) => ({ dir: path.join(rootDir, e.dir), entry: e }));
    } catch (err) {
      console.error(`[lecture-exams] index.json: ${err.message}`);
    }
  }

  // Walk the tree as well: a batch can arrive without an updated index.json, and
  // an exam that exists on disk must never be invisible on the site.
  const walk = (dir) => {
    let items = [];
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      return;
    }
    for (const item of items) {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) {
        if (fs.existsSync(path.join(full, 'exam.json'))) {
          if (!entries.some((e) => path.resolve(e.dir) === path.resolve(full))) entries.push({ dir: full, entry: null });
        } else {
          walk(full);
        }
      }
    }
  };
  walk(rootDir);

  for (const { dir, entry } of entries) {
    try {
      const exam = loadExam(dir, entry);
      if (exam) exams.set(exam.slug, exam);
    } catch (err) {
      console.error(`[lecture-exams] could not load ${dir}: ${err.message}`);
    }
  }

  if (!exams.size) console.error(`[lecture-exams] no exams found under ${rootDir}`);
  return exams;
}

module.exports = { loadBanks, loadExam, KIND_DURATIONS };
