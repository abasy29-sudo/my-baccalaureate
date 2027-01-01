'use strict';
/* صفحات شرح الدروس — HTML جاهز بيتحط في public/explain/<lessonId>.html
   وبيتخدم من /static/explain/<lessonId>.html من غير أي تعديل في server.js.
   الشرح بيتولّد مرة واحدة بالـAI وبيتخزن في الفوليوم، فمش بيتكرر كل تشغيل. */
const fs = require('fs');
const path = require('path');
const { db } = require('./db');
const { config } = require('./config');

const PARALLEL = 3;           /* كام صفحة في نفس الوقت (الـdeploys بتعمل restart فبنستغل الوقت) */
const TICK_MS = 15000;        /* كل قد إيه نحاول نولّد دفعة */

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const explainDir = () => path.join(config.publicDir, 'explain');
const cachePath = () => path.join(config.dataDir, 'explain-cache.json');

function readCache() {
  try { return JSON.parse(fs.readFileSync(cachePath(), 'utf8')) || {}; } catch (e) { return {}; }
}
function writeCache(obj) {
  try {
    fs.mkdirSync(path.dirname(cachePath()), { recursive: true });
    fs.writeFileSync(cachePath(), JSON.stringify(obj));
  } catch (e) { console.error('[explain] cache write', e && e.message); }
}

/* كل درس مع مادته ووحدته وملفاته ومحاضراته */
function lessonsWithContent() {
  let lessons = [];
  try {
    lessons = db.prepare(`
      SELECT l.id, l.name_ar, l.description, u.name_ar AS unit_ar, t.name_ar AS term_ar,
             s.name_ar AS subject_ar, s.slug AS subject_slug, s.id AS subject_id
      FROM lessons l
      JOIN units u ON u.id = l.unit_id
      JOIN terms t ON t.id = u.term_id
      JOIN subjects s ON s.id = t.subject_id
      ORDER BY s.sort, u.sort, l.sort, l.id`).all();
  } catch (e) { console.error('[explain] lessons', e && e.message); return []; }

  const filesOf = (id) => {
    try {
      return db.prepare("SELECT id, title_ar, kind, size FROM files WHERE lesson_id = ? AND published = 1 ORDER BY kind, id").all(id);
    } catch (e) { return []; }
  };
  const lecturesOf = (id) => {
    try {
      return db.prepare(`SELECT le.id, le.title, le.youtube_id, le.duration_sec, t.name AS teacher
        FROM lectures le LEFT JOIN teachers t ON t.id = le.teacher_id
        WHERE le.lesson_id = ? AND le.published = 1 ORDER BY le.sort, le.id`).all(id);
    } catch (e) { return []; }
  };

  return lessons
    .map((l) => ({ ...l, files: filesOf(l.id), lectures: lecturesOf(l.id) }))
    .filter((l) => l.files.length || l.lectures.length);
}

const KIND_LABEL = { explanation: 'شرح', notes: 'مذكرة', exam: 'امتحان', answers: 'إجابات', revision: 'مراجعة', booklet: 'ملزمة' };

function fmtSize(bytes) {
  const b = Number(bytes || 0);
  if (!b) return '';
  if (b > 1024 * 1024) return (b / (1024 * 1024)).toFixed(1) + ' ميجا';
  return Math.max(1, Math.round(b / 1024)) + ' ك.ب';
}

