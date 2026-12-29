'use strict';
/* أقسام المحتوى اللي المشرف بيضيفها بنفسه — زي «ورش» و«مراجعات الشهر» */
const { config } = require('../config');
const { db, now } = require('../db');
const { esc, L, icon, layout, pageHead, empty, badge } = require('../views');
const { adminShell } = require('../admin/pages');

const KINDS = {
  link: { ar: 'رابط', en: 'Link', ic: 'external' },
  video: { ar: 'فيديو يوتيوب', en: 'YouTube video', ic: 'play' },
  text: { ar: 'ملاحظة مكتوبة', en: 'Written note', ic: 'note' },
};

function slugify(input) {
  const base = String(input || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}-]+/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return base.slice(0, 60);
}

function uniqueSlug(want, id) {
  let slug = slugify(want) || 'section';
  let n = 2;
  for (;;) {
    const row = db.prepare('SELECT id FROM sections WHERE slug = ?').get(slug);
    if (!row || Number(row.id) === Number(id)) return slug;
    slug = `${slugify(want) || 'section'}-${n++}`;
  }
}

function parseYouTube(input) {
  const s = String(input || '').trim();
  if (!s) return '';
  const m = s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{11}$/.test(s) ? s : '';
}

/* ── reads ────────────────────────────────────────────────────────── */
function navSections() {
  try {
    return db.prepare('SELECT id, slug, title_ar, title_en, icon FROM sections WHERE hidden = 0 ORDER BY sort, id').all();
  } catch (e) { return []; }
}

function sectionBySlug(slug) {
  return db.prepare('SELECT * FROM sections WHERE slug = ? AND hidden = 0').get(String(slug || ''));
}

function itemsOf(sectionId, includeHidden) {
  const sql = `SELECT * FROM section_items WHERE section_id = ?${includeHidden ? '' : ' AND hidden = 0'} ORDER BY sort, id`;
  return db.prepare(sql).all(Number(sectionId));
}

/* ── the public page ──────────────────────────────────────────────── */
function sectionPage(ctx, { section, items }) {
  const { lang } = ctx;
  const title = lang === 'en' ? (section.title_en || section.title_ar) : section.title_ar;
  const note = lang === 'en' ? (section.note_en || section.note_ar) : section.note_ar;

  const rows = items.map((it) => {
    const label = lang === 'en' ? (it.title_en || it.title_ar) : it.title_ar;
    const kind = KINDS[it.kind] || KINDS.link;
    const yt = it.kind === 'video' ? parseYouTube(it.url) : '';
    const href = yt ? `https://www.youtube.com/watch?v=${yt}` : (it.url || '');
    const head = `<span class="sec-item__ic">${icon(kind.ic)}</span>
      <span class="sec-item__body">
        <span class="sec-item__title">${esc(label)}</span>
        ${it.note ? `<span class="sec-item__note">${esc(it.note)}</span>` : ''}
      </span>`;
    if (it.kind === 'text' || !href) {
      return `<li class="sec-item sec-item--plain">${head}</li>`;
    }
    return `<li class="sec-item"><a class="sec-item__link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${head}<span class="sec-item__go">${icon('external')}</span></a></li>`;
  }).join('');

  const body = `
  ${pageHead(ctx, title, note ? esc(note) : L(lang, 'قسم من إعداد المشرف.', 'A section the site admin put together.'))}
  ${items.length ? `<ul class="sec-list">${rows}</ul>` : empty(ctx, L(lang, 'القسم ده لسه فاضي.', 'This section is empty for now.'), L(lang, 'المشرف بيضيف محتواه قريب.', 'The admin will add to it soon.'))}`;

  return layout(ctx, { title, active: 'section:' + section.slug, body });
}

