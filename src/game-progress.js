'use strict';
/* ── تقدّم «ذاكر والعب»: XP، مستويات، شارات، أخطاء، لوحة صدارة ─────────
   كل الحساب هنا عشان الصفحة والسيرفر يستخدموا نفس القواعد. */

const BADGES = [
  { key: 'first', ar: 'أول خطوة', en: 'First step', icon: 'play', hint_ar: 'العب أول لعبة' },
  { key: 'streak5', ar: 'خمسة على التوالي', en: 'Five in a row', icon: 'spark', hint_ar: '٥ إجابات صح ورا بعض' },
  { key: 'streak10', ar: 'عشرة على التوالي', en: 'Ten in a row', icon: 'flag', hint_ar: '١٠ إجابات صح ورا بعض' },
  { key: 'perfect', ar: 'كامل العدد', en: 'Perfect round', icon: 'check', hint_ar: 'جولة كاملة من غير ولا غلطة' },
  { key: 'blitz20', ar: 'سرعة البرق', en: 'Blitz', icon: 'chart', hint_ar: '٢٠ إجابة صح في تحدي ٦٠ ثانية' },
  { key: 'mistakes_clear', ar: 'صفّيت حسابك', en: 'Clean slate', icon: 'edit', hint_ar: 'خلّص تحدي الأخطاء كله صح' },
  { key: 'games25', ar: 'مدمن مذاكرة', en: 'Regular', icon: 'cards', hint_ar: '٢٥ لعبة' },
  { key: 'correct100', ar: 'مية صح', en: 'Century', icon: 'bank', hint_ar: '١٠٠ إجابة صح' },
  { key: 'level5', ar: 'مستوى ٥', en: 'Level 5', icon: 'chart', hint_ar: 'اوصل للمستوى ٥' },
  { key: 'level10', ar: 'مستوى ١٠', en: 'Level 10', icon: 'shield', hint_ar: 'اوصل للمستوى ١٠' },
];
const BADGE_MAP = Object.fromEntries(BADGES.map((b) => [b.key, b]));

/* كل مستوى بيحتاج ٢٥٠ نقطة زيادة عن اللي قبله: L2=250, L3=750, L4=1500 … */
function xpForLevel(level) {
  const l = Math.max(1, Math.floor(Number(level) || 1));
  return 125 * (l - 1) * l;
}
function levelFor(xp) {
  const x = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 1;
  while (level < 99 && x >= xpForLevel(level + 1)) level += 1;
  return level;
}
function levelProgress(xp) {
  const x = Math.max(0, Math.floor(Number(xp) || 0));
  const level = levelFor(x);
  const base = xpForLevel(level);
  const next = xpForLevel(level + 1);
  const span = Math.max(1, next - base);
  return { level, xp: x, into: x - base, span, next, pct: Math.max(0, Math.min(100, Math.round(((x - base) / span) * 100))) };
}

function ensureProfile(db, userId) {
  db.prepare(`INSERT INTO game_profiles(user_id, xp, games, correct, answered, best_streak, updated_at)
    VALUES(?,0,0,0,0,0,?)
    ON CONFLICT(user_id) DO NOTHING`).run(userId, new Date().toISOString());
  return db.prepare('SELECT * FROM game_profiles WHERE user_id = ?').get(userId);
}

function badgesFor(db, userId) {
  return db.prepare('SELECT badge, earned_at FROM game_badges WHERE user_id = ? ORDER BY earned_at').all(userId);
}

