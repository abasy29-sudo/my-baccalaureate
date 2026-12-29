'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { config, isAdminEmail } = require('./src/config');
const { db, now, getSetting, setSetting } = require('./src/db');
const A = require('./src/auth');
const H = require('./src/http');
const V = require('./src/views');
const authPages = require('./src/pages/auth');
const { homePage } = require('./src/pages/home');
const lib = require('./src/pages/library');
const lec = require('./src/pages/lectures');
const misc = require('./src/pages/misc');
const audioPages = require('./src/pages/audio');
const hallPages = require('./src/pages/hall');
const nbPages = require('./src/pages/notebook');
const qPages = require('./src/pages/questions');
const hall = require('./src/hall');
const adminPages = require('./src/admin/pages');
const adminActions = require('./src/admin/actions');

/* ── router ───────────────────────────────────────────────────────── */
const routes = [];
const get = (p, h) => routes.push({ m: 'GET', p, h });
const post = (p, h) => routes.push({ m: 'POST', p, h });

function matchPattern(pattern, pathname) {
  const a = pattern.split('/');
  const b = pathname.split('/');
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) {
      if (!b[i]) return null;
      params[a[i].slice(1)] = decodeURIComponent(b[i]);
    } else if (a[i] !== b[i]) return null;
  }
  return params;
}

/* ── data helpers ─────────────────────────────────────────────────── */
function settingsObj() {
  return {
    site_name: getSetting('site_name', 'My Baccalaureate'),
    site_tagline_ar: getSetting('site_tagline_ar', 'كل مذاكرتك في مكان واحد'),
    site_tagline_en: getSetting('site_tagline_en', 'All your studying in one place'),
    accent: getSetting('accent', '#2f6bff'),
    allow_signups: getSetting('allow_signups', '1'),
    support_email: getSetting('support_email', ''),
  };
}

function subjectRows(user) {
  const rows = db.prepare(`
    SELECT s.*,
      (SELECT COUNT(*) FROM lessons l JOIN units u ON l.unit_id = u.id JOIN terms t ON u.term_id = t.id WHERE t.subject_id = s.id) AS lessons,
      (SELECT COUNT(*) FROM files f JOIN lessons l ON f.lesson_id = l.id JOIN units u ON l.unit_id = u.id JOIN terms t ON u.term_id = t.id WHERE t.subject_id = s.id AND f.published = 1) AS files,
      (SELECT COUNT(*) FROM lectures le WHERE le.subject_id = s.id AND le.published = 1) AS lectures
    FROM subjects s ORDER BY s.sort, s.id`).all();
  return rows.map((s) => {
    let done = 0;
    if (user) {
      const r = db.prepare(`
        SELECT COUNT(*) AS c FROM lecture_progress p JOIN lectures le ON le.id = p.lecture_id
        WHERE p.user_id = ? AND le.subject_id = ? AND p.completed = 1`).get(user.id, s.id);
      done = r ? r.c : 0;
    }
    const pct = s.lectures ? Math.round((done / s.lectures) * 100) : 0;
    return { ...s, done, pct };
  });
}

function unreadCount(userId) {
  if (!userId) return 0;
  const r = db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE (user_id = ? OR user_id IS NULL) AND read_at IS NULL').get(userId);
  return r ? r.c : 0;
}

function homeData(user) {
  const subjects = subjectRows(user);
  const lecturesTotal = db.prepare('SELECT COUNT(*) AS c FROM lectures WHERE published = 1').get().c;
  const lecturesDone = db.prepare('SELECT COUNT(*) AS c FROM lecture_progress WHERE user_id = ? AND completed = 1').get(user.id).c;
  const filesCount = db.prepare('SELECT COUNT(*) AS c FROM files WHERE published = 1').get().c;
  const lessonsCount = db.prepare('SELECT COUNT(*) AS c FROM lessons').get().c;
  const watched = db.prepare('SELECT COALESCE(SUM(position_sec),0) AS s FROM lecture_progress WHERE user_id = ?').get(user.id).s;

  const lastLecture = db.prepare(`
    SELECT le.id, le.title, le.duration_sec, p.position_sec, p.completed, p.updated_at,
           s.name_ar AS subject_ar, s.name_en AS subject_en, t.name AS teacher_name
    FROM lecture_progress p
    JOIN lectures le ON le.id = p.lecture_id
    LEFT JOIN subjects s ON s.id = le.subject_id
    LEFT JOIN teachers t ON t.id = le.teacher_id
    WHERE p.user_id = ? AND le.published = 1
    ORDER BY p.updated_at DESC LIMIT 1`).get(user.id);
  if (lastLecture) {
    const dur = Number(lastLecture.duration_sec) || 0;
    lastLecture.pct = dur ? Math.min(100, Math.round((Number(lastLecture.position_sec) / dur) * 100)) : 0;
    lastLecture.subject_name = user.lang === 'en' ? lastLecture.subject_en : lastLecture.subject_ar;
  }

  const lastFile = db.prepare(`
    SELECT f.id, f.title_ar, f.title_en, f.kind, o.opened_at
    FROM file_opens o JOIN files f ON f.id = o.file_id
    WHERE o.user_id = ? AND f.published = 1
    ORDER BY o.opened_at DESC LIMIT 1`).get(user.id);

  const newFiles = db.prepare(`
    SELECT f.id, f.title_ar, f.title_en, f.kind, f.created_at, s.name_ar AS subject_ar, s.name_en AS subject_en
    FROM files f LEFT JOIN subjects s ON s.id = f.subject_id
    WHERE f.published = 1 ORDER BY f.created_at DESC LIMIT 5`).all()
    .map((f) => ({ ...f, subject_name: user.lang === 'en' ? f.subject_en : f.subject_ar }));

  const newLectures = db.prepare(`
    SELECT le.id, le.title, le.duration_sec, le.created_at, s.name_ar AS subject_ar, s.name_en AS subject_en
    FROM lectures le LEFT JOIN subjects s ON s.id = le.subject_id
    WHERE le.published = 1 ORDER BY le.created_at DESC LIMIT 5`).all()
    .map((l) => ({ ...l, subject_name: user.lang === 'en' ? l.subject_en : l.subject_ar }));

  const notifications = db.prepare(`
    SELECT * FROM notifications WHERE (user_id = ? OR user_id IS NULL) ORDER BY created_at DESC LIMIT 4`).all(user.id);

  return {
    subjects,
    stats: {
      lecturesTotal, lecturesDone, files: filesCount, lessons: lessonsCount,
      hours: (Number(watched) / 3600).toFixed(1),
      watchLabel: (() => {
        const mins = Math.round(Number(watched) / 60);
        if (mins < 60) return user.lang === 'en' ? `${mins} min` : `${mins} دقيقة`;
        return user.lang === 'en' ? `${(mins / 60).toFixed(1)} h` : `${(mins / 60).toFixed(1)} ساعة`;
      })(),
    },
    lastLecture: lastLecture || null,
    lastFile: lastFile || null,
    newFiles, newLectures, notifications,
  };
}

