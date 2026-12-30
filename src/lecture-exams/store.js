'use strict';
/**
 * Attempt storage for the lecture-exam engine.
 *
 * Default: a single JSON file (data/lecture-exams.json) so the engine runs with
 * zero dependencies. The deploy agent can pass `options.store` to swap in the
 * site's SQLite tables instead — see README-INTEGRATION.md.
 */
const fs = require('fs');
const path = require('path');

function createStore(dataDir) {
  const file = path.join(dataDir, 'lecture-exams.json');
  let state = { attempts: {} };

  try {
    fs.mkdirSync(dataDir, { recursive: true });
    if (fs.existsSync(file)) {
      const raw = fs.readFileSync(file, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.attempts) state = parsed;
    }
  } catch (err) {
    // A corrupt state file must not take the site down: start clean and say so.
    console.error('[lecture-exams] could not read state file, starting empty:', err.message);
    state = { attempts: {} };
  }

  function persist() {
    const tmp = file + '.tmp';
    try {
      fs.writeFileSync(tmp, JSON.stringify(state, null, 0));
      fs.renameSync(tmp, file);
    } catch (err) {
      console.error('[lecture-exams] could not write state file:', err.message);
    }
  }

  return {
    file,
    get(id) {
      return state.attempts[id] || null;
    },
    put(attempt) {
      state.attempts[attempt.id] = attempt;
      persist();
      return attempt;
    },
    remove(id) {
      if (!state.attempts[id]) return false;
      delete state.attempts[id];
      persist();
      return true;
    },
    byUser(uid) {
      return Object.values(state.attempts)
        .filter((a) => a.uid === uid)
        .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
    },
    all() {
      return Object.values(state.attempts);
    },
    findOpen(uid, examId) {
      return (
        Object.values(state.attempts).find(
          (a) => a.uid === uid && a.examId === examId && !a.submittedAt
        ) || null
      );
    },
  };
}

module.exports = { createStore };
