'use strict';
/* English lectures by مستر انجلش (@mr.mohamedshaaban) and عمرو رجب (@amroragab), second baccalaureate
   (تانية بكالوريا) only,
   first term. Every id was checked against the channel's own listing and YouTube's oEmbed:
   the author is «مستر محمد شعبان» and the title names تانية بكالوريا / الصف الثاني الثانوي.
   Nothing from أولى ثانوي, إعدادي, or the old 2026 curriculum is included.

   Chapters are content types: Unit 1..5 hold the lessons, and قصة The Lost World,
   المراجعات, حل التقييمات and حل كتاب المعاصر hold the recurring extra content. */
const SUBJECT_SLUG = 'english';

function sec(t) {
 return String(t).split(':').map((n) => Number(n) || 0).reduce((a, n) => a * 60 + n, 0);
}

const TEACHERS = [
 {
 name: 'مستر انجلش',
 channel_url: 'https://www.youtube.com/@mr.mohamedshaaban',
 chapters: [
 { name: 'Unit 1', term: 'term1', sort: 0, items: [
 ['شرح وحل جرامر Unit 1 Lesson 1', '1:06:02', 'UdqZzGugjvA'],
 ['شرح وحل Unit 1 Lesson 1', '30:02', 'u0OqTgxSLoU'],
 ['قراءة كلمات Unit 1 Lesson 2', '19:54', 'wSSZCFy93-I'],
 ['قراءة كلمات Unit 1 Lesson 3', '21:36', 'Ia--VRGEo94'],
 ['قراءة كلمات Unit 1 Lesson 4&5', '20:54', 'rYM7T7VP5E0'],
 ] },
 { name: 'Unit 2', term: 'term1', sort: 1, items: [
 ['شرح جرامر Unit 2', '16:18', 'fCiTasfIwDs'],
 ['قراءة كلمات Unit 2 Lesson 1', '28:01', 'YQzhmfMrO4k'],
 ['شرح وحل Unit 2 Lesson 1&2', '2:56:58', 'ez2KeO9RBRM'],
 ['قراءة كلمات Unit 2 Lesson 2', '18:30', 'bGcjrBOAJs8'],
 ['قراءة كلمات Unit 2 Lesson 3', '12:17', 'UEoCQrMMv9I'],
 ['قراءة كلمات Unit 2 Lesson 4&5', '17:53', 'aJSg07bYbi0'],
 ] },
 { name: 'Unit 3', term: 'term1', sort: 2, items: [
 ['شرح جرامر Unit 3 Lesson 1: Prepositional Phrases', '18:17', 'dQ0orF86r3c'],
 ['قراءة كلمات Unit 3 Lesson 1', '16:29', 'Z6Uo9On-I5o'],
 ['شرح وحل Unit 3 Lesson 2', '53:30', 'bMsVitYOB5o'],
 ['شرح جرامر Unit 3 Lesson 3: Concession Clauses', '26:33', 'hkKxLVWjeDU'],
 ['شرح وحل Unit 3 Lesson 3', '1:20:58', 'tJz95l1Z_og'],
 ['شرح وحل Unit 3 Lesson 4&5', '1:17:11', '5nIHzcKU59E'],
 ] },
 { name: 'Unit 4', term: 'term1', sort: 3, items: [
 ['شرح جرامر Unit 4: Fronting', '26:55', 'KpK2xzUQ0lw'],
 ['قراءة كلمات Unit 4 Lesson 2', '28:45', 'jqPVc4OIMrw'],
 ['شرح وحل Unit 4 Lesson 2&3', '2:50:09', 'TR-yWnVbA-g'],
 ['قراءة كلمات Unit 4 Lesson 3', '19:39', 'xXKXXsdCGk8'],
 ['شرح جرامر Unit 4 Lesson 4&5: Present Perfect', '31:19', 'BcwAr4nfN6Y'],
 ['قراءة كلمات Unit 4 Lesson 4&5', '19:14', '7uVZe6Tx050'],
 ['شرح وحل Unit 4 Lesson 4&5', '3:15:57', 'DezjFqpZfb4'],
 ] },
 { name: 'Unit 5', term: 'term1', sort: 4, items: [
 ['شرح جرامر Unit 5: Cause and Effect Structures', '18:58', 'szT-_6eXNyY'],
 ['قراءة كلمات Unit 5 Lesson 1', '22:55', 'uLEy2_4EtDk'],
 ['شرح وحل Unit 5 Lesson 1: Greenhouse Effects', '2:49:07', 'cSXvUclDLsA'],
 ['شرح جرامر Unit 5 Lesson 2: Modal Verbs', '35:57', 'GNvU-f_wQXE'],
 ['قراءة كلمات Unit 5 Lesson 2', '26:24', 'f3WJ9BJrz_g'],
 ['شرح وحل Unit 5 Lesson 2', '3:02:13', 'HlQbYraSmeQ'],
 ['شرح جرامر Unit 5 Lesson 3: Adverbials of Degree and Frequency', '35:22', 'N_13D-uxVXw'],
 ['قراءة كلمات Unit 5 Lesson 3', '16:44', '3nrr-Ja26as'],
 ['شرح وحل Unit 5 Lesson 3', '2:31:37', 'jNdYjH9TU7Y'],
 ['قراءة كلمات Unit 5 Lesson 4&5: Vocabulary', '25:51', 'XE1QUYubHXw'],
 ] },
 { name: 'قصة The Lost World', term: 'term1', sort: 5, items: [
 ['شرح Chapter 1: قصة The Lost World', '36:58', '-T30ZRuTiB8'],
 ['شرح Chapter 2: قصة The Lost World', '37:00', 'PrGhkw8Qs_E'],
 ['شرح Chapter 3: قصة The Lost World', '49:02', 'eZ5Qrh9xFG4'],
 ['شرح Chapter 4: قصة The Lost World', '42:17', 'tAKPbLsCa5E'],
 ['شرح Chapter 5: قصة The Lost World', '40:42', 'IiLi23_28YI'],
 ] },
 { name: 'المراجعات', term: 'term1', sort: 6, items: [
 ['مراجعة جرامر الترم الأول كاملة', '4:07:05', 'UY64rOB0DTs'],
 ] },
 { name: 'حل التقييمات', term: 'term1', sort: 7, items: [
 ['حل تقييمات الأسبوع الأول', '32:10', 'gwpLFn20QYM'],
 ['حل تقييمات الأسبوع الثاني', '33:19', 'sG38vEYqEB8'],
 ['حل تقييمات الأسبوع الثالث', '38:50', 'EeTGiOZSN4s'],
 ['حل تقييمات الأسبوع الرابع', '32:59', 'cfxsDEMJSUQ'],
 ['حل تقييمات الأسبوع الخامس', '30:49', 'BvzJK4NSzZs'],
 ['حل تقييمات الأسبوع السادس', '39:03', 'X7e6chy0U4o'],
 ['حل تقييمات الأسبوع السابع', '29:34', 'JJrvZPLzd8A'],
 ['حل تقييمات الأسبوع الثامن', '46:33', '-crfP8vVv0g'],
 ['حل تقييمات الأسبوع التاسع', '49:29', '5SrKDCCgsVw'],
 ['حل تقييمات الأسبوع العاشر', '33:38', 'JrU9Zn9AHtc'],
 ['حل تقييمات الأسبوع الحادي عشر', '49:44', 'rZlCn5XVvww'],
 ['حل تقييمات الأسبوع الثاني عشر', '27:29', '0qUqbaMUwus'],
 ['حل تقييمات الأسبوع الثالث عشر', '37:52', 'g8O7stPqdcQ'],
 ['حل تقييمات الأسبوع الرابع عشر', '30:38', 'd-UUuEUtd1o'],
 ['حل تقييمات الأسبوع الخامس عشر', '38:13', 'SVB7qzG68vw'],
 ['حل تقييمات Review 1 (Units 1&2)', '30:53', '9l9e8VHFrLw'],
 ['حل تقييمات Review 2 (Units 3&4)', '33:02', 'EupdfBV-TrU'],
 ['حل تقييمات Final Review', '47:20', 'Yq041G5lmnc'],
 ] },
 { name: 'حل كتاب المعاصر', term: 'term1', sort: 8, items: [
 ['حل كتاب المعاصر: صفحات 62–66', '38:39', '_XruskMoKpU'],
 ['حل كتاب المعاصر: صفحات 77/78/79/80', '33:17', 'JdAe6tdzBwQ'],
 ['حل كتاب المعاصر: صفحات 97/98/99/100/105/106', '31:32', '-BHAncRpBJg'],
 ['حل كتاب المعاصر: صفحات 330 إلى 336', '40:23', '4zLpBJQe4k4'],
 ['حل كتاب المعاصر: صفحات 384 و385', '17:00', 'Cj3Zb31iSJs'],
 ['حل كتاب المعاصر: صفحات 386 و387 و388 و389', '49:01', 'enV4Uy-eGLM'],
 ['حل كتاب المعاصر: صفحات 451 و452 و454 و455', '39:41', 'dq9cq0LzGW4'],
 ['حل كتاب المعاصر: صفحات 489 و490 و491 و496', '26:21', 'F9tyH_DpE24'],
 ['حل كتاب المعاصر: صفحات 489 و490', '17:26', '_rtNtmS-MRg'],
 ['حل كتاب المعاصر · Unit 1', '1:51:32', '0ovqClS1YKU'],
 ['حل كتاب المعاصر: صفحات 118–123 · Unit 1', '48:42', 'fS0z3-QWrps'],
 ['حل كتاب المعاصر: صفحات 128 و129 و130 · Unit 2', '28:59', 'Evrjx7Dgszc'],
 ['حل كتاب المعاصر: صفحات 145/146/147 · Unit 2 Lesson 2', '28:22', 'kYnuzv7VdA8'],
 ['حل كتاب المعاصر: صفحات 158/159/160/161 · Unit 2', '18:42', '6IZyoCPr48M'],
 ['حل كتاب المعاصر: صفحات 181/182/183 · Unit 2', '17:20', 'vuUdiyIUeEQ'],
 ['حل كتاب المعاصر: صفحات 185 و186 · Unit 2 Lesson 3', '22:52', 'gFxE-Vq-ArA'],
 ['حل كتاب المعاصر: صفحات 207 إلى 211 · Unit 2', '33:04', '0IReQ3b-HuE'],
 ['حل كتاب المعاصر · Unit 3', '37:58', '0h7fqQloFiQ'],
 ['حل كتاب المعاصر: صفحات 215/216/217/219/220/224 · Unit 3 Lesson 1', '31:26', 'AYrUUyTcC9U'],
 ['حل كتاب المعاصر: صفحات 362/363/364/365 · Unit 4 Lesson 4&5', '23:46', 'tPgmV1raC24'],
 ['حل كتاب المعاصر: صفحات 378 إلى 382 · Unit 4', '34:12', 'tmB0QJujyjw'],
 ['حل كتاب المعاصر: صفحات 395 و396 و397 · Unit 5 Lesson 1', '24:05', 'VWg94yaDgak'],
 ['حل كتاب المعاصر: صفحات 398 و399 و400 و406 · Unit 5 Lesson 1', '18:28', '8Wg7kGtH_Yw'],
 ['حل كتاب المعاصر: صفحات 410 إلى 414 · Unit 5', '50:18', 'RuV2m_DfsWc'],
 ['حل كتاب المعاصر: صفحات 423 و424 و425 · Unit 5 Lesson 2', '29:33', 'rCxS6kpE9Fk'],
 ['حل كتاب المعاصر: صفحات 443 إلى 448 · Unit 5', '1:04:56', '87A0L8FzR8w'],
 ['حل كتاب المعاصر: صفحات 457-460 · Unit 5 Lesson 3', '25:24', 'KUn6ToELfNw'],
 ['حل كتاب المعاصر: صفحات 473-478 · Unit 5', '37:35', 'c8k2EaqyQHo'],
 ['حل كتاب المعاصر: صفحات 484-485-486-487 · Unit 5 Lesson 4&5', '26:48', 'lG5qQX4kI7Y'],
 ['حل كتاب المعاصر: صفحات 500/501/502 · Unit 5', '46:56', 'PHASiBdq1dE'],
 ] },
 ],
 },
 {
 name: 'عمرو رجب',
 channel_url: 'https://www.youtube.com/@amroragab',
 chapters: [
 { name: 'Unit 1', term: 'term1', sort: 0, items: [
 ['شرح الوحدة الأولى: الدرس 1', '1:31:09', 'EWeD5Es0AQc'],
 ['شرح وحل الوحدة الأولى: الدرس 1 (كتاب المعاصر)', '3:44:11', 'adKC0g82JUA'],
 ['شرح الوحدة الأولى: الدرس 2', '1:10:15', 'SDttSd_IcHE'],
 ['شرح وحل الوحدة الأولى: الدرس 2 (كتاب المعاصر)', '2:54:47', 'Y7mu0G7Bo2Q'],
 ['شرح الوحدة الأولى: الدرس 3', '48:17', 'U8ZE9CrIVKk'],
 ['شرح الوحدة الأولى: الدرس 4 و5', '1:23:53', 'OJ7-E-1zZtk'],
 ] },
 { name: 'قصة The Lost World', term: 'term1', sort: 5, items: [
 ['شرح Chapter 1: قصة The Lost World', '56:51', '1ZzEoR8AI-c'],
 ['ملخص Chapter 1: قصة The Lost World', '4:17', 'jicGHB6jobI'],
 ] },
 { name: 'المراجعات', term: 'term1', sort: 6, items: [
 ['مراجعة الوحدة الأولى: التقفيلة (كلمات + جرامر + أسئلة الوزارة)', '1:54:52', 'uAF7ibpS6IY'],
 ['مراجعة الوحدة الثانية: التقفيلة (كلمات + جرامر + أسئلة الوزارة)', '1:41:48', '3lriMA6SqbM'],
 ['مراجعة الوحدة الثالثة: التقفيلة (كلمات + جرامر + أسئلة الوزارة)', '1:26:40', 'uhOD5Gzp8qU'],
 ['مراجعة الوحدة الرابعة: التقفيلة (كلمات + جرامر + أسئلة الوزارة)', '1:41:58', 'D15y_LcBq2M'],
 ] },
 { name: 'حل التقييمات', term: 'term1', sort: 7, items: [
 ['حل تقييمات الوزارة: الأسبوع الأول', '56:39', 'B_bIr78pVDE'],
 ['حل تقييمات الوزارة: الأسبوع الثاني', '42:13', 'ZJurTSAEmsc'],
 ['حل تقييمات الوزارة: الأسبوع الثالث', '24:09', 'ldbw3_pIsJc'],
 ['حل تقييمات الوزارة: الأسبوع الرابع', '28:37', 'wX7K4koOY3o'],
 ['حل تقييمات الوزارة: الأسبوع الخامس', '29:10', '4SazDq5Lggc'],
 ] },
 { name: 'حل كتاب المعاصر', term: 'term1', sort: 8, items: [
 ['حل كتاب المعاصر: يونت 1 الدرس 1', '2:13:03', 'EUerv2BD32s'],
 ['حل كتاب المعاصر: يونت 1 الدرس 2', '1:44:32', 'TCahBUcgsNo'],
 ['حل كتاب المعاصر: يونت 1 الدرس 3', '1:13:01', 'VWlv89_4FjM'],
 ['حل كتاب المعاصر: يونت 1 الدرس 4 و5', '2:07:32', '8lzM9Q0POx8'],
 ] },
 ],
 },
 {
 name: 'دكتور انجلش',
 channel_url: 'https://www.youtube.com/@DrEnglishLearn',
 chapters: [
 { name: 'Unit 1', term: 'term1', sort: 0, items: [
 ['شرح Unit 1 Lesson 2', '1:38:49', 'oW-GWNkug0k'],
 ['شرح Unit 1 Lesson 3', '57:32', 'akaR9EkpVSc'],
 ['شرح Unit 1 Lessons 4 و5', '1:35:54', 'gvueO8en-88'],
 ] },
 { name: 'Unit 2', term: 'term1', sort: 1, items: [
 ['شرح Unit 2 Lesson 1', '1:06:00', 'Cl7l1HvQq6s'],
 ['شرح Unit 2 Lesson 2', '2:01:10', '3KwpsaeKB7U'],
 ['شرح Unit 2 Lesson 3', '56:59', 'H0rzDxseFWI'],
 ['شرح Unit 2 Lessons 4 و5', '51:36', 'xrFTCIBHXRU'],
 ] },
 { name: 'Unit 3', term: 'term1', sort: 2, items: [
 ['شرح Unit 3 Lesson 1', '1:13:46', 'qY_mjyNqQv4'],
 ['شرح Unit 3 Lesson 2', '1:20:55', '16ed7K-NImQ'],
 ['شرح Unit 3 Lesson 3', '45:55', 'wVG9azs4fiA'],
 ['شرح Unit 3 Lessons 4 و5', '47:38', 'la1Iug2fL8U'],
 ] },
 { name: 'Unit 4', term: 'term1', sort: 3, items: [
 ['شرح Unit 4 Lesson 1: Food Waste', '1:19:50', 'q3e2k945inE'],
 ['شرح Unit 4 Lesson 2: Beyond the Brand', '49:36', 'Vgf4PQm9MVE'],
 ['شرح Unit 4 Lesson 3: Digital Consumption', '28:56', 'ep8uPjfP6jQ'],
 ['شرح Unit 4 Lessons 4 و5: Present Perfect', '1:16:54', 'pgL7SaU6-vU'],
 ] },
 { name: 'Unit 5', term: 'term1', sort: 4, items: [
 ['شرح Unit 5 Lesson 1: جرين هاوس وأزمة المناخ', '1:29:12', 'tbgf7xoospI'],
 ['شرح Unit 5 Lesson 2: الطاقة المتجددة والأفعال الناقصة', '1:54:30', 'PGPSpSNQpyo'],
 ] },
 { name: 'المراجعات', term: 'term1', sort: 6, items: [
 ['مراجعة أكتوبر: الكلمات والجرامر والكتابة والقصة', '3:17:45', 'fjnuhkY8WWc'],
 ['مراجعة نوفمبر: هنقفل الامتحان', '2:11:53', 'XOxPjkY_NgE'],
 ['مراجعة نوفمبر: حل كل الأفكار', '1:29:21', '3Tw5FNzmeGQ'],
 ['الوحدة الأولى كلها في 9 ورقات', '1:48:36', 'k0a6o6U_mCI'],
 ] },
 { name: 'حل التقييمات', term: 'term1', sort: 7, items: [
 ['حل تقييمات Lessons 1 و2', '41:57', 'nZ9yuQNu4oU'],
 ] },
 ],
 },
 {
 name: 'عبقري لغة',
 channel_url: 'https://www.youtube.com/@mr-genius.',
 chapters: [
 { name: 'Unit 1', term: 'term1', sort: 0, items: [
 ['شرح Unit 1 بالكامل من الصفر', '3:19:46', 'jAk-6WISM2Y'],
 ] },
 { name: 'قصة The Lost World', term: 'term1', sort: 5, items: [
 ['مراجعة شاملة على Chapter 1', '8:45', '3T7uUGwMwxo'],
 ] },
 { name: 'المراجعات', term: 'term1', sort: 6, items: [
 ['مراجعة الترم الأول كامل — شرح وحل أفكار مهمة', '4:56:02', 'w2PkeZtGlEI'],
 ['شرح Unit 2 و3 من الصفر: مراجعة نوفمبر', '2:03:58', 'gpUx2E12lyg'],
 ['مراجعة الجزء الأول من Unit 1 وحل تقييمات المدرسة', '1:26:59', 'UEMZ9KUs6mw'],
 ] },
 { name: 'حل التقييمات', term: 'term1', sort: 7, items: [
 ['حل تقييمات الوزارة في الإنجليزي', '1:28:41', 'BlL-VuzzlSQ'],
 ] },
 ],
 },
 {
 name: 'انجلشاوي',
 channel_url: 'https://www.youtube.com/@MahmoudRadwan.Englishawy',
 chapters: [
 { name: 'ملخصات', term: 'term1', sort: 5, items: [
 ['ملخص الوحدة الأولى — مسلسل عنبر الموت (حفظ Unit 1 من أول السطر)', '', 'CEaqJRLXjII'],
 ] },
 { name: 'تأسيس', term: 'term1', sort: 7, items: [
 ['كورس التأسيس Level 1 — بناء الجملة والأزمنة البسيطة والروابط', '', 'XqU5n3n0gvQ'],
 ['كورس التأسيس Level 2 — تركيبات جديدة وتدريب على الكتابة', '', 'vYEKaB0C4jQ'],
 ['كورس التأسيس Level 3 — المهارات النقدية والتحليلية والأسئلة المقالية', '', 'JWlcqyFEVpg'],
 ] },
 { name: 'المراجعات', term: 'term1', sort: 6, items: [
 ['مراجعة الوحدة الأولى كاملة: كلمات وجرامر وتقييمات الوزارة', '5:05:01', 'Igx5TySwrac'],
 ['مراجعة الوحدة الأولى: الجزء الثاني، حالات IF وكلمات الدروس 3-5', '4:31:37', 'kRKQK2f48T0'],
 ['مراجعة الوحدة الثانية كاملة', '6:06:04', 'VFviKvqoq9E'],
 ['مراجعة الوحدة الثالثة كاملة', '6:08:57', 'nV36JzqMHCs'],
 ] },
 ],
 },
];

module.exports = { SUBJECT_SLUG, TEACHERS, sec };