/* ── الشرح بالـAI: عامية مصرية، من غير اختراع ─────────────────────── */
async function generateText(lesson) {
  let AI = null;
  try { AI = require('./ai'); } catch (e) { AI = null; }
  if (!AI) return '';
  const fileList = lesson.files.map((f) => `- ${f.title_ar} (${KIND_LABEL[f.kind] || f.kind})`).join('\n') || '- مفيش ملفات';
  const lecList = lesson.lectures.map((l) => `- ${l.title}${l.teacher ? ' — ' + l.teacher : ''}`).join('\n') || '- مفيش محاضرات';
  const system = [
    'انت مدرّس مصري بسيط بيشرح لطالب ثانوي.',
    'اكتب بالعامية المصرية، جمل قصيرة، من غير مقدمات ولا خاتمة ولا تحيات.',
    'اعتمد بس على المعلومات اللي في العنوان والملفات والمحاضرات اللي هتوصلك.',
    'لو المعلومة مش موجودة فيهم، متخترعهاش؛ اتكلم عن طريقة المذاكرة واللي الطالب يعمله بدل ما تألف محتوى.',
    'اكتب أربع أقسام بالظبط بالعناوين دي: "## الدرس ده عن إيه" و"## أهم ٣ نقاط" و"## خطة مراجعة في ٣ خطوات" و"## غلطات شائعة".',
  ].join(' ');
  const user = `المادة: ${lesson.subject_ar}\nالوحدة: ${lesson.unit_ar}\nالدرس: ${lesson.name_ar}\n\nالملفات:\n${fileList}\n\nالمحاضرات:\n${lecList}`;
  try {
    if (AI.callGemini) {
      const r = await AI.callGemini({ system, messages: [{ role: 'user', content: user }], maxTokens: 900, temperature: 0.5 });
      const text = typeof r === 'string' ? r : (r && (r.text || r.content)) || '';
      if (text.trim()) return text.trim();
    }
  } catch (e) { console.error('[explain] gemini', e && e.message); }
  try {
    if (AI.callGroq) {
      const r = await AI.callGroq({ system, messages: [{ role: 'user', content: user }], maxTokens: 900, temperature: 0.5 });
      const text = typeof r === 'string' ? r : (r && (r.text || r.content)) || '';
      if (text.trim()) return text.trim();
    }
  } catch (e) { console.error('[explain] groq', e && e.message); }
  /* لو Groq وGemini الاتنين اتخنقوا بالـrate limit: نجرب GitHub Models (نفس GITHUB_TOKEN بتاع المنصة) */
  try {
    if (AI.callGithub) {
      const r = await AI.callGithub({ system, messages: [{ role: 'user', content: user }], maxTokens: 900, temperature: 0.5 });
      const text = typeof r === 'string' ? r : (r && (r.text || r.content)) || '';
      if (text.trim()) return text.trim();
    }
  } catch (e) { console.error('[explain] github', e && e.message); }
  return '';
}

/* تنضيف رياضيات الـAI: \\(x\\) و$...$ و\\frac{a}{b} تطلع نص مفهوم */
function cleanMath(s) {
  let t = String(s || '');
  /* علامات الرياضيات نفسها */
  t = t.replace(/\\\(|\\\)|\\\[|\\\]|\$\$/g, '');
  /* الكسور: \frac{a}{b} و\dfrac و\tfrac و\frac12 */
  t = t.replace(/\\(?:d|t)?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2');
  t = t.replace(/\\(?:d|t)?frac\s*(\d)\s*(\d)/g, '$1/$2');
  /* الجذور */
  t = t.replace(/\\sqrt\s*\{([^{}]*)\}/g, '√$1');
  t = t.replace(/\\sqrt\s*(\w)/g, '√$1');
  /* الحروف اليونانية (بما فيها varphi وvarepsilon) */
  const GREEK = { alpha:'α', beta:'β', gamma:'γ', delta:'δ', Delta:'Δ', epsilon:'ε', varepsilon:'ε', zeta:'ζ', eta:'η', theta:'θ', vartheta:'ϑ', iota:'ι', kappa:'κ', lambda:'λ', Lambda:'Λ', mu:'μ', nu:'ν', xi:'ξ', pi:'π', Pi:'Π', rho:'ρ', sigma:'σ', Sigma:'Σ', tau:'τ', upsilon:'υ', phi:'φ', varphi:'φ', chi:'χ', psi:'ψ', omega:'ω', Omega:'Ω', Gamma:'Γ', Theta:'Θ', Phi:'Φ', Psi:'Ψ' };
  t = t.replace(/\\([A-Za-z]+)\b/g, (m, name) => {
    if (GREEK[name]) return GREEK[name];
    const words = { cos:'cos', sin:'sin', tan:'tan', cot:'cot', sec:'sec', csc:'csc', log:'log', ln:'ln', exp:'exp',
      approx:'≈', times:'×', cdot:'·', div:'÷', le:'≤', leq:'≤', ge:'≥', geq:'≥', ne:'≠', neq:'≠', pm:'±', mp:'∓',
      to:'→', rightarrow:'→', leftarrow:'←', infty:'∞', partial:'∂', sum:'∑', int:'∫', propto:'∝', therefore:'∴', because:'∵' };
    return words[name] || '';
  });
  /* الأسس الشائعة */
  t = t.replace(/\^\{\s*2\s*\}/g, '²').replace(/\^\{\s*3\s*\}/g, '³').replace(/\^2\b/g, '²').replace(/\^3\b/g, '³');
  t = t.replace(/\^\{\s*-1\s*\}/g, '⁻¹').replace(/\^{-1}/g, '⁻¹');
  t = t.replace(/\s*\{\s*/g, ' ').replace(/\s*\}/g, ' ');
  t = t.replace(/\\/g, '');
  t = t.replace(/[ \t]{2,}/g, ' ');
  return t;
}

const inline = (s) => esc(s)
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|\s)\*([^*]+)\*(\s|$)/g, '$1<em>$2</em>$3');

