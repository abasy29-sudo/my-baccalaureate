'use strict';
/* Nexora — المساعد الدراسي. كل الاتصال بموديل Gemini من السيرفر، المفتاح ما بيخرجش للمتصفح. */
const { config } = require('./config');
const { db, now } = require('./db');

const DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/* Several keys, each from its own Google project, so one project's daily cap is not the site's cap. */
function geminiKeys() {
  return [config.aiApiKey, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3, process.env.GEMINIAPIKEY]
    .map((k) => String(k || '').trim())
    .filter(Boolean)
    .filter((k, i, all) => all.indexOf(k) === i);
}
const MODEL_CHAIN = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.0-flash'];
let workingModel = '';

function models() {
  const configured = String(config.aiModel || '').trim();
  const list = configured ? [configured, ...MODEL_CHAIN] : MODEL_CHAIN.slice();
  return [...new Set(list.filter(Boolean))];
}

function baseUrl() {
  return String(config.aiBaseUrl || DEFAULT_BASE).replace(/\/+$/, '');
}

/* ── what the site actually holds, so answers stay inside the curriculum ── */
function curriculumContext() {
  const lines = [];
  try {
    const subjects = db.prepare('SELECT id, name_ar FROM subjects ORDER BY sort, id').all();
    for (const s of subjects) {
      let chapters = [];
      try {
        chapters = db.prepare("SELECT chapter, COUNT(*) AS n FROM lectures WHERE subject_id = ? AND hidden = 0 AND chapter IS NOT NULL AND chapter <> '' GROUP BY chapter ORDER BY chapter LIMIT 8").all(s.id);
      } catch (e) { chapters = []; }
      if (chapters.length) {
        lines.push(`- ${s.name_ar}: ${chapters.map((c) => `${c.chapter} (${c.n} محاضرة)`).join(' · ')}`);
      } else {
        lines.push(`- ${s.name_ar}`);
      }
    }
  } catch (e) { /* empty database */ }
  let teachers = [];
  try { teachers = db.prepare('SELECT name FROM teachers ORDER BY id LIMIT 12').all().map((t) => t.name); } catch (e) { teachers = []; }
  const head = 'المواد المتاحة على الموقع وطريقة تقسيمها:';
  return `${head}\n${lines.join('\n') || '- (لسه مفيش مواد)'}${teachers.length ? `\nالمدرسون المتاحون: ${teachers.join('، ')}` : ''}`;
}

function systemPrompt() {
  return [
    'أنت «Nexora»، مساعد دراسي جوه موقع My Bac 2027 لطلاب تانية بكالوريا (ثانية ثانوي) في مصر.',
    'اتكلم بالعامية المصرية البسيطة وبإيجاز. اشرح خطوة بخطوة، ولو المسألة حسابية اكتب الخطوات بالأرقام.',
    'التزم بمنهج البكالوريا المصري. لو السؤال بعيد عن المنهج قول كده في سطر وجاوب بإيجاز.',
    'استخدم وحدات SI واكتب الوحدة في الناتج. متخترعش مصادر أو أرقام صفحات، ولو مش متأكد قول إنك مش متأكد.',
    'خلي الرد أقل من ٢٠٠ كلمة إلا لو الطالب طلب تفصيل أكتر. مفيش ماركداون معقد: نص عادي وقوايم بسيطة.',
    curriculumContext(),
  ].join('\n');
}


