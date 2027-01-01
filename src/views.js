'use strict';
const { config } = require('./config');

/* ── tiny helpers ─────────────────────────────────────────────────── */
function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function L(lang, ar, en) { return lang === 'en' ? en : ar; }
/** thumbnails that open the picture full size in its own tab */
function mediaGrid(list) {
  const urls = (list || []).filter(Boolean);
  if (!urls.length) return '';
  return `<div class="media-grid">${urls.map((u) => `<a class="media-grid__item" href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="" loading="lazy"></a>`).join('')}</div>`;
}
/** English plural helper: n('en', 2, '', 'lesson') -> '2 lessons' */
function n(lang, count, ar, en) {
  const c = Number(count) || 0;
  if (lang !== 'en') return String(c);
  return `${c} ${en}${c === 1 ? '' : 's'}`;
}
function fmtDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const two = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(r)}` : `${m}:${two(r)}`;
}
function fmtSize(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / 1048576).toFixed(1)} MB`;
  return `${(b / 1073741824).toFixed(2)} GB`;
}
function fmtDate(iso, lang) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(lang === 'en' ? 'en-GB' : 'ar-EG', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch { return String(iso).slice(0, 10); }
}
function fmtRelative(iso, lang) {
  const then = new Date(iso).getTime();
  if (!then) return '—';
  const diff = Math.max(0, Date.now() - then);
  const mins = Math.round(diff / 60000);
  if (mins < 1) return L(lang, 'الآن', 'just now');
  if (mins < 60) return L(lang, `قبل ${mins} دقيقة`, `${mins} min ago`);
  const hours = Math.round(mins / 60);
  if (hours < 24) return L(lang, `قبل ${hours} ساعة`, `${hours} h ago`);
  const days = Math.round(hours / 24);
  if (days < 30) return L(lang, `قبل ${days} يوم`, `${days} d ago`);
  return fmtDate(iso, lang);
}

