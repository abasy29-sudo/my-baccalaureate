'use strict';
/* Quran recitations streamed from the MP3Quran CDN (cdn.mp3quran.net).
   The files stay on their servers; we only link to them, nothing is re-hosted here. */

const RECITERS = [
  { id: 'minshawi', nameAr: 'محمد صديق المنشاوي', nameEn: 'Muhammad Siddiq al-Minshawi', server: 'https://cdn.mp3quran.net/audio/muhammad-minshawi/r1/', styleAr: 'مرتل', styleEn: 'Murattal' },
  { id: 'maqly', nameAr: 'ماهر المعيقلي', nameEn: 'Maher al-Muaiqly', server: 'https://cdn.mp3quran.net/audio/maher-muaiqly/r1/', styleAr: 'مرتل', styleEn: 'Murattal' },
  { id: 'afasy', nameAr: 'مشاري العفاسي', nameEn: 'Mishary al-Afasy', server: 'https://cdn.mp3quran.net/audio/mishary-alafasy/r1/', styleAr: 'مرتل', styleEn: 'Murattal' },
  { id: 'yasser', nameAr: 'ياسر الدوسري', nameEn: 'Yasser al-Dosari', server: 'https://cdn.mp3quran.net/audio/yasser-dosari/r1/', styleAr: 'مرتل', styleEn: 'Murattal' },
  { id: 'sobhi', nameAr: 'إسلام صبحي', nameEn: 'Islam Sobhi', server: 'https://cdn.mp3quran.net/audio/islam-sobhi/r1/', styleAr: 'مرتل · ١٠٩ سورة', styleEn: 'Murattal · 109 surahs', missing: [37, 39, 40, 45, 65] },
];

const SURAHS = [
  'الفاتحة', // 1
  'البقرة', // 2
  'آل عمران', // 3
  'النساء', // 4
  'المائدة', // 5
  'الأنعام', // 6
  'الأعراف', // 7
  'الأنفال', // 8
  'التوبة', // 9
  'يونس', // 10
  'هود', // 11
  'يوسف', // 12
  'الرعد', // 13
  'إبراهيم', // 14
  'الحجر', // 15
  'النحل', // 16
  'الإسراء', // 17
  'الكهف', // 18
  'مريم', // 19
  'طه', // 20
  'الأنبياء', // 21
  'الحج', // 22
  'المؤمنون', // 23
  'النور', // 24
  'الفرقان', // 25
  'الشعراء', // 26
  'النمل', // 27
  'القصص', // 28
  'العنكبوت', // 29
  'الروم', // 30
  'لقمان', // 31
  'السجدة', // 32
  'الأحزاب', // 33
  'سبأ', // 34
  'فاطر', // 35
  'يس', // 36
  'الصافات', // 37
  'ص', // 38
  'الزمر', // 39
  'غافر', // 40
  'فصلت', // 41
  'الشورى', // 42
  'الزخرف', // 43
  'الدّخان', // 44
  'الجاثية', // 45
  'الأحقاف', // 46
  'محمد', // 47
  'الفتح', // 48
  'الحجرات', // 49
  'ق', // 50
  'الذاريات', // 51
  'الطور', // 52
  'النجم', // 53
  'القمر', // 54
  'الرحمن', // 55
  'الواقعة', // 56
  'الحديد', // 57
  'المجادلة', // 58
  'الحشر', // 59
  'الممتحنة', // 60
  'الصف', // 61
  'الجمعة', // 62
  'المنافقون', // 63
  'التغابن', // 64
  'الطلاق', // 65
  'التحريم', // 66
  'الملك', // 67
  'القلم', // 68
  'الحاقة', // 69
  'المعارج', // 70
  'نوح', // 71
  'الجن', // 72
  'المزمل', // 73
  'المدثر', // 74
  'القيامة', // 75
  'الإنسان', // 76
  'المرسلات', // 77
  'النبأ', // 78
  'النازعات', // 79
  'عبس', // 80
  'التكوير', // 81
  'الإنفطار', // 82
  'المطففين', // 83
  'الإنشقاق', // 84
  'البروج', // 85
  'الطارق', // 86
  'الأعلى', // 87
  'الغاشية', // 88
  'الفجر', // 89
  'البلد', // 90
  'الشمس', // 91
  'الليل', // 92
  'الضحى', // 93
  'الشرح', // 94
  'التين', // 95
  'العلق', // 96
  'القدر', // 97
  'البينة', // 98
  'الزلزلة', // 99
  'العاديات', // 100
  'القارعة', // 101
  'التكاثر', // 102
  'العصر', // 103
  'الهمزة', // 104
  'الفيل', // 105
  'قريش', // 106
  'الماعون', // 107
  'الكوثر', // 108
  'الكافرون', // 109
  'النصر', // 110
  'المسد', // 111
  'الإخلاص', // 112
  'الفلق', // 113
  'الناس', // 114
];


