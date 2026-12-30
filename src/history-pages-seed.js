'use strict';
/* صفحات محتوى التاريخ اللي أحمد بعتها (HTML جاهز من عنده، من غير أي تغيير في نصه).
   الملفات نفسها في public/history، والقسم ده بيعرض اللينكات بتاعتها في «أقسام المحتوى». */
const PAGES = [
  {
    slug: 'history-unit-3',
    title_ar: 'التاريخ — الوحدة الثالثة',
    title_en: 'History — Unit 3',
    icon: 'folder',
    items: [
      { title_ar: 'شرح الدرس الثاني: حركات التحرر الوطني ضد الاحتلال البريطاني والإسباني', url: '/static/history/u3-l2-sharh.html', note: 'شرح كامل — الوحدة الثالثة، الدرس الثاني' },
      { title_ar: 'ملخص الدرس الأول — الوحدة الثالثة', url: '/static/history/u3-l1-molakhas.html', note: 'ملخص' },
      { title_ar: 'ملخص الدرس الثاني — الوحدة الثالثة', url: '/static/history/u3-l2-molakhas.html', note: 'ملخص' },
    ],
  },
  {
    slug: 'history-unit-2',
    title_ar: 'التاريخ — الوحدة الثانية',
    title_en: 'History — Unit 2',
    icon: 'folder',
    items: [
      { title_ar: 'ملخص الدرس الرابع: الهوية الوطنية في مواجهة الاستعمار الجديد', url: '/static/history/u2-l4-molakhas.html', note: 'ملخص — الوحدة الثانية، الدرس الرابع' },
      { title_ar: 'ملخص شامل — الوحدة الثانية: تحولات القوة وبناء الوعي بمصر', url: '/static/history/u2-full-molakhas.html', note: 'ملخص الوحدة كاملة' },
    ],
  },
];

function seedHistoryPages(db, now) {
  let added = 0;
  PAGES.forEach((page) => {
    let section = db.prepare('SELECT id FROM sections WHERE slug = ?').get(page.slug);
    if (!section) {
      const sortRow = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM sections').get();
      const res = db.prepare('INSERT INTO sections(slug, title_ar, title_en, icon, sort, hidden, created_at) VALUES(?,?,?,?,?,0,?)')
        .run(page.slug, page.title_ar, page.title_en, page.icon, sortRow.n, now());
      section = { id: Number(res.lastInsertRowid) };
      added += 1;
    }
    page.items.forEach((item, i) => {
      if (db.prepare('SELECT 1 FROM section_items WHERE section_id = ? AND url = ?').get(section.id, item.url)) return;
      db.prepare('INSERT INTO section_items(section_id, title_ar, url, note, kind, sort, hidden, created_at) VALUES(?,?,?,?,?,?,0,?)')
        .run(section.id, item.title_ar, item.url, item.note, 'link', i, now());
      added += 1;
    });
  });
  return added;
}

module.exports = { seedHistoryPages, PAGES };
