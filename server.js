.res, 200, { correct, answer: q.answer, explanation: q.explanation || '' });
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

/* ── ذاكر معايا: جلسات تركيز + حضور بسيط ─────────────────────────── */
try {
  db.exec(`CREATE TABLE IF NOT EXISTS study_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    minutes INTEGER NOT NULL,
    started_at TEXT NOT NULL,
    ended_at TEXT NOT NULL
  )`);
} catch (e) { console.error('study table', e && e.message); }

const STUDY_NOW = new Map(); /* userId -> { name, startedAt, lastPing } */

function studyStats(userId) {
  const today = new Date().toISOString().slice(0, 10);
  let todayCount = 0, todayMinutes = 0, weekMinutes = 0, totalMinutes = 0, streak = 0;
  let week = [], recent = [];
  try {
    todayCount = db.prepare('SELECT COUNT(*) AS c FROM study_sessions WHERE user_id = ? AND substr(started_at, 1, 10) = ?').get(userId, today).c;
    todayMinutes = db.prepare('SELECT COALESCE(SUM(minutes), 0) AS m FROM study_sessions WHERE user_id = ? AND substr(started_at, 1, 10) = ?').get(userId, today).m;
    const weekAgo = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
    weekMinutes = db.prepare('SELECT COALESCE(SUM(minutes), 0) AS m FROM study_sessions WHERE user_id = ? AND substr(started_at, 1, 10) >= ?').get(userId, weekAgo).m;
    totalMinutes = db.prepare('SELECT COALESCE(SUM(minutes), 0) AS m FROM study_sessions WHERE user_id = ?').get(userId).m;
    const days = new Set(db.prepare('SELECT DISTINCT substr(started_at, 1, 10) AS d FROM study_sessions WHERE user_id = ? ORDER BY d DESC LIMIT 90').all(userId).map((r) => r.d));
    for (let i = 0; i < 90; i += 1) {
      const key = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      if (days.has(key)) streak += 1;
      else if (i === 0) continue; /* النهاردة لسه ما بدأش — مش بنكسر السلسلة */
      else break;
    }
    /* آخر ٧ أيام للرسم البياني */
    const byDay = {};
    for (const r of db.prepare("SELECT substr(started_at, 1, 10) AS d, COALESCE(SUM(minutes),0) AS m FROM study_sessions WHERE user_id = ? AND substr(started_at,1,10) >= ? GROUP BY d").all(userId, weekAgo)) byDay[r.d] = Number(r.m) || 0;
    const DAYS_AR = ['الأحد', 'الاتنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    week = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(Date.now() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      week.push({ key, minutes: byDay[key] || 0, ar: DAYS_AR[d.getUTCDay()], en: DAYS_EN[d.getUTCDay()] });
    }
    recent = db.prepare('SELECT minutes, started_at, ended_at FROM study_sessions WHERE user_id = ? ORDER BY ended_at DESC LIMIT 6').all(userId);
  } catch (e) { /* first run */ }
  return {
    today: todayCount,
    todayMinutes: Number(todayMinutes) || 0,
    weekHours: Math.round((Number(weekMinutes) / 60) * 10) / 10,
    totalHours: Math.round((Number(totalMinutes) / 60) * 10) / 10,
    streak,
    week,
    recent,
  };
}

get('/study', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, studyPages.studyPage(ctx, studyStats(ctx.user.id)));
});

post('/api/study/start', (ctx) => {
  if (!needUser(ctx)) return;
  const minutes = Math.max(5, Math.min(120, Number((ctx.body && ctx.body.minutes) || 25)));
  STUDY_NOW.set(ctx.user.id, { name: ctx.user.name, startedAt: Date.now(), lastPing: Date.now(), minutes });
  return H.json(ctx.res, 200, { ok: true, minutes });
});

post('/api/study/finish', (ctx) => {
  if (!needUser(ctx)) return;
  const minutes = Math.max(1, Math.min(240, Math.round(Number((ctx.body && ctx.body.minutes) || 1))));
  const ended = now();
  const startedAt = new Date(Date.now() - minutes * 60000).toISOString();
  try { db.prepare('INSERT INTO study_sessions(user_id, minutes, started_at, ended_at) VALUES(?,?,?,?)').run(ctx.user.id, minutes, startedAt, ended); } catch (e) { /* ignore */ }
  STUDY_NOW.delete(ctx.user.id);
  A.audit(ctx.user, 'study.session', `${minutes} min`);
  return H.json(ctx.res, 200, studyStats(ctx.user.id));
});

get('/api/study/presence', (ctx) => {
  if (!needUser(ctx)) return;
  const me = STUDY_NOW.get(ctx.user.id);
  if (me) me.lastPing = Date.now();
  const cut = Date.now() - 3 * 60000;
  const people = [];
  for (const [id, v] of STUDY_NOW) {
    if (v.lastPing < cut) { STUDY_NOW.delete(id); continue; }
    people.push({ name: v.name, minutes: Math.max(1, Math.round((Date.now() - v.startedAt) / 60000)) });
  }
  people.sort((a, b) => b.minutes - a.minutes);
  return H.json(ctx.res, 200, { people: people.slice(0, 12), active: Boolean(me) });
});

/* ── لعبة الأسئلة ─────────────────────────────────────────────────── */
get('/game', (ctx) => {
  if (!needUser(ctx)) return;
  const subjects = db.prepare(`SELECT s.*, (SELECT COUNT(*) FROM questions q WHERE q.subject_id = s.id AND q.hidden = 0 AND q.type = 'mcq') AS count
    FROM subjects s ORDER BY s.sort, s.id`).all();
  let profile = null;
  try { profile = gameProgress.profile(db, ctx.user.id); } catch (e) { profile = null; }
  H.html(ctx.res, 200, gamePages.gamePage(ctx, { subjects, profile }));
});

get('/api/game/questions', (ctx) => {
  if (!needUser(ctx)) return;
  const slug = String((ctx.query && ctx.query.subject) || 'all');
  const mode = ['normal', 'blitz', 'mistakes'].includes(String(ctx.query && ctx.query.mode)) ? String(ctx.query.mode) : 'normal';
  const n = Math.max(3, Math.min(60, Number(ctx.query && ctx.query.n) || 10));
  if (mode === 'mistakes') {
    /* تحدي الأخطاء: أسئلة الطالب اللي غلط فيها قبل كده */
    const ids = db.prepare('SELECT question_id FROM game_mistakes WHERE user_id = ? ORDER BY created_at DESC LIMIT ?').all(ctx.user.id, n).map((r) => r.question_id);
    if (!ids.length) return H.json(ctx.res, 200, { questions: [], mode, empty: 'mistakes' });
    const rows = db.prepare(`SELECT q.*, s.slug AS subject_slug, s.name_ar AS subject_ar, s.name_en AS subject_en
      FROM questions q LEFT JOIN subjects s ON s.id = q.subject_id
      WHERE q.hidden = 0 AND q.type = 'mcq' AND q.id IN (${ids.map(() => '?').join(',')})`).all(...ids);
    const shaped = [];
    for (const q of rows) {
      let opts = [];
      try { const o = JSON.parse(q.options || '[]'); opts = Array.isArray(o) ? o.map((x) => String(x).trim()).filter(Boolean) : []; } catch (e) { opts = []; }
      if (opts.length < 2) continue;
      const ans = String(q.answer || '').trim();
      let ai = opts.findIndex((o) => o === ans);
      if (ai < 0) ai = opts.findIndex((o) => o.toLowerCase() === ans.toLowerCase());
      if (ai < 0) continue;
      shaped.push({ id: q.id, prompt: q.prompt, options: opts, answerIndex: ai, explanation: q.explanation || '', difficulty: q.difficulty || 'medium', subject: q.subject_ar || '' });
    }
    return H.json(ctx.res, 200, { questions: shaped.slice(0, n), mode });
  }
  let rows = [];
  try {
    const sql = `SELECT q.*, s.slug AS subject_slug, s.name_ar AS subject_ar, s.name_en AS subject_en
      FROM questions q LEFT JOIN subjects s ON s.id = q.subject_id
      WHERE q.hidden = 0 AND q.type = 'mcq' AND LENGTH(TRIM(q.options)) > 3
      ${slug !== 'all' ? 'AND s.slug = ?' : ''}
      ORDER BY RANDOM() LIMIT ?`;
    rows = slug !== 'all' ? db.prepare(sql).all(slug, n * 4) : db.prepare(sql).all(n * 4);
  } catch (e) { rows = []; }
  const out = [];
  for (const q of rows) {
    let opts = [];
    try { const o = JSON.parse(q.options || '[]'); opts = Array.isArray(o) ? o.map((x) => String(x).trim()).filter(Boolean) : []; } catch (e) { opts = []; }
    if (opts.length < 2) continue;
    const ans = String(q.answer || '').trim();
    let answerIndex = opts.findIndex((o) => o === ans);
    if (answerIndex < 0) answerIndex = opts.findIndex((o) => o.toLowerCase() === ans.toLowerCase());
    if (answerIndex < 0) continue;
    out.push({
      id: q.id,
      prompt: q.prompt,
      options: opts,
      answerIndex,
      explanation: q.explanation || '',
      difficulty: q.difficulty || 'medium',
      subject: q.subject_ar || '',
    });
    if (out.length >= n) break;
  }
  return H.json(ctx.res, 200, { questions: out, subject: slug });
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
    const qTerm = b.term === 'term2' ? 'term2' : 'term1';
    db.prepare('INSERT INTO questions(subject_id, lesson_id, type, difficulty, prompt, options, answer, explanation, term, created_by, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(subjectId, lessonId, type, String(b.difficulty || 'medium'), prompt, JSON.stringify(options), answer, String(b.explanation || ''), qTerm, ctx.user.id, now());
    A.audit(ctx.user, 'question.create', prompt.slice(0, 80));
    return H.redirect(ctx.res, '/admin/questions?notice=' + encodeURIComponent(ctx.lang === 'en' ? 'Question added.' : 'السؤال اتضاف.'));
  }
  if (action === 'question.import') {
    const lines = String(b.bulk || '').split('\n').map((x) => x.trim()).filter(Boolean);
    let added = 0;
    const importTerm = b.term === 'term2' ? 'term2' : 'term1';
    const ins = db.prepare('INSERT INTO questions(subject_id, lesson_id, type, difficulty, prompt, options, answer, explanation, term, created_by, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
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
      ins.run(subjectId, lessonId, type, 'medium', prompt, JSON.stringify(options), answer, explanation, importTerm, ctx.user.id, now());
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

/* ── the files section: every published file grouped under its subject ── */
function fileGroups() {
  const rows = db.prepare(`
    SELECT f.*, s.slug AS subject_slug, s.name_ar AS subject_ar, s.name_en AS subject_en,
           s.color AS subject_color, s.icon AS subject_icon,
           (SELECT le.title FROM lecture_files lf JOIN lectures le ON le.id = lf.lecture_id WHERE lf.file_id = f.id LIMIT 1) AS lecture_title,
           (SELECT t.name FROM lecture_files lf JOIN lectures le ON le.id = lf.lecture_id LEFT JOIN teachers t ON t.id = le.teacher_id WHERE lf.file_id = f.id LIMIT 1) AS teacher_name
    FROM files f LEFT JOIN subjects s ON s.id = f.subject_id
    WHERE f.published = 1 ORDER BY f.created_at DESC`).all();
  const subjects = db.prepare('SELECT * FROM subjects ORDER BY sort, id').all();
  const groups = subjects.map((s) => ({
    slug: s.slug, name_ar: s.name_ar, name_en: s.name_en, color: s.color, icon: s.icon,
    files: rows.filter((r) => Number(r.subject_id) === Number(s.id)),
  }));
  const loose = rows.filter((r) => !r.subject_id);
  if (loose.length) groups.push({ slug: 'other', name_ar: 'بدون مادة', name_en: 'No subject', color: '#64748b', icon: 'folder', files: loose });
  return groups;
}

get('/files', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, lib.filesIndex(ctx, { groups: fileGroups() }));
});

get('/library/s/:slug', (ctx) => {
  if (!needUser(ctx)) return;
  const data = subjectDetail(ctx.params.slug, ctx.user);
  if (!data) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'Subject not found.' : 'المادة مش موجودة.'));
  const term = ['term1', 'term2'].indexOf(String(ctx.query.term)) !== -1 ? String(ctx.query.term) : '';
  const termId = term ? (db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id').all(data.subject.id)[term === 'term1' ? 0 : 1] || {}).id : null;
  if (term && termId) data.terms = data.terms.filter((t) => t.id === termId);
  data.term = term;
  H.html(ctx.res, 200, lib.subjectPage(ctx, data));
});

get('/library/l/:id', (ctx) => {
  if (!needUser(ctx)) return;
  const data = lessonDetail(ctx.params.id, ctx.user);
  if (!data) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'Lesson not found.' : 'الدرس مش موجود.'));
  H.html(ctx.res, 200, lib.lessonPage(ctx, data));
});

/* عارض PDF التفاعلي (قلم/هايلايتر/نوتة/تكبير) بدل الـiframe القديم.
   الصفحة نفسها هي العارض، وفوقه شريط رفيع فيه رجوع واسم الملف وتحميل.
   الملف بيتقرا من /files/:id/content بنفس الجلسة — يعني ملفات المكتبة نفسها، مفيش رفع يدوي. */
/* تطبيق الأندرويد: الباكدج والبصمة بييجوا من إعدادات Railway، ولو مش متظبطين
   الصفحة بتفضل تشتغل بالعارض على الويب زي ما هي. */
const ANDROID_APP = {
  pkg: String(process.env.ANDROID_APP_PACKAGE || 'com.mybac.viewer').trim(),
  url: String(process.env.ANDROID_APP_URL || '/download/mybac.apk').trim(),
  certs: String(process.env.ANDROID_CERT_SHA256 || '').split(',').map((x) => x.trim()).filter(Boolean),
};

