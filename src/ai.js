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
  return require('./bacai-prompt').systemPrompt(curriculumContext());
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

/* ── OpenRouter: مزود إضافي بموديلات متعددة وتبديل تلقائي ─────────── */
const OR_BASE = (process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
function openrouterKey() {
  const env = String(process.env.OPENROUTER_API_KEY || '').trim();
  if (env) return env;
  try {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'ai_openrouter_key'").get();
    return row && row.value ? String(row.value).trim() : '';
  } catch (e) { return ''; }
}
function saveOpenrouterKey(key) {
  const k = String(key || '').trim();
  if (!k) return false;
  try {
    db.prepare("INSERT INTO settings(key, value) VALUES('ai_openrouter_key', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(k);
    return true;
  } catch (e) { return false; }
}
/* آخر ٤ حروف بس — المفتاح نفسه مايترجعش للواجهة أبدًا */
function maskedOpenrouterKey() {
  const k = openrouterKey();
  if (!k) return '';
  return '••••' + k.slice(-4);
}
function keySource() {
  return String(process.env.OPENROUTER_API_KEY || '').trim() ? 'env' : (maskedOpenrouterKey() ? 'settings' : 'none');
}
function openrouterModels() {
  const raw = String(process.env.OPENROUTER_MODELS || '').split(',').map((x) => x.trim()).filter(Boolean);
  return raw.length ? raw : ['google/gemini-2.5-flash', 'openai/gpt-4o-mini', 'anthropic/claude-3.5-haiku'];
}
function chosenOpenrouterModel() {
  try {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'ai_openrouter_model'").get();
    return row && row.value ? String(row.value) : '';
  } catch (e) { return ''; }
}
function setChosenOpenrouterModel(model) {
  const m = String(model || '').trim();
  if (!m) return false;
  try {
    db.prepare("INSERT INTO settings(key, value) VALUES('ai_openrouter_model', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(m);
    return true;
  } catch (e) { return false; }
}

/* ── Cloudflare Workers AI + SambaNova: مزودين OpenAI-compatible ──────
   نفس شكل الرسائل والرد، والمفاتيح بتتقرأ من متغيرات البيئة أو من جدول
   settings (زي OpenRouter)، وبتتعرض آخر ٤ حروف بس. */
function settingGet(key) {
  try {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row && row.value ? String(row.value).trim() : '';
  } catch (e) { return ''; }
}
function settingSet(key, value) {
  const v = String(value || '').trim();
  if (!v) return false;
  try {
    db.prepare("INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, v);
    return true;
  } catch (e) { return false; }
}
function maskKey(k) {
  const v = String(k || '');
  return v ? '••••' + v.slice(-4) : '';
}

/* Cloudflare Workers AI */
const cfAccount = () => String(process.env.CLOUDFLARE_ACCOUNT_ID || settingGet('ai_cf_account') || '').trim();
const cfToken = () => String(process.env.CLOUDFLARE_API_TOKEN || settingGet('ai_cf_token') || '').trim();
const cfModel = () => String(process.env.CLOUDFLARE_MODEL || settingGet('ai_cf_model') || '@cf/meta/llama-3.1-8b-instruct').trim();
function cfConfigured() { return Boolean(cfAccount() && cfToken()); }
function saveCloudflare({ account, token, model } = {}) {
  let ok = false;
  if (account) ok = settingSet('ai_cf_account', account) || ok;
  if (token) ok = settingSet('ai_cf_token', token) || ok;
  if (model) ok = settingSet('ai_cf_model', model) || ok;
  return ok;
}
function cfStatus() {
  return {
    provider: 'cloudflare',
    configured: cfConfigured(),
    account: cfAccount() ? cfAccount().slice(0, 6) + '…' : '',
    accountSource: String(process.env.CLOUDFLARE_ACCOUNT_ID || '').trim() ? 'env' : (settingGet('ai_cf_account') ? 'settings' : 'none'),
    token: maskKey(cfToken()),
    tokenSource: String(process.env.CLOUDFLARE_API_TOKEN || '').trim() ? 'env' : (settingGet('ai_cf_token') ? 'settings' : 'none'),
    model: cfModel(),
  };
}

/* SambaNova */
const SAMBA_BASE = (process.env.SAMBANOVA_BASE_URL || 'https://api.sambanova.ai/v1').replace(/\/+$/, '');
const sambaKey = () => String(process.env.SAMBANOVA_API_KEY || settingGet('ai_samba_key') || '').trim();
const sambaModel = () => String(process.env.SAMBANOVA_MODEL || settingGet('ai_samba_model') || 'Meta-Llama-3.3-70B-Instruct').trim();
function sambaConfigured() { return Boolean(sambaKey()); }
function saveSamba({ token, model } = {}) {
  let ok = false;
  if (token) ok = settingSet('ai_samba_key', token) || ok;
  if (model) ok = settingSet('ai_samba_model', model) || ok;
  return ok;
}
function sambaStatus() {
  return {
    provider: 'sambanova',
    configured: sambaConfigured(),
    token: maskKey(sambaKey()),
    tokenSource: String(process.env.SAMBANOVA_API_KEY || '').trim() ? 'env' : (settingGet('ai_samba_key') ? 'settings' : 'none'),
    model: sambaModel(),
  };
}

/* نداء واحد لأي مزود OpenAI-compatible (Cloudflare / SambaNova) */
async function callCompatible({ base, key, model, provider, system, messages, maxTokens = 900, temperature = 0.6, jsonMode = false }) {
  if (!key) {
    const err = new Error('no ' + provider + ' key');
    err.status = 501; err.provider = provider;
    throw err;
  }
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [
        ...(system ? [{ role: 'system', content: String(system) }] : []),
        ...messages.map((m) => ({ role: m.role === 'assistant' || m.role === 'model' ? 'assistant' : 'user', content: String(m.content || '') })),
      ],
      max_tokens: maxTokens,
      temperature,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
    }),
  });
  if (!res.ok) {
    let msg = provider + ' ' + res.status;
    try { const j = await res.json(); msg = (j && j.error && (j.error.message || j.error)) || msg; } catch (e) { /* ignore */ }
    throw Object.assign(new Error(msg), { status: res.status, provider });
  }
  const j = await res.json();
  const text = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
  if (!text) throw Object.assign(new Error('empty reply'), { status: 502, provider });
  return { text, model, provider };
}

