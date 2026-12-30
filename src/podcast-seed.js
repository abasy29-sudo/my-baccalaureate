'use strict';
/* بودكاست «عقلية» — حلقة المذاكرة والتحصيل بس.
   القناة: مُنعم - Moneim (UCXCW1dYyu-PAUDx8MMr19Yw). كل حلقة هنا اتأكدنا من عنوانها على يوتيوب
   إنها عن المذاكرة أو التركيز أو الوقت والإنتاجية؛ حلقات الزواج والتربية والاكتئاب
   والعلاقات برّه القسم. التشغيل من يوتيوب نفسه (embed) — مفيش أي ملف صوت على السيرفر. */
const CHANNEL = 'https://www.youtube.com/@Moneim';
const CATEGORIES = [
  { key: 'study', ar: 'المذاكرة والتحصيل', en: 'Studying' },
  { key: 'focus', ar: 'التركيز والعقل', en: 'Focus' },
  { key: 'time', ar: 'الوقت والإنتاجية', en: 'Time & output' },
];

const EPISODES = [
  { yt: '2mSZ-fyAnl4', cat: 'study', ar: 'ازاي تدمن المذاكرة والروتين؟', en: 'How to get addicted to studying' },
  { yt: 'xH-CUDGuxoA', cat: 'study', ar: 'ازاي تجبر نفسك على المذاكرة لفترات طويلة', en: 'Studying for long stretches' },
  { yt: 'vRKUF0Be63A', cat: 'study', ar: 'لو أنت طالب.. الـ١٠ حاجات دول هيغيروا حياتك', en: '10 things every student should know' },
  { yt: 'd5wMc1xtDZI', cat: 'focus', ar: 'ازاي ترجع تركز زي زمان؟', en: 'Getting your focus back' },
  { yt: 'd6nresw4O1I', cat: 'focus', ar: 'ازاي تتحكم بعقلك وتجبره يعمل اللي انت عايزه', en: 'Taking control of your mind' },
  { yt: '0PR79hx6roY', cat: 'focus', ar: 'اعمل كده وهتخلص من تعفن الدماغ للأبد', en: 'Clearing brain rot' },
  { yt: 'SY4NrUF8b-w', cat: 'focus', ar: 'عن التسويف والكسل وضعف الإرادة', en: 'Procrastination and weak will' },
  { yt: '7JSCqtLQdnM', cat: 'time', ar: 'دليلك الكامل لتنظيم الوقت', en: 'A full guide to managing time' },
  { yt: '73H9RvtX7Js', cat: 'time', ar: 'ازاي تحول وقتك الضائع لسر الإنجاز', en: 'Turning wasted time into output' },
  { yt: 'prwDd1d-9oo', cat: 'time', ar: 'مش هتحتاج غير الفيديو ده عشان تتعلم أي حاجة في أسرع وقت', en: 'Learning anything faster' },
  { yt: '6LtWw7zhm_4', cat: 'time', ar: 'مش هتحتاج غير الفيديو ده عشان تستغل الإجازة', en: 'Making the holiday count' },
  { yt: 'yt8HkqvcfyE', cat: 'time', ar: 'عن الإنتاجية ورحلة السعي وثانوية عامة', en: 'Productivity and the school years' },
];

module.exports = { CHANNEL, CATEGORIES, EPISODES };