function subjectDetail(slug, user) {
  const subject = db.prepare('SELECT * FROM subjects WHERE slug = ?').get(slug);
  if (!subject) return null;
  const terms = db.prepare('SELECT * FROM terms WHERE subject_id = ? ORDER BY sort, id').all(subject.id);
  const units = db.prepare(`
    SELECT u.* FROM units u JOIN terms t ON u.term_id = t.id WHERE t.subject_id = ? ORDER BY u.sort, u.id`).all(subject.id);
  const lessons = db.prepare(`
    SELECT l.*, u.term_id,
      (SELECT COUNT(*) FROM files f WHERE f.lesson_id = l.id AND f.published = 1) AS files,
      (SELECT COUNT(*) FROM lectures le WHERE le.lesson_id = l.id AND le.published = 1) AS lectures
    FROM lessons l JOIN units u ON l.unit_id = u.id JOIN terms t ON u.term_id = t.id
    WHERE t.subject_id = ? ORDER BY l.sort, l.id`).all(subject.id);
  const tree = terms.map((t) => ({
    ...t,
    units: units.filter((u) => u.term_id === t.id).map((u) => ({
      ...u,
      lessons: lessons.filter((l) => l.unit_id === u.id),
    })),
  }));
  const stats = {
    lessons: lessons.length,
    files: lessons.reduce((a, l) => a + l.files, 0),
    lectures: lessons.reduce((a, l) => a + l.lectures, 0),
    done: 0, pct: 0,
  };
  const lecs = db.prepare(`
    SELECT le.*, t.name AS teacher_name, s.name_ar AS subject_ar, s.name_en AS subject_en,
           p.position_sec, p.completed, p.duration_sec AS p_duration
    FROM lectures le LEFT JOIN teachers t ON t.id = le.teacher_id
    LEFT JOIN subjects s ON s.id = le.subject_id
    LEFT JOIN lecture_progress p ON p.lecture_id = le.id AND p.user_id = ?
    WHERE le.subject_id = ? AND le.published = 1 ORDER BY le.created_at DESC`).all(user ? user.id : -1, subject.id)
    .map((l) => ({
      ...l,
      subject_name: user && user.lang === 'en' ? l.subject_en : l.subject_ar,
      pct: (Number(l.p_duration) || Number(l.duration_sec)) ? Math.min(100, Math.round((Number(l.position_sec) || 0) / (Number(l.p_duration) || Number(l.duration_sec)) * 100)) : 0,
    }));
  stats.lectures = lecs.length;
  stats.done = lecs.filter((l) => l.completed).length;
  stats.pct = lecs.length ? Math.round((stats.done / lecs.length) * 100) : 0;
  return { subject, terms: tree, lectures: lecs, stats };
}

function lessonDetail(id, user) {
  const lesson = db.prepare('SELECT * FROM lessons WHERE id = ?').get(Number(id));
  if (!lesson) return null;
  const unit = db.prepare('SELECT * FROM units WHERE id = ?').get(lesson.unit_id);
  const term = db.prepare('SELECT * FROM terms WHERE id = ?').get(unit.term_id);
  const subject = db.prepare('SELECT * FROM subjects WHERE id = ?').get(term.subject_id);
  const files = db.prepare(`
    SELECT * FROM files WHERE lesson_id = ? ${user && user.role === 'admin' ? '' : 'AND published = 1'} ORDER BY kind, created_at DESC`).all(lesson.id);
  const lectures = db.prepare(`
    SELECT le.*, t.name AS teacher_name FROM lectures le LEFT JOIN teachers t ON t.id = le.teacher_id
    WHERE le.lesson_id = ? ${user && user.role === 'admin' ? '' : 'AND le.published = 1'} ORDER BY le.created_at DESC`).all(lesson.id);
  return { lesson, unit, term, subject, files, lectures };
}

function fileDetail(id, user) {
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(Number(id));
  if (!file) return null;
  if (!file.published && (!user || user.role !== 'admin')) return null;
  const lesson = file.lesson_id ? db.prepare('SELECT * FROM lessons WHERE id = ?').get(file.lesson_id) : null;
  const subject = file.subject_id
    ? db.prepare('SELECT * FROM subjects WHERE id = ?').get(file.subject_id)
    : lesson ? (() => {
      const u = db.prepare('SELECT * FROM units WHERE id = ?').get(lesson.unit_id);
      const t = db.prepare('SELECT * FROM terms WHERE id = ?').get(u.term_id);
      return db.prepare('SELECT * FROM subjects WHERE id = ?').get(t.subject_id);
    })() : null;
  const lecture = db.prepare('SELECT le.* FROM lectures le JOIN lecture_files lf ON lf.lecture_id = le.id WHERE lf.file_id = ? LIMIT 1').get(file.id);
  return { file, lesson, subject, lecture };
}

function lectureDetail(id, user) {
  const lecture = db.prepare('SELECT * FROM lectures WHERE id = ?').get(Number(id));
  if (!lecture) return null;
  if (!lecture.published && (!user || user.role !== 'admin')) return null;
  const subject = lecture.subject_id ? db.prepare('SELECT * FROM subjects WHERE id = ?').get(lecture.subject_id) : null;
  const lesson = lecture.lesson_id ? db.prepare('SELECT * FROM lessons WHERE id = ?').get(lecture.lesson_id) : null;
  const teacher = lecture.teacher_id ? db.prepare('SELECT * FROM teachers WHERE id = ?').get(lecture.teacher_id) : null;
  const files = db.prepare(`
    SELECT f.* FROM lecture_files lf JOIN files f ON f.id = lf.file_id
    WHERE lf.lecture_id = ? ${user && user.role === 'admin' ? '' : 'AND f.published = 1'}`).all(lecture.id);
  const notes = db.prepare('SELECT * FROM lecture_notes WHERE lecture_id = ? AND user_id = ? ORDER BY at_sec ASC, id ASC')
    .all(lecture.id, user ? user.id : -1);
  const state = user ? db.prepare('SELECT * FROM lecture_progress WHERE lecture_id = ? AND user_id = ?').get(lecture.id, user.id) : null;
  const ordered = db.prepare('SELECT id, title FROM lectures WHERE published = 1 ORDER BY created_at ASC, id ASC').all();
  const idx = ordered.findIndex((l) => l.id === lecture.id);
  const prev = idx > 0 ? ordered[idx - 1] : null;
  const next = idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : null;
  const related = db.prepare(`
    SELECT le.id, le.title, le.duration_sec, s.name_ar AS subject_ar, s.name_en AS subject_en
    FROM lectures le LEFT JOIN subjects s ON s.id = le.subject_id
    WHERE le.published = 1 AND le.id != ? AND (le.subject_id = ? OR ? IS NULL)
    ORDER BY le.created_at DESC LIMIT 5`).all(lecture.id, lecture.subject_id, lecture.subject_id)
    .map((l) => ({ ...l, subject_name: user && user.lang === 'en' ? l.subject_en : l.subject_ar }));
  return { lecture, subject, lesson, teacher, files, notes, state, prev, next, related };
}

/* ── context ──────────────────────────────────────────────────────── */
function buildContext(req, res, url, params, query) {
  const { user, cookies } = A.userFromRequest(req);
  const settings = settingsObj();
  const lang = (user && user.lang) || (cookies.mb_lang === 'en' ? 'en' : 'ar');
  const theme = (user && user.theme) || (cookies.mb_theme === 'light' ? 'light' : 'dark');
  return {
    req, res, url, params, query, user, cookies, settings, lang, theme,
    unread: user ? unreadCount(user.id) : 0,
    body: {}, files: [],
  };
}

function needUser(ctx) {
  if (ctx.user) return true;
  H.redirect(ctx.res, `/login?next=${encodeURIComponent(ctx.url.pathname + ctx.url.search)}`);
  return false;
}
function needAdmin(ctx) {
  if (!ctx.user) {
    H.redirect(ctx.res, `/login?next=${encodeURIComponent(ctx.url.pathname)}`);
    return false;
  }
  if (ctx.user.role !== 'admin') {
    H.html(ctx.res, 403, authPages.errorPage(ctx, 403, ctx.lang === 'en'
      ? 'This page belongs to the site admin only.'
      : 'الصفحة دي للمشرف بس.'));
    return false;
  }
  return true;
}

/* ── rate limit (login / register) ────────────────────────────────── */
const attempts = new Map();
function rateLimited(ip, max = 20, windowMs = 10 * 60 * 1000) {
  const nowMs = Date.now();
  const rec = attempts.get(ip) || { count: 0, reset: nowMs + windowMs };
  if (nowMs > rec.reset) { rec.count = 0; rec.reset = nowMs + windowMs; }
  rec.count += 1;
  attempts.set(ip, rec);
  return rec.count > max;
}

/* ── auth pages & actions ─────────────────────────────────────────── */
function safeNext(value) {
  const v = String(value || '/');
  return v.startsWith('/') && !v.startsWith('//') ? v : '/';
}

