'use strict';
/* Prayer times for one user.
   Source: Aladhan API (method 5 = Egyptian General Authority of Survey), cached per day and place.
   A user can also type the five times himself; those win over the automatic ones. */
const { db, now } = require('./db');

const PRAYERS = [
  { key: 'Fajr', ar: 'الفجر', en: 'Fajr' },
  { key: 'Dhuhr', ar: 'الظهر', en: 'Dhuhr' },
  { key: 'Asr', ar: 'العصر', en: 'Asr' },
  { key: 'Maghrib', ar: 'المغرب', en: 'Maghrib' },
  { key: 'Isha', ar: 'العشاء', en: 'Isha' },
];

function key(date, lat, lon) {
  return `${date}|${Number(lat).toFixed(3)}|${Number(lon).toFixed(3)}`;
}

function parseManual(json) {
  if (!json) return null;
  try {
    const o = JSON.parse(json);
    if (!o || typeof o !== 'object') return null;
    const out = {};
    let any = false;
    for (const p of PRAYERS) {
      const v = String(o[p.key] || '').trim();
      if (/^\d{1,2}:\d{2}$/.test(v)) { out[p.key] = v.padStart(5, '0'); any = true; }
    }
    return any ? out : null;
  } catch (e) { return null; }
}

async function fetchTimings(date, lat, lon) {
  const [y, m, d] = date.split('-');
  const k = key(date, lat, lon);
  const cached = db.prepare('SELECT * FROM prayer_cache WHERE key = ?').get(k);
  if (cached) return JSON.parse(cached.times);
  const url = `https://api.aladhan.com/v1/timings/${d}-${m}-${y}?latitude=${lat}&longitude=${lon}&method=5`;
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error('aladhan ' + res.status);
  const body = await res.json();
  const t = body && body.data && body.data.timings;
  if (!t) throw new Error('aladhan shape');
  const times = {};
  for (const p of PRAYERS) {
    const v = String(t[p.key] || '').slice(0, 5);
    if (/^\d{2}:\d{2}$/.test(v)) times[p.key] = v;
  }
  db.prepare('INSERT INTO prayer_cache(key, times, fetched_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET times = excluded.times, fetched_at = excluded.fetched_at')
    .run(k, JSON.stringify(times), now());
  return times;
}

/* Times for a date in the user's own clock: { Fajr: '04:12', ... } or null when unknown. */
async function timesFor(user, date) {
  const manual = parseManual(user.prayer_manual);
  if (user.prayer_mode === 'manual' && manual) return manual;
  const lat = Number(user.prayer_lat) || 30.6;
  const lon = Number(user.prayer_lon) || 31.25;
  try {
    const auto = await fetchTimings(date, lat, lon);
    return Object.assign({}, auto, manual || {});
  } catch (e) {
    if (manual) return manual;
    return null;
  }
}

/* minutes since midnight for a 'HH:MM' string, or null */
function toMin(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/* Local wall-clock parts for a user's timezone. */
function localParts(tz, at) {
  const d = at || new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz || 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short',
  });
  const parts = {};
  for (const p of fmt.formatToParts(d)) parts[p.type] = p.value;
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const minutes = (Number(parts.hour) % 24) * 60 + Number(parts.minute);
  const weekday = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[parts.weekday];
  return { date, minutes, weekday };
}

module.exports = { PRAYERS, timesFor, toMin, localParts, parseManual };