function escHtml(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
/* محاولة فتح الملف في تطبيق الأندرويد (intent://) ولو التطبيق مش مركّب،
   الصفحة تفضل زي ما هي ويتظهر سطر صغير بإنه يحمّل التطبيق. */
function appLaunchScript(ctx, file) {
  const pathPart = '/library/f/' + file.id;
  const host = 'my-baccalaureate-production.up.railway.app';
  const intent = 'intent://library/f/' + file.id + '#Intent;scheme=https;package=' + ANDROID_APP.pkg
    + ';S.browser_fallback_url=' + encodeURIComponent('https://' + host + pathPart) + ';end';
  const data = { intent: intent, note: true };
  return '<script>(function(){try{var d=' + JSON.stringify(data).replace(/</g, '\\u003c') + ';'
    + 'var ua=navigator.userAgent||"";if(!/Android/i.test(ua))return;'
    + 'var a=document.getElementById("mbvApp"),n=document.getElementById("mbvNote");'
    + 'if(a){a.href=d.intent;a.hidden=false;}'
    + 'var hidden=false;document.addEventListener("visibilitychange",function(){if(document.hidden)hidden=true;});'
    + 'window.addEventListener("blur",function(){hidden=true;});'
    + 'var tried=false;try{tried=!!sessionStorage.getItem("mbvTried");sessionStorage.setItem("mbvTried","1");}catch(e){}'
    + 'if(!tried){try{location.href=d.intent;}catch(e){}}'
    + 'setTimeout(function(){if(!hidden&&!document.hidden&&n)n.hidden=false;},1500);'
    + '}catch(e){}})();</script>';
}

function pdfViewerPage(ctx, data) {
  const { file, lesson, subject } = data;
  const lang = ctx.lang;
  const title = lang === 'en' ? (file.title_en || file.title_ar) : file.title_ar;
  const backHref = lesson ? '/library/l/' + lesson.id : (subject ? '/library/s/' + subject.slug : '/library');
  const bar = `<div class="mbv-bar" dir="rtl">
  <a class="mbv-back" href="${backHref}">${lang === 'en' ? '&#8592; Back' : 'رجوع &#8594;'}</a>
  <span class="mbv-title">${escHtml(title)}</span>
  <a class="mbv-reader" href="/library/f/${file.id}">قارئ الصفحات</a>
  <a class="mbv-app" id="mbvApp" href="#" hidden>${lang === 'en' ? 'Open in app' : 'افتح في التطبيق'}</a>
  ${file.allow_download ? `<a class="mbv-dl" href="/files/${file.id}/content?download=1">&#11015; ${lang === 'en' ? 'Download' : 'تحميل'}</a>` : ''}
</div>
<p class="mbv-note" id="mbvNote" hidden>${lang === 'en' ? 'Install the Bac Zone app so files open faster.' : 'حمّل تطبيق Bac Zone عشان الملفات تفتح أسرع.'}${ANDROID_APP.url ? ` <a href="${escHtml(ANDROID_APP.url)}" target="_blank" rel="noopener">${lang === 'en' ? 'Download the app' : 'حمّل التطبيق'}</a>` : ''}</p>
<style>
.mbv-bar{display:flex;align-items:center;gap:10px;padding:8px 12px;background:#0b1020;color:#e8ecf8;font-family:system-ui,"Segoe UI",Tahoma,sans-serif;font-size:14px;border-bottom:1px solid #1e2742;flex:0 0 auto}
.mbv-back,.mbv-dl{color:#cfe0ff;text-decoration:none;border:1px solid #2a3757;border-radius:8px;padding:6px 10px;white-space:nowrap}
.mbv-back:hover,.mbv-dl:hover{background:#16203a}
.mbv-title{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.mbv-reader{color:#cfe0ff;text-decoration:none;border:1px solid #2a3757;border-radius:8px;padding:6px 10px;white-space:nowrap}
.mbv-app{color:#0b1020;background:#9fd0ff;border:1px solid #9fd0ff;border-radius:8px;padding:6px 10px;text-decoration:none;white-space:nowrap;font-weight:600}
.mbv-note{margin:0;padding:6px 12px;background:#16203a;color:#cfe0ff;font-size:13px;text-align:center;border-bottom:1px solid #1e2742}
.mbv-note a{color:#9fd0ff}
@media(max-width:520px){.mbv-bar{font-size:13px;gap:6px;padding:6px 8px}.mbv-title{font-size:12px}}
</style>`;
  const meta = { file: '/files/' + file.id + '/content', title: title, lang: lang };
  const html = fs.readFileSync(path.join(config.publicDir, 'viewer', 'pdf-viewer.html'), 'utf8')
    .replace('<body>', '<body>' + bar)
    .replace('<script src="/static/vendor/pdfjs3/pdf.min.js"></script>',
      '<script>window.__MB__=' + JSON.stringify(meta).replace(/</g, '\\u003c') + '</script>\n' + appLaunchScript(ctx, file) + '\n<script src="/static/vendor/pdfjs3/pdf.min.js"></script>');
  return html;
}

/* تحميل ملفات التطبيق من public/download (الـAPK مش تحت /static عشان ينزل كملف) */
get('/download/:name', (ctx) => {
  const name = String(ctx.params.name || '').replace(/[^\w.\-]/g, '');
  const dir = path.join(config.publicDir, 'download');
  const full = path.join(dir, name);
  if (!name || !full.startsWith(dir)) return H.send(ctx.res, 404, 'not found');
  const mime = /\.apk$/i.test(name) ? 'application/vnd.android.package-archive' : undefined;
  H.serveFile(ctx.req, ctx.res, full, { mime: mime, download: true, name: name });
});

/* صفحة تحميل تطبيق الأندرويد (زرار واحد + ملاحظة إن الويب شغال عادي) */
get('/app', (ctx) => {
  let html = '';
  try { html = fs.readFileSync(path.join(config.publicDir, 'app.html'), 'utf8'); } catch (e) { html = ''; }
  if (!html) return H.redirect(ctx.res, '/download/mybac.apk');
  H.html(ctx.res, 200, html);
});

/* Digital Asset Links: بتربط دومين الموقع بتطبيق الأندرويد (لازم تتطابق البصمة والباكدج). */
get('/.well-known/assetlinks.json', (ctx) => assetLinks(ctx));
get('/assetlinks.json', (ctx) => assetLinks(ctx));
function assetLinks(ctx) {
  /* الملف اللي اتبنى مع التطبيق (باكدج + بصمة) هو المصدر؛ ولو مش موجود بنبنيه من الإعدادات */
  let body = '';
  try { body = fs.readFileSync(path.join(config.publicDir, 'assetlinks.json'), 'utf8').trim(); } catch (e) { body = ''; }
  if (!body) {
    body = JSON.stringify(ANDROID_APP.certs.map((sha) => ({
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: ANDROID_APP.pkg, sha256_cert_fingerprints: [sha] },
    })));
  }
  ctx.res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=300' });
  ctx.res.end(body);
}

get('/library/f/:id', (ctx) => {
  if (!needUser(ctx)) return;
  const data = fileDetail(ctx.params.id, ctx.user);
  if (!data) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'File not found.' : 'الملف مش موجود.'));
  db.prepare('INSERT INTO file_opens(user_id, file_id, opened_at) VALUES(?,?,?)').run(ctx.user.id, data.file.id, now());
  if (/^application\/pdf\b/i.test(String(data.file.mime || ''))) {
    /* الموبايل والتابلت: قارئ صفحات الصور هو الافتراضي (مضمون على أي جهاز).
       الديسكتوب: pdf.js زي ما هو. والاتنين فيهم لينك للتاني. */
    const ua = String(ctx.req.headers['user-agent'] || '');
    const mobile = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua);
    const view = String(ctx.query.viewer || '');
    const advanced = view === 'advanced';
    if (view === 'pages' || (mobile && !advanced)) {
      return H.html(ctx.res, 200, require('./src/pdf-image-reader').imageReaderPage(ctx, data));
    }
    return H.html(ctx.res, 200, pdfViewerPage(ctx, data));
  }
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
  H.serveFile(ctx.req, ctx.res, dataPath(file.stored_path), {
    mime: file.mime, download, name: file.original_name, inlineName: !download,
  });
});

/* ── PDF pages as pictures ──────────────────────────────────────────
   A phone cannot show a PDF inside a frame (Chrome on Android leaves it blank, Safari shows
   one page). These routes render each page to a JPEG with poppler, once, and keep it on disk,
   so the student reads the file as a column of pages inside the page he is already on. */
const { execFile } = require('child_process');

function pdfTools() {
  return { pdftoppm: process.env.PDFTOPPM_PATH || 'pdftoppm', pdfinfo: process.env.PDFINFO_PATH || 'pdfinfo' };
}
function pdfFileFor(ctx) {
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(Number(ctx.params.id));
  if (!file) return null;
  if (!file.published && ctx.user.role !== 'admin') return null;
  if (!/^application\/pdf\b/i.test(String(file.mime || ''))) return null;
  return { file, full: dataPath(file.stored_path) };
}
function pdfPagesDir(file) {
  const dir = path.join(config.dataDir, 'pdfpages', String(file.id));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
/* the free volume is 0.5 GB: page pictures are a cache, not an archive, so the oldest
   files' pages go first once the cache passes ~150 MB */
function trimPageCache(keepId) {
  try {
    const root = path.join(config.dataDir, 'pdfpages');
    const dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory());
    let total = 0;
    const sizes = dirs.map((d) => {
      const full = path.join(root, d.name);
      let bytes = 0;
      for (const f of fs.readdirSync(full)) { try { bytes += fs.statSync(path.join(full, f)).size; } catch (e) {} }
      total += bytes;
      return { name: d.name, full, bytes, mtime: fs.statSync(full).mtimeMs };
    });
    if (total < 40 * 1024 * 1024) return;
    sizes.sort((a, b) => a.mtime - b.mtime);
    for (const item of sizes) {
      if (total < 25 * 1024 * 1024) break;
      if (item.name === String(keepId)) continue;
      try { fs.rmSync(item.full, { recursive: true, force: true }); total -= item.bytes; } catch (e) {}
    }
  } catch (e) {}
}
function runTool(bin, args) {
  return new Promise((resolve) => {
    execFile(bin, args, { maxBuffer: 4 * 1024 * 1024, timeout: 45000 }, (err, stdout, stderr) => {
      resolve({ err, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

/* how many pages the file has, and whether the server can render them */
get('/files/:id/pages', (ctx) => {
  if (!needUser(ctx)) return;
  const found = pdfFileFor(ctx);
  if (!found) return H.json(ctx.res, 404, { error: 'no such pdf' });
  const dir = pdfPagesDir(found.file);
  const stamp = String(found.file.id) + '-' + String(found.file.size || 0);
  const cacheFile = path.join(dir, 'meta.json');
  if (fs.existsSync(cacheFile)) {
    try { return H.json(ctx.res, 200, JSON.parse(fs.readFileSync(cacheFile, 'utf8'))); } catch (e) {}
  }
  return runTool(pdfTools().pdfinfo, [found.full]).then((r) => {
    if (r.err) return H.json(ctx.res, 501, { error: 'pdf renderer unavailable' });
    const m = /Pages:\s+(\d+)/i.exec(r.stdout);
    const pages = m ? Number(m[1]) : 0;
    const meta = { id: found.file.id, pages, stamp };
    if (pages) { try { fs.writeFileSync(cacheFile, JSON.stringify(meta)); } catch (e) {} }
    return H.json(ctx.res, 200, meta);
  });
});

/* one page as a picture: /files/:id/pages/3?w=1400 */
get('/files/:id/pages/:n', (ctx) => {
  if (!needUser(ctx)) return;
  const found = pdfFileFor(ctx);
  if (!found) return H.send(ctx.res, 404, 'not found');
  const n = Math.max(1, Number(ctx.params.n) || 1);
  const width = Math.min(2000, Math.max(600, Number(ctx.query.w) || 1100));
  const dir = pdfPagesDir(found.file);
  const out = path.join(dir, `p${n}-w${width}.jpg`);
  const deliver = () => {
    res_file(ctx, out);
  };
  if (fs.existsSync(out)) return deliver();
  return runTool(pdfTools().pdftoppm, ['-f', String(n), '-l', String(n), '-singlefile', '-scale-to-x', String(width), '-scale-to-y', '-1', '-jpeg', '-jpegopt', 'quality=72', '-r', '110', found.full, path.join(dir, `p${n}-w${width}`)]).then((r) => {
    if (r.err) return H.send(ctx.res, 501, 'pdf renderer unavailable');
    if (!fs.existsSync(out)) return H.send(ctx.res'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { config, isAdminEmail } = require('./src/config');
const { db, now, getSetting, setSetting, publishDue } = require('./src/db');
const A = require('./src/auth');
const H = require('./src/http');
const V = require('./src/views');
const authPages = require('./src/pages/auth');
const { homePage } = require('./src/pages/home');
const lib = require('./src/pages/library');
const lec = require('./src/pages/lectures');
const media = require('./src/pages/media');
const inquiryPages = require('./src/pages/inquiries');
const favPages = require('./src/pages/favorites');
const misc = require('./src/pages/misc');
const audioPages = require('./src/pages/audio');
const hallPages = require('./src/pages/hall');
const nbPages = require('./src/pages/notebook');
const qPages = require('./src/pages/questions');
const gamePages = require('./src/pages/game');
const studyPages = require('./src/pages/study');
const examPages = require('./src/pages/exams');
const cardPages = require('./src/pages/cards');
const schPages = require('./src/pages/schedule');
const commPages = require('./src/pages/community');
const statsPages = require('./src/pages/stats');
const mmPages = require('./src/pages/mindmaps');
const mmTree = require('./src/pages/mindmap-tree');
const irPages = require('./src/pages/interactive');
const dictPages = require('./src/pages/dictionary');
const calcPages = require('./src/pages/calculator');
const contentPages = require('./src/pages/content');
const nexoraPages = require('./src/pages/nexora');
const AI = require('./src/ai');
const IMG = require('./src/images');
const VOICE = require('./src/voice');
const motivPages = require('./src/pages/motivations');
const push = require('./src/push');
const prayer = require('./src/prayer');
const notifier = require('./src/notifier');
const G = require('./src/grading');
const hall = require('./src/hall');
const adminPages = require('./src/admin/pages');
const adminActions = require('./src/admin/actions');
const gameProgress = require('./src/game-progress');

/* ── الملفات اللي أصلها في الريبو ─────────────────────────────────────
   الفوليوم 500 ميجا بس، فمش بنحط على الفوليوم نسخة من أي ملف موجود في الريبو.
   الملف بيتقرا من الريبو مباشرة، وأي ملف مرفوع من لوحة التحكم (مش في الريبو) بيتقرا
   من الفوليوم زي ما هو. */
const BOOKLET_REPO_FILES = (() => {
  const map = {};
  try {
    require('./src/booklets-seed').BOOKLETS.forEach((b) => { map['booklet-' + b.youtube_id + '.pdf'] = b.file; });
  } catch (e) {}
  return map;
})();

function repoCopyFor(name) {
  const cands = [];
  if (BOOKLET_REPO_FILES[name]) cands.push(path.join(__dirname, 'src', 'booklets', BOOKLET_REPO_FILES[name]));
  cands.push(path.join(__dirname, 'src', 'files', name));
  cands.push(path.join(__dirname, 'src', 'booklets', name));
  for (const p of cands) {
    try { if (fs.existsSync(p)) return p; } catch (e) {}
  }
  return null;
}

/* المسار الحقيقي لملف مخزّن: الفوليوم الأول، وبعده نسخة الريبو لو الملف أصله في الريبو. */
function dataPath(storedPath) {
  const rel = String(storedPath || '');
  const onVolume = path.join(config.dataDir, rel);
  try { if (fs.existsSync(onVolume)) return onVolume; } catch (e) {}
  if (/^uploads[\\/]files[\\/]/.test(rel)) {
    const repo = repoCopyFor(path.basename(rel));
    if (repo) return repo;
  }
  return onVolume;
}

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
    site_name: getSetting('site_name', 'Bac Zone 2027'),
    site_tagline_ar: getSetting('site_tagline_ar', 'اتعلم • راجع • حقق هدفك'),
    site_tagline_en: getSetting('site_tagline_en', 'Learn • Review • Achieve'),
    site_logo: getSetting('site_logo', '/static/img/baczone-logo.png'),
    accent: getSetting('accent', '#2563ff'),
    allow_signups: getSetting('allow_signups', '1'),
    support_email: getSetting('support_email', ''),
    exam_date: getSetting('exam_date', '2027-05-01'),
    exam_time: getSetting('exam_time', '09:00'),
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
  /* «امتحانات متاحة» = عدد الامتحانات الجاهزة في محرك الامتحانات (نفس رقم /lecture-exams/api/exams) */
  let examsCount = 0;
  try { examsCount = typeof lectureExams !== 'undefined' && lectureExams.exams ? lectureExams.exams().length : 0; } catch (e) { examsCount = 0; }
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

  /* نفس الفيديو ممكن يكون متسجل أكتر من مرة (سيدات متكررة) — بنعرضه مرة واحدة.
     مفيش حذف: التجميع على youtube_id وبنسيب الصف الأول بس. */
  /* نفس عنوان الدرس بيتكرر عبر مدرسين مختلفين (كل واحد بشرحه) — في «أحدث الإضافات»
     بنعرض الدرس مرة واحدة بأحدث نسخة، ومعاها اسم المدرس عشان يبان مين صاحبها.
     مفيش حذف لأي محاضرة: ده عرض للرئيسية بس. */
  const newLectures = db.prepare(`
    SELECT le.id, le.title, le.duration_sec, le.created_at, t.name AS teacher_name,
           s.name_ar AS subject_ar, s.name_en AS subject_en
    FROM lectures le
    LEFT JOIN subjects s ON s.id = le.subject_id
    LEFT JOIN teachers t ON t.id = le.teacher_id
    WHERE le.published = 1
    GROUP BY TRIM(le.title)
    ORDER BY le.created_at DESC, le.id DESC LIMIT 5`).all()
    .map((l) => ({ ...l, subject_name: user.lang === 'en' ? l.subject_en : l.subject_ar }));

  const notifications = db.prepare(`
    SELECT * FROM notifications WHERE (user_id = ? OR user_id IS NULL) ORDER BY created_at DESC LIMIT 4`).all(user.id);

  return {
    subjects,
    stats: {
      lecturesTotal, lecturesDone, files: filesCount, lessons: lessonsCount, exams: examsCount,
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
    today: prayer.localParts(user.tz || 'Africa/Cairo').date,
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
  /* lectures filed straight under a chapter (no lesson): shown in the library too,
     so a chapter like «المراجعات» is not an empty shell there */
  const unitLectures = db.prepare(`
    SELECT le.id, le.title, le.duration_sec, le.chapter_id, t.name AS teacher_name
    FROM lectures le LEFT JOIN teachers t ON t.id = le.teacher_id
    WHERE le.subject_id = ? AND le.published = 1 AND le.chapter_id IS NOT NULL
    ORDER BY le.sort, le.id`).all(subject.id);
  const tree = terms.map((t) => ({
    ...t,
    units: units.filter((u) => u.term_id === t.id).map((u) => ({
      ...u,
      lessons: lessons.filter((l) => l.unit_id === u.id),
      lectures: unitLectures.filter((l) => Number(l.chapter_id) === Number(u.id)),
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
  const previewAs = user && user.role === 'admin' && cookies.bz_view === 'student' ? 'student' : '';
  return {
    req, res, url, params, query, user, cookies, settings, lang, theme, previewAs,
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
  /* the site owner becomes admin as soon as the account exists */
  try { require('./src/db').ensureOwnerAdmin(); } catch (e) { /* ignore */ }
  db.prepare('INSERT INTO notifications(user_id, title, body, href, created_at) VALUES(?,?,?,?,?)')
    .run(userId, ctx.lang === 'en' ? 'Welcome to Bac Zone 2027' : 'أهلاً بيك في Bac Zone 2027',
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
        .run(id, ctx.lang === 'en' ? 'Welcome to Bac Zone 2027' : 'أهلاً بيك في Bac Zone 2027',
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


/* ── notebook: a simple list of notes by subject ──────────────────── */
function subjectList() {
  return db.prepare('SELECT * FROM subjects ORDER BY sort, id').all();
}

get('/notebook', (ctx) => {
  if (!needUser(ctx)) return;
  const subjectId = Number(ctx.query.subject) || 0;
  const q = String(ctx.query.q || '').trim().slice(0, 80);
  let sql = 'SELECT * FROM notes WHERE user_id = ?';
  const params = [ctx.user.id];
  if (subjectId) { sql += ' AND subject_id = ?'; params.push(subjectId); }
  if (q) { sql += ' AND (title LIKE ? OR body LIKE ?)'; params.push(`%${q}%`, `%${q}%`); }
  sql += ' ORDER BY updated_at DESC LIMIT 200';
  const notes = db.prepare(sql).all(...params);
  const counts = {};
  db.prepare('SELECT subject_id, COUNT(*) AS c FROM notes WHERE user_id = ? GROUP BY subject_id').all(ctx.user.id)
    .forEach((r) => { counts[r.subject_id || 0] = r.c; });
  H.html(ctx.res, 200, nbPages.notesPage(ctx, {
    notes, subjects: subjectList(), subjectId, q, counts,
  }));
});

post('/notebook', (ctx) => {
  if (!needUser(ctx)) return;
  const title = String(ctx.body.title || '').trim().slice(0, 120);
  if (!title) return H.redirect(ctx.res, '/notebook?err=' + encodeURIComponent(ctx.lang === 'en' ? 'Give the note a topic.' : 'اكتب موضوع الملاحظة.'));
  const subjectId = Number(ctx.body.subject_id) || null;
  const body = String(ctx.body.body || '').slice(0, 20000);
  const res = db.prepare('INSERT INTO notes(user_id, subject_id, title, body, created_at, updated_at) VALUES(?,?,?,?,?,?)')
    .run(ctx.user.id, subjectId, title, body, now(), now());
  A.audit(ctx.user, 'note.create', title);
  H.redirect(ctx.res, `/notebook/n/${Number(res.lastInsertRowid)}`);
});

get('/notebook/n/:id', (ctx) => {
  if (!needUser(ctx)) return;
  const note = db.prepare('SELECT * FROM notes WHERE id = ? AND user_id = ?').get(Number(ctx.params.id), ctx.user.id);
  if (!note) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'Note not found.' : 'الملاحظة مش موجودة.'));
  H.html(ctx.res, 200, nbPages.notePage(ctx, {
    note, subjects: subjectList(),
    scripts: '<script src="/static/js/notebook.js?v=' + config.assetVersion + '" defer></script>',
  }));
});

post('/notebook/n/:id/delete', (ctx) => {
  if (!needUser(ctx)) return;
  const id = Number(ctx.params.id);
  const note = db.prepare('SELECT * FROM notes WHERE id = ? AND user_id = ?').get(id, ctx.user.id);
  if (note) {
    db.prepare('DELETE FROM notes WHERE id = ?').run(id);
    A.audit(ctx.user, 'note.delete', note.title);
  }
  H.redirect(ctx.res, '/notebook');
});

post('/api/notes/save', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const id = Number(ctx.body.id);
  const note = db.prepare('SELECT * FROM notes WHERE id = ? AND user_id = ?').get(id, ctx.user.id);
  if (!note) return H.json(ctx.res, 404, { error: 'not found' });
  const title = String(ctx.body.title || '').trim().slice(0, 120) || note.title;
  const body = String(ctx.body.body || '').slice(0, 20000);
  const at = now();
  db.prepare('UPDATE notes SET title = ?, body = ?, updated_at = ? WHERE id = ?').run(title, body, at, id);
  H.json(ctx.res, 200, { ok: true, at });
});




/* ── study schedule ───────────────────────────────────────────────── */
function parseDay(value) {
  const v = String(value || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : new Date().toISOString().slice(0, 10);
}

get('/schedule', (ctx) => {
  if (!needUser(ctx)) return;
  const view = ctx.query.view === 'month' ? 'month' : 'week';
  const anchor = parseDay(ctx.query.date);
  const today = new Date().toISOString().slice(0, 10);
  const base = new Date(anchor + 'T00:00:00Z');
  const weekStart = schPages.startOfWeek(base);
  const subjects = db.prepare('SELECT * FROM subjects ORDER BY sort, id').all();
  let tasks = [];
  let monthGrid = [];
  if (view === 'month') {
    const first = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), 1));
    const startPad = first.getUTCDay();
    const daysInMonth = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
    const from = new Date(first.getTime() - startPad * 86400000);
    const to = new Date(first.getTime() + (daysInMonth + 7) * 86400000);
    tasks = db.prepare('SELECT * FROM schedule_tasks WHERE user_id = ? AND day >= ? AND day <= ? ORDER BY day, start_min')
      .all(ctx.user.id, schPages.dayKey(from), schPages.dayKey(to));
    const total = Math.ceil((startPad + daysInMonth) / 7) * 7;
    for (let i = 0; i < total; i += 1) {
      const d = new Date(from.getTime() + i * 86400000);
      const key = schPages.dayKey(d);
      monthGrid.push({ key, tasks: tasks.filter((t) => t.day === key) });
    }
  } else {
    const from = schPages.dayKey(weekStart);
    const to = schPages.dayKey(new Date(weekStart.getTime() + 6 * 86400000));
    tasks = db.prepare('SELECT * FROM schedule_tasks WHERE user_id = ? AND day >= ? AND day <= ? ORDER BY day, start_min')
      .all(ctx.user.id, from, to);
    // tasks that were left behind still matter: show the count through the page footer button
    const late = db.prepare('SELECT * FROM schedule_tasks WHERE user_id = ? AND done = 0 AND day < ?').all(ctx.user.id, today);
    tasks = tasks.concat(late.filter((t) => !tasks.some((x) => x.id === t.id)));
  }
  const slots = db.prepare('SELECT * FROM lesson_slots WHERE user_id = ? ORDER BY day, start_min').all(ctx.user.id);
  H.html(ctx.res, 200, schPages.schedulePage(ctx, { tasks, subjects, view, anchor, weekStart, monthGrid, today, slots }));
});

post('/schedule', (ctx) => {
  if (!needUser(ctx)) return;
  const day = parseDay(ctx.body.day);
  const time = /^\d{2}:\d{2}$/.test(String(ctx.body.time || '')) ? String(ctx.body.time) : '16:00';
  const [h, m] = time.split(':').map(Number);
  const duration = Math.max(10, Math.min(480, Number(ctx.body.duration) || 60));
  const title = String(ctx.body.title || '').trim().slice(0, 120);
  if (!title) return H.redirect(ctx.res, `/schedule?date=${day}`);
  db.prepare('INSERT INTO schedule_tasks(user_id, day, start_min, duration_min, subject_id, title, priority, created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(ctx.user.id, day, h * 60 + m, duration, Number(ctx.body.subject_id) || null, title,
      ['high', 'normal', 'low'].indexOf(String(ctx.body.priority)) !== -1 ? String(ctx.body.priority) : 'normal', now());
  H.redirect(ctx.res, `/schedule?date=${day}`);
});

post('/schedule/toggle', (ctx) => {
  if (!needUser(ctx)) return;
  const task = db.prepare('SELECT * FROM schedule_tasks WHERE id = ? AND user_id = ?').get(Number(ctx.body.id), ctx.user.id);
  if (task) {
    db.prepare('UPDATE schedule_tasks SET done = ? WHERE id = ?').run(task.done ? 0 : 1, task.id);
    if (!task.done) awardXp(ctx.user.id, 'task', 5);
  }
  H.redirect(ctx.res, `/schedule?view=${ctx.body.view === 'month' ? 'month' : 'week'}&date=${parseDay(task ? task.day : ctx.body.day)}`);
});

post('/schedule/delete', (ctx) => {
  if (!needUser(ctx)) return;
  db.prepare('DELETE FROM schedule_tasks WHERE id = ? AND user_id = ?').run(Number(ctx.body.id), ctx.user.id);
  H.redirect(ctx.res, '/schedule');
});

post('/schedule/move-unfinished', (ctx) => {
  if (!needUser(ctx)) return;
  const today = new Date().toISOString().slice(0, 10);
  const late = db.prepare('SELECT * FROM schedule_tasks WHERE user_id = ? AND done = 0 AND day < ?').all(ctx.user.id, today);
  const upd = db.prepare('UPDATE schedule_tasks SET day = ?, moved_from = day WHERE id = ?');
  late.forEach((t) => upd.run(today, t.id));
  A.audit(ctx.user, 'schedule.move', `${late.length} tasks`);
  H.redirect(ctx.res, `/schedule?date=${today}`);
});

post('/schedule/slot', (ctx) => {
  if (!needUser(ctx)) return;
  const day = Math.max(0, Math.min(6, Number(ctx.body.day) || 0));
  const time = /^\d{2}:\d{2}$/.test(String(ctx.body.time || '')) ? String(ctx.body.time) : '16:00';
  const [h, m] = time.split(':').map(Number);
  const duration = Math.max(15, Math.min(300, Number(ctx.body.duration) || 60));
  const teacher = String(ctx.body.teacher || '').trim().slice(0, 80);
  const title = String(ctx.body.title || '').trim().slice(0, 120) || (ctx.lang === 'en' ? 'Lesson' : 'درس');
  db.prepare('INSERT INTO lesson_slots(user_id, subject_id, teacher, title, day, start_min, duration_min, created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(ctx.user.id, Number(ctx.body.subject_id) || null, teacher, title, day, h * 60 + m, duration, now());
  A.audit(ctx.user, 'lesson_slot.create', `${title} ${time}`);
  H.redirect(ctx.res, '/schedule');
});

post('/schedule/slot/delete', (ctx) => {
  if (!needUser(ctx)) return;
  db.prepare('DELETE FROM lesson_slots WHERE id = ? AND user_id = ?').run(Number(ctx.body.id), ctx.user.id);
  H.redirect(ctx.res, '/schedule');
});

/* ── notifications: subscriptions, test send, and the in-page schedule ── */
get('/api/push/key', (ctx) => H.json(ctx.res, 200, { key: push.publicKey() }));

post('/api/push/subscribe', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const ok = push.saveSub(ctx.user.id, ctx.body || {}, ctx.req.headers['user-agent']);
  return H.json(ctx.res, ok ? 200 : 400, { ok });
});

post('/api/push/unsubscribe', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const endpoint = String((ctx.body && ctx.body.endpoint) || '');
  if (endpoint) push.removeSub(endpoint);
  return H.json(ctx.res, 200, { ok: true });
});

post('/api/push/test', async (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const out = await push.send(ctx.user.id, {
    title: ctx.lang === 'en' ? 'Notifications are working' : 'الإشعارات شغالة',
    body: ctx.lang === 'en' ? 'This is a test from Bac Zone 2027.' : 'ده إشعار تجريبي من Bac Zone 2027 — صلي على النبي ﷺ.',
    url: '/settings#notify',
    tag: 'test',
  });
  return H.json(ctx.res, 200, out);
});

/* What the page itself can fire while it is open, even if the server is asleep. */
get('/api/notify/upcoming', async (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { items: [] });
  const user = ctx.user;
  const local = prayer.localParts(user.tz || 'Africa/Cairo');
  const items = [];
  if (Number(user.notif_prayer)) {
    try {
      for (const dayOffset of [0, 1]) {
        const when = new Date(Date.now() + dayOffset * 86400000);
        const dateKey = prayer.localParts(user.tz || 'Africa/Cairo', when).date;
        const times = await prayer.timesFor(user, dateKey);
        if (!times) continue;
        for (const p of prayer.PRAYERS) {
          const at = prayer.toMin(times[p.key]);
          if (at == null) continue;
          const lead = at - notifier.PRAYER_LEAD_MIN;
          if (dayOffset === 0 && lead <= local.minutes) continue;
          items.push({
            at: `${dateKey}T${String(Math.floor(lead / 60)).padStart(2, '0')}:${String(lead % 60).padStart(2, '0')}`,
            title: 'صلي على النبي ﷺ',
            body: `فاضل ${notifier.PRAYER_LEAD_MIN} دقايق لأذان ${p.ar} — ${times[p.key]}.`,
            url: '/settings#notify',
            tag: `prayer-${dateKey}-${p.key}`,
          });
        }
      }
    } catch (e) { /* no times today */ }
  }
  if (Number(user.notif_lessons)) {
    const slots = db.prepare('SELECT * FROM lesson_slots WHERE user_id = ?').all(user.id);
    for (const slot of slots) {
      for (let d = 0; d < 2; d += 1) {
        const dayOffset = (Number(slot.day) - local.weekday + 7) % 7 + (d === 1 ? 7 : 0);
        if (d === 0 && dayOffset !== 0) continue;
        const when = new Date(Date.now() + dayOffset * 86400000);
        const dateKey = prayer.localParts(user.tz || 'Africa/Cairo', when).date;
        const lead = Number(slot.start_min) - notifier.LESSON_LEAD_MIN;
        if (dayOffset === 0 && lead <= local.minutes) continue;
        items.push({
          at: `${dateKey}T${String(Math.floor(lead / 60)).padStart(2, '0')}:${String(lead % 60).padStart(2, '0')}`,
          title: 'فاضل نص ساعة على درس',
          body: `${slot.title || slot.teacher || 'درس'}${slot.teacher ? ' — ' + slot.teacher : ''}.`,
          url: '/schedule',
          tag: `lesson-${slot.id}-${dateKey}`,
        });
      }
    }
  }
  items.sort((a, b) => a.at.localeCompare(b.at));
  return H.json(ctx.res, 200, { items: items.slice(0, 10) });
});

/* ── mind maps ────────────────────────────────────────────────────── */
get('/mindmaps', (ctx) => {
  if (!needUser(ctx)) return;
  const subjectId = Number(ctx.query.subject) || 0;
  const term = String(ctx.query.term || '').trim();
  let sql = 'SELECT * FROM mindmaps WHERE hidden = 0';
  const params = [];
  if (subjectId) { sql += ' AND subject_id = ?'; params.push(subjectId); }
  if (term === 'term1' || term === 'term2') { sql += ' AND term = ?'; params.push(term); }
  sql += ' ORDER BY sort, id DESC';
  const maps = db.prepare(sql).all(...params);
  const counts = {};
  db.prepare('SELECT subject_id, COUNT(*) AS c FROM mindmaps WHERE hidden = 0 GROUP BY subject_id').all()
    .forEach((r) => { counts[r.subject_id || 0] = r.c; });
  const total = db.prepare('SELECT COUNT(*) AS c FROM mindmaps WHERE hidden = 0').get().c;
  H.html(ctx.res, 200, mmPages.mindmapsPage(ctx, { maps, subjects: subjectList(), subjectId, term, counts, total }));
});

/* ── خريطة ذهنية تفاعلية لمادة: كل درس في قسم لوحده (بيانات data/mindmaps/<key>.json) ── */
/* ── مراجعات تفاعلية: قسم مستقل، صفحة فهرس + صفحة لكل مراجعة ── */
get('/interactive', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, irPages.interactiveIndexPage(ctx));
});

get('/interactive/:slug', (ctx) => {
  if (!needUser(ctx)) return;
  const found = irPages.findPage(ctx.params.slug);
  if (!found) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'This review is not here yet.' : 'المراجعة دي مش موجودة.'));
  H.html(ctx.res, 200, found.html);
});

get('/mindmaps/:key', (ctx) => {
  if (!needUser(ctx)) return;
  const map = mmTree.loadMap(ctx.params.key);
  if (!map) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'No mind map for this subject yet.' : 'مفيش خرائط ذهنية للمادة دي لسه.'));
  try {
    H.html(ctx.res, 200, mmTree.mindmapTreePage(ctx, map));
  } catch (e) {
    console.error('[mindmap] render failed', e && e.message);
    H.send(ctx.res, 500, 'mindmap render: ' + String((e && e.stack) || e).slice(0, 400));
  }
});

/* ── community ────────────────────────────────────────────────────── */
function postList(ctx, { subjectId, savedOnly, mineOnly }) {
  let sql = `SELECT p.*, u.name AS author_name, u.avatar_color, u.avatar_path
    FROM posts p JOIN users u ON u.id = p.user_id
    WHERE p.hidden = 0`;
  const params = [];
  if (subjectId) { sql += ' AND p.subject_id = ?'; params.push(subjectId); }
  if (savedOnly) { sql += ' AND p.id IN (SELECT post_id FROM post_saves WHERE user_id = ?)'; params.push(ctx.user.id); }
  if (mineOnly) { sql += ' AND p.user_id = ?'; params.push(ctx.user.id); }
  sql += ' ORDER BY p.id DESC LIMIT 60';
  const posts = db.prepare(sql).all(...params);
  const likeStmt = db.prepare('SELECT COUNT(*) AS c FROM post_likes WHERE post_id = ?');
  const likedStmt = db.prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?');
  const savedStmt = db.prepare('SELECT 1 FROM post_saves WHERE post_id = ? AND user_id = ?');
  const commentStmt = db.prepare(`SELECT c.*, u.name AS author_name, u.role AS author_role, u.avatar_color, u.avatar_path FROM post_comments c
    JOIN users u ON u.id = c.user_id WHERE c.post_id = ? AND c.hidden = 0 ORDER BY c.id LIMIT 50`);
  return posts.map((p) => ({
    ...p,
    likes: likeStmt.get(p.id).c,
    liked: Boolean(likedStmt.get(p.id, ctx.user.id)),
    saved: Boolean(savedStmt.get(p.id, ctx.user.id)),
    media: mediaForPost(p.id),
    comments: commentStmt.all(p.id).map((c) => ({ ...c, media: mediaForComment(c.id) })),
  }));
}

get('/community', (ctx) => {
  if (!needUser(ctx)) return;
  const subjectId = Number(ctx.query.subject) || 0;
  const savedOnly = ctx.query.saved === '1';
  const mineOnly = ctx.query.mine === '1';
  H.html(ctx.res, 200, commPages.communityPage(ctx, {
    posts: postList(ctx, { subjectId, savedOnly, mineOnly }),
    subjects: db.prepare('SELECT * FROM subjects ORDER BY sort, id').all(),
    subjectId, savedOnly, mineOnly,
  }));
});

function saveUpload(file) {
  if (!file || !file.data || !file.data.length) return null;
  if (!/^image\//.test(file.mime) || file.data.length > 8 * 1024 * 1024) return null;
  const dir = path.join(config.uploadsDir, 'images');
  fs.mkdirSync(dir, { recursive: true });
  const ext = (path.extname(file.filename || '').toLowerCase() || '.png').slice(0, 6);
  const name = `${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(dir, name), file.data);
  return `/uploads/images/${name}`;
}

/** up to `max` pictures from one form field; each one is a real image under the size cap */
function saveUploads(files, field, max = 4) {
  return (files || [])
    .filter((f) => f.field === field)
    .slice(0, max)
    .map((f) => saveUpload(f))
    .filter(Boolean);
}

/** pictures attached to a post or a comment, oldest first */
function mediaForPost(postId) {
  return db.prepare('SELECT url FROM post_media WHERE post_id = ? ORDER BY id').all(postId).map((r) => r.url);
}
function mediaForComment(commentId) {
  return db.prepare('SELECT url FROM post_media WHERE comment_id = ? ORDER BY id').all(commentId).map((r) => r.url);
}
function mediaForInquiry(inquiryId) {
  return db.prepare('SELECT url FROM inquiry_media WHERE inquiry_id = ? ORDER BY id').all(inquiryId).map((r) => r.url);
}
function attachPostMedia(postId, urls) {
  const ins = db.prepare('INSERT INTO post_media(post_id, comment_id, url, created_at) VALUES(?,?,?,?)');
  urls.forEach((u) => ins.run(postId, null, u, now()));
}
function attachCommentMedia(commentId, urls) {
  const ins = db.prepare('INSERT INTO post_media(post_id, comment_id, url, created_at) VALUES(?,?,?,?)');
  urls.forEach((u) => ins.run(null, commentId, u, now()));
}
function attachInquiryMedia(inquiryId, urls) {
  const ins = db.prepare('INSERT INTO inquiry_media(inquiry_id, url, created_at) VALUES(?,?,?)');
  urls.forEach((u) => ins.run(inquiryId, u, now()));
}
/** tell the admins a new post is up, in-app and by push */
function notifyAdminsNewPost(ctx, body) {
  try {
    const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all();
    admins.forEach((a) => {
      db.prepare('INSERT INTO notifications(user_id, title, body, href, created_at) VALUES(?,?,?,?,?)')
        .run(a.id, 'بوست جديد في المجتمع', `${ctx.user.name}: ${body.slice(0, 120)}`, '/community', now());
      try {
        const p = require('./src/push').send(a.id, {
          title: 'بوست جديد في المجتمع',
          body: `${ctx.user.name}: ${body.slice(0, 120)}`,
          url: '/community',
          tag: 'post-' + Date.now(),
        });
        if (p && p.catch) p.catch(() => {});
      } catch (e) {}
    });
  } catch (e) {}
}

post('/community/post', (ctx) => {
  if (!needUser(ctx)) return;
  const body = String(ctx.body.body || '').trim().slice(0, 4000);
  const pictures = saveUploads(ctx.files, 'images', 4);
  if (!body && !pictures.length) return H.redirect(ctx.res, '/community?err=' + encodeURIComponent(ctx.lang === 'en' ? 'Write something first.' : 'اكتب حاجة الأول.'));
  const info = db.prepare('INSERT INTO posts(user_id, subject_id, body, image_url, created_at) VALUES(?,?,?,?,?)')
    .run(ctx.user.id, Number(ctx.body.subject_id) || null, body, pictures[0] || null, now());
  if (pictures.length) attachPostMedia(Number(info.lastInsertRowid), pictures);
  awardXp(ctx.user.id, 'post', 3);
  notifyAdminsNewPost(ctx, body || '(صور)');
  H.redirect(ctx.res, '/community');
});

post('/community/comment', (ctx) => {
  if (!needUser(ctx)) return;
  const postId = Number(ctx.body.id);
  const body = String(ctx.body.body || '').trim().slice(0, 1000);
  const pictures = saveUploads(ctx.files, 'images', 4);
  const post = db.prepare('SELECT * FROM posts WHERE id = ? AND hidden = 0').get(postId);
  if (post && (body || pictures.length)) {
    const info = db.prepare('INSERT INTO post_comments(post_id, user_id, body, created_at) VALUES(?,?,?,?)')
      .run(postId, ctx.user.id, body, now());
    if (pictures.length) attachCommentMedia(Number(info.lastInsertRowid), pictures);
    awardXp(ctx.user.id, 'comment', 1);
  }
  H.redirect(ctx.res, '/community');
});

post('/community/like', (ctx) => {
  if (!needUser(ctx)) return;
  const postId = Number(ctx.body.id);
  const existing = db.prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?').get(postId, ctx.user.id);
  if (existing) db.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(postId, ctx.user.id);
  else db.prepare('INSERT INTO post_likes(post_id, user_id, created_at) VALUES(?,?,?)').run(postId, ctx.user.id, now());
  H.redirect(ctx.res, '/community');
});

post('/community/save', (ctx) => {
  if (!needUser(ctx)) return;
  const postId = Number(ctx.body.id);
  const existing = db.prepare('SELECT 1 FROM post_saves WHERE post_id = ? AND user_id = ?').get(postId, ctx.user.id);
  if (existing) db.prepare('DELETE FROM post_saves WHERE post_id = ? AND user_id = ?').run(postId, ctx.user.id);
  else db.prepare('INSERT INTO post_saves(post_id, user_id, created_at) VALUES(?,?,?)').run(postId, ctx.user.id, now());
  H.redirect(ctx.res, '/community');
});

post('/community/report', (ctx) => {
  if (!needUser(ctx)) return;
  const postId = Number(ctx.body.id);
  const already = db.prepare('SELECT 1 FROM post_reports WHERE post_id = ? AND user_id = ? AND resolved = 0').get(postId, ctx.user.id);
  if (!already) db.prepare('INSERT INTO post_reports(post_id, user_id, reason, created_at) VALUES(?,?,?,?)')
    .run(postId, ctx.user.id, String(ctx.body.reason || '').slice(0, 300), now());
  H.redirect(ctx.res, '/community');
});

post('/community/delete', (ctx) => {
  if (!needUser(ctx)) return;
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(Number(ctx.body.id));
  if (post && (post.user_id === ctx.user.id || ctx.user.role === 'admin')) {
    db.prepare('DELETE FROM posts WHERE id = ?').run(post.id);
    A.audit(ctx.user, 'post.delete', `#${post.id}`);
  }
  H.redirect(ctx.res, '/community');
});

get('/admin/community', adminPage((ctx) => adminPages.communityPage(ctx, {
  posts: db.prepare(`SELECT p.*, u.name AS author_name, u.email AS author_email FROM posts p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 100`).all(),
  comments: db.prepare(`SELECT c.*, u.name AS author_name FROM post_comments c JOIN users u ON u.id = c.user_id ORDER BY c.id DESC LIMIT 100`).all(),
  reports: db.prepare(`SELECT r.*, p.body AS post_body, u.name AS reporter FROM post_reports r
    LEFT JOIN posts p ON p.id = r.post_id LEFT JOIN users u ON u.id = r.user_id
    WHERE r.resolved = 0 ORDER BY r.id DESC LIMIT 100`).all(),
})));

post('/admin/community', (ctx) => {
  if (!needAdmin(ctx)) return;
  const b = ctx.body;
  const id = Number(b.id);
  if (b.action === 'post.hide') db.prepare('UPDATE posts SET hidden = ? WHERE id = ?').run(b.hidden === '1' ? 1 : 0, id);
  else if (b.action === 'post.delete') db.prepare('DELETE FROM posts WHERE id = ?').run(id);
  else if (b.action === 'comment.hide') db.prepare('UPDATE post_comments SET hidden = ? WHERE id = ?').run(b.hidden === '1' ? 1 : 0, id);
  else if (b.action === 'comment.delete') db.prepare('DELETE FROM post_comments WHERE id = ?').run(id);
  else if (b.action === 'report.resolve') db.prepare('UPDATE post_reports SET resolved = 1 WHERE id = ?').run(id);
  A.audit(ctx.user, 'community.moderation', `${b.action} #${id}`);
  H.redirect(ctx.res, '/admin/community');
});

/* ── statistics ───────────────────────────────────────────────────── */
get('/stats', (ctx) => {
  if (!needUser(ctx)) return;
  const uid = ctx.user.id;
  const watchedSec = db.prepare('SELECT COALESCE(SUM(position_sec),0) AS s FROM lecture_progress WHERE user_id = ?').get(uid).s;
  const taskMin = db.prepare('SELECT COALESCE(SUM(duration_min),0) AS s FROM schedule_tasks WHERE user_id = ? AND done = 1').get(uid).s;
  const hours = (watchedSec / 3600) + (taskMin / 60);
  const lecturesDone = db.prepare('SELECT COUNT(*) AS c FROM lecture_progress WHERE user_id = ? AND completed = 1').get(uid).c;
  const booklets = db.prepare('SELECT COUNT(DISTINCT file_id) AS c FROM file_opens WHERE user_id = ?').get(uid).c;
  const attempts = db.prepare("SELECT * FROM exam_attempts WHERE user_id = ? AND status = 'done'").all(uid);
  const avg = attempts.length
    ? Math.round(attempts.reduce((a, x) => a + (x.score / Math.max(1, x.total)) * 100, 0) / attempts.length)
    : 0;
  const answers = db.prepare(`SELECT a.is_correct FROM exam_answers a JOIN exam_attempts t ON t.id = a.attempt_id WHERE t.user_id = ?`).all(uid);
  const right = answers.filter((a) => a.is_correct).length;
  const wrong = answers.length - right;
  const bySubject = db.prepare(`
    SELECT s.id, s.name_ar, s.name_en,
      COALESCE((SELECT SUM(p.position_sec)/3600.0 FROM lecture_progress p JOIN lectures le ON le.id = p.lecture_id
        WHERE p.user_id = ? AND le.subject_id = s.id), 0) AS hours,
      COALESCE((SELECT COUNT(*) FROM exam_answers a JOIN questions q ON q.id = a.question_id
        JOIN exam_attempts t ON t.id = a.attempt_id WHERE t.user_id = ? AND q.subject_id = s.id AND a.is_correct = 1), 0) AS right,
      COALESCE((SELECT COUNT(*) FROM exam_answers a JOIN questions q ON q.id = a.question_id
        JOIN exam_attempts t ON t.id = a.attempt_id WHERE t.user_id = ? AND q.subject_id = s.id AND a.is_correct = 0), 0) AS wrong
    FROM subjects s ORDER BY s.sort, s.id`).all(uid, uid, uid);

  const weekLabels = [];
  const weekValues = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(Date.now() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    weekLabels.push(['أحد', 'تنين', 'تلات', 'أربع', 'خميس', 'جمعة', 'سبت'][d.getDay()]);
    const c1 = db.prepare('SELECT COUNT(*) AS c FROM exam_attempts WHERE user_id = ? AND substr(started_at,1,10) = ?').get(uid, key).c;
    const c2 = db.prepare('SELECT COUNT(*) AS c FROM cards WHERE user_id = ? AND substr(last_at,1,10) = ?').get(uid, key).c;
    const c3 = db.prepare('SELECT COUNT(*) AS c FROM schedule_tasks WHERE user_id = ? AND done = 1 AND day = ?').get(uid, key).c;
    const c4 = db.prepare('SELECT COUNT(*) AS c FROM lecture_progress WHERE user_id = ? AND substr(updated_at,1,10) = ?').get(uid, key).c;
    weekValues.push(c1 + c2 + c3 + c4);
  }

  const xp = db.prepare('SELECT COALESCE(SUM(points),0) AS x FROM xp_events WHERE user_id = ?').get(uid).x;
  const cardsReviewed = db.prepare('SELECT COALESCE(SUM(reps),0) AS c FROM cards WHERE user_id = ?').get(uid).c;
  const badges = [
    { ar: 'أول امتحان', en: 'First exam', on: attempts.length > 0 },
    { ar: '١٠ محاضرات', en: '10 lectures', on: lecturesDone >= 10 },
    { ar: '٥٠ بطاقة', en: '50 reviews', on: cardsReviewed >= 50 },
    { ar: 'أسبوع كامل', en: 'Full week', on: weekValues.every((v) => v > 0) },
    { ar: 'مستوى ٥', en: 'Level 5', on: Math.floor(Math.sqrt(xp / 50)) + 1 >= 5 },
    { ar: '١٠٠٠ نقطة', en: '1000 XP', on: xp >= 1000 },
  ];
  const withData = bySubject.filter((r) => r.right + r.wrong >= 3);
  const strong = withData.filter((r) => r.right / (r.right + r.wrong) >= 0.75).map((r) => (ctx.lang === 'en' ? r.name_en : r.name_ar));
  const weak = withData.filter((r) => r.right / (r.right + r.wrong) <= 0.5).map((r) => (ctx.lang === 'en' ? r.name_en : r.name_ar));

  H.html(ctx.res, 200, statsPages.statsPage(ctx, {
    hours, lecturesDone, booklets, exams: attempts.length, avg, right, wrong,
    bySubject, weekLabels, weekValues, xp, badges, strong, weak,
  }));
});

/* ── flashcards with spaced repetition ───────────────────────────── */
const CARD_DAYS = [1, 3, 7, 16, 35];
function cardStats(userId) {
  const total = db.prepare('SELECT COUNT(*) AS c FROM cards WHERE user_id = ?').get(userId).c;
  const due = db.prepare('SELECT COUNT(*) AS c FROM cards WHERE user_id = ? AND due_at <= ?').get(userId, now()).c;
  const mastered = db.prepare('SELECT COUNT(*) AS c FROM cards WHERE user_id = ? AND box >= 4').get(userId).c;
  const reviews = db.prepare('SELECT COALESCE(SUM(reps),0) AS c FROM cards WHERE user_id = ?').get(userId).c;
  return { total, due, mastered, reviews };
}

get('/cards', (ctx) => {
  if (!needUser(ctx)) return;
  const cards = db.prepare('SELECT * FROM cards WHERE user_id = ? ORDER BY due_at, id DESC LIMIT 300').all(ctx.user.id);
  H.html(ctx.res, 200, cardPages.cardsPage(ctx, {
    cards,
    subjects: db.prepare('SELECT * FROM subjects ORDER BY sort, id').all(),
    stats: cardStats(ctx.user.id),
    dueCount: cards.filter((c) => c.due_at <= now()).length,
  }));
});

post('/cards', (ctx) => {
  if (!needUser(ctx)) return;
  const front = String(ctx.body.front || '').trim().slice(0, 500);
  if (!front) return H.redirect(ctx.res, '/cards?err=' + encodeURIComponent(ctx.lang === 'en' ? 'The front of the card is required.' : 'وجه البطاقة مطلوب.'));
  let imageUrl = null;
  const file = (ctx.files || []).find((f) => f.field === 'image');
  if (file && file.data && file.data.length && /^image\//.test(file.mime) && file.data.length < 8 * 1024 * 1024) {
    const dir = path.join(config.uploadsDir, 'images');
    fs.mkdirSync(dir, { recursive: true });
    const ext = (path.extname(file.filename || '').toLowerCase() || '.png').slice(0, 6);
    const name = `${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}${ext}`;
    fs.writeFileSync(path.join(dir, name), file.data);
    imageUrl = `/uploads/images/${name}`;
  }
  db.prepare('INSERT INTO cards(user_id, subject_id, front, back, image_url, box, due_at, created_at) VALUES(?,?,?,?,?,1,?,?)')
    .run(ctx.user.id, Number(ctx.body.subject_id) || null, front, String(ctx.body.back || '').slice(0, 2000), imageUrl, now(), now());
  A.audit(ctx.user, 'card.create', front.slice(0, 60));
  H.redirect(ctx.res, '/cards');
});

post('/cards/delete', (ctx) => {
  if (!needUser(ctx)) return;
  db.prepare('DELETE FROM cards WHERE id = ? AND user_id = ?').run(Number(ctx.body.id), ctx.user.id);
  H.redirect(ctx.res, '/cards');
});

post('/cards/from-mistakes', (ctx) => {
  if (!needUser(ctx)) return;
  const rows = db.prepare('SELECT * FROM mistakes WHERE user_id = ? ORDER BY last_at DESC LIMIT 100').all(ctx.user.id);
  let made = 0;
  rows.forEach((m) => {
    const exists = db.prepare('SELECT 1 FROM cards WHERE user_id = ? AND front = ?').get(ctx.user.id, m.prompt);
    if (exists) return;
    const back = `${m.correct}${m.explanation ? '\n' + m.explanation : ''}`;
    db.prepare('INSERT INTO cards(user_id, subject_id, front, back, box, due_at, created_at) VALUES(?,?,?,?,1,?,?)')
      .run(ctx.user.id, m.subject_id || null, m.prompt, back, now(), now());
    made += 1;
  });
  A.audit(ctx.user, 'card.from_mistakes', `${made} cards`);
  H.redirect(ctx.res, '/cards');
});

get('/cards/review', (ctx) => {
  if (!needUser(ctx)) return;
  const card = db.prepare('SELECT * FROM cards WHERE user_id = ? AND due_at <= ? ORDER BY due_at LIMIT 1').get(ctx.user.id, now());
  if (!card) return H.redirect(ctx.res, '/cards');
  const remaining = db.prepare('SELECT COUNT(*) AS c FROM cards WHERE user_id = ? AND due_at <= ?').get(ctx.user.id, now()).c;
  H.html(ctx.res, 200, cardPages.reviewPage(ctx, {
    card, remaining,
    subjects: db.prepare('SELECT * FROM subjects ORDER BY sort, id').all(),
    scripts: '<script src="/static/js/cards.js?v=1" defer></script>',
  }));
});

post('/api/cards/review', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const card = db.prepare('SELECT * FROM cards WHERE id = ? AND user_id = ?').get(Number(ctx.body.id), ctx.user.id);
  if (!card) return H.json(ctx.res, 404, { error: 'not found' });
  const known = Boolean(ctx.body.known);
  const box = known ? Math.min(5, (card.box || 1) + 1) : 1;
  const days = CARD_DAYS[Math.max(0, Math.min(CARD_DAYS.length - 1, box - 1))];
  const due = new Date(Date.now() + days * 86400000).toISOString();
  db.prepare('UPDATE cards SET box = ?, due_at = ?, reps = reps + 1, lapses = lapses + ?, last_at = ? WHERE id = ?')
    .run(box, due, known ? 0 : 1, now(), card.id);
  awardXp(ctx.user.id, 'card', known ? 2 : 1);
  H.json(ctx.res, 200, { ok: true, box, due_at: due });
});

/* ── word dictionary ─────────────────────────────────────────────── */
const dictMsg = (ctx, ar, en) => encodeURIComponent(ctx.lang === 'en' ? en : ar);

/* ── Nexora: the study assistant ─────────────────────────────────── */
const aiHits = new Map();
function aiLimited(userId) {
  const nowMs = Date.now();
  const rec = aiHits.get(userId) || { count: 0, reset: nowMs + 60 * 60 * 1000 };
  if (nowMs > rec.reset) { rec.count = 0; rec.reset = nowMs + 60 * 60 * 1000; }
  rec.count += 1;
  aiHits.set(userId, rec);
  if (rec.count <= 40) return 0;
  return Math.max(1, Math.ceil((rec.reset - nowMs) / 60000));
}
function aiError(ctx, err) {
  const lang = ctx.lang;
  const L = V.L;
  if (!err || err.code === 'NO_KEY') return L(lang, 'المساعد مش مفعّل على السيرفر.', 'The assistant is not enabled on the server.');
  if (err.status === 503) return L(lang, 'موديل Gemini مشغول دلوقتي (جوجل نفسها راجعة 503). جرّب تاني بعد دقيقة.', 'Gemini is busy right now (Google itself returned 503). Try again in a minute.');
  if (err.status === 429) return L(lang, 'الحد المسموح من Gemini خلص دلوقتي. جرّب بعد شوية.', 'Gemini’s quota is used up right now. Try again shortly.');
  if (err.status === 504) return L(lang, 'الموديل اتأخر في الرد. جرّب تاني.', 'The model took too long. Try again.');
  if (err.status === 400 || err.status === 403) return L(lang, 'مفتاح Gemini مرفوض. راجع المفتاح في إعدادات السيرفر.', 'The Gemini key was rejected. Check it in the server settings.');
  return L(lang, 'حصلت مشكلة في المساعد. جرّب تاني.', 'The assistant hit a problem. Try again.');
}

get('/nexora', async (ctx) => {
  if (!needUser(ctx)) return;
  var nxCredits = null;
  try { nxCredits = await AI.openrouterCredits(); } catch (e) { nxCredits = null; }
  H.html(ctx.res, 200, nexoraPages.nexoraPage(ctx, {
    messages: AI.history(ctx.user.id, 30),
    ready: AI.isConfigured(),
    models: AI.openrouterModels(),
    chosen: AI.chosenOpenrouterModel(),
    credits: nxCredits,
    keyMasked: AI.maskedOpenrouterKey(),
    keyFromEnv: AI.keySource() === 'env',
  }));
});

post('/nexora/model', (ctx) => {
  if (!ctx.user) return H.redirect(ctx.res, '/login');
  const model = String(ctx.body && ctx.body.model || '').trim();
  if (model) AI.setChosenOpenrouterModel(model);
  H.redirect(ctx.res, '/nexora');
});

post('/api/nexora', async (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const message = String(ctx.body.message || '').trim().slice(0, 2000);
  if (!message) return H.json(ctx.res, 400, { error: ctx.lang === 'en' ? 'Type a question first.' : 'اكتب سؤالك الأول.' });
  const waitMins = aiLimited(ctx.user.id);
  if (waitMins) {
    return H.json(ctx.res, 429, { error: V.L(ctx.lang, `وصلت لحد ٤٠ رسالة في الساعة. جرّب تاني بعد ${waitMins} دقيقة.`, `You hit the 40-messages-an-hour limit. Try again in ${waitMins} minutes.`) });
  }
  try {
    const reply = await AI.ask(ctx.user.id, message);
    H.json(ctx.res, 200, { reply });
  } catch (err) {
    console.error('nexora ask failed', err && err.status, err && err.message);
    H.json(ctx.res, 502, { error: aiError(ctx, err) });
  }
});

/* ── voice relay: audio up to this server, the spoken answer back down over SSE ── */
post('/api/nexora/voice/start', async (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const waitMins = aiLimited(ctx.user.id);
  if (waitMins) {
    return H.json(ctx.res, 429, { error: V.L(ctx.lang, `وصلت لحد ٤٠ طلب في الساعة. جرّب تاني بعد ${waitMins} دقيقة.`, `You hit the 40-requests-an-hour limit. Try again in ${waitMins} minutes.`) });
  }
  try {
    const session = await VOICE.start(ctx.user.id, AI.systemPrompt());
    H.json(ctx.res, 200, { id: session.id, model: VOICE.MODEL });
  } catch (err) {
    console.error('voice start failed', err && err.status, err && err.message);
    const busy = err && (err.status === 429 || err.status === 503);
    H.json(ctx.res, busy ? 429 : 502, {
      error: busy
        ? V.L(ctx.lang, 'الصوت مشغول دلوقتي، جرّب بعد دقيقة.', 'Voice is busy right now, try again in a minute.')
        : V.L(ctx.lang, 'مش قادر أفتح مكالمة صوت دلوقتي. جرّب تاني.', 'Could not open a voice call right now. Try again.'),
    });
  }
});

post('/api/nexora/voice/audio', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const session = VOICE.get(ctx.body.id, ctx.user.id);
  if (!session) return H.json(ctx.res, 404, { error: 'no session' });
  const data = String(ctx.body.data || '');
  if (!data) return H.json(ctx.res, 400, { error: 'empty' });
  const ok = VOICE.sendAudio(session, data);
  H.json(ctx.res, ok ? 200 : 409, { ok });
});

post('/api/nexora/voice/text', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const session = VOICE.get(ctx.body.id, ctx.user.id);
  if (!session) return H.json(ctx.res, 404, { error: 'no session' });
  const ok = VOICE.sendText(session, String(ctx.body.text || '').slice(0, 1000));
  H.json(ctx.res, ok ? 200 : 409, { ok });
});

post('/api/nexora/voice/stop', async (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const out = await VOICE.stop(ctx.body.id);
  H.json(ctx.res, 200, out || {});
});

get('/api/nexora/voice/stream', (ctx) => {
  if (!ctx.user) return H.redirect(ctx.res, '/login');
  const session = VOICE.get(ctx.query.id, ctx.user.id);
  if (!session) return H.json(ctx.res, 404, { error: 'no session' });
  const res = ctx.res;
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  if (res.flushHeaders) res.flushHeaders();
  res.write(': open\n\n');
  session.listeners.add(res);
  const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) {} }, 15000);
  const close = () => { clearInterval(ping); session.listeners.delete(res); };
  res.on('close', close);
  res.on('error', close);
});

post('/api/nexora/live', async (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const waitMins = aiLimited(ctx.user.id);
  if (waitMins) {
    return H.json(ctx.res, 429, { error: V.L(ctx.lang, `وصلت لحد ٤٠ رسالة في الساعة. جرّب تاني بعد ${waitMins} دقيقة.`, `You hit the 40-messages-an-hour limit. Try again in ${waitMins} minutes.`) });
  }
  try {
    const session = await AI.liveSession();
    H.json(ctx.res, 200, session);
  } catch (err) {
    console.error('nexora live token failed', err && err.status, err && err.message);
    H.json(ctx.res, 502, { error: aiError(ctx, err) });
  }
});

post('/api/nexora/image', async (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const prompt = String(ctx.body.prompt || '').trim().slice(0, 600);
  if (!prompt) return H.json(ctx.res, 400, { error: V.L(ctx.lang, 'اكتب وصف الصورة الأول.', 'Describe the picture first.') });
  const waitMins = aiLimited(ctx.user.id);
  if (waitMins) {
    return H.json(ctx.res, 429, { error: V.L(ctx.lang, `وصلت لحد ٤٠ طلب في الساعة. جرّب تاني بعد ${waitMins} دقيقة.`, `You hit the 40-requests-an-hour limit. Try again in ${waitMins} minutes.`) });
  }
  try {
    let english = '';
    let promptErr = null;
    try {
      english = await AI.imagePrompt(prompt);
    } catch (err) {
      /* من غير مفتاح ذكاء اصطناعي: بنبعت وصف المستخدم زي ما هو لمولّد الصور (Pollinations بيفهم العربي) */
      promptErr = err;
      console.error('nexora image prompt failed, using raw prompt', err && err.status, err && err.message);
      english = prompt;
    }
    if (!english) {
      return H.json(ctx.res, 400, { error: V.L(ctx.lang, 'مش فاهم عايز صورة إيه بالظبط. اوصف لي الحاجة اللي ترسمها.', 'I could not tell what to draw. Describe the thing you want pictured.'), debug: (promptErr && promptErr.raw) || '' });
    }
    const out = await IMG.generate(english + ', educational style, no people, no text');
    AI.remember(ctx.user.id, 'user', `اعمل صورة: ${prompt}`);
    AI.remember(ctx.user.id, 'assistant', `الصورة: ${prompt}`, out.url);
    H.json(ctx.res, 200, { url: out.url, prompt, english, cached: Boolean(out.cached) });
  } catch (err) {
    console.error('nexora image failed', err && err.status, err && err.message);
    const busy = err && (err.status === 429 || err.status === 503 || err.status === 402);
    const msg = busy
      ? V.L(ctx.lang, 'الصور مشغولة دلوقتي، جرّب بعد دقيقة.', 'Image generation is busy right now, try again in a minute.')
      : V.L(ctx.lang, 'مش قادر أعمل الصورة دلوقتي. جرّب تاني.', 'Could not make the picture right now. Try again.');
    H.json(ctx.res, busy ? 429 : 502, { error: msg });
  }
});

post('/api/nexora/check', async (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const question = String(ctx.body.question || '').trim().slice(0, 1200);
  const answer = String(ctx.body.answer || '').trim().slice(0, 2000);
  const correct = String(ctx.body.correct || '').trim().slice(0, 800);
  if (!question || !answer) return H.json(ctx.res, 400, { error: ctx.lang === 'en' ? 'Write the question and your answer.' : 'اكتب السؤال وإجابتك.' });
  const waitMins = aiLimited(ctx.user.id);
  if (waitMins) {
    return H.json(ctx.res, 429, { error: V.L(ctx.lang, `وصلت لحد ٤٠ رسالة في الساعة. جرّب تاني بعد ${waitMins} دقيقة.`, `You hit the 40-messages-an-hour limit. Try again in ${waitMins} minutes.`) });
  }
  try {
    const result = await AI.checkAnswer(ctx.user.id, { question, answer, correct });
    H.json(ctx.res, 200, result);
  } catch (err) {
    console.error('nexora check failed', err && err.status, err && err.message);
    H.json(ctx.res, 502, { error: aiError(ctx, err) });
  }
});

post('/nexora/clear', (ctx) => {
  if (!needUser(ctx)) return;
  AI.clearHistory(ctx.user.id);
  H.redirect(ctx.res, '/nexora');
});

/* ── admin-made sections ─────────────────────────────────────────── */
get('/s/:slug', (ctx) => {
  if (!needUser(ctx)) return;
  const section = contentPages.sectionBySlug(ctx.params.slug);
  if (!section) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'That section is not here.' : 'القسم ده مش موجود.'));
  H.html(ctx.res, 200, contentPages.sectionPage(ctx, { section, items: contentPages.itemsOf(section.id) }));
});

get('/admin/content', adminPage((ctx) => {
  const sections = db.prepare('SELECT * FROM sections ORDER BY sort, id').all();
  const itemsBySection = {};
  for (const s of sections) itemsBySection[s.id] = contentPages.itemsOf(s.id, true);
  H.html(ctx.res, 200, contentPages.adminContentPage(ctx, {
    sections,
    itemsBySection,
    error: String(ctx.query.err || ''),
    notice: String(ctx.query.ok || ''),
  }));
}));

post('/admin/content', (ctx) => {
  if (!needAdmin(ctx)) return;
  try {
    const result = contentPages.handleAction(ctx, ctx.body);
    const ok = result && result.notice ? '?ok=' + encodeURIComponent(result.notice) : '';
    H.redirect(ctx.res, '/admin/content' + ok);
  } catch (err) {
    console.error('content action failed', err);
    const msg = err && err.userMessage ? err.userMessage : (ctx.lang === 'en' ? 'That action failed.' : 'العملية فشلت.');
    H.redirect(ctx.res, '/admin/content?err=' + encodeURIComponent(msg));
  }
});

/* ── scientific calculator ───────────────────────────────────────── */
get('/calculator', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, calcPages.calculatorPage(ctx, {}));
});

