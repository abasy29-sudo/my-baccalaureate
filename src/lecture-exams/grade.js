'use strict';
/**
 * Grading for `mybac-exam/v1` exams.
 *
 * MCQ: the bank stores the correct option key (أ/ب/ج/د); a correct answer adds
 * that question's marks. Essay: each essay carries marking_points, each with its
 * own marks. We score a point as met when the student's answer covers enough of
 * its keywords, and the suggested mark is the sum of the met points' marks.
 * That number is a *suggestion* — the result page lets it be adjusted, and the
 * UI says so.
 */

const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const STOP_WORDS = new Set([
  'في', 'من', 'على', 'الى', 'إلى', 'عن', 'أن', 'ان', 'إن', 'التي', 'الذي', 'هذا', 'هذه',
  'ذلك', 'تلك', 'مع', 'ثم', 'قد', 'كان', 'كانت', 'هو', 'هي', 'ما', 'لا', 'و', 'أو', 'او',
  'the', 'and', 'that', 'with', 'from', 'this', 'into', 'for', 'not',
]);

function normalise(value) {
  return String(value == null ? '' : value)
    .replace(TASHKEEL, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(text) {
  return normalise(text).split(' ').filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function makeMatcher(answer) {
  const words = new Set(tokens(answer));
  return (word) => {
    if (words.has(word)) return true;
    for (const w of words) {
      if (w.length > word.length && w.length - word.length <= 3 && w.endsWith(word)) return true;
      if (word.length > w.length && word.length - w.length <= 3 && word.endsWith(w)) return true;
    }
    return false;
  };
}

function pointHit(pointText, answer, matcher) {
  const words = tokens(pointText);
  if (!words.length) return false;
  const found = words.filter(matcher).length;
  return found / words.length >= 0.6;
}

function suggestEssayMark(question, answer) {
  const text = String(answer == null ? '' : answer).trim();
  const points = question.markingPoints || [];
  const maxMarks = Number(question.marks || 0);
  if (!points.length) {
    // No marking points in the bank: fall back to a length-based nudge, flagged as rough.
    return { mark: text ? Math.min(maxMarks, Math.round((maxMarks * 0.4) * 2) / 2) : 0, hits: [], rough: true };
  }
  const matcher = makeMatcher(text);
  const hits = points.map((p) => (text.length >= 15 ? pointHit(p.text, text, matcher) : false));
  const mark = points.reduce((sum, p, i) => sum + (hits[i] ? p.marks : 0), 0);
  return { mark: Math.min(maxMarks, Math.round(mark * 2) / 2), hits, rough: false };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function gradeAttempt(exam, attempt) {
  const answers = attempt.answers || {};
  // A retry attempt grades only the questions it carries (attempt.subset).
  const subset = Array.isArray(attempt.subset) && attempt.subset.length ? attempt.subset : null;
  const pool = subset ? exam.questions.filter((q) => subset.includes(q.id)) : exam.questions;
  const mcqQuestions = pool.filter((q) => q.type === 'mcq');
  const essayQuestions = pool.filter((q) => q.type === 'essay');
  const mcqMax = mcqQuestions.reduce((sum, q) => sum + Number(q.marks || 0), 0);
  const essayMax = essayQuestions.reduce((sum, q) => sum + Number(q.marks || 0), 0);

  let mcqScore = 0;
  const mcqDetail = mcqQuestions.map((q) => {
    const picked = answers[q.id] || null;
    const correct = picked === q.answer;
    if (correct) mcqScore += q.marks;
    return { id: q.id, no: q.no, picked, answer: q.answer, correct, marks: q.marks };
  });

  const essayDetail = essayQuestions.map((q) => {
    const answer = answers[q.id] || '';
    const suggestion = suggestEssayMark(q, answer);
    const stored = attempt.essayMarks && attempt.essayMarks[q.id];
    const mark = typeof stored === 'number' ? stored : suggestion.mark;
    return {
      id: q.id,
      no: q.no,
      marks: q.marks,
      answer,
      mark,
      suggested: suggestion.mark,
      hits: suggestion.hits,
      rough: !!suggestion.rough,
      adjusted: typeof stored === 'number' && stored !== suggestion.mark,
    };
  });

  const essayScore = essayDetail.reduce((sum, e) => sum + Number(e.mark || 0), 0);

  return {
    mcq: { correct: mcqDetail.filter((d) => d.correct).length, total: mcqQuestions.length, marks: mcqMax, score: round2(mcqScore) },
    essay: { marks: essayMax, score: round2(essayScore), count: essayQuestions.length },
    total: round2(mcqScore + essayScore),
    max: subset ? round2(mcqMax + essayMax) : (exam.totalMarks || (exam.marks.mcq + exam.marks.essay)),
    retry: !!subset,
    mcqDetail,
    essayDetail,
    gradedAt: new Date().toISOString(),
  };
}

module.exports = { gradeAttempt, suggestEssayMark, normalise };
