'use strict';
/* صور تحفيزية من أحمد (٢٤ صورة ١٠٨٠×١٣٥٠) — بتتسجل في جدول motivations
   والنص اللي تحت كل صورة جاي من ملفه زي ما هو. الملفات في public/img/motivations. */
const ITEMS = require('./motivation-images-data.json');

function seedMotivationImages(db, now) {
  let added = 0;
  ITEMS.forEach((it) => {
    if (db.prepare('SELECT 1 FROM motivations WHERE image_path = ?').get(it.path)) return;
    db.prepare('INSERT INTO motivations(image_path, caption_ar, caption_en, hidden, sort, created_at) VALUES(?,?,?,0,?,?)')
      .run(it.path, it.text, '', it.sort, now());
    added += 1;
  });
  return added;
}

module.exports = { seedMotivationImages, ITEMS };