/* ── icons ────────────────────────────────────────────────────────── */
const ICONS = {
  home: '<path d="M3 10.6 12 3l9 7.6"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9.5 21v-6h5v6"/>',
  library: '<path d="M4 4.5h5V20H4z"/><path d="M10.5 4.5h4V20h-4z"/><path d="m16.2 5.6 3.6 13.6"/>',
  play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5 16 12l-6 3.5z"/>',
  audio: '<path d="M4 9.5v5h3l4 3.5v-12L7 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a8 8 0 0 1 0 11"/>',
  room: '<path d="M4 21v-9a8 8 0 0 1 16 0v9"/><path d="M4 21h16"/><path d="M9 21v-5a3 3 0 0 1 6 0v5"/>',
  spark: '<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M18.5 15.5 19.4 18l2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9z"/>',
  pen: '<path d="M15.5 4.5 19.5 8.5 8 20H4v-4z"/><path d="m13.5 6.5 4 4"/>',
  bank: '<path d="M4 9.5 12 4l8 5.5"/><path d="M6 10v8M10 10v8M14 10v8M18 10v8"/><path d="M3.5 21h17"/>',
  exam: '<path d="M7 3.5h7l4 4V21H7z"/><path d="M14 3.5v4h4"/><path d="m9.5 14 2 2 3.5-3.5"/>',
  flag: '<path d="M6 21V4"/><path d="M6 5h9l-1.5 3.5L15 12H6z"/>',
  cards: '<rect x="3.5" y="7" width="12" height="14" rx="2"/><path d="M8.5 4h10a2 2 0 0 1 2 2v10"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  chat: '<path d="M4 5.5h16v10H9l-5 4z"/><path d="M8 10h8M8 12.8h5"/>',
  chart: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="M8 20v-6M12.5 20V8M17 20v-9"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8"/>',
  shield: '<path d="M12 3.5 19 6v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.5 2.5 14.5 0 17-2.5-2.5-2.5-14.5 0-17z"/>',
  upload: '<path d="M12 16V4"/><path d="m7.5 8.5 4.5-4.5 4.5 4.5"/><path d="M4 16v4h16v-4"/>',
  download: '<path d="M12 4v12"/><path d="m7.5 11.5 4.5 4.5 4.5-4.5"/><path d="M4 20h16"/>',
  trash: '<path d="M4.5 7h15"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7 7.5 21h9L17.5 7"/>',
  edit: '<path d="M4 20h4L20 8l-4-4L4 16z"/><path d="m14 6 4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m4.5 12.5 5 5L20 7"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M18 14v5.5H4.5V6H10"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  next: '<path d="M9 6l6 6-6 6"/>',
  pause: '<path d="M9 5v14"/><path d="M15 5v14"/>',
  arrow: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  logout: '<path d="M15 4h4v16h-4"/><path d="M11 8 15 12l-4 4"/><path d="M3 12h12"/>',
  user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20.5c1.4-3.6 4-5.4 7.5-5.4s6.1 1.8 7.5 5.4"/>',
  bell: '<path d="M6.5 10a5.5 5.5 0 0 1 11 0c0 5 2 6 2 6H4.5s2-1 2-6z"/><path d="M10 19.5a2.2 2.2 0 0 0 4 0"/>',
  folder: '<path d="M3.5 6.5h6l2 2.5h9v10H3.5z"/>',
  pdf: '<path d="M7 3.5h7l4 4V21H7z"/><path d="M14 3.5v4h4"/><path d="M9.5 13h5M9.5 16.5h3.5"/>',
  video: '<rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 11 6-3.5v9L15 13z"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  note: '<path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5"/><path d="M8.5 9h7M8.5 12.5h4"/>',
  eye: '<path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  star: '<path d="m12 4 2.5 5.2 5.5.8-4 3.9 1 5.6L12 16.9 7 19.5l1-5.6-4-3.9 5.5-.8z"/>',
  map: '<rect x="8.5" y="3.5" width="7" height="5" rx="1.4"/><rect x="2.5" y="15.5" width="7" height="5" rx="1.4"/><rect x="14.5" y="15.5" width="7" height="5" rx="1.4"/><path d="M12 8.5V12M12 12H6v3.5M12 12h6v3.5"/>',
  book: '<path d="M5 4.5h9.5A2.5 2.5 0 0 1 17 7v13H7.5A2.5 2.5 0 0 0 5 22z"/><path d="M5 4.5V19"/><path d="M20 6.5v12"/><path d="M20 6.5a2.5 2.5 0 0 0-2.5-2H17"/>',
  up: '<path d="M12 19V5"/><path d="m6 11 6-6 6 6"/>',
  down: '<path d="M12 5v14"/><path d="m6 13 6 6 6-6"/>',
  dot: '<circle cx="12" cy="12" r="3"/>',
};
function icon(name, cls) {
  return `<svg class="ic ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.dot}</svg>`;
}

