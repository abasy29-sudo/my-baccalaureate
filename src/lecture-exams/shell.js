'use strict';
/**
 * Page shell for the lecture-exam pages.
 *
 * The markup mirrors the live site (sidebar + topbar + footer, same class names)
 * so the exam pages look native. `assetBase` lets the same code run against the
 * real site ('' -> same origin) or a local dev server that proxies the live CSS.
 */
const NAV = require('./nav-data');

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function navHtml(activeHref, base) {
  return NAV.map((item) => {
    const href = base && item.href.startsWith('/lecture-exams') ? base + item.href.slice('/lecture-exams'.length) : item.href;
    const active = href === activeHref || item.href === activeHref ? ' is-active' : '';
    return `<a class="nav__item${active}" href="${esc(href)}"><span class="nav__ic">${item.svg}</span><span class="nav__label">${esc(item.label)}</span></a>`;
  }).join('');
}

function shell({ title, content, opts, activeHref = '/exams', pageScript = '', bodyClass = 'page-body' }) {
  const base = opts.assetBase || '';
  /* الهوية من الإعدادات (قابلة للتغيير من لوحة المشرف) — مفيش اسم مكتوب في الصفحة */
  let B = { name: 'Bac Zone 2027', taglineAr: 'اتعلم • راجع • حقق هدفك', logo: '/static/img/baczone-logo.svg', accent: '#2563ff' };
  try { B = { ...B, ...require('../brand').brand() }; } catch (e) {}
  return `<!doctype html>
<html lang="ar" dir="rtl" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#060b1c">
<title>${esc(title)} · ${esc(B.name)}</title>
<link rel="icon" href="${base}/static/img/favicon-32.png" sizes="32x32" type="image/png">
<link rel="stylesheet" href="${base}/static/css/app.css">
<link rel="stylesheet" href="${opts.basePath}/exam.css">
<script>try{var t=localStorage.getItem('mb-theme');if(t)document.documentElement.dataset.theme=t;}catch(e){}</script>
</head>
<body class="${bodyClass}" style="--brand:${esc(B.accent)}">
<div class="bg-glow" aria-hidden="true"></div>
<div class="shell">
  <aside class="sidebar" id="sidebar">
    <a class="brand" href="/">
      <span class="brand__mark"><img class="brand__logo" src="${base}${esc(B.logo)}" alt="${esc(B.name)}" width="40" height="40"></span>
      <span class="brand__text"><strong>${esc(B.name)}</strong><small>${esc(B.taglineAr)}</small></span>
    </a>
    <nav class="nav" aria-label="الأقسام">${navHtml(activeHref, opts.basePath)}</nav>
  </aside>
  <div class="main">
    <header class="topbar">
      <button class="iconbtn topbar__menu" id="menuBtn" aria-label="القائمة"><svg class="ic " viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"></path></svg></button>
      <form class="search" action="/search" method="get" role="search">
        <svg class="ic " viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"></circle><path d="m16 16 4.5 4.5"></path></svg>
        <input type="search" name="q" placeholder="ابحث عن درس أو ملزمة أو محاضرة…" aria-label="بحث">
      </form>
      <span class="topbar__date" aria-hidden="true"><span data-today-full="">امتحانات المحاضرات</span></span>
      <div class="topbar__actions">
        <button class="iconbtn" data-theme-toggle="" title="تبديل الوضع" aria-label="تبديل الوضع"><svg class="ic " viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4"></path></svg></button>
        <a class="avatar-link" href="/settings" aria-label="حسابي"><span class="avatar" style="display:grid;place-items:center;font-weight:700;font-size:15px">ط</span></a>
      </div>
    </header>
    <main class="page" id="page">
${content}
    </main>
    <footer class="foot">${esc(B.name)} · <a href="/status">حالة الموقع والخدمات</a></footer>
  </div>
</div>
<script src="${base}/static/js/app.js"></script>
${pageScript}
</body>
</html>`;
}

module.exports = { shell, esc };
