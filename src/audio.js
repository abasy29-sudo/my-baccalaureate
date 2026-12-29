'use strict';
/* The audio library. Reciters, their recordings and the anthems all live in the database now,
   so the admin panel can add, hide and delete them without a deploy. Nothing is re-hosted:
   recitations stream from the reciter's own server, anthems from the artist's YouTube upload. */
const fs = require('fs');
const path = require('path');
const { db } = require('./db');

/* Cover art. Every picture is a small file shipped with the site, never a hotlink:
   a reciter's own photo, or the exact thumbnail of the YouTube upload an anthem plays from. */
const IMG_ROOT = path.join(__dirname, '..', 'public');
const fileCache = new Map();
function publicFile(rel) {
  if (fileCache.has(rel)) return fileCache.get(rel);
  let ok = false;
  try { ok = fs.existsSync(path.join(IMG_ROOT, rel)); } catch (e) { ok = false; }
  const url = ok ? '/static/' + rel : '';
  fileCache.set(rel, url);
  return url;
}
function reciterPhoto(r) {
  if (!r) return '';
  const own = String(r.photo_url || '').trim();
  if (own) return own;
  return r.slug ? publicFile('img/reciters/' + String(r.slug).replace(/[^a-z0-9_-]/gi, '') + '.jpg') : '';
}
function anthemCover(a) {
  if (!a) return '';
  const own = String(a.image_url || '').trim();
  if (own) return own;
  const yt = String(a.youtube_id || '').trim();
  return yt ? publicFile('img/anthems/' + yt.replace(/[^a-zA-Z0-9_-]/g, '') + '.jpg') : '';
}
/* First letter for the fallback card, so a missing photo still reads as that person. */
function initial(name) {
  const s = String(name || '').trim();
  return s ? s.replace(/^(ال|أل)/, '').charAt(0) || s.charAt(0) : '؟';
}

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

function surahName(n) {
  return SURAHS[n - 1] || String(n);
}
function surahUrl(reciter, surah) {
  const n = Math.max(1, Math.min(114, Number(surah) || 1));
  const base = String((reciter && reciter.base_url) || '').trim();
  if (!base) return '';
  return base + String(n).padStart(3, '0') + '.mp3';
}
function missingList(reciter) {
  return String((reciter && reciter.missing) || '')
    .split(/[^0-9]+/).filter(Boolean).map(Number);
}

function listReciters() {
  return db.prepare('SELECT * FROM reciters WHERE hidden = 0 ORDER BY sort, id').all();
}
function getReciter(slug) {
  const key = String(slug || '').trim();
  if (!key) return listReciters()[0] || null;
  return db.prepare('SELECT * FROM reciters WHERE hidden = 0 AND (slug = ? OR CAST(id AS TEXT) = ?)').get(key, key) || listReciters()[0] || null;
}
function listTracks(reciterId) {
  return db.prepare('SELECT * FROM reciter_tracks WHERE reciter_id = ? AND hidden = 0 ORDER BY sort, id').all(Number(reciterId) || 0);
}
function listAnthems() {
  return db.prepare('SELECT * FROM anthems WHERE hidden = 0 ORDER BY sort, id').all();
}

module.exports = {
  SURAHS, surahName, surahUrl, missingList,
  listReciters, getReciter, listTracks, listAnthems,
  reciterPhoto, anthemCover, initial,
};