get('/login', (ctx) => {
  if (ctx.user) return H.redirect(ctx.res, '/');
  H.html(ctx.res, 200, authPages.loginPage(ctx, {
    error: ctx.query.error ? String(ctx.query.error) : '',
    next: safeNext(ctx.query.next),
    notice: ctx.query.notice ? String(ctx.query.notice) : '',
  }));
});

post('/login', async (ctx) => {
  const ip = ctx.req.socket.remoteAddress || 'x';
  if (rateLimited(ip)) {
    return H.html(ctx.res, 429, authPages.loginPage(ctx, { error: ctx.lang === 'en' ? 'Too many attempts. Try again in a few minutes.' : 'محاولات كتير. جرّب تاني بعد شوية.' }));
  }
  const email = String(ctx.body.email || '').trim().toLowerCase();
  const password = String(ctx.body.password || '');
  const next = safeNext(ctx.body.next);
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !A.verifyPassword(password, user.password_hash)) {
    return H.html(ctx.res, 401, authPages.loginPage(ctx, { error: ctx.lang === 'en' ? 'Email or password is wrong.' : 'البريد أو كلمة المرور غلط.', next }));
  }
  if (user.blocked) {
    return H.html(ctx.res, 403, authPages.loginPage(ctx, { error: ctx.lang === 'en' ? 'This account is blocked.' : 'الحساب ده محظور.' }));
  }
  const role = isAdminEmail(user.email) ? 'admin' : 'student';
  db.prepare('UPDATE users SET role = ?, last_seen_at = ? WHERE id = ?').run(role, now(), user.id);
  const { token, expires } = A.createSession(user.id, ctx.req.headers['user-agent']);
  H.redirect(ctx.res, next, { 'Set-Cookie': A.sessionCookie(token, expires) });
});

get('/register', (ctx) => {
  if (ctx.user) return H.redirect(ctx.res, '/');
  H.html(ctx.res, 200, authPages.registerPage(ctx, {}));
});

post('/register', async (ctx) => {
  const ip = ctx.req.socket.remoteAddress || 'x';
  if (rateLimited(ip)) return H.html(ctx.res, 429, authPages.registerPage(ctx, { error: ctx.lang === 'en' ? 'Too many attempts.' : 'محاولات كتير.' }));
  if (getSetting('allow_signups', '1') !== '1') {
    return H.html(ctx.res, 403, authPages.registerPage(ctx, { error: ctx.lang === 'en' ? 'Sign-ups are closed.' : 'التسجيل مقفول.' }));
  }
  const name = String(ctx.body.name || '').trim().slice(0, 60);
  const email = String(ctx.body.email || '').trim().toLowerCase();
  const password = String(ctx.body.password || '');
  const fail = (msg) => H.html(ctx.res, 400, authPages.registerPage(ctx, { error: msg }));
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(ctx.lang === 'en' ? 'Enter a valid name and email.' : 'اكتب اسم وبريد صحيح.');
  if (password.length < 8) return fail(ctx.lang === 'en' ? 'Password must be at least 8 characters.' : 'كلمة المرور ٨ حروف على الأقل.');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return fail(ctx.lang === 'en' ? 'This email is already registered. Sign in instead.' : 'البريد ده مسجل قبل كده. سجّل الدخول.');
  const role = isAdminEmail(email) ? 'admin' : 'student';
  const res = db.prepare('INSERT INTO users(email, name, password_hash, provider, role, created_at) VALUES(?,?,?,?,?,?)')
    .run(email, name, A.hashPassword(password), 'local', role, now());
  const userId = Number(res.lastInsertRowid);
  db.prepare('INSERT INTO notifications(user_id, title, body, href, created_at) VALUES(?,?,?,?,?)')
    .run(userId, ctx.lang === 'en' ? 'Welcome to My Baccalaureate' : 'أهلاً بيك في My Baccalaureate',
      ctx.lang === 'en' ? 'Your account is ready. Start with the library.' : 'حسابك جاهز. ابدأ من مكتبة البكالوريا.', '/library', now());
  const { token, expires } = A.createSession(userId, ctx.req.headers['user-agent']);
  A.audit({ id: userId, email }, 'user.register', email);
  const recoveryCode = A.issueRecoveryCode(userId);
  H.redirect(ctx.res, '/recovery-code', {
    'Set-Cookie': [A.sessionCookie(token, expires), A.recoveryCookie(recoveryCode)],
  });
});

/* ── recovery code: the one-time screen, and the door it opens ─────── */
get('/recovery-code', (ctx) => {
  if (!needUser(ctx)) return;
  const code = ctx.cookies[A.RECOVERY_COOKIE] || '';
  H.html(ctx.res, 200, authPages.recoveryCodePage(ctx, { code, regenerated: ctx.query.regen === '1' }), {
    'Set-Cookie': A.clearRecoveryCookie,
  });
});

get('/recovery', (ctx) => {
  if (ctx.user) return H.redirect(ctx.res, '/');
  H.html(ctx.res, 200, authPages.recoveryLoginPage(ctx, { error: ctx.query.error ? String(ctx.query.error) : '' }));
});

post('/recovery', (ctx) => {
  const ip = ctx.req.socket.remoteAddress || 'x';
  if (rateLimited('recovery:' + ip, 8, 15 * 60 * 1000)) {
    A.audit(null, 'user.recovery.rate_limited', ip);
    return H.html(ctx.res, 429, authPages.recoveryLoginPage(ctx, { error: ctx.lang === 'en' ? 'Too many attempts. Try again in a few minutes.' : 'محاولات كتير. جرّب تاني بعد شوية.' }));
  }
  const user = A.userByRecoveryCode(ctx.body.code);
  if (!user || user.blocked) {
    A.audit(null, 'user.recovery.fail', ip);
    return H.html(ctx.res, 401, authPages.recoveryLoginPage(ctx, { error: ctx.lang === 'en' ? 'That code is not right. Check it and try again.' : 'الكود مش صح. اتأكد منه وجرّب تاني.' }));
  }
  const { token, expires } = A.createSession(user.id, ctx.req.headers['user-agent']);
  db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(now(), user.id);
  A.audit(user, 'user.recovery.login', ip);
  H.redirect(ctx.res, '/', { 'Set-Cookie': A.sessionCookie(token, expires) });
});

post('/logout', (ctx) => {
  A.destroySession(ctx.cookies.mb_sid);
  H.redirect(ctx.res, '/login', { 'Set-Cookie': A.clearCookie() });
});

/* ── Google OAuth (works as soon as keys are set) ─────────────────── */
get('/auth/google', (ctx) => {
  if (!config.googleEnabled) return H.redirect(ctx.res, '/login');
  const state = crypto.randomBytes(16).toString('hex');
  const params = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: `${config.publicUrl}/auth/google/callback`,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  H.redirect(ctx.res, `https://accounts.google.com/o/oauth2/v2/auth?${params}`, {
    'Set-Cookie': `mb_oauth=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`,
  });
});

