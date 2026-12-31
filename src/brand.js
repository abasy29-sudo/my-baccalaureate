'use strict';
/* هوية الموقع (الاسم، الشعار، اللوجو، اللون الأساسي) — كلها من جدول الإعدادات،
   مش مكتوبة في الصفحات، عشان تتغيّر من لوحة المشرف من غير نشر كود. */
const { db } = require('./db');

const DEFAULTS = {
  name: 'Bac Zone 2027',
  taglineAr: 'اتعلم • راجع • حقق هدفك',
  taglineEn: 'Learn • Review • Achieve',
  logo: '/static/img/baczone-logo.png',
  accent: '#2563ff',
};

function brand() {
  const get = (key, fallback) => {
    try {
      const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
      const v = row && row.value ? String(row.value).trim() : '';
      return v || fallback;
    } catch (e) {
      return fallback;
    }
  };
  return {
    name: get('site_name', DEFAULTS.name),
    taglineAr: get('site_tagline_ar', DEFAULTS.taglineAr),
    taglineEn: get('site_tagline_en', DEFAULTS.taglineEn),
    logo: get('site_logo', DEFAULTS.logo),
    accent: get('accent', DEFAULTS.accent),
  };
}

module.exports = { brand, DEFAULTS };