/* Nasheeds: no licensed audio stream exists for these, so they play in YouTube's
   own official player from the artist's channel. Nothing is downloaded or re-hosted. */
const NASHEEDS = [
  { id: '3afer', titleAr: 'عافر', titleEn: '3afer', artistAr: 'أنس البرقي (كلمات: جمعة السيد)', artistEn: 'Anas Elbarky (lyrics: Gom3a El-Sayed)', yt: 'CL_jga9rg-w' },
  { id: 'mothaber', titleAr: 'أنت المثابر', titleEn: 'Anta al-Muthaber', artistAr: 'فارس حميدة', artistEn: 'Fares Hemeada', yt: 'Urt74p9rIl8' },
  { id: 'ya-abn-adam', titleAr: 'يا ابن آدم', titleEn: 'Ya Abn Adam', artistAr: 'فارس حميدة', artistEn: 'Fares Hemeada', yt: 'WCJymM1OO74' },
  { id: 'al-alil', titleAr: 'العليل', titleEn: 'Al-Alil', artistAr: 'فارس حميدة', artistEn: 'Fares Hemeada', yt: 'up9shHCur44' },
  { id: 'mothaber-bassthalk', titleAr: 'أنت المثابر (إهداء الثانوية)', titleEn: 'Anta al-Muthaber (Thanaweya dedication)', artistAr: 'محمد صلاح — بسطتهالك', artistEn: 'Mohamed Salah — Bassthalk', yt: 'EkTT4lcFspg' },
  { id: 'khatamna', titleAr: 'ختمنا الطريق', titleEn: 'Khatamna al-Tareeq', artistAr: 'محمد صلاح — بسطتهالك', artistEn: 'Mohamed Salah — Bassthalk', yt: 'hHPCis9GV0o' },
  { id: 'kon-fareed', titleAr: 'كن فريدًا', titleEn: 'Kon Fareedan', artistAr: 'محمد صلاح — بسطتهالك', artistEn: 'Mohamed Salah — Bassthalk', yt: 'RmGMvAHNQVI' },
];


/* Islam Sobhi's anthems: no licensed audio file stream we can host or link,
   so they play in Spotify's own official player (audio only, no video). */
const SOBHI_ANTHEMS = [
  { id: 'sobhi-tamassak', titleAr: 'تمسك بحلمك', titleEn: 'Tamassak be Helmak', spotify: '3BcNAzdhwLpAsvsRwAhp3Q' },
  { id: 'sobhi-hilal', titleAr: 'يا هلال', titleEn: 'Ya Hilal', spotify: '0QIzZnD3c08o9PbRHNT8Sv' },
  { id: 'sobhi-nabqa', titleAr: 'سوف نبقى هنا', titleEn: 'Sawfa Nabqa Huna', spotify: '4TPA8yI52LYmFtP0Hra4lb' },
  { id: 'sobhi-aqbal', titleAr: 'سأقبل يا خالقي من جديد', titleEn: 'Sa-aqbal Ya Khaliqi', spotify: '17angtONY1SkRirnVg5HLl' },
];
const SOBHI_ARTIST = '0RvVEnuKnzlPBTlzc34ElP';

function reciterById(id) { return RECITERS.find((r) => r.id === id) || RECITERS[0]; }
function surahName(n) { return SURAHS[n - 1] || String(n); }
function surahUrl(reciter, surah) {
  const n = Math.max(1, Math.min(114, Number(surah) || 1));
  return reciter.server + String(n).padStart(3, '0') + '.mp3';
}

module.exports = { RECITERS, SURAHS, NASHEEDS, SOBHI_ANTHEMS, SOBHI_ARTIST, reciterById, surahName, surahUrl };