async function callCloudflare(opts) {
  if (!cfConfigured()) {
    const err = new Error('no cloudflare credentials');
    err.status = 501; err.provider = 'cloudflare';
    throw err;
  }
  return callCompatible({
    base: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfAccount())}/ai/v1`,
    key: cfToken(), model: cfModel(), provider: 'cloudflare', ...opts,
  });
}

async function callSamba(opts) {
  return callCompatible({ base: SAMBA_BASE, key: sambaKey(), model: sambaModel(), provider: 'sambanova', ...opts });
}

/* جدول حالة كل المزودين — بتستخدمه صفحة الإدارة */
function providersStatus() {
  return [
    { provider: 'gemini', configured: Boolean(geminiKeys().length), token: maskKey(geminiKeys()[0] || ''), tokenSource: geminiKeys().length ? 'env' : 'none', model: (models()[0] || '') },
    { provider: 'groq', configured: Boolean(groqKey()), token: maskKey(groqKey()), tokenSource: groqKey() ? 'env' : 'none', model: GROQ_MODEL },
    { provider: 'github', configured: Boolean(githubKey()), token: maskKey(githubKey()), tokenSource: githubKey() ? 'env' : 'none', model: GH_MODEL },
    { provider: 'openrouter', configured: Boolean(openrouterKey()), token: maskedOpenrouterKey(), tokenSource: keySource(), model: chosenOpenrouterModel() || openrouterModels()[0] },
    cfStatus(),
    sambaStatus(),
  ];
}

/* بيرجع { text, model, provider, switchedFrom } — switchedFrom بيتحط لو الموديل المختار فشل وبدّلنا */
async function callOpenRouter({ system, messages, maxTokens = 900, temperature = 0.6, jsonMode = false }) {
  const key = openrouterKey();
  if (!key) { const err = new Error('no openrouter key'); err.code = 'NO_KEY'; throw err; }
  const preferred = chosenOpenrouterModel();
  const chain = preferred ? [preferred, ...openrouterModels().filter((m) => m !== preferred)] : openrouterModels();
  let lastErr = null;
  for (const model of chain) {
    try {
      const res = await fetch(`${OR_BASE}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
          'HTTP-Referer': process.env.OPENROUTER_REFERER || '',
          'X-Title': process.env.OPENROUTER_TITLE || 'Bac Zone 2027',
        },
        body: JSON.stringify({
          model,
          messages: [
            ...(system ? [{ role: 'system', content: String(system) }] : []),
            ...messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '') })),
          ],
          max_tokens: maxTokens,
          temperature,
          ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
        }),
      });
      if (!res.ok) {
        /* 429 خلص الحد، 402 خلص الرصيد، 401/403 مفتاح غلط — كلهم معناهم جرّب اللي بعده */
        lastErr = Object.assign(new Error('openrouter ' + res.status), { status: res.status, model });
        continue;
      }
      const j = await res.json();
      const text = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
      if (!text) { lastErr = Object.assign(new Error('empty reply'), { status: 502, model }); continue; }
      return { text, model, provider: 'openrouter', switchedFrom: model === chain[0] ? null : chain[0] };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || Object.assign(new Error('openrouter failed'), { status: 502 });
}