/* بيسجّل جولة كاملة ويرجّع التغيير (XP/مستوى/شارات جديدة) */
function recordGame(db, userId, payload) {
  const p = payload || {};
  const correct = Math.max(0, Math.min(500, Math.floor(Number(p.correct) || 0)));
  const answered = Math.max(correct, Math.min(500, Math.floor(Number(p.answered) || correct)));
  const bestStreak = Math.max(0, Math.min(500, Math.floor(Number(p.bestStreak) || 0)));
  const score = Math.max(0, Math.min(100000, Math.floor(Number(p.score) || 0)));
  const mode = ['normal', 'blitz', 'mistakes', 'lesson'].includes(String(p.mode)) ? String(p.mode) : 'normal';
  const now = new Date().toISOString();

  const before = ensureProfile(db, userId);
  const xpBefore = Number(before.xp) || 0;
  const levelBefore = levelFor(xpBefore);
  const xpAfter = xpBefore + score;
  const levelAfter = levelFor(xpAfter);

  db.prepare(`UPDATE game_profiles SET xp = ?, games = games + 1, correct = correct + ?,
      answered = answered + ?, best_streak = MAX(best_streak, ?), updated_at = ? WHERE user_id = ?`)
    .run(xpAfter, correct, answered, bestStreak, now, userId);

  /* الأخطاء: بنسجّل اللي غلط، وبنشيل اللي جاوب عليه صح في تحدي الأخطاء */
  const mistakes = Array.isArray(p.mistakes) ? p.mistakes.slice(0, 200) : [];
  for (const m of mistakes) {
    const qid = Number(m && m.id);
    if (!qid) continue;
    db.prepare('INSERT OR IGNORE INTO game_mistakes(user_id, question_id, subject, created_at) VALUES(?,?,?,?)')
      .run(userId, qid, String((m && m.subject) || ''), now);
  }
  if (mode === 'mistakes') {
    for (const qid of Array.isArray(p.cleared) ? p.cleared.slice(0, 200) : []) {
      const id = Number(qid);
      if (id) db.prepare('DELETE FROM game_mistakes WHERE user_id = ? AND question_id = ?').run(userId, id);
    }
  }

  const after = db.prepare('SELECT * FROM game_profiles WHERE user_id = ?').get(userId);
  const have = new Set(badgesFor(db, userId).map((b) => b.badge));
  const want = [];
  if (Number(after.games) >= 1) want.push('first');
  if (bestStreak >= 5 || Number(after.best_streak) >= 5) want.push('streak5');
  if (bestStreak >= 10 || Number(after.best_streak) >= 10) want.push('streak10');
  if (answered >= 10 && correct === answered && mode !== 'mistakes') want.push('perfect');
  if (mode === 'blitz' && correct >= 20) want.push('blitz20');
  if (mode === 'mistakes' && answered > 0 && correct === answered) want.push('mistakes_clear');
  if (Number(after.games) >= 25) want.push('games25');
  if (Number(after.correct) >= 100) want.push('correct100');
  if (levelAfter >= 5) want.push('level5');
  if (levelAfter >= 10) want.push('level10');

  const insertBadge = db.prepare('INSERT OR IGNORE INTO game_badges(user_id, badge, earned_at) VALUES(?,?,?)');
  const newBadges = [];
  for (const key of want) {
    if (have.has(key) || !BADGE_MAP[key]) continue;
    const r = insertBadge.run(userId, key, now);
    if (r.changes) newBadges.push(BADGE_MAP[key]);
  }

  return {
    ok: true,
    xp: xpAfter,
    gained: score,
    level: levelAfter,
    levelUp: levelAfter > levelBefore,
    progress: levelProgress(xpAfter),
    newBadges,
    badges: badgesFor(db, userId).map((b) => ({ ...BADGE_MAP[b.badge], earned_at: b.earned_at })),
  };
}

function profile(db, userId) {
  const row = ensureProfile(db, userId);
  const p = levelProgress(row.xp);
  const mistakes = db.prepare('SELECT COUNT(*) AS c FROM game_mistakes WHERE user_id = ?').get(userId).c;
  const rank = db.prepare('SELECT COUNT(*) + 1 AS r FROM game_profiles WHERE xp > ?').get(Number(row.xp) || 0).r;
  return {
    xp: Number(row.xp) || 0,
    games: Number(row.games) || 0,
    correct: Number(row.correct) || 0,
    answered: Number(row.answered) || 0,
    bestStreak: Number(row.best_streak) || 0,
    mistakes,
    rank,
    progress: p,
    badges: badgesFor(db, userId).map((b) => ({ ...BADGE_MAP[b.badge], earned_at: b.earned_at })),
    allBadges: BADGES,
  };
}

function leaderboard(db, userId, limit = 20) {
  const rows = db.prepare(`
    SELECT p.user_id, p.xp, p.games, p.best_streak, u.name
    FROM game_profiles p JOIN users u ON u.id = p.user_id
    WHERE p.xp > 0 AND u.blocked = 0
    ORDER BY p.xp DESC, p.games ASC LIMIT ?`).all(Math.max(3, Math.min(50, Number(limit) || 20)));
  const out = rows.map((r, i) => ({
    rank: i + 1,
    name: r.name,
    xp: Number(r.xp) || 0,
    level: levelFor(r.xp),
    games: Number(r.games) || 0,
    bestStreak: Number(r.best_streak) || 0,
    me: Number(r.user_id) === Number(userId),
  }));
  if (!out.some((r) => r.me)) {
    const mine = db.prepare('SELECT xp, games, best_streak FROM game_profiles WHERE user_id = ?').get(userId);
    if (mine && Number(mine.xp) > 0) {
      const rank = db.prepare('SELECT COUNT(*) + 1 AS r FROM game_profiles WHERE xp > ?').get(Number(mine.xp)).r;
      out.push({ rank, name: 'أنت', xp: Number(mine.xp), level: levelFor(mine.xp), games: Number(mine.games), bestStreak: Number(mine.best_streak), me: true });
    }
  }
  return out;
}

module.exports = { BADGES, BADGE_MAP, xpForLevel, levelFor, levelProgress, recordGame, profile, leaderboard };