get('/auth/google/callback', async (ctx) => {
  if (!config.googleEnabled) return H.redirect(ctx.res, '/login');
  const { code, state } = ctx.query;
  if (!code || !state || state !== ctx.cookies.mb_oauth) {
    return H.redirect(ctx.res, '/login?error=' + encodeURIComponent(ctx.lang === 'en' ? 'Google sign-in failed (state mismatch).' : 'الدخول بجوجل فشل.'));
  }
  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(code),
        client_id: config.googleClientId,
        client_secret: config.googleClientSecret,
        redirect_uri: `${config.publicUrl}/auth/google/callback`,
        grant_type: 'authorization_code',
      }),
    });
    const tok = await tokenRes.json();
    if (!tok.access_token) throw new Error('no access token');
    const me = await (await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tok.access_token}` },
    })).json();
    const email = String(me.email || '').toLowerCase();
    if (!email) throw new Error('no email');
    let user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    const role = isAdminEmail(email) ? 'admin' : 'student';
    const freshGoogleUser = !user;
    if (!user) {
      const ins = db.prepare('INSERT INTO users(email, name, provider, google_sub, role, created_at) VALUES(?,?,?,?,?,?)')
        .run(email, me.name || email.split('@')[0], 'google', me.sub || '', role, now());
      const id = Number(ins.lastInsertRowid);
      db.prepare('INSERT INTO notifications(user_id, title, body, href, created_at) VALUES(?,?,?,?,?)')
        .run(id, ctx.lang === 'en' ? 'Welcome to My Baccalaureate' : 'أهلاً بيك في My Baccalaureate',
          ctx.lang === 'en' ? 'Your account is ready. Start with the library.' : 'حسابك جاهز. ابدأ من مكتبة البكالوريا.', '/library', now());
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    } else if (user.blocked) {
      return H.redirect(ctx.res, '/login?error=' + encodeURIComponent(ctx.lang === 'en' ? 'This account is blocked.' : 'الحساب ده محظور.'));
    }
    db.prepare('UPDATE users SET role = ?, provider = ?, google_sub = ?, last_seen_at = ? WHERE id = ?')
      .run(role, 'google', me.sub || user.google_sub || '', now(), user.id);
    const { token, expires } = A.createSession(user.id, ctx.req.headers['user-agent']);
    A.audit(user, 'user.login.google', email);
    if (freshGoogleUser) {
      const recoveryCode = A.issueRecoveryCode(user.id);
      return H.redirect(ctx.res, '/recovery-code', {
        'Set-Cookie': [A.sessionCookie(token, expires), A.recoveryCookie(recoveryCode), 'mb_oauth=; Path=/; Max-Age=0'],
      });
    }
    H.redirect(ctx.res, '/', {
      'Set-Cookie': [A.sessionCookie(token, expires), 'mb_oauth=; Path=/; Max-Age=0'],
    });
  } catch (err) {
    console.error('google oauth failed', err.message);
    H.redirect(ctx.res, '/login?error=' + encodeURIComponent(ctx.lang === 'en' ? 'Google sign-in failed. Try again.' : 'الدخول بجوجل فشل. جرّب تاني.'));
  }
});


/* ── notebook: pages of typed text plus ink, autosaved ────────────── */
function cleanNotebookHtml(html) {
  return String(html || '')
    .replace(/<\s*(script|style|iframe|object|embed)[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|style|iframe|object|embed)[^>]*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .slice(0, 200000);
}

get('/notebook', (ctx) => {
  if (!needUser(ctx)) return;
  const notebooks = db.prepare(`
    SELECT n.*, (SELECT COUNT(*) FROM notebook_pages p WHERE p.notebook_id = n.id) AS page_count
    FROM notebooks n WHERE n.user_id = ? ORDER BY n.updated_at DESC`).all(ctx.user.id);
  H.html(ctx.res, 200, nbPages.notebooksPage(ctx, {
    notebooks,
    subjects: db.prepare('SELECT * FROM subjects ORDER BY sort, id').all(),
    error: ctx.query.error ? String(ctx.query.error) : '',
  }));
});

post('/notebook', (ctx) => {
  if (!needUser(ctx)) return;
  const title = String(ctx.body.title || '').trim().slice(0, 80);
  if (!title) return H.redirect(ctx.res, '/notebook?error=' + encodeURIComponent(ctx.lang === 'en' ? 'Give the notebook a name.' : 'اكتب اسم الكشكول.'));
  const subjectId = Number(ctx.body.subject_id) || null;
  const res = db.prepare('INSERT INTO notebooks(user_id, subject_id, title, created_at, updated_at) VALUES(?,?,?,?,?)')
    .run(ctx.user.id, subjectId, title, now(), now());
  const id = Number(res.lastInsertRowid);
  db.prepare('INSERT INTO notebook_pages(notebook_id, position, paper, updated_at) VALUES(?,?,?,?)').run(id, 0, 'ruled', now());
  A.audit(ctx.user, 'notebook.create', title);
  H.redirect(ctx.res, `/notebook/${id}`);
});

get('/notebook/:id', (ctx) => {
  if (!needUser(ctx)) return;
  const nb = db.prepare('SELECT * FROM notebooks WHERE id = ? AND user_id = ?').get(Number(ctx.params.id), ctx.user.id);
  if (!nb) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'Notebook not found.' : 'الكشكول مش موجود.'));
  let pages = db.prepare('SELECT * FROM notebook_pages WHERE notebook_id = ? ORDER BY position, id').all(nb.id);
  if (!pages.length) {
    db.prepare('INSERT INTO notebook_pages(notebook_id, position, paper, updated_at) VALUES(?,?,?,?)').run(nb.id, 0, 'ruled', now());
    pages = db.prepare('SELECT * FROM notebook_pages WHERE notebook_id = ? ORDER BY position, id').all(nb.id);
  }
  H.html(ctx.res, 200, nbPages.notebookEditorPage(ctx, {
    notebook: nb,
    pages,
    scripts: '<script src="/static/js/notebook.js?v=' + config.assetVersion + '" defer></script>',
  }));
});

post('/notebook/:id/delete', (ctx) => {
  if (!needUser(ctx)) return;
  const id = Number(ctx.params.id);
  const nb = db.prepare('SELECT * FROM notebooks WHERE id = ? AND user_id = ?').get(id, ctx.user.id);
  if (nb) {
    db.prepare('DELETE FROM notebooks WHERE id = ?').run(id);
    A.audit(ctx.user, 'notebook.delete', nb.title);
  }
  H.redirect(ctx.res, '/notebook');
});

get('/whiteboard', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, nbPages.whiteboardPage(ctx, {}), {
    'X-Content-Type-Options': 'nosniff',
  });
});

post('/api/notebook/page', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const id = Number(ctx.body.id);
  const page = db.prepare(`SELECT p.* FROM notebook_pages p JOIN notebooks n ON n.id = p.notebook_id WHERE p.id = ? AND n.user_id = ?`).get(id, ctx.user.id);
  if (!page) return H.json(ctx.res, 404, { error: 'not found' });
  const html = cleanNotebookHtml(ctx.body.html);
  const ink = String(ctx.body.ink || '').slice(0, 400000);
  const paper = ['ruled', 'grid', 'dotted', 'plain'].indexOf(String(ctx.body.paper)) !== -1 ? String(ctx.body.paper) : page.paper;
  db.prepare('UPDATE notebook_pages SET html = ?, ink = ?, paper = ?, updated_at = ? WHERE id = ?').run(html, ink, paper, now(), id);
  db.prepare('UPDATE notebooks SET updated_at = ? WHERE id = ?').run(now(), page.notebook_id);
  H.json(ctx.res, 200, { ok: true, at: now() });
});

post('/api/notebook/page/add', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const notebookId = Number(ctx.body.notebook);
  const nb = db.prepare('SELECT * FROM notebooks WHERE id = ? AND user_id = ?').get(notebookId, ctx.user.id);
  if (!nb) return H.json(ctx.res, 404, { error: 'not found' });
  const count = db.prepare('SELECT COUNT(*) AS c FROM notebook_pages WHERE notebook_id = ?').get(notebookId).c;
  const res = db.prepare('INSERT INTO notebook_pages(notebook_id, position, paper, updated_at) VALUES(?,?,?,?)').run(notebookId, count, 'ruled', now());
  H.json(ctx.res, 200, { id: Number(res.lastInsertRowid) });
});

post('/api/notebook/page/delete', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const id = Number(ctx.body.id);
  const page = db.prepare(`SELECT p.* FROM notebook_pages p JOIN notebooks n ON n.id = p.notebook_id WHERE p.id = ? AND n.user_id = ?`).get(id, ctx.user.id);
  if (!page) return H.json(ctx.res, 404, { error: 'not found' });
  db.prepare('DELETE FROM notebook_pages WHERE id = ?').run(id);
  H.json(ctx.res, 200, { ok: true });
});

post('/api/notebook/image', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const file = (ctx.files || []).find((f) => f.field === 'image');
  if (!file || !file.data || !file.data.length) return H.json(ctx.res, 400, { error: 'no file' });
  if (!/^image\//.test(file.mime)) return H.json(ctx.res, 400, { error: 'not an image' });
  if (file.data.length > 8 * 1024 * 1024) return H.json(ctx.res, 413, { error: 'too large' });
  const ext = (path.extname(file.filename || '').toLowerCase() || '').slice(0, 6) || '.png';
  const dir = path.join(config.uploadsDir, 'images');
  fs.mkdirSync(dir, { recursive: true });
  const name = `${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(dir, name), file.data);
  H.json(ctx.res, 200, { url: `/uploads/images/${name}` });
});


