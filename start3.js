'use strict';
/* نقطة تشغيل المنصة + بوت تليجرام (bot-v2).
   الموقع هو الأساس: لو البوت وقع أو التوكن مش موجود، الموقع بيفضل شغال. */
require('./server.js');

try {
  require('./src/telegram-bot/bot-v3').start();
} catch (e) {
  console.error('[tg] تعذّر تشغيل بوت تليجرام:', e && e.message);
}