/* ── Groq as the second provider: same prompt, same shape, used when Gemini is out of quota ── */
const GROQ_BASE = (process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
const GROQ_MODEL = (process.env.GROQ_MODEL || 'openai/gpt-oss-120b').trim();
function groqKeys() {
  /* Railway stores the name exactly as typed; accept GROQAPIKEY too so a missing underscore is not fatal.
     A pasted curl command can end up in the variable instead of the bare key: pull out the gsk_ token. */
  return [process.env.GROQ_API_KEY, process.env.GROQ_API_KEY_2, process.env.GROQAPIKEY, process.env.GROQAPIKEY2]
    .map((k) => {
      const raw = String(k || '').trim();
      const m = raw.match(/gsk_[A-Za-z0-9]{20,}/);
      return m ? m[0] : raw;
    })
    .filter(Boolean)
    .filter((k, i, all) => all.indexOf(k) === i);
}
function groqKey() { return groqKeys()[0] || ''; }

async function callGroq({ system, messages, maxTokens = 900, jsonMode = false, temperature = 0.6 }) {
  const keys = groqKeys();
  if (!keys.length) throw Object.assign(new Error('no groq key'), { status: 501, provider: 'groq' });
  let lastGroqErr = null;
  for (const key of keys) {
  try {
    return await callGroqOnce({ key, system, messages, maxTokens, jsonMode, temperature });
  } catch (e) {
    lastGroqErr = e;
    if (e && e.status === 429) continue;
    throw e;
  }
  }
  throw lastGroqErr || Object.assign(new Error('groq failed'), { status: 502, provider: 'groq' });
}

async function callGroqOnce({ key, system, messages, maxTokens = 900, jsonMode = false, temperature = 0.6 }) {
  const body = {
    model: GROQ_MODEL,
    messages: [
      ...(system ? [{ role: 'system', content: system }] : []),
      ...messages.map((m) => ({ role: m.role === 'assistant' || m.role === 'model' ? 'assistant' : 'user', content: String(m.content || '') })),
    ],
    temperature,
    max_tokens: maxTokens,
    ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
  };
  const res = await fetch(`${GROQ_BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (data && data.error && data.error.message) || `HTTP ${res.status}`;
    throw Object.assign(new Error(msg), { status: res.status, provider: 'groq' });
  }
  const text = String((data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '').trim();
  if (!text) throw Object.assign(new Error('empty reply'), { status: 502, provider: 'groq' });
  return { text, model: GROQ_MODEL, provider: 'groq' };
}


/* ── GitHub Models: the third provider, OpenAI-compatible, key stays on the server ── */
const GH_BASE = (process.env.GITHUB_MODELS_BASE || 'https://models.github.ai/inference').replace(/\/+$/, '');
const GH_MODEL = (process.env.GITHUB_MODELS_MODEL || 'openai/gpt-4.1-mini').trim();
function githubKey() { return String(process.env.GITHUB_TOKEN || '').trim(); }

async function callGithub({ system, messages, maxTokens = 900, jsonMode = false, temperature = 0.6 }) {
  const key = githubKey();
  if (!key) throw Object.assign(new Error('no github token'), { status: 501, provider: 'github' });
  const body = {
    model: GH_MODEL,
    messages: [
      ...(system ? [{ role: 'system', content: system }] : []),
      ...messages.map((m) => ({ role: m.role === 'assistant' || m.role === 'model' ? 'assistant' : 'user', content: String(m.content || '') })),
    ],
    temperature,
    max_tokens: maxTokens,
    ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
  };
  const res = await fetch(`${GH_BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  });
  const raw = await res.text().catch(() => '');
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch (e) { data = null; }
  if (!res.ok || !data) {
    console.error('github response', res.status, res.headers.get('content-type'), raw.slice(0, 300));
    const msg = (data && data.error && data.error.message) || `HTTP ${res.status}`;
    throw Object.assign(new Error(msg), { status: res.ok ? 502 : res.status, provider: 'github' });
  }
  const text = String((data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '').trim();
  if (!text) {
    console.error('github empty body', JSON.stringify(data).slice(0, 400));
    throw Object.assign(new Error('empty reply'), { status: 502, provider: 'github' });
  }
  return { text, model: GH_MODEL, provider: 'github' };
}

/* ── the model call ───────────────────────────────────────────────── */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callGemini({ system, messages, maxTokens = 900, jsonMode = false, temperature = 0.6 }) {
  /* Gemini is optional now: with no Gemini key the call goes straight to Groq / GitHub Models */
  if (!geminiKeys().length && !groqKey() && !githubKey()) {
    const err = new Error('no key');
    err.code = 'NO_KEY';
    throw err;
  }
  const contents = messages.map((m) => ({
    role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
    parts: [{ text: String(m.content || '') }],
  }));
  const body = {
    contents,
    generationConfig: {
      temperature,
      maxOutputTokens: maxTokens,
      ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
    },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };

  const chain = workingModel ? [workingModel, ...models().filter((m) => m !== workingModel)] : models();
  let lastErr = null;
  let quotaErr = null;
  const keys = geminiKeys();
  /* a busy model (503) or a per-model quota (429) is worth one short wait and then the next model */
  const RETRYABLE = (status) => status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
  for (const key of keys) {
  for (const model of chain) {
    const url = `${baseUrl()}/models/${encodeURIComponent(model)}:generateContent`;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(60000),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          const msg = (data && data.error && data.error.message) || `HTTP ${res.status}`;
          lastErr = Object.assign(new Error(msg), { status: res.status, model });
          if (res.status === 429) quotaErr = lastErr;
          if (res.status === 404 || /not found|not supported|not available/i.test(msg)) break;
          if (res.status === 429) break;
          if (RETRYABLE(res.status) && attempt < 2) { await sleep(700 + attempt * 900); continue; }
          if (RETRYABLE(res.status)) break;
          throw lastErr;
        }
        const parts = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
        const text = parts.map((p) => p.text || '').join('').trim();
        if (!text) {
          lastErr = Object.assign(new Error('empty reply'), { status: 502, model });
          if (attempt < 2) { await sleep(700); continue; }
          break;
        }
        workingModel = model;
        return { text, model };
      } catch (err) {
        lastErr = err;
        if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
          lastErr = Object.assign(new Error('timeout'), { status: 504, model });
          if (attempt < 2) { await sleep(600); continue; }
          break;
        }
        if (err && RETRYABLE(err.status) && attempt < 2) { await sleep(900 + attempt * 1400); continue; }
        if (err && (RETRYABLE(err.status) || err.status === 404)) break;
        throw err;
      }
    }
  }
  }

  /* Gemini said no (quota, busy or missing) — answer through Groq instead, same prompt, same shape */
  if (groqKey()) {
    try {
      return await callGroq({ system, messages, maxTokens, jsonMode, temperature });
    } catch (groqErr) {
      console.error('groq fallback failed', groqErr && groqErr.status, groqErr && groqErr.message);
      if (groqErr && groqErr.status === 429) quotaErr = groqErr;
    }
  }
  if (githubKey()) {
    try {
      return await callGithub({ system, messages, maxTokens, jsonMode, temperature });
    } catch (ghErr) {
      console.error('github models fallback failed', ghErr && ghErr.status, ghErr && ghErr.message);
      if (ghErr && ghErr.status === 429) quotaErr = ghErr;
    }
  }
  if (quotaErr) throw quotaErr;
  throw lastErr || Object.assign(new Error('no model'), { status: 502 });
}