/* ── navigation ───────────────────────────────────────────────────── */
const NAV = [
  { key: 'home', href: '/', ar: 'الرئيسية', en: 'Home', icon: 'home' },
  { key: 'library', href: '/library', ar: 'مكتبة البكالوريا', en: 'Baccalaureate Library', icon: 'library' },
  { key: 'files', href: '/files', ar: 'الملفات', en: 'Files', icon: 'pdf' },
  { key: 'lectures', href: '/lectures', ar: 'المحاضرات', en: 'Lectures', icon: 'play' },
  { key: 'audio', href: '/audio', ar: 'المكتبة الصوتية', en: 'Audio Library', icon: 'audio' },
  { key: 'telegram-bots', href: '/telegram-bots', ar: 'بوتاتنا على تليجرام', en: 'Our Telegram bots', icon: 'spark' },
  { key: 'podcast', href: '/podcast', ar: 'بودكاست عقلية', en: 'Aqleya Podcast', icon: 'audio' },
  { key: 'quran', href: '/quran', ar: 'تلاوات', en: 'Recitations', icon: 'audio' },
  { key: 'study', href: '/hall', ar: 'ركن المذاكرة', en: 'Study Room', icon: 'room' },
  { key: 'nexora', href: '/nexora', ar: 'Bac AI', en: 'Bac AI', icon: 'spark' },
  { key: 'notebook', href: '/notebook', ar: 'كشكول الملاحظات', en: 'Notebook', icon: 'pen' },
  { key: 'mindmaps', href: '/mindmaps', ar: 'خرائط ذهنية', en: 'Mind Maps', icon: 'map' },
  { key: 'interactive', href: '/interactive', ar: 'مراجعات تفاعلية', en: 'Interactive reviews', icon: 'spark' },
  { key: 'qbank', href: '/questions', ar: 'بنك الأسئلة', en: 'Question Bank', icon: 'bank' },
  { key: 'game', href: '/game', ar: 'ذاكر والعب', en: 'Study & play', icon: 'spark' },
  { key: 'studywithme', href: '/study', ar: 'ذاكر معايا', en: 'Study with me', icon: 'room' },
  { key: 'exams', href: '/exams', ar: 'الامتحانات', en: 'Exams', icon: 'exam' },
  { key: 'lecture-exams', href: '/lecture-exams', ar: 'امتحانات المحاضرات', en: 'Lecture exams', icon: 'exam' },
  { key: 'models', href: '/lecture-exams/models', ar: 'النماذج الاسترشادية', en: 'Model papers', icon: 'book' },
  { key: 'mistakes', href: '/mistakes', ar: 'أخطائي', en: 'My Mistakes', icon: 'flag' },
  { key: 'dictionary', href: '/dictionary', ar: 'قاموس الكلمات', en: 'Word Dictionary', icon: 'book' },
  { key: 'calculator', href: '/calculator', ar: 'الآلة الحاسبة', en: 'Calculator', icon: 'exam' },
  { key: 'cards', href: '/cards', ar: 'بطاقات المراجعة', en: 'Flashcards', icon: 'cards' },
  { key: 'motivations', href: '/motivations', ar: 'صور تحفيزية', en: 'Motivation images', icon: 'spark' },
  { key: 'schedule', href: '/schedule', ar: 'جدول المذاكرة', en: 'Study Schedule', icon: 'calendar' },
  { key: 'favorites', href: '/favorites', ar: 'المفضلة', en: 'Favourites', icon: 'star' },
  { key: 'inquiries', href: '/inquiries', ar: 'استفساراتي', en: 'My inquiries', icon: 'chat' },
  { key: 'community', href: '/community', ar: 'مجتمع البكالوريا', en: 'Community', icon: 'chat' },
  { key: 'stats', href: '/stats', ar: 'الإحصائيات', en: 'Statistics', icon: 'chart' },
  { key: 'settings', href: '/settings', ar: 'الإعدادات', en: 'Settings', icon: 'gear' },
];

/* ── exam countdown ───────────────────────────────────────────────── */
function examTarget() {
  const { getSetting } = require('./db');
  const date = String(getSetting('exam_date', '2027-05-01') || '').trim() || '2027-05-01';
  const time = String(getSetting('exam_time', '09:00') || '').trim() || '09:00';
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '2027-05-01';
  const okTime = /^\d{2}:\d{2}$/.test(time) ? time : '09:00';
  return { date: ok, time: okTime };
}