/* ── the admin page ───────────────────────────────────────────────── */
function adminContentPage(ctx, { sections, itemsBySection, error, notice }) {
  const { lang } = ctx;
  const kindOptions = (sel) => Object.keys(KINDS)
    .map((k) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(L(lang, KINDS[k].ar, KINDS[k].en))}</option>`).join('');

  const sectionCards = sections.map((s, idx) => {
    const items = itemsBySection[s.id] || [];
    const itemRows = items.map((it, i2) => `
      <li class="cm-item ${it.hidden ? 'is-hidden' : ''}">
        <span class="cm-item__title">${esc(it.title_ar)}${it.hidden ? ` <b class="tag">${L(lang, 'مخفي', 'hidden')}</b>` : ''}</span>
        <span class="cm-item__meta">${esc((KINDS[it.kind] || KINDS.link)[lang === 'en' ? 'en' : 'ar'])}${it.url ? ' · ' + esc(it.url.slice(0, 60)) : ''}</span>
        <span class="cm-item__acts">
          <form method="post" action="/admin/content" class="inline-form">
            <input type="hidden" name="action" value="item.toggle"><input type="hidden" name="id" value="${it.id}">
            <button class="iconbtn iconbtn--sm" title="${L(lang, it.hidden ? 'إظهار' : 'إخفاء', it.hidden ? 'Show' : 'Hide')}">${icon(it.hidden ? 'eye' : 'lock')}</button>
          </form>
          <form method="post" action="/admin/content" class="inline-form">
            <input type="hidden" name="action" value="item.move"><input type="hidden" name="id" value="${it.id}"><input type="hidden" name="dir" value="-1">
            <button class="iconbtn iconbtn--sm" ${i2 === 0 ? 'disabled' : ''} title="${L(lang, 'فوق', 'Up')}">${icon('up')}</button>
          </form>
          <form method="post" action="/admin/content" class="inline-form">
            <input type="hidden" name="action" value="item.move"><input type="hidden" name="id" value="${it.id}"><input type="hidden" name="dir" value="1">
            <button class="iconbtn iconbtn--sm" ${i2 === items.length - 1 ? 'disabled' : ''} title="${L(lang, 'تحت', 'Down')}">${icon('down')}</button>
          </form>
          <form method="post" action="/admin/content" class="inline-form" data-confirm="${L(lang, 'تأكيد الحذف؟', 'Delete it?')}">
            <input type="hidden" name="action" value="item.delete"><input type="hidden" name="id" value="${it.id}">
            <button class="iconbtn iconbtn--sm iconbtn--danger" title="${L(lang, 'حذف', 'Delete')}">${icon('trash')}</button>
          </form>
        </span>
      </li>`).join('');

    return `
    <section class="card cm-sec">
      <div class="card__head">
        <h3>${esc(s.title_ar)} <small class="cm-sec__slug">/s/${esc(s.slug)}</small></h3>
        <span class="cm-sec__acts">
          <a class="btn btn--ghost btn--sm" href="/s/${esc(s.slug)}" target="_blank" rel="noopener">${L(lang, 'افتح', 'Open')}</a>
          <form method="post" action="/admin/content" class="inline-form">
            <input type="hidden" name="action" value="section.toggle"><input type="hidden" name="id" value="${s.id}">
            <button class="iconbtn iconbtn--sm" title="${L(lang, s.hidden ? 'إظهار في القائمة' : 'إخفاء من القائمة', s.hidden ? 'Show in menu' : 'Hide from menu')}">${icon(s.hidden ? 'eye' : 'lock')}</button>
          </form>
          <form method="post" action="/admin/content" class="inline-form">
            <input type="hidden" name="action" value="section.move"><input type="hidden" name="id" value="${s.id}"><input type="hidden" name="dir" value="-1">
            <button class="iconbtn iconbtn--sm" ${idx === 0 ? 'disabled' : ''} title="${L(lang, 'فوق', 'Up')}">${icon('up')}</button>
          </form>
          <form method="post" action="/admin/content" class="inline-form">
            <input type="hidden" name="action" value="section.move"><input type="hidden" name="id" value="${s.id}"><input type="hidden" name="dir" value="1">
            <button class="iconbtn iconbtn--sm" ${idx === sections.length - 1 ? 'disabled' : ''} title="${L(lang, 'تحت', 'Down')}">${icon('down')}</button>
          </form>
          <form method="post" action="/admin/content" class="inline-form" data-confirm="${L(lang, 'حذف القسم بكل اللي جواه؟', 'Delete the section and everything in it?')}">
            <input type="hidden" name="action" value="section.delete"><input type="hidden" name="id" value="${s.id}">
            <button class="iconbtn iconbtn--sm iconbtn--danger" title="${L(lang, 'حذف', 'Delete')}">${icon('trash')}</button>
          </form>
        </span>
      </div>
      <details class="cm-sec__edit">
        <summary>${L(lang, 'تعديل اسم القسم ووصفه', 'Edit the section name and note')}</summary>
        <form method="post" action="/admin/content" class="form form--tight">
          <input type="hidden" name="action" value="section.update"><input type="hidden" name="id" value="${s.id}">
          <div class="field-row">
            <label class="field"><span>${L(lang, 'الاسم بالعربي', 'Arabic name')}</span><input class="input" name="title_ar" value="${esc(s.title_ar)}" required maxlength="60"></label>
            <label class="field"><span>${L(lang, 'الاسم بالإنجليزي', 'English name')}</span><input class="input" name="title_en" value="${esc(s.title_en || '')}" maxlength="60"></label>
          </div>
          <div class="field-row">
            <label class="field"><span>${L(lang, 'وصف قصير', 'Short note')}</span><input class="input" name="note_ar" value="${esc(s.note_ar || '')}" maxlength="160"></label>
            <label class="field"><span>${L(lang, 'الرابط (بالإنجليزي)', 'Slug')}</span><input class="input" name="slug" value="${esc(s.slug)}" maxlength="60"></label>
          </div>
          <button class="btn btn--primary btn--sm" type="submit">${L(lang, 'حفظ', 'Save')}</button>
        </form>
      </details>
      <ul class="cm-items">${itemRows || `<li class="cm-empty">${L(lang, 'مفيش عناصر لسه.', 'No items yet.')}</li>`}</ul>
      <form method="post" action="/admin/content" class="form form--tight cm-add">
        <input type="hidden" name="action" value="item.create"><input type="hidden" name="section_id" value="${s.id}">
        <div class="field-row">
          <label class="field"><span>${L(lang, 'عنوان العنصر', 'Item title')}</span><input class="input" name="title_ar" placeholder="${L(lang, 'مثال: ورشة الفيزياء — الأحد', 'e.g. Physics workshop — Sunday')}" required maxlength="90"></label>
          <label class="field"><span>${L(lang, 'النوع', 'Type')}</span><select class="input" name="kind">${kindOptions('link')}</select></label>
        </div>
        <label class="field"><span>${L(lang, 'الرابط أو الفيديو (سيبه فاضي لو ملاحظة)', 'Link or video (leave empty for a note)')}</span><input class="input" name="url" placeholder="https://…" maxlength="400"></label>
        <label class="field"><span>${L(lang, 'سطر توضيحي', 'One line of detail')}</span><input class="input" name="note" maxlength="160"></label>
        <button class="btn btn--primary btn--sm" type="submit">${icon('plus')} ${L(lang, 'ضيف العنصر', 'Add item')}</button>
      </form>
    </section>`;
  }).join('');

  const body = adminShell(ctx, 'content', `
  <div class="page-sub-block">${L(lang, 'أضف أقسام بنفسك، ورتّب العناصر، واخفي أو احذف أي حاجة. كل قسم بيظهر في القائمة على طول.',
    'Add your own sections, order the items, hide or delete anything. Every section shows in the menu right away.')}</div>
  ${error ? `<div class="alert alert--error">${esc(error)}</div>` : ''}
  ${notice ? `<div class="alert alert--ok">${esc(notice)}</div>` : ''}

  <section class="card">
    <div class="card__head"><h3>${L(lang, 'قسم جديد', 'New section')}</h3></div>
    <form method="post" action="/admin/content" class="form form--tight">
      <input type="hidden" name="action" value="section.create">
      <div class="field-row">
        <label class="field"><span>${L(lang, 'اسم القسم', 'Section name')}</span><input class="input" name="title_ar" placeholder="${L(lang, 'مثال: ورش', 'e.g. Workshops')}" required maxlength="60"></label>
        <label class="field"><span>${L(lang, 'الاسم بالإنجليزي', 'English name')}</span><input class="input" name="title_en" maxlength="60"></label>
      </div>
      <div class="field-row">
        <label class="field"><span>${L(lang, 'وصف قصير', 'Short note')}</span><input class="input" name="note_ar" maxlength="160"></label>
        <label class="field"><span>${L(lang, 'الرابط (اختياري)', 'Slug (optional)')}</span><input class="input" name="slug" maxlength="60"></label>
      </div>
      <button class="btn btn--primary" type="submit">${icon('plus')} ${L(lang, 'أضف القسم', 'Add section')}</button>
    </form>
  </section>

  ${sections.length ? sectionCards : empty(ctx, L(lang, 'مفيش أقسام من إعدادك لسه.', 'No custom sections yet.'), L(lang, 'ابدأ بقسم زي «ورش».', 'Start with one like “Workshops”.'))}
  <script>document.querySelectorAll('[data-confirm]').forEach(function(f){f.addEventListener('submit',function(e){if(!confirm(f.getAttribute('data-confirm')))e.preventDefault();});});</script>`);

  return layout(ctx, { title: L(lang, 'إدارة المحتوى', 'Content manager'), active: 'admin', body });
}

/* ── writes ───────────────────────────────────────────────────────── */
function handleAction(ctx, body) {
  const action = String(body.action || '');
  const id = Number(body.id) || 0;
  const lang = ctx.lang;
  const fail = (ar, en) => { const e = new Error(ar); e.userMessage = L(lang, ar, en); throw e; };

  if (action === 'section.create') {
    const title = String(body.title_ar || '').trim().slice(0, 60);
    if (!title) fail('اكتب اسم القسم.', 'Give the section a name.');
    const slug = uniqueSlug(body.slug || body.title_en || title, 0);
    const sort = (db.prepare('SELECT COALESCE(MAX(sort), 0) AS m FROM sections').get().m || 0) + 1;
    db.prepare('INSERT INTO sections(slug, title_ar, title_en, note_ar, note_en, icon, sort, hidden, created_at) VALUES(?,?,?,?,?,?,?,0,?)')
      .run(slug, title, String(body.title_en || '').trim().slice(0, 60), String(body.note_ar || '').trim().slice(0, 160), '', 'folder', sort, now());
    return { notice: L(lang, 'اتضاف القسم.', 'Section added.') };
  }

  if (action === 'section.update') {
    const row = db.prepare('SELECT * FROM sections WHERE id = ?').get(id);
    if (!row) fail('القسم مش موجود.', 'That section is gone.');
    const title = String(body.title_ar || '').trim().slice(0, 60) || row.title_ar;
    const slug = uniqueSlug(body.slug || row.slug, id);
    db.prepare('UPDATE sections SET title_ar = ?, title_en = ?, note_ar = ?, slug = ? WHERE id = ?')
      .run(title, String(body.title_en || '').trim().slice(0, 60), String(body.note_ar || '').trim().slice(0, 160), slug, id);
    return { notice: L(lang, 'اتحفظ.', 'Saved.') };
  }

  if (action === 'section.toggle') {
    const row = db.prepare('SELECT * FROM sections WHERE id = ?').get(id);
    if (!row) fail('القسم مش موجود.', 'That section is gone.');
    db.prepare('UPDATE sections SET hidden = ? WHERE id = ?').run(row.hidden ? 0 : 1, id);
    return { notice: row.hidden ? L(lang, 'القسم ظهر في القائمة.', 'Section is back in the menu.') : L(lang, 'القسم اتخبى من القائمة.', 'Section hidden from the menu.') };
  }

  if (action === 'section.move') {
    const dir = Number(body.dir) === -1 ? -1 : 1;
    const all = db.prepare('SELECT id, sort FROM sections ORDER BY sort, id').all();
    const i = all.findIndex((r) => Number(r.id) === id);
    if (i === -1) fail('القسم مش موجود.', 'That section is gone.');
    const j = i + dir;
    if (j < 0 || j >= all.length) return {};
    const a = all[i]; const b = all[j];
    db.prepare('UPDATE sections SET sort = ? WHERE id = ?').run(Number(b.sort), a.id);
    db.prepare('UPDATE sections SET sort = ? WHERE id = ?').run(Number(a.sort), b.id);
    return {};
  }

  if (action === 'section.delete') {
    db.prepare('DELETE FROM section_items WHERE section_id = ?').run(id);
    db.prepare('DELETE FROM sections WHERE id = ?').run(id);
    return { notice: L(lang, 'القسم اتحذف.', 'Section deleted.') };
  }

  if (action === 'item.create') {
    const sectionId = Number(body.section_id) || 0;
    const section = db.prepare('SELECT * FROM sections WHERE id = ?').get(sectionId);
    if (!section) fail('القسم مش موجود.', 'That section is gone.');
    const title = String(body.title_ar || '').trim().slice(0, 90);
    if (!title) fail('اكتب عنوان العنصر.', 'Give the item a title.');
    const kind = KINDS[body.kind] ? String(body.kind) : 'link';
    let url = String(body.url || '').trim().slice(0, 400);
    if (kind === 'video') {
      const yt = parseYouTube(url);
      if (!yt) fail('رابط يوتيوب مش صحيح.', 'That is not a YouTube link.');
      url = `https://www.youtube.com/watch?v=${yt}`;
    }
    const sort = (db.prepare('SELECT COALESCE(MAX(sort), 0) AS m FROM section_items WHERE section_id = ?').get(sectionId).m || 0) + 1;
    db.prepare('INSERT INTO section_items(section_id, title_ar, title_en, url, note, kind, sort, hidden, created_at) VALUES(?,?,?,?,?,?,?,0,?)')
      .run(sectionId, title, '', url, String(body.note || '').trim().slice(0, 160), kind, sort, now());
    return { notice: L(lang, 'اتضاف العنصر.', 'Item added.') };
  }

  if (action === 'item.toggle' || action === 'item.delete' || action === 'item.move') {
    const row = db.prepare('SELECT * FROM section_items WHERE id = ?').get(id);
    if (!row) fail('العنصر مش موجود.', 'That item is gone.');
    if (action === 'item.delete') {
      db.prepare('DELETE FROM section_items WHERE id = ?').run(id);
      return { notice: L(lang, 'العنصر اتحذف.', 'Item deleted.') };
    }
    if (action === 'item.toggle') {
      db.prepare('UPDATE section_items SET hidden = ? WHERE id = ?').run(row.hidden ? 0 : 1, id);
      return {};
    }
    const dir = Number(body.dir) === -1 ? -1 : 1;
    const all = db.prepare('SELECT id, sort FROM section_items WHERE section_id = ? ORDER BY sort, id').all(row.section_id);
    const i = all.findIndex((r) => Number(r.id) === id);
    const j = i + dir;
    if (i === -1 || j < 0 || j >= all.length) return {};
    db.prepare('UPDATE section_items SET sort = ? WHERE id = ?').run(Number(all[j].sort), all[i].id);
    db.prepare('UPDATE section_items SET sort = ? WHERE id = ?').run(Number(all[i].sort), all[j].id);
    return {};
  }

  fail('إجراء غير معروف.', 'Unknown action.');
  return {};
}

module.exports = { navSections, sectionBySlug, itemsOf, sectionPage, adminContentPage, handleAction, parseYouTube, uniqueSlug };
