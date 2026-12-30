'use strict';
/**
 * Bank loader for the `mybac-exam/v1` format produced by the question-bank agent.
 *
 * Layout (index.json is the source of truth when present):
 *   exams/
 *     index.json                 entries: exam_id, scope, subject, youtube_id,
 *                                teacher_ar, dir, files{exam, public, answer_pdf}
 *     <subject>/<exam-dir>/
 *       exam.json                one exam per folder…
 *       exam.<youtube_id>.json   …or one exam per teacher/lecture variant
 *       exam.public*.json        the student copy (no answers)
 *       passages/p1.png
 *       answer-key.pdf
 *
 * The paper is rendered from the public copy; grading and the answer key read the
 * full one. If a public file leaks an answer field the loader strips it and logs
 * loudly, so the lock never depends on the bank being perfect.
 */
const fs = require('fs');
const path = require('path');

const KIND_DURATIONS = { lecture: [90, 120], unit: [120, 180], term: [180, 240], custom: [90, 120] };
const SECRET_KEYS = ['answer', 'explanation_ar', 'model_answer_ar', 'marking_points', 'marking_notes_ar'];

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/**
 * Exam kind. The bank names it (`exam.scope`, or `exam.kind`/`type` on older
 * files); if it doesn't we infer it from the question count so nothing lands in
 * the wrong section.
 */
function detectKind(meta, questions) {
  const raw = String(meta.scope || meta.kind || meta.type || meta.exam_type || '').toLowerCase();
  if (['lecture', 'lesson', 'unit', 'term', 'custom'].includes(raw)) return raw === 'lesson' ? 'lecture' : raw;
  const n = questions.length;
  if (n >= 90) return 'term';
  if (n > 45) return 'unit';
  return 'lecture';
}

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

/**
 * Load one exam file. `paths.exam` is the full exam, `paths.public` the student
 * copy (optional — a stripped projection is used when it is missing).
 */