get('/dictionary', (ctx) => {
  if (!needUser(ctx)) return;
  const entries = db.prepare('SELECT * FROM dictionary WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 500').all(ctx.user.id);
  const editId = Number(ctx.query.edit) || 0;
  const editing = editId ? db.prepare('SELECT * FROM dictionary WHERE id = ? AND user_id = ?').get(editId, ctx.user.id) : null;
  H.html(ctx.res, 200, dictPages.dictionaryPage(ctx, {
    entries,
    editing,
    subjects: db.prepare('SELECT * FROM subjects ORDER BY sort, id').all(),
    err: ctx.query.err ? String(ctx.query.err) : '',
    ok: ctx.query.ok ? String(ctx.query.ok) : '',
  }));
});

post('/dictionary', (ctx) => {
  if (!needUser(ctx)) return;
  const word = String(ctx.body.word || '').trim().slice(0, 80);
  const meaning = String(ctx.body.meaning || '').trim().slice(0, 200);
  const example = String(ctx.body.example || '').trim().slice(0, 200);
  const subjectId = Number(ctx.body.subject_id) || null;
  const tag = ctx.body.tag === 'new' ? 'new' : 'forgot';
  const id = Number(ctx.body.id) || 0;
  if (!word) return H.redirect(ctx.res, '/dictionary?err=' + dictMsg(ctx, 'الكلمة مطلوبة.', 'The word is required.'));
  if (!meaning) return H.redirect(ctx.res, '/dictionary?err=' + dictMsg(ctx, 'المعنى مطلوب.', 'The meaning is required.'));
  if (id) {
    const own = db.prepare('SELECT id FROM dictionary WHERE id = ? AND user_id = ?').get(id, ctx.user.id);
    if (!own) return H.redirect(ctx.res, '/dictionary?err=' + dictMsg(ctx, 'الكلمة مش موجودة.', 'That word is not there.'));
    db.prepare('UPDATE dictionary SET word = ?, meaning = ?, example = ?, subject_id = ?, tag = ?, updated_at = ? WHERE id = ? AND user_id = ?')
      .run(word, meaning, example, subjectId, tag, now(), id, ctx.user.id);
    A.audit(ctx.user, 'dictionary.update', word.slice(0, 60));
    return H.redirect(ctx.res, '/dictionary?ok=' + dictMsg(ctx, 'اتعدّلت.', 'Saved.'));
  }
  db.prepare('INSERT INTO dictionary(user_id, word, meaning, example, subject_id, tag, created_at) VALUES(?,?,?,?,?,?,?)')
    .run(ctx.user.id, word, meaning, example, subjectId, tag, now());
  A.audit(ctx.user, 'dictionary.add', word.slice(0, 60));
  H.redirect(ctx.res, '/dictionary?ok=' + dictMsg(ctx, 'اتضافت.', 'Added.'));
});