function textToHtml(md) {
  const lines = cleanMath(md).split('\n');
  const out = [];
  let para = [];
  const flush = () => { if (para.length) { out.push('<p>' + para.join(' ') + '</p>'); para = []; } };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    if (/^##\s+/.test(line)) { flush(); out.push('<h2>' + esc(line.replace(/^##\s+/, '')) + '</h2>'); continue; }
    if (/^[-*•]\s+/.test(line)) { flush(); out.push('<li>' + inline(line.replace(/^[-*•]\s+/, '')) + '</li>'); continue; }
    para.push(inline(line));
  }
  flush();
  return out.join('\n').replace(/(?:<li>[\s\S]*?<\/li>\s*)+/g, (m) => '<ul>' + m.trim() + '</ul>');
}

function pageHtml(lesson, aiText, site) {
  const base = String(site || '').replace(/\/$/, '');
  const files = lesson.files.map((f) => `<li><a href="${base}/files/${f.id}/content" target="_blank" rel="noopener">${esc(f.title_ar)}</a>
      <span class="tag">${esc(KIND_LABEL[f.kind] || f.kind || 'ملف')}</span>${f.size ? `<span class="size">${esc(fmtSize(f.size))}</span>` : ''}</li>`).join('\n');
  const lectures = lesson.lectures.map((l) => {
    const url = l.youtube_id ? `https://www.youtube.com/watch?v=${esc(l.youtube_id)}` : `${base}/lectures/${l.id}`;
    const mins = l.duration_sec ? Math.round(Number(l.duration_sec) / 60) + ' دقيقة' : '';
    return `<li><a href="${url}" target="_blank" rel="noopener">${esc(l.title)}</a>${l.teacher ? `<span class="tag">${esc(l.teacher)}</span>` : ''}${mins ? `<span class="size">${esc(mins)}</span>` : ''}</li>`;
  }).join('\n');
  const body = aiText ? textToHtml(aiText) : '<p class="muted">الشرح لسه بيتجهّز — ارجع للصفحة بعد شوية.</p>';
  return `<!doctype html>
<html lang="ar" dir="rtl" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#060b1c">
<title>${esc(lesson.name_ar)} — Bac Zone 2027</title>
<style>
  :root{--navy:#060b1c;--card:#0e1730;--line:#1d2a4d;--text:#eaf0ff;--muted:#93a3c9;--blue:#2f6bff;--gold:#f5c451}
  *{box-sizing:border-box}
  body{margin:0;background:var(--navy);color:var(--text);font-family:system-ui,"Segoe UI",Tahoma,sans-serif;line-height:1.85}
  .wrap{max-width:760px;margin:0 auto;padding:18px 16px 60px}
  .brand{font-size:12px;letter-spacing:.5px;color:var(--blue);font-weight:700;margin-bottom:4px}
  .crumb{font-size:13px;color:var(--muted);margin-bottom:6px}
  h1{font-size:24px;margin:4px 0 2px}
  .tagline{color:var(--gold);font-size:13px;margin-bottom:18px}
  .card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px 16px 6px;margin:0 0 14px}
  h2{font-size:17px;color:var(--gold);margin:16px 0 8px}
  p{margin:0 0 12px}
  ul{list-style:none;padding:0;margin:0 0 12px}
  li{padding:10px 0;border-bottom:1px dashed var(--line);display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  li:last-child{border-bottom:0}
  a{color:#8fb4ff;text-decoration:none}
  a:active{opacity:.7}
  .tag{font-size:11px;background:#17233f;color:var(--muted);border-radius:8px;padding:2px 8px}
  .size{font-size:11px;color:var(--muted);margin-inline-start:auto}
  .muted{color:var(--muted)}
  .btn{display:block;text-align:center;background:var(--blue);color:#fff;border-radius:14px;padding:13px;font-weight:700;margin-top:6px}
  .foot{text-align:center;color:var(--muted);font-size:12px;margin-top:22px}
</style>
</head>
<body>
<div class="wrap">
  <div class="brand">Bac Zone 2027</div>
  <div class="crumb">${esc(lesson.subject_ar || '')} · ${esc(lesson.unit_ar || '')}</div>
  <h1>${esc(lesson.name_ar)}</h1>
  <div class="tagline">اتعلم • راجع • حقق هدفك</div>
  <section class="card">${body}</section>
  ${lesson.files.length ? `<section class="card"><h2>ملفات الدرس</h2><ul>${files}</ul></section>` : ''}
  ${lesson.lectures.length ? `<section class="card"><h2>محاضرات الدرس</h2><ul>${lectures}</ul></section>` : ''}
  <a class="btn" href="${base}/">افتح المنصة</a>
  <div class="foot">Bac Zone 2027</div>
</div>
</body>
</html>`;
}


