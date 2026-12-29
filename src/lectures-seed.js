'use strict';
/* Physics lectures by Mr. Hossam Khalil — public content, seeded once per deploy.
   Every YouTube id below was checked with YouTube's oEmbed endpoint and its
   title matches the teacher's channel (Mr. Hossam Khalil - HKh Physics). */
const SUBJECT_SLUG = 'physics';
const TEACHER = { name: 'حسام خليل', channel_url: 'https://www.youtube.com/@HKhPhysics', term: 'term1' };
const CHAPTER_ONE = 'الفصل الأول';
const CHAPTER_TWO = 'الفصل الثاني';

const LECTURES = [
  { sort: 1, title: 'متجهات السرعة والسرعة النسبية', youtube_id: 'mkGyk0QTQS0', duration_sec: 5351 },
  { sort: 2, title: 'المقذوفات', youtube_id: '3FfKycn_87E', duration_sec: 4048 },
  { sort: 3, title: 'المقذوفات بزاوية + حل أسئلة التقييمات', youtube_id: 'GzcA99ycDnI', duration_sec: 5312 },
  { sort: 4, title: 'عزم القوة + حل أسئلة على المقذوفات', youtube_id: 'rH2sIhKas4w', duration_sec: 6792 },
  { sort: 5, title: 'اتزان القوى', youtube_id: '285t7k8KA6c', duration_sec: 4820 },
  { sort: 6, title: 'القدرة والكفاءة', youtube_id: 'IArMTy4fuAE', duration_sec: 4908 },
  { sort: 7, title: 'كمية التحرك والدفع', youtube_id: 'a02cAaC4ZgQ', duration_sec: 5458 },
  { sort: 8, title: 'قانون حفظ كمية التحرك', youtube_id: '9_TlsQVoUiw', duration_sec: 4854 },
  { sort: 9, title: 'كمية التحرك والطاقة الميكانيكية', youtube_id: 'aiH0dXlhOhc', duration_sec: 2633 },
  { sort: 10, title: 'الحركة الدائرية', youtube_id: 'IV1pR8qtsGM', duration_sec: 4928 },
  { sort: 11, title: 'الحركة الدائرية الأفقية والرأسية', youtube_id: '0TIR3Qcq1dU', duration_sec: 5099 },
  { sort: 12, title: 'قوانين كبلر والجاذبية الكونية', youtube_id: 'hJFI0O_27_g', duration_sec: 2365 },
  { sort: 13, title: 'مراجعة الفصل الأول', youtube_id: 'oz1evXv_h9g', duration_sec: 6170 },
  { sort: 14, title: 'حل أسئلة التقييمات — مراجعة أكتوبر', youtube_id: 'lFvsF9eIUYo', duration_sec: 4602 },
];

/* Chapter two is paid on the teacher's own platform: one card, no video. */
const EXTERNAL = [
  {
    sort: 1,
    title: 'الفصل الثاني — محاضرات على منصة المدرس',
    external_url: 'https://hossamkhalil.online/lectures/2027-2-2-1',
    duration_sec: 5220,
    description: 'باقي الفصل على منصة المدرس بفلوس.',
  },
];

module.exports = { SUBJECT_SLUG, TEACHER, CHAPTER_ONE, CHAPTER_TWO, LECTURES, EXTERNAL };
