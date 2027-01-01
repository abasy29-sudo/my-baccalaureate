'use strict';
/* ── بحث في الإنترنت للبوت — مجاني بالكامل ومن غير أي مفاتيح ───────────
   مصادر: ويكيبيديا (ar/en) · Bing · يوتيوب · أرشيف الإنترنت
   مفيش أي dependency: https المدمج في Node بس. */

const https = require('https');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36';
/* ويكيبيديا بترفض الـUA العام من السيرفرات — لازم UA فيه اسم البوت ووسيلة تواصل */
const BOT_UA = 'BacZone2027Bot/1.0 (https://my-baccalaureate-production.up.railway.app; aalabasy29@gmail.com)';

function get(url, opts) {
  const o = opts || {};
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method: o.method || 'GET',
      headers: Object.assign({
        'User-Agent': UA,
        'Accept': 'text/html,application/json;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ar,en;q=0.8',
      }, o.headers || {}),
      timeout: o.timeout || 12000,
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const next = new URL(res.headers.location, url).toString();
        res.resume();
        return resolve(get(next, o));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (o.body) req.write(o.body);
    req.end();
  });
}

const decode = (s) => String(s || '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');
const stripTags = (s) => decode(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

const BAD = ['porn', 'xxx', 'sex video', 'nude', 'escort', 'إباحي', 'اباحي', 'سكس', 'عاري', 'عارية', 'شرموط'];
function cleanQuery(q) {
  const s = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const low = s.toLowerCase();
  return BAD.some((w) => low.includes(w)) ? '' : s;
}

function realUrl(href) {
  let h = decode(href || '');
  if (h.startsWith('//')) h = 'https:' + h;
  try {
    const u = new URL(h, 'https://duckduckgo.com');
    const uddg = u.searchParams.get('uddg');
    if (uddg) return decodeURIComponent(uddg);
    return u.toString();
  } catch (e) { return ''; }
}

/* ── ويكيبيديا (ar ثم en) ─────────────────────────────────────────── */
async function wiki(query, limit) {
  const out = [];
  for (const lang of ['ar', 'en']) {
    if (out.length >= (limit || 4)) break;
    const api = `https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=4&prop=pageimages|extracts&exintro=1&explaintext=1&exsentences=2&piprop=thumbnail&pithumbsize=800&format=json&utf8=1`;
    let r;
    try { r = await get(api, { headers: { 'Accept': 'application/json', 'User-Agent': BOT_UA } }); } catch (e) { continue; }
    if (r.status !== 200) { console.log('[search] wiki ' + lang + ' status ' + r.status); continue; }
    let d;
    try { d = JSON.parse(r.body); } catch (e) { continue; }
    const pages = Object.values((d.query && d.query.pages) || {});
    pages.sort((a, b) => (a.index || 99) - (b.index || 99));
    for (const p of pages) {
      if (!p || !p.title) continue;
      out.push({
        kind: 'web',
        title: p.title,
        url: `https://${lang}.wikipedia.org/wiki/` + encodeURIComponent(String(p.title).replace(/ /g, '_')),
        snippet: stripTags(p.extract || '').slice(0, 200),
        image: p.thumbnail && p.thumbnail.source ? p.thumbnail.source : '',
        source: 'Wikipedia',
      });
      if (out.length >= (limit || 4)) break;
    }
  }
  return out;
}

/* ── Bing RSS (نتائج الويب العامة) ───────────────────────────────── */
async function bing(query, limit) {
  const url = 'https://www.bing.com/search?q=' + encodeURIComponent(query) + '&format=rss&count=10&mkt=en-US';
  let r;
  try { r = await get(url); } catch (e) { return []; }
  if (r.status !== 200) { console.log('[search] bing status ' + r.status); return []; }
  const out = [];
  for (const it of r.body.split('<item>').slice(1)) {
    const t = ((it.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '').trim();
    const l = ((it.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '').trim();
    const d = ((it.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '');
    if (!t || !l) continue;
    out.push({ kind: 'web', title: stripTags(t), url: l, snippet: stripTags(d).slice(0, 200), image: '', source: 'Bing' });
    if (out.length >= (limit || 3)) break;
  }
  return out;
}

/* ── يوتيوب (من صفحة النتائج) ────────────────────────────────────── */
function findVideoRenderers(node, out) {
  if (!node || typeof node !== 'object' || out.length >= 6) return out;
  if (node.videoRenderer && node.videoRenderer.videoId) out.push(node.videoRenderer);
  for (const k of Object.keys(node)) {
    const v = node[k];
    if (v && typeof v === 'object') findVideoRenderers(v, out);
    if (out.length >= 6) break;
  }
  return out;
}

async function youtube(query, limit) {
  let r;
  try { r = await get('https://www.youtube.com/results?search_query=' + encodeURIComponent(query) + '&hl=ar&gl=EG'); } catch (e) { return []; }
  if (r.status !== 200) { console.log('[search] youtube status ' + r.status); return []; }
  const m = r.body.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!m) { console.log('[search] youtube no ytInitialData'); return []; }
  let data;
  try { data = JSON.parse(m[1]); } catch (e) { return []; }
  const vids = findVideoRenderers(data, []);
  const out = [];
  for (const v of vids) {
    const title = stripTags((v.title && v.title.runs && v.title.runs[0] && v.title.runs[0].text) || '');
    if (!title) continue;
    const id = v.videoId;
    const thumb = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    const ch = stripTags((v.ownerText && v.ownerText.runs && v.ownerText.runs[0] && v.ownerText.runs[0].text) || '');
    out.push({ kind: 'video', title, url: 'https://www.youtube.com/watch?v=' + id, snippet: ch ? 'قناة: ' + ch : 'فيديو يوتيوب', image: thumb, source: 'YouTube' });
    if (out.length >= (limit || 2)) break;
  }
  return out;
}

/* ── أرشيف الإنترنت (ملفات/كتب PDF) ─────────────────────────────── */
async function archive(query, limit) {
  const url = 'https://archive.org/advancedsearch.php?q=' + encodeURIComponent(query) + '&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=mediatype&rows=5&output=json';
  let r;
  try { r = await get(url, { headers: { 'Accept': 'application/json' } }); } catch (e) { return []; }
  if (r.status !== 200) { console.log('[search] archive status ' + r.status); return []; }
  let d;
  try { d = JSON.parse(r.body); } catch (e) { return []; }
  const docs = ((d.response && d.response.docs) || []).filter((x) => x && x.identifier);
  return docs.slice(0, limit || 1).map((x) => ({
    kind: 'doc',
    title: stripTags(x.title || x.identifier),
    url: 'https://archive.org/details/' + encodeURIComponent(x.identifier),
    snippet: 'ملف على أرشيف الإنترنت' + (x.mediatype ? ' (' + x.mediatype + ')' : ''),
    image: '',
    source: 'Internet Archive',
  }));
}

/* ── البحث الكامل ────────────────────────────────────────────────── */
async function search(query) {
  const q = cleanQuery(query);
  if (!q) return { blocked: true, results: [], images: [], sources: [] };
  const [wikiRes, bingRes, ytRes, archRes] = await Promise.all([
    wiki(q, 3).catch(() => []),
    bing(q, 3).catch(() => []),
    youtube(q, 2).catch(() => []),
    archive(q, 1).catch(() => []),
  ]);
  const all = [];
  const seen = new Set();
  const push = (list) => list.forEach((x) => {
    const key = String(x.url || '').replace(/\/$/, '');
    if (!key || seen.has(key)) return;
    seen.add(key);
    all.push(x);
  });
  push(wikiRes);
  push(bingRes);
  push(ytRes);
  push(archRes);
  const results = all.slice(0, 5);
  const images = results.filter((r) => r.image).map((r) => ({ url: r.image, title: r.title, link: r.url })).slice(0, 3);
  const sources = [];
  const used = new Set(results.map((r) => r.source));
  if (used.has('Wikipedia')) sources.push('Wikipedia (ar/en)');
  if (used.has('Bing')) sources.push('Bing');
  if (used.has('YouTube')) sources.push('YouTube');
  if (used.has('Internet Archive')) sources.push('Internet Archive');
  if (images.length) sources.push('صور: Wikimedia / YouTube');
  return { blocked: false, query: q, results, images, sources };
}

module.exports = { search, cleanQuery, stripTags };