/* الرصيد المتبقي والاستهلاك من OpenRouter */
async function openrouterCredits() {
  const key = openrouterKey();
  if (!key) return null;
  const get = async (p) => {
    const r = await fetch(`${OR_BASE}${p}`, { headers: { Authorization: `Bearer ${key}` } });
    if (!r.ok) throw Object.assign(new Error('openrouter ' + p + ' ' + r.status), { status: r.status });
    return r.json();
  };
  const out = { remaining: null, used: null, limit: null, usageDaily: null };
  try {
    const c = await get('/credits');
    const d = (c && c.data) || {};
    const total = Number(d.total_credits || 0);
    const used = Number(d.total_usage || 0);
    out.used = Math.round(used * 100) / 100;
    out.remaining = Math.round((total - used) * 100) / 100;
  } catch (e) { out.creditsError = String(e.message || e).slice(0, 80); }
  try {
    const k = await get('/key');
    const d = (k && k.data) || {};
    out.limit = d.limit === null || d.limit === undefined ? null : d.limit;
    out.usageDaily = d.usage_daily === null || d.usage_daily === undefined ? null : d.usage_daily;
    out.limitRemaining = d.limit_remaining === null || d.limit_remaining === undefined ? null : d.limit_remaining;
  } catch (e) { out.keyError = String(e.message || e).slice(0, 80); }
  return out;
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

  /* OpenRouter قبل Groq: موديلات متعددة وتبديل تلقائي على 429/402 */
  if (openrouterKey()) {
    try {
      return await callOpenRouter({ system, messages, maxTokens, jsonMode, temperature });
    } catch (orErr) {
      console.error('openrouter fallback failed', orErr && orErr.status, orErr && orErr.message);
      if (orErr && (orErr.status === 429 || orErr.status === 402)) quotaErr = orErr;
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
  /* مزودين مجانيين كمان في آخر السلسلة: Cloudflare ثم SambaNova */
  if (cfConfigured()) {
    try {
      return await callCloudflare({ system, messages, maxTokens, jsonMode, temperature });
    } catch (cfErr) {
      console.error('cloudflare fallback failed', cfErr && cfErr.status, cfErr && cfErr.message);
      if (cfErr && cfErr.status === 429) quotaErr = cfErr;
    }
  }
  if (sambaConfigured()) {
    try {
      return await callSamba({ system, messages, maxTokens, jsonMode, temperature });
    } catch (sambaErr) {
      console.error('sambanova fallback failed', sambaErr && sambaErr.status, sambaErr && sambaErr.message);
      if (sambaErr && sambaErr.status === 429) quotaErr = sambaErr;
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

module.exports = { saveOpenrouterKey, maskedOpenrouterKey, keySource, callOpenRouter, openrouterCredits, openrouterModels, openrouterKey, chosenOpenrouterModel, setChosenOpenrouterModel, callGemini, callGroq, GROQ_MODEL, systemPrompt, curriculumContext, history, remember, clearHistory, ask, checkAnswer, models, baseUrl, liveSession, LIVE_MODEL, imagePrompt, isConfigured: () => Boolean(geminiKeys().length || groqKey() || githubKey() || openrouterKey() || cfConfigured() || sambaConfigured()), geminiKeys, groqKeys, githubKey, callGithub, GH_MODEL, hasGroq: () => Boolean(groqKey()), callCloudflare, callSamba, cfConfigured, sambaConfigured, saveCloudflare, saveSamba, cfStatus, sambaStatus, providersStatus, maskKey };