function loadExam(paths, entry) {
  if (!fs.existsSync(paths.exam)) return null;
  const full = readJson(paths.exam);
  // Only real exam files: this keeps schema/*.json and exam.public.*.json out.
  if (full.schema !== 'mybac-exam/v1' || !Array.isArray(full.questions) || !full.questions.length) return null;
  const questions = full.questions;
  const dir = path.dirname(paths.exam);

  let publicQuestions = questions;
  const publicPath = paths.public && fs.existsSync(paths.public) ? paths.public : null;
  if (publicPath) {
    try {
      const pub = readJson(publicPath);
      if (Array.isArray(pub.questions) && pub.questions.length === questions.length) {
        publicQuestions = pub.questions;
      } else if (Array.isArray(pub.questions)) {
        console.error(`[lecture-exams] ${publicPath}: ${pub.questions.length} public questions vs ${questions.length} — using a stripped copy`);
      }
    } catch (err) {
      console.error(`[lecture-exams] ${publicPath}: ${err.message} — falling back to a stripped copy`);
    }
  }

  const checked = stripSecrets(publicQuestions);
  const leaks = checked.filter((c) => c.leaked).length;
  if (leaks) {
    console.error(`[lecture-exams] ${paths.exam}: ${leaks} public questions carried answers — stripped before serving`);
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

  // Every lecture video this exam belongs to: its own, plus any the file lists.
  const ids = [
    (entry && entry.youtube_id) || lecture.youtube_id || '',
    ...(Array.isArray(meta.lecture_ids) ? meta.lecture_ids : []),
    ...(Array.isArray(lecture.lecture_ids) ? lecture.lecture_ids : []),
  ].filter(Boolean);

  const answerKeyPdf = (entry && entry.files && entry.files.answer_pdf && path.resolve(path.dirname(paths.exam), '..', '..', entry.files.answer_pdf))
    || path.join(dir, 'answer-key.pdf');

  return {
    examId: (entry && entry.exam_id) || full.exam_id,
    slug: (entry && entry.exam_id) || full.exam_id,
    dir,
    title: meta.title_ar || lecture.title_ar || (entry && entry.title_ar) || full.exam_id,
    subject: (full.subject && full.subject.name_ar) || '',
    subjectSlug: (full.subject && full.subject.slug) || '',
    teacher: (entry && entry.teacher_ar) || (full.teacher && full.teacher.name_ar) || '',
    teacherChannel: (full.teacher && full.teacher.channel) || '',
    lecture: {
      youtubeId: (entry && entry.youtube_id) || lecture.youtube_id || '',
      youtubeIds: [...new Set(ids)],
      title: lecture.title_ar || (entry && entry.title_ar) || '',
      chapter: lecture.chapter_ar || '',
      unit: lecture.unit_ar || '',
      lesson: lecture.lesson_ar || '',
      url: lecture.url || ((entry && entry.youtube_id) || lecture.youtube_id
        ? `https://www.youtube.com/watch?v=${(entry && entry.youtube_id) || lecture.youtube_id}`
        : ''),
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
    questions: questions.map(normaliseQuestion),                 // private: grading + answer key
    publicQuestions: checked.map((c) => normaliseQuestion(c.question)), // student copy
    answerKeyPdf: fs.existsSync(answerKeyPdf) ? answerKeyPdf : (fs.existsSync(path.join(dir, 'answer-key.pdf')) ? path.join(dir, 'answer-key.pdf') : null),
    indexEntry: entry || null,
  };
}

function publicPathFor(examPath, dir) {
  const base = path.basename(examPath);
  if (base === 'exam.json') return path.join(dir, 'exam.public.json');
  const m = base.match(/^exam\.(.+)\.json$/);
  if (m) return path.join(dir, `exam.public.${m[1]}.json`);
  return path.join(dir, 'exam.public.json');
}

function loadBanks(rootDir) {
  const exams = new Map();
  exams.problems = [];
  const seenFiles = new Set();
  const entries = [];

  const indexPath = path.join(rootDir, 'index.json');
  if (fs.existsSync(indexPath)) {
    try {
      const index = readJson(indexPath);
      for (const e of index.exams || []) {
        const examPath = e.files && e.files.exam ? path.resolve(rootDir, e.files.exam) : path.resolve(rootDir, e.dir || '', 'exam.json');
        const publicPath = e.files && e.files.public ? path.resolve(rootDir, e.files.public) : publicPathFor(examPath, path.dirname(examPath));
        entries.push({ examPath, publicPath, entry: e });
      }
    } catch (err) {
      console.error(`[lecture-exams] index.json: ${err.message}`);
    }
  }

  const coveredDirs = new Set();
  const add = (examPath, publicPath, entry) => {
    const key = path.resolve(examPath);
    if (seenFiles.has(key)) return;
    seenFiles.add(key);
    coveredDirs.add(path.dirname(path.resolve(examPath)));
    try {
      const exam = loadExam({ exam: examPath, public: publicPath }, entry);
      if (!exam) return;
      let slug = exam.slug;
      if (exams.has(slug)) {
        // Two files claiming the same exam_id must both stay reachable.
        slug = `${slug}--${(exam.lecture.youtubeId || path.basename(path.dirname(examPath))).slice(0, 24)}`;
        exam.slug = slug;
      }
      exam.examId = slug;
      exams.set(slug, exam);
    } catch (err) {
      exams.problems.push(`${examPath}: ${err.message}`);
      console.error(`[lecture-exams] could not load ${examPath}: ${err.message}`);
    }
  };

  for (const { examPath, publicPath, entry } of entries) add(examPath, publicPath, entry);

  // Walk as well: a batch can arrive without an updated index, and an exam that
  // exists on disk must never be invisible on the site.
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
        walk(full);
        continue;
      }
      if (item.name.startsWith('exam.public')) continue;
      if (!/^exam(\.[\w-]+)?\.json$/.test(item.name)) continue;
      // A folder the index already describes is loaded from the index only, so a
      // leftover plain exam.json next to per-teacher copies never duplicates it.
      if (item.name === 'exam.json' && coveredDirs.has(path.resolve(dir))) continue;
      add(full, publicPathFor(full, dir), null);
    }
  };
  walk(rootDir);

  if (!exams.size) {
    exams.problems.push(`no exams found under ${rootDir}`);
    console.error(`[lecture-exams] no exams found under ${rootDir}`);
  }
  return exams;
}

module.exports = { loadBanks, loadExam, KIND_DURATIONS };
