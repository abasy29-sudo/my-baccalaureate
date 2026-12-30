'use strict';
/* Physics lectures by three teachers, seeded once per deploy.
 Every YouTube id here was checked with YouTube's oEmbed endpoint and the
 returned title matches the teacher's own channel.

 Chapters are content types: الفصل الأول / الفصل الثاني hold the lessons, and
 المراجعات / حل التقييمات / حل كتاب الوافي hold the recurring extra content, so
 every teacher gets his own خانات inside the physics section. */
const SUBJECT_SLUG = 'physics';

function sec(t) {
 return String(t).split(':').map((n) => Number(n) || 0).reduce((a, n) => a * 60 + n, 0);
}

const TEACHERS = [
 {
 name: 'حسام خليل',
 channel_url: 'https://www.youtube.com/@HKhPhysics',
 chapters: [
 { name: 'الفصل الأول', term: 'term1', sort: 0, items: [
 ['متجهات السرعة والسرعة النسبية', '1:29:11', 'mkGyk0QTQS0'],
 ['المقذوفات', '1:07:28', '3FfKycn_87E'],
 ['المقذوفات بزاوية + حل أسئلة التقييمات', '1:28:32', 'GzcA99ycDnI'],
 ['عزم القوة + حل أسئلة على المقذوفات', '1:53:12', 'rH2sIhKas4w'],
 ['اتزان القوى', '1:20:20', '285t7k8KA6c'],
 ['القدرة والكفاءة', '1:21:48', 'IArMTy4fuAE'],
 ['كمية التحرك والدفع', '1:30:58', 'a02cAaC4ZgQ'],
 ['قانون حفظ كمية التحرك', '1:20:54', '9_TlsQVoUiw'],
 ['كمية التحرك والطاقة الميكانيكية', '43:53', 'aiH0dXlhOhc'],
 ['الحركة الدائرية', '1:22:08', 'IV1pR8qtsGM'],
 ['الحركة الدائرية الأفقية والرأسية', '1:24:59', '0TIR3Qcq1dU'],
 ['قوانين كبلر والجاذبية الكونية', '39:25', 'hJFI0O_27_g'],
 ] },
 { name: 'المراجعات', term: 'term1', sort: 2, items: [
 ['مراجعة الفصل الأول', '1:42:50', 'oz1evXv_h9g'],
 ] },
 { name: 'حل التقييمات', term: 'term1', sort: 3, items: [
 ['حل أسئلة التقييمات — مراجعة أكتوبر', '1:16:42', 'lFvsF9eIUYo'],
 ] },
 ],
 },
 {
 name: 'فارس العناني',
 channel_url: 'https://www.youtube.com/@fareselanaany',
 chapters: [
 { name: 'الفصل الأول', term: 'term1', sort: 0, items: [
 ['متجهات السرعة والسرعة النسبية', '1:10:19', 'BPuXwLE0sc4'],
 ['حركة المقذوفات الأفقية', '1:23:42', 'NMsm0U6hwvU'],
 ['حركة المقذوفات بزاوية', '1:13:37', 'yfPGNv8JQRM'],
 ['عزم القوة (شرح وحل)', '57:38', 'kT67fs8yZSk'],
 ['اتزان القوى', '1:14:15', 'zXbP_LUJlIU'],
 ['القدرة والكفاءة', '1:06:02', '1LrIJDMy6As'],
 ['كمية التحرك والدفع', '1:03:47', 'aNFoGkUMGKc'],
 ['حفظ كمية الحركة', '1:00:40', 'yrsp9kRJMho'],
 ['كمية التحرك والطاقة الميكانيكية', '1:09:34', 'KN4tfLjQUxQ'],
 ['الحركة الدائرية المنتظمة والقوة المركزية', '1:21:05', '-ZFQGf6yi1o'],
 ['الحركة الدائرية الأفقية والرأسية', '1:09:40', '5_ldXd1Mf4g'],
 ['قوانين كبلر والجاذبية الكونية', '59:05', 'RQMp4I9oXNA'],
 ] },
 { name: 'الفصل الثاني', term: 'term1', sort: 1, items: [
 ['الحركة التوافقية البسيطة', '52:04', 'FBNcoqMDK_A'],
 ['البندول الزنبركي', '41:37', 'tWTcsgZ18T4'],
 ['البندول البسيط', '45:28', '3qINdWOLE_Q'],
 ['الموجات الجيبية', '57:50', '6Rm0BTS61Xg'],
 ['تداخل الموجات والموجات الموقوفة', '53:15', 'vcPFlWWsYA0'],
 ['انكسار الموجات', '1:09:01', 'iYQhvO6Gyh4'],
 ['تداخل موجات الصوت', '57:51', 'NzZE2IySAO8'],
 ] },
 ],
 },
 {
 name: 'عادل بسيوني',
 channel_url: 'https://www.youtube.com/@hacker_Elfizia',
 site_url: 'https://adelsayed411.github.io/HackerElfizia/sec2-bac.html',
 chapters: [
 { name: 'الفصل الأول', term: 'term1', sort: 0, items: [
 ['متجهات السرعة والسرعة النسبية', '1:21:50', 'OHJEkR5UIbA'],
 ['حركة المقذوفات الأفقية', '1:06:07', 'MG9WqLzFcPY'],
 ['حركة المقذوفات بزاوية', '1:22:56', 'zonBe4sdlhE'],
 ['عزم القوة', '54:47', 'oi9skMKpwUA'],
 ['اتزان القوى', '1:15:52', 'CsDNXvtTiT8'],
 ['القدرة والكفاءة', '1:11:28', 'T7AijAm8bLk'],
 ['كمية التحرك والدفع', '48:37', 'XYixSpwnsMw'],
 ['حفظ كمية الحركة', '1:17:19', 'vsCF-TmFEqI'],
 ['كمية التحرك والطاقة الميكانيكية', '1:15:44', 'yWIRzYvl_vU'],
 ['الحركة الدائرية المنتظمة والقوة المركزية', '55:16', '2E9B5joqKHk'],
 ['الحركة الدائرية الأفقية والرأسية', '59:41', 'tL7QSF_deaA'],
 ['قوانين كبلر والجاذبية الكونية', '1:33:02', 'UlhqI6SZTtA'],
 ] },
 { name: 'الفصل الثاني', term: 'term1', sort: 1, items: [
 ['الحركة التوافقية البسيطة', '50:23', 'C2rWreCN1Kg'],
 ['البندول الزنبركي', '1:09:55', 'qcdtu0lpDw8'],
 ['البندول البسيط', '37:43', 'zGP9z_Q8zN8'],
 ['الموجات الجيبية', '1:01:40', '-oSMcJWGlSc'],
 ['تداخل الموجات والموجات الموقوفة', '1:01:59', 'JN9Kig-pRz4'],
 ['انكسار الموجات', '1:12:13', 'F0oj6z5OTJ0'],
 ['تداخل موجات الصوت', '42:10', '6cb1JYkkWW0'],
 ['تأثير دوبلر', '1:23:30', 'x-vEg5OSCss'],
 ['انكسار الضوء والانعكاس الكلي', '1:03:54', 'HZNjnqZkf-A'],
 ['العدسات والصور', '1:29:52', 'gk19iyj7DYc'],
 ['تجربة الشق المزدوج ليونج', '59:28', '-qLDilGmkXo'],
 ] },
 { name: 'المراجعات', term: 'term1', sort: 2, items: [
 ['مراجعة الفصل الثاني في ساعتين', '2:17:44', 'M0hPjGlSZRE'],
 ] },
 { name: 'حل التقييمات', term: 'term1', sort: 3, items: [
 ['حل تقييمات نوفمبر: من الدرس الخامس للثاني عشر', '2:01:24', 'TTwEnljv5FA'],
 ['حل التقييم العاشر: الحركة الدائرية والقوة المركزية', '27:27', 'v0yE9dm8l6s'],
 ] },
 { name: 'حل كتاب الوافي', term: 'term1', sort: 4, items: [
 ['حل كتاب الوافي: الدرس الأول السرعة النسبية', '1:10:20', '7IMYZtneCFU'],
 ['حل كتاب الوافي: الدرس الثاني المقذوفات الأفقية', '1:12:25', 'k5WnDQRA8Ps'],
 ['حل كتاب الوافي: الدرس الثالث حركة المقذوفات بزاوية', '1:11:33', 'WinCFmGdvfw'],
 ['حل كتاب الوافي: الدرس الرابع عزم القوة', '1:16:14', 'hasCeSDglFo'],
 ['حل كتاب الوافي: الدرس الخامس اتزان القوى', '2:09:52', 'wI9kQ01xLpE'],
 ['حل كتاب الوافي: الفصل الثاني، الدرس الأول الحركة التوافقية البسيطة', '1:03:08', 'YcPzHJb81bY'],
 ] },
 ],
 },
];

module.exports = { SUBJECT_SLUG, TEACHERS, sec };