/* ── question bank, answers and mistakes ──────────────────────────── */
function questionRows(where, params) {
  return db.prepare(`
    SELECT q.*, s.name_ar AS subject_name, l.name_ar AS lesson_name
    FROM questions q
    LEFT JOIN subjects s ON s.id = q.subject_id
    LEFT JOIN lessons l ON l.id = q.lesson_id
    WHERE q.hidden = 0 ${where} ORDER BY q.id DESC LIMIT 200`).all(...params);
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
function sameAnswer(a, b) {
  const norm = (x) => String(x == null ? '' : x).trim().toLowerCase().replace(/[أإآ]/g, 'ا').replace(/[ًٌٍَُِّْـ]/g, '').replace(/\s+/g, ' ');
  return norm(a) === norm(b);
}

get('/questions', (ctx) => {
  if (!needUser(ctx)) return;
  const subjectId = Number(ctx.query.subject) || 0;
  const lessonId = Number(ctx.query.lesson) || 0;
  let where = '';
  const params = [];
  if (subjectId) { where += ' AND q.subject_id = ?'; params.push(subjectId); }
  if (lessonId) { where += ' AND q.lesson_id = ?'; params.push(lessonId); }
  H.html(ctx.res, 200, qPages.questionsPage(ctx, {
    questions: questionRows(where, params),
    subjects: db.prepare('SELECT * FROM subjects ORDER BY sort, id').all(),
    lessons: db.prepare(`
      SELECT l.id, l.name_ar, l.name_en, t.subject_id
      FROM lessons l JOIN units u ON u.id = l.unit_id JOIN terms t ON t.id = u.term_id
      ORDER BY t.subject_id, l.id`).all(),
    subjectId, lessonId,
    scripts: '<script src="/static/js/questions.js?v=' + config.assetVersion + '" defer></script>',
  }));
});

post('/api/answer', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const q = db.prepare('SELECT * FROM questions WHERE id = ? AND hidden = 0').get(Number(ctx.body.id));
  if (!q) return H.json(ctx.res, 404, { error: 'not found' });
  const given = String(ctx.body.given || '').slice(0, 500);
  const correct = sameAnswer(given, q.answer);
  if (!correct) saveMistake(ctx.user.id, q, given);
  H.json(ctx.res, 200, { correct, answer: q.answer, explanation: q.explanation || '' });
});

get('/mistakes', (ctx) => {
  if (!needUser(ctx)) return;
  const rows = db.prepare(`
    SELECT m.*, s.name_ar AS subject_name, l.name_ar AS lesson_name
    FROM mistakes m
    LEFT JOIN subjects s ON s.id = m.subject_id
    LEFT JOIN lessons l ON l.id = m.lesson_id
    WHERE m.user_id = ? ORDER BY m.last_at DESC LIMIT 300`).all(ctx.user.id);
  H.html(ctx.res, 200, qPages.mistakesPage(ctx, rows));
});

get('/exam/mistakes', (ctx) => {
  if (!needUser(ctx)) return;
  const rows = db.prepare('SELECT * FROM mistakes WHERE user_id = ? ORDER BY last_at DESC LIMIT 60').all(ctx.user.id);
  H.html(ctx.res, 200, qPages.mistakesExamPage(ctx, rows));
});

post('/exam/mistakes', (ctx) => {
  if (!needUser(ctx)) return;
  const rows = db.prepare('SELECT * FROM mistakes WHERE user_id = ? ORDER BY last_at DESC LIMIT 60').all(ctx.user.id);
  let correct = 0;
  let wrong = 0;
  rows.forEach((m) => {
    const given = String(ctx.body['q' + m.id] || '').trim();
    if (!given) { wrong += 1; return; }
    if (sameAnswer(given, m.correct)) {
      correct += 1;
      db.prepare('DELETE FROM mistakes WHERE id = ?').run(m.id);
    } else {
      wrong += 1;
      db.prepare('UPDATE mistakes SET given = ?, times = times + 1, last_at = ? WHERE id = ?').run(given, now(), m.id);
    }
  });
  A.audit(ctx.user, 'exam.mistakes', `${correct}/${rows.length}`);
  H.html(ctx.res, 200, qPages.mistakesExamResultPage(ctx, { correct, wrong, total: rows.length }));
});

get('/admin/questions', adminPage((ctx) => qPages.adminQuestionsPage(ctx, {
  questions: db.prepare(`
    SELECT q.*, s.name_ar AS subject_name, l.name_ar AS lesson_name
    FROM questions q LEFT JOIN subjects s ON s.id = q.subject_id LEFT JOIN lessons l ON l.id = q.lesson_id
    ORDER BY q.id DESC LIMIT 300`).all(),
  subjects: db.prepare('SELECT * FROM subjects ORDER BY sort, id').all(),
  lessons: db.prepare(`
    SELECT l.id, l.name_ar, l.name_en, t.subject_id
    FROM lessons l JOIN units u ON u.id = l.unit_id JOIN terms t ON t.id = u.term_id
    ORDER BY t.subject_id, l.id`).all(),
})));

post('/admin/questions', (ctx) => {
  if (!needAdmin(ctx)) return;
  const b = ctx.body;
  const action = String(b.action || '');
  const subjectId = Number(b.subject_id) || null;
  const lessonId = Number(b.lesson_id) || null;
  if (action === 'question.create') {
    const prompt = String(b.prompt || '').trim();
    const answer = String(b.answer || '').trim();
    if (!prompt || !answer) return H.redirect(ctx.res, '/admin/questions?err=' + encodeURIComponent(ctx.lang === 'en' ? 'Question and answer are required.' : 'السؤال والإجابة مطلوبين.'));
    const options = String(b.options || '').split('\n').map((x) => x.trim()).filter(Boolean);
    const type = ['mcq', 'tf', 'fill', 'essay'].indexOf(String(b.type)) !== -1 ? String(b.type) : 'mcq';
    db.prepare('INSERT INTO questions(subject_id, lesson_id, type, difficulty, prompt, options, answer, explanation, created_by, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(subjectId, lessonId, type, String(b.difficulty || 'medium'), prompt, JSON.stringify(options), answer, String(b.explanation || ''), ctx.user.id, now());
    A.audit(ctx.user, 'question.create', prompt.slice(0, 80));
    return H.redirect(ctx.res, '/admin/questions?notice=' + encodeURIComponent(ctx.lang === 'en' ? 'Question added.' : 'السؤال اتضاف.'));
  }
  if (action === 'question.import') {
    const lines = String(b.bulk || '').split('\n').map((x) => x.trim()).filter(Boolean);
    let added = 0;
    const ins = db.prepare('INSERT INTO questions(subject_id, lesson_id, type, difficulty, prompt, options, answer, explanation, created_by, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)');
    lines.forEach((line) => {
      let type = 'mcq';
      let rest = line;
      const pre = /^(mcq|tf|fill|essay)\s*:\s*/i.exec(line);
      if (pre) { type = pre[1].toLowerCase(); rest = line.slice(pre[0].length); }
      const parts = rest.split('|').map((x) => x.trim());
      if (parts.length < 2) return;
      const prompt = parts[0];
      const options = parts[1] ? parts[1].split(';').map((x) => x.trim()).filter(Boolean) : [];
      const answer = parts[2] || '';
      const explanation = parts[3] || '';
      if (!prompt || !answer) return;
      if (!options.length && type === 'tf') options.push('صح', 'غلط');
      ins.run(subjectId, lessonId, type, 'medium', prompt, JSON.stringify(options), answer, explanation, ctx.user.id, now());
      added += 1;
    });
    A.audit(ctx.user, 'question.import', `${added} questions`);
    return H.redirect(ctx.res, '/admin/questions?notice=' + encodeURIComponent(ctx.lang === 'en' ? `${added} questions imported.` : `${added} سؤال اتضافوا.`));
  }
  if (action === 'question.toggle') {
    db.prepare('UPDATE questions SET hidden = ? WHERE id = ?').run(b.hidden === '1' ? 1 : 0, Number(b.id));
    return H.redirect(ctx.res, '/admin/questions');
  }
  if (action === 'question.delete') {
    db.prepare('DELETE FROM questions WHERE id = ?').run(Number(b.id));
    A.audit(ctx.user, 'question.delete', `#${b.id}`);
    return H.redirect(ctx.res, '/admin/questions');
  }
  H.redirect(ctx.res, '/admin/questions');
});

/* ── app pages ────────────────────────────────────────────────────── */
get('/', (ctx) => {
  if (!needUser(ctx)) return;
  A.touchUser(ctx.user.id);
  H.html(ctx.res, 200, homePage(ctx, homeData(ctx.user)));
});

get('/library', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, lib.libraryIndex(ctx, subjectRows(ctx.user)));
});

