'use strict';
/* SQLite store for the lecture-exam engine: attempts live in the site's own database
   on the Railway volume, so they survive redeploys (the engine's default JSON file
   would be wiped every deploy). */
const { db, now } = require('./db');

function ensureTable() {
  db.exec(`CREATE TABLE IF NOT EXISTS lecture_exam_attempts (
    id TEXT PRIMARY KEY,
    uid TEXT NOT NULL DEFAULT '',
    exam_id TEXT NOT NULL DEFAULT '',
    submitted INTEGER NOT NULL DEFAULT 0,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS idx_lex_uid ON lecture_exam_attempts(uid)');
}
ensureTable();

const parse = (row) => {
  try { return JSON.parse(row.data); } catch (e) { return null; }
};

module.exports = {
  get(id) {
    const row = db.prepare('SELECT data FROM lecture_exam_attempts WHERE id = ?').get(String(id));
    return row ? parse(row) : null;
  },
  put(attempt) {
    if (!attempt || !attempt.id) return attempt;
    db.prepare(`INSERT INTO lecture_exam_attempts(id, uid, exam_id, submitted, data, updated_at)
      VALUES(?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET uid = excluded.uid, exam_id = excluded.exam_id,
        submitted = excluded.submitted, data = excluded.data, updated_at = excluded.updated_at`)
      .run(String(attempt.id), String(attempt.uid || ''), String(attempt.examId || ''),
        attempt.submittedAt ? 1 : 0, JSON.stringify(attempt), now());
    return attempt;
  },
  byUser(uid) {
    return db.prepare('SELECT data FROM lecture_exam_attempts WHERE uid = ? ORDER BY updated_at DESC LIMIT 200')
      .all(String(uid)).map(parse).filter(Boolean);
  },
  remove(id) {
    db.prepare('DELETE FROM lecture_exam_attempts WHERE id = ?').run(String(id));
  },
  findOpen(uid, examId) {
    const row = db.prepare(`SELECT data FROM lecture_exam_attempts
      WHERE uid = ? AND exam_id = ? AND submitted = 0 ORDER BY updated_at DESC LIMIT 1`)
      .get(String(uid), String(examId));
    return row ? parse(row) : null;
  },
};
