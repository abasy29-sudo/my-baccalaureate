'use strict';
const { db, now } = require('./db');

function normalize(x) {
  return String(x == null ? '' : x)
    .trim().toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[ًٌٍَُِّْـ]/g, '')
    .replace(/[.,،؛:!؟?"'()\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
function sameAnswer(a, b) {
  return normalize(a) === normalize(b);
}
function keywords(text) {
  return normalize(text).split(' ').filter((w) => w.length > 2);
}

/** Objective questions are right or wrong. Essays get a keyword-coverage score. */
function gradeQuestion(q, given) {
  const answer = String(q.answer || '');
  if (q.type === 'essay') {
    const keys = keywords(answer);
    const hay = ' ' + normalize(given) + ' ';
    const hit = keys.filter((k) => hay.indexOf(' ' + k + ' ') !== -1);
    const score = keys.length ? Math.min(1, hit.length / keys.length) : (normalize(given) ? 1 : 0);
    const missing = keys.filter((k) => hit.indexOf(k) === -1);
    return {
      correct: score >= 0.6 ? 1 : 0,
      score,
      feedback: `كلمات مفتاحية: ${hit.length}/${keys.length}` + (missing.length ? ` · ناقص: ${missing.slice(0, 6).join(', ')}` : '') + ' · ده تقدير آلي بالكلمات، راجعه بنفسك.',
    };
  }
  const ok = sameAnswer(given, answer);
  return { correct: ok ? 1 : 0, score: ok ? 1 : 0, feedback: '' };
}

function saveMistake(userId, q, given) {
  const existing = db.prepare('SELECT * FROM mistakes WHERE user_id = ? AND question_id = ?').get(userId, q.id);
  if (existing) {
    db.prepare('UPDATE mistakes SET given = ?, correct = ?, explanation = ?, times = times + 1, last_at = ? WHERE id = ?')
      .run(given, q.answer, q.explanation, now(), existing.id);
  } else {
    db.prepare('INSERT INTO mistakes(user_id, question_id, subject_id, lesson_id, prompt, type, options, given, correct, explanation, times, first_at, last_at) VALUES(?,?,?,?,?,?,?,?,?,?,1,?,?)')
      .run(userId, q.id, q.subject_id, q.lesson_id, q.prompt, q.type, q.options, given, q.answer, q.explanation, now(), now());
  }
}

module.exports = { normalize, sameAnswer, keywords, gradeQuestion, saveMistake };
