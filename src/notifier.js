'use strict';
/* The notification clock. Runs inside the web process once a minute and sends a push only
   when there is a real reason: a prayer about to be called, a lesson in half an hour, or
   flashcards that are actually due. Nothing is sent at night, and nothing is sent to anyone
   but the account's own devices. */
const { db, now } = require('./db');
const push = require('./push');
const prayer = require('./prayer');
const { config } = require('./config');

const PRAYER_LEAD_MIN = 10;
const LESSON_LEAD_MIN = 30;
const CARD_STAGES_DAYS = [3, 7, 14];
const TICK_MS = 60 * 1000;

let running = false;
let timer = null;

function inQuiet(user, minutes) {
  const from = Number(user.quiet_from);
  const to = Number(user.quiet_to);
  if (!isFinite(from) || !isFinite(to) || from === to) return false;
  if (from < to) return minutes >= from && minutes < to;
  return minutes >= from || minutes < to;
}

function state(userId) {
  let row = db.prepare('SELECT * FROM notif_state WHERE user_id = ?').get(userId);
  if (!row) {
    db.prepare('INSERT OR IGNORE INTO notif_state(user_id) VALUES(?)').run(userId);
    row = db.prepare('SELECT * FROM notif_state WHERE user_id = ?').get(userId);
  }
  return row;
}

function pushUserIds() {
  return db.prepare('SELECT DISTINCT user_id FROM push_subs').all().map((r) => r.user_id);
}

function deliver(user, payload) {
  try {
    db.prepare('INSERT INTO notifications(user_id, title, body, href, created_at) VALUES(?,?,?,?,?)')
      .run(user.id, String(payload.title || '').slice(0, 160), String(payload.body || '').slice(0, 400), String(payload.url || '/'), now());
  } catch (e) { /* the in-app copy is a bonus, never a reason to skip the push */ }
  return push.send(user.id, payload);
}

async function checkPrayer(user, local) {
  if (!Number(user.notif_prayer)) return;
  const times = await prayer.timesFor(user, local.date);
  if (!times) return;
  const st = state(user.id);
  for (const p of prayer.PRAYERS) {
    const at = prayer.toMin(times[p.key]);
    if (at == null) continue;
    const lead = at - PRAYER_LEAD_MIN;
    if (local.minutes < lead || local.minutes > lead + 4) continue;
    const stamp = `${local.date}|${p.key}`;
    if (st.prayer_sent === stamp) continue;
    await deliver(user, {
      title: 'صلي على النبي ﷺ',
      body: `فاضل ${PRAYER_LEAD_MIN} دقايق لأذان ${p.ar} — ${times[p.key]}.`,
      url: '/settings#notify',
      tag: 'prayer-' + p.key,
      requireInteraction: true,
    });
    db.prepare('UPDATE notif_state SET prayer_sent = ? WHERE user_id = ?').run(stamp, user.id);
    return;
  }
}

async function checkLessons(user, local) {
  if (!Number(user.notif_lessons)) return;
  if (inQuiet(user, local.minutes)) return;
  const slots = db.prepare('SELECT * FROM lesson_slots WHERE user_id = ? AND day = ?').all(user.id, local.weekday);
  if (!slots.length) return;
  const st = state(user.id);
  for (const slot of slots) {
    const lead = Number(slot.start_min) - LESSON_LEAD_MIN;
    if (local.minutes < lead || local.minutes > lead + 4) continue;
    const stamp = `${slot.id}|${local.date}`;
    if (st.lesson_sent === stamp) continue;
    const name = slot.title || slot.teacher || 'درس';
    await deliver(user, {
      title: 'فاضل نص ساعة على درس',
      body: `${name}${slot.teacher ? ' — ' + slot.teacher : ''}، الساعة ${String(Math.floor(slot.start_min / 60)).padStart(2, '0')}:${String(slot.start_min % 60).padStart(2, '0')}.`,
      url: '/schedule',
      tag: 'lesson-' + slot.id,
    });
    db.prepare('UPDATE notif_state SET lesson_sent = ? WHERE user_id = ?').run(stamp, user.id);
    return;
  }
}

/* A new lecture or a new booklet in a subject the student actually studies. */
async function checkNewContent(user, local) {
  if (!Number(user.notif_lessons)) return;
  if (inQuiet(user, local.minutes)) return;
  const st = state(user.id);
  const newestLecture = db.prepare('SELECT COALESCE(MAX(id), 0) AS n FROM lectures WHERE published = 1').get().n;
  const newestFile = db.prepare('SELECT COALESCE(MAX(id), 0) AS n FROM files WHERE published = 1').get().n;
  if (!Number(st.content_init)) {
    db.prepare('UPDATE notif_state SET content_lecture = ?, content_file = ?, content_init = 1 WHERE user_id = ?')
      .run(newestLecture, newestFile, user.id);
    return;
  }
  const since = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  if (Number(st.content_lecture) < newestLecture) {
    const row = db.prepare(`SELECT le.id, le.title, s.name_ar AS sub, t.name AS teacher
      FROM lectures le LEFT JOIN subjects s ON s.id = le.subject_id LEFT JOIN teachers t ON t.id = le.teacher_id
      WHERE le.published = 1 AND le.id > ? AND le.created_at >= ? ORDER BY le.id DESC LIMIT 1`).get(st.content_lecture, since);
    if (row) {
      await deliver(user, {
        title: 'محاضرة جديدة نزلت',
        body: `${row.title}${row.teacher ? ' — ' + row.teacher : ''}${row.sub ? ' (' + row.sub + ')' : ''}`,
        url: '/lectures/' + row.id,
        tag: 'lec-' + row.id,
      });
    }
    db.prepare('UPDATE notif_state SET content_lecture = ? WHERE user_id = ?').run(newestLecture, user.id);
  }
  if (Number(st.content_file) < newestFile) {
    const row = db.prepare(`SELECT f.id, f.title_ar, s.name_ar AS sub FROM files f LEFT JOIN subjects s ON s.id = f.subject_id
      WHERE f.published = 1 AND f.id > ? AND f.created_at >= ? ORDER BY f.id DESC LIMIT 1`).get(st.content_file, since);
    if (row) {
      await deliver(user, {
        title: 'مذكرة جديدة نزلت',
        body: `${row.title_ar}${row.sub ? ' (' + row.sub + ')' : ''}`,
        url: '/library/f/' + row.id,
        tag: 'file-' + row.id,
      });
    }
    db.prepare('UPDATE notif_state SET content_file = ? WHERE user_id = ?').run(newestFile, user.id);
  }
}