get('/library/s/:slug', (ctx) => {
  if (!needUser(ctx)) return;
  const data = subjectDetail(ctx.params.slug, ctx.user);
  if (!data) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'Subject not found.' : 'المادة مش موجودة.'));
  H.html(ctx.res, 200, lib.subjectPage(ctx, data));
});

get('/library/l/:id', (ctx) => {
  if (!needUser(ctx)) return;
  const data = lessonDetail(ctx.params.id, ctx.user);
  if (!data) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'Lesson not found.' : 'الدرس مش موجود.'));
  H.html(ctx.res, 200, lib.lessonPage(ctx, data));
});

get('/library/f/:id', (ctx) => {
  if (!needUser(ctx)) return;
  const data = fileDetail(ctx.params.id, ctx.user);
  if (!data) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'File not found.' : 'الملف مش موجود.'));
  db.prepare('INSERT INTO file_opens(user_id, file_id, opened_at) VALUES(?,?,?)').run(ctx.user.id, data.file.id, now());
  H.html(ctx.res, 200, lib.filePage(ctx, data));
});

get('/files/:id/content', (ctx) => {
  if (!needUser(ctx)) return;
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(Number(ctx.params.id));
  if (!file) return H.send(ctx.res, 404, 'not found');
  if (!file.published && ctx.user.role !== 'admin') return H.send(ctx.res, 403, 'forbidden');
  const download = ctx.query.download === '1';
  if (download && !file.allow_download && ctx.user.role !== 'admin') {
    return H.send(ctx.res, 403, 'download disabled');
  }
  H.serveFile(ctx.req, ctx.res, path.join(config.dataDir, file.stored_path), {
    mime: file.mime, download, name: file.original_name, inlineName: !download,
  });
});

get('/media/lecture/:id', (ctx) => {
  if (!needUser(ctx)) return;
  const lecture = db.prepare('SELECT * FROM lectures WHERE id = ?').get(Number(ctx.params.id));
  if (!lecture || !lecture.video_path) return H.send(ctx.res, 404, 'not found');
  if (!lecture.published && ctx.user.role !== 'admin') return H.send(ctx.res, 403, 'forbidden');
  H.serveFile(ctx.req, ctx.res, path.join(config.dataDir, lecture.video_path), { mime: 'video/mp4' });
});

get('/lectures', (ctx) => {
  if (!needUser(ctx)) return;
  const subjects = subjectRows(ctx.user);
  const slug = ctx.query.subject ? String(ctx.query.subject) : '';
  const subject = slug ? subjects.find((s) => s.slug === slug) : null;
  const rows = db.prepare(`
    SELECT le.*, t.name AS teacher_name, s.name_ar AS subject_ar, s.name_en AS subject_en,
           p.position_sec, p.completed, p.duration_sec AS p_duration
    FROM lectures le
    LEFT JOIN teachers t ON t.id = le.teacher_id
    LEFT JOIN subjects s ON s.id = le.subject_id
    LEFT JOIN lecture_progress p ON p.lecture_id = le.id AND p.user_id = ?
    WHERE le.published = 1 ${subject ? 'AND s.slug = ?' : ''}
    ORDER BY le.created_at DESC`).all(...(subject ? [ctx.user.id, subject.slug] : [ctx.user.id]))
    .map((l) => ({
      ...l,
      subject_name: ctx.lang === 'en' ? l.subject_en : l.subject_ar,
      pct: (Number(l.p_duration) || Number(l.duration_sec)) ? Math.min(100, Math.round((Number(l.position_sec) || 0) / (Number(l.p_duration) || Number(l.duration_sec)) * 100)) : 0,
    }));
  const teacherRows = db.prepare(`
    SELECT t.*, s.name_ar AS subject_ar, s.name_en AS subject_en, s.color AS subject_color,
           (SELECT COUNT(*) FROM lectures le2 WHERE le2.teacher_id = t.id AND le2.published = 1) AS lecture_count
    FROM teachers t LEFT JOIN subjects s ON s.id = t.subject_id
    ${subject ? 'WHERE s.slug = ?' : ''}
    ORDER BY s.sort, t.name`).all(...(subject ? [subject.slug] : []));
  H.html(ctx.res, 200, lec.lecturesIndex(ctx, { subjects, subject, lectures: rows, teachers: teacherRows }));
});

get('/uploads/:kind/:name', (ctx) => {
  if (!ctx.user) return H.send(ctx.res, 403, 'forbidden');
  const kind = String(ctx.params.kind || '');
  const name = path.basename(String(ctx.params.name || ''));
  if (!['images', 'files', 'videos'].includes(kind)) return H.send(ctx.res, 404, 'not found');
  return H.serveFile(ctx.req, ctx.res, path.join(config.uploadsDir, kind, name));
});

get('/lectures/:id', (ctx) => {
  if (!needUser(ctx)) return;
  const data = lectureDetail(ctx.params.id, ctx.user);
  if (!data) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'Lecture not found.' : 'المحاضرة مش موجودة.'));
  H.html(ctx.res, 200, lec.lecturePage(ctx, data));
});

get('/settings', (ctx) => {
  if (!needUser(ctx)) return;
  if (ctx.query.lang === 'en' || ctx.query.lang === 'ar') {
    db.prepare('UPDATE users SET lang = ? WHERE id = ?').run(ctx.query.lang, ctx.user.id);
    return H.redirect(ctx.res, '/settings');
  }
  const stats = {
    lectures: db.prepare('SELECT COUNT(*) AS c FROM lecture_progress WHERE user_id = ?').get(ctx.user.id).c,
    notes: db.prepare('SELECT COUNT(*) AS c FROM lecture_notes WHERE user_id = ?').get(ctx.user.id).c,
    files: db.prepare('SELECT COUNT(DISTINCT file_id) AS c FROM file_opens WHERE user_id = ?').get(ctx.user.id).c,
  };
  H.html(ctx.res, 200, misc.settingsPage(ctx, {
    error: ctx.query.error || '', notice: ctx.query.notice || '', stats,
  }));
});

