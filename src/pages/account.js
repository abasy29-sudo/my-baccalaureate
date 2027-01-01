'use strict';
const { db } = require('../db');
const { esc, L, icon, layout, pageHead } = require('../views');

/* ── «بياناتي»: تصدير كل بيانات المستخدم كملف JSON، وحذف الحساب نهائيًا ──
   الجداول اللي فيها user_id بتتجمع كلها من سكيما الداتابيز نفسها، عشان أي جدول
   جديد يتضاف مستقبلًا يدخل التصدير والحذف تلقائيًا. */

const SKIP = new Set(['sessions', 'users']);

function userTables() {
  let rows = [];
  try {
    rows = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all();
  } catch (e) { rows = []; }
  const out = [];
  for (const r of rows) {
    const name = String(r.name || '');
    if (!name || SKIP.has(name)) continue;
    let cols = [];
    try { cols = db.prepare('PRAGMA table_info(' + name + ')').all(); } catch (e) { cols = []; }
    if (cols.some((c) => c.name === 'user_id')) out.push(name);
  }
  return out;
}

function safeRows(sql, params) {
  try { return db.prepare(sql).all(...(params || [])); } catch (e) { return []; }
}

/* كل بيانات المستخدم في أوبجكت واحد (من غير أي حاجة سرية زي الهاش) */
function collectUserData(user) {
  const tables = {};
  for (const t of userTables()) {
    tables[t] = safeRows('SELECT * FROM ' + t + ' WHERE user_id = ? LIMIT 20000', [user.id]);
  }
  const profile = Object.assign({}, user);
  delete profile.password_hash;
  delete profile.google_sub;
  return {
    app: 'Bac Zone 2027',
    exported_at: new Date().toISOString(),
    profile,
    counts: Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length])),
    data: tables,
  };
}

/* حذف كل صفوف المستخدم من كل الجداول، وبعدها المستخدم نفسه */
function deleteUserData(userId) {
  const removed = {};
  for (const t of userTables()) {
    try {
      const info = db.prepare('DELETE FROM ' + t + ' WHERE user_id = ?').run(userId);
      if (info && info.changes) removed[t] = info.changes;
    } catch (e) { /* جدول مش متوافق — نكمّل الباقي */ }
  }
  try { db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId); } catch (e) {}
  try { db.prepare('DELETE FROM users WHERE id = ?').run(userId); } catch (e) {}
  return removed;
}

