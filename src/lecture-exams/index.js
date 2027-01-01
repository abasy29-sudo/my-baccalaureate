'use strict';
/**
 * Lecture-exam engine for My Baccalaureate.
 *
 * Self-contained: Node stdlib only, no template engine, no DB driver. Works as
 * plain `http` handler or as Express middleware.
 *
 *   const lectureExams = require('./src/lecture-exams');
 *   app.use(lectureExams({ basePath: '/lecture-exams' }));   // Express
 *   http.createServer(lectureExams({...}))                    // raw http
 *
 * Routes (relative to basePath):
 *   GET  /                          hub: exams + my attempts
 *   GET  /e/:slug                   exam landing + duration choice
 *   POST /e/:slug/start             create attempt (minutes=90|120) -> paper
 *   GET  /a/:id                     exam paper (timer, passage, questions)
 *   POST /a/:id/autosave            JSON autosave of answers
 *   POST /a/:id/submit              final submission -> grade
 *   GET  /a/:id/result              score + essay vs model answer
 *   POST /a/:id/essay               adjust one essay mark
 *   GET  /a/:id/answers             full answer key — LOCKED until submitted
 *   GET  /api/exams                 JSON list (for lecture-page buttons)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { loadBanks } = require('./bank');
const { createStore } = require('./store');
const { gradeAttempt } = require('./grade');
const { loadModels } = require('./models');
const render = require('./render');

const DEFAULTS = {
  basePath: '/lecture-exams',
  dataDir: path.join(__dirname, '..', '..', 'data'),
  examsDir: path.join(__dirname, '..', '..', 'exams'),
  modelsDir: path.join(__dirname, '..', '..', 'models'),
  assetBase: '',
  currentUser: null, // (req) => ({id, name}) when the site's session should own attempts
  isAdmin: null,     // (req) => boolean — may delete anyone's attempt
  title: 'امتحانات المحاضرات',
  // Durations used when the bank does not name them. Site settings can pass
  // their own map here; the bank's duration_options_minutes always wins.
  durationsByKind: { lecture: [90, 120], unit: [120, 180], term: [180, 240] },
};

const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.gif': 'image/gif',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
};

function parseCookies(header) {
  const out = {};
  String(header || '')
    .split(';')
    .forEach((part) => {
      const idx = part.indexOf('=');
      if (idx < 0) return;
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    });
  return out;
}

function readBody(req, limit = 1.5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function parseForm(raw) {
  const params = new URLSearchParams(raw || '');
  const out = {};
  for (const [key, value] of params) out[key] = value;
  return out;
}

function sendHtml(res, status, html) {
  const body = Buffer.from(html, 'utf8');
  res.writeHead(status, {
    'content-type': 'text/html; charset=utf-8',
    'content-length': body.length,
    'cache-control': 'no-store',
  });
  res.end(body);
}

function sendJson(res, status, data) {
  const body = Buffer.from(JSON.stringify(data), 'utf8');
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': body.length,
    'cache-control': 'no-store',
  });
  res.end(body);
}

function redirect(res, location) {
  res.writeHead(303, { location, 'cache-control': 'no-store' });
  res.end();
}

function seededShuffle(list, seedHex) {
  const out = (list || []).slice();
  let s = 0;
  const seed = String(seedHex || '');
  for (let i = 0; i < seed.length; i++) s = (s * 31 + seed.charCodeAt(i)) >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = out[i]; out[i] = out[j]; out[j] = t;
  }
  return out;
}

function createLectureExams(options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const base = opts.basePath.replace(/\/+$/, '');
  const exams = loadBanks(opts.examsDir);
  for (const exam of exams.values()) {
    if (!exam.durationsRaw) {
      exam.durations = (opts.durationsByKind && opts.durationsByKind[exam.kind]) || exam.durations;
    }
  }
  const store = opts.store || createStore(opts.dataDir);
  const modelLibrary = loadModels(opts.modelsDir);
  const now = opts.now || (() => Date.now());

  function examBySlug(slug) {
    return exams.get(slug) || null;
  }

  function ownerOf(req) {
    if (typeof opts.currentUser === 'function') {
      const user = opts.currentUser(req);
      if (user && (user.id || user.email)) return `u:${user.id || user.email}`;
    }
    return null;
  }

  function uidFor(req, res) {
    const cookies = parseCookies(req.headers.cookie);
    let uid = cookies.lex_uid;
    if (!uid || !/^[a-f0-9]{24,64}$/.test(uid)) {
      uid = crypto.randomBytes(16).toString('hex');
      const prior = res.getHeader('set-cookie');
      const cookie = `lex_uid=${uid}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`;
      res.setHeader('set-cookie', prior ? [].concat(prior, cookie) : cookie);
    }
    return uid;
  }

  function finalise(exam, attempt, auto) {
    attempt.submittedAt = new Date(now()).toISOString();
    attempt.autoSubmitted = !!auto;
    attempt.result = gradeAttempt(exam, attempt);
    store.put(attempt);
    return attempt;
  }

  function remainingSeconds(attempt) {
    return Math.max(0, (Date.parse(attempt.endsAt) - now()) / 1000);
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    let pathname = decodeURIComponent(url.pathname);
    if (base && pathname.startsWith(base)) {
      pathname = pathname.slice(base.length) || '/';
    }
    if (!pathname.startsWith('/')) return sendHtml(res, 404, render.errorPage({ title: 'مش موجود', message: 'الصفحة مش موجودة.', opts }));

    const method = (req.method || 'GET').toUpperCase();
    const uid = uidFor(req, res);
    const userKey = ownerOf(req) || uid;
    const owns = (attempt) => attempt && (attempt.uid === uid || attempt.owner === userKey);

    // --- static assets -----------------------------------------------------
    if (method === 'GET' && (pathname === '/exam.css' || pathname === '/client.js')) {
      const file = path.join(__dirname, pathname === '/exam.css' ? 'exam.css' : 'client.js');
      if (fs.existsSync(file)) {
        const body = fs.readFileSync(file);
        res.writeHead(200, { 'content-type': MIME[path.extname(file)], 'cache-control': 'public, max-age=300' });
        res.end(body);
        return;
      }
    }
    if (method === 'GET' && pathname.startsWith('/exam-assets/')) {
      const rest = pathname.slice('/exam-assets/'.length);
      const slash = rest.indexOf('/');
      if (slash < 0) return sendHtml(res, 404, render.errorPage({ title: 'مش موجود', message: 'مسار غير صالح.', opts: { ...opts, basePath: base } }));
      const examId = rest.slice(0, slash);
      const rel = rest.slice(slash + 1);
      const exam = exams.get(examId);
      if (!exam || !rel || rel.split('/').some((part) => part === '..' || part === '')) {
        return sendHtml(res, 404, render.errorPage({ title: 'مش موجود', message: 'الصورة مش موجودة.', opts: { ...opts, basePath: base } }));
      }
      const file = path.resolve(exam.dir, rel);
      if (!file.startsWith(path.resolve(exam.dir) + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        return sendHtml(res, 404, render.errorPage({ title: 'مش موجود', message: 'الصورة مش موجودة.', opts: { ...opts, basePath: base } }));
      }
      const body = fs.readFileSync(file);
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'public, max-age=3600' });
      res.end(body);
      return;
    }

    if (method === 'GET' && pathname.startsWith('/passages/')) {
      const rel = pathname.replace('/passages/', '');
      if (!/^[\w.\-]+$/.test(rel)) return sendHtml(res, 400, render.errorPage({ title: 'طلب غير صالح', message: 'مسار غير صالح.', opts }));
      const file = path.join(__dirname, 'passages', rel);
      if (fs.existsSync(file)) {
        const body = fs.readFileSync(file);
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'public, max-age=3600' });
        res.end(body);
        return;
      }
      return sendHtml(res, 404, render.errorPage({ title: 'مفيش صورة', message: 'الصورة مش موجودة.', opts }));
    }

    // --- optional test hooks (off unless testHooks: true) ------------------
    if (opts.testHooks && method === 'GET' && pathname === '/__test/login') {
      const want = (url.searchParams.get('uid') || '').replace(/[^a-f0-9]/g, '').slice(0, 64) || crypto.randomBytes(16).toString('hex');
      const next = url.searchParams.get('next') || `${base}/`;
      res.setHeader('set-cookie', `lex_uid=${want}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`);
      return redirect(res, next.startsWith(base) ? next : `${base}/`);
    }

    if (opts.testHooks && method === 'POST' && pathname.startsWith('/__test/expire/')) {
      const id = pathname.split('/').pop();
      const attempt = store.get(id);
      if (!attempt) return sendJson(res, 404, { ok: false });
      attempt.endsAt = new Date(now() - 60000).toISOString();
      store.put(attempt);
      return sendJson(res, 200, { ok: true, endsAt: attempt.endsAt });
    }

    // --- النماذج الاسترشادية (guidance models) ------------------------------
    if (method === 'GET' && (pathname === '/models' || pathname === '/models/')) {
      return sendHtml(res, 200, render.modelsHub({
        models: modelLibrary.models,
        subjects: modelLibrary.subjects,
        subject: url.searchParams.get('subject') || '',
        opts: { ...opts, basePath: base },
      }));
    }
    if (method === 'GET' && pathname.startsWith('/models/f/')) {
      const id = pathname.slice('/models/f/'.length);
      const model = modelLibrary.models.find((m) => m.id === id);
      if (!model) return sendHtml(res, 404, render.errorPage({ title: 'النموذج مش موجود', message: 'النموذج ده مش موجود في المكتبة.', opts: { ...opts, basePath: base } }));
      return sendHtml(res, 200, render.modelPage({ model, opts: { ...opts, basePath: base } }));
    }
    if (method === 'GET' && pathname.startsWith('/models/file/')) {
      const rest = pathname.slice('/models/file/'.length);
      const slash = rest.lastIndexOf('/');
      const id = slash < 0 ? rest : rest.slice(0, slash);
      const which = slash < 0 ? 'paper' : rest.slice(slash + 1);
      const model = modelLibrary.models.find((m) => m.id === id);
      const rel = model ? (which === 'answers' ? model.answersFile : model.file) : '';
      if (!model || !rel) return sendHtml(res, 404, render.errorPage({ title: 'الملف مش موجود', message: 'الملف ده مش موجود.', opts: { ...opts, basePath: base } }));
      const file = path.resolve(modelLibrary.dir, rel);
      if (!file.startsWith(path.resolve(modelLibrary.dir) + path.sep) || !fs.existsSync(file)) {
        return sendHtml(res, 404, render.errorPage({ title: 'الملف مش موجود', message: 'الملف ده مش موجود.', opts: { ...opts, basePath: base } }));
      }
      const ext = path.extname(file).toLowerCase();
      const body = fs.readFileSync(file);
      const name = `${model.id}${which === 'answers' ? '-answers' : ''}${ext}`;
      res.writeHead(200, {
        'content-type': MIME[ext] || 'application/octet-stream',
        'content-length': body.length,
        'content-disposition': `inline; filename="${encodeURIComponent(name)}"`,
        'cache-control': 'public, max-age=600',
      });
      res.end(body);
      return;
    }

    // --- bank status (used after every deploy to confirm a batch landed) ---
    if (method === 'GET' && pathname === '/api/bank') {
      const all = [...exams.values()];
      const byKind = {};
      const bySubject = {};
      for (const e of all) {
        byKind[e.kind] = (byKind[e.kind] || 0) + 1;
        bySubject[e.subjectSlug] = (bySubject[e.subjectSlug] || 0) + 1;
      }
      return sendJson(res, 200, {
        exams: all.length,
        byKind,
        bySubject,
        models: modelLibrary.models.length,
        modelProblems: modelLibrary.problems,
        problems: exams.problems || [],
        examIds: all.map((e) => e.slug),
      });
    }

    // --- JSON list for lecture-page buttons --------------------------------
    if (method === 'GET' && pathname === '/api/exams') {
      return sendJson(res, 200, {
        exams: [...exams.values()].map((e) => ({
          examId: e.slug,
          kind: e.kind,
          title: e.title,
          subject: e.subject,
          subjectSlug: e.subjectSlug,
          youtubeId: e.lecture.youtubeId,
          youtubeIds: e.lecture.youtubeIds,
          lectureTitle: e.lecture.title,
          unit: e.unit,
          term: e.term,
          questions: e.questions.length,
          marks: e.totalMarks,
          durations: e.durations || [90, 120],
          url: `${base}/e/${encodeURIComponent(e.slug)}`,
        })),
      });
    }

    // --- طابور تصحيح المقالي (أدمن) ---------------------------------------
    if (method === 'GET' && pathname === '/review') {
      const admin = typeof opts.isAdmin === 'function' && !!opts.isAdmin(req);
      if (!admin) return sendHtml(res, 403, render.errorPage({ title: 'مش مسموح', message: 'الصفحة دي للإدارة.', opts: { ...opts, basePath: base } }));
      const pending = store.all()
        .filter((a) => a.submittedAt && a.result && (a.result.essayDetail || []).length && !(a.essayMarks && Object.keys(a.essayMarks).length))
        .sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)));
      return sendHtml(res, 200, render.reviewQueue({ items: pending, exams, opts: { ...opts, basePath: base } }));
    }

    // --- hub ---------------------------------------------------------------
    if (method === 'GET' && (pathname === '/' || pathname === '')) {
      const attempts = store.byUser(uid).concat(store.byUser(userKey)).filter((a, i, arr) => arr.findIndex((b) => b.id === a.id) === i);
      return sendHtml(res, 200, render.hub({
        exams: [...exams.values()],
        attempts,
        subject: url.searchParams.get('subject') || '',
        kind: url.searchParams.get('kind') || '',
        notice: url.searchParams.get('deleted')
          ? 'اتحذفت المحاولة.'
          : url.searchParams.get('from') === 'legacy'
            ? 'بنك الأسئلة القديم فاضي — دي الامتحانات الجاهزة. اختار امتحان من تحت وابدأ.'
            : '',
        opts: { ...opts, basePath: base },
      }));
    }

    // --- landing -----------------------------------------------------------
    let m = pathname.match(/^\/e\/([^/]+)$/);
    if (m && method === 'GET') {
      const exam = examBySlug(m[1]);
      if (!exam) return sendHtml(res, 404, render.errorPage({ title: 'امتحان مش موجود', message: 'الامتحان ده مش موجود في البنك.', opts: { ...opts, basePath: base } }));
      const attempts = store.byUser(uid).filter((a) => a.examId === exam.slug);
      return sendHtml(res, 200, render.landing({ exam, attempts, opts: { ...opts, basePath: base } }));
    }

    // --- start -------------------------------------------------------------
    m = pathname.match(/^\/e\/([^/]+)\/start$/);
    if (m && method === 'POST') {
      const exam = examBySlug(m[1]);
      if (!exam) return sendHtml(res, 404, render.errorPage({ title: 'امتحان مش موجود', message: 'الامتحان ده مش موجود في البنك.', opts: { ...opts, basePath: base } }));
      const body = parseForm(await readBody(req));
      const allowed = exam.durations || [90, 120];
      let minutes = Number(body.minutes);
      if (!allowed.includes(minutes)) minutes = allowed[0];
      const open = store.findOpen(uid, exam.slug);
      if (open) return redirect(res, `${base}/a/${open.id}`);
      const startedAt = new Date(now()).toISOString();
      const attempt = {
        id: 'a_' + crypto.randomBytes(9).toString('hex'),
        examId: exam.slug,
        uid,
        owner: userKey,
        minutes,
        startedAt,
        endsAt: new Date(now() + minutes * 60000).toISOString(),
        submittedAt: null,
        autoSubmitted: false,
        answers: {},
        essayMarks: {},
        result: null,
      };
      const seed = crypto.randomBytes(8).toString('hex');
      attempt.seed = seed;
      attempt.order = seededShuffle(exam.questions.map((q) => q.id), seed);
      attempt.optOrder = {};
      for (const q of exam.questions) {
        if (q.type === 'mcq' && Array.isArray(q.options)) attempt.optOrder[q.id] = seededShuffle(q.options.map((o) => o.key), seed + q.id);
      }
      attempt.variant = ['أ', 'ب', 'ج', 'د'][parseInt(seed.slice(0, 2), 16) % 3];
      store.put(attempt);
      return redirect(res, `${base}/a/${attempt.id}`);
    }

    // --- paper -------------------------------------------------------------
    m = pathname.match(/^\/a\/([^/]+)$/);
    if (m && method === 'GET') {
      const attempt = store.get(m[1]);
      const page = { ...opts, basePath: base };
      if (!attempt) return sendHtml(res, 404, render.errorPage({ title: 'محاولة مش موجودة', message: 'المحاولة دي مش موجودة.', opts: page }));
      if (!owns(attempt)) return sendHtml(res, 403, render.errorPage({ title: 'مش محاولتك', message: 'المحاولة دي مش بتاعة الحساب اللي فاتح الصفحة.', opts: page }));
      const exam = examBySlug(attempt.examId);
      if (!exam) return sendHtml(res, 404, render.errorPage({ title: 'امتحان مش موجود', message: 'بنك الامتحان ده مش موجود.', opts: page }));
      if (attempt.submittedAt) return redirect(res, `${base}/a/${attempt.id}/result`);
      const remaining = remainingSeconds(attempt);
      if (remaining <= 0) {
        finalise(exam, attempt, true);
        return redirect(res, `${base}/a/${attempt.id}/result`);
      }
      return sendHtml(res, 200, render.paper({ exam, attempt, opts: page, remaining }));
    }

    // --- autosave ----------------------------------------------------------
    m = pathname.match(/^\/a\/([^/]+)\/autosave$/);
    if (m && method === 'POST') {
      const attempt = store.get(m[1]);
      if (!attempt || !owns(attempt)) return sendJson(res, 403, { ok: false, error: 'forbidden' });
      if (attempt.submittedAt) return sendJson(res, 409, { ok: false, error: 'submitted' });
      if (remainingSeconds(attempt) <= 0) return sendJson(res, 409, { ok: false, error: 'expired' });
      let payload = {};
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: 'bad json' });
      }
      const incoming = payload.answers && typeof payload.answers === 'object' ? payload.answers : payload;
      const exam = examBySlug(attempt.examId);
      const valid = new Set(exam ? exam.questions.map((q) => q.id) : []);
      for (const [key, value] of Object.entries(incoming)) {
        const qid = key.replace(/^q_/, '');
        if (!valid.size || valid.has(qid)) attempt.answers[qid] = value;
      }
      attempt.lastSeenAt = new Date(now()).toISOString();
      store.put(attempt);
      return sendJson(res, 200, { ok: true, savedAt: attempt.lastSeenAt, answered: Object.keys(attempt.answers).length });
    }

    // --- submit ------------------------------------------------------------
    m = pathname.match(/^\/a\/([^/]+)\/submit$/);
    if (m && method === 'POST') {
      const attempt = store.get(m[1]);
      const page = { ...opts, basePath: base };
      if (!attempt) return sendHtml(res, 404, render.errorPage({ title: 'محاولة مش موجودة', message: 'المحاولة دي مش موجودة.', opts: page }));
      if (!owns(attempt)) return sendHtml(res, 403, render.errorPage({ title: 'مش محاولتك', message: 'المحاولة دي مش بتاعة الحساب اللي فاتح الصفحة.', opts: page }));
      const exam = examBySlug(attempt.examId);
      if (!exam) return sendHtml(res, 404, render.errorPage({ title: 'امتحان مش موجود', message: 'بنك الامتحان ده مش موجود.', opts: page }));
      if (!attempt.submittedAt) {
        const body = parseForm(await readBody(req));
        const expired = remainingSeconds(attempt) <= 0;
        for (const q of exam.questions) {
          const raw = body[`q_${q.id}`];
          if (raw === undefined) continue;
          if (expired && attempt.answers[q.id] !== undefined) continue; // keep last autosaved answer after time is up
          attempt.answers[q.id] = raw;
        }
        finalise(exam, attempt, expired);
      }
      return redirect(res, `${base}/a/${attempt.id}/result`);
    }

    // --- retry the questions that were wrong ------------------------------
    m = pathname.match(/^\/a\/([^/]+)\/retry$/);
    if (m && method === 'POST') {
      const prev = store.get(m[1]);
      const page = { ...opts, basePath: base };
      if (!prev) return sendHtml(res, 404, render.errorPage({ title: 'محاولة مش موجودة', message: 'المحاولة دي مش موجودة.', opts: page }));
      if (!owns(prev)) return sendHtml(res, 403, render.errorPage({ title: 'مش محاولتك', message: 'المحاولة دي مش بتاعة الحساب اللي فاتح الصفحة.', opts: page }));
      const exam = examBySlug(prev.examId);
      if (!exam) return sendHtml(res, 404, render.errorPage({ title: 'امتحان مش موجود', message: 'بنك الامتحان ده مش موجود.', opts: page }));
      if (!prev.submittedAt) return redirect(res, `${base}/a/${prev.id}`);
      const wrong = ((prev.result && prev.result.mcqDetail) || []).filter((d) => !d.correct).map((d) => d.id);
      if (!wrong.length) return redirect(res, `${base}/a/${prev.id}/result`);
      const minutes = Math.max(5, Math.min(Number(prev.minutes) || 20, Math.ceil(wrong.length * 1.5)));
      const seed = crypto.randomBytes(8).toString('hex');
      const attempt = {
        id: 'a_' + crypto.randomBytes(9).toString('hex'),
        examId: exam.slug,
        uid,
        owner: userKey,
        minutes,
        startedAt: new Date(now()).toISOString(),
        endsAt: new Date(now() + minutes * 60000).toISOString(),
        submittedAt: null,
        autoSubmitted: false,
        answers: {},
        essayMarks: {},
        result: null,
        mode: 'retry',
        parentAttempt: prev.id,
        subset: wrong,
        seed,
        order: seededShuffle(wrong, seed),
        optOrder: {},
      };
      for (const q of exam.questions) {
        if (attempt.subset.includes(q.id) && q.type === 'mcq' && Array.isArray(q.options)) {
          attempt.optOrder[q.id] = seededShuffle(q.options.map((o) => o.key), seed + q.id);
        }
      }
      attempt.variant = ['أ', 'ب', 'ج', 'د'][parseInt(seed.slice(0, 2), 16) % 3];
      store.put(attempt);
      return redirect(res, `${base}/a/${attempt.id}`);
    }

    // --- delete an attempt (owner, or an admin) ----------------------------
    m = pathname.match(/^\/a\/([^/]+)\/delete$/);
    if (m && method === 'POST') {
      const attempt = store.get(m[1]);
      const page = { ...opts, basePath: base };
      if (!attempt) return redirect(res, `${base}/`);
      const isOwner = owns(attempt);
      const isAdmin = typeof opts.isAdmin === 'function' && !!opts.isAdmin(req);
      if (!isOwner && !isAdmin) {
        return sendHtml(res, 403, render.errorPage({ title: 'مش محاولتك', message: 'المحاولة دي مش بتاعة الحساب اللي فاتح الصفحة.', opts: page }));
      }
      store.remove(attempt.id);
      return redirect(res, `${base}/?deleted=1`);
    }

    // --- result ------------------------------------------------------------
    m = pathname.match(/^\/a\/([^/]+)\/result$/);
    if (m && method === 'GET') {
      const attempt = store.get(m[1]);
      const page = { ...opts, basePath: base };
      const adminView = typeof opts.isAdmin === 'function' && !!opts.isAdmin(req);
      if (!attempt) return sendHtml(res, 404, render.errorPage({ title: 'محاولة مش موجودة', message: 'المحاولة دي مش موجودة.', opts: page }));
      if (!owns(attempt) && !adminView) return sendHtml(res, 403, render.errorPage({ title: 'مش محاولتك', message: 'المحاولة دي مش بتاعة الحساب اللي فاتح الصفحة.', opts: page }));
      const exam = examBySlug(attempt.examId);
      if (!exam) return sendHtml(res, 404, render.errorPage({ title: 'امتحان مش موجود', message: 'بنك الامتحان ده مش موجود.', opts: page }));
      if (!attempt.submittedAt) return redirect(res, `${base}/a/${attempt.id}`);
      return sendHtml(res, 200, render.result({ exam, attempt, opts: { ...page, reviewer: adminView && !owns(attempt) } }));
    }

    // --- essay mark adjust -------------------------------------------------
    m = pathname.match(/^\/a\/([^/]+)\/essay$/);
    if (m && method === 'POST') {
      const attempt = store.get(m[1]);
      const page = { ...opts, basePath: base };
      const adminEssay = typeof opts.isAdmin === 'function' && !!opts.isAdmin(req);
      if (!attempt || (!owns(attempt) && !adminEssay)) return sendHtml(res, 403, render.errorPage({ title: 'مش محاولتك', message: 'المحاولة دي مش بتاعة الحساب اللي فاتح الصفحة.', opts: page }));
      const exam = examBySlug(attempt.examId);
      if (!exam) return sendHtml(res, 404, render.errorPage({ title: 'امتحان مش موجود', message: 'بنك الامتحان ده مش موجود.', opts: page }));
      if (!attempt.submittedAt) return redirect(res, `${base}/a/${attempt.id}`);
      const body = parseForm(await readBody(req));
      const question = exam.questions.find((q) => q.id === body.qid && q.type === 'essay');
      if (question) {
        const max = Number(question.marks || 0);
        let mark = Number(body.mark);
        if (Number.isFinite(mark)) {
          mark = Math.max(0, Math.min(max, Math.round(mark * 2) / 2));
          attempt.essayMarks = attempt.essayMarks || {};
          attempt.essayMarks[question.id] = mark;
          attempt.result = gradeAttempt(exam, attempt);
          store.put(attempt);
        }
      }
      return redirect(res, `${base}/a/${attempt.id}/result`);
    }

    // --- answer-key PDF (locked until submitted) ---------------------------
    m = pathname.match(/^\/a\/([^/]+)\/answer-key\.pdf$/);
    if (m && method === 'GET') {
      const attempt = store.get(m[1]);
      const page = { ...opts, basePath: base };
      if (!attempt) return sendHtml(res, 404, render.errorPage({ title: 'محاولة مش موجودة', message: 'المحاولة دي مش موجودة.', opts: page }));
      if (!owns(attempt)) return sendHtml(res, 403, render.errorPage({ title: 'مش محاولتك', message: 'المحاولة دي مش بتاعة الحساب اللي فاتح الصفحة.', opts: page }));
      const exam = examBySlug(attempt.examId);
      if (!exam) return sendHtml(res, 404, render.errorPage({ title: 'امتحان مش موجود', message: 'بنك الامتحان ده مش موجود.', opts: page }));
      if (!attempt.submittedAt) return sendHtml(res, 403, render.locked({ exam, attempt, opts: page }));
      if (!exam.answerKeyPdf) return sendHtml(res, 404, render.errorPage({ title: 'مفيش PDF', message: 'الامتحان ده مالوش ملف PDF.', opts: page }));
      const body = fs.readFileSync(exam.answerKeyPdf);
      res.writeHead(200, {
        'content-type': 'application/pdf',
        'content-length': body.length,
        'content-disposition': `inline; filename="answer-key-${encodeURIComponent(exam.slug)}.pdf"`,
        'cache-control': 'no-store',
      });
      res.end(body);
      return;
    }

    // --- answer key (locked until submitted) -------------------------------
    m = pathname.match(/^\/a\/([^/]+)\/answers$/);
    if (m && method === 'GET') {
      const attempt = store.get(m[1]);
      const page = { ...opts, basePath: base };
      if (!attempt) return sendHtml(res, 404, render.errorPage({ title: 'محاولة مش موجودة', message: 'المحاولة دي مش موجودة.', opts: page }));
      if (!owns(attempt)) return sendHtml(res, 403, render.errorPage({ title: 'مش محاولتك', message: 'المحاولة دي مش بتاعة الحساب اللي فاتح الصفحة.', opts: page }));
      const exam = examBySlug(attempt.examId);
      if (!exam) return sendHtml(res, 404, render.errorPage({ title: 'امتحان مش موجود', message: 'بنك الامتحان ده مش موجود.', opts: page }));
      if (!attempt.submittedAt) return sendHtml(res, 403, render.locked({ exam, attempt, opts: page }));
      return sendHtml(res, 200, render.answers({ exam, attempt, opts: page }));
    }

    return sendHtml(res, 404, render.errorPage({ title: 'مش موجود', message: 'الصفحة مش موجودة.', opts: { ...opts, basePath: base } }));
  }

  const lectureExams = function lectureExams(req, res, next) {
    handle(req, res).catch((err) => {
      console.error('[lecture-exams]', err);
      try {
        if (typeof next === 'function') return next(err);
        sendHtml(res, 500, render.errorPage({ title: 'خطأ', message: 'حصل خطأ غير متوقع.', opts: { ...opts, basePath: base } }));
      } catch (inner) {
        try { res.writeHead(500); res.end('error'); } catch (e) { /* connection already gone */ }
      }
    });
  };

  // Helpers for the rest of the site (lecture pages, subject pages, sitemap).
  lectureExams.exams = () => [...exams.values()];
  lectureExams.examById = (id) => exams.get(id) || null;
  // Exact lecture-video match first: when a lesson has one exam per teacher, the
  // lecture page must open that teacher's copy, not whichever copy came first.
  lectureExams.forYoutube = (youtubeId) => {
    const id = String(youtubeId || '').trim();
    if (!id) return null;
    const all = [...exams.values()];
    return all.find((e) => e.lecture.youtubeId === id)
      || all.find((e) => e.lecture.youtubeIds.includes(id))
      || null;
  };
  lectureExams.examsForYoutube = (youtubeId) => {
    const id = String(youtubeId || '').trim();
    return id ? [...exams.values()].filter((e) => e.lecture.youtubeIds.includes(id)) : [];
  };
  lectureExams.examsForSubject = (slug) => [...exams.values()].filter((e) => e.subjectSlug === slug);
  lectureExams.models = () => modelLibrary.models;
  lectureExams.modelsForSubject = (slug) => modelLibrary.models.filter((m) => m.subjectSlug === slug);
  lectureExams.modelUrl = (id) => `${base}/models/f/${encodeURIComponent(id)}`;
  lectureExams.store = store;
  lectureExams.urlFor = (examId) => `${base}/e/${encodeURIComponent(examId)}`;

  return lectureExams;
}

module.exports = createLectureExams;
module.exports.createLectureExams = createLectureExams;
module.exports.DEFAULTS = DEFAULTS;