post('/settings', (ctx) => {
  if (!needUser(ctx)) return;
  const b = ctx.body;
  if (b.action === 'profile') {
    const name = String(b.name || '').trim().slice(0, 60);
    const color = /^#[0-9a-fA-F]{6}$/.test(String(b.avatar_color || '')) ? b.avatar_color : ctx.user.avatar_color;
    const lang = b.lang === 'en' ? 'en' : 'ar';
    const theme = b.theme === 'light' ? 'light' : 'dark';
    if (!name) return H.redirect(ctx.res, '/settings?error=' + encodeURIComponent(ctx.lang === 'en' ? 'Name cannot be empty.' : 'الاسم مش فاضي.'));
    db.prepare('UPDATE users SET name = ?, avatar_color = ?, lang = ?, theme = ? WHERE id = ?').run(name, color, lang, theme, ctx.user.id);
    return H.redirect(ctx.res, '/settings?notice=' + encodeURIComponent(ctx.lang === 'en' ? 'Saved.' : 'تم الحفظ.'), {
      'Set-Cookie': [`mb_lang=${lang}; Path=/; Max-Age=31536000; SameSite=Lax`, `mb_theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`],
    });
  }
  if (b.action === 'recovery') {
    const code = A.issueRecoveryCode(ctx.user.id);
    A.audit(ctx.user, 'user.recovery.regenerate', ctx.user.email);
    return H.redirect(ctx.res, '/recovery-code?regen=1', { 'Set-Cookie': A.recoveryCookie(code) });
  }
  if (b.action === 'password') {
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(ctx.user.id);
    if (!A.verifyPassword(String(b.current || ''), row.password_hash)) {
      return H.redirect(ctx.res, '/settings?error=' + encodeURIComponent(ctx.lang === 'en' ? 'Current password is wrong.' : 'كلمة المرور الحالية غلط.'));
    }
    if (String(b.next || '').length < 8) {
      return H.redirect(ctx.res, '/settings?error=' + encodeURIComponent(ctx.lang === 'en' ? 'New password must be at least 8 characters.' : 'كلمة المرور الجديدة ٨ حروف على الأقل.'));
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(A.hashPassword(String(b.next)), ctx.user.id);
    A.audit(ctx.user, 'user.password.change', ctx.user.email);
    return H.redirect(ctx.res, '/settings?notice=' + encodeURIComponent(ctx.lang === 'en' ? 'Password changed.' : 'تم تغيير كلمة المرور.'));
  }
  H.redirect(ctx.res, '/settings');
});

get('/notifications', (ctx) => {
  if (!needUser(ctx)) return;
  const items = db.prepare('SELECT * FROM notifications WHERE (user_id = ? OR user_id IS NULL) ORDER BY created_at DESC LIMIT 50').all(ctx.user.id);
  db.prepare('UPDATE notifications SET read_at = ? WHERE (user_id = ? OR user_id IS NULL) AND read_at IS NULL').run(now(), ctx.user.id);
  H.html(ctx.res, 200, misc.notificationsPage(ctx, items));
});

get('/search', (ctx) => {
  if (!needUser(ctx)) return;
  const q = String(ctx.query.q || '').trim().slice(0, 80);
  const like = `%${q}%`;
  const results = { lessons: [], files: [], lectures: [] };
  if (q) {
    results.lessons = db.prepare(`
      SELECT l.id, l.name_ar, l.name_en, s.name_ar AS subject_name_ar, s.name_en AS subject_name_en
      FROM lessons l JOIN units u ON l.unit_id = u.id JOIN terms t ON u.term_id = t.id JOIN subjects s ON s.id = t.subject_id
      WHERE l.name_ar LIKE ? OR l.name_en LIKE ? LIMIT 20`).all(like, like);
    results.files = db.prepare(`
      SELECT f.id, f.title_ar, f.title_en, f.kind FROM files f
      WHERE f.published = 1 AND (f.title_ar LIKE ? OR f.title_en LIKE ? OR f.original_name LIKE ?) LIMIT 20`).all(like, like, like);
    results.lectures = db.prepare(`
      SELECT le.id, le.title, s.name_ar AS subject_name, s.name_en AS subject_name_en
      FROM lectures le LEFT JOIN subjects s ON s.id = le.subject_id
      WHERE le.published = 1 AND le.title LIKE ? LIMIT 20`).all(like);
  }
  H.html(ctx.res, 200, misc.searchPage(ctx, q, results));
});

get('/hall', (ctx) => {
  if (!needUser(ctx)) return;
  const subjects = db.prepare('SELECT id, name_ar, name_en FROM subjects ORDER BY sort, id').all();
  H.html(ctx.res, 200, hallPages.hallPage(ctx, hall.snapshot(ctx.user.id, ctx.lang), subjects));
});

get('/api/hall', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  H.json(ctx.res, 200, hall.snapshot(ctx.user.id, ctx.lang));
});

post('/api/hall/join', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const subjectId = Number(ctx.body.subject) || 0;
  const subject = subjectId ? db.prepare('SELECT id, name_ar, name_en FROM subjects WHERE id = ?').get(subjectId) : null;
  const result = hall.join(ctx.user, subject, ctx.body.minutes);
  if (!result.ok) return H.json(ctx.res, 409, { ok: false, error: result.error });
  H.json(ctx.res, 200, { ok: true, desk: result.session.desk, endsAt: result.session.endsAt });
});

post('/api/hall/break', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const session = hall.setBreak(ctx.user.id, Boolean(ctx.body.on));
  if (!session) return H.json(ctx.res, 404, { ok: false, error: 'no session' });
  H.json(ctx.res, 200, { ok: true, onBreak: Boolean(session.breakStartedAt), endsAt: session.endsAt });
});

post('/api/hall/leave', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  hall.leave(ctx.user.id);
  H.json(ctx.res, 200, { ok: true });
});

get('/audio', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, audioPages.audioPage(ctx, { reciter: ctx.query.r }));
});

get('/audio/:reciter', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, audioPages.audioPage(ctx, { reciter: ctx.params.reciter }));
});

get('/soon/:key', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, misc.soonPage(ctx, ctx.params.key));
});

get('/status', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, misc.statusPage(ctx, {
    adminConfigured: isAdminEmail(config.adminEmail) || (config.adminEmail.includes('@') && !/[^\x00-\x7f]/.test(config.adminEmail)),
    google: config.googleEnabled,
    ai: config.aiEnabled,
  }));
});

/* ── JSON API ─────────────────────────────────────────────────────── */
post('/api/progress', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const lectureId = Number(ctx.body.lectureId);
  const lecture = db.prepare('SELECT id, duration_sec FROM lectures WHERE id = ?').get(lectureId);
  if (!lecture) return H.json(ctx.res, 404, { error: 'not found' });
  const position = Math.max(0, Math.min(Number(ctx.body.position) || 0, 60 * 60 * 12));
  const duration = Math.max(0, Number(ctx.body.duration) || Number(lecture.duration_sec) || 0);
  const completed = ctx.body.completed ? 1 : 0;
  const existing = db.prepare('SELECT completed FROM lecture_progress WHERE user_id = ? AND lecture_id = ?').get(ctx.user.id, lectureId);
  db.prepare(`INSERT INTO lecture_progress(user_id, lecture_id, position_sec, duration_sec, completed, updated_at)
    VALUES(?,?,?,?,?,?)
    ON CONFLICT(user_id, lecture_id) DO UPDATE SET
      position_sec = excluded.position_sec,
      duration_sec = CASE WHEN excluded.duration_sec > 0 THEN excluded.duration_sec ELSE lecture_progress.duration_sec END,
      completed = MAX(lecture_progress.completed, excluded.completed),
      updated_at = excluded.updated_at`)
    .run(ctx.user.id, lectureId, position, duration, completed, now());
  if (duration && !lecture.duration_sec) db.prepare('UPDATE lectures SET duration_sec = ? WHERE id = ?').run(Math.round(duration), lectureId);
  H.json(ctx.res, 200, { ok: true, completed: existing && existing.completed ? 1 : completed });
});

post('/api/favorite', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const lectureId = Number(ctx.body.lectureId);
  const value = ctx.body.value ? 1 : 0;
  const existing = db.prepare('SELECT * FROM lecture_progress WHERE user_id = ? AND lecture_id = ?').get(ctx.user.id, lectureId);
  if (existing) {
    db.prepare('UPDATE lecture_progress SET favorite = ?, updated_at = ? WHERE user_id = ? AND lecture_id = ?')
      .run(value, now(), ctx.user.id, lectureId);
  } else {
    db.prepare('INSERT INTO lecture_progress(user_id, lecture_id, favorite, updated_at) VALUES(?,?,?,?)')
      .run(ctx.user.id, lectureId, value, now());
  }
  H.json(ctx.res, 200, { ok: true, favorite: value });
});