/* ── ملف HTML جاي من مدرّس: بيتفكك ونعيد بناءه بأسلوب المنصة ────────
   مفيش <script> ولا <style> ولا iframe ولا أي دومين خارجي ولا أسماء مدرّسين.
   بناخد المحتوى النصي والصور بس، وبنلبسه قالب المنصة. */
const ALLOWED = new Set(['p', 'a', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'br', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'img', 'span', 'div', 'section', 'article', 'figure', 'figcaption']);

function sanitizeTeacherHtml(html) {
  let s = String(html || '');
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  s = s.replace(/<style[\s\S]*?<\/style>/gi, ' ');
  s = s.replace(/<head[\s\S]*?<\/head>/gi, ' ');
  s = s.replace(/<(iframe|object|embed|form|input|button|select|textarea|link|meta)[\s\S]*?>/gi, ' ');
  s = s.replace(/<\/?(iframe|object|embed|form|input|button|select|textarea|link|meta)[^>]*>/gi, ' ');
  const body = s.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (body) s = body[1];

  /* السماح بوسوم محدودة بس، وشيل كل الخصائص إلا href/src النسبية */
  s = s.replace(/<([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g, (m, tag, attrs) => {
    const t = tag.toLowerCase();
    if (!ALLOWED.has(t)) return ' ';
    let keep = '';
    const href = attrs.match(/\shref\s*=\s*["']([^"']+)["']/i);
    if ((t === 'a') && href) {
      const url = href[1].trim();
      if (/^https?:\/\//i.test(url) && !/baccalaureate|baczone/i.test(url)) return '<span>'; /* روابط برّه المنصة بتتشال، النص بيفضل */
      else if (/^https?:\/\//i.test(url) || /^\//.test(url)) keep = ` href="${esc(url)}" target="_blank" rel="noopener"`;
    }
    const src = attrs.match(/\ssrc\s*=\s*["']([^"']+)["']/i);
    if (t === 'img' && src && !/^https?:\/\//i.test(src[1])) keep = ` src="${esc(src[1])}" alt=""`;
    if (t === 'img' && src && /^https?:\/\//i.test(src[1])) return ' ';
    return `<${t}${keep}>`;
  });
  s = s.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)[^>]*>/g, (m, tag) => (ALLOWED.has(tag.toLowerCase()) ? m.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)/, (x, y) => (m[1] === '/' ? '</' : '<') + y.toLowerCase()) : ' '));
  s = s.replace(/<span>([\s\S]*?)<\/a>/g, '<span>$1</span>');
  s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, ' ');
  s = s.replace(/javascript:/gi, '');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

/* صفحة من ملف HTML بتاع مدرّس: نفس قالب المنصة، والاسم Bac Zone 2027 */
function teacherPage(lesson, teacherHtml, site) {
  const clean = sanitizeTeacherHtml(teacherHtml);
  const body = clean ? `<section class="card">${clean}</section>` : '<p class="muted">محتوى الدرس لسه بيتجهّز.</p>';
  const base = String(site || '').replace(/\/$/, '');
  return pageHtml(lesson, '', site).replace(/<section class="card">[\s\S]*?<\/section>/, body)
    .replace('<div class="crumb">', `<div class="brand">Bac Zone 2027</div>\n  <div class="crumb">`);
}

function writePage(lesson, aiText, site) {
  try {
    fs.mkdirSync(explainDir(), { recursive: true });
    fs.writeFileSync(path.join(explainDir(), lesson.id + '.html'), pageHtml(lesson, aiText, site));
    return true;
  } catch (e) { console.error('[explain] write', e && e.message); return false; }
}

/* فهرس الدروس — بيتقرا من الميني آب وبيتكتب من غير AI */
function writeIndex(lessons, site) {
  try {
    fs.mkdirSync(explainDir(), { recursive: true });
    fs.writeFileSync(path.join(explainDir(), 'index.json'), JSON.stringify({
      generatedAt: new Date().toISOString(),
      site: String(site || '').replace(/\/$/, ''),
      count: lessons.length,
      lessons: lessons.map((l) => ({
        id: l.id, name: l.name_ar, subject: l.subject_ar, subjectSlug: l.subject_slug,
        unit: l.unit_ar, files: l.files.length, lectures: l.lectures.length,
        url: `/static/explain/${l.id}.html`,
      })),
    }, null, 1));
    return true;
  } catch (e) { console.error('[explain] index', e && e.message); return false; }
}

let running = false;

/* دفعة واحدة: بيولّد لحد PARALLEL صفحة ناقصة (بالتوازي) ويرجع عدد الناقص */
async function tick(site) {
  const lessons = lessonsWithContent();
  writeIndex(lessons, site);
  if (!lessons.length) return 0;

  const cache = readCache();
  /* نشيل من الكاش دروس اتشالت أو اتنقلت (عشان العدد ميتوهش) */
  const ids = new Set(lessons.map((l) => String(l.id)));
  let pruned = false;
  for (const k of Object.keys(cache)) { if (!ids.has(String(k))) { delete cache[k]; pruned = true; } }
  if (pruned) writeCache(cache);

  const pendingBefore = lessons.filter((l) => !(cache[l.id] && cache[l.id].text));

  if (pendingBefore.length) {
    const slice = pendingBefore.slice(0, PARALLEL);
    const results = await Promise.all(slice.map(async (l) => {
      try { return { l, text: await generateText(l) }; } catch (e) { return { l, text: '' }; }
    }));
    let made = 0;
    for (const r of results) {
      if (!r.text) continue;
      cache[r.l.id] = { text: r.text, at: new Date().toISOString(), name: r.l.name_ar };
      writePage(r.l, r.text, site);
      made += 1;
    }
    if (made) {
      writeCache(cache);
      console.log('[explain] pages ready ' + Object.keys(cache).length + '/' + lessons.length + ' (+' + made + ')');
    }
  }

  /* إعادة كتابة الـHTML لكل صفحة متولّدة (رخيص) عشان أي تعديل في القالب يطبّق على الكل */
  for (const lesson of lessons) {
    const hit = cache[lesson.id];
    if (hit && hit.text) writePage(lesson, hit.text, site);
  }

  const left = lessons.filter((l) => !(cache[l.id] && cache[l.id].text)).length;
  return left;
}

function start(site) {
  if (running) return;
  running = true;
  const loop = async () => {
    let left = 1;
    let before = 0;
    try {
      before = Object.keys(readCache()).length;
      left = await tick(site);
    } catch (e) { console.error('[explain] tick', e && e.message); }
    const after = Object.keys(readCache()).length;
    /* مفيش تقدم (rate limit) → نستنى دقيقة ونحاول تاني بدل ما نلف كل ١٥ ثانية */
    const wait = after === before && left > 0 ? Math.max(TICK_MS, 60000) : TICK_MS;
    if (left > 0) setTimeout(loop, wait);
    else { running = false; console.log('[explain] all lesson pages ready'); }
  };
  setTimeout(loop, 1200);
}

module.exports = { start, tick, lessonsWithContent, pageHtml, teacherPage, sanitizeTeacherHtml, textToHtml, explainDir };
