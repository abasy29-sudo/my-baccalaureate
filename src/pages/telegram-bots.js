'use strict';
const { L, layout, pageHead } = require('../views');

const BOTS = [
  {
    name: 'Bac Zone 2027',
    handle: '@BacZone2027_bot',
    href: 'https://t.me/BacZone2027_bot',
    image: '/static/img/telegram-baczone.svg',
    altAr: 'رسم أصلي لكتب دراسية ونجمة بكالوريا بألوان Bac Zone 2027',
    altEn: 'Original Bac Zone 2027 study and baccalaureate illustration',
    descAr: 'محاضرات وامتحانات، المكتبة الصوتية، «ذاكر والعب»، وتحديثات المنصة.',
    descEn: 'Lectures and exams, the audio library, Study & Play, and platform updates.',
  },
  {
    name: 'Files zone pdf',
    handle: '@Files1zonepdf_bot',
    href: 'https://t.me/Files1zonepdf_bot',
    image: '/static/img/telegram-files.svg',
    altAr: 'رسم أصلي لملفات PDF وأدوات دمج وتقسيم',
    altEn: 'Original illustration of PDF files with merge and split tools',
    descAr: 'أدوات ملفات: دمج وتقسيم وضغط PDF، وتحويل الصور إلى PDF والعكس.',
    descEn: 'File tools: merge, split, and compress PDFs, and convert images to and from PDF.',
  },
];

function telegramBotsPage(ctx) {
  const { lang } = ctx;
  const cards = BOTS.map((bot) => `
    <article class="gz-card gz-tg-bot">
      <img class="gz-tg-bot__art" src="${bot.image}" alt="${L(lang, bot.altAr, bot.altEn)}" width="640" height="360" loading="lazy">
      <div class="gz-tg-bot__body">
        <span class="gz-tg-bot__eyebrow">${L(lang, 'بوت تيليجرام', 'Telegram bot')}</span>
        <h2>${bot.name}</h2>
        <p class="gz-tg-bot__handle" dir="ltr">${bot.handle}</p>
        <p class="gz-tg-bot__desc">${L(lang, bot.descAr, bot.descEn)}</p>
        <a class="gz-btn gz-btn--primary gz-tg-bot__button" href="${bot.href}" target="_blank" rel="noopener noreferrer">
          <span>${L(lang, 'افتح البوت على تيليجرام', 'Open bot on Telegram')}</span>
          <span aria-hidden="true">↗</span>
        </a>
      </div>
    </article>`).join('');
  const body = `
    <section class="gz-card gz-tg-intro">
      <span class="gz-kicker">${L(lang, 'خدمات Bac Zone 2027', 'Bac Zone 2027 services')}</span>
      <h1>${L(lang, 'بوتاتنا على تليجرام', 'Our Telegram bots')}</h1>
      <p>${L(lang, 'افتح البوت اللي يناسبك واستخدمه من تيليجرام.', 'Open the bot you need and use it in Telegram.')}</p>
    </section>
    <section class="gz-tg-grid" aria-label="${L(lang, 'بوتات تيليجرام', 'Telegram bots')}">${cards}</section>`;
  return layout(ctx, { title: L(lang, 'بوتاتنا على تليجرام', 'Our Telegram bots'), active: 'telegram-bots', body, glass: true });
}

module.exports = { telegramBotsPage };