post('/api/complete', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const lectureId = Number(ctx.body.lectureId);
  const value = ctx.body.value ? 1 : 0;
  const existing = db.prepare('SELECT * FROM lecture_progress WHERE user_id = ? AND lecture_id = ?').get(ctx.user.id, lectureId);
  if (existing) {
    db.prepare('UPDATE lecture_progress SET completed = ?, updated_at = ? WHERE user_id = ? AND lecture_id = ?')
      .run(value, now(), ctx.user.id, lectureId);
  } else {
    db.prepare('INSERT INTO lecture_progress(user_id, lecture_id, completed, updated_at) VALUES(?,?,?,?)')
      .run(ctx.user.id, lectureId, value, now());
  }
  H.json(ctx.res, 200, { ok: true, completed: value });
});

post('/api/note', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const lectureId = Number(ctx.body.lectureId);
  const body = String(ctx.body.body || '').trim().slice(0, 600);
  const at = Math.max(0, Number(ctx.body.at) || 0);
  if (!body) return H.json(ctx.res, 400, { error: 'empty' });
  const ins = db.prepare('INSERT INTO lecture_notes(user_id, lecture_id, at_sec, body, created_at) VALUES(?,?,?,?,?)')
    .run(ctx.user.id, lectureId, at, body, now());
  H.json(ctx.res, 200, { ok: true, id: Number(ins.lastInsertRowid), at, body });
});

post('/api/note/delete', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  db.prepare('DELETE FROM lecture_notes WHERE id = ? AND user_id = ?').run(Number(ctx.body.id), ctx.user.id);
  H.json(ctx.res, 200, { ok: true });
});

post('/api/file-open', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const fileId = Number(ctx.body.fileId);
  if (!fileId) return H.json(ctx.res, 400, { error: 'bad' });
  db.prepare('INSERT INTO file_opens(user_id, file_id, opened_at) VALUES(?,?,?)').run(ctx.user.id, fileId, now());
  H.json(ctx.res, 200, { ok: true });
});

post('/api/prefs', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const theme = ctx.body.theme === 'light' ? 'light' : ctx.body.theme === 'dark' ? 'dark' : null;
  const lang = ctx.body.lang === 'en' ? 'en' : ctx.body.lang === 'ar' ? 'ar' : null;
  if (theme) db.prepare('UPDATE users SET theme = ? WHERE id = ?').run(theme, ctx.user.id);
  if (lang) db.prepare('UPDATE users SET lang = ? WHERE id = ?').run(lang, ctx.user.id);
  H.json(ctx.res, 200, { ok: true });
});

/* ── admin pages & actions ────────────────────────────────────────── */
function adminPage(render) {
  return (ctx) => {
    if (!needAdmin(ctx)) return;
    H.html(ctx.res, 200, render(ctx));
  };
}

get('/admin', adminPage((ctx) => {
  const storage = (() => {
    const dir = path.join(config.dataDir, 'uploads');
    let total = 0;
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p); else total += fs.statSync(p).size;
      }
    };
    if (fs.existsSync(dir)) walk(dir);
    return total;
  })();
  const stats = {
    users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
    files: db.prepare('SELECT COUNT(*) AS c FROM files').get().c,
    lectures: db.prepare('SELECT COUNT(*) AS c FROM lectures').get().c,
    lessons: db.prepare('SELECT COUNT(*) AS c FROM lessons').get().c,
    storage,
  };
  const audit = db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 8').all();
  return adminPages.dashboard(ctx, stats, audit, {
    adminConfigured: isAdminEmail(config.adminEmail) || (config.adminEmail.includes('@') && !/[^\x00-\x7f]/.test(config.adminEmail)),
    google: config.googleEnabled, ai: config.aiEnabled,
  });
}));

get('/admin/library', adminPage((ctx) => adminPages.libraryPage(ctx, adminActions.libraryTree())));
get('/admin/files', adminPage((ctx) => adminPages.filesPage(ctx, {
  files: adminActions.filesList(),
  lessons: adminActions.lessonOptions(),
  lessonId: Number(ctx.query.lesson) || 0,
})));
get('/admin/lectures', adminPage((ctx) => adminPages.lecturesPage(ctx, {
  lectures: adminActions.lecturesList(),
  lessons: adminActions.lessonOptions(),
  teachers: db.prepare('SELECT * FROM teachers ORDER BY name').all(),
  subjects: db.prepare('SELECT * FROM subjects ORDER BY sort, id').all(),
  allFiles: db.prepare('SELECT id, title_ar FROM files ORDER BY created_at DESC LIMIT 200').all(),
})));
get('/admin/teachers', adminPage((ctx) => adminPages.teachersPage(ctx, {
  teachers: db.prepare('SELECT t.*, s.name_ar AS subject_ar FROM teachers t LEFT JOIN subjects s ON s.id = t.subject_id ORDER BY t.id DESC').all(),
  subjects: db.prepare('SELECT * FROM subjects ORDER BY sort, id').all(),
})));
get('/admin/audio', adminPage((ctx) => adminPages.audioPage(ctx, {
  reciters: db.prepare('SELECT * FROM reciters ORDER BY sort, id').all(),
  tracks: db.prepare('SELECT t.*, r.name_ar AS reciter_name FROM reciter_tracks t LEFT JOIN reciters r ON r.id = t.reciter_id ORDER BY t.id DESC').all(),
  anthems: db.prepare('SELECT * FROM anthems ORDER BY sort, id').all(),
})));
get('/admin/students', adminPage((ctx) => adminPages.studentsPage(ctx,
  db.prepare('SELECT * FROM users ORDER BY created_at DESC').all())));
get('/admin/settings', adminPage((ctx) => adminPages.settingsPage(ctx, settingsObj())));
get('/admin/audit', adminPage((ctx) => adminPages.auditPage(ctx,
  db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 200').all())));

for (const area of ['library', 'files', 'lectures', 'teachers', 'audio', 'students', 'settings']) {
  post(`/admin/${area}`, async (ctx) => {
    if (!needAdmin(ctx)) return;
    try {
      const result = await adminActions.handle(ctx, area, ctx.body, ctx.files);
      const target = result && result.redirect ? result.redirect : `/admin/${area}`;
      H.redirect(ctx.res, target);
    } catch (err) {
      console.error('admin action failed', area, err);
      const msg = err && err.userMessage ? err.userMessage : (ctx.lang === 'en' ? 'That action failed.' : 'العملية فشلت.');
      H.redirect(ctx.res, `/admin/${area}?err=${encodeURIComponent(msg)}`);
    }
  });
}

/* ── server ───────────────────────────────────────────────────────── */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  try {
    if (pathname.startsWith('/static/')) return H.serveStatic(req, res, pathname);

    // same-origin check for state-changing requests
    if (req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && !origin.includes(req.headers.host || '')) {
        return H.send(res, 403, 'cross-origin request blocked');
      }
    }

    const route = routes.find((r) => r.m === req.method && matchPattern(r.p, pathname));
    if (!route) {
      const ctx = buildContext(req, res, url, {}, Object.fromEntries(url.searchParams));
      return H.html(res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'Page not found.' : 'الصفحة مش موجودة.'));
    }
    const params = matchPattern(route.p, pathname);
    const ctx = buildContext(req, res, url, params, Object.fromEntries(url.searchParams));
    if (req.method === 'POST') {
      const parsed = await H.parseBody(req);
      ctx.body = parsed.fields;
      ctx.files = parsed.files;
    }
    await route.h(ctx);
  } catch (err) {
    if (err && err.code === 'TOO_LARGE') {
      return H.send(res, 413, 'upload too large');
    }
    console.error('request failed', req.method, pathname, err);
    try {
      const ctx = buildContext(req, res, url, {}, {});
      H.html(res, 500, authPages.errorPage(ctx, 500, ctx.lang === 'en' ? 'Something broke on the server.' : 'حصل خطأ في السيرفر.'));
    } catch { res.destroy(); }
  }
});

server.listen(config.port, () => {
  console.log(`My Baccalaureate running on http://localhost:${config.port}`);
  console.log(`Admin email: ${config.adminEmail || '(not set)'} · Google: ${config.googleEnabled ? 'on' : 'off'} · AI: ${config.aiEnabled ? 'on' : 'off'}`);
});

module.exports = server;