function countdownCard(ctx, opts) {
  const { lang } = ctx;
  const { date, time } = examTarget();
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const when = new Date(y, m - 1, d, hh, mm, 0, 0);
  const label = (opts && opts.label) || L(lang, 'امتحان تانية بكالوريا', 'Second-year Baccalaureate exam');
  const dateLabel = when.toLocaleDateString(lang === 'en' ? 'en-GB' : 'ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })
    + ' · ' + when.toLocaleTimeString(lang === 'en' ? 'en-GB' : 'ar-EG', { hour: '2-digit', minute: '2-digit' });
  const unit = (key, ar, en) => `<div class="cd-unit"><b data-cd="${key}">—</b><small>${L(lang, ar, en)}</small></div>`;
  return `<section class="card cd-card" data-countdown="${esc(date)}T${esc(time)}" data-cd-label="${esc(label)}">
    <div class="cd-card__head">
      <span class="cd-card__kicker">${icon('clock')}${L(lang, 'فاضل على الامتحان', 'Countdown to the exam')}</span>
      <h3>${esc(label)}</h3>
      <span class="cd-card__date">${esc(dateLabel)}</span>
    </div>
    <div class="cd-grid" data-cd-grid>
      ${unit('d', 'يوم', 'days')}${unit('h', 'ساعة', 'hours')}${unit('m', 'دقيقة', 'minutes')}${unit('s', 'ثانية', 'seconds')}
    </div>
    <p class="cd-done" data-cd-done hidden>${L(lang, 'بدأ الامتحان — ربنا يوفقك ويسهّلك.', 'The exam has started. Wishing you the best.')}</p>
  </section>`;
}

/* Today's date in Egypt, in Arabic: the server renders it, the script keeps it live. */
function todayAr(full) {
  try {
    return new Intl.DateTimeFormat('ar-EG', Object.assign({
      timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long',
    }, full ? { year: 'numeric' } : {})).format(new Date());
  } catch (e) { return ''; }
}

function todayCompact() {
  try {
    return new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long' }).format(new Date());
  } catch (e) { return ''; }
}

function avatar(user, size) {
  const color = (user && user.avatar_color) || '#2f6bff';
  const initial = ((user && user.name) || '?').trim().charAt(0).toUpperCase();
  const photo = user && user.avatar_path ? String(user.avatar_path) : '';
  if (photo) {
    const src = photo.indexOf('uploads/') === 0 ? '/' + photo.slice('uploads/'.length) : '/' + photo.replace(/^\/+/, '');
    return `<img class="avatar avatar--photo ${size || ''}" src="${esc(src)}" alt="" width="40" height="40" loading="lazy" decoding="async">`;
  }
  return `<span class="avatar ${size || ''}" style="--av:${esc(color)}">${esc(initial)}</span>`;
}
/* Avatar for a row that carries someone else's name and photo (posts, comments). */
function avatarRow(row, size) {
  if (row && row.avatar_path) return avatar({ name: row.author_name, avatar_color: row.avatar_color, avatar_path: row.avatar_path }, size);
  const color = (row && row.avatar_color) || '#2f6bff';
  const initial = ((row && row.author_name) || '?').trim().charAt(0);
  return `<span class="avatar ${size || ''}" style="--av:${esc(color)}">${esc(initial)}</span>`;
}

function navLinks(ctx, active) {
  const { user, lang } = ctx;
  const isAdmin = user && user.role === 'admin';
  const items = NAV.filter((item) => item.key !== 'telegram-bots' || config.telegramBotsEnabled).map((item) => {
    const label = L(lang, item.ar, item.en);
    const chip = item.phase ? `<span class="nav__phase">${L(lang, 'م' + item.phase, 'P' + item.phase)}</span>` : '';
    const cls = item.key === active ? 'nav__item is-active' : 'nav__item';
    return `<a class="${cls}" href="${item.href}"><span class="nav__ic">${icon(item.icon)}</span><span class="nav__label">${esc(label)}</span>${chip}</a>`;
  }).join('');
  let custom = '';
  try {
    const { db } = require('./db');
    custom = db.prepare('SELECT slug, title_ar, title_en FROM sections WHERE hidden = 0 ORDER BY sort, id').all()
      .map((r) => `<a class="${active === 'section:' + r.slug ? 'nav__item is-active' : 'nav__item'}" href="/s/${esc(r.slug)}"><span class="nav__ic">${icon('folder')}</span><span class="nav__label">${esc(lang === 'en' ? (r.title_en || r.title_ar) : r.title_ar)}</span></a>`).join('');
  } catch (e) { custom = ''; }
  const adminItem = isAdmin
    ? `<a class="${active === 'admin' ? 'nav__item is-active' : 'nav__item'} nav__item--admin" href="/admin"><span class="nav__ic">${icon('shield')}</span><span class="nav__label">${L(lang, 'المشرف', 'Admin')}</span></a>`
    : '';
  return items + custom + adminItem;
}


/* A motivational picture sits inside the page it belongs to, never as its own section. */
function motivationInline(ctx, opts) {
  if (!opts || !opts.active) return '';
  try {
    const mp = require('./pages/motivations');
    return mp.placementCard(ctx, opts.active);
  } catch (e) { return ''; }
}

/* ── layout ───────────────────────────────────────────────────────── */
function layout(ctx, opts) {
  const { user, lang, theme, settings } = ctx;
  const dir = lang === 'en' ? 'ltr' : 'rtl';
  const title = opts.title ? `${opts.title} · ${settings.site_name}` : `${settings.site_name} — ${L(lang, settings.site_tagline_ar, settings.site_tagline_en)}`;
  const glassOn = opts.glass === true || (opts.glass !== false && !opts.bare && ctx.user && ctx.user.role !== 'admin');
  const bodyClass = ['page-body', (glassOn || opts.bare) ? 'gz-body' : '', opts.bodyClass || ''].join(' ').trim();
  const head = `<!doctype html>
<html lang="${lang}" dir="${dir}" data-theme="${theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="${theme === 'dark' ? '#060b1c' : '#f7f9ff'}">
<title>${esc(title)}</title>
<link rel="icon" href="/static/img/favicon-32.png" sizes="32x32" type="image/png">
<link rel="icon" href="/static/img/icon-192.png" sizes="192x192" type="image/png">
<link rel="apple-touch-icon" href="/static/img/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="description" content="${esc(settings.site_tagline_ar)} — ${esc(settings.site_name)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(settings.site_name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(settings.site_tagline_ar)} — ${esc(settings.site_tagline_en)}">
<meta property="og:image" content="${config.publicUrl}/static/img/icon-512.png">
<meta property="og:url" content="${config.publicUrl}${esc(ctx.path || '/')}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(settings.site_tagline_ar)}">
<meta name="twitter:image" content="${config.publicUrl}/static/img/icon-512.png">
<link rel="stylesheet" href="/static/css/app.css?v=${config.assetVersion}"><link rel="stylesheet" href="/static/css/glass.css?v=${config.assetVersion}">
<script>try{var t=localStorage.getItem('mb-theme');if(t)document.documentElement.dataset.theme=t;}catch(e){}</script>
<script src="https://telegram.org/js/telegram-web-app.js" defer></script>
<script>document.addEventListener('DOMContentLoaded',function(){try{var tg=window.Telegram&&window.Telegram.WebApp;if(!tg||!tg.initData||tg.platform==='unknown')return;if(tg.ready)tg.ready();if(tg.expand)tg.expand();document.documentElement.classList.add('tg-mini');}catch(e){}});</script>
</head>
<body class="${bodyClass}" style="--brand:${esc(settings.accent)}">
<div class="bg-glow" aria-hidden="true"></div>`;

  if (opts.bare) {
    return `${head}
<main class="auth-wrap">${opts.body}</main>
<script src="/static/js/app.js?v=${config.assetVersion}" defer></script>
<script src="/static/js/countdown.js?v=${config.assetVersion}" defer></script>
</body></html>`;
  }


  /* ── Glass shell (Bac Zone 2027 redesign) — used by pages that opt in ── */
  const previewStudent = ctx.previewAs === 'student';
  const useGlass = opts.glass === true || (opts.glass !== false && !opts.bare && ctx.user && (previewStudent || ctx.user.role !== 'admin'));
  if (useGlass) {
    const GROUPS = [
      { ar: 'المذاكرة', en: 'Study', keys: ['home', 'library', 'lectures', 'files', 'notebook', 'schedule', 'mindmaps', 'audio'] },
      { ar: 'أدواتي', en: 'Tools', keys: ['nexora', 'game', 'studywithme', 'exams', 'qbank', 'mistakes', 'cards', 'interactive', 'dictionary', 'calculator', 'study', 'favorites'] },
      { ar: 'بوتاتنا', en: 'Our bots', keys: ['telegram-bots'] },
      { ar: 'حسابي', en: 'Account', keys: ['stats', 'settings', 'inquiries', 'community'] },
    ];
    const byKey = {};
    for (const item of NAV) {
      if (item.key === 'telegram-bots' && !config.telegramBotsEnabled) continue;
      byKey[item.key] = item;
    }
    const active = opts.active || '';
    const nav = GROUPS.map((g) => {
      const visibleItems = g.keys.map((k) => byKey[k]).filter(Boolean);
      if (!visibleItems.length) return '';
      const links = visibleItems.map((i) => `
        <a class="gz-nav__link${active === i.key ? ' is-active' : ''}" href="${i.href}">${icon(i.icon)}<span>${esc(L(lang, i.ar, i.en))}</span></a>`).join('');
      return `<div class="gz-nav__group">${esc(L(lang, g.ar, g.en))}</div>${links}`;
    }).join('');
    const unreadG = ctx.unread || 0;
    const side = `<aside class="gz-side gz-glass">
  <a class="gz-brand" href="/">
    <img class="gz-brand__logo" src="${esc(settings.site_logo || '/static/img/baczone-logo.png')}" alt="${esc(settings.site_name)}" width="42" height="42">
    <span><span class="gz-brand__name">${esc(settings.site_name)}</span><span class="gz-brand__sub">${esc(L(lang, settings.site_tagline_ar, settings.site_tagline_en))}</span></span>
  </a>
  <nav class="gz-nav" aria-label="${L(lang, 'الأقسام', 'Sections')}">${nav}</nav>
  <div class="gz-side__foot">
    <a class="gz-btn gz-btn--ghost" href="/notifications" style="width:100%">${icon('bell')}<span>${L(lang, 'الإشعارات', 'Notifications')}</span></a>
    <form method="post" action="/logout" style="margin-top:8px"><button class="gz-btn gz-btn--ghost" style="width:100%" type="submit">${icon('logout')}<span>${L(lang, 'تسجيل الخروج', 'Sign out')}</span></button></form>
    <p style="text-align:center;font-size:11px;color:var(--gz-text-2);margin:10px 0 0">Created by <b>Ahmed</b></p>
  </div>
</aside>`;

    const top = `<header class="gz-top gz-glass">
  <form class="gz-search" action="/search" method="get" role="search">
    ${icon('search')}
    <input type="search" name="q" placeholder="${L(lang, 'دوّر على محاضرة، ملزمة، أو سؤال…', 'Search lectures, files, questions…')}" value="${esc(ctx.query && ctx.query.q ? ctx.query.q : '')}" aria-label="${L(lang, 'بحث', 'Search')}">
  </form>
  <a class="gz-iconbtn" href="/notifications" aria-label="${L(lang, 'الإشعارات', 'Notifications')}" style="position:relative">${icon('bell')}${unreadG ? `<b style="position:absolute;top:3px;inset-inline-start:4px;min-width:16px;height:16px;border-radius:999px;background:#ff5a5a;color:#fff;font-size:9.5px;display:grid;place-items:center">${unreadG > 9 ? '9+' : unreadG}</b>` : ''}</a>
  <button class="gz-iconbtn" data-theme-toggle aria-label="${L(lang, 'تبديل الوضع', 'Toggle theme')}">${theme === 'dark' ? icon('sun') : icon('moon')}</button>
  <a class="gz-avatar" href="/settings" aria-label="${L(lang, 'حسابي', 'My account')}">
    <span class="gz-avatar__img">${esc(user.name.charAt(0))}</span>
    <span><span class="gz-avatar__name">${esc(user.name)}</span><span class="gz-avatar__role">${user.role === 'admin' ? L(lang, 'مشرف الموقع', 'Site admin') : L(lang, 'طالب', 'Student')}</span></span>
  </a>
</header>`;

    const previewBar = previewStudent
      ? `<div style="position:sticky;top:0;z-index:60;display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;padding:8px 14px;background:linear-gradient(90deg,#387BFF,#885BFF);color:#fff;font-size:12.5px">
    ${icon('eye')}<b>${L(lang, 'معاينة كطالب', 'Previewing as a student')}</b>
    <span style="opacity:.9">${L(lang, 'الصفحات شكلها زي ما الطالب بيشوفها — صلاحياتك كمشرف زي ما هي.', 'Pages look exactly as a student sees them — your admin permissions are unchanged.')}</span>
    <a href="/admin/preview-student?off=1" style="background:rgba(255,255,255,.18);border-radius:999px;padding:4px 12px;color:#fff;text-decoration:none">${L(lang, 'رجوع للإدارة', 'Back to admin')}</a>
  </div>`
      : '';
    return `${head}
${previewBar}
<div class="gz-shell">
${side}
<div class="gz-main">
${top}
<main class="gz-page" id="page">${opts.body}</main>
</div>
</div>
<nav class="gz-bottom gz-glass" aria-label="${L(lang, 'التنقل', 'Navigation')}">
  <a href="/" class="${active === 'home' ? 'is-active' : ''}">${icon('home')}<span>${L(lang, 'الرئيسية', 'Home')}</span></a>
  <a href="/library" class="${active === 'library' ? 'is-active' : ''}">${icon('library')}<span>${L(lang, 'مكتبتي', 'Library')}</span></a>
  <a href="/lectures" class="${active === 'lectures' ? 'is-active' : ''}">${icon('play')}<span>${L(lang, 'محاضرات', 'Lectures')}</span></a>
  <a href="/stats" class="${active === 'stats' ? 'is-active' : ''}">${icon('chart')}<span>${L(lang, 'إحصائيات', 'Stats')}</span></a>
  <a href="/settings" class="${active === 'settings' ? 'is-active' : ''}">${icon('gear')}<span>${L(lang, 'حسابي', 'Account')}</span></a>
</nav>
<script src="/static/js/app.js?v=${config.assetVersion}" defer></script>
<script src="/static/js/countdown.js?v=${config.assetVersion}" defer></script>
<script src="/static/js/notify.js?v=${config.assetVersion}" defer></script>
<script src="/static/js/today.js?v=${config.assetVersion}" defer></script>
<script src="/static/js/bp-player.js?v=${config.assetVersion}" defer></script>
${opts.scripts || ''}
</body></html>`;
  }

  const unread = ctx.unread || 0;
  const sidebar = `<aside class="sidebar" id="sidebar">
  <a class="brand" href="/">
    <span class="brand__mark"><img class="brand__logo" src="${esc(settings.site_logo || '/static/img/baczone-logo.png')}" alt="${esc(settings.site_name)}" width="40" height="40"></span>
    <span class="brand__text"><strong>${esc(settings.site_name)}</strong><small>${L(lang, settings.site_tagline_ar, settings.site_tagline_en)}</small></span>
  </a>
  <nav class="nav" aria-label="${L(lang, 'الأقسام', 'Sections')}">${navLinks(ctx, opts.active || '')}</nav>
  <button class="nav__item nav__item--push" id="pushOnSide" type="button" aria-live="polite">
    <span class="nav__ic">${icon('bell')}</span><span class="nav__label">${L(lang, 'فعّل الإشعارات', 'Turn on notifications')}</span>
  </button>
  <div class="sidebar__foot">
    <a class="userchip" href="/settings">
      ${avatar(user)}
      <span class="userchip__text"><strong>${esc(user.name)}</strong><small>${user.role === 'admin' ? L(lang, 'مشرف الموقع', 'Site admin') : L(lang, 'طالب', 'Student')}</small></span>
    </a>
    <form method="post" action="/logout" class="logout-form"><button class="iconbtn" title="${L(lang, 'تسجيل الخروج', 'Sign out')}" aria-label="${L(lang, 'تسجيل الخروج', 'Sign out')}">${icon('logout')}</button></form>
  </div>
</aside>
<div class="scrim" id="scrim" hidden></div>`;

  const topbar = `<header class="topbar">
  <button class="iconbtn topbar__menu" id="menuBtn" aria-label="${L(lang, 'القائمة', 'Menu')}">${icon('menu')}</button>
  <form class="search" action="/search" method="get" role="search">
    ${icon('search')}
    <input type="search" name="q" placeholder="${L(lang, 'ابحث عن درس أو ملزمة أو محاضرة…', 'Search lessons, files, lectures…')}" value="${esc(ctx.query && ctx.query.q ? ctx.query.q : '')}" aria-label="${L(lang, 'بحث', 'Search')}">
  </form>
  <span class="topbar__date" data-today aria-hidden="true">
    <span data-today-full>${esc(todayAr(true))}</span>
    <span data-today-short>${esc(todayAr(false))}</span>
    <span data-today-compact>${esc(todayCompact())}</span>
  </span>
  <div class="topbar__actions">
    <a class="iconbtn" href="/notifications" title="${L(lang, 'الإشعارات', 'Notifications')}" aria-label="${L(lang, 'الإشعارات', 'Notifications')}">${icon('bell')}${unread ? `<span class="dot-badge">${unread > 9 ? '9+' : unread}</span>` : ''}</a>
    <button class="iconbtn" data-theme-toggle title="${L(lang, 'تبديل الوضع', 'Toggle theme')}" aria-label="${L(lang, 'تبديل الوضع', 'Toggle theme')}">${theme === 'dark' ? icon('sun') : icon('moon')}</button>
    <a class="iconbtn" href="/settings?lang=${lang === 'ar' ? 'en' : 'ar'}" title="${L(lang, 'English', 'العربية')}" aria-label="${L(lang, 'تغيير اللغة', 'Change language')}"><span class="langcode">${lang === 'ar' ? 'EN' : 'ع'}</span></a>
    <a class="avatar-link" href="/settings" aria-label="${L(lang, 'حسابي', 'My account')}">${avatar(user)}</a>
  </div>
</header>`;

  return `${head}
<div class="shell">
  ${sidebar}
  <div class="main">
    ${topbar}
    <main class="page" id="page">${motivationInline(ctx, opts)}${opts.body}</main>
    <footer class="foot">
      <span>${esc(settings.site_name)} · ${L(lang, 'اتعلم • راجع • حقق هدفك', 'Learn • Revise • Reach your goal')}</span>
      <span class="foot__dot">·</span>
      <a href="/status">${L(lang, 'حالة الموقع والخدمات', 'Site & service status')}</a>
    </footer>
  </div>
</div>
<script src="/static/js/app.js?v=${config.assetVersion}" defer></script>
<script src="/static/js/countdown.js?v=${config.assetVersion}" defer></script>
<script src="/static/js/notify.js?v=${config.assetVersion}" defer></script>
<script src="/static/js/today.js?v=${config.assetVersion}" defer></script>
<script src="/static/js/bp-player.js?v=${config.assetVersion}" defer></script>
<script src="/static/js/fileoverlay.js?v=${config.assetVersion}" defer></script>
${opts.scripts || ''}
</body></html>`;
}

/* ── shared bits ──────────────────────────────────────────────────── */
function pageHead(ctx, title, subtitle, actions) {
  return `<div class="page-head">
    <div><h1 class="page-title">${esc(title)}</h1>${subtitle ? `<p class="page-sub">${subtitle}</p>` : ''}</div>
    ${actions ? `<div class="page-actions">${actions}</div>` : ''}
  </div>`;
}
function empty(ctx, text, hint) {
  return `<div class="empty">${icon('folder')}<p>${esc(text)}</p>${hint ? `<small>${hint}</small>` : ''}</div>`;
}
function progressBar(pct, color) {
  const v = Math.max(0, Math.min(100, Math.round(pct || 0)));
  return `<div class="progress" role="progressbar" aria-valuenow="${v}" aria-valuemin="0" aria-valuemax="100"><span style="width:${v}%${color ? `;background:${esc(color)}` : ''}"></span></div>`;
}
function badge(text, tone) {
  return `<span class="badge ${tone ? 'badge--' + tone : ''}">${esc(text)}</span>`;
}
function subjectName(subject, lang) { return lang === 'en' ? subject.name_en : subject.name_ar; }

const FILE_KINDS = {
  explanation: { ar: 'ملزمة شرح', en: 'Explanation booklet', icon: 'pdf' },
  exercises: { ar: 'ملزمة تدريبات', en: 'Exercises booklet', icon: 'pdf' },
  lesson_review: { ar: 'مراجعة درس', en: 'Lesson review', icon: 'note' },
  monthly_review: { ar: 'مراجعة شهرية', en: 'Monthly review', icon: 'note' },
  unit_review: { ar: 'مراجعة وحدة', en: 'Unit review', icon: 'note' },
  final_review: { ar: 'مراجعة شاملة', en: 'Full review', icon: 'note' },
  exam: { ar: 'امتحان', en: 'Exam', icon: 'exam' },
  model_exam: { ar: 'نموذج استرشادي', en: 'Guidance model', icon: 'exam' },
  summary: { ar: 'ملخص', en: 'Summary', icon: 'note' },
  worksheet: { ar: 'ورقة عمل', en: 'Worksheet', icon: 'note' },
  laws: { ar: 'ملف قوانين', en: 'Laws sheet', icon: 'note' },
  other: { ar: 'ملف PDF', en: 'PDF file', icon: 'pdf' },
};
function kindLabel(kind, lang) {
  const k = FILE_KINDS[kind] || FILE_KINDS.other;
  return L(lang, k.ar, k.en);
}
function kindIcon(kind) { return (FILE_KINDS[kind] || FILE_KINDS.other).icon; }

module.exports = {
  esc, L, n, fmtDuration, fmtSize, fmtDate, fmtRelative, icon, ICONS, NAV, countdownCard, examTarget,
  layout, navLinks, avatar, avatarRow, pageHead, empty, progressBar, badge, subjectName, mediaGrid,
  FILE_KINDS, kindLabel, kindIcon, avatarInitial: (u) => ((u && u.name) || '?').charAt(0),
};