/* ── chat history ─────────────────────────────────────────────────── */
function history(userId, limit = 12) {
  const rows = db.prepare('SELECT role, content, image_path, created_at FROM ai_messages WHERE user_id = ? ORDER BY id DESC LIMIT ?').all(userId, limit);
  return rows.reverse();
}
function remember(userId, role, content, imagePath) {
  /* diagnostics call ask(0): there is no such user, so the row would fail the foreign key. Skip it. */
  try {
    db.prepare('INSERT INTO ai_messages(user_id, role, content, image_path, created_at) VALUES(?,?,?,?,?)').run(userId, role, String(content).slice(0, 8000), String(imagePath || ''), now());
  } catch (e) {
    if (!/FOREIGN KEY/i.test(String(e && e.message))) throw e;
  }
}
function clearHistory(userId) {
  db.prepare('DELETE FROM ai_messages WHERE user_id = ?').run(userId);
}

/* ── the two things the student can do ────────────────────────────── */
async function ask(userId, message) {
  const prior = history(userId, 8);
  const messages = prior.concat([{ role: 'user', content: message }]).map((m) => ({ role: m.role, content: m.content }));
  const { text } = await callGemini({ system: systemPrompt(), messages });
  remember(userId, 'user', message);
  remember(userId, 'assistant', text);
  return text;
}

async function checkAnswer(userId, { question, answer, correct }) {
  const prompt = [
    `السؤال: ${question}`,
    `إجابة الطالب: ${answer}`,
    correct ? `الإجابة الصح المعروفة: ${correct}` : '',
    'قيّم إجابة الطالب. لو الإجابة ناقصة أو فيها خطأ اعتبرها غلط.',
    'رجّع JSON بس بالشكل ده من غير أي كلام تاني:',
    '{"correct": true أو false, "correct_answer": "الإجابة الصح في سطرين", "explanation": "ليه، وإيه اللي ناقص في إجابة الطالب — بالعامية وبإيجاز"}',
  ].filter(Boolean).join('\n');

  const { text } = await callGemini({
    system: systemPrompt(),
    messages: [{ role: 'user', content: prompt }],
    jsonMode: true,
    maxTokens: 600,
    temperature: 0.2,
  });

  let verdict = null;
  try {
    const clean = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    verdict = JSON.parse(clean);
  } catch (e) {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) { try { verdict = JSON.parse(m[0]); } catch (e2) { verdict = null; } }
  }
  if (!verdict || typeof verdict.correct !== 'boolean') {
    verdict = { correct: false, correct_answer: correct || '', explanation: text.slice(0, 600) };
  }
  const correctAnswer = String(verdict.correct_answer || correct || '').slice(0, 2000);
  const explanation = String(verdict.explanation || '').slice(0, 2000);

  if (!verdict.correct) {
    const stamp = now();
    const existing = db.prepare('SELECT id FROM mistakes WHERE user_id = ? AND prompt = ?').get(userId, String(question).slice(0, 2000));
    if (existing) {
      db.prepare('UPDATE mistakes SET given = ?, correct = ?, explanation = ?, times = times + 1, last_at = ? WHERE id = ?')
        .run(String(answer).slice(0, 2000), correctAnswer, explanation, stamp, existing.id);
    } else {
      db.prepare('INSERT INTO mistakes(user_id, question_id, subject_id, lesson_id, prompt, type, options, given, correct, explanation, times, first_at, last_at) VALUES(?,?,?,?,?,?,?,?,?,?,1,?,?)')
        .run(userId, null, null, null, String(question).slice(0, 2000), 'essay', '', String(answer).slice(0, 2000), correctAnswer, explanation, stamp, stamp);
    }
  }
  remember(userId, 'user', `صحّح إجابتي — ${String(question).slice(0, 300)}`);
  remember(userId, 'assistant', `${verdict.correct ? 'إجابتك صح.' : 'إجابتك مش مظبوطة.'} ${explanation}`.slice(0, 4000));
  return { correct: verdict.correct, correct_answer: correctAnswer, explanation, saved: !verdict.correct };
}


