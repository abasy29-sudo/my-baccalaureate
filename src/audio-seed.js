'use strict';
/* Starting content for the audio library. The admin panel edits the database;
   this list is only used once, to fill an empty database. */

const SEED_RECITERS = [
  { slug: 'minshawi', nameAr: 'محمد صديق المنشاوي', nameEn: 'Muhammad Siddiq al-Minshawi', server: 'https://cdn.mp3quran.net/audio/muhammad-minshawi/r1/', styleAr: 'مرتل', styleEn: 'Murattal', missing: '' },
  { slug: 'maqly', nameAr: 'ماهر المعيقلي', nameEn: 'Maher al-Muaiqly', server: 'https://cdn.mp3quran.net/audio/maher-muaiqly/r1/', styleAr: 'مرتل', styleEn: 'Murattal', missing: '' },
  { slug: 'afasy', nameAr: 'مشاري العفاسي', nameEn: 'Mishary al-Afasy', server: 'https://cdn.mp3quran.net/audio/mishary-alafasy/r1/', styleAr: 'مرتل', styleEn: 'Murattal', missing: '' },
  { slug: 'yasser', nameAr: 'ياسر الدوسري', nameEn: 'Yasser al-Dosari', server: 'https://cdn.mp3quran.net/audio/yasser-dosari/r1/', styleAr: 'مرتل', styleEn: 'Murattal', missing: '' },
  { slug: 'sobhi', nameAr: 'إسلام صبحي', nameEn: 'Islam Sobhi', server: 'https://cdn.mp3quran.net/audio/islam-sobhi/r1/', styleAr: 'مرتل · ١٠٩ سورة', styleEn: 'Murattal · 109 surahs', missing: '37,39,40,45,65' },
];

const SEED_ANTHEMS = [
  { titleAr: 'عافر', titleEn: '3afer', artistAr: 'أنس البرقي (كلمات: جمعة السيد)', artistEn: 'Anas Elbarky (lyrics: Gom3a El-Sayed)', yt: 'CL_jga9rg-w' },
  { titleAr: 'أنت المثابر', titleEn: 'Anta al-Muthaber', artistAr: 'فارس حميدة', artistEn: 'Fares Hemeada', yt: 'Urt74p9rIl8' },
  { titleAr: 'عد يا ابن آدم لا تسر', titleEn: 'Od Ya Abn Adam', artistAr: 'فارس حميدة', artistEn: 'Fares Hemeada', yt: 'WCJymM1OO74' },
  { titleAr: 'العليل', titleEn: 'Al-Alil', artistAr: 'فارس حميدة', artistEn: 'Fares Hemeada', yt: 'up9shHCur44' },
  { titleAr: 'تمسك بحلمك', titleEn: 'Tamassak be Helmak', artistAr: 'إسلام صبحي', artistEn: 'Islam Sobhi', yt: 'PhkjFJpuTaA' },
  { titleAr: 'يا هلال', titleEn: 'Ya Hilal', artistAr: 'إسلام صبحي', artistEn: 'Islam Sobhi', yt: '0gTRQhrsDhk' },
  { titleAr: 'سوف نبقى هنا', titleEn: 'Sawfa Nabqa Huna', artistAr: 'إسلام صبحي', artistEn: 'Islam Sobhi', yt: 'GrvXQYv2qz0' },
  { titleAr: 'سأقبل يا خالقي من جديد', titleEn: 'Sa-aqbal Ya Khaliqi', artistAr: 'إسلام صبحي', artistEn: 'Islam Sobhi', yt: '53DYffbwRHs' },
  { titleAr: 'أنت المثابر (إهداء الثانوية ٢٠٢٥)', titleEn: 'Anta al-Muthaber (Thanaweya dedication 2025)', artistAr: 'محمد صلاح — بسطتهالك', artistEn: 'Mohamed Salah — Bassthalk', yt: 'EkTT4lcFspg' },
  { titleAr: 'ختمنا الطريق', titleEn: 'Khatamna al-Tareeq', artistAr: 'محمد صلاح — بسطتهالك', artistEn: 'Mohamed Salah — Bassthalk', yt: 'hHPCis9GV0o' },
  { titleAr: 'كن فريدًا', titleEn: 'Kon Fareedan', artistAr: 'محمد صلاح — بسطتهالك', artistEn: 'Mohamed Salah — Bassthalk', yt: 'RmGMvAHNQVI' },
];

module.exports = { SEED_RECITERS, SEED_ANTHEMS };
