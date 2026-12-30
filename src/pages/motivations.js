'use strict';
/* Motivational cards: real picture cards kept in the project, one on the home page that
   changes every day, and a small gallery of all of them. Nothing here is generated or
   copied from anywhere — the admin adds and removes them from the panel. */
const { db } = require('../db');
const { esc, L, icon, layout, pageHead, badge } = require('../views');

/* uploads live on the data volume and are served from /media/motivations/;
   the seeded cards ship with the project under /static/img/motivations/. */
function imageSrc(pathValue) {
  const p = String(pathValue || '').trim();
  if (!p) return '';
  if (p.indexOf('uploads/') === 0) return '/media/' + p.slice('uploads/'.length);
  return p.charAt(0) === '/' ? p : '/' + p;
}

function listMotivations(includeHidden) {
  const sql = includeHidden
    ? 'SELECT * FROM motivations ORDER BY sort, id DESC'
    : 'SELECT * FROM motivations WHERE hidden = 0 ORDER BY sort, id DESC';
  return db.prepare(sql).all();
}

function dayIndex(dateStr) {
  const t = Date.parse(dateStr + 'T00:00:00Z');
  if (!isFinite(t)) return 0;
  return Math.floor(t / 86400000);
}

/* The card of the day: the same one for the whole day, a different one tomorrow. */
function dailyMotivation(dateStr) {
  const all = listMotivations(false);
  if (!all.length) return null;
  const rows = all.filter((m) => (m.placement || 'home') === 'home');
  const pool = rows.length ? rows : all;
  return pool[dayIndex(dateStr) % pool.length];
}

function captionOf(m, lang) {
  if (!m) return '';
  return L(lang, m.caption_ar || '', m.caption_en || m.caption_ar || '');
}

/* Home page card: picture + one short line, and a way to the gallery. */
function motivationCard(ctx, today) {
  const { lang } = ctx;
  const m = dailyMotivation(today);
  if (!m) return '';
  const src = imageSrc(m.image_path);
  return `<section class="mcard">
    <div class="mcard__media">
      <img src="${esc(src)}" alt="${esc(captionOf(m, lang))}" width="736" height="736" loading="lazy" decoding="async">
    </div>
    <div class="mcard__text">
      <p class="mcard__kicker">${icon('star')} ${L(lang, 'صورة النهاردة', "Today's picture")}</p>
      <p class="mcard__line">${esc(captionOf(m, lang))}</p>
      <a class="btn btn--ghost btn--sm" href="/motivations">${L(lang, 'كل الصور التحفيزية', 'All motivational pictures')}</a>
    </div>
  </section>`;
}


/* Where a picture can sit inside the site. The admin picks one per picture. */
const PLACEMENTS = [
  { id: 'home', ar: 'الرئيسية', en: 'Home' },
  { id: 'library', ar: 'مكتبة البكالوريا', en: 'Library' },
  { id: 'hall', ar: 'ركن المذاكرة', en: 'Study room' },
  { id: 'schedule', ar: 'جدول المذاكرة', en: 'Study schedule' },
  { id: 'cards', ar: 'بطاقات المراجعة', en: 'Flashcards' },
  { id: 'notebook', ar: 'كشكول الملاحظات', en: 'Notebook' },
];

function placementLabel(lang, id) {
  const p = PLACEMENTS.find((x) => x.id === id) || PLACEMENTS[0];
  return L(lang, p.ar, p.en);
}

function todayKey(tz) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch (e) { return new Date().toISOString().slice(0, 10); }
}

/* One small picture inside the page it was assigned to. Different pages get different
   pictures, and the one on a page changes with the day. */
function placementCard(ctx, active) {
  const map = { library: 'library', hall: 'hall', study: 'hall', schedule: 'schedule', cards: 'cards', notebook: 'notebook' };
  const placement = map[active];
  if (!placement) return '';
  const all = listMotivations(false);
  let rows = all.filter((m) => (m.placement || 'home') === placement);
  if (!rows.length) rows = all;
  if (!rows.length) return '';
  const m = rows[dayIndex(todayKey(ctx && ctx.user && ctx.user.tz)) % rows.length];
  const src = imageSrc(m.image_path);
  const line = captionOf(m, ctx && ctx.lang);
  let star = '';
  try {
    const fav = require('./favorites');
    star = fav.favButton(ctx, { kind: 'motivation', itemId: m.id, title: line, href: '/#motivation-' + m.id, back: opts.page || '' });
  } catch (e) { star = ''; }
  return `<figure class="motiv-inline">
    <img src="${esc(src)}" alt="${esc(line)}" width="240" height="240" loading="lazy" decoding="async">
    <figcaption>${esc(line)}</figcaption>
    ${star}
  </figure>`;
}

function motivationsPage(ctx, opts) {
  const { lang } = ctx;
  const rows = (opts && opts.rows) || listMotivations(false);
  const today = (opts && opts.today) || '';
  const hero = dailyMotivation(today);
  const heroSrc = hero ? imageSrc(hero.image_path) : '';

  const grid = rows.map((m) => {
    const src = imageSrc(m.image_path);
    return `<figure class="motiv">
      <img src="${esc(src)}" alt="${esc(captionOf(m, lang))}" loading="lazy" decoding="async">
      ${captionOf(m, lang) ? `<figcaption>${esc(captionOf(m, lang))}</figcaption>` : ''}
      <a class="motiv__dl" href="${esc(src)}" download="${esc(src.split('/').pop())}" title="${L(lang, 'تحميل الصورة', 'Download image')}">${icon('download')}${L(lang, 'تحميل', 'Download')}</a>
    </figure>`;
  }).join('');

  const body = `
  ${pageHead(ctx, L(lang, 'صور تحفيزية', 'Motivational pictures'), L(lang, 'صور قصيرة تفضل في دماغك وأنت بتذاكر. واحدة منهم بتنزل على الرئيسية كل يوم، وبين وقت وآخر بتوصلك كإشعار.', 'Short pictures to keep you going while you study. One of them shows on the home page each day, and now and then one arrives as a notification.'))}

  ${hero ? `<section class="motiv-hero">
    <div class="motiv-hero__side">
      ${badge(L(lang, 'صورة النهاردة', "Today's picture"), 'brand')}
      <p class="motiv-hero__line">${esc(captionOf(hero, lang))}</p>
      <a class="btn btn--primary btn--sm" href="/">${L(lang, 'الرئيسية', 'Home')}</a>
    </div>
    <img class="motiv-hero__img" src="${esc(heroSrc)}" alt="${esc(captionOf(hero, lang))}" loading="lazy" decoding="async">
  </section>` : ''}

  <section class="card">
    <div class="card__head"><h3>${L(lang, 'المعرض', 'Gallery')}</h3><span class="badge badge--muted">${rows.length}</span></div>
    ${rows.length ? `<div class="motiv-grid">${grid}</div>` : `<div class="empty">${icon('star')}<p>${L(lang, 'مفيش صور تحفيزية لسه. المشرف بيضيفها من لوحة التحكم.', 'No motivational pictures yet. The admin adds them from the admin panel.')}</p></div>`}
  </section>`;

  return layout(ctx, { title: L(lang, 'صور تحفيزية', 'Motivational pictures'), active: 'motivations', body });
}

module.exports = { motivationsPage, motivationCard, placementCard, placementLabel, PLACEMENTS, dailyMotivation, listMotivations, imageSrc, captionOf };
