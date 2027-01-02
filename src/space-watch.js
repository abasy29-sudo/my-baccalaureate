'use strict';
/* مراقبة المساحة: كل ٣٠ دقيقة بنقيس الفاضي على الفوليوم، ولو نزل تحت ٨ ميجا
   بنكتب سطر تحذير في اللوج فيه الرقم وأكبر اللي واخد المساحة. مفيش أي حذف. */
const fs = require('fs');
const path = require('path');

const LIMIT_BYTES = 8 * 1024 * 1024;
const INTERVAL_MS = 30 * 60 * 1000;

function dirSize(dir) {
  let total = 0;
  const walk = (d, depth) => {
    if (depth > 6) return;
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    ents.forEach((e) => {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full, depth + 1);
      else { try { total += fs.statSync(full).size; } catch (err) {} }
    });
  };
  walk(dir, 0);
  return total;
}

function report(dataDir) {
  const mb = (n) => Math.round(Number(n) / 1048576 * 10) / 10;
  const st = fs.statfsSync(dataDir);
  const total = Number(st.blocks) * Number(st.bsize);
  const avail = Number(st.bavail) * Number(st.bsize);
  const parts = [];
  let ents = [];
  try { ents = fs.readdirSync(dataDir, { withFileTypes: true }); } catch (e) {}
  ents.forEach((e) => {
    const full = path.join(dataDir, e.name);
    let b = 0;
    try { b = e.isDirectory() ? dirSize(full) : fs.statSync(full).size; } catch (err) { return; }
    parts.push([e.name, b]);
  });
  parts.sort((a, b) => b[1] - a[1]);
  const top = parts.slice(0, 6).map(([n, b]) => n + '=' + mb(b) + 'MB').join(' ');
  return { total, avail, top };
}

function start({ dataDir, log, intervalMs }) {
  const say = log || ((m) => console.log(m));
  const check = () => {
    try {
      const r = report(dataDir);
      if (r.avail < LIMIT_BYTES) {
        say('[space-alert] free=' + Math.round(r.avail / 1048576 * 10) / 10 + 'MB of '
          + Math.round(r.total / 1048576 * 10) / 10 + 'MB | ' + r.top);
      }
    } catch (e) { say('[space-alert] error ' + String((e && e.message) || e).slice(0, 80)); }
  };
  setTimeout(check, 120000);
  setInterval(check, intervalMs || INTERVAL_MS);
  return { check };
}

module.exports = { start, report, LIMIT_BYTES };