/* ── live voice: the browser gets a short-lived token, never the real key ── */
const LIVE_MODEL = process.env.LIVE_MODEL || 'gemini-live-1';

function liveBase() {
  const v = String(process.env.LIVE_API_VERSION || 'v1beta').trim();
  const b = baseUrl();
  return /\/v1(beta|alpha)$/.test(b) ? b.replace(/\/v1(beta|alpha)$/, '/' + v) : b;
}

async function liveSession() {
  const liveKey = geminiKeys()[0] || config.aiApiKey;
  if (!liveKey) {
    const err = new Error('no key');
    err.code = 'NO_KEY';
    throw err;
  }
  const now = Date.now();
  const body = {
    uses: 1,
    expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
    newSessionExpireTime: new Date(now + 3 * 60 * 1000).toISOString(),
    bidiGenerateContentSetup: {
      model: `models/${LIVE_MODEL}`,
      generationConfig: { responseModalities: ['AUDIO'] },
    },
  };
  const res = await fetch(`${liveBase()}/auth_tokens?key=${encodeURIComponent(config.aiApiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': liveKey },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (data && data.error && data.error.message) || `HTTP ${res.status}`;
    throw Object.assign(new Error(msg), { status: res.status });
  }
  const name = String((data && (data.name || data.token)) || '');
  if (!name) throw Object.assign(new Error('no token'), { status: 502 });
  const token = name.replace(/^authTokens\//, '');
  return {
    token,
    model: LIVE_MODEL,
    expiresAt: body.expireTime,
    wsUrl: `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?access_token=${encodeURIComponent(token)}`,
  };
}


/* The image models only understand English, so an Arabic request is turned into a clean English prompt first. */
async function freeTranslate(text) {
  try {
    const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=ar&tl=en&dt=t&q=' + encodeURIComponent(String(text).slice(0, 400));
    const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) return '';
    const data = await res.json().catch(() => null);
    if (!Array.isArray(data) || !Array.isArray(data[0])) return '';
    return data[0].map((part) => (part && part[0]) || '').join('').trim();
  } catch (e) {
    return '';
  }
}

async function imagePrompt(arabicText) {
  const text = String(arabicText || '').trim();
  if (!/[\u0600-\u06FF]/.test(text)) return text;
  try {
    const { text: out } = await callGemini({
      system: [
        'You turn an Arabic request into ONE precise English image prompt for a school illustration.',
        'Rules:',
        '- English only, one line, at most 45 words, no quotes, no explanation.',
        '- Start with the kind of image: "textbook diagram", "flat vector illustration", "labelled sketch".',
        '- Name the concrete objects and how they are arranged.',
        '- Always end with: clean white background, educational style, no people, no text, no letters.',
        '- Never put a person, a face or a portrait in the image unless the request explicitly asks for a person.',
        '- If the request is not something that can be drawn (a question, a greeting, something too vague), answer with exactly: UNCLEAR',
      ].join('\n'),
      messages: [{ role: 'user', content: text }],
      maxTokens: 140,
      temperature: 0.2,
    });
    const clean = out.replace(/^["'\s]+|["'\s]+$/g, '').split('\n')[0].trim().slice(0, 320);
    if (/^UNCLEAR\b/i.test(clean) || !clean) { const e = new Error('unclear'); e.raw = clean || '(empty)'; throw e; }
    return clean;
  } catch (e) {
    /* the model may be out of quota; a plain translation still gets the picture made */
    const plain = await freeTranslate(text);
    if (plain) return plain + ', clean white background, educational style, no people, no text';
    if (e && (e.status === 429 || e.status === 503)) throw e;
    const err = new Error('translate failed: ' + (e && e.message));
    err.raw = 'error: ' + (e && e.message);
    throw err;
  }
}

module.exports = { callGemini, callGroq, GROQ_MODEL, systemPrompt, curriculumContext, history, remember, clearHistory, ask, checkAnswer, models, baseUrl, liveSession, LIVE_MODEL, imagePrompt, isConfigured: () => Boolean(geminiKeys().length || groqKey() || githubKey()), geminiKeys, groqKeys, githubKey, callGithub, GH_MODEL, hasGroq: () => Boolean(groqKey()) };
