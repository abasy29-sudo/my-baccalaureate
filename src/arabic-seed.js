'use strict';
/* Arabic lectures by محمد رمضان («أسطورة العربي»), second baccalaureate only.
   Every YouTube id here was checked with YouTube's oEmbed endpoint: the returned
   title is a تانية بكالوريا lecture and the author is «أسطورة العربي | محمد رمضان».
   Nothing from أولى بكالوريا, تالتة ثانوي, or the prep grades is included. */
const SUBJECT_SLUG = 'arabic';

function sec(t) {
  return String(t).split(':').map((n) => Number(n) || 0).reduce((a, n) => a * 60 + n, 0);
}

const TEACHERS = [
  {
    name: 'محمد رمضان',
    channel_url: 'https://www.youtube.com/@mr_m0hamed_ramadan',
    chapters: [
      { name: 'النحو', term: 'term1', items: [
        ['أقوى شرح نحو الترم الأول كامل', '1:48:04', 'ZMeZDvSywok'],
        ['الأسماء الخمسة — الدرس الأول', '24:56', 'WjIbHbcpYho'],
        ['الممنوع من الصرف', '29:18', 'atQRBambiMw'],
        ['النعت الحقيقي والسببي — الدرس الثالث', '48:18', '5mz3uu1Ul48'],
        ['البدل وأنواعه', '31:08', 'oWJMhZ-WYUk'],
        ['العطف', '30:16', 'tUcZLSA2abw'],
      ] },
      { name: 'النصوص', term: 'term1', items: [
        ['شرح النصوص المعلوماتية بالكامل', '1:30:43', 'XR6EtqJI_zg'],
        ['ورشة بكالوريا من الصفر — الوحدة الأولى والمقالي والنصوص', '1:44:53', 'QiHIkAjtJ58'],
        ['شرح الوحدة الثانية بالكامل', '1:35:43', '0s1i-Y84yiE'],
        ['التقنية والرأي العام — الدرس الأول، الوحدة الثانية', '35:47', '1AUBTSYFgl8'],
        ['بين الذوق والعقل — الدرس الثاني، الوحدة الثانية', '35:18', '6sHZlbB4xSQ'],
        ['أثر الكلمة وحفظ اللسان — الدرس الثالث، الوحدة الثانية', '31:21', 'mp6Weg-Ljr0'],
        ['حقوق الإنسان بين العالمية والخصوصية — الدرس الأول، الوحدة الثالثة', '25:54', 'qXPLwtJmr74'],
        ['الحرية الفكرية — الدرس الثاني، الوحدة الثالثة', '27:37', 'MDdiD-YC2bY'],
        ['أخي الإنسان — الدرس الثالث، الوحدة الثالثة', '21:03', 'Rj0yr9TOO-8'],
        ['الإيجاز والإطناب — الوحدة الثانية، الوظيفة الحجاجية', '1:02:30', 'ozXE5UdUpuM'],
      ] },
      { name: 'المراجعات', term: 'term1', items: [
        ['مراجعة نص منهج النحو', '1:23:11', 'q14Bz6MjrjU'],
        ['مراجعة الوحدة الأولى — نحو وبلاغة ونصوص', '1:21:42', '5FKHt0c8Wno'],
        ['مراجعة شهر أكتوبر — الوحدة الأولى كاملة', '59:43', 'VY5sjX7YgmM'],
        ['مراجعة شهر أكتوبر وحل تقييمات الوزارة', '54:44', 'kLBvrPhrVz0'],
        ['امتحان نوفمبر — أسئلة على النحو', '18:45', 'sk3P_zL7qEg'],
        ['كبسولة نوفمبر — قفل امتحان العربي', '22:05', 'BPs57uOhSco'],
        ['مراجعة شهر نوفمبر كاملة', '3:30:48', 't41qtgNF8qU'],
        ['مراجعة نوفمبر — الوحدة الثانية نصوص وبلاغة', '1:16:32', 'Kv9uJ0utSG8'],
        ['مراجعة الوحدة الثالثة بالكامل', '1:12:54', 'T02NJ_ubkb8'],
        ['مراجعة البلاغة بالكامل', '1:55:58', 'I3OJHQ7JejE'],
        ['ورشة حل المقالي', '1:38:47', 'zryyPT8QS3Q'],
      ] },
    ],
  },
  {
    name: "محمد صلاح",
    tier: 'top',
    channel_url: 'https://www.youtube.com/@mohamedsalah.basthalk',
    chapters: [
      { name: 'روائع الأدب', term: 'term1', sort: 0, items: [
        ["قصة الأرض", '', 'gylGlHFadmo'],
        ["قصة كفاح طيبة", '', 'k0hYZh2P_u4'],
        ["قصة عودة الروح", '', '9HPehEfPWqY'],
        ["قصة حكايات الغريب", '', 'hvqGyNibVdk'],
      ] },
      { name: 'المراجعات', term: 'term1', sort: 1, items: [
        ["مراجعة شهر أكتوبر — المراجعة الشهرية الأولى", '', 'vigQbRS47wM'],
        ["مراجعة الشهر الثاني", '', '_lxUvqHJvzU'],
      ] },
      { name: 'تأسيس النحو', term: 'term1', sort: 2, items: [
        ["المحاضرة التأسيسية في النحو", '', '1l6-MzGJ5DA'],
      ] },
    ],
  },
  {
    name: "رضا الفاروق",
    channel_url: 'https://www.youtube.com/@redaelfaroukofficial',
    chapters: [
      { name: 'الخلاصات', term: 'term1', sort: 0, items: [
        ["خلاصة المحاضرة الأولى — الأسماء الخمسة", '', 'iYQBUGIQU44'],
        ["خلاصة المحاضرة الثانية — بلاغة الأساليب", '', 'tTf8dmT1Y8g'],
        ["خلاصة المحاضرة الثالثة — كان وأخواتها والإحياء والبعث والاستعارة", '', '1PWojVwjges'],
        ["إزاي تفهم النص المعلوماتي؟ — كورس تأسيسي", '', 'v5dQBccCw2s'],
      ] },
    ],
  },

];

module.exports = { SUBJECT_SLUG, TEACHERS, sec };