async function checkCards(user, local) {
  if (!Number(user.notif_cards)) return;
  const due = db.prepare('SELECT COUNT(*) AS c FROM cards WHERE user_id = ? AND due_at <= ?').get(user.id, now()).c;
  const st = state(user.id);
  if (!due) {
    if (st.cards_stage || st.cards_next_at) db.prepare('UPDATE notif_state SET cards_stage = 0, cards_next_at = NULL WHERE user_id = ?').run(user.id);
    return;
  }
  if (inQuiet(user, local.minutes)) return;
  if (st.cards_next_at && new Date(st.cards_next_at).getTime() > Date.now()) return;
  const first = db.prepare('SELECT front FROM cards WHERE user_id = ? AND due_at <= ? ORDER BY due_at LIMIT 1').get(user.id, now());
  const question = String((first && first.front) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  await deliver(user, {
    title: `عندك ${due} بطاقة مستحقة للمراجعة`,
    body: question ? `اسأل نفسك: ${question}` : 'افتح المراجعة وخلّص المستحق النهاردة.',
    url: '/cards/review',
    tag: 'cards-due',
    requireInteraction: true,
  });
  const stage = Math.min(Number(st.cards_stage) || 0, CARD_STAGES_DAYS.length - 1);
  const days = CARD_STAGES_DAYS[stage];
  const next = new Date(Date.now() + days * 86400000).toISOString();
  db.prepare('UPDATE notif_state SET cards_stage = ?, cards_next_at = ? WHERE user_id = ?')
    .run(Math.min(stage + 1, CARD_STAGES_DAYS.length - 1), next, user.id);
}

/* A motivational card, at most twice a day: one in the morning window, one in the evening.
   Nothing before 07:00 or after 22:00, nothing during the user's own quiet hours, and
   nothing at all when the reminder is switched off. */
const MOTIVATION_WINDOWS = [[480, 660], [1080, 1290]]; /* 08:00-11:00 and 18:00-21:30 */

async function checkMotivation(user, local) {
  if (!Number(user.notif_motivation)) return;
  if (inQuiet(user, local.minutes)) return;
  if (local.minutes < 420 || local.minutes >= 1320) return; /* the 07:00-22:00 rule */
  let slot = -1;
  for (let i = 0; i < MOTIVATION_WINDOWS.length; i += 1) {
    const w = MOTIVATION_WINDOWS[i];
    if (local.minutes >= w[0] && local.minutes <= w[1]) { slot = i; break; }
  }
  if (slot < 0) return;
  const stamp = `${local.date}|${slot}`;
  const st = state(user.id);
  if (st.motivation_sent === stamp) return;
  const rows = db.prepare('SELECT * FROM motivations WHERE hidden = 0 ORDER BY sort, id').all();
  if (!rows.length) return;
  const seed = Date.parse(local.date + 'T00:00:00Z') / 86400000 + slot * 3;
  const card = rows[Math.abs(Math.floor(seed)) % rows.length];
  const img = String(card.image_path || '');
  const url = img.indexOf('uploads/') === 0
    ? config.publicUrl + '/media/' + img.slice('uploads/'.length)
    : config.publicUrl + (img.charAt(0) === '/' ? img : '/' + img);
  const line = String(user.lang === 'en' ? (card.caption_en || card.caption_ar) : card.caption_ar || '').trim();
  await deliver(user, {
    title: 'صورة تحفيزية',
    body: line || 'نظرة سريعة قبل ما ترجع تكمل.',
    url: '/motivations',
    image: url,
    tag: 'motivation',
  });
  db.prepare('UPDATE notif_state SET motivation_sent = ? WHERE user_id = ?').run(stamp, user.id);
}

async function tick() {
  if (running) return;
  running = true;
  try {
    if (!push.init()) return;
    const ids = pushUserIds();
    if (!ids.length) return;
    for (const id of ids) {
      const user = db.prepare('SELECT * FROM users WHERE id = ? AND blocked = 0').get(id);
      if (!user) continue;
      const local = prayer.localParts(user.tz || 'Africa/Cairo');
      await checkPrayer(user, local);
      await checkLessons(user, local);
      await checkCards(user, local);
      await checkNewContent(user, local);
      await checkMotivation(user, local);
    }
  } catch (err) {
    console.error('notifier tick failed', err.message);
  } finally {
    running = false;
  }
}

function start() {
  if (timer) return;
  if (!push.init()) return;
  timer = setInterval(tick, TICK_MS);
  if (timer.unref) timer.unref();
  setTimeout(tick, 15000).unref();
  console.log('notifier: running');
}

module.exports = { start, tick, inQuiet, checkMotivation, PRAYER_LEAD_MIN, LESSON_LEAD_MIN };
