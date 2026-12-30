'use strict';
/* History (التاريخ الوطني) lectures by حسن رضوان («تاريخاوي»), second baccalaureate only,
 split into the three units the channel teaches. Every YouTube id here was checked with
 YouTube's oEmbed endpoint: the author is «Hassan_Radwan_تاريخاوي» and the title is a
 تانية بكالوريا lecture. Nothing from تالتة ثانوي is included.

 The units hold the lessons; المراجعات and حل التقييمات are separate خانات so the
 revision and assessment-solving videos do not get mixed into the lesson order. */
const SUBJECT_SLUG = 'history';

function sec(t) {
 return String(t).split(':').map((n) => Number(n) || 0).reduce((a, n) => a * 60 + n, 0);
}

const TEACHERS = [
 {
 name: 'حسن رضوان',
 channel_url: 'https://www.youtube.com/@Tarekhawy',
 chapters: [
 { name: 'الوحدة الأولى', term: 'term1', sort: 0, items: [
 ['بناء الدولة المصرية الحديثة — الدرس الأول، الجزء الأول', '1:22:19', 'mpKSek_4q9g'],
 ['بناء الدولة المصرية الحديثة — الدرس الأول، الجزء الثاني', '1:00:58', 'RRJxXMziEJc'],
 ['الدولة المصرية ومقاومة الاحتلال — الدرس الثاني', '46:50', 'gXymAGg_k3c'],
 ['التحولات الكبرى في مصر في العصر الوسيط — الدرس الثالث', '1:50:36', 'LpYhSoErybU'],
 ['التحولات الكبرى في العصر الحديث — الدرس الرابع', '2:00:41', 'MokiA5f9LjU'],
 ] },
 { name: 'الوحدة الثانية', term: 'term1', sort: 1, items: [
 ['شرح الدرس الأول', '1:47:55', 'ymIW0_CqAgM'],
 ['شرح الدرس الثاني', '1:22:36', '0RrO1tUG7AI'],
 ['شرح وحل تقييمات الدرس الثاني', '54:46', 'b43ckCcfBLU'],
 ['شرح الدرس الثالث', '1:55:00', 'OFThrGMGJ8Y'],
 ['شرح الدرس الرابع', '1:20:12', 'GP7htcHrPqQ'],
 ] },
 { name: 'الوحدة الثالثة', term: 'term1', sort: 2, items: [
 ['مخطط الاستعمار في الوطن العربي — الدرس الأول', '1:42:33', 'OJx2-EBlchA'],
 ['الاحتلال البريطاني والإسباني — الدرس الثاني', '1:12:48', 'c4LkLZEcGnU'],
 ['مرتكزات الدور المصري — الدرس الثالث', '1:04:10', 'SLYAtjUIwxo'],
 ['دور مصر في حركات التحرر الوطني — ختام الترم الأول', '1:12:23', 'a67kXKAvijA'],
 ] },
 { name: 'المراجعات', term: 'term1', sort: 3, items: [
 ['مراجعة نص المنهج — أول ٣ دروس في الوحدة الأولى', '3:22:51', 'PdnntmcaRRM'],
 ['فرنسا وإنجلترا في مصر — مراجعة نص المنهج', '4:44:43', 'g4k5Fu8H0KQ'],
 ] },
 { name: 'حل التقييمات', term: 'term1', sort: 4, items: [
 ['ورشة حل وشرح تقييمات الوحدة الأولى', '6:44:44', 'AkovgXA321I'],
 ['حل تقييمات الدرس الأول — الوحدة الثانية', '1:57:59', 'bs9emO2Kt7Q'],
 ['حل تقييمات الدرس الثالث — الوحدة الثانية', '1:12:10', 'gTzc0RvSVjo'],
 ] },
 ],
 },
];

module.exports = { SUBJECT_SLUG, TEACHERS, sec };
