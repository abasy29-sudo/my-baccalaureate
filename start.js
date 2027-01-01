'use strict';
/* نقطة تشغيل المنصة + بوت تليجرام مع بعض.
   الموقع هو الأساس: لو البوت وقع أو التوكن مش موجود، الموقع بيفضل شغال. */
require('./server.js');

try {
  require('./src/telegram-bot').start();
} catch (e) {
  console.error('[tg] تعذّر تشغيل بوت تليجرام:', e && e.message);
}

/* بوت أدوات الملفات (بوت منفصل بتوكن خاص) */
try {
  require('./src/files-bot').start();
} catch (e) {
  console.error('[filesbot] تعذّر تشغيل بوت الملفات:', e && e.message);
}
