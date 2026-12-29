'use strict';
/* Study hall — in-process state for one Railway instance.
   Real people only: a desk exists because a signed-in student is sitting in it. */

const CAPACITY = 12;
const MIN_MINUTES = 5;
const MAX_MINUTES = 240;

/** userId -> session */
const desks = new Map();

function sweep(now) {
  for (const [id, s] of desks) {
    const end = s.endsAt + (s.breakStartedAt ? now - s.breakStartedAt : 0);
    if (end <= now) desks.delete(id);
  }
}

function clampMinutes(m) {
  const n = Number(m) || 0;
  return Math.max(MIN_MINUTES, Math.min(MAX_MINUTES, Math.round(n)));
}

function join(user, subject, minutes) {
  const now = Date.now();
  sweep(now);
  const existing = desks.get(user.id);
  const taken = new Set(Array.from(desks.values()).filter((s) => s.userId !== user.id).map((s) => s.desk));
  let desk = existing ? existing.desk : 0;
  if (!desk) {
    for (let i = 1; i <= CAPACITY; i++) { if (!taken.has(i)) { desk = i; break; } }
  }
  if (!desk) return { ok: false, error: 'full' };
  const session = {
    userId: user.id,
    name: user.name,
    avatar: user.avatar_color,
    desk,
    subjectId: subject ? subject.id : null,
    subject: subject ? subject.name_ar : 'مذاكرة حرة',
    subjectEn: subject ? subject.name_en : 'Free study',
    startedAt: existing ? existing.startedAt : now,
    endsAt: now + clampMinutes(minutes) * 60000,
    breakStartedAt: null,
    breakMs: 0,
  };
  desks.set(user.id, session);
  return { ok: true, session };
}

function leave(userId) { return desks.delete(userId); }

function setBreak(userId, on) {
  const s = desks.get(userId);
  if (!s) return null;
  const now = Date.now();
  if (on && !s.breakStartedAt) { s.breakStartedAt = now; }
  if (!on && s.breakStartedAt) { s.breakMs += now - s.breakStartedAt; s.endsAt += now - s.breakStartedAt; s.breakStartedAt = null; }
  return s;
}

function snapshot(userId, lang) {
  const now = Date.now();
  sweep(now);
  const list = Array.from(desks.values())
    .sort((a, b) => a.desk - b.desk)
    .map((s) => ({
      desk: s.desk,
      name: s.name,
      avatar: s.avatar,
      subject: lang === 'en' ? s.subjectEn : s.subject,
      endsAt: s.endsAt + (s.breakStartedAt ? now - s.breakStartedAt : 0),
      onBreak: Boolean(s.breakStartedAt),
      mine: s.userId === userId,
    }));
  const mine = desks.get(userId);
  return {
    capacity: CAPACITY,
    online: list.length,
    desks: list,
    mine: mine
      ? {
          desk: mine.desk,
          subject: lang === 'en' ? mine.subjectEn : mine.subject,
          endsAt: mine.endsAt + (mine.breakStartedAt ? now - mine.breakStartedAt : 0),
          onBreak: Boolean(mine.breakStartedAt),
          startedAt: mine.startedAt,
        }
      : null,
  };
}

module.exports = { CAPACITY, MIN_MINUTES, MAX_MINUTES, join, leave, setBreak, snapshot, sweep };