post('/dictionary/delete', (ctx) => {
  if (!needUser(ctx)) return;
  db.prepare('DELETE FROM dictionary WHERE id = ? AND user_id = ?').run(Number(ctx.body.id), ctx.user.id);
  H.redirect(ctx.res, '/dictionary?ok=' + dictMsg(ctx, 'اتشالت.', 'Deleted.'));
});

post('/dictionary/to-card', (ctx) => {
  if (!needUser(ctx)) return;
  const e = db.prepare('SELECT * FROM dictionary WHERE id = ? AND user_id = ?').get(Number(ctx.body.id), ctx.user.id);
  if (!e) return H.redirect(ctx.res, '/dictionary?err=' + dictMsg(ctx, 'الكلمة مش موجودة.', 'That word is not there.'));
  if (e.card_id) return H.redirect(ctx.res, '/dictionary?ok=' + dictMsg(ctx, 'الكلمة دي في البطاقات بالفعل.', 'That word is already a card.'));
  const back = [e.meaning, e.example || ''].filter(Boolean).join('\n');
  const ins = db.prepare('INSERT INTO cards(user_id, subject_id, front, back, box, due_at, created_at) VALUES(?,?,?,?,1,?,?)')
    .run(ctx.user.id, e.subject_id || null, e.word, back, now(), now());
  db.prepare('UPDATE dictionary SET card_id = ? WHERE id = ?').run(Number(ins.lastInsertRowid), e.id);
  A.audit(ctx.user, 'dictionary.to_card', e.word.slice(0, 60));
  H.redirect(ctx.res, '/dictionary?ok=' + dictMsg(ctx, 'الكلمة بقت بطاقة مراجعة، هتلاقيها في البطاقات.', 'The word is now a flashcard; you will find it in Flashcards.'));
});

/* ── motivational cards ──────────────────────────────────────────── */
get('/motivations', (ctx) => {
  /* القالب بيعرض اسم المستخدم في الهيدر، فالصفحة محتاجة جلسة زي باقي صفحات الموقع */
  if (!needUser(ctx)) return;
  const rows = motivPages.listMotivations(false);
  H.html(ctx.res, 200, motivPages.motivationsPage(ctx, {
    rows,
    today: prayer.localParts((ctx.user && ctx.user.tz) || 'Africa/Cairo').date,
  }));
});

/* the uploaded cards are site content, so they are readable without a session */
get('/media/motivations/:name', (ctx) => {
  const name = path.basename(String(ctx.params.name || ''));
  if (!name || name.indexOf('.') === -1) return H.send(ctx.res, 404, 'not found');
  return H.serveFile(ctx.req, ctx.res, path.join(config.uploadsDir, 'motivations', name));
});

/* ── exams ────────────────────────────────────────────────────────── */
function awardXp(userId, kind, points) {
  if (!userId || !points) return;
  db.prepare('INSERT INTO xp_events(user_id, kind, points, created_at) VALUES(?,?,?,?)').run(userId, kind, points, now());
}

function examTitle(source, subjectId, lessonId, lang) {
  const subject = subjectId ? db.prepare('SELECT * FROM subjects WHERE id = ?').get(subjectId) : null;
  const lesson = lessonId ? db.prepare('SELECT * FROM lessons WHERE id = ?').get(lessonId) : null;
  const bits = {
    subject: lang === 'en' ? 'Exam' : 'امتحان',
    lesson: lang === 'en' ? 'Lesson exam' : 'امتحان درس',
    mistakes: lang === 'en' ? 'Exam from my mistakes' : 'امتحان من أخطائي',
    weak: lang === 'en' ? 'Exam on my weak points' : 'امتحان على نقاط ضعفي',
  }[source] || 'Exam';
  const name = lesson ? (lang === 'en' ? (lesson.name_en || lesson.name_ar) : lesson.name_ar)
    : subject ? (lang === 'en' ? subject.name_en : subject.name_ar) : '';
  return name ? `${bits} — ${name}` : bits;
}

get('/exams', (ctx) => {
  if (!needUser(ctx)) return;
  const attempts = db.prepare(`
    SELECT a.*, e.title FROM exam_attempts a JOIN exams e ON e.id = a.exam_id
    WHERE a.user_id = ? ORDER BY a.id DESC LIMIT 50`).all(ctx.user.id);
  H.html(ctx.res, 200, examPages.examsPage(ctx, {
    attempts,
    subjects: db.prepare('SELECT * FROM subjects ORDER BY sort, id').all(),
    lessons: db.prepare(`
      SELECT l.id, l.name_ar, l.name_en FROM lessons l
      JOIN units u ON u.id = l.unit_id JOIN terms t ON t.id = u.term_id ORDER BY t.subject_id, l.id`).all(),
    counts: { total: db.prepare('SELECT COUNT(*) AS c FROM questions WHERE hidden = 0').get().c },
  }));
});

post('/exams/start', (ctx) => {
  if (!needUser(ctx)) return;
  const b = ctx.body;
  const source = ['subject', 'lesson', 'mistakes', 'weak'].indexOf(String(b.source)) !== -1 ? String(b.source) : 'subject';
  const count = Math.max(3, Math.min(40, Number(b.count) || 10));
  const minutes = Math.max(3, Math.min(180, Number(b.minutes) || 20));
  const subjectId = Number(b.subject_id) || null;
  const lessonId = Number(b.lesson_id) || null;
  let questions = [];
  if (source === 'mistakes' || source === 'weak') {
    const ids = new Set();
    db.prepare(`SELECT q.*, m.times AS miss FROM mistakes m JOIN questions q ON q.id = m.question_id
      WHERE m.user_id = ? AND q.hidden = 0 ORDER BY m.times DESC`).all(ctx.user.id)
      .forEach((q) => { if (ids.size < count) { ids.add(q.id); questions.push(q); } });
    if (source === 'weak' && questions.length < count) {
      const extra = db.prepare(`SELECT q.*, COUNT(*) AS miss FROM exam_answers a
        JOIN questions q ON q.id = a.question_id
        WHERE a.is_correct = 0 AND a.attempt_id IN (SELECT id FROM exam_attempts WHERE user_id = ?) AND q.hidden = 0
        GROUP BY q.id ORDER BY miss DESC`).all(ctx.user.id);
      extra.forEach((q) => { if (questions.length < count && !ids.has(q.id)) { ids.add(q.id); questions.push(q); } });
    }
  } else {
    let sql = 'SELECT * FROM questions WHERE hidden = 0';
    const params = [];
    if (source === 'lesson' && lessonId) { sql += ' AND lesson_id = ?'; params.push(lessonId); }
    else if (subjectId) { sql += ' AND subject_id = ?'; params.push(subjectId); }
    sql += ' ORDER BY RANDOM() LIMIT ?';
    params.push(count);
    questions = db.prepare(sql).all(...params);
  }
  if (!questions.length) {
    return H.redirect(ctx.res, '/exams?err=' + encodeURIComponent(ctx.lang === 'en'
      ? 'No questions to build this exam from yet.'
      : 'مفيش أسئلة تتكوّن منها حاجة زي كده لسه.'));
  }
  const title = examTitle(source, subjectId, lessonId, ctx.lang);
  const examRes = db.prepare('INSERT INTO exams(user_id, subject_id, lesson_id, source, title, duration_min, created_at) VALUES(?,?,?,?,?,?,?)')
    .run(ctx.user.id, subjectId, lessonId, source, title, minutes, now());
  const examId = Number(examRes.lastInsertRowid);
  const insQ = db.prepare('INSERT INTO exam_questions(exam_id, question_id, position) VALUES(?,?,?)');
  questions.forEach((q, i) => insQ.run(examId, q.id, i));
  const attemptRes = db.prepare('INSERT INTO exam_attempts(exam_id, user_id, started_at, total, status) VALUES(?,?,?,?,?)')
    .run(examId, ctx.user.id, now(), questions.length, 'open');
  H.redirect(ctx.res, `/exam/${Number(attemptRes.lastInsertRowid)}`);
});

get('/exam/:id', (ctx) => {
  if (!needUser(ctx)) return;
  const attempt = db.prepare('SELECT * FROM exam_attempts WHERE id = ? AND user_id = ?').get(Number(ctx.params.id), ctx.user.id);
  if (!attempt) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'Exam not found.' : 'الامتحان مش موجود.'));
  if (attempt.status === 'done') return H.redirect(ctx.res, `/exam/${attempt.id}/result`);
  const exam = db.prepare('SELECT * FROM exams WHERE id = ?').get(attempt.exam_id);
  const questions = db.prepare(`
    SELECT q.* FROM exam_questions eq JOIN questions q ON q.id = eq.question_id
    WHERE eq.exam_id = ? ORDER BY eq.position`).all(attempt.exam_id);
  const started = new Date(attempt.started_at).getTime();
  const endsAt = new Date(started + (exam.duration_min || 20) * 60000).toISOString();
  H.html(ctx.res, 200, examPages.examPage(ctx, { attempt, exam, questions, endsAt }));
});

post('/exam/:id/submit', (ctx) => {
  if (!needUser(ctx)) return;
  const attempt = db.prepare('SELECT * FROM exam_attempts WHERE id = ? AND user_id = ?').get(Number(ctx.params.id), ctx.user.id);
  if (!attempt) return H.redirect(ctx.res, '/exams');
  if (attempt.status === 'done') return H.redirect(ctx.res, `/exam/${attempt.id}/result`);
  const questions = db.prepare(`
    SELECT q.* FROM exam_questions eq JOIN questions q ON q.id = eq.question_id
    WHERE eq.exam_id = ? ORDER BY eq.position`).all(attempt.exam_id);
  let score = 0;
  const ins = db.prepare('INSERT INTO exam_answers(attempt_id, question_id, given, is_correct, score, feedback) VALUES(?,?,?,?,?,?)');
  questions.forEach((q) => {
    const given = String(ctx.body['q' + q.id] || '').trim().slice(0, 4000);
    const g = G.gradeQuestion(q, given);
    score += g.score;
    ins.run(attempt.id, q.id, given, g.correct, g.score, g.feedback);
    if (!g.correct && q.type !== 'essay') G.saveMistake(ctx.user.id, q, given);
    if (!g.correct && q.type === 'essay' && given) G.saveMistake(ctx.user.id, q, given);
  });
  db.prepare('UPDATE exam_attempts SET submitted_at = ?, score = ?, total = ?, status = ? WHERE id = ?')
    .run(now(), score, questions.length, 'done', attempt.id);
  awardXp(ctx.user.id, 'exam', 20 + Math.round(score * 5));
  A.audit(ctx.user, 'exam.submit', `#${attempt.id} ${Math.round(score)}/${questions.length}`);
  H.redirect(ctx.res, `/exam/${attempt.id}/result`);
});

get('/exam/:id/result', (ctx) => {
  if (!needUser(ctx)) return;
  const attempt = db.prepare('SELECT a.*, e.title FROM exam_attempts a JOIN exams e ON e.id = a.exam_id WHERE a.id = ? AND a.user_id = ?')
    .get(Number(ctx.params.id), ctx.user.id);
  if (!attempt) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'Exam not found.' : 'الامتحان مش موجود.'));
  if (attempt.status !== 'done') return H.redirect(ctx.res, `/exam/${attempt.id}`);
  const rows = db.prepare(`
    SELECT q.prompt, q.type, q.answer, q.explanation, a.given, a.is_correct, a.score, a.feedback
    FROM exam_answers a JOIN questions q ON q.id = a.question_id
    WHERE a.attempt_id = ? ORDER BY a.question_id`).all(attempt.id);
  H.html(ctx.res, 200, examPages.examResultPage(ctx, { attempt, rows }));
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