function accountPage(ctx, { error, notice, counts, hasPassword }) {
  const { lang, user } = ctx;
  const rows = Object.entries(counts || {}).filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  const LABELS = {
    lecture_progress: L(lang, 'تقدم في المحاضرات', 'Lecture progress'),
    lecture_notes: L(lang, 'ملاحظات على المحاضرات', 'Lecture notes'),
    notes: L(lang, 'ملاحظات', 'Notes'),
    notebooks: L(lang, 'كشاكيل', 'Notebooks'),
    file_opens: L(lang, 'ملفات فتحتها', 'Files opened'),
    favorites: L(lang, 'مفضلة', 'Favourites'),
    exam_attempts: L(lang, 'محاولات امتحانات', 'Exam attempts'),
    exams: L(lang, 'امتحانات عملتها', 'Exams you made'),
    mistakes: L(lang, 'أسئلة غلطت فيها', 'Mistakes'),
    cards: L(lang, 'بطاقات مراجعة', 'Flashcards'),
    dictionary: L(lang, 'كلمات في القاموس', 'Dictionary words'),
    schedule_tasks: L(lang, 'مهام الجدول', 'Schedule tasks'),
    xp_events: L(lang, 'نقاط خبرة', 'XP events'),
    game_profiles: L(lang, 'ملف اللعب', 'Game profile'),
    game_badges: L(lang, 'شارات', 'Badges'),
    game_mistakes: L(lang, 'أخطاء في اللعب', 'Game mistakes'),
    ai_messages: L(lang, 'رسائل Bac AI', 'Bac AI messages'),
    inquiries: L(lang, 'استفسارات', 'Inquiries'),
    posts: L(lang, 'منشورات', 'Posts'),
    post_comments: L(lang, 'تعليقات', 'Comments'),
    notifications: L(lang, 'إشعارات', 'Notifications'),
    push_subs: L(lang, 'أجهزة للإشعارات', 'Push devices'),
  };
  const body = `
  ${pageHead(ctx, L(lang, 'بياناتي', 'My data'), L(lang, 'كل حاجة محفوظة عنك على المنصة: تنزيلها في ملف واحد، أو حذف الحساب نهائيًا.', 'Everything we keep about you: download it in one file, or delete your account for good.'))}

  ${notice ? `<div class="gz-card" style="border-color:rgba(37,211,102,.45);margin-bottom:12px"><b>${esc(notice)}</b></div>` : ''}
  ${error ? `<div class="gz-card" style="border-color:rgba(255,90,90,.5);margin-bottom:12px"><b style="color:#ff8b8b">${esc(error)}</b></div>` : ''}

  <section class="gz-card" style="padding:18px;margin-bottom:14px">
    <h3 style="margin:0 0 6px">${icon('download')} ${L(lang, 'تصدير بياناتي', 'Export my data')}</h3>
    <p class="tiny" style="margin:0 0 12px">${L(lang, 'ملف JSON واحد فيه بيانات حسابك، تقدمك في المحاضرات، ملاحظاتك، محاولات الامتحانات، أخطاؤك، ومهامك.', 'One JSON file with your profile, lecture progress, notes, exam attempts, mistakes and tasks.')}</p>
    <div class="bz-acct__stats">${rows.length ? rows.map(([k, n]) => `<span class="bz-acct__chip">${esc(LABELS[k] || k)}: <b>${n}</b></span>`).join('') : `<span class="tiny">${L(lang, 'مفيش بيانات محفوظة لسه.', 'Nothing saved yet.')}</span>`}</div>
    <a class="gz-btn gz-btn--primary" href="/account/export.json" download>${icon('download')}${L(lang, 'نزّل ملف بياناتي', 'Download my data (JSON)')}</a>
  </section>

  <section class="gz-card" style="padding:18px;border-color:rgba(255,90,90,.35)">
    <h3 style="margin:0 0 6px;color:#ff8b8b">${icon('trash')} ${L(lang, 'حذف حسابي', 'Delete my account')}</h3>
    <p class="tiny" style="margin:0 0 12px">${L(lang, 'الحذف نهائي: بيتشال حسابك وكل بياناتك (تقدمك، ملاحظاتك، محاولاتك، نقاطك) ومفيش رجوع بعد كده. نزّل ملف بياناتك الأول لو محتاجه.', 'This is permanent: your account and everything in it (progress, notes, attempts, points) is removed, with no undo. Download your data first if you want a copy.')}</p>
    <form method="post" action="/account/delete" data-bz-delete-form>
      ${hasPassword
        ? `<label class="tiny" for="bzDelPass">${L(lang, 'اكتب كلمة المرور للتأكيد', 'Type your password to confirm')}</label>
           <input class="gz-input" id="bzDelPass" type="password" name="password" autocomplete="current-password" required>`
        : `<label class="tiny" for="bzDelWord">${L(lang, 'اكتب كلمة «احذف» للتأكيد', 'Type the word «احذف» to confirm')}</label>
           <input class="gz-input" id="bzDelWord" type="text" name="confirm" placeholder="احذف" required>`}
      <label class="tiny" style="display:flex;gap:8px;align-items:center;margin:10px 0 12px">
        <input type="checkbox" name="sure" value="1" required> ${L(lang, 'فاهم إن الحذف نهائي ومفيش رجوع', 'I understand this is permanent')}
      </label>
      <button class="gz-btn gz-btn--danger" type="submit">${L(lang, 'احذف حسابي نهائيًا', 'Delete my account')}</button>
    </form>
  </section>

  <script src="/static/js/account.js?v=${require('../config').config.assetVersion}" defer></script>`;
  return layout(ctx, { title: L(lang, 'بياناتي', 'My data'), active: 'settings', body });
}

module.exports = { accountPage, collectUserData, deleteUserData, userTables };