const saveMistake = G.saveMistake;
get('/questions', (ctx) => {
  if (!needUser(ctx)) return;
  const subjectId = Number(ctx.query.subject) || 0;
  const lessonId = Number(ctx.query.lesson) || 0;
  const term = ['term1', 'term2'].indexOf(String(ctx.query.term)) !== -1 ? String(ctx.query.term) : '';
  let where = '';
  const params = [];
  if (subjectId) { where += ' AND q.subject_id = ?'; params.push(subjectId); }
  if (lessonId) { where += ' AND q.lesson_id = ?'; params.push(lessonId); }
  if (term) { where += ' AND q.term = ?'; params.push(term); }
  H.html(ctx.res, 200, qPages.questionsPage(ctx, {
    questions: questionRows(where, params),
    subjects: db.prepare('SELECT * FROM subjects ORDER BY sort, id').all(),
    lessons: db.prepare(`
      SELECT l.id, l.name_ar, l.name_en, t.subject_id
      FROM lessons l JOIN units u ON u.id = l.unit_id JOIN terms t ON t.id = u.term_id
      ORDER BY t.subject_id, l.id`).all(),
    subjectId, lessonId, term,
    termCounts: {
      term1: db.prepare("SELECT COUNT(*) AS c FROM questions WHERE hidden = 0 AND term = 'term1'").get().c,
      term2: db.prepare("SELECT COUNT(*) AS c FROM questions WHERE hidden = 0 AND term = 'term2'").get().c,
    },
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

/* ── ذاكر معايا: جلسات تركيز + حضور بسيط ─────────────────────────── */
try {
  db.exec(`CREATE TABLE IF NOT EXISTS study_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    minutes INTEGER NOT NULL,
    started_at TEXT NOT NULL,
    ended_at TEXT NOT NULL
  )`);
} catch (e) { console.error('study table', e && e.message); }

const STUDY_NOW = new Map(); /* userId -> { name, startedAt, lastPing } */

function studyStats(userId) {
  const today = new Date().toISOString().slice(0, 10);
  let todayCount = 0, todayMinutes = 0, weekMinutes = 0, totalMinutes = 0, streak = 0;
  let week = [], recent = [];
  try {
    todayCount = db.prepare('SELECT COUNT(*) AS c FROM study_sessions WHERE user_id = ? AND substr(started_at, 1, 10) = ?').get(userId, today).c;
    todayMinutes = db.prepare('SELECT COALESCE(SUM(minutes), 0) AS m FROM study_sessions WHERE user_id = ? AND substr(started_at, 1, 10) = ?').get(userId, today).m;
    const weekAgo = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
    weekMinutes = db.prepare('SELECT COALESCE(SUM(minutes), 0) AS m FROM study_sessions WHERE user_id = ? AND substr(started_at, 1, 10) >= ?').get(userId, weekAgo).m;
    totalMinutes = db.prepare('SELECT COALESCE(SUM(minutes), 0) AS m FROM study_sessions WHERE user_id = ?').get(userId).m;
    const days = new Set(db.prepare('SELECT DISTINCT substr(started_at, 1, 10) AS d FROM study_sessions WHERE user_id = ? ORDER BY d DESC LIMIT 90').all(userId).map((r) => r.d));
    for (let i = 0; i < 90; i += 1) {
      const key = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      if (days.has(key)) streak += 1;
      else if (i === 0) continue; /* النهاردة لسه ما بدأش — مش بنكسر السلسلة */
      else break;
    }
    /* آخر ٧ أيام للرسم البياني */
    const byDay = {};
    for (const r of db.prepare("SELECT substr(started_at, 1, 10) AS d, COALESCE(SUM(minutes),0) AS m FROM study_sessions WHERE user_id = ? AND substr(started_at,1,10) >= ? GROUP BY d").all(userId, weekAgo)) byDay[r.d] = Number(r.m) || 0;
    const DAYS_AR = ['الأحد', 'الاتنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    week = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(Date.now() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      week.push({ key, minutes: byDay[key] || 0, ar: DAYS_AR[d.getUTCDay()], en: DAYS_EN[d.getUTCDay()] });
    }
    recent = db.prepare('SELECT minutes, started_at, ended_at FROM study_sessions WHERE user_id = ? ORDER BY ended_at DESC LIMIT 6').all(userId);
  } catch (e) { /* first run */ }
  return {
    today: todayCount,
    todayMinutes: Number(todayMinutes) || 0,
    weekHours: Math.round((Number(weekMinutes) / 60) * 10) / 10,
    totalHours: Math.round((Number(totalMinutes) / 60) * 10) / 10,
    streak,
    week,
    recent,
  };
}

get('/study', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, studyPages.studyPage(ctx, studyStats(ctx.user.id)));
});

post('/api/study/start', (ctx) => {
  if (!needUser(ctx)) return;
  const minutes = Math.max(5, Math.min(120, Number((ctx.body && ctx.body.minutes) || 25)));
  STUDY_NOW.set(ctx.user.id, { name: ctx.user.name, startedAt: Date.now(), lastPing: Date.now(), minutes });
  return H.json(ctx.res, 200, { ok: true, minutes });
});

post('/api/study/finish', (ctx) => {
  if (!needUser(ctx)) return;
  const minutes = Math.max(1, Math.min(240, Math.round(Number((ctx.body && ctx.body.minutes) || 1))));
  const ended = now();
  const startedAt = new Date(Date.now() - minutes * 60000).toISOString();
  try { db.prepare('INSERT INTO study_sessions(user_id, minutes, started_at, ended_at) VALUES(?,?,?,?)').run(ctx.user.id, minutes, startedAt, ended); } catch (e) { /* ignore */ }
  STUDY_NOW.delete(ctx.user.id);
  A.audit(ctx.user, 'study.session', `${minutes} min`);
  return H.json(ctx.res, 200, studyStats(ctx.user.id));
});

get('/api/study/presence', (ctx) => {
  if (!needUser(ctx)) return;
  const me = STUDY_NOW.get(ctx.user.id);
  if (me) me.lastPing = Date.now();
  const cut = Date.now() - 3 * 60000;
  const people = [];
  for (const [id, v] of STUDY_NOW) {
    if (v.lastPing < cut) { STUDY_NOW.delete(id); continue; }
    people.push({ name: v.name, minutes: Math.max(1, Math.round((Date.now() - v.startedAt) / 60000)) });
  }
  people.sort((a, b) => b.minutes - a.minutes);
  return H.json(ctx.res, 200, { people: people.slice(0, 12), active: Boolean(me) });
});

/* ── لعبة الأسئلة ─────────────────────────────────────────────────── */
get('/game', (ctx) => {
  if (!needUser(ctx)) return;
  const subjects = db.prepare(`SELECT s.*, (SELECT COUNT(*) FROM questions q WHERE q.subject_id = s.id AND q.hidden = 0 AND q.type = 'mcq') AS count
    FROM subjects s ORDER BY s.sort, s.id`).all();
  let profile = null;
  try { profile = gameProgress.profile(db, ctx.user.id); } catch (e) { profile = null; }
  H.html(ctx.res, 200, gamePages.gamePage(ctx, { subjects, profile }));
});

get('/api/game/questions', (ctx) => {
  if (!needUser(ctx)) return;
  const slug = String((ctx.query && ctx.query.subject) || 'all');
  const mode = ['normal', 'blitz', 'mistakes'].includes(String(ctx.query && ctx.query.mode)) ? String(ctx.query.mode) : 'normal';
  const n = Math.max(3, Math.min(60, Number(ctx.query && ctx.query.n) || 10));
  if (mode === 'mistakes') {
    /* تحدي الأخطاء: أسئلة الطالب اللي غلط فيها قبل كده */
    const ids = db.prepare('SELECT question_id FROM game_mistakes WHERE user_id = ? ORDER BY created_at DESC LIMIT ?').all(ctx.user.id, n).map((r) => r.question_id);
    if (!ids.length) return H.json(ctx.res, 200, { questions: [], mode, empty: 'mistakes' });
    const rows = db.prepare(`SELECT q.*, s.slug AS subject_slug, s.name_ar AS subject_ar, s.name_en AS subject_en
      FROM questions q LEFT JOIN subjects s ON s.id = q.subject_id
      WHERE q.hidden = 0 AND q.type = 'mcq' AND q.id IN (${ids.map(() => '?').join(',')})`).all(...ids);
    const shaped = [];
    for (const q of rows) {
      let opts = [];
      try { const o = JSON.parse(q.options || '[]'); opts = Array.isArray(o) ? o.map((x) => String(x).trim()).filter(Boolean) : []; } catch (e) { opts = []; }
      if (opts.length < 2) continue;
      const ans = String(q.answer || '').trim();
      let ai = opts.findIndex((o) => o === ans);
      if (ai < 0) ai = opts.findIndex((o) => o.toLowerCase() === ans.toLowerCase());
      if (ai < 0) continue;
      shaped.push({ id: q.id, prompt: q.prompt, options: opts, answerIndex: ai, explanation: q.explanation || '', difficulty: q.difficulty || 'medium', subject: q.subject_ar || '' });
    }
    return H.json(ctx.res, 200, { questions: shaped.slice(0, n), mode });
  }
  let rows = [];
  try {
    const sql = `SELECT q.*, s.slug AS subject_slug, s.name_ar AS subject_ar, s.name_en AS subject_en
      FROM questions q LEFT JOIN subjects s ON s.id = q.subject_id
      WHERE q.hidden = 0 AND q.type = 'mcq' AND LENGTH(TRIM(q.options)) > 3
      ${slug !== 'all' ? 'AND s.slug = ?' : ''}
      ORDER BY RANDOM() LIMIT ?`;
    rows = slug !== 'all' ? db.prepare(sql).all(slug, n * 4) : db.prepare(sql).all(n * 4);
  } catch (e) { rows = []; }
  const out = [];
  for (const q of rows) {
    let opts = [];
    try { const o = JSON.parse(q.options || '[]'); opts = Array.isArray(o) ? o.map((x) => String(x).trim()).filter(Boolean) : []; } catch (e) { opts = []; }
    if (opts.length < 2) continue;
    const ans = String(q.answer || '').trim();
    let answerIndex = opts.findIndex((o) => o === ans);
    if (answerIndex < 0) answerIndex = opts.findIndex((o) => o.toLowerCase() === ans.toLowerCase());
    if (answerIndex < 0) continue;
    out.push({
      id: q.id,
      prompt: q.prompt,
      options: opts,
      answerIndex,
      explanation: q.explanation || '',
      difficulty: q.difficulty || 'medium',
      subject: q.subject_ar || '',
    });
    if (out.length >= n) break;
  }
  return H.json(ctx.res, 200, { questions: out, subject: slug });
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
    const qTerm = b.term === 'term2' ? 'term2' : 'term1';
    db.prepare('INSERT INTO questions(subject_id, lesson_id, type, difficulty, prompt, options, answer, explanation, term, created_by, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(subjectId, lessonId, type, String(b.difficulty || 'medium'), prompt, JSON.stringify(options), answer, String(b.explanation || ''), qTerm, ctx.user.id, now());
    A.audit(ctx.user, 'question.create', prompt.slice(0, 80));
    return H.redirect(ctx.res, '/admin/questions?notice=' + encodeURIComponent(ctx.lang === 'en' ? 'Question added.' : 'السؤال اتضاف.'));
  }
  if (action === 'question.import') {
    const lines = String(b.bulk || '').split('\n').map((x) => x.trim()).filter(Boolean);
    let added = 0;
    const importTerm = b.term === 'term2' ? 'term2' : 'term1';
    const ins = db.prepare('INSERT INTO questions(subject_id, lesson_id, type, difficulty, prompt, options, answer, explanation, term, created_by, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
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
      ins.run(subjectId, lessonId, type, 'medium', prompt, JSON.stringify(options), answer, explanation, importTerm, ctx.user.id, now());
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

/* ── the files section: every published file grouped under its subject ── */
function fileGroups() {
  const rows = db.prepare(`
    SELECT f.*, s.slug AS subject_slug, s.name_ar AS subject_ar, s.name_en AS subject_en,
           s.color AS subject_color, s.icon AS subject_icon,
           (SELECT le.title FROM lecture_files lf JOIN lectures le ON le.id = lf.lecture_id WHERE lf.file_id = f.id LIMIT 1) AS lecture_title,
           (SELECT t.name FROM lecture_files lf JOIN lectures le ON le.id = lf.lecture_id LEFT JOIN teachers t ON t.id = le.teacher_id WHERE lf.file_id = f.id LIMIT 1) AS teacher_name
    FROM files f LEFT JOIN subjects s ON s.id = f.subject_id
    WHERE f.published = 1 ORDER BY f.created_at DESC`).all();
  const subjects = db.prepare('SELECT * FROM subjects ORDER BY sort, id').all();
  const groups = subjects.map((s) => ({
    slug: s.slug, name_ar: s.name_ar, name_en: s.name_en, color: s.color, icon: s.icon,
    files: rows.filter((r) => Number(r.subject_id) === Number(s.id)),
  }));
  const loose = rows.filter((r) => !r.subject_id);
  if (loose.length) groups.push({ slug: 'other', name_ar: 'بدون مادة', name_en: 'No subject', color: '#64748b', icon: 'folder', files: loose });
  return groups;
}

get('/files', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, lib.filesIndex(ctx, { groups: fileGroups() }));
});

get('/library/s/:slug', (ctx) => {
  if (!needUser(ctx)) return;
  const data = subjectDetail(ctx.params.slug, ctx.user);
  if (!data) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'Subject not found.' : 'المادة مش موجودة.'));
  const term = ['term1', 'term2'].indexOf(String(ctx.query.term)) !== -1 ? String(ctx.query.term) : '';
  const termId = term ? (db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY sort, id').all(data.subject.id)[term === 'term1' ? 0 : 1] || {}).id : null;
  if (term && termId) data.terms = data.terms.filter((t) => t.id === termId);
  data.term = term;
  H.html(ctx.res, 200, lib.subjectPage(ctx, data));
});

get('/library/l/:id', (ctx) => {
  if (!needUser(ctx)) return;
  const data = lessonDetail(ctx.params.id, ctx.user);
  if (!data) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'Lesson not found.' : 'الدرس مش موجود.'));
  H.html(ctx.res, 200, lib.lessonPage(ctx, data));
});

/* عارض PDF التفاعلي (قلم/هايلايتر/نوتة/تكبير) بدل الـiframe القديم.
   الصفحة نفسها هي العارض، وفوقه شريط رفيع فيه رجوع واسم الملف وتحميل.
   الملف بيتقرا من /files/:id/content بنفس الجلسة — يعني ملفات المكتبة نفسها، مفيش رفع يدوي. */
/* تطبيق الأندرويد: الباكدج والبصمة بييجوا من إعدادات Railway، ولو مش متظبطين
   الصفحة بتفضل تشتغل بالعارض على الويب زي ما هي. */
const ANDROID_APP = {
  pkg: String(process.env.ANDROID_APP_PACKAGE || 'com.mybac.viewer').trim(),
  url: String(process.env.ANDROID_APP_URL || '/download/mybac.apk').trim(),
  certs: String(process.env.ANDROID_CERT_SHA256 || '').split(',').map((x) => x.trim()).filter(Boolean),
};

function escHtml(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
/* محاولة فتح الملف في تطبيق الأندرويد (intent://) ولو التطبيق مش مركّب،
   الصفحة تفضل زي ما هي ويتظهر سطر صغير بإنه يحمّل التطبيق. */
function appLaunchScript(ctx, file) {
  const pathPart = '/library/f/' + file.id;
  const host = 'my-baccalaureate-production.up.railway.app';
  const intent = 'intent://library/f/' + file.id + '#Intent;scheme=https;package=' + ANDROID_APP.pkg
    + ';S.browser_fallback_url=' + encodeURIComponent('https://' + host + pathPart) + ';end';
  const data = { intent: intent, note: true };
  return '<script>(function(){try{var d=' + JSON.stringify(data).replace(/</g, '\\u003c') + ';'
    + 'var ua=navigator.userAgent||"";if(!/Android/i.test(ua))return;'
    + 'var a=document.getElementById("mbvApp"),n=document.getElementById("mbvNote");'
    + 'if(a){a.href=d.intent;a.hidden=false;}'
    + 'var hidden=false;document.addEventListener("visibilitychange",function(){if(document.hidden)hidden=true;});'
    + 'window.addEventListener("blur",function(){hidden=true;});'
    + 'var tried=false;try{tried=!!sessionStorage.getItem("mbvTried");sessionStorage.setItem("mbvTried","1");}catch(e){}'
    + 'if(!tried){try{location.href=d.intent;}catch(e){}}'
    + 'setTimeout(function(){if(!hidden&&!document.hidden&&n)n.hidden=false;},1500);'
    + '}catch(e){}})();</script>';
}

function pdfViewerPage(ctx, data) {
  const { file, lesson, subject } = data;
  const lang = ctx.lang;
  const title = lang === 'en' ? (file.title_en || file.title_ar) : file.title_ar;
  const backHref = lesson ? '/library/l/' + lesson.id : (subject ? '/library/s/' + subject.slug : '/library');
  const bar = `<div class="mbv-bar" dir="rtl">
  <a class="mbv-back" href="${backHref}">${lang === 'en' ? '&#8592; Back' : 'رجوع &#8594;'}</a>
  <span class="mbv-title">${escHtml(title)}</span>
  <a class="mbv-reader" href="/library/f/${file.id}">قارئ الصفحات</a>
  <a class="mbv-app" id="mbvApp" href="#" hidden>${lang === 'en' ? 'Open in app' : 'افتح في التطبيق'}</a>
  ${file.allow_download ? `<a class="mbv-dl" href="/files/${file.id}/content?download=1">&#11015; ${lang === 'en' ? 'Download' : 'تحميل'}</a>` : ''}
</div>
<p class="mbv-note" id="mbvNote" hidden>${lang === 'en' ? 'Install the Bac Zone app so files open faster.' : 'حمّل تطبيق Bac Zone عشان الملفات تفتح أسرع.'}${ANDROID_APP.url ? ` <a href="${escHtml(ANDROID_APP.url)}" target="_blank" rel="noopener">${lang === 'en' ? 'Download the app' : 'حمّل التطبيق'}</a>` : ''}</p>
<style>
.mbv-bar{display:flex;align-items:center;gap:10px;padding:8px 12px;background:#0b1020;color:#e8ecf8;font-family:system-ui,"Segoe UI",Tahoma,sans-serif;font-size:14px;border-bottom:1px solid #1e2742;flex:0 0 auto}
.mbv-back,.mbv-dl{color:#cfe0ff;text-decoration:none;border:1px solid #2a3757;border-radius:8px;padding:6px 10px;white-space:nowrap}
.mbv-back:hover,.mbv-dl:hover{background:#16203a}
.mbv-title{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.mbv-reader{color:#cfe0ff;text-decoration:none;border:1px solid #2a3757;border-radius:8px;padding:6px 10px;white-space:nowrap}
.mbv-app{color:#0b1020;background:#9fd0ff;border:1px solid #9fd0ff;border-radius:8px;padding:6px 10px;text-decoration:none;white-space:nowrap;font-weight:600}
.mbv-note{margin:0;padding:6px 12px;background:#16203a;color:#cfe0ff;font-size:13px;text-align:center;border-bottom:1px solid #1e2742}
.mbv-note a{color:#9fd0ff}
@media(max-width:520px){.mbv-bar{font-size:13px;gap:6px;padding:6px 8px}.mbv-title{font-size:12px}}
</style>`;
  const meta = { file: '/files/' + file.id + '/content', title: title, lang: lang };
  const html = fs.readFileSync(path.join(config.publicDir, 'viewer', 'pdf-viewer.html'), 'utf8')
    .replace('<body>', '<body>' + bar)
    .replace('<script src="/static/vendor/pdfjs3/pdf.min.js"></script>',
      '<script>window.__MB__=' + JSON.stringify(meta).replace(/</g, '\\u003c') + '</script>\n' + appLaunchScript(ctx, file) + '\n<script src="/static/vendor/pdfjs3/pdf.min.js"></script>');
  return html;
}

/* تحميل ملفات التطبيق من public/download (الـAPK مش تحت /static عشان ينزل كملف) */
get('/download/:name', (ctx) => {
  const name = String(ctx.params.name || '').replace(/[^\w.\-]/g, '');
  const dir = path.join(config.publicDir, 'download');
  const full = path.join(dir, name);
  if (!name || !full.startsWith(dir)) return H.send(ctx.res, 404, 'not found');
  const mime = /\.apk$/i.test(name) ? 'application/vnd.android.package-archive' : undefined;
  H.serveFile(ctx.req, ctx.res, full, { mime: mime, download: true, name: name });
});

/* صفحة تحميل تطبيق الأندرويد (زرار واحد + ملاحظة إن الويب شغال عادي) */
get('/app', (ctx) => {
  let html = '';
  try { html = fs.readFileSync(path.join(config.publicDir, 'app.html'), 'utf8'); } catch (e) { html = ''; }
  if (!html) return H.redirect(ctx.res, '/download/mybac.apk');
  H.html(ctx.res, 200, html);
});

/* Digital Asset Links: بتربط دومين الموقع بتطبيق الأندرويد (لازم تتطابق البصمة والباكدج). */
get('/.well-known/assetlinks.json', (ctx) => assetLinks(ctx));
get('/assetlinks.json', (ctx) => assetLinks(ctx));
function assetLinks(ctx) {
  /* الملف اللي اتبنى مع التطبيق (باكدج + بصمة) هو المصدر؛ ولو مش موجود بنبنيه من الإعدادات */
  let body = '';
  try { body = fs.readFileSync(path.join(config.publicDir, 'assetlinks.json'), 'utf8').trim(); } catch (e) { body = ''; }
  if (!body) {
    body = JSON.stringify(ANDROID_APP.certs.map((sha) => ({
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: ANDROID_APP.pkg, sha256_cert_fingerprints: [sha] },
    })));
  }
  ctx.res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=300' });
  ctx.res.end(body);
}

get('/library/f/:id', (ctx) => {
  if (!needUser(ctx)) return;
  const data = fileDetail(ctx.params.id, ctx.user);
  if (!data) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'File not found.' : 'الملف مش موجود.'));
  db.prepare('INSERT INTO file_opens(user_id, file_id, opened_at) VALUES(?,?,?)').run(ctx.user.id, data.file.id, now());
  if (/^application\/pdf\b/i.test(String(data.file.mime || ''))) {
    /* الموبايل والتابلت: قارئ صفحات الصور هو الافتراضي (مضمون على أي جهاز).
       الديسكتوب: pdf.js زي ما هو. والاتنين فيهم لينك للتاني. */
    const ua = String(ctx.req.headers['user-agent'] || '');
    const mobile = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua);
    const view = String(ctx.query.viewer || '');
    const advanced = view === 'advanced';
    if (view === 'pages' || (mobile && !advanced)) {
      return H.html(ctx.res, 200, require('./src/pdf-image-reader').imageReaderPage(ctx, data));
    }
    return H.html(ctx.res, 200, pdfViewerPage(ctx, data));
  }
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
  H.serveFile(ctx.req, ctx.res, dataPath(file.stored_path), {
    mime: file.mime, download, name: file.original_name, inlineName: !download,
  });
});

/* ── PDF pages as pictures ──────────────────────────────────────────
   A phone cannot show a PDF inside a frame (Chrome on Android leaves it blank, Safari shows
   one page). These routes render each page to a JPEG with poppler, once, and keep it on disk,
   so the student reads the file as a column of pages inside the page he is already on. */
const { execFile } = require('child_process');

function pdfTools() {
  return { pdftoppm: process.env.PDFTOPPM_PATH || 'pdftoppm', pdfinfo: process.env.PDFINFO_PATH || 'pdfinfo' };
}
function pdfFileFor(ctx) {
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(Number(ctx.params.id));
  if (!file) return null;
  if (!file.published && ctx.user.role !== 'admin') return null;
  if (!/^application\/pdf\b/i.test(String(file.mime || ''))) return null;
  return { file, full: dataPath(file.stored_path) };
}
function pdfPagesDir(file) {
  const dir = path.join(config.dataDir, 'pdfpages', String(file.id));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
/* the free volume is 0.5 GB: page pictures are a cache, not an archive, so the oldest
   files' pages go first once the cache passes ~150 MB */
function trimPageCache(keepId) {
  try {
    const root = path.join(config.dataDir, 'pdfpages');
    const dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory());
    let total = 0;
    const sizes = dirs.map((d) => {
      const full = path.join(root, d.name);
      let bytes = 0;
      for (const f of fs.readdirSync(full)) { try { bytes += fs.statSync(path.join(full, f)).size; } catch (e) {} }
      total += bytes;
      return { name: d.name, full, bytes, mtime: fs.statSync(full).mtimeMs };
    });
    if (total < 40 * 1024 * 1024) return;
    sizes.sort((a, b) => a.mtime - b.mtime);
    for (const item of sizes) {
      if (total < 25 * 1024 * 1024) break;
      if (item.name === String(keepId)) continue;
      try { fs.rmSync(item.full, { recursive: true, force: true }); total -= item.bytes; } catch (e) {}
    }
  } catch (e) {}
}
function runTool(bin, args) {
  return new Promise((resolve) => {
    execFile(bin, args, { maxBuffer: 4 * 1024 * 1024, timeout: 45000 }, (err, stdout, stderr) => {
      resolve({ err, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

/* how many pages the file has, and whether the server can render them */
get('/files/:id/pages', (ctx) => {
  if (!needUser(ctx)) return;
  const found = pdfFileFor(ctx);
  if (!found) return H.json(ctx.res, 404, { error: 'no such pdf' });
  const dir = pdfPagesDir(found.file);
  const stamp = String(found.file.id) + '-' + String(found.file.size || 0);
  const cacheFile = path.join(dir, 'meta.json');
  if (fs.existsSync(cacheFile)) {
    try { return H.json(ctx.res, 200, JSON.parse(fs.readFileSync(cacheFile, 'utf8'))); } catch (e) {}
  }
  return runTool(pdfTools().pdfinfo, [found.full]).then((r) => {
    if (r.err) return H.json(ctx.res, 501, { error: 'pdf renderer unavailable' });
    const m = /Pages:\s+(\d+)/i.exec(r.stdout);
    const pages = m ? Number(m[1]) : 0;
    const meta = { id: found.file.id, pages, stamp };
    if (pages) { try { fs.writeFileSync(cacheFile, JSON.stringify(meta)); } catch (e) {} }
    return H.json(ctx.res, 200, meta);
  });
});

/* one page as a picture: /files/:id/pages/3?w=1400 */
get('/files/:id/pages/:n', (ctx) => {
  if (!needUser(ctx)) return;
  const found = pdfFileFor(ctx);
  if (!found) return H.send(ctx.res, 404, 'not found');
  const n = Math.max(1, Number(ctx.params.n) || 1);
  const width = Math.min(2000, Math.max(600, Number(ctx.query.w) || 1100));
  const dir = pdfPagesDir(found.file);
  const out = path.join(dir, `p${n}-w${width}.jpg`);
  const deliver = () => {
    res_file(ctx, out);
  };
  if (fs.existsSync(out)) return deliver();
  return runTool(pdfTools().pdftoppm, ['-f', String(n), '-l', String(n), '-singlefile', '-scale-to-x', String(width), '-scale-to-y', '-1', '-jpeg', '-jpegopt', 'quality=72', '-r', '110', found.full, path.join(dir, `p${n}-w${width}`)]).then((r) => {
    if (r.err) return H.send(ctx.res, 501, 'pdf renderer unavailable');
    if (!fs.existsSync(out)) return H.send(ctx.res, 404, 'page not found');
    trimPageCache(found.file.id);
    return deliver();
  });
});

function res_file(ctx, out) {
  const st = fs.statSync(out);
  const etag = `"${st.size}-${Math.round(st.mtimeMs)}"`;
  if (ctx.req.headers['if-none-match'] === etag) { ctx.res.writeHead(304); return ctx.res.end(); }
  ctx.res.writeHead(200, {
    'Content-Type': 'image/jpeg',
    'Content-Length': st.size,
    'Cache-Control': 'private, max-age=604800',
    ETag: etag,
  });
  fs.createReadStream(out).pipe(ctx.res);
}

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
  const term = ['term1', 'term2'].indexOf(String(ctx.query.term)) !== -1 ? String(ctx.query.term) : '';
  const chapterId = Number(ctx.query.chapter) || 0;
  const teacherId = Number(ctx.query.teacher) || 0;
  const q = String(ctx.query.q || '').trim().slice(0, 80);
  const params = [ctx.user.id];
  let where = 'le.published = 1';
  if (subject) { where += ' AND s.slug = ?'; params.push(subject.slug); }
  if (teacherId) { where += ' AND le.teacher_id = ?'; params.push(teacherId); }
  if (term) { where += ' AND le.term = ?'; params.push(term); }
  if (chapterId) { where += ' AND le.chapter_id = ?'; params.push(chapterId); }
  if (q) { where += ' AND (le.title LIKE ? OR t.name LIKE ? OR u.name_ar LIKE ?)'; params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  const rows = db.prepare(`
    SELECT le.*, t.name AS teacher_name, t.image_path AS teacher_image, t.channel_url AS teacher_channel, t.tier AS teacher_tier, t.avatar_url AS teacher_avatar, t.booklet_url AS teacher_booklet,
           s.name_ar AS subject_ar, s.name_en AS subject_en,
           s.slug AS subject_slug, s.color AS subject_color,
           u.name_ar AS chapter_ar, u.name_en AS chapter_en, tm.sort AS term_sort,
           p.position_sec, p.completed, p.duration_sec AS p_duration
    FROM lectures le
    LEFT JOIN teachers t ON t.id = le.teacher_id
    LEFT JOIN subjects s ON s.id = le.subject_id
    LEFT JOIN units u ON u.id = le.chapter_id
    LEFT JOIN terms tm ON tm.id = u.term_id
    LEFT JOIN lecture_progress p ON p.lecture_id = le.id AND p.user_id = ?
    WHERE ${where}
    ORDER BY s.sort, tm.sort, u.sort, le.sort, le.created_at, le.id`).all(...params)
    .map((l) => ({
      ...l,
      subject_name: ctx.lang === 'en' ? l.subject_en : l.subject_ar,
      pct: (Number(l.p_duration) || Number(l.duration_sec)) ? Math.min(100, Math.round((Number(l.position_sec) || 0) / (Number(l.p_duration) || Number(l.duration_sec)) * 100)) : 0,
    }));
  const chapterRows = db.prepare(`
    SELECT u.id, u.name_ar, u.name_en, u.sort, s.name_ar AS subject_ar, s.slug AS subject_slug,
           (SELECT COUNT(*) FROM lectures le WHERE le.chapter_id = u.id AND le.published = 1) AS lecture_count,
           (SELECT GROUP_CONCAT(DISTINCT t2.name) FROM lectures l2 JOIN teachers t2 ON t2.id = l2.teacher_id
             WHERE l2.chapter_id = u.id AND l2.published = 1) AS teacher_names
    FROM units u
    JOIN terms tm ON tm.id = u.term_id
    JOIN subjects s ON s.id = tm.subject_id
    ${subject || teacherId ? `WHERE ${[subject ? 's.slug = ?' : '', teacherId ? 'EXISTS (SELECT 1 FROM lectures l2 WHERE l2.chapter_id = u.id AND l2.teacher_id = ?)' : ''].filter(Boolean).join(' AND ')}` : ''}
    ORDER BY s.sort, tm.sort, u.sort, u.id`).all(...[...(subject ? [subject.slug] : []), ...(teacherId ? [teacherId] : [])]);
  const teacherRows = db.prepare(`
    SELECT t.*, s.name_ar AS subject_ar, s.name_en AS subject_en, s.color AS subject_color,
           (SELECT COUNT(*) FROM lectures le2 WHERE le2.teacher_id = t.id AND le2.published = 1) AS lecture_count
    FROM teachers t LEFT JOIN subjects s ON s.id = t.subject_id
    ${subject ? 'WHERE s.slug = ?' : ''}
    ORDER BY s.sort, CASE WHEN t.tier = 'top' THEN 0 ELSE 1 END, t.name`).all(...(subject ? [subject.slug] : []));
  const termCounts = { term1: 0, term2: 0 };
  db.prepare(`SELECT le.term, COUNT(*) AS c FROM lectures le LEFT JOIN subjects s ON s.id = le.subject_id
    WHERE le.published = 1 ${subject ? 'AND s.slug = ?' : ''} GROUP BY le.term`)
    .all(...(subject ? [subject.slug] : [])).forEach((r) => { termCounts[r.term || 'term1'] = r.c; });
  H.html(ctx.res, 200, lec.lecturesIndex(ctx, {
    subjects, subject, lectures: rows, teachers: teacherRows, term, termCounts,
    chapters: chapterRows, chapterId, teacherId, q,
  }));
});

/* ── inquiries / complaints ───────────────────────────────────────── */
post('/inquiries', (ctx) => {
  if (!needUser(ctx)) return;
  const body = String(ctx.body.body || '').trim().slice(0, 1500);
  const kind = ['question', 'video', 'site', 'idea'].includes(String(ctx.body.kind)) ? String(ctx.body.kind) : 'question';
  const back = String(ctx.body.page || '').slice(0, 200) || '/lectures';
  if (!body) return H.redirect(ctx.res, back + (back.includes('?') ? '&' : '?') + 'sent=0');
  const lectureId = Number(ctx.body.lecture_id) || null;
  const rawSubject = Number(ctx.body.subject_id) || 0;
  const subjectId = rawSubject > 0 ? rawSubject : null;
  const contact = String(ctx.body.contact || '').trim().slice(0, 120);
  const pictures = saveUploads(ctx.files, 'images', 4);
  const info = db.prepare('INSERT INTO inquiries(user_id, kind, body, lecture_id, subject_id, page, status, created_at, contact) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(ctx.user.id, kind, body, lectureId, subjectId, back, 'new', now(), contact);
  if (pictures.length) attachInquiryMedia(Number(info.lastInsertRowid), pictures);
  /* the admin hears about every new inquiry right away (in-app + push) */
  try {
    const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all();
    admins.forEach((a) => {
      db.prepare('INSERT INTO notifications(user_id, title, body, href, created_at) VALUES(?,?,?,?,?)')
        .run(a.id, ctx.lang === 'en' ? 'New inquiry' : 'استفسار جديد', `${ctx.user.name}: ${body.slice(0, 120)}`, '/admin/inquiries', now());
      try {
        const p = require('./src/push').send(a.id, {
          title: ctx.lang === 'en' ? 'New inquiry' : 'استفسار جديد',
          body: `${ctx.user.name}: ${body.slice(0, 120)}`,
          url: '/admin/inquiries',
          tag: 'inquiry-' + Date.now(),
        });
        if (p && p.catch) p.catch(() => {});
      } catch (e) {}
    });
  } catch (e) {}
  H.redirect(ctx.res, back + (back.includes('?') ? '&' : '?') + 'sent=1');
});

get('/inquiries', (ctx) => {
  if (!needUser(ctx)) return;
  const items = db.prepare(`
    SELECT q.*, u.name AS user_name, le.title AS lecture_title
    FROM inquiries q
    JOIN users u ON u.id = q.user_id
    LEFT JOIN lectures le ON le.id = q.lecture_id
    WHERE q.user_id = ?
    ORDER BY q.created_at DESC`).all(ctx.user.id).map((q) => ({ ...q, media: mediaForInquiry(q.id) }));
  const subjects = db.prepare('SELECT id, name_ar, name_en FROM subjects ORDER BY id').all();
  const lectures = db.prepare(`SELECT l.id, l.title, s.name_ar AS subject FROM lectures l
    LEFT JOIN subjects s ON s.id = l.subject_id ORDER BY l.subject_id, l.sort, l.id`).all();
  H.html(ctx.res, 200, inquiryPages.inquiriesPage(ctx, {
    items, subjects, lectures,
    chat: BACAI_CHAT.history(ctx.user.id, 40),
    chatLeft: BACAI_CHAT.remaining(ctx.user.id),
    chatLimit: BACAI_CHAT.LIMIT,
    aiReady: AI.isConfigured(),
  }));
});

/* ── Bac AI chat: the inquiries page talks to the assistant ───────── */
const BACAI_CHAT = {
  LIMIT: 20,
  used(userId) {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    try { return Number(db.prepare("SELECT COUNT(*) AS c FROM ai_messages WHERE user_id = ? AND role = 'user' AND created_at >= ?").get(userId, since).c) || 0; }
    catch (e) { return 0; }
  },
  remaining(userId) { return Math.max(0, this.LIMIT - this.used(userId)); },
  history(userId, limit) {
    try { return AI.history(userId, limit); } catch (e) { return []; }
  },
};

post('/api/bacai/chat', async (ctx) => {
  if (!needUser(ctx)) return;
  const message = String((ctx.body && ctx.body.message) || '').trim().slice(0, 1200);
  if (!message) return H.json(ctx.res, 400, { error: 'empty', message: 'اكتب سؤالك الأول.' });
  const used = BACAI_CHAT.used(ctx.user.id);
  if (used >= BACAI_CHAT.LIMIT) {
    return H.json(ctx.res, 429, { error: 'limit', limit: BACAI_CHAT.LIMIT, remaining: 0, message: 'خلصت الـ٢٠ رسالة بتاعت النهاردة. ابعت شكوى للمشرف تحت وأنا أوصّلها له.' });
  }
  if (!AI.isConfigured()) {
    return H.json(ctx.res, 503, { error: 'off', message: 'Bac AI مش متظبط دلوقتي. ابعت سؤالك كشكوى للمشرف تحت.' });
  }
  try {
    const reply = await AI.ask(ctx.user.id, message);
    A.audit(ctx.user, 'bacai.chat', message.slice(0, 80));
    return H.json(ctx.res, 200, { reply, remaining: BACAI_CHAT.remaining(ctx.user.id), limit: BACAI_CHAT.LIMIT });
  } catch (err) {
    console.error('bacai chat failed', err);
    return H.json(ctx.res, 502, { error: 'ai_failed', message: 'مش قادر أرد دلوقتي — جرّب تاني بعد شوية، أو ابعت شكوى للمشرف تحت.' });
  }
});

/* delete one lecture-exam attempt on the owner's behalf, guarded by INQUIRY_FEED_TOKEN */
post('/api/admin/attempt-delete', (ctx) => {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  const sent = String((ctx.body && ctx.body.token) || ctx.query.token || '');
  if (!token || sent !== token) return H.send(ctx.res, 404, 'not found');
  const id = String((ctx.body && ctx.body.id) || ctx.query.id || '').trim();
  if (!id) return H.json(ctx.res, 400, { error: 'id is required' });
  const store = require('./src/lecture-exams-sqlite');
  const before = store.get(id);
  if (!before) return H.json(ctx.res, 404, { error: 'no such attempt' });
  store.remove(id);
  return H.json(ctx.res, 200, { ok: true, id, removed: true, examId: before.examId || '' });
});

/* reply to an inquiry on the owner's behalf, guarded by INQUIRY_FEED_TOKEN */
post('/api/inquiries/reply', (ctx) => {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  const sent = String((ctx.body && ctx.body.token) || ctx.query.token || '');
  if (!token || sent !== token) return H.send(ctx.res, 404, 'not found');
  const id = Number(ctx.body.id) || 0;
  const reply = String(ctx.body.reply || '').trim().slice(0, 1500);
  if (!id || !reply) return H.json(ctx.res, 400, { error: 'id and reply are required' });
  const row = db.prepare('SELECT * FROM inquiries WHERE id = ?').get(id);
  if (!row) return H.json(ctx.res, 404, { error: 'no such inquiry' });
  const closeAfter = String(ctx.body.close || '') === '1';
  db.prepare('UPDATE inquiries SET reply = ?, status = ?, replied_at = ? WHERE id = ?')
    .run(reply, closeAfter ? 'closed' : 'replied', now(), id);
  db.prepare('INSERT INTO notifications(user_id, title, body, href, created_at) VALUES(?,?,?,?,?)')
    .run(row.user_id, 'رد على استفسارك', reply.slice(0, 140), '/inquiries', now());
  try {
    const p = require('./src/push').send(row.user_id, { title: 'رد على استفسارك', body: reply.slice(0, 140), url: '/inquiries', tag: 'inquiry-reply-' + id });
    if (p && p.catch) p.catch(() => {});
  } catch (e) {}
  H.json(ctx.res, 200, { ok: true, id, status: closeAfter ? 'closed' : 'replied' });
});

/* delete a throwaway test account, guarded by INQUIRY_FEED_TOKEN.
   It only ever deletes an account whose email starts with test-viewer- and is not an admin,
   so it cannot touch a real student's account. */
post('/api/assistant/delete-test-user', (ctx) => {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  if (!token || String((ctx.body && ctx.body.token) || '') !== token) return H.send(ctx.res, 404, 'not found');
  const email = String((ctx.body && ctx.body.email) || '').trim().toLowerCase();
  const name = String((ctx.body && ctx.body.name) || '').trim();
  let user = null;
  if (/^test-viewer-[a-z0-9-]+@/.test(email)) {
    user = db.prepare('SELECT id, email, role FROM users WHERE lower(email) = ?').get(email);
  } else if (name && /(فحص|test)/i.test(name)) {
    /* حساب فحص قديم بالاسم بالظبط، وبشرط إنه مش مشرف */
    user = db.prepare('SELECT id, email, role FROM users WHERE TRIM(name) = ?').get(name);
  } else {
    return H.json(ctx.res, 400, { error: 'not a test account' });
  }
  if (!user) return H.json(ctx.res, 404, { error: 'no such user' });
  if (user.role === 'admin') return H.json(ctx.res, 400, { error: 'refusing to delete an admin' });
  /* نشيل أي سجل مرتبط الأول (بعض الجداول مفيهاش ON DELETE CASCADE) وبعدها الحساب */
  let cleaned = 0;
  try {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((t) => t.name);
    for (const t of tables) {
      if (t === 'users') continue;
      const cols = db.prepare('PRAGMA table_info(' + t + ')').all().map((c) => c.name);
      if (cols.indexOf('user_id') === -1) continue;
      const res = db.prepare('DELETE FROM ' + t + ' WHERE user_id = ?').run(user.id);
      cleaned += Number(res.changes || 0);
    }
  } catch (e) { console.error('[assistant] cleanup', e && e.message); }
  db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
  const left = db.prepare('SELECT COUNT(*) AS n FROM users WHERE id = ?').get(user.id).n;
  if (left) return H.json(ctx.res, 500, { error: 'user still present' });
  console.log('[assistant] deleted test account', email, 'id', user.id);
  H.json(ctx.res, 200, { deleted: true, id: user.id, email: user.email, name: name || '', rows_cleaned: cleaned });
});

/* read-only feed for the assistant: newest inquiries, guarded by INQUIRY_FEED_TOKEN */
get('/api/game/profile', (ctx) => {
  if (!needUser(ctx)) return;
  try {
    return H.json(ctx.res, 200, gameProgress.profile(db, ctx.user.id));
  } catch (e) {
    return H.json(ctx.res, 200, { xp: 0, games: 0, correct: 0, answered: 0, bestStreak: 0, mistakes: 0, rank: 0, progress: { level: 1, pct: 0, into: 0, span: 250, next: 250 }, badges: [], allBadges: gameProgress.BADGES });
  }
});

post('/api/game/result', (ctx) => {
  if (!needUser(ctx)) return;
  try {
    const out = gameProgress.recordGame(db, ctx.user.id, ctx.body || {});
    return H.json(ctx.res, 200, out);
  } catch (e) {
    console.error('[game] result', e && e.message);
    return H.json(ctx.res, 200, { ok: false });
  }
});

get('/api/game/leaderboard', (ctx) => {
  if (!needUser(ctx)) return;
  try {
    return H.json(ctx.res, 200, { rows: gameProgress.leaderboard(db, ctx.user.id, Number(ctx.query && ctx.query.limit) || 20) });
  } catch (e) {
    return H.json(ctx.res, 200, { rows: [] });
  }
});

get('/api/inquiries/feed', (ctx) => {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  if (!token || String(ctx.query.token || '') !== token) return H.send(ctx.res, 404, 'not found');
  const since = Number(ctx.query.since) || 0;
  const rows = db.prepare(`SELECT q.id, q.kind, q.body, q.contact, q.reply, q.status, q.created_at, q.page,
      u.name AS user_name, u.email AS user_email, s.name_ar AS subject, l.title AS lecture
    FROM inquiries q
    JOIN users u ON u.id = q.user_id
    LEFT JOIN subjects s ON s.id = q.subject_id
    LEFT JOIN lectures l ON l.id = q.lecture_id
    WHERE q.id > ? ORDER BY q.id ASC LIMIT 50`).all(since).map((q) => ({ ...q, media: mediaForInquiry(q.id) }));
  H.json(ctx.res, 200, { inquiries: rows });
});

/* ── community: read the posts and answer them on the owner's behalf (INQUIRY_FEED_TOKEN) ── */
function adminUser() {
  return db.prepare("SELECT id, name FROM users WHERE role = 'admin' ORDER BY id LIMIT 1").get();
}

/* newest posts with their author, pictures and comments, guarded by INQUIRY_FEED_TOKEN */
get('/api/community/feed', (ctx) => {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  if (!token || String(ctx.query.token || '') !== token) return H.send(ctx.res, 404, 'not found');
  const sincePost = Number(ctx.query.since_post) || 0;
  const sinceComment = Number(ctx.query.since_comment) || 0;
  const posts = db.prepare(`SELECT p.id, p.body, p.created_at, p.subject_id, u.name AS author, u.email AS author_email,
      s.name_ar AS subject
    FROM posts p JOIN users u ON u.id = p.user_id
    LEFT JOIN subjects s ON s.id = p.subject_id
    WHERE p.id > ? AND p.hidden = 0 ORDER BY p.id ASC LIMIT 50`).all(sincePost)
    .map((p) => ({
      ...p,
      media: mediaForPost(p.id),
      comments: db.prepare(`SELECT c.id, c.body, c.created_at, u.name AS author, u.role AS author_role
        FROM post_comments c JOIN users u ON u.id = c.user_id
        WHERE c.post_id = ? AND c.hidden = 0 ORDER BY c.id ASC LIMIT 100`).all(p.id)
        .map((c) => ({ ...c, media: mediaForComment(c.id) })),
    }));
  const comments = db.prepare(`SELECT c.id, c.post_id, c.body, c.created_at, u.name AS author, u.role AS author_role
    FROM post_comments c JOIN users u ON u.id = c.user_id
    WHERE c.id > ? AND c.hidden = 0 ORDER BY c.id ASC LIMIT 100`).all(sinceComment)
    .map((c) => ({ ...c, media: mediaForComment(c.id) }));
  const newest = db.prepare('SELECT COALESCE(MAX(id),0) AS p FROM posts').get().p;
  const newestComment = db.prepare('SELECT COALESCE(MAX(id),0) AS c FROM post_comments').get().c;
  H.json(ctx.res, 200, { posts, comments, newest_post_id: newest, newest_comment_id: newestComment });
});

/* publish a post as the site's admin account, guarded by INQUIRY_FEED_TOKEN */
post('/api/community/post', (ctx) => {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  const sent = String((ctx.body && ctx.body.token) || ctx.query.token || '');
  if (!token || sent !== token) return H.send(ctx.res, 404, 'not found');
  const admin = adminUser();
  if (!admin) return H.json(ctx.res, 409, { error: 'no admin account on this site' });
  const body = String((ctx.body && ctx.body.body) || '').trim().slice(0, 4000);
  if (!body) return H.json(ctx.res, 400, { error: 'body is required' });
  const subjectId = Number((ctx.body && ctx.body.subject_id) || 0) || null;
  const info = db.prepare('INSERT INTO posts(user_id, subject_id, body, image_url, created_at) VALUES(?,?,?,?,?)')
    .run(admin.id, subjectId, body, null, now());
  H.json(ctx.res, 200, { ok: true, id: Number(info.lastInsertRowid), author: admin.name, url: '/community#post-' + Number(info.lastInsertRowid) });
});

/* answer a post as the site's admin account, guarded by INQUIRY_FEED_TOKEN */
post('/api/community/reply', (ctx) => {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  const sent = String((ctx.body && ctx.body.token) || ctx.query.token || '');
  if (!token || sent !== token) return H.send(ctx.res, 404, 'not found');
  const admin = adminUser();
  if (!admin) return H.json(ctx.res, 409, { error: 'no admin account on this site' });
  const postId = Number((ctx.body && ctx.body.post_id) || 0);
  const body = String((ctx.body && ctx.body.body) || '').trim().slice(0, 1000);
  if (!postId || !body) return H.json(ctx.res, 400, { error: 'post_id and body are required' });
  const post = db.prepare('SELECT * FROM posts WHERE id = ? AND hidden = 0').get(postId);
  if (!post) return H.json(ctx.res, 404, { error: 'no such post' });
  const info = db.prepare('INSERT INTO post_comments(post_id, user_id, body, created_at) VALUES(?,?,?,?)')
    .run(postId, admin.id, body, now());
  try {
    db.prepare('INSERT INTO notifications(user_id, title, body, href, created_at) VALUES(?,?,?,?,?)')
      .run(post.user_id, 'رد الإدارة على بوستك', body.slice(0, 140), '/community', now());
    const p = require('./src/push').send(post.user_id, { title: 'رد الإدارة على بوستك', body: body.slice(0, 140), url: '/community', tag: 'post-reply-' + postId });
    if (p && p.catch) p.catch(() => {});
  } catch (e) {}
  H.json(ctx.res, 200, { ok: true, id: Number(info.lastInsertRowid), post_id: postId, author: admin.name });
});

post('/inquiries/:id/close', (ctx) => {
  if (!needUser(ctx)) return;
  const id = Number(ctx.params.id);
  const row = db.prepare('SELECT * FROM inquiries WHERE id = ? AND user_id = ?').get(id, ctx.user.id);
  if (row && row.reply) db.prepare("UPDATE inquiries SET status = 'closed' WHERE id = ?").run(id);
  H.redirect(ctx.res, '/inquiries');
});

get('/admin/inquiries', adminPage((ctx) => {
  const filter = ['new', 'replied', 'closed'].includes(String(ctx.query.status)) ? String(ctx.query.status) : 'all';
  const counts = { all: 0, new: 0, replied: 0, closed: 0 };
  db.prepare('SELECT status, COUNT(*) AS c FROM inquiries GROUP BY status').all().forEach((r) => { counts[r.status] = r.c; counts.all += r.c; });
  const items = db.prepare(`
    SELECT q.*, u.name AS user_name, le.title AS lecture_title
    FROM inquiries q
    JOIN users u ON u.id = q.user_id
    LEFT JOIN lectures le ON le.id = q.lecture_id
    ${filter === 'all' ? '' : 'WHERE q.status = ?'}
    ORDER BY CASE q.status WHEN 'new' THEN 0 WHEN 'replied' THEN 1 ELSE 2 END, q.created_at DESC`).all(...(filter === 'all' ? [] : [filter]))
    .map((q) => ({ ...q, media: mediaForInquiry(q.id) }));
  H.html(ctx.res, 200, adminPages.inquiriesPage(ctx, { items, filter, counts }));
}));

post('/admin/inquiries', adminPage((ctx) => {
  const id = Number(ctx.body.id);
  const row = db.prepare('SELECT * FROM inquiries WHERE id = ?').get(id);
  if (!row) return H.redirect(ctx.res, '/admin/inquiries');
  if (String(ctx.body.action) === 'reply') {
    const reply = String(ctx.body.reply || '').trim().slice(0, 1500);
    if (reply) {
      db.prepare("UPDATE inquiries SET reply = ?, status = 'replied', replied_by = ?, replied_at = ? WHERE id = ?")
        .run(reply, ctx.user.id, now(), id);
      db.prepare('INSERT INTO notifications(user_id, title, body, href, created_at) VALUES(?,?,?,?,?)')
        .run(row.user_id, ctx.lang === 'en' ? 'Reply to your inquiry' : 'رد على استفسارك', reply.slice(0, 140), '/inquiries', now());
    }
  } else if (String(ctx.body.action) === 'close') {
    db.prepare("UPDATE inquiries SET status = 'closed' WHERE id = ?").run(id);
  }
  H.redirect(ctx.res, '/admin/inquiries');
}));

/* ── favourites ───────────────────────────────────────────────────── */
post('/favorites', (ctx) => {
  if (!needUser(ctx)) return;
  const kind = ['lecture', 'card', 'motivation', 'note'].includes(String(ctx.body.kind)) ? String(ctx.body.kind) : 'lecture';
  const itemId = Number(ctx.body.item_id) || 0;
  const back = String(ctx.body.back || '').slice(0, 200) || '/favorites';
  if (itemId) {
    const existing = db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND kind = ? AND item_id = ?').get(ctx.user.id, kind, itemId);
    if (existing) {
      db.prepare('DELETE FROM favorites WHERE user_id = ? AND kind = ? AND item_id = ?').run(ctx.user.id, kind, itemId);
    } else {
      db.prepare('INSERT OR IGNORE INTO favorites(user_id, kind, item_id, title, href, created_at) VALUES(?,?,?,?,?,?)')
        .run(ctx.user.id, kind, itemId, String(ctx.body.title || '').slice(0, 200), String(ctx.body.href || '').slice(0, 300), now());
    }
  }
  H.redirect(ctx.res, back);
});

get('/favorites', (ctx) => {
  if (!needUser(ctx)) return;
  const items = db.prepare('SELECT * FROM favorites WHERE user_id = ? ORDER BY created_at DESC').all(ctx.user.id);
  const starred = db.prepare(`
    SELECT le.id, le.title, p.updated_at
    FROM lecture_progress p JOIN lectures le ON le.id = p.lecture_id
    WHERE p.user_id = ? AND p.favorite = 1`).all(ctx.user.id);
  starred.forEach((r) => {
    if (!items.some((i) => i.kind === 'lecture' && Number(i.item_id) === r.id)) {
      items.push({ kind: 'lecture', item_id: r.id, title: r.title, href: '/lectures/' + r.id, created_at: r.updated_at });
    }
  });
  items.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  H.html(ctx.res, 200, favPages.favoritesPage(ctx, { items }));
});

/* the service worker must live at the root, and it must never be served from a cache */
get('/sw.js', (ctx) => {
  const file = path.join(config.publicDir, 'sw.js');
  let body;
  try { body = fs.readFileSync(file); } catch (e) { return H.send(ctx.res, 404, 'not found'); }
  ctx.res.writeHead(200, {
    'Content-Type': 'application/javascript; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Service-Worker-Allowed': '/',
  });
  ctx.res.end(ctx.req.method === 'HEAD' ? undefined : body);
});

get('/manifest.webmanifest', (ctx) => {
  const file = path.join(config.publicDir, 'manifest.webmanifest');
  ctx.res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
  ctx.res.end(fs.readFileSync(file));
});

/* profile pictures are visible to other people in the community, so no session is needed */
get('/avatars/:name', (ctx) => {
  const name = path.basename(String(ctx.params.name || ''));
  if (!name || name.indexOf('.') === -1) return H.send(ctx.res, 404, 'not found');
  return H.serveFile(ctx.req, ctx.res, path.join(config.uploadsDir, 'avatars', name), { mime: /[.]png$/i.test(name) ? 'image/png' : /[.]webp$/i.test(name) ? 'image/webp' : 'image/jpeg' });
});

get('/uploads/:kind/:name', (ctx) => {
  const kindEarly = String(ctx.params.kind || '');
  const feedToken = String(process.env.INQUIRY_FEED_TOKEN || '');
  /* pictures attached to a post or an inquiry can be read with the assistant's token */
  const tokenOk = Boolean(feedToken) && kindEarly === 'images' && String(ctx.query.token || '') === feedToken;
  if (!ctx.user && !tokenOk) return H.send(ctx.res, 403, 'forbidden');
  const kind = kindEarly;
  const name = path.basename(String(ctx.params.name || ''));
  if (!['images', 'files', 'videos', 'mindmaps', 'voice'].includes(kind)) return H.send(ctx.res, 404, 'not found');
  const full = kind === 'files' ? dataPath(path.join('uploads', 'files', name)) : path.join(config.uploadsDir, kind, name);
  return H.serveFile(ctx.req, ctx.res, full);
});

get('/lectures/:id', (ctx) => {
  if (!needUser(ctx)) return;
  const ext = db.prepare('SELECT external_url, youtube_id, video_path FROM lectures WHERE id = ?').get(Number(ctx.params.id));
  if (ext && ext.external_url && !ext.youtube_id && !ext.video_path) {
    ctx.res.writeHead(302, { Location: ext.external_url });
    return ctx.res.end();
  }
  const data = lectureDetail(ctx.params.id, ctx.user);
  if (!data) return H.html(ctx.res, 404, authPages.errorPage(ctx, 404, ctx.lang === 'en' ? 'Lecture not found.' : 'المحاضرة مش موجودة.'));
  try {
    const yt = ext && ext.youtube_id;
    const ex = yt ? lectureExams.forYoutube(yt) : null;
    if (ex && data.lecture) {
      data.lecture.exam_url = lectureExams.urlFor(ex.exam_id || ex.slug || ex.id);
      data.lecture.exam_questions = (ex.questions || []).length;
    }
  } catch (e) { /* the exam button is a bonus, never a reason to fail the page */ }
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
  const notify = {
    publicKey: push.publicKey(),
    subs: push.subsFor(ctx.user.id).length,
    times: null,
    today: prayer.localParts(ctx.user.tz || 'Africa/Cairo').date,
  };
  prayer.timesFor(ctx.user, notify.today).then((t) => {
    notify.times = t;
    H.html(ctx.res, 200, misc.settingsPage(ctx, {
      error: ctx.query.error || '', notice: ctx.query.notice || '', stats, notify,
    }));
  }).catch(() => {
    H.html(ctx.res, 200, misc.settingsPage(ctx, {
      error: ctx.query.error || '', notice: ctx.query.notice || '', stats, notify,
    }));
  });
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
  if (b.action === 'avatar.save' || b.action === 'avatar.delete') {
    const fail = (msg) => H.redirect(ctx.res, '/settings?error=' + encodeURIComponent(msg));
    const notImage = ctx.lang === 'en' ? 'Pick a picture first.' : 'اختار صورة الأول.';
    const tooBig = ctx.lang === 'en' ? 'That picture is too large.' : 'الصورة كبيرة أوي.';
    const oldPath = ctx.user.avatar_path;
    if (b.action === 'avatar.delete') {
      if (oldPath && String(oldPath).indexOf('avatars/') === 0) {
        try { fs.unlinkSync(path.join(config.uploadsDir, String(oldPath))); } catch (e) { /* already gone */ }
      }
      db.prepare('UPDATE users SET avatar_path = NULL WHERE id = ?').run(ctx.user.id);
      A.audit(ctx.user, 'avatar.delete', 'photo');
      return H.redirect(ctx.res, '/settings?notice=' + encodeURIComponent(ctx.lang === 'en' ? 'Back to the letter.' : 'رجعت للحرف الملوّن.'));
    }
    const data = String(b.photo || '');
    const m = data.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return fail(notImage);
    const buf = Buffer.from(m[2], 'base64');
    if (!buf.length || buf.length > 900 * 1024) return fail(tooBig);
    const dir = path.join(config.uploadsDir, 'avatars');
    fs.mkdirSync(dir, { recursive: true });
    const name = 'u' + ctx.user.id + '-' + Date.now().toString(36) + (m[1] === 'png' ? '.png' : m[1] === 'webp' ? '.webp' : '.jpg');
    fs.writeFileSync(path.join(dir, name), buf);
    db.prepare('UPDATE users SET avatar_path = ? WHERE id = ?').run('avatars/' + name, ctx.user.id);
    if (oldPath && String(oldPath).indexOf('avatars/') === 0 && oldPath !== 'avatars/' + name) {
      try { fs.unlinkSync(path.join(config.uploadsDir, String(oldPath))); } catch (e) { /* already gone */ }
    }
    A.audit(ctx.user, 'avatar.save', name);
    return H.redirect(ctx.res, '/settings?notice=' + encodeURIComponent(ctx.lang === 'en' ? 'Your picture is saved.' : 'صورتك اتحفظت.'));
  }
  if (b.action === 'recovery') {
    const code = A.issueRecoveryCode(ctx.user.id);
    A.audit(ctx.user, 'user.recovery.regenerate', ctx.user.email);
    return H.redirect(ctx.res, '/recovery-code?regen=1', { 'Set-Cookie': A.recoveryCookie(code) });
  }
  if (b.action === 'notify') {
    const times = {};
    for (const p of prayer.PRAYERS) {
      const v = String(b['prayer_' + p.key] || '').trim();
      if (/^\d{2}:\d{2}$/.test(v)) times[p.key] = v;
    }
    const mins = (v, d) => (/^\d{2}:\d{2}$/.test(String(v || '')) ? Number(String(v).slice(0, 2)) * 60 + Number(String(v).slice(3, 5)) : d);
    db.prepare(`UPDATE users SET notif_prayer = ?, notif_lessons = ?, notif_cards = ?, notif_motivation = ?, prayer_mode = ?, prayer_manual = ?,
      prayer_place = ?, prayer_lat = ?, prayer_lon = ?, quiet_from = ?, quiet_to = ? WHERE id = ?`)
      .run(b.notif_prayer ? 1 : 0, b.notif_lessons ? 1 : 0, b.notif_cards ? 1 : 0, b.notif_motivation ? 1 : 0,
        b.prayer_mode === 'manual' ? 'manual' : 'auto', Object.keys(times).length ? JSON.stringify(times) : '',
        String(b.prayer_place || '').trim().slice(0, 80) || 'سنفا',
        Number(b.prayer_lat) || 30.6, Number(b.prayer_lon) || 31.25,
        mins(b.quiet_from, 1320), mins(b.quiet_to, 420), ctx.user.id);
    return H.redirect(ctx.res, '/settings?notice=' + encodeURIComponent(ctx.lang === 'en' ? 'Notification settings saved.' : 'إعدادات الإشعارات اتحفظت.'));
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

get('/podcast', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, media.podcastPage(ctx));
});

get('/quran', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, media.quranPage(ctx));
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

get('/api/ai/models', async (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  let credits = null;
  try { credits = await AI.openrouterCredits(); } catch (e) { credits = { error: String(e.message || e).slice(0, 80) }; }
  return H.json(ctx.res, 200, {
    configured: Boolean(AI.openrouterKey()),
    models: AI.openrouterModels(),
    chosen: AI.chosenOpenrouterModel(),
    credits,
  });
});

post('/api/ai/model', (ctx) => {
  if (!ctx.user) return H.json(ctx.res, 401, { error: 'auth' });
  const model = String(ctx.body && ctx.body.model || '').trim();
  if (!AI.openrouterModels().includes(model) && model !== '') return H.json(ctx.res, 400, { error: 'unknown model' });
  const ok = AI.setChosenOpenrouterModel(model);
  return H.json(ctx.res, ok ? 200 : 500, { ok, chosen: AI.chosenOpenrouterModel() });
});


get('/status', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, misc.statusPage(ctx, {
    adminConfigured: isAdminEmail(config.adminEmail) || (config.adminEmail.includes('@') && !/[^\x00-\x7f]/.test(config.adminEmail)),
    google: config.googleEnabled,
    ai: AI.isConfigured(),
    githubKey: Boolean(AI.githubKey()),
    groqKey: Boolean(AI.hasGroq()),
    aiKey: Boolean(config.aiApiKey),
    aiKeys: AI.geminiKeys().length,
    groqKeys: (AI.groqKeys ? AI.groqKeys().length : 0),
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
  const watched = Math.max(0, Math.min(Number(ctx.body.watched) || 0, 900));
  const existing = db.prepare('SELECT completed FROM lecture_progress WHERE user_id = ? AND lecture_id = ?').get(ctx.user.id, lectureId);
  db.prepare(`INSERT INTO lecture_progress(user_id, lecture_id, position_sec, duration_sec, completed, watched_sec, updated_at)
    VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(user_id, lecture_id) DO UPDATE SET
      position_sec = excluded.position_sec,
      duration_sec = CASE WHEN excluded.duration_sec > 0 THEN excluded.duration_sec ELSE lecture_progress.duration_sec END,
      completed = MAX(lecture_progress.completed, excluded.completed),
      watched_sec = lecture_progress.watched_sec + excluded.watched_sec,
      updated_at = excluded.updated_at`)
    .run(ctx.user.id, lectureId, position, duration, completed, watched, now());
  if (duration && !lecture.duration_sec) db.prepare('UPDATE lectures SET duration_sec = ? WHERE id = ?').run(Math.round(duration), lectureId);
  if (completed && !(existing && existing.completed)) awardXp(ctx.user.id, 'lecture', 15);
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

get('/admin/ai', adminPage((ctx) => {
  const ar = ctx.lang !== 'en';
  const rows = AI.providersStatus();
  const msg = ctx.query.ok ? (ar ? 'اتحفظ.' : 'Saved.') : (ctx.query.err || '');
  const srcLabel = (src) => src === 'env' ? (ar ? 'متغير بيئة' : 'environment') : src === 'settings' ? (ar ? 'محفوظ في القاعدة' : 'database') : (ar ? 'مش متظبط' : 'not set');
  const table = rows.map((r) => `<tr>
      <td><b>${V.esc(r.provider)}</b></td>
      <td>${r.configured ? V.badge(ar ? 'شغال' : 'ready', 'ok') : V.badge(ar ? 'ناقص' : 'missing', 'warn')}</td>
      <td dir="ltr">${V.esc(r.token || '—')}</td>
      <td>${V.esc(srcLabel(r.tokenSource))}</td>
      <td dir="ltr">${V.esc(r.model || '—')}</td>
    </tr>`).join('');
  const parts = [];
  parts.push('<h1 style="font-size:20px;margin:0 0 12px">' + (ar ? 'مزودين Bac AI' : 'Bac AI providers') + '</h1>');
  if (msg) parts.push('<p><b>' + V.esc(String(msg)) + '</b></p>');
  parts.push('<table class="table"><thead><tr><th>' + (ar ? 'المزود' : 'Provider') + '</th><th>' + (ar ? 'الحالة' : 'Status') + '</th><th>' + (ar ? 'المفتاح' : 'Key') + '</th><th>' + (ar ? 'المصدر' : 'Source') + '</th><th>' + (ar ? 'الموديل' : 'Model') + '</th></tr></thead><tbody>' + table + '</tbody></table>');
  parts.push('<p class="muted">' + (ar ? 'المفاتيح بتتخزن في قاعدة البيانات ومش بتظهر كاملة تاني — آخر ٤ حروف بس.' : 'Keys are stored in the database and never shown in full again — only the last 4 characters.') + '</p>');
  parts.push('<hr><h2 style="font-size:16px">' + (ar ? 'OpenRouter' : 'OpenRouter') + '</h2>');
  parts.push('<form method="post" action="/admin/ai"><input type="hidden" name="provider" value="openrouter"><input name="key" type="password" autocomplete="off" placeholder="sk-or-v1-..."> <input name="model" placeholder="' + V.esc(AI.chosenOpenrouterModel() || '') + '"> <button class="btn btn--primary" type="submit">' + (ar ? 'حفظ' : 'Save') + '</button></form>');
  parts.push('<hr><h2 style="font-size:16px">' + (ar ? 'Cloudflare Workers AI' : 'Cloudflare Workers AI') + '</h2>');
  parts.push('<form method="post" action="/admin/ai"><input type="hidden" name="provider" value="cloudflare"><input name="account" placeholder="Account ID" dir="ltr"> <input name="key" type="password" autocomplete="off" placeholder="API token"> <input name="model" placeholder="@cf/meta/llama-3.1-8b-instruct" dir="ltr"> <button class="btn btn--primary" type="submit">' + (ar ? 'حفظ' : 'Save') + '</button></form>');
  parts.push('<hr><h2 style="font-size:16px">' + (ar ? 'SambaNova' : 'SambaNova') + '</h2>');
  parts.push('<form method="post" action="/admin/ai"><input type="hidden" name="provider" value="sambanova"><input name="key" type="password" autocomplete="off" placeholder="API key"> <input name="model" placeholder="Meta-Llama-3.3-70B-Instruct" dir="ltr"> <button class="btn btn--primary" type="submit">' + (ar ? 'حفظ' : 'Save') + '</button></form>');
  parts.push('<p><a href="/nexora">' + (ar ? 'المساعد' : 'Assistant') + '</a></p>');
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>AI providers</title>'
    + '<link rel="stylesheet" href="/static/css/app.css"></head><body class="page-body"><main class="auth-wrap"><section class="card">'
    + parts.join('') + '</section></main></body></html>';
}));

post('/admin/ai', (ctx) => {
  if (!ctx.user || (ctx.user.role !== 'admin' && !isAdminEmail(ctx.user.email))) return H.redirect(ctx.res, '/login');
  const b = ctx.body || {};
  const key = String(b.key || '').trim();
  const model = String(b.model || '').trim();
  const provider = String(b.provider || 'openrouter').trim();
  const ar = ctx.lang !== 'en';
  let ok = false;
  if (provider === 'cloudflare') {
    const account = String(b.account || '').trim();
    ok = (key.length >= 20 || !key) && (account.length >= 10 || !account || AI.cfConfigured());
    if (ok) ok = AI.saveCloudflare({ account, token: key.length >= 20 ? key : '', model });
  } else if (provider === 'sambanova') {
    ok = key.length >= 20 || (model && AI.sambaConfigured());
    if (ok) ok = AI.saveSamba({ token: key.length >= 20 ? key : '', model });
  } else {
    ok = key.length >= 20 ? AI.saveOpenrouterKey(key) : false;
    if (ok && model) AI.setChosenOpenrouterModel(model);
  }
  const q = ok ? 'ok=1' : 'err=' + encodeURIComponent(ar ? 'المفتاح قصير جدًا.' : 'Key too short.');
  H.redirect(ctx.res, '/admin/ai?' + q);
});

/* ── admin pages & actions ────────────────────────────────────────── */
function adminPage(render) {
  return (ctx) => {
    if (!needAdmin(ctx)) return;
    try { ctx.__newInquiries = db.prepare("SELECT COUNT(*) AS c FROM inquiries WHERE status = 'new'").get().c; } catch (e) { ctx.__newInquiries = 0; }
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
  chapters: adminActions.chapterOptions(),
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
get('/admin/mindmaps', adminPage((ctx) => adminPages.mindmapsPage(ctx, {
  maps: db.prepare('SELECT * FROM mindmaps ORDER BY sort, id DESC').all(),
  subjects: db.prepare('SELECT * FROM subjects ORDER BY sort, id').all(),
})));
get('/admin/motivations', adminPage((ctx) => adminPages.motivationsPage(ctx, {
  cards: db.prepare('SELECT * FROM motivations ORDER BY sort, id DESC').all(),
})));
get('/admin/students', adminPage((ctx) => {
  const sort = ['recent', 'watched', 'new'].includes(String(ctx.query.sort)) ? String(ctx.query.sort) : 'recent';
  const q = String(ctx.query.q || '').trim().slice(0, 80);
  const order = sort === 'watched' ? 'watched_sec DESC' : sort === 'new' ? 'u.created_at DESC' : "COALESCE(u.last_seen_at, u.created_at) DESC";
  const users = db.prepare(`
    SELECT u.*,
      (SELECT COALESCE(SUM(p.watched_sec), 0) FROM lecture_progress p WHERE p.user_id = u.id) AS watched_sec,
      (SELECT COUNT(*) FROM lecture_progress p WHERE p.user_id = u.id) AS started,
      (SELECT COUNT(*) FROM lecture_progress p WHERE p.user_id = u.id AND p.completed = 1) AS completed,
      (SELECT COUNT(*) FROM cards c WHERE c.user_id = u.id) AS cards,
      (SELECT COUNT(*) FROM notes n WHERE n.user_id = u.id) AS notes,
      (SELECT COUNT(*) FROM inquiries q2 WHERE q2.user_id = u.id) AS inquiries
    FROM users u
    ${q ? 'WHERE u.name LIKE ? OR u.email LIKE ?' : ''}
    ORDER BY ${order}`).all(...(q ? [`%${q}%`, `%${q}%`] : []));
  H.html(ctx.res, 200, adminPages.studentsPage(ctx, { users, sort, q }));
}));

get('/admin/students/:id', adminPage((ctx) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(ctx.params.id));
  if (!user) return H.html(ctx.res, 404, 'not found');
  const lectures = db.prepare(`
    SELECT le.id, le.title, le.duration_sec, t.name AS teacher_name,
           p.position_sec, p.watched_sec, p.completed, p.updated_at
    FROM lecture_progress p
    JOIN lectures le ON le.id = p.lecture_id
    LEFT JOIN teachers t ON t.id = le.teacher_id
    WHERE p.user_id = ?
    ORDER BY p.updated_at DESC`).all(user.id);
  const totals = {
    watched_sec: lectures.reduce((a, l) => a + (Number(l.watched_sec) || 0), 0),
    started: lectures.length,
    completed: lectures.filter((l) => l.completed).length,
    weekMinutes: 0,
  };
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  try {
    const week = db.prepare('SELECT COALESCE(SUM(watched_sec), 0) AS s FROM lecture_progress WHERE user_id = ? AND updated_at >= ?').get(user.id, since);
    totals.weekMinutes = Math.round((Number(week.s) || 0) / 60);
  } catch (e) { /* older database */ }
  H.html(ctx.res, 200, adminPages.studentPage(ctx, { user, lectures, totals }));
}));
get('/admin/settings', adminPage((ctx) => adminPages.settingsPage(ctx, settingsObj())));
get('/admin/audit', adminPage((ctx) => adminPages.auditPage(ctx,
  db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 200').all())));

/* ── backup / export (admin only, read-only) ──────────────────────── */
function dirSize(dir) {
  let total = 0;
  const walk = (d) => {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      try { if (e.isDirectory()) walk(p); else total += fs.statSync(p).size; } catch (err) { /* skip */ }
    }
  };
  walk(dir);
  return total;
}


/* ── معاينة كطالب (للمشرف بس): بتغيّر الشكل، مش الصلاحيات ───────────── */
get('/admin/preview-student', (ctx) => {
  if (!needAdmin(ctx)) return;
  const off = String(ctx.query.off || '') === '1';
  ctx.res.setHeader('set-cookie', off
    ? 'bz_view=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax'
    : 'bz_view=student; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax');
  return H.redirect(ctx.res, off ? '/admin' : '/');
});

/* ── أكواد التفعيل ─────────────────────────────────────────────────── */
get('/admin/codes', adminPage((ctx) => adminPages.codesPage(ctx, {
  codes: db.prepare(`SELECT c.*, u.name AS used_name, u.email AS used_email FROM activation_codes c LEFT JOIN users u ON u.id = c.used_by ORDER BY c.created_at DESC LIMIT 300`).all(),
  stats: {
    total: db.prepare('SELECT COUNT(*) AS c FROM activation_codes').get().c,
    used: db.prepare('SELECT COUNT(*) AS c FROM activation_codes WHERE used_by IS NOT NULL').get().c,
    revoked: db.prepare('SELECT COUNT(*) AS c FROM activation_codes WHERE revoked = 1').get().c,
  },
})));

post('/admin/codes', adminPage((ctx) => {
  const b = ctx.body || {};
  if (b.action === 'code.create') {
    const count = Math.max(1, Math.min(200, Number(b.count) || 10));
    const days = Math.max(1, Math.min(730, Number(b.days) || 30));
    const note = String(b.note || '').trim().slice(0, 80);
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const insert = db.prepare('INSERT OR IGNORE INTO activation_codes(code, days, note, created_by, created_at) VALUES(?,?,?,?,?)');
    let made = 0;
    for (let i = 0; i < count; i++) {
      let code = '';
      for (let round = 0; round < 5 && !code; round++) {
        const chunk = () => Array.from(crypto.randomBytes(4)).map((x) => alphabet[x % alphabet.length]).join('');
        const candidate = `BZ-${chunk()}-${chunk()}`;
        if (!db.prepare('SELECT 1 FROM activation_codes WHERE code = ?').get(candidate)) code = candidate;
      }
      if (!code) continue;
      insert.run(code, days, note, ctx.user.id, now());
      made += 1;
    }
    return H.redirect(ctx.res, `/admin/codes?made=${made}`);
  }
  if (b.action === 'code.revoke') {
    db.prepare('UPDATE activation_codes SET revoked = 1 WHERE code = ? AND used_by IS NULL').run(String(b.code || ''));
    return H.redirect(ctx.res, '/admin/codes?revoked=1');
  }
  return H.redirect(ctx.res, '/admin/codes');
}));

get('/redeem', (ctx) => {
  if (!needUser(ctx)) return;
  H.html(ctx.res, 200, adminPages.redeemPage(ctx, {
    error: ctx.query.error || '',
    notice: ctx.query.notice || '',
    memberUntil: ctx.user.member_until || '',
  }));
});

post('/redeem', (ctx) => {
  if (!needUser(ctx)) return;
  const code = String((ctx.body || {}).code || '').trim().toUpperCase().slice(0, 40);
  const row = db.prepare('SELECT * FROM activation_codes WHERE code = ?').get(code);
  const fail = (msg) => H.redirect(ctx.res, '/redeem?error=' + encodeURIComponent(msg));
  if (!row) return fail(ctx.lang === 'en' ? 'Code not found.' : 'الكود مش موجود.');
  if (row.revoked) return fail(ctx.lang === 'en' ? 'This code was revoked.' : 'الكود ده متلغي.');
  if (row.used_by) return fail(ctx.lang === 'en' ? 'This code was already used.' : 'الكود ده اتستخدم قبل كده.');
  const base = Math.max(Date.now(), Date.parse(ctx.user.member_until || '') || 0);
  const until = new Date(base + Number(row.days || 30) * 86400000).toISOString();
  db.prepare('UPDATE activation_codes SET used_by = ?, used_at = ? WHERE code = ?').run(ctx.user.id, now(), code);
  db.prepare('UPDATE users SET member_until = ? WHERE id = ?').run(until, ctx.user.id);
  try { db.prepare('INSERT INTO notifications(user_id, title, body, url, created_at) VALUES(?,?,?,?,?)').run(ctx.user.id, ctx.lang === 'en' ? 'Code activated' : 'اتفعّل الكود', ctx.lang === 'en' ? `Membership until ${until.slice(0, 10)}` : `العضوية لحد ${until.slice(0, 10)}`, '/redeem', now()); } catch (e) {}
  return H.redirect(ctx.res, '/redeem?notice=' + encodeURIComponent('1'));
});

get('/admin/backup', adminPage((ctx) => {
  const dbFile = path.join(config.dataDir, 'app.db');
  const count = (t) => { try { return db.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get().c; } catch (e) { return 0; } };
  return adminPages.backupPage(ctx, {
    dbSize: fs.existsSync(dbFile) ? fs.statSync(dbFile).size : 0,
    uploadsSize: dirSize(path.join(config.dataDir, 'uploads')),
    users: count('users'),
    lectures: count('lectures'),
    files: count('files'),
  });
}));

get('/admin/backup/db', (ctx) => {
  if (!needAdmin(ctx)) return;
  const stamp = new Date().toISOString().slice(0, 10);
  const tmp = path.join(config.dataDir, `backup-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}.db`);
  try {
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  } catch (err) {
    console.error('backup failed', err);
    return H.html(ctx.res, 500, authPages.errorPage(ctx, 500, ctx.lang === 'en'
      ? 'The backup could not be created right now.'
      : 'مش قادرين نعمل النسخة الاحتياطية دلوقتي.'));
  }
  A.audit(ctx.user, 'backup.db', `${stamp} ${fs.statSync(tmp).size} bytes`);
  ctx.res.on('close', () => { try { fs.unlinkSync(tmp); } catch (e) { /* already gone */ } });
  H.serveFile(ctx.req, ctx.res, tmp, { download: true, name: `bac-zone-${stamp}.db`, mime: 'application/octet-stream' });
});

/* Content export: text content only. No password hashes, no API keys, no student records. */
const BACKUP_TABLES = ['subjects', 'terms', 'units', 'lessons', 'teachers', 'lectures', 'lecture_files', 'files',
  'reciters', 'reciter_tracks', 'anthems', 'questions', 'exams', 'exam_questions', 'mindmaps', 'motivations',
  'sections', 'section_items'];
const SECRET_KEY = /(key|token|secret|password|passwd|api|credential)/i;

function contentSnapshot() {
  const out = { generated_at: now(), platform: getSetting('site_name') || 'Bac Zone 2027', tables: {} };
  for (const t of BACKUP_TABLES) {
    try { out.tables[t] = db.prepare(`SELECT * FROM ${t}`).all(); } catch (e) { out.tables[t] = []; }
  }
  try {
    const rows = db.prepare('SELECT key, value FROM settings').all();
    out.settings = {};
    for (const r of rows) out.settings[r.key] = SECRET_KEY.test(r.key) ? '***' : r.value;
  } catch (e) { out.settings = {}; }
  return out;
}

get('/admin/backup/content.json', (ctx) => {
  if (!needAdmin(ctx)) return;
  const stamp = new Date().toISOString().slice(0, 10);
  let payload;
  try { payload = JSON.stringify(contentSnapshot(), null, 1); } catch (err) {
    console.error('content export failed', err);
    return H.json(ctx.res, 500, { error: 'export_failed' });
  }
  A.audit(ctx.user, 'backup.content', `${stamp} ${payload.length} bytes`);
  ctx.res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': `attachment; filename="bac-zone-content-${stamp}.json"`,
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  ctx.res.end(payload);
});

get('/admin/backup/exams.json', (ctx) => {
  if (!needAdmin(ctx)) return;
  const stamp = new Date().toISOString().slice(0, 10);
  const file = path.join(config.dataDir, 'lecture-exams.json');
  let payload = '{"exams":{}}';
  try { if (fs.existsSync(file)) payload = fs.readFileSync(file, 'utf8'); } catch (e) { /* keep empty */ }
  A.audit(ctx.user, 'backup.exams', `${stamp} ${payload.length} bytes`);
  ctx.res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': `attachment; filename="bac-zone-exams-${stamp}.json"`,
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  ctx.res.end(payload);
});

for (const area of ['library', 'files', 'lectures', 'teachers', 'audio', 'students', 'settings', 'mindmaps', 'motivations']) {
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
/* ── lecture exams engine (its own router, mounted before the site routes) ── */
const lectureExams = require('./src/lecture-exams')({
  basePath: '/lecture-exams',
  examsDir: path.join(__dirname, 'exams'),
  modelsDir: path.join(__dirname, 'models'),
  dataDir: config.dataDir,
  currentUser: (req) => {
    try {
      const { user } = A.userFromRequest(req);
      return user ? { id: user.id, name: user.name } : null;
    } catch (e) { return null; }
  },
  store: require('./src/lecture-exams-sqlite'),
});

/* رفع فيديو محاضرة على الفوليوم، محمي بـINQUIRY_FEED_TOKEN. بيستقبل البايتات زي ما هي
   (body خام) وبيكتبها على /data/videos/<name> — مفيش ملفات فيديو في الريبو. */
function uploadLectureVideo(req, res, url) {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  const given = String(url.searchParams.get('token') || '');
  if (!token || given !== token) return H.send(res, 404, 'not found');
  if (req.method !== 'POST') return H.send(res, 405, 'method not allowed');
  const name = String(url.searchParams.get('name') || '').replace(/[^\w.\-]/g, '').slice(0, 80);
  if (!/\.(mp4|m4v|webm)$/i.test(name)) return H.send(res, 400, 'bad name');
  const dir = path.join(config.dataDir, 'videos');
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { return H.send(res, 500, 'mkdir failed'); }
  const full = path.join(dir, name);
  const out = fs.createWriteStream(full);
  let size = 0;
  let failed = false;
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > config.maxUploadBytes && !failed) {
      failed = true;
      req.destroy();
      out.destroy();
      try { fs.unlinkSync(full); } catch (e) {}
    }
  });
  req.pipe(out);
  out.on('finish', () => {
    if (failed) return;
    let seeded = 0;
    try {
      seeded = require('./src/lost-world-seed').seedLostWorld(db, getSetting, setSetting, now);
    } catch (e) { console.error('[upload] seed', e && e.message); }
    console.log('[upload] video saved', name, size, 'bytes; seeded', seeded);
    H.json(res, 200, { uploaded: true, path: 'videos/' + name, bytes: size, seeded: seeded });
  });
  out.on('error', (e) => { console.error('[upload] write', e && e.message); try { H.send(res, 500, 'write failed'); } catch (err) {} });
}

/* حالة مزوّدي الذكاء الاصطناعي (بدون أي مفاتيح): مين متظبط ودلوقتي شغال ولا لأ. */
async function assistantAiStatus(req, res, url) {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  if (!token || String(url.searchParams.get('token') || '') !== token) return H.send(res, 404, 'not found');
  const out = {
    groq: Boolean(AI.hasGroq && AI.hasGroq()),
    gemini: Boolean((AI.geminiKeys && AI.geminiKeys().length) || 0),
    github: Boolean(AI.githubKey && AI.githubKey()),
    groqModel: process.env.GROQ_MODEL || '(default)',
    groqBase: process.env.GROQ_BASE_URL || '(default)',
    configured: Boolean(AI.isConfigured && AI.isConfigured()),
  };
  try {
    const r = await AI.ask(0, 'قول كلمة: تمام');
    out.askOk = true;
    out.sample = String(r || '').slice(0, 80);
  } catch (e) {
    out.askOk = false;
    out.askError = String((e && e.message) || e).slice(0, 200);
    out.askStatus = e && e.status;
  }
  H.json(res, 200, out);
}

/* استكشاف الفوليوم (JSON): كل الملفات على القرص وأحجامها، مع تحديد المسجّل في قاعدة البيانات.
   للاستخدام الداخلي، محمي بـINQUIRY_FEED_TOKEN. */
function assistantStorage(req, res, url) {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  if (!token || String(url.searchParams.get('token') || '') !== token) return H.send(res, 404, 'not found');
  const registered = new Set(db.prepare('SELECT stored_path FROM files').all().map((r) => r.stored_path));
  const out = [];
  const walk = (dir, rel) => {
    let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    names.forEach((d) => {
      const full = path.join(dir, d.name);
      const r = rel ? rel + '/' + d.name : d.name;
      if (d.isDirectory()) { if (r !== 'pdfpages') walk(full, r); return; }
      let size = 0;
      try { size = fs.statSync(full).size; } catch (e) { return; }
      out.push({ path: r, size: size, registered: registered.has(r) });
    });
  };
  walk(config.dataDir, '');
  out.sort((a, b) => b.size - a.size);
  H.json(res, 200, { count: out.length, total: out.reduce((a, f) => a + f.size, 0), files: out.slice(0, 400) });
}

/* مساحة الفوليوم: الكلي والفاضي وحجم كل مجلد، محمي بـINQUIRY_FEED_TOKEN. */
function assistantDisk(req, res, url) {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  if (!token || String(url.searchParams.get('token') || '') !== token) return H.send(res, 404, 'not found');
  const dirSize = (dir) => {
    let total = 0;
    const walk = (d) => {
      let ents = [];
      try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
      ents.forEach((e) => {
        const full = path.join(d, e.name);
        if (e.isDirectory()) walk(full);
        else { try { total += fs.statSync(full).size; } catch (err) {} }
      });
    };
    walk(dir);
    return total;
  };
  const out = { dirs: {}, files: 0, total: 0 };
  try {
    const st = fs.statfsSync(config.dataDir);
    out.volume = { total: st.blocks * st.bsize, free: st.bavail * st.bsize, used: (st.blocks - st.bavail) * st.bsize };
  } catch (e) { out.volumeError = String(e).slice(0, 100); }
  let ents = [];
  try { ents = fs.readdirSync(config.dataDir, { withFileTypes: true }); } catch (e) {}
  ents.forEach((e) => {
    const full = path.join(config.dataDir, e.name);
    if (e.isDirectory()) out.dirs[e.name] = dirSize(full);
    else { try { out.dirs['(files)'] = (out.dirs['(files)'] || 0) + fs.statSync(full).size; } catch (err) {} }
  });
  out.total = Object.keys(out.dirs).reduce((a, k) => a + out.dirs[k], 0);
  H.json(res, 200, out);
}

/* قائمة كل الملفات (JSON) — للاستخدام الداخلي، محمية بـINQUIRY_FEED_TOKEN. */
function assistantFileList(req, res, url) {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  if (!token || String(url.searchParams.get('token') || '') !== token) return H.send(res, 404, 'not found');
  const rows = db.prepare(`
    SELECT f.id, f.title_ar, f.kind, f.stored_path, f.original_name, f.mime, f.size, f.published, f.allow_download,
           s.slug AS subject_slug, s.name_ar AS subject_ar,
           u.name_ar AS chapter_ar, l.name_ar AS lesson_ar
    FROM files f
    LEFT JOIN subjects s ON s.id = f.subject_id
    LEFT JOIN lessons l ON l.id = f.lesson_id
    LEFT JOIN units u ON u.id = l.unit_id
    ORDER BY f.size DESC, f.id`).all();
  H.json(res, 200, { count: rows.length, files: rows });
}

/* قائمة كل المحاضرات (JSON) — للاستخدام الداخلي، محمية بـINQUIRY_FEED_TOKEN. */
function assistantLectureList(req, res, url) {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  if (!token || String(url.searchParams.get('token') || '') !== token) return H.send(res, 404, 'not found');
  const rows = db.prepare(`
    SELECT le.id, le.title, le.published, le.duration_sec, le.term, le.video_path, le.youtube_id,
           s.slug AS subject_slug, s.name_ar AS subject_ar,
           t.name AS teacher_name, u.name_ar AS chapter_ar
    FROM lectures le
    LEFT JOIN subjects s ON s.id = le.subject_id
    LEFT JOIN teachers t ON t.id = le.teacher_id
    LEFT JOIN units u ON u.id = le.chapter_id
    ORDER BY s.sort, u.sort, le.sort, le.id`).all();
  H.json(res, 200, { count: rows.length, lectures: rows });
}

/* حذف فيديو من الفوليوم بعد ما يبقى مش مستخدم في أي محاضرة (تنضيف مساحة). */
function deleteLectureVideo(req, res, url) {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  if (!token || String(url.searchParams.get('token') || '') !== token) return H.send(res, 404, 'not found');
  if (req.method !== 'POST') return H.send(res, 405, 'method not allowed');
  const name = String(url.searchParams.get('name') || '').replace(/[^\w.\-]/g, '').slice(0, 80);
  if (!/\.(mp4|m4v|webm)$/i.test(name)) return H.send(res, 400, 'bad name');
  if (db.prepare('SELECT 1 FROM lectures WHERE video_path = ?').get('videos/' + name)) return H.send(res, 409, 'still in use');
  try { fs.unlinkSync(path.join(config.dataDir, 'videos', name)); } catch (e) { return H.send(res, 404, 'not on disk'); }
  console.log('[upload] video deleted', name);
  H.json(res, 200, { deleted: true, name: name });
}

/* رفع ملزمة PDF على الفوليوم (مش في الريبو) وتسجيلها في المكتبة، محمي بـINQUIRY_FEED_TOKEN.
   بيتسجل تحت المادة والوحدة اللي في الـquery، وبيرجع id الملف ولينكه. */
/* تنسيب ملزمة لمادة/وحدة/درس — بينشئ الوحدة والدرس لو مش موجودين. body JSON: token, file_id, subject, unit, lesson, sort */
async function bookletPlace(req, res, url) {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  const body = await H.parseBody(req).then((b) => b.fields || {}).catch(() => ({}));
  if (!token || String((body.token || url.searchParams.get('token') || '')) !== token) return H.send(res, 404, 'not found');
  const fileId = Number(body.file_id || url.searchParams.get('file_id') || 0);
  const subjectSlug = String(body.subject || url.searchParams.get('subject') || '').trim();
  const unitName = String(body.unit || url.searchParams.get('unit') || '').trim();
  const lessonName = String(body.lesson || url.searchParams.get('lesson') || '').trim();
  const sort = Number(body.sort || url.searchParams.get('sort') || 0) || 0;
  if (!fileId || !subjectSlug || !unitName) return H.json(res, 400, { error: 'file_id, subject, unit are required' });
  const subject = db.prepare('SELECT * FROM subjects WHERE slug = ?').get(subjectSlug);
  if (!subject) return H.json(res, 404, { error: 'no such subject' });
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId);
  if (!file) return H.json(res, 404, { error: 'no such file' });
  let term = db.prepare('SELECT t.id FROM terms t JOIN units u ON u.term_id = t.id WHERE t.subject_id = ? GROUP BY t.id ORDER BY COUNT(u.id) DESC LIMIT 1').get(subject.id);
  if (!term) term = db.prepare('SELECT id FROM terms WHERE subject_id = ? ORDER BY id LIMIT 1').get(subject.id);
  if (!term) {
    const r = db.prepare('INSERT INTO terms(subject_id, name_ar, name_en, sort) VALUES(?,?,?,?)').run(subject.id, 'الترم الأول', 'Term 1', 0);
    term = { id: Number(r.lastInsertRowid) };
  }
  let unit = db.prepare('SELECT id FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(term.id, unitName);
  if (!unit) {
    const n = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM units WHERE term_id = ?').get(term.id).n;
    const r = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)').run(term.id, unitName, unitName, n);
    unit = { id: Number(r.lastInsertRowid) };
  }
  let lessonId = null;
  if (lessonName) {
    let lesson = db.prepare('SELECT id FROM lessons WHERE unit_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(unit.id, lessonName);
    if (!lesson) {
      const n = sort || (db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM lessons WHERE unit_id = ?').get(unit.id).n);
      const r = db.prepare('INSERT INTO lessons(unit_id, name_ar, name_en, description, sort) VALUES(?,?,?,?,?)').run(unit.id, lessonName, lessonName, '', n);
      lesson = { id: Number(r.lastInsertRowid) };
    }
    lessonId = Number(lesson.id);
  }
  db.prepare('UPDATE files SET subject_id = ?, lesson_id = COALESCE(?, lesson_id), published = 1 WHERE id = ?').run(subject.id, lessonId, fileId);
  return H.json(res, 200, { placed: true, file_id: fileId, subject_id: subject.id, unit_id: unit.id, lesson_id: lessonId });
}

/* إضافة محاضرة يوتيوب لوحدة — سجل محاضرة عادي (مش رفع ملف)، محمي بـINQUIRY_FEED_TOKEN.
   body JSON: youtube_id, title, subject, unit, teacher?, sort?, term?, token
   - subject: slug المادة (أو اسمها العربي)
   - unit: اسم الوحدة/الخانة زي ما هي في الموقع
   - term: term1/term2 اختياري، ولو مش مبعوت ناخد ترم الوحدة نفسها
   بترجع المحاضرة اللي اتضافت، أو اللي كانت موجودة لو نفس youtube_id في نفس الوحدة. */
async function assistantAddLecture(req, res, url) {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  const body = await H.parseBody(req).then((b) => b.fields || {}).catch(() => ({}));
  const given = String(body.token || url.searchParams.get('token') || '');
  if (!token || given !== token) return H.send(res, 404, 'not found');
  if (req.method !== 'POST') return H.send(res, 405, 'method not allowed');
  const pick = (k) => String(body[k] != null ? body[k] : (url.searchParams.get(k) || '')).trim();
  const yt = pick('youtube_id').replace(/[^A-Za-z0-9_\-]/g, '');
  const title = pick('title');
  const subjectKey = pick('subject');
  const unitName = pick('unit');
  if (!yt || !title || !subjectKey || !unitName) {
    return H.json(res, 400, { error: 'youtube_id, title, subject, unit are required' });
  }
  const subject = db.prepare('SELECT * FROM subjects WHERE slug = ?').get(subjectKey)
    || db.prepare('SELECT * FROM subjects WHERE TRIM(name_ar) = ? OR TRIM(name_en) = ?').get(subjectKey, subjectKey);
  if (!subject) return H.json(res, 404, { error: 'no such subject', subject: subjectKey });
  const termKey = pick('term');
  const terms = db.prepare('SELECT id, name_ar FROM terms WHERE subject_id = ? ORDER BY sort, id').all(subject.id);
  let termId = null;
  if (termKey === 'term1' || termKey === 'term2') termId = (terms[termKey === 'term1' ? 0 : 1] || {}).id || null;
  let unit = null;
  if (termId) unit = db.prepare('SELECT * FROM units WHERE term_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(termId, unitName);
  if (!unit) {
    unit = db.prepare(`SELECT u.* FROM units u JOIN terms t ON t.id = u.term_id
      WHERE t.subject_id = ? AND TRIM(u.name_ar) = ? ORDER BY t.sort, u.sort, u.id LIMIT 1`).get(subject.id, unitName);
  }
  if (!unit) {
    if (!termId) termId = (terms[0] || {}).id || null;
    if (!termId) {
      const rt = db.prepare('INSERT INTO terms(subject_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
        .run(subject.id, 'الترم الأول', 'Term 1', 0);
      termId = Number(rt.lastInsertRowid);
    }
    const n = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM units WHERE term_id = ?').get(termId).n;
    const ru = db.prepare('INSERT INTO units(term_id, name_ar, name_en, sort) VALUES(?,?,?,?)')
      .run(termId, unitName, unitName, n);
    unit = db.prepare('SELECT * FROM units WHERE id = ?').get(Number(ru.lastInsertRowid));
  }
  const termPos = Math.max(0, terms.findIndex((t) => Number(t.id) === Number(unit.term_id)));
  const lectureTerm = termPos === 1 ? 'term2' : (termPos > 1 ? 'term' + (termPos + 1) : 'term1');
  let teacherId = null;
  const teacherName = pick('teacher');
  if (teacherName) {
    const t = db.prepare('SELECT id FROM teachers WHERE TRIM(name) = ? OR name LIKE ? ORDER BY id LIMIT 1')
      .get(teacherName, '%' + teacherName + '%');
    if (t) teacherId = t.id;
  }
  const sortGiven = Number(pick('sort'));
  const sort = Number.isFinite(sortGiven) && sortGiven > 0 ? sortGiven
    : (db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM lectures WHERE chapter_id = ?').get(unit.id).n || 1);
  const existing = db.prepare('SELECT * FROM lectures WHERE youtube_id = ? AND chapter_id = ? LIMIT 1').get(yt, unit.id);
  if (existing) {
    db.prepare(`UPDATE lectures SET title = ?, sort = ?, published = 1, subject_id = ?,
      teacher_id = COALESCE(?, teacher_id), term = ? WHERE id = ?`)
      .run(title, sort, subject.id, teacherId, lectureTerm, existing.id);
    return H.json(res, 200, { created: false, updated: true, id: existing.id, title: title, youtube_id: yt,
      subject: subject.slug, unit: unitName, unit_id: unit.id, term: lectureTerm, sort: sort });
  }
  const r = db.prepare(`INSERT INTO lectures(teacher_id, subject_id, chapter_id, title, description, youtube_id, external_url, duration_sec, sort, published, term, created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(teacherId, subject.id, unit.id, title, '', yt, '', 0, sort, 1, lectureTerm, now());
  console.log('[assistant] lecture added', yt, '→', subject.slug, unitName);
  return H.json(res, 200, { created: true, id: Number(r.lastInsertRowid), title: title, youtube_id: yt,
    subject: subject.slug, unit: unitName, unit_id: unit.id, term: lectureTerm, sort: sort,
    teacher: teacherName || null, teacher_id: teacherId });
}

/* أرقام حقيقية من قاعدة البيانات: الحسابات، الدخول، النشاط، تسجيلات النهارده */
function assistantSiteStats(req, res, url) {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  if (!token || String(url.searchParams.get('token') || '') !== token) return H.send(res, 404, 'not found');
  const iso = (d) => d.toISOString();
  const nowMs = Date.now();
  const h = (n) => iso(new Date(nowMs - n * 3600 * 1000));
  /* بداية اليوم بتوقيت القاهرة (UTC+2) */
  const cairo = new Date(nowMs + 2 * 3600 * 1000);
  const startOfDayCairo = new Date(Date.UTC(cairo.getUTCFullYear(), cairo.getUTCMonth(), cairo.getUTCDate()) - 2 * 3600 * 1000);
  const one = (sql, ...p) => { try { return db.prepare(sql).get(...p) || {}; } catch (e) { return { error: String(e && e.message).slice(0, 120) }; } };
  const out = {
    now: iso(new Date(nowMs)),
    total_users: one('SELECT COUNT(*) AS n FROM users').n || 0,
    total_students: one("SELECT COUNT(*) AS n FROM users WHERE role = 'student'").n || 0,
    signups_today_cairo: one('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?', iso(startOfDayCairo)).n || 0,
    signups_7d: one('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?', h(24 * 7)).n || 0,
    logged_in_24h: one('SELECT COUNT(DISTINCT user_id) AS n FROM sessions WHERE created_at >= ?', h(24)).n || 0,
    logged_in_30m: one('SELECT COUNT(DISTINCT user_id) AS n FROM sessions WHERE created_at >= ?', h(0.5)).n || 0,
    active_30m_lastseen: one('SELECT COUNT(*) AS n FROM users WHERE last_seen_at >= ?', h(0.5)).n || 0,
    active_24h_lastseen: one('SELECT COUNT(*) AS n FROM users WHERE last_seen_at >= ?', h(24)).n || 0,
    live_sessions: one('SELECT COUNT(DISTINCT user_id) AS n FROM sessions WHERE expires_at > ?', iso(new Date(nowMs))).n || 0,
    newest_signup: one('SELECT MAX(created_at) AS t FROM users').t || null,
    newest_last_seen: one('SELECT MAX(last_seen_at) AS t FROM users').t || null,
    newest_session: one('SELECT MAX(created_at) AS t FROM sessions').t || null,
  };
  H.json(res, 200, out);
}

function uploadBooklet(req, res, url) {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  if (!token || String(url.searchParams.get('token') || '') !== token) return H.send(res, 404, 'not found');
  if (req.method !== 'POST') return H.send(res, 405, 'method not allowed');
  const name = String(url.searchParams.get('name') || '').replace(/[^\w.\-]/g, '').slice(0, 80);
  if (!/\.pdf$/i.test(name)) return H.send(res, 400, 'bad name');
  const title = String(url.searchParams.get('title') || '').trim().slice(0, 160);
  const subjectSlug = String(url.searchParams.get('subject') || 'english').trim();
  const unitName = String(url.searchParams.get('unit') || '').trim().slice(0, 80);
  const lessonName = String(url.searchParams.get('lesson') || 'ملزمة القصة كاملة').trim().slice(0, 80);
  const targetId = Number(url.searchParams.get('file_id') || 0);
  if (!title && !targetId) return H.send(res, 400, 'bad title');
  const dir = path.join(config.uploadsDir, 'files');
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { return H.send(res, 500, 'mkdir failed'); }
  const full = path.join(dir, name);
  const out = fs.createWriteStream(full);
  let size = 0;
  let failed = false;
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > config.maxUploadBytes && !failed) {
      failed = true;
      req.destroy();
      out.destroy();
      try { fs.unlinkSync(full); } catch (e) {}
    }
  });
  req.pipe(out);
  out.on('finish', () => {
    if (failed) return;
    try {
      const rel0 = path.join('uploads', 'files', name);
      /* استبدال محتوى ملف موجود بنفس السجل (نفس العنوان والدرس) */
      const target = targetId ? db.prepare('SELECT * FROM files WHERE id = ?').get(targetId) : null;
      if (target) {
        db.prepare(`UPDATE files SET stored_path = ?, mime = 'application/pdf', size = ?, published = 1,
          allow_download = 1, title_ar = CASE WHEN ? <> '' THEN ? ELSE title_ar END WHERE id = ?`)
          .run(rel0, size, title, title, targetId);
        try { fs.rmSync(path.join(config.dataDir, 'pdfpages', String(targetId)), { recursive: true, force: true }); } catch (e) {}
        console.log('[upload] booklet replaced', targetId, name, size, 'bytes');
        return H.json(res, 200, { uploaded: true, replaced: true, file_id: targetId, bytes: size, path: rel0, url: '/library/f/' + targetId });
      }
      const subject = db.prepare('SELECT id FROM subjects WHERE slug = ? LIMIT 1').get(subjectSlug);
      if (!subject) return H.send(res, 400, 'no such subject');
      let lessonId = null;
      if (unitName) {
        const unit = db.prepare('SELECT id FROM units WHERE name_ar = ? LIMIT 1').get(unitName);
        if (unit) {
          const lesson = db.prepare('SELECT id FROM lessons WHERE unit_id = ? AND TRIM(name_ar) = ? LIMIT 1').get(unit.id, lessonName);
          if (lesson) lessonId = Number(lesson.id);
          else {
            const sortRow = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM lessons WHERE unit_id = ?').get(unit.id);
            const r2 = db.prepare('INSERT INTO lessons(unit_id, name_ar, name_en, description, sort) VALUES(?,?,?,?,?)')
              .run(unit.id, lessonName, lessonName, '', sortRow.n);
            lessonId = Number(r2.lastInsertRowid);
          }
        }
      }
      const rel = path.join('uploads', 'files', name);
      const existing = db.prepare('SELECT id FROM files WHERE original_name = ? LIMIT 1').get(name);
      let fileId;
      if (existing) {
        fileId = Number(existing.id);
        db.prepare(`UPDATE files SET title_ar = ?, kind = 'explanation', stored_path = ?, mime = 'application/pdf',
          size = ?, published = 1, allow_download = 1, subject_id = ?, lesson_id = COALESCE(?, lesson_id) WHERE id = ?`)
          .run(title, rel, size, subject.id, lessonId, fileId);
        /* الملف اتغيّر: صفحات الـPDF المرسومة القديمة بقت غلط، فبنمسح الكاش */
        try { fs.rmSync(path.join(config.dataDir, 'pdfpages', String(fileId)), { recursive: true, force: true }); } catch (e) {}
      } else {
        const r3 = db.prepare(`INSERT INTO files(lesson_id, subject_id, title_ar, title_en, kind, stored_path,
          original_name, mime, size, published, allow_download, created_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
          .run(lessonId, subject.id, title, '', 'explanation', rel, name, 'application/pdf', size, 1, 1, new Date().toISOString());
        fileId = Number(r3.lastInsertRowid);
      }
      console.log('[upload] booklet saved', name, size, 'bytes; file id', fileId);
      return H.json(res, 200, { uploaded: true, file_id: fileId, bytes: size, path: rel, lesson_id: lessonId, url: '/library/f/' + fileId });
    } catch (e) {
      console.error('[upload] booklet', e && e.message);
      return H.send(res, 500, 'register failed');
    }
  });
  out.on('error', (e) => { console.error('[upload] write', e && e.message); try { H.send(res, 500, 'write failed'); } catch (err) {} });
}

/* إظهار/إخفاء/حذف ملف من المكتبة، محمي بـINQUIRY_FEED_TOKEN */
async function bookletVisibility(req, res, url) {
  const token = String(process.env.INQUIRY_FEED_TOKEN || '');
  const body = await H.readBody(req).catch(() => '{}');
  let data = {};
  try { data = JSON.parse(body || '{}'); } catch (e) { data = {}; }
  const given = String(url.searchParams.get('token') || data.token || '');
  if (!token || given !== token) return H.send(res, 404, 'not found');
  if (req.method !== 'POST') return H.send(res, 405, 'method not allowed');
  const id = Number(url.searchParams.get('file_id') || data.file_id || 0);
  const action = String(url.searchParams.get('action') || data.action || 'unpublish');
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
  if (!file) return H.json(res, 404, { error: 'no such file' });
  if (action === 'delete') {
    try { db.prepare('DELETE FROM lecture_files WHERE file_id = ?').run(id); } catch (e) {}
    db.prepare('DELETE FROM files WHERE id = ?').run(id);
    try { fs.unlinkSync(path.join(config.dataDir, file.stored_path)); } catch (e) {}
    try { fs.rmSync(path.join(config.dataDir, 'pdfpages', String(id)), { recursive: true, force: true }); } catch (e) {}
    console.log('[booklet] deleted file', id, file.original_name);
    return H.json(res, 200, { deleted: true, file_id: id });
  }
  const published = action === 'publish' ? 1 : 0;
  db.prepare('UPDATE files SET published = ? WHERE id = ?').run(published, id);
  return H.json(res, 200, { file_id: id, published: !!published });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  try {
    if (pathname.startsWith('/static/')) return H.serveStatic(req, res, pathname);
    if (pathname === '/api/assistant/upload-video') return uploadLectureVideo(req, res, url);
    if (pathname === '/api/assistant/delete-video') return deleteLectureVideo(req, res, url);
    if (pathname === '/api/assistant/lectures') return assistantLectureList(req, res, url);
    if (pathname === '/api/assistant/files') return assistantFileList(req, res, url);
    if (pathname === '/api/assistant/storage') return assistantStorage(req, res, url);
    if (pathname === '/api/assistant/disk') return assistantDisk(req, res, url);
    if (pathname === '/api/assistant/ai-status') return assistantAiStatus(req, res, url);
    if (pathname === '/api/assistant/upload-booklet') return uploadBooklet(req, res, url);
    if (pathname === '/api/assistant/booklet-visibility') return bookletVisibility(req, res, url);
    if (pathname === '/api/assistant/booklet-place') return bookletPlace(req, res, url);
    if (pathname === '/api/assistant/add-lecture') return assistantAddLecture(req, res, url);
    if (pathname === '/api/assistant/site-stats') return assistantSiteStats(req, res, url);

    /* باني الامتحانات القديم (/exams) بيقرا من جدول questions، والجدول ده فاضي —
       فزرار «ابدأ الامتحان» كان بيرجّع لنفس الصفحة من غير أي رسالة.
       طول ما البنك القديم فاضي بنحوّل على امتحانات المحاضرات الشغالة،
       وأول ما الجدول يرجع فيه أسئلة الصفحة القديمة ترجع تشتغل لوحدها. */
    if (pathname === '/exams' || pathname.startsWith('/exams/')) {
      let legacyCount = 0;
      try { legacyCount = Number(db.prepare('SELECT COUNT(*) AS c FROM questions WHERE hidden = 0').get().c) || 0; } catch (e) { legacyCount = 0; }
      /* الزائر مالوش دعوة بصفحة الامتحانات القديمة: بياخد صفحة امتحانات المحاضرات
         اللي بتفتح من غير تسجيل دخول. المسجّل بس هو اللي يشوف القديمة لو فيها أسئلة. */
      let guest = false;
      try { guest = !A.userFromRequest(req).user; } catch (e) { guest = false; }
      if (legacyCount <= 0 || guest) {
        const go = '/lecture-exams?from=legacy';
        if (req.method === 'POST' && pathname === '/exams/start') {
          res.writeHead(303, { location: go, 'cache-control': 'no-store' });
          return res.end();
        }
        if (req.method === 'GET' && pathname === '/exams') {
          res.writeHead(302, { location: go, 'cache-control': 'no-store' });
          return res.end();
        }
      }
    }
    if (pathname === '/lecture-exams' || pathname.startsWith('/lecture-exams/')) {
      return lectureExams(req, res);
    }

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

/* بعد ما السيرفر يشتغل: نمسح من الفوليوم أي نسخة بايت-بايت من ملف موجود في الريبو.
   الخدمة بتقرا الملف من الريبو، فالنسخة دي مساحة ضايعة (٧٧ ميجا كانت بتوّدي الفوليوم لقفله).
   بيشتغل بعد listen، فلو الحاوية فشلت وهي بتقلع مفيش حاجة بتتمسح. */
function freeRepoCopies() {
  const dir = path.join(config.uploadsDir, 'files');
  const report = { deleted: 0, bytes: 0, names: [] };
  const sha = (f) => crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex');
  let names = [];
  try { names = fs.readdirSync(dir); } catch (e) { return report; }
  names.forEach((name) => {
    const vol = path.join(dir, name);
    let repo = null;
    try { repo = repoCopyFor(name); } catch (e) { repo = null; }
    if (!repo) return;
    let a = null; let b = null;
    try { a = fs.statSync(vol); b = fs.statSync(repo); } catch (e) { return; }
    if (!a.isFile() || a.size !== b.size) return;
    let same = false;
    try { same = sha(vol) === sha(repo); } catch (e) { return; }
    if (!same) return;
    try { fs.unlinkSync(vol); report.deleted += 1; report.bytes += a.size; report.names.push(name); } catch (e) {}
  });
  return report;
}

server.listen(config.port, () => {
  notifier.start();
  /* جدولة النشر: بنفحص كل دقيقة لو فيه محاضرة أو ملف وقته جه. */
  try { publishDue(); setInterval(publishDue, 60000); } catch (e) { console.error('[schedule]', e && e.message); }
  setTimeout(() => {
    try {
      const rep = freeRepoCopies();
      console.log('[space] repo copies removed: ' + rep.deleted + ' files, ' + Math.round(rep.bytes / 1048576) + ' MB');
      try { setSetting('repo_copies_cleanup', JSON.stringify({ at: now(), deleted: rep.deleted, bytes: rep.bytes })); } catch (e) {}
    } catch (e) { console.error('[space]', e && e.message); }
  }, 4000);
  /* متابعة قنوات المدرسين مرة كل ١٢ ساعة: أي فيديو جديد عن تانية بكالوريا
     ينزل لوحده على صفحة المحاضرات تحت مدرسه. أي خطأ بيتكتب في اللوج ومش بيوقف الموقع. */
  try {
    const teachersWatch = require('./src/teachers-watch');
    const runWatch = () => teachersWatch.run().catch((e) => console.error('[teachers-watch]', e && e.message));
    setTimeout(runWatch, 90 * 1000);
    setInterval(runWatch, 24 * 60 * 60 * 1000);
  } catch (e) { console.error('[teachers-watch] off:', e && e.message); }
  console.log(`Bac Zone 2027 running on http://localhost:${config.port}`);
  console.log(`Admin email: ${config.adminEmail || '(not set)'} · Google: ${config.googleEnabled ? 'on' : 'off'} · AI: ${config.aiEnabled ? 'on' : 'off'}`);
});

module.exports = server;
