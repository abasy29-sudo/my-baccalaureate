'use strict';
const motivPages = require('../pages/motivations');
const inquiryPages = require('../pages/inquiries');
const { config } = require('../config');
const { esc, L, icon, layout, pageHead, badge, fmtDate, fmtRelative, fmtSize, fmtDuration, kindLabel, subjectName, FILE_KINDS } = require('../views');

/* جدولة النشر: تخزين UTC، والعرض بإدخال وقت القاهرة (UTC+2). */
function cairoInput(iso) {
  const t = Date.parse(iso || '');
  if (!isFinite(t)) return '';
  return new Date(t + 2 * 3600 * 1000).toISOString().slice(0, 16);
}
function scheduleBadge(iso, lang) {
  const t = Date.parse(iso || '');
  if (!isFinite(t) || t <= Date.now()) return '';
  const label = new Date(t + 2 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 16);
  return badge(`${L(lang, 'مجدول', 'Scheduled')} ${label}`, 'muted');
}

function adminNav(ctx, active) {
  const { lang } = ctx;
  const items = [
    { k: 'dash', href: '/admin', ar: 'نظرة عامة', en: 'Overview', ic: 'chart' },
    { k: 'library', href: '/admin/library', ar: 'المكتبة', en: 'Library', ic: 'library' },
    { k: 'files', href: '/admin/files', ar: 'الملفات', en: 'Files', ic: 'pdf' },
    { k: 'lectures', href: '/admin/lectures', ar: 'المحاضرات', en: 'Lectures', ic: 'video' },
    { k: 'teachers', href: '/admin/teachers', ar: 'المدرسون', en: 'Teachers', ic: 'user' },
    { k: 'audio', href: '/admin/audio', ar: 'المكتبة الصوتية', en: 'Audio library', ic: 'audio' },
    { k: 'questions', href: '/admin/questions', ar: 'بنك الأسئلة', en: 'Question bank', ic: 'bank' },
    { k: 'mindmaps', href: '/admin/mindmaps', ar: 'الخرائط الذهنية', en: 'Mind maps', ic: 'map' },
    { k: 'motivations', href: '/admin/motivations', ar: 'الصور التحفيزية', en: 'Motivational pictures', ic: 'star' },
    { k: 'inquiries', href: '/admin/inquiries', ar: 'الاستفسارات', en: 'Inquiries', ic: 'chat', count: ctx.__newInquiries },
    { k: 'community', href: '/admin/community', ar: 'المجتمع', en: 'Community', ic: 'chat' },
    { k: 'students', href: '/admin/students', ar: 'الطلاب', en: 'Students', ic: 'user' },
    { k: 'content', href: '/admin/content', ar: 'إدارة المحتوى', en: 'Content manager', ic: 'folder' },
    { k: 'settings', href: '/admin/settings', ar: 'إعدادات الموقع', en: 'Site settings', ic: 'gear' },
    { k: 'audit', href: '/admin/audit', ar: 'سجل العمليات', en: 'Audit log', ic: 'eye' },
    { k: 'backup', href: '/admin/backup', ar: 'النسخ الاحتياطي', en: 'Backup', ic: 'folder' },
    { k: 'codes', href: '/admin/codes', ar: 'أكواد التفعيل', en: 'Activation codes', ic: 'star' },
  ];
  return `<div class="admin-tabs">${items.map((i) => `<a class="admin-tab ${active === i.k ? 'is-active' : ''}" href="${i.href}">${icon(i.ic)}<span>${L(lang, i.ar, i.en)}</span>${i.count ? `<b class="admin-tab__n">${i.count}</b>` : ''}</a>`).join('')}</div>`;
}

function adminShell(ctx, active, body) {
  const { lang } = ctx;
  return `${pageHead(ctx, L(lang, 'لوحة المشرف', 'Admin panel'), L(lang, 'التحكم في المكتبة والملفات والمحاضرات والطلاب. الصلاحية متحقق منها على السيرفر لكل صفحة.', 'Manage the library, files, lectures and students. Permission is checked on the server for every page.'))}
  <p style="margin:-6px 0 12px"><a class="btn btn--ghost btn--sm" href="/admin/preview-student">${icon('eye')}${L(lang, 'معاينة المنصة كطالب', 'Preview the site as a student')}</a></p>
  ${adminNav(ctx, active)}
  ${body}`;
}

/* ── أكواد التفعيل ─────────────────────────────────────────────────── */
function codesPage(ctx, data) {
  const { lang } = ctx;
  const made = Number(ctx.query && ctx.query.made) || 0;
  const rows = data.codes.map((c) => {
    const state = c.revoked ? badge(L(lang, 'ملغي', 'Revoked'), 'warn')
      : c.used_by ? badge(L(lang, 'مستخدم', 'Used'), 'muted')
        : badge(L(lang, 'متاح', 'Unused'), 'ok');
    return `<tr>
      <td><code dir="ltr" style="font-size:13px">${esc(c.code)}</code>${c.note ? `<small class="tiny"> · ${esc(c.note)}</small>` : ''}</td>
      <td>${Number(c.days||0)} ${L(lang, 'يوم', 'days')}</td>
      <td>${state}</td>
      <td>${c.used_by ? `${esc(c.used_name || '')}<small class="tiny"> · ${esc(c.used_at ? String(c.used_at).slice(0, 10) : '')}</small>` : '—'}</td>
      <td>${fmtDate(c.created_at, lang)}</td>
      <td class="t-actions">${!c.used_by && !c.revoked ? `<form method="post" action="/admin/codes" class="inline-form"><input type="hidden" name="action" value="code.revoke"><input type="hidden" name="code" value="${esc(c.code)}"><button class="iconbtn iconbtn--danger" title="${L(lang, 'إلغاء', 'Revoke')}">${icon('trash')}</button></form>` : ''}</td>
    </tr>`;
  }).join('');
  const body = adminShell(ctx, 'codes', `
  ${made ? `<div class="alert alert--ok">${L(lang, `اتولّد ${made} كود.`, `${made} code(s) generated.`)}</div>` : ''}
  <div class="grid grid--2">
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'توليد أكواد', 'Generate codes')}</h3></div>
      <form method="post" action="/admin/codes" class="form form--grid">
        <input type="hidden" name="action" value="code.create">
        <label class="field"><span>${L(lang, 'عدد الأكواد', 'How many')}</span><input class="input" type="number" name="count" min="1" max="200" value="10" dir="ltr"></label>
        <label class="field"><span>${L(lang, 'مدة العضوية (أيام)', 'Membership days')}</span><input class="input" type="number" name="days" min="1" max="730" value="30" dir="ltr"></label>
        <label class="field field--wide"><span>${L(lang, 'ملاحظة (اختياري)', 'Note (optional)')}</span><input class="input" name="note" maxlength="80" placeholder="${L(lang, 'مثال: دفعة أكتوبر', 'e.g. October batch')}"></label>
        <div class="field field--wide"><button class="btn btn--primary">${icon('plus')}${L(lang, 'ولّد', 'Generate')}</button></div>
      </form>
      <p class="hint">${L(lang, 'الكود بيتستخدم مرة واحدة بس، وبيتفتح من صفحة /redeem. الكود المتفعّل بيضيف المدة على عضوية الطالب الحالية.', 'A code works once and is redeemed at /redeem. Redeeming adds the days on top of the student’s current membership.')}</p>
    </section>
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'الحالة', 'Status')}</h3></div>
      <p class="muted">${L(lang, 'إجمالي', 'Total')}: <b>${Number(data.stats.total||0)}</b> · ${L(lang, 'مستخدم', 'Used')}: <b>${Number(data.stats.used||0)}</b> · ${L(lang, 'ملغي', 'Revoked')}: <b>${Number(data.stats.revoked||0)}</b></p>
      <p class="hint">${L(lang, 'المنصة مجانية — الأكواد بتفتح عضوية مسجّلة بس ومابتقفلش أي حاجة عن أي طالب.', 'The platform stays free: codes only record a membership date, they never lock anything away from a student.')}</p>
    </section>
  </div>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'الأكواد', 'Codes')}</h3><span class="tiny">${data.codes.length}</span></div>
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>${L(lang, 'الكود', 'Code')}</th><th>${L(lang, 'المدة', 'Days')}</th><th>${L(lang, 'الحالة', 'Status')}</th><th>${L(lang, 'استخدمه', 'Used by')}</th><th>${L(lang, 'اتولّد', 'Created')}</th><th></th></tr></thead>
        <tbody>${rows || `<tr><td colspan="6"><p class="empty-inline">${L(lang, 'مفيش أكواد لسه.', 'No codes yet.')}</p></td></tr>`}</tbody>
      </table>
    </div>
  </section>`);
  return layout(ctx, { title: L(lang, 'أكواد التفعيل', 'Activation codes'), active: 'admin', body });
}

function redeemPage(ctx, data) {
  const { lang } = ctx;
  const until = data.memberUntil ? String(data.memberUntil).slice(0, 10) : '';
  const body = `
  <div class="page-head"><div>
    <h1 class="page-title">${L(lang, 'كود التفعيل', 'Activation code')}</h1>
    <p class="page-sub">${L(lang, 'لو معاك كود من المنصة، اكتبه هنا وهيتضاف لعضويتك.', 'If you have a code from the platform, enter it here and it is added to your membership.')}</p>
  </div></div>
  ${data.error ? `<div class="alert alert--warn">${esc(data.error)}</div>` : ''}
  ${data.notice ? `<div class="alert alert--ok">${L(lang, 'تم التفعيل ✓', 'Activated ✓')}</div>` : ''}
  <div class="grid grid--2">
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'اكتب الكود', 'Enter your code')}</h3></div>
      <form method="post" action="/redeem" class="form">
        <label class="field"><span>${L(lang, 'الكود', 'Code')}</span><input class="input" name="code" dir="ltr" placeholder="BZ-XXXX-XXXX" maxlength="40" required></label>
        <div><button class="btn btn--primary">${L(lang, 'فعّل', 'Activate')}</button></div>
      </form>
    </section>
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'عضويتك', 'Your membership')}</h3></div>
      <p class="muted">${until ? `${L(lang, 'مفعّلة لحد', 'Active until')} <b>${esc(until)}</b>` : L(lang, 'لسه مفيش كود متفعل على حسابك.', 'No code activated on your account yet.')}</p>
      <p class="hint">${L(lang, 'كل محتوى المنصة مفتوح للجميع مجانًا — الكود بيسجّل مدة العضوية بس.', 'All content stays open to everyone for free — a code only records a membership date.')}</p>
    </section>
  </div>`;
  return layout(ctx, { title: L(lang, 'كود التفعيل', 'Activation code'), active: 'settings', body });
}

/* ── overview ─────────────────────────────────────────────────────── */
function dashboard(ctx, s, audit, system) {
  const { lang } = ctx;
  const stat = (ic, v, l) => `<div class="stat"><span class="stat__ic">${icon(ic)}</span><div><div class="stat__value">${esc(v)}</div><div class="stat__label">${esc(l)}</div></div></div>`;
  const body = adminShell(ctx, 'dash', `
  <div class="stats">
    ${stat('user', s.users, L(lang, 'حساب', 'accounts'))}
    ${stat('pdf', s.files, L(lang, 'ملف', 'files'))}
    ${stat('video', s.lectures, L(lang, 'محاضرة', 'lectures'))}
    ${stat('library', s.lessons, L(lang, 'درس', 'lessons'))}
  </div>
  <div class="grid grid--2 grid--wide">
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'حالة النظام', 'System status')}</h3><a href="/status">${L(lang, 'التفاصيل', 'Details')}</a></div>
      <ul class="checklist">
        <li class="${(system.adminConfigured || system.adminAccount) ? 'ok' : 'warn'}">${icon((system.adminConfigured || system.adminAccount) ? 'check' : 'close')}<span>${L(lang, 'بريد المشرف', 'Admin email')}: ${system.adminAccount ? esc(system.adminAccount) : (system.adminConfigured ? esc(config.adminEmail) : L(lang, 'محتاج ADMIN_EMAIL أو حساب أدمن', 'needs ADMIN_EMAIL or an admin account'))}</span></li>
        <li class="${system.google ? 'ok' : 'warn'}">${icon(system.google ? 'check' : 'close')}<span>${L(lang, 'الدخول بجوجل', 'Google sign-in')}: ${system.google ? L(lang, 'مفعّل', 'enabled') : L(lang, 'محتاج GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET', 'needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET')}</span></li>
        <li class="${system.ai ? 'ok' : 'warn'}">${icon(system.ai ? 'check' : 'close')}<span>${L(lang, 'Bac AI', 'Bac AI')}: ${system.ai ? L(lang, 'مفعّل', 'enabled') : L(lang, 'المرحلة ٣ — محتاج مفتاح خدمة', 'phase 3 — needs a service key')}</span></li>
        <li class="ok">${icon('check')}<span>${L(lang, 'التخزين', 'Storage')}: ${esc(fmtSize(s.storage))} ${L(lang, 'في', 'in')} <code>data/uploads</code></span></li>
      </ul>
      <div class="callout">
        <strong>${L(lang, 'الأقسام اللي لسه مش مبنية', 'Sections not built yet')}</strong>
        <p>${L(lang, 'قارئ PDF، الكشكول، Bac AI، بنك الأسئلة، الامتحانات، أخطائي، البطاقات، الجدول، المجتمع — لسه في المراحل ٢–٥ وبتظهر في القائمة بعلامة المرحلة. مفيش ولا زرار منها بيدّعي إنه شغال. المكتبة الصوتية والأناشيد شغالة وبتتدار من تاب «المكتبة الصوتية».', 'PDF reader, notebook, Bac AI, question bank, exams, mistakes, flashcards, schedule, community — still phases 2–5 and marked in the menu. None pretends to work. The audio library and anthems are live, managed from the Audio library tab.')}</p>
      </div>
    </section>
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'آخر العمليات', 'Recent actions')}</h3><a href="/admin/audit">${L(lang, 'السجل كامل', 'Full log')}</a></div>
      ${audit.length ? `<div class="list">${audit.map((a) => `<div class="list__item list__item--static"><span class="list__ic">${icon('shield')}</span><span class="list__text"><strong>${esc(a.action)}</strong><small>${esc(a.actor_email || '—')} · ${esc(a.detail || '')} · ${fmtRelative(a.created_at, lang)}</small></span></div>`).join('')}</div>` : `<p class="empty-inline">${L(lang, 'مفيش عمليات مسجلة بعد.', 'No actions logged yet.')}</p>`}
    </section>
  </div>`);
  return layout(ctx, { title: L(lang, 'لوحة المشرف', 'Admin'), active: 'admin', body });
}

/* ── library manager ──────────────────────────────────────────────── */
function libraryPage(ctx, subjects) {
  const { lang } = ctx;
  const icons = ['book', 'pen', 'history', 'globe', 'atom', 'library'];
  const blocks = subjects.map((s) => `
  <section class="admin-subject" style="--sub:${esc(s.color)}">
    <header class="admin-subject__head">
      <div class="admin-subject__title">
        <span class="dot" style="--sub:${esc(s.color)}"></span>
        <h3>${esc(subjectName(s, lang))}</h3>
        <code dir="ltr">/library/s/${esc(s.slug)}</code>
      </div>
      <form method="post" action="/admin/library" class="subject-rename">
        <input type="hidden" name="action" value="subject.rename"><input type="hidden" name="id" value="${s.id}">
        <input class="input input--sm" name="name_ar" value="${esc(s.name_ar)}" aria-label="${L(lang, 'الاسم بالعربي', 'Name (AR)')}" placeholder="${L(lang, 'الاسم بالعربي', 'Name (AR)')}">
        <input class="input input--sm" name="name_en" value="${esc(s.name_en)}" aria-label="${L(lang, 'الاسم بالإنجليزي', 'Name (EN)')}" placeholder="${L(lang, 'الاسم بالإنجليزي', 'Name (EN)')}">
        <input class="input input--color" type="color" name="color" value="${esc(s.color)}" aria-label="${L(lang, 'اللون', 'Colour')}">
        <button class="btn btn--sm btn--ghost">${icon('edit')}${L(lang, 'حفظ', 'Save')}</button>
      </form>
      <form method="post" action="/admin/library" onsubmit="return confirm('${L(lang, 'حذف المادة وكل محتواها؟', 'Delete the subject and everything in it?')}')">
        <input type="hidden" name="action" value="subject.delete"><input type="hidden" name="id" value="${s.id}">
        <button class="iconbtn iconbtn--danger" title="${L(lang, 'حذف المادة', 'Delete subject')}">${icon('trash')}</button>
      </form>
    </header>
    <div class="admin-terms">
    ${s.terms.map((t) => `
      <div class="admin-term">
        <div class="admin-term__head">
          <h4>${esc(lang === 'en' ? t.name_en : t.name_ar)}</h4>
          <form method="post" action="/admin/library" class="admin-add">
            <input type="hidden" name="action" value="unit.create"><input type="hidden" name="term_id" value="${t.id}">
            <input class="input input--sm" name="name_ar" placeholder="${L(lang, 'وحدة جديدة (عربي)', 'New unit (AR)')}" required>
            <input class="input input--sm" name="name_en" placeholder="${L(lang, 'وحدة جديدة (إنجليزي)', 'New unit (EN)')}">
            <button class="btn btn--sm btn--primary">${icon('plus')}${L(lang, 'إضافة وحدة', 'Add unit')}</button>
          </form>
          <form method="post" action="/admin/library" onsubmit="return confirm('${L(lang, 'حذف الترم؟', 'Delete the term?')}')">
            <input type="hidden" name="action" value="term.delete"><input type="hidden" name="id" value="${t.id}">
            <button class="iconbtn iconbtn--danger" title="${L(lang, 'حذف الترم', 'Delete term')}">${icon('trash')}</button>
          </form>
        </div>
        ${t.units.length ? t.units.map((u) => `
          <div class="admin-unit">
            <div class="admin-unit__head">
              <span class="admin-unit__name">${esc(lang === 'en' ? u.name_en : u.name_ar)}</span>
              <span class="tiny">${L(lang, `${u.lessons.length} درس`, `${u.lessons.length} lesson(s)`)}</span>
              <form method="post" action="/admin/library" onsubmit="return confirm('${L(lang, 'حذف الوحدة؟', 'Delete the unit?')}')">
                <input type="hidden" name="action" value="unit.delete"><input type="hidden" name="id" value="${u.id}">
                <button class="iconbtn iconbtn--danger iconbtn--sm" title="${L(lang, 'حذف الوحدة', 'Delete unit')}">${icon('trash')}</button>
              </form>
            </div>
            <ul class="admin-lessons">
              ${u.lessons.length ? u.lessons.map((l) => `<li>
                <div class="admin-lesson__row">
                  <span class="admin-lesson__name">${esc(lang === 'en' ? l.name_en : l.name_ar)}</span>
                  <span class="tiny">${L(lang, `${l.files} ملف · ${l.lectures} محاضرة`, `${l.files} file(s) · ${l.lectures} lecture(s)`)}</span>
                </div>
                <div class="admin-lesson__actions">
                  <a class="btn btn--sm btn--ghost" href="/library/l/${l.id}">${icon('eye')}${L(lang, 'عرض', 'View')}</a>
                  <details class="mini-edit">
                    <summary class="btn btn--sm btn--ghost">${icon('edit')}${L(lang, 'تعديل', 'Rename')}</summary>
                    <form method="post" action="/admin/library" class="admin-add">
                      <input type="hidden" name="action" value="lesson.rename"><input type="hidden" name="id" value="${l.id}">
                      <input class="input input--sm" name="name_ar" value="${esc(l.name_ar)}" aria-label="AR">
                      <input class="input input--sm" name="name_en" value="${esc(l.name_en)}" aria-label="EN">
                      <button class="btn btn--sm btn--primary">${L(lang, 'حفظ', 'Save')}</button>
                    </form>
                  </details>
                  <form method="post" action="/admin/library" onsubmit="return confirm('${L(lang, 'حذف الدرس؟', 'Delete the lesson?')}')">
                    <input type="hidden" name="action" value="lesson.delete"><input type="hidden" name="id" value="${l.id}">
                    <button class="iconbtn iconbtn--danger iconbtn--sm" title="${L(lang, 'حذف الدرس', 'Delete lesson')}">${icon('trash')}</button>
                  </form>
                </div>
              </li>`).join('') : `<li class="admin-lessons__empty tiny">${L(lang, 'مفيش دروس في الوحدة دي.', 'No lessons in this unit.')}</li>`}
            </ul>
            <form method="post" action="/admin/library" class="admin-add admin-add--lesson">
              <input type="hidden" name="action" value="lesson.create"><input type="hidden" name="unit_id" value="${u.id}">
              <input class="input input--sm" name="name_ar" placeholder="${L(lang, 'درس جديد (عربي)', 'New lesson (AR)')}" required>
              <input class="input input--sm" name="name_en" placeholder="${L(lang, 'درس جديد (إنجليزي)', 'New lesson (EN)')}">
              <button class="btn btn--sm btn--primary">${icon('plus')}${L(lang, 'إضافة درس', 'Add lesson')}</button>
            </form>
          </div>`).join('') : `<p class="empty-inline">${L(lang, 'ضيف أول وحدة في الترم ده.', 'Add the first unit to this term.')}</p>`}
      </div>`).join('')}
    </div>
  </section>`).join('');

  const body = adminShell(ctx, 'library', `
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'إضافة مادة', 'Add a subject')}</h3></div>
    <form method="post" action="/admin/library" class="admin-add admin-add--subject">
      <input type="hidden" name="action" value="subject.create">
      <input class="input" name="name_ar" placeholder="${L(lang, 'اسم المادة بالعربي', 'Subject name (AR)')}" required>
      <input class="input" name="name_en" placeholder="${L(lang, 'اسم المادة بالإنجليزي', 'Subject name (EN)')}">
      <input class="input" name="slug" placeholder="slug (english-url)" pattern="[a-z0-9-]+">
      <input class="input input--color" type="color" name="color" value="#2f6bff" aria-label="${L(lang, 'اللون', 'Colour')}">
      <select class="input" name="icon" aria-label="${L(lang, 'الأيقونة', 'Icon')}">${icons.map((i) => `<option value="${i}">${i}</option>`).join('')}</select>
      <button class="btn btn--primary">${icon('plus')}${L(lang, 'إضافة', 'Add')}</button>
    </form>
    <p class="hint">${L(lang, 'الترم الأول والثاني بيتعملوا تلقائي مع أي مادة جديدة.', 'Term 1 and term 2 are created automatically with every new subject.')}</p>
  </section>
  ${blocks || `<p class="empty-inline">${L(lang, 'مفيش مواد.', 'No subjects.')}</p>`}`);
  return layout(ctx, { title: L(lang, 'المكتبة', 'Library'), active: 'admin', body });
}

/* ── files ────────────────────────────────────────────────────────── */
function filesPage(ctx, data) {
  const { lang } = ctx;
  const opts = data.lessons.map((l) => `<option value="${l.id}" ${data.lessonId === l.id ? 'selected' : ''}>${esc(l.subject_ar)} — ${esc(l.unit_ar)} — ${esc(l.name_ar)}</option>`).join('');
  const rows = data.files.map((f) => `<tr>
      <td><div class="tcell"><span class="file-dot">${icon('pdf')}</span><div><strong>${esc(f.title_ar)}</strong><small>${esc(f.lesson_ar || '—')} · ${fmtSize(f.size)} · ${fmtDate(f.created_at, lang)}</small></div></div></td>
      <td>${badge(kindLabel(f.kind, lang), 'muted')}</td>
      <td>
        <form method="post" action="/admin/files" class="inline-form">
          <input type="hidden" name="action" value="file.update"><input type="hidden" name="id" value="${f.id}">
          <label class="switch"><input type="checkbox" name="published" value="1" ${f.published ? 'checked' : ''} onchange="this.form.submit()"><span></span>${L(lang, 'منشور', 'Published')}</label>
          <label class="switch"><input type="checkbox" name="allow_download" value="1" ${f.allow_download ? 'checked' : ''} onchange="this.form.submit()"><span></span>${L(lang, 'تحميل', 'Download')}</label>
        </form>
        <form method="post" action="/admin/files" class="inline-form">
          <input type="hidden" name="action" value="file.update"><input type="hidden" name="id" value="${f.id}">
          <input type="hidden" name="published" value="${f.published ? 1 : 0}">
          <input type="hidden" name="allow_download" value="${f.allow_download ? 1 : 0}">
          <input class="input input--sm" type="datetime-local" name="publish_at" value="${cairoInput(f.publish_at)}" dir="ltr" aria-label="publish_at">
          <button class="btn btn--sm btn--ghost" title="${L(lang, 'جدولة النشر', 'Schedule publishing')}">${icon('clock')}</button>
        </form>
        ${scheduleBadge(f.publish_at, lang)}
      </td>
      <td class="t-actions">
        <a class="iconbtn" href="/library/f/${f.id}" title="${L(lang, 'عرض', 'View')}">${icon('eye')}</a>
        <form method="post" action="/admin/files" class="inline-form">
          <input type="hidden" name="action" value="file.rename"><input type="hidden" name="id" value="${f.id}">
          <input class="input input--sm" name="title_ar" value="${esc(f.title_ar)}" aria-label="title">
          <button class="iconbtn" title="${L(lang, 'تعديل الاسم', 'Rename')}">${icon('edit')}</button>
        </form>
        <form method="post" action="/admin/files" onsubmit="return confirm('${L(lang, 'حذف الملف؟', 'Delete this file?')}')">
          <input type="hidden" name="action" value="file.delete"><input type="hidden" name="id" value="${f.id}">
          <button class="iconbtn iconbtn--danger" title="${L(lang, 'حذف', 'Delete')}">${icon('trash')}</button>
        </form>
      </td>
    </tr>`).join('');

  const upCount = Number(ctx.query && ctx.query.count) || 0;
  const upSkipped = Number(ctx.query && ctx.query.skipped) || 0;
  const flash = upCount
    ? `<div class="alert alert--ok">${L(lang, `اترفع ${upCount} ملف بنجاح.`, `${upCount} file(s) uploaded.`)}${upSkipped ? ' ' + L(lang, `${upSkipped} ملف اتخطى لأن نوعه مش مسموح.`, `${upSkipped} skipped: file type not allowed.`) : ''}</div>`
    : '';
  const body = adminShell(ctx, 'files', `
  ${ctx.query.err ? `<div class="alert alert--error">${esc(ctx.query.err)}</div>` : ''}
  ${flash}
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'رفع ملف', 'Upload a file')}</h3><span class="tiny">${L(lang, `الحد الأقصى ${Math.round(config.maxUploadBytes / 1048576)} ميجا`, `max ${Math.round(config.maxUploadBytes / 1048576)} MB`)}</span></div>
    <form method="post" action="/admin/files" enctype="multipart/form-data" class="form form--grid">
      <input type="hidden" name="action" value="file.upload">
      <label class="field"><span>${L(lang, 'الدرس', 'Lesson')}</span>
        <select class="input" name="lesson_id" required><option value="">${L(lang, 'اختار الدرس', 'Choose a lesson')}</option>${opts}</select></label>
      <label class="field"><span>${L(lang, 'نوع الملف', 'File type')}</span>
        <select class="input" name="kind">${Object.entries(FILE_KINDS).map(([k, v]) => `<option value="${k}">${L(lang, v.ar, v.en)}</option>`).join('')}</select></label>
      <label class="field field--wide"><span>${L(lang, 'عنوان الملف (عربي)', 'File title (AR)')}</span><input class="input" name="title_ar" maxlength="160" placeholder="${L(lang, 'مثال: ملزمة الحركة الدائرية', 'e.g. Circular motion booklet')}"></label>
      <label class="field field--wide"><span>${L(lang, 'عنوان بالإنجليزي (اختياري)', 'Title in English (optional)')}</span><input class="input" name="title_en" maxlength="160"></label>
      <label class="field field--wide"><span>${L(lang, 'الملفات (تقدر تختار أكتر من ملف)', 'Files (you can pick more than one)')}</span><input class="input input--file" type="file" name="file" multiple required></label>
      <p class="hint field--wide">${L(lang, 'لو رفعت أكتر من ملف مرة واحدة: العنوان اللي فوق بيتحط لأول ملف بس، والباقي بياخد اسم الملف نفسه كعنوان. تقدر تعدّل أي عنوان بعد الرفع.', 'Uploading several files at once: the title above is used for the first file only; the rest take their own file name as the title. You can edit any title after upload.')}</p>
      <label class="field"><span>${L(lang, 'جدولة النشر (بتوقيت القاهرة)', 'Schedule publishing (Cairo time)')}</span><input class="input" type="datetime-local" name="publish_at" dir="ltr"></label>
      <div class="field field--wide check-row">
        <label class="switch"><input type="checkbox" name="published" value="1" checked><span></span>${L(lang, 'انشر فوراً', 'Publish now')}</label>
        <label class="switch"><input type="checkbox" name="allow_download" value="1" checked><span></span>${L(lang, 'اسمح بالتحميل', 'Allow download')}</label>
      </div>
      <p class="hint field--wide">${L(lang, 'لو حطيت وقت جدولة في المستقبل، الملف هيتحفظ من غير نشر وينزل لوحده في وقته.', 'If you set a future time, the file is saved unpublished and goes live by itself at that time.')}</p>
      <div class="field field--wide"><button class="btn btn--primary">${icon('upload')}${L(lang, 'رفع', 'Upload')}</button></div>
    </form>
  </section>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'الملفات', 'Files')}</h3><span class="tiny">${data.files.length}</span></div>
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>${L(lang, 'الملف', 'File')}</th><th>${L(lang, 'النوع', 'Type')}</th><th>${L(lang, 'الحالة', 'Status')}</th><th></th></tr></thead>
        <tbody>${rows || `<tr><td colspan="4"><p class="empty-inline">${L(lang, 'مفيش ملفات مرفوعة.', 'No files uploaded yet.')}</p></td></tr>`}</tbody>
      </table>
    </div>
  </section>`);
  return layout(ctx, { title: L(lang, 'الملفات', 'Files'), active: 'admin', body });
}

/* ── lectures ─────────────────────────────────────────────────────── */
function lecturesPage(ctx, data) {
  const { lang } = ctx;
  const lessons = data.lessons.map((l) => `<option value="${l.id}">${esc(l.subject_ar)} — ${esc(l.name_ar)}</option>`).join('');
  const chapters = (data.chapters || []).map((c) => `<option value="${c.id}" data-subject="${c.subject_id}">${esc(c.subject_ar)} · ${esc(c.term_ar)} · ${esc(c.name_ar)}${c.lecture_count ? ` (${c.lecture_count})` : ''}</option>`).join('');
  const teachers = data.teachers.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
  const rows = data.lectures.map((l) => `<tr>
      <td><div class="tcell"><span class="file-dot">${icon('video')}</span><div><strong>${esc(l.title)}</strong><small>${esc(l.subject_ar || '—')} · ${esc(l.chapter_ar || L(lang, 'بدون فصل', 'no chapter'))} · ${esc(l.teacher_name || '—')} · ${l.youtube_id ? 'YouTube' : L(lang, 'ملف مرفوع', 'uploaded file')}</small></div></div></td>
      <td>${fmtDuration(l.duration_sec)}</td>
      <td>
        <form method="post" action="/admin/lectures" class="inline-form">
          <input type="hidden" name="action" value="lecture.publish"><input type="hidden" name="id" value="${l.id}">
          <label class="switch"><input type="checkbox" name="published" value="1" ${l.published ? 'checked' : ''} onchange="this.form.submit()"><span></span>${L(lang, 'منشورة', 'Published')}</label>
        </form>
        <form method="post" action="/admin/lectures" class="inline-form">
          <input type="hidden" name="action" value="lecture.publish"><input type="hidden" name="id" value="${l.id}">
          <input type="hidden" name="published" value="${l.published ? 1 : 0}">
          <input class="input input--sm" type="datetime-local" name="publish_at" value="${cairoInput(l.publish_at)}" dir="ltr" aria-label="publish_at">
          <button class="btn btn--sm btn--ghost" title="${L(lang, 'جدولة النشر', 'Schedule publishing')}">${icon('clock')}</button>
        </form>
        ${scheduleBadge(l.publish_at, lang)}
      </td>
      <td class="t-actions">
        <a class="iconbtn" href="/lectures/${l.id}" title="${L(lang, 'عرض', 'View')}">${icon('eye')}</a>
        <form method="post" action="/admin/lectures" class="inline-form">
          <input type="hidden" name="action" value="lecture.attach"><input type="hidden" name="id" value="${l.id}">
          <select class="input input--sm" name="file_id"><option value="">${L(lang, 'اربط ملزمة…', 'Attach booklet…')}</option>${data.allFiles.map((f) => `<option value="${f.id}">${esc(f.title_ar)}</option>`).join('')}</select>
          <button class="btn btn--sm btn--ghost">${icon('plus')}</button>
        </form>
        <form method="post" action="/admin/lectures" onsubmit="return confirm('${L(lang, 'حذف المحاضرة؟', 'Delete the lecture?')}')">
          <input type="hidden" name="action" value="lecture.delete"><input type="hidden" name="id" value="${l.id}">
          <button class="iconbtn iconbtn--danger">${icon('trash')}</button>
        </form>
      </td>
    </tr>`).join('');

  const body = adminShell(ctx, 'lectures', `
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'إضافة محاضرة', 'Add a lecture')}</h3></div>
    <form method="post" action="/admin/lectures" enctype="multipart/form-data" class="form form--grid">
      <input type="hidden" name="action" value="lecture.create">
      <label class="field field--wide"><span>${L(lang, 'عنوان المحاضرة', 'Lecture title')}</span><input class="input" name="title" required maxlength="160"></label>
      <label class="field"><span>${L(lang, 'المادة', 'Subject')}</span><select class="input" name="subject_id">${data.subjects.map((s) => `<option value="${s.id}">${esc(subjectName(s, lang))}</option>`).join('')}</select></label>
      <label class="field"><span>${L(lang, 'المدرس', 'Teacher')}</span><select class="input" name="teacher_id"><option value="">—</option>${teachers}</select></label>
      <label class="field"><span>${L(lang, 'الترم', 'Term')}</span><select class="input" name="term"><option value="term1">${L(lang, 'الترم الأول', 'Term 1')}</option><option value="term2">${L(lang, 'الترم الثاني', 'Term 2')}</option></select></label>
      <label class="field"><span>${L(lang, 'الفصل', 'Chapter')}</span><select class="input" name="chapter_id" id="lecChapter"><option value="">${L(lang, '— بدون فصل —', '— No chapter —')}</option>${chapters}</select></label>
      <label class="field"><span>${L(lang, 'أو فصل جديد', 'Or a new chapter')}</span><input class="input" name="new_chapter" placeholder="${L(lang, 'الفصل الأول', 'Chapter 1')}" maxlength="120"></label>
      <label class="field field--wide"><span>${L(lang, 'رابط يوتيوب', 'YouTube link')}</span><input class="input" name="youtube" placeholder="https://www.youtube.com/watch?v=…" dir="ltr" required></label>
      <label class="field"><span>${L(lang, 'المدة (د:ث)', 'Length (m:ss)')}</span><input class="input" name="duration" placeholder="12:30" dir="ltr"></label>
      <label class="field"><span>${L(lang, 'الترتيب داخل الفصل', 'Order inside the chapter')}</span><input class="input" type="number" name="sort" min="0" step="1" value="0" dir="ltr"></label>
      <label class="field field--wide"><span>${L(lang, 'الدرس في المكتبة (اختياري)', 'Library lesson (optional)')}</span><select class="input" name="lesson_id"><option value="">—</option>${lessons}</select></label>
      <label class="field field--wide"><span>${L(lang, 'الوصف', 'Description')}</span><textarea class="input input--area" name="description" rows="3"></textarea></label>
      <label class="field"><span>${L(lang, 'جدولة النشر (بتوقيت القاهرة)', 'Schedule publishing (Cairo time)')}</span><input class="input" type="datetime-local" name="publish_at" dir="ltr"></label>
      <div class="field field--wide check-row"><label class="switch"><input type="checkbox" name="published" value="1" checked><span></span>${L(lang, 'انشر فوراً', 'Publish now')}</label></div>
      <p class="hint field--wide">${L(lang, 'لو حددت وقت في المستقبل، المحاضرة بتتحفظ مستخبية وتظهر لوحدها في وقتها.', 'A future time keeps the lecture hidden and publishes it automatically at that moment.')}</p>
      <div class="field field--wide"><button class="btn btn--primary">${icon('plus')}${L(lang, 'إضافة المحاضرة', 'Add lecture')}</button></div>
    </form>
    <p class="hint">${L(lang, 'المحاضرات بتتشغّل بـ embed من يوتيوب على قناة المدرس — مفيش تنزيل ولا رفع فيديو على السيرفر. لو كتبت اسم فصل جديد بيتضاف تحت المادة والترم اللي مختارهم.', 'Lectures are embedded from YouTube on the teacher’s channel — no video is downloaded or uploaded to the server. A new chapter name is created under the subject and term you picked.')}</p>
    <script>
      (function () {
        var sub = document.querySelector('select[name="subject_id"]');
        var ch = document.getElementById('lecChapter');
        if (!sub || !ch) return;
        function sync() {
          var sid = sub.value;
          Array.prototype.forEach.call(ch.options, function (o) {
            if (!o.value) return;
            var on = !sid || o.getAttribute('data-subject') === sid;
            o.hidden = !on;
            if (!on && o.selected) ch.value = '';
          });
        }
        sub.addEventListener('change', sync);
        sync();
      })();
    </script>
  </section>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'المحاضرات', 'Lectures')}</h3><span class="tiny">${data.lectures.length}</span></div>
    <div class="table-wrap"><table class="table">
      <thead><tr><th>${L(lang, 'المحاضرة', 'Lecture')}</th><th>${L(lang, 'المدة', 'Length')}</th><th>${L(lang, 'الحالة', 'Status')}</th><th></th></tr></thead>
      <tbody>${rows || `<tr><td colspan="4"><p class="empty-inline">${L(lang, 'مفيش محاضرات.', 'No lectures yet.')}</p></td></tr>`}</tbody>
    </table></div>
  </section>`);
  return layout(ctx, { title: L(lang, 'المحاضرات', 'Lectures'), active: 'admin', body });
}

/* ── inquiries / complaints ───────────────────────────────────────── */
function inquiriesPage(ctx, data) {
  const { lang } = ctx;
  const chip = (key, label, count) => `<a class="chip ${data.filter === key ? 'is-active' : ''}" href="/admin/inquiries${key === 'all' ? '' : '?status=' + key}">${esc(label)} <span class="chip__n">${count}</span></a>`;
  const counts = data.counts || { all: 0, new: 0, replied: 0, closed: 0 };
  const list = data.items.length
    ? data.items.map((q) => inquiryPages.inquiryItem(ctx, q, { admin: true })).join('')
    : `<div class="card"><div class="empty">${icon('chat')}<p>${L(lang, 'مفيش استفسارات في القسم ده.', 'No inquiries in this filter.')}</p></div></div>`;
  const body = adminShell(ctx, 'inquiries', `
  <div class="chips">
    ${chip('all', L(lang, 'الكل', 'All'), counts.all)}
    ${chip('new', L(lang, 'جديد', 'New'), counts.new)}
    ${chip('replied', L(lang, 'تم الرد', 'Replied'), counts.replied)}
    ${chip('closed', L(lang, 'مقفول', 'Closed'), counts.closed)}
  </div>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'استفسارات الطلاب', 'Student inquiries')}</h3><span class="tiny">${data.items.length}</span></div>
    <div class="inquiry-list">${list}</div>
  </section>`);
  return layout(ctx, { title: L(lang, 'الاستفسارات', 'Inquiries'), active: 'admin', body });
}

/* ── teachers ─────────────────────────────────────────────────────── */
function teachersPage(ctx, data) {
  const { lang } = ctx;
  const rows = data.teachers.map((t) => `<tr>
    <td><div class="tcell"><span class="avatar" style="--av:${esc(t.color || '#2f6bff')}">${esc(t.name.charAt(0))}</span><div><strong>${esc(t.name)}</strong><small>${esc(t.subject_ar || '—')} · ${esc(t.grade)}</small></div></div></td>
    <td>${t.channel_url ? `<a href="${esc(t.channel_url)}" target="_blank" rel="noopener" dir="ltr">${esc(t.channel_url)}</a>` : '—'}</td>
    <td class="t-actions">
      <form method="post" action="/admin/teachers" onsubmit="return confirm('${L(lang, 'حذف المدرس؟', 'Delete this teacher?')}')">
        <input type="hidden" name="action" value="teacher.delete"><input type="hidden" name="id" value="${t.id}">
        <button class="iconbtn iconbtn--danger">${icon('trash')}</button>
      </form>
    </td>
  </tr>`).join('');
  const body = adminShell(ctx, 'teachers', `
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'إضافة مدرس', 'Add a teacher')}</h3></div>
    <form method="post" action="/admin/teachers" enctype="multipart/form-data" class="form form--grid">
      <input type="hidden" name="action" value="teacher.create">
      <label class="field"><span>${L(lang, 'اسم المدرس', 'Teacher name')}</span><input class="input" name="name" required maxlength="80"></label>
      <label class="field"><span>${L(lang, 'المادة', 'Subject')}</span><select class="input" name="subject_id">${data.subjects.map((s) => `<option value="${s.id}">${esc(subjectName(s, lang))}</option>`).join('')}</select></label>
      <label class="field"><span>${L(lang, 'الترم', 'Term')}</span><select class="input" name="term"><option value="term1">${L(lang, 'الترم الأول', 'Term 1')}</option><option value="term2">${L(lang, 'الترم الثاني', 'Term 2')}</option></select></label>
      <label class="field"><span>${L(lang, 'الصف', 'Grade')}</span><input class="input" name="grade" value="تانية بكالوريا" maxlength="40"></label>
      <label class="field field--wide"><span>${L(lang, 'رابط القناة', 'Channel link')}</span><input class="input" name="channel_url" dir="ltr" placeholder="https://www.youtube.com/@…"></label>
      <label class="field field--wide"><span>${L(lang, 'صورة المدرس (اختياري)', 'Teacher photo (optional)')}</span><input class="input input--file" type="file" name="photo" accept="image/*"></label>
      <div class="field field--wide"><button class="btn btn--primary">${icon('plus')}${L(lang, 'إضافة', 'Add')}</button></div>
    </form>
  </section>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'المدرسون', 'Teachers')}</h3><span class="tiny">${data.teachers.length}</span></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>${L(lang, 'المدرس', 'Teacher')}</th><th>${L(lang, 'القناة', 'Channel')}</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="4"><p class="empty-inline">${L(lang, 'مفيش مدرسين مضافين.', 'No teachers yet.')}</p></td></tr>`}</tbody></table></div>
  </section>`);
  return layout(ctx, { title: L(lang, 'المدرسون', 'Teachers'), active: 'admin', body });
}

/* ── mind maps ────────────────────────────────────────────────────── */
function mindmapsPage(ctx, data) {
  const { lang } = ctx;
  const subjectOf = (id) => {
    const s = data.subjects.find((x) => Number(x.id) === Number(id));
    return s ? subjectName(s, lang) : L(lang, 'بدون مادة', 'No subject');
  };
  const subjectOpts = (sel) => data.subjects.map((s) => `<option value="${s.id}" ${Number(sel) === Number(s.id) ? 'selected' : ''}>${esc(subjectName(s, lang))}</option>`).join('');
  const termOpts = (sel) => ['term1', 'term2'].map((t) => `<option value="${t}" ${sel === t ? 'selected' : ''}>${t === 'term2' ? L(lang, 'الترم الثاني', 'Term 2') : L(lang, 'الترم الأول', 'Term 1')}</option>`).join('');
  const rows = data.maps.map((m) => {
    const isPdf = m.kind === 'pdf';
    return `<tr>
      <td><div class="tcell">${isPdf ? `<span class="avatar">${icon('pdf')}</span>` : `<img class="mm-thumb" src="/${esc(m.image_path)}" alt="" loading="lazy">`}
        <div><strong>${esc(m.title_ar)}</strong><small>${esc(m.lesson || '—')}</small></div></div></td>
      <td>${esc(subjectOf(m.subject_id))}</td>
      <td>${m.term === 'term2' ? L(lang, 'الثاني', 'T2') : L(lang, 'الأول', 'T1')}</td>
      <td>${m.hidden ? badge(L(lang, 'مخفي', 'Hidden'), 'warn') : badge(L(lang, 'ظاهر', 'Visible'), 'ok')}</td>
      <td class="t-actions">
        <form method="post" action="/admin/mindmaps">
          <input type="hidden" name="action" value="mm.toggle"><input type="hidden" name="id" value="${m.id}">
          <button class="iconbtn" aria-label="${L(lang, 'إظهار/إخفاء', 'Show/hide')}">${icon(m.hidden ? 'eye' : 'lock')}</button>
        </form>
        <form method="post" action="/admin/mindmaps" onsubmit="return confirm('${L(lang, 'حذف الخريطة؟', 'Delete this map?')}')">
          <input type="hidden" name="action" value="mm.delete"><input type="hidden" name="id" value="${m.id}">
          <button class="iconbtn iconbtn--danger">${icon('trash')}</button>
        </form>
      </td>
    </tr>`;
  }).join('');

  const body = adminShell(ctx, 'mindmaps', `
  ${ctx.query.err ? `<div class="alert alert--error">${esc(ctx.query.err)}</div>` : ''}
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'إضافة خريطة ذهنية', 'Add a mind map')}</h3></div>
    <form method="post" action="/admin/mindmaps" enctype="multipart/form-data" class="form form--grid">
      <input type="hidden" name="action" value="mm.create">
      <label class="field field--wide"><span>${L(lang, 'العنوان', 'Title')}</span><input class="input" name="title_ar" required maxlength="120" placeholder="${L(lang, 'مثلاً: خريطة الوحدة الأولى — الكيمياء العضوية', 'e.g. Unit 1 map — organic chemistry')}"></label>
      <label class="field"><span>${L(lang, 'المادة', 'Subject')}</span><select class="input" name="subject_id">${subjectOpts(null)}</select></label>
      <label class="field"><span>${L(lang, 'الترم', 'Term')}</span><select class="input" name="term">${termOpts('term1')}</select></label>
      <label class="field"><span>${L(lang, 'الدرس / الوحدة', 'Lesson / unit')}</span><input class="input" name="lesson" maxlength="120" placeholder="${L(lang, 'الوحدة الأولى', 'Unit 1')}"></label>
      <label class="field"><span>${L(lang, 'الترتيب', 'Order')}</span><input class="input" type="number" name="sort" value="0" min="0" max="9999"></label>
      <label class="field field--wide"><span>${L(lang, 'الصورة أو ملف PDF (PNG / JPG / PDF، أقصى حجم مسموح)', 'Image or PDF (PNG / JPG / PDF, within the upload limit)')}</span>
        <input class="input input--file" type="file" name="file" accept="image/png,image/jpeg,image/webp,application/pdf" required></label>
      <div class="field field--wide"><button class="btn btn--primary">${icon('plus')}${L(lang, 'إضافة', 'Add')}</button></div>
    </form>
    <p class="hint">${L(lang, 'الملفات بتتحوّل لصور مصغرة على الصفحة (lazy loading)، والضغط على الخريطة بيفتحها في عارض بزوم. خلّي مقاس الصورة معقول عشان الصفحة تفضل خفيفة.', 'Files show as thumbnails on the page (lazy loaded), and tapping a map opens it in a zoomable viewer. Keep images reasonably sized so the page stays light.')}</p>
  </section>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'الخرائط', 'Maps')}</h3><span class="tiny">${data.maps.length}</span></div>
    ${data.maps.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>${L(lang, 'الخريطة', 'Map')}</th><th>${L(lang, 'المادة', 'Subject')}</th><th>${L(lang, 'الترم', 'Term')}</th><th>${L(lang, 'الحالة', 'Status')}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
      : `<p class="empty-inline">${L(lang, 'مفيش خرائط مضافة لسه.', 'No maps added yet.')}</p>`}
  </section>`);
  return layout(ctx, { title: L(lang, 'الخرائط الذهنية', 'Mind maps'), active: 'admin', body });
}

/* ── students ─────────────────────────────────────────────────────── */
function studentsPage(ctx, data) {
  const { lang } = ctx;
  const users = data.users || [];
  const sort = data.sort || 'recent';
  const fmtHours = (sec) => {
    const h = Math.floor((Number(sec) || 0) / 3600);
    const m = Math.round(((Number(sec) || 0) % 3600) / 60);
    return h ? `${h} ${L(lang, 'س', 'h')} ${m} ${L(lang, 'د', 'm')}` : `${m} ${L(lang, 'د', 'm')}`;
  };
  const rows = users.map((u) => `<tr>
    <td><div class="tcell"><span class="avatar" style="--av:${esc(u.avatar_color)}">${esc(u.name.charAt(0))}</span><div><strong><a href="/admin/students/${u.id}">${esc(u.name)}</a></strong><small>${esc(u.email)}</small></div></div></td>
    <td>${u.role === 'admin' ? badge(L(lang, 'مشرف', 'Admin'), 'brand') : badge(L(lang, 'طالب', 'Student'), 'muted')}</td>
    <td>${fmtDate(u.created_at, lang)}</td>
    <td>${u.last_seen_at ? fmtRelative(u.last_seen_at, lang) : '—'}</td>
    <td><b>${fmtHours(u.watched_sec)}</b></td>
    <td>${u.started || 0} / ${u.completed || 0}</td>
    <td>${u.cards || 0}</td>
    <td>${u.notes || 0}</td>
    <td>${u.inquiries || 0}</td>
    <td class="t-actions"><a class="btn btn--sm btn--ghost" href="/admin/students/${u.id}">${L(lang, 'افتح', 'Open')}</a></td>
  </tr>`).join('');
  const sortLink = (key, label) => `<a class="chip ${sort === key ? 'is-active' : ''}" href="/admin/students?sort=${key}${data.q ? '&q=' + encodeURIComponent(data.q) : ''}">${esc(label)}</a>`;
  const body = adminShell(ctx, 'students', `
  <form class="lec-tools" method="get" action="/admin/students" role="search">
    <label class="lec-tools__q">${icon('search')}<input class="input" type="search" name="q" value="${esc(data.q || '')}" placeholder="${L(lang, 'ابحث بالاسم أو الإيميل…', 'Search by name or email…')}"></label>
    <input type="hidden" name="sort" value="${esc(sort)}">
    <button class="btn btn--primary" type="submit">${L(lang, 'بحث', 'Search')}</button>
  </form>
  <div class="chips">
    ${sortLink('recent', L(lang, 'آخر دخول', 'Last seen'))}
    ${sortLink('watched', L(lang, 'الأكتر مشاهدة', 'Most watched'))}
    ${sortLink('new', L(lang, 'جديد', 'Newest'))}
  </div>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'متابعة الطلاب', 'Students')}</h3><span class="tiny">${users.length}</span></div>
    <div class="table-wrap"><table class="table">
      <thead><tr>
        <th>${L(lang, 'الطالب', 'Student')}</th><th>${L(lang, 'الصلاحية', 'Role')}</th><th>${L(lang, 'الانضمام', 'Joined')}</th>
        <th>${L(lang, 'آخر دخول', 'Last seen')}</th><th>${L(lang, 'وقت المشاهدة', 'Watch time')}</th>
        <th>${L(lang, 'بدأ / خلّص', 'Started / done')}</th><th>${L(lang, 'بطاقات', 'Cards')}</th><th>${L(lang, 'ملاحظات', 'Notes')}</th>
        <th>${L(lang, 'استفسارات', 'Inquiries')}</th><th></th>
      </tr></thead><tbody>${rows || `<tr><td colspan="10"><p class="empty-inline">${L(lang, 'مفيش طلاب.', 'No students yet.')}</p></td></tr>`}</tbody>
    </table></div>
  </section>`);
  return layout(ctx, { title: L(lang, 'الطلاب', 'Students'), active: 'admin', body });
}

function studentPage(ctx, data) {
  const { lang } = ctx;
  const u = data.user;
  const fmtHours = (sec) => `${Math.floor((Number(sec) || 0) / 3600)} ${L(lang, 'س', 'h')} ${Math.round(((Number(sec) || 0) % 3600) / 60)} ${L(lang, 'د', 'm')}`;
  const rows = data.lectures.map((l) => {
    const dur = Number(l.duration_sec) || 0;
    const pos = Number(l.position_sec) || 0;
    const pct = dur ? Math.min(100, Math.round((pos / dur) * 100)) : 0;
    return `<tr>
      <td><a href="/lectures/${l.id}">${esc(l.title)}</a></td>
      <td>${esc(l.teacher_name || '—')}</td>
      <td>${fmtHours(l.watched_sec)}</td>
      <td>${pct}% ${l.completed ? badge(L(lang, 'خلّصها', 'Done'), 'ok') : ''}</td>
      <td>${l.updated_at ? fmtRelative(l.updated_at, lang) : '—'}</td>
    </tr>`;
  }).join('');
  const body = adminShell(ctx, 'students', `
  <div class="crumbs"><a href="/admin/students">${L(lang, 'الطلاب', 'Students')}</a>${icon('arrow')}<span>${esc(u.name)}</span></div>
  <div class="stats">
    <div class="stat"><div><div class="stat__value">${fmtHours(data.totals.watched_sec)}</div><div class="stat__label">${L(lang, 'وقت مشاهدة', 'watch time')}</div></div></div>
    <div class="stat"><div><div class="stat__value">${data.totals.started}</div><div class="stat__label">${L(lang, 'محاضرة بدأها', 'lectures started')}</div></div></div>
    <div class="stat"><div><div class="stat__value">${data.totals.completed}</div><div class="stat__label">${L(lang, 'خلّصها', 'finished')}</div></div></div>
    <div class="stat"><div><div class="stat__value">${data.totals.weekMinutes}</div><div class="stat__label">${L(lang, 'دقيقة آخر ٧ أيام', 'minutes last 7 days')}</div></div></div>
  </div>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'آخر نشاط', 'Last activity')}</h3><span class="tiny">${u.last_seen_at ? fmtRelative(u.last_seen_at, lang) : '—'}</span></div>
    <p class="hint">${esc(u.email)} · ${L(lang, 'انضم', 'joined')} ${fmtDate(u.created_at, lang)}</p>
  </section>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'المحاضرات', 'Lectures')}</h3><span class="tiny">${data.lectures.length}</span></div>
    <div class="table-wrap"><table class="table">
      <thead><tr><th>${L(lang, 'المحاضرة', 'Lecture')}</th><th>${L(lang, 'المدرس', 'Teacher')}</th><th>${L(lang, 'وقت المشاهدة', 'Watched')}</th><th>${L(lang, 'نسبة', 'Progress')}</th><th>${L(lang, 'آخر تحديث', 'Updated')}</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="5"><p class="empty-inline">${L(lang, 'لسه مفتحش أي محاضرة.', 'No lecture opened yet.')}</p></td></tr>`}</tbody>
    </table></div>
  </section>`);
  return layout(ctx, { title: u.name, active: 'admin', body });
}

/* ── site settings ────────────────────────────────────────────────── */
function settingsPage(ctx, settings) {
  const { lang } = ctx;
  const body = adminShell(ctx, 'settings', `
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'إعدادات الموقع', 'Site settings')}</h3></div>
    <form method="post" action="/admin/settings" class="form form--grid">
      <input type="hidden" name="action" value="settings.save">
      <label class="field"><span>${L(lang, 'اسم الموقع', 'Site name')}</span><input class="input" name="site_name" value="${esc(settings.site_name)}" required></label>
      <label class="field"><span>${L(lang, 'اللون الأساسي', 'Accent colour')}</span><input class="input input--color" type="color" name="accent" value="${esc(settings.accent)}"></label>
      <label class="field"><span>${L(lang, 'اللوجو (رابط صورة)', 'Logo (image URL)')}</span><input class="input" name="site_logo" value="${esc(settings.site_logo || '')}" placeholder="/static/img/baczone-logo.png"></label>
      <label class="field"><span>${L(lang, 'الشعار (عربي)', 'Tagline (AR)')}</span><input class="input" name="site_tagline_ar" value="${esc(settings.site_tagline_ar)}"></label>
      <label class="field"><span>${L(lang, 'الشعار (إنجليزي)', 'Tagline (EN)')}</span><input class="input" name="site_tagline_en" value="${esc(settings.site_tagline_en)}"></label>
      <label class="field"><span>${L(lang, 'بريد الدعم', 'Support email')}</span><input class="input" name="support_email" value="${esc(settings.support_email)}" dir="ltr"></label>
      <label class="field"><span>${L(lang, 'تاريخ امتحان البكالوريا', 'Baccalaureate exam date')}</span><input class="input" type="date" name="exam_date" value="${esc(settings.exam_date || '2027-05-01')}" required></label>
      <label class="field"><span>${L(lang, 'ساعة بدء الامتحان', 'Exam start time')}</span><input class="input" type="time" name="exam_time" value="${esc(settings.exam_time || '09:00')}" required></label>
      <div class="field check-row"><label class="switch"><input type="checkbox" name="allow_signups" value="1" ${settings.allow_signups === '1' ? 'checked' : ''}><span></span>${L(lang, 'افتح التسجيل للطلاب', 'Allow student sign-ups')}</label></div>
      <div class="field field--wide"><button class="btn btn--primary">${L(lang, 'حفظ الإعدادات', 'Save settings')}</button></div>
    </form>
    <div class="callout">
      <strong>${L(lang, 'بريد المشرف', 'Admin email')}</strong>
      <p>${L(lang, 'البريد اللي بياخد صلاحية المشرف بيتحدد من ملف السيرفر (ADMIN_EMAIL) مش من الموقع. السبب إن أي حد يقدر يغيّر الإعدادات من الويب هيقدر يرقّي نفسه.', 'The address that gets admin rights is set in the server file (ADMIN_EMAIL), not here. Otherwise anyone who could edit settings could promote themselves.')}</p>
      <code dir="ltr">ADMIN_EMAIL=${esc(config.adminEmail || '')}</code>
    </div>
  </section>`);
  return layout(ctx, { title: L(lang, 'إعدادات الموقع', 'Site settings'), active: 'admin', body });
}

function auditPage(ctx, rows) {
  const { lang } = ctx;
  const body = adminShell(ctx, 'audit', `
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'سجل العمليات الإدارية', 'Admin audit log')}</h3><span class="tiny">${rows.length}</span></div>
    <div class="table-wrap"><table class="table">
      <thead><tr><th>${L(lang, 'الوقت', 'Time')}</th><th>${L(lang, 'العملية', 'Action')}</th><th>${L(lang, 'الحساب', 'Actor')}</th><th>${L(lang, 'التفاصيل', 'Detail')}</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td class="tiny">${fmtDate(r.created_at, lang)} ${new Date(r.created_at).toLocaleTimeString(lang === 'en' ? 'en-GB' : 'ar-EG', { hour: '2-digit', minute: '2-digit' })}</td><td><code>${esc(r.action)}</code></td><td>${esc(r.actor_email || '—')}</td><td class="tiny">${esc(r.detail || '')}</td></tr>`).join('') || `<tr><td colspan="4"><p class="empty-inline">${L(lang, 'مفيش عمليات.', 'No actions yet.')}</p></td></tr>`}</tbody>
    </table></div>
  </section>`);
  return layout(ctx, { title: L(lang, 'سجل العمليات', 'Audit log'), active: 'admin', body });
}


/* ── audio library ────────────────────────────────────────────────── */
function audioPage(ctx, data) {
  const { lang } = ctx;
  const reciterRows = data.reciters.map((r) => `<tr>
    <td><div class="tcell"><span class="avatar" style="--av:#2f6bff">${esc(r.name_ar.charAt(0))}</span><div><strong>${esc(r.name_ar)}</strong><small>${esc(r.slug)} · ${esc(r.style_ar || '—')}</small></div></div></td>
    <td dir="ltr" class="tiny">${r.base_url ? esc(r.base_url) : '—'}</td>
    <td>${r.hidden ? badge(L(lang, 'مخفي', 'Hidden'), 'muted') : badge(L(lang, 'ظاهر', 'Live'), 'brand')}</td>
    <td class="t-actions">
      <form method="post" action="/admin/audio"><input type="hidden" name="action" value="reciter.toggle"><input type="hidden" name="id" value="${r.id}"><input type="hidden" name="hidden" value="${r.hidden ? '0' : '1'}"><button class="iconbtn" title="${L(lang, 'إظهار/إخفاء', 'Show/hide')}">${icon(r.hidden ? 'check' : 'close')}</button></form>
      <form method="post" action="/admin/audio" onsubmit="return confirm('${L(lang, 'حذف القارئ وكل تسجيلاته؟', 'Delete this reciter and all their recordings?')}')"><input type="hidden" name="action" value="reciter.delete"><input type="hidden" name="id" value="${r.id}"><button class="iconbtn iconbtn--danger">${icon('trash')}</button></form>
    </td>
  </tr>`).join('');
  const trackRows = data.tracks.map((t) => `<tr>
    <td><strong>${esc(t.title_ar)}</strong>${t.title_en ? `<small> · ${esc(t.title_en)}</small>` : ''}</td>
    <td class="tiny">${esc(t.reciter_name || '—')}</td>
    <td dir="ltr" class="tiny">${esc(t.url)}</td>
    <td>${t.hidden ? badge(L(lang, 'مخفي', 'Hidden'), 'muted') : badge(L(lang, 'ظاهر', 'Live'), 'brand')}</td>
    <td class="t-actions">
      <form method="post" action="/admin/audio"><input type="hidden" name="action" value="track.toggle"><input type="hidden" name="id" value="${t.id}"><input type="hidden" name="hidden" value="${t.hidden ? '0' : '1'}"><button class="iconbtn">${icon(t.hidden ? 'check' : 'close')}</button></form>
      <form method="post" action="/admin/audio" onsubmit="return confirm('${L(lang, 'حذف التسجيل؟', 'Delete this recording?')}')"><input type="hidden" name="action" value="track.delete"><input type="hidden" name="id" value="${t.id}"><button class="iconbtn iconbtn--danger">${icon('trash')}</button></form>
    </td>
  </tr>`).join('');
  const anthemRows = data.anthems.map((a) => `<tr>
    <td><strong>${esc(a.title_ar)}</strong><small> · ${esc(a.artist_ar || '—')}</small></td>
    <td dir="ltr" class="tiny">${a.youtube_id ? `youtube: ${esc(a.youtube_id)}` : esc(a.audio_url || '—')}</td>
    <td>${a.hidden ? badge(L(lang, 'مخفي', 'Hidden'), 'muted') : badge(L(lang, 'ظاهر', 'Live'), 'brand')}</td>
    <td class="t-actions">
      <form method="post" action="/admin/audio"><input type="hidden" name="action" value="anthem.toggle"><input type="hidden" name="id" value="${a.id}"><input type="hidden" name="hidden" value="${a.hidden ? '0' : '1'}"><button class="iconbtn">${icon(a.hidden ? 'check' : 'close')}</button></form>
      <form method="post" action="/admin/audio" onsubmit="return confirm('${L(lang, 'حذف النشيد؟', 'Delete this anthem?')}')"><input type="hidden" name="action" value="anthem.delete"><input type="hidden" name="id" value="${a.id}"><button class="iconbtn iconbtn--danger">${icon('trash')}</button></form>
    </td>
  </tr>`).join('');
  const reciterOptions = data.reciters.map((r) => `<option value="${r.id}">${esc(r.name_ar)}</option>`).join('');
  const body = adminShell(ctx, 'audio', `
  ${ctx.query.err ? `<div class="alert alert--error">${esc(ctx.query.err)}</div>` : ''}
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'إضافة قارئ', 'Add a reciter')}</h3></div>
    <p class="hint">${L(lang, 'لو حطيت رابط سيرفر (زي سيرفر MP3Quran للقارئ)، هتظهر له الـ١١٤ سورة كلها تلقائيًا. لو مش عايز السور الكاملة، سيب الرابط فاضي وضيف التسجيلات واحدة واحدة من تحت.', 'If you give a server link (like the reciter MP3Quran server), all 114 surahs appear for them automatically. Leave it empty to add individual recordings below instead.')}</p>
    <form method="post" action="/admin/audio" class="form form--grid">
      <input type="hidden" name="action" value="reciter.create">
      <label class="field"><span>${L(lang, 'الاسم بالعربي', 'Name (Arabic)')}</span><input class="input" name="name_ar" required maxlength="80"></label>
      <label class="field"><span>${L(lang, 'الاسم بالإنجليزي', 'Name (English)')}</span><input class="input" name="name_en" maxlength="80" dir="ltr"></label>
      <label class="field"><span>${L(lang, 'الوصف (مرتل/مجود)', 'Style')}</span><input class="input" name="style_ar" maxlength="40" placeholder="${L(lang, 'مرتل', 'Murattal')}"></label>
      <label class="field"><span>${L(lang, 'المعرّف في الرابط', 'Slug')}</span><input class="input" name="slug" dir="ltr" maxlength="40" placeholder="minshawi"></label>
      <label class="field field--wide"><span>${L(lang, 'رابط صورة القارئ (اختياري)', 'Photo link (optional)')}</span><input class="input" name="photo_url" dir="ltr" placeholder="https://…"></label>
      <label class="field field--wide"><span>${L(lang, 'رابط سيرفر التلاوات (اختياري)', 'Recitation server link (optional)')}</span><input class="input" name="base_url" dir="ltr" placeholder="https://cdn.mp3quran.net/audio/…/r1/"></label>
      <label class="field field--wide"><span>${L(lang, 'سور مش متاحة (أرقام بفاصلة)', 'Missing surahs (numbers, comma separated)')}</span><input class="input" name="missing" dir="ltr" placeholder="37,39,40"></label>
      <div class="field field--wide"><button class="btn btn--primary">${icon('plus')}${L(lang, 'إضافة القارئ', 'Add reciter')}</button></div>
    </form>
  </section>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'القرّاء', 'Reciters')}</h3><span class="tiny">${data.reciters.length}</span></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>${L(lang, 'القارئ', 'Reciter')}</th><th>${L(lang, 'السيرفر', 'Server')}</th><th>${L(lang, 'الحالة', 'State')}</th><th></th></tr></thead><tbody>${reciterRows || `<tr><td colspan="4"><p class="empty-inline">${L(lang, 'مفيش قرّاء.', 'No reciters.')}</p></td></tr>`}</tbody></table></div>
  </section>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'إضافة تسجيل لقارئ', 'Add a recording')}</h3></div>
    <p class="hint">${L(lang, 'لأي حاجة مش سورة من الـ١١٤: دعاء، رقية، تسجيل خاص. بيظهر جوه صفحة القارئ اللي تختاره.', 'For anything that is not one of the 114: a dua, a ruqyah, a special recording. It shows inside that reciter page.')}</p>
    <form method="post" action="/admin/audio" class="form form--grid">
      <input type="hidden" name="action" value="track.create">
      <label class="field"><span>${L(lang, 'القارئ', 'Reciter')}</span><select class="input" name="reciter_id" required>${reciterOptions}</select></label>
      <label class="field"><span>${L(lang, 'العنوان', 'Title')}</span><input class="input" name="title_ar" required maxlength="120"></label>
      <label class="field field--wide"><span>${L(lang, 'رابط الملف الصوتي', 'Audio file link')}</span><input class="input" name="url" dir="ltr" required placeholder="https://…/file.mp3"></label>
      <div class="field field--wide"><button class="btn btn--primary">${icon('plus')}${L(lang, 'إضافة التسجيل', 'Add recording')}</button></div>
    </form>
    <div class="table-wrap"><table class="table"><thead><tr><th>${L(lang, 'التسجيل', 'Recording')}</th><th>${L(lang, 'القارئ', 'Reciter')}</th><th>${L(lang, 'الرابط', 'Link')}</th><th>${L(lang, 'الحالة', 'State')}</th><th></th></tr></thead><tbody>${trackRows || `<tr><td colspan="5"><p class="empty-inline">${L(lang, 'مفيش تسجيلات مضافة.', 'No recordings yet.')}</p></td></tr>`}</tbody></table></div>
  </section>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'إضافة نشيد', 'Add an anthem')}</h3></div>
    <p class="hint">${L(lang, 'حط لينك يوتيوب للأنشودة (هتتذاع كاملة جوه الصفحة من غير صورة)، أو رابط ملف صوتي لو عندك واحد مرخّص.', 'Paste a YouTube link (it plays in full inside the page with no picture), or an audio file link if you have a licensed one.')}</p>
    <form method="post" action="/admin/audio" class="form form--grid">
      <input type="hidden" name="action" value="anthem.create">
      <label class="field"><span>${L(lang, 'العنوان', 'Title')}</span><input class="input" name="title_ar" required maxlength="120"></label>
      <label class="field"><span>${L(lang, 'المنشد', 'Artist')}</span><input class="input" name="artist_ar" maxlength="80"></label>
      <label class="field field--wide"><span>${L(lang, 'لينك يوتيوب أو ملف صوتي', 'YouTube link or audio file')}</span><input class="input" name="source" dir="ltr" required placeholder="https://www.youtube.com/watch?v=…"></label>
      <div class="field field--wide"><button class="btn btn--primary">${icon('plus')}${L(lang, 'إضافة النشيد', 'Add anthem')}</button></div>
    </form>
    <div class="table-wrap"><table class="table"><thead><tr><th>${L(lang, 'النشيد', 'Anthem')}</th><th>${L(lang, 'المصدر', 'Source')}</th><th>${L(lang, 'الحالة', 'State')}</th><th></th></tr></thead><tbody>${anthemRows || `<tr><td colspan="4"><p class="empty-inline">${L(lang, 'مفيش أناشيد.', 'No anthems.')}</p></td></tr>`}</tbody></table></div>
  </section>`);
  return layout(ctx, { title: L(lang, 'المكتبة الصوتية', 'Audio library'), active: 'admin', body });
}


/* ── community moderation ─────────────────────────────────────────── */
function communityPage(ctx, data) {
  const { lang } = ctx;
  const reportRows = data.reports.map((r) => `<tr>
    <td>#${r.post_id || '—'}</td>
    <td>${esc((r.post_body || '').slice(0, 80))}</td>
    <td>${esc(r.reporter || '—')}</td>
    <td class="t-actions"><form method="post" action="/admin/community"><input type="hidden" name="action" value="report.resolve"><input type="hidden" name="id" value="${r.id}"><button class="btn btn--ghost btn--sm">${L(lang, 'تم', 'Done')}</button></form></td>
  </tr>`).join('');
  const postRows = data.posts.map((p) => `<tr>
    <td><strong>${esc(p.author_name)}</strong><small>${esc(p.created_at.slice(0, 16).replace('T', ' '))}</small></td>
    <td>${esc((p.body || '').slice(0, 140))}</td>
    <td>${p.hidden ? badge(L(lang, 'مخفي', 'Hidden'), 'muted') : badge(L(lang, 'ظاهر', 'Live'), 'brand')}</td>
    <td class="t-actions">
      <form method="post" action="/admin/community"><input type="hidden" name="action" value="post.hide"><input type="hidden" name="id" value="${p.id}"><input type="hidden" name="hidden" value="${p.hidden ? '0' : '1'}"><button class="iconbtn">${icon(p.hidden ? 'check' : 'close')}</button></form>
      <form method="post" action="/admin/community" onsubmit="return confirm('${L(lang, 'حذف البوست؟', 'Delete this post?')}')"><input type="hidden" name="action" value="post.delete"><input type="hidden" name="id" value="${p.id}"><button class="iconbtn iconbtn--danger">${icon('trash')}</button></form>
    </td>
  </tr>`).join('');
  const commentRows = data.comments.map((c) => `<tr>
    <td>${esc(c.author_name)}</td>
    <td>${esc((c.body || '').slice(0, 140))}</td>
    <td class="t-actions">
      <form method="post" action="/admin/community"><input type="hidden" name="action" value="comment.hide"><input type="hidden" name="id" value="${c.id}"><input type="hidden" name="hidden" value="${c.hidden ? '0' : '1'}"><button class="iconbtn">${icon(c.hidden ? 'check' : 'close')}</button></form>
      <form method="post" action="/admin/community" onsubmit="return confirm('${L(lang, 'حذف التعليق؟', 'Delete this comment?')}')"><input type="hidden" name="action" value="comment.delete"><input type="hidden" name="id" value="${c.id}"><button class="iconbtn iconbtn--danger">${icon('trash')}</button></form>
    </td>
  </tr>`).join('');
  const body = adminShell(ctx, 'community', `
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'البلاغات', 'Reports')}</h3><span class="tiny">${data.reports.length}</span></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>${L(lang, 'البوست', 'Post')}</th><th>${L(lang, 'المحتوى', 'Content')}</th><th>${L(lang, 'المُبلِّغ', 'Reported by')}</th><th></th></tr></thead>
    <tbody>${reportRows || `<tr><td colspan="4"><p class="empty-inline">${L(lang, 'مفيش بلاغات.', 'No reports.')}</p></td></tr>`}</tbody></table></div>
  </section>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'البوستات', 'Posts')}</h3><span class="tiny">${data.posts.length}</span></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>${L(lang, 'الكاتب', 'Author')}</th><th>${L(lang, 'المحتوى', 'Content')}</th><th>${L(lang, 'الحالة', 'State')}</th><th></th></tr></thead><tbody>${postRows || `<tr><td colspan="4"><p class="empty-inline">${L(lang, 'مفيش بوستات.', 'No posts.')}</p></td></tr>`}</tbody></table></div>
  </section>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'التعليقات', 'Comments')}</h3><span class="tiny">${data.comments.length}</span></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>${L(lang, 'الكاتب', 'Author')}</th><th>${L(lang, 'التعليق', 'Comment')}</th><th></th></tr></thead><tbody>${commentRows || `<tr><td colspan="3"><p class="empty-inline">${L(lang, 'مفيش تعليقات.', 'No comments.')}</p></td></tr>`}</tbody></table></div>
  </section>`);
  return layout(ctx, { title: L(lang, 'المجتمع', 'Community'), active: 'admin', body });
}


/* ── motivational pictures ───────────────────────────────────────── */
function motivationsPage(ctx, data) {
  const { lang } = ctx;
  const rows = (data.cards || []).map((m) => `<tr>
    <td><div class="tcell"><img class="mm-thumb" src="${esc(motivSrc(m.image_path))}" alt="" loading="lazy">
      <div><strong>${esc(m.caption_ar || '—')}</strong><small>${esc(m.caption_en || '')}</small></div></div></td>
    <td>${esc(motivPages.placementLabel(lang, m.placement))}</td>
    <td>${m.hidden ? badge(L(lang, 'مخفية', 'Hidden'), 'warn') : badge(L(lang, 'ظاهرة', 'Visible'), 'ok')}</td>
    <td class="t-actions">
      <form method="post" action="/admin/motivations">
        <input type="hidden" name="action" value="mot.toggle"><input type="hidden" name="id" value="${m.id}">
        <button class="iconbtn" aria-label="${L(lang, 'إظهار/إخفاء', 'Show/hide')}">${icon(m.hidden ? 'eye' : 'lock')}</button>
      </form>
      <form method="post" action="/admin/motivations" onsubmit="return confirm('${L(lang, 'حذف الصورة؟', 'Delete this picture?')}')">
        <input type="hidden" name="action" value="mot.delete"><input type="hidden" name="id" value="${m.id}">
        <button class="iconbtn iconbtn--danger">${icon('trash')}</button>
      </form>
    </td>
  </tr>`).join('');

  const body = adminShell(ctx, 'motivations', `
  ${ctx.query.err ? `<div class="alert alert--error">${esc(ctx.query.err)}</div>` : ''}
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'إضافة صورة تحفيزية', 'Add a motivational picture')}</h3></div>
    <form method="post" action="/admin/motivations" enctype="multipart/form-data" class="form form--grid">
      <input type="hidden" name="action" value="mot.create">
      <label class="field field--wide"><span>${L(lang, 'الصورة (JPG أو PNG أو WebP)', 'The picture (JPG, PNG or WebP)')}</span><input class="input input--file" type="file" name="file" accept="image/*" required></label>
      <label class="field field--wide"><span>${L(lang, 'الجملة بالعربي', 'The line in Arabic')}</span><input class="input" name="caption_ar" maxlength="160" placeholder="${L(lang, 'جملة قصيرة تفضل في الدماغ', 'A short line that sticks')}"></label>
      <label class="field field--wide"><span>${L(lang, 'الجملة بالإنجليزي (اختياري)', 'The line in English (optional)')}</span><input class="input" name="caption_en" dir="ltr" maxlength="160"></label>
      <label class="field"><span>${L(lang, 'تظهر في', 'Shows on')}</span><select class="input" name="placement">${motivPages.PLACEMENTS.map((p) => `<option value="${p.id}">${esc(L(lang, p.ar, p.en))}</option>`).join('')}</select></label>
      <label class="field"><span>${L(lang, 'الترتيب', 'Order')}</span><input class="input" type="number" name="sort" value="0" min="0" max="9999"></label>
      <div class="field field--wide"><button class="btn btn--primary" type="submit">${icon('upload')}${L(lang, 'ارفع الصورة', 'Upload the picture')}</button></div>
    </form>
    <p class="hint">${L(lang, 'الصورة بتتحفظ على مساحة الموقع نفسه، وبتظهر في الرئيسية والمعرض وبين وقت وآخر كإشعار (مرة أو مرتين في اليوم بالكتير، ومش في ساعات الهدوء).', 'The picture is stored on the site itself, shows on the home page and the gallery, and now and then arrives as a notification (twice a day at most, never during quiet hours).')}</p>
  </section>
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'الصور الموجودة', 'The pictures')}</h3><span class="badge badge--muted">${(data.cards || []).length}</span></div>
    <div class="table-wrap"><table class="table">
      <thead><tr><th>${L(lang, 'الصورة', 'Picture')}</th><th>${L(lang, 'تظهر في', 'Shows on')}</th><th>${L(lang, 'الحالة', 'State')}</th><th></th></tr></thead>
      <tbody>${rows || `<tr><td colspan="3">${L(lang, 'مفيش صور لسه.', 'No pictures yet.')}</td></tr>`}</tbody>
    </table></div>
  </section>`);
  return layout(ctx, { title: L(lang, 'الصور التحفيزية', 'Motivational pictures'), active: 'admin', body });
}

function motivSrc(p) {
  const v = String(p || '');
  if (v.indexOf('uploads/') === 0) return '/media/' + v.slice('uploads/'.length);
  return v.charAt(0) === '/' ? v : '/' + v;
}


/* ── backup / export ──────────────────────────────────────────────── */
function backupPage(ctx, info) {
  const { lang } = ctx;
  const ar = lang !== 'en';
  const row = (label, value) => `<div class="krow"><span>${esc(label)}</span><strong>${esc(String(value))}</strong></div>`;
  const body = `
  <div class="grid grid--2">
    <section class="card">
      <div class="card__head"><h3>${ar ? 'نسخة من قاعدة البيانات' : 'Database snapshot'}</h3></div>
      <p class="muted">${ar
        ? 'ملف واحد فيه كل المحتوى والطلاب والتقدّم. خُد نسخة قبل أي تعديل كبير.'
        : 'One file with all content, students and progress. Take one before a big change.'}</p>
      ${row(ar ? 'حجم قاعدة البيانات' : 'Database size', fmtSize(info.dbSize))}
      ${row(ar ? 'عدد الطلاب' : 'Students', info.users)}
      ${row(ar ? 'عدد المحاضرات' : 'Lectures', info.lectures)}
      ${row(ar ? 'عدد الملفات' : 'Files', info.files)}
      ${row(ar ? 'حجم الملفات المرفوعة' : 'Uploaded files', fmtSize(info.uploadsSize))}
      <p style="margin-top:14px"><a class="btn" href="/admin/backup/db">${ar ? 'حمّل قاعدة البيانات (.db)' : 'Download database (.db)'}</a></p>
      <p class="muted small">${ar
        ? 'الملف بيتم إنشاؤه لحظيًا من نسخة متسقة، ومش بيتخزن على السيرفر بعد التحميل.'
        : 'The file is built on the fly from a consistent copy and is not kept on the server after download.'}</p>
    </section>

    <section class="card">
      <div class="card__head"><h3>${ar ? 'نسخة المحتوى (JSON)' : 'Content snapshot (JSON)'}</h3></div>
      <p class="muted">${ar
        ? 'كل المحتوى نصيًا: المواد، الوحدات، الدروس، المدرسين، المحاضرات، الملفات، بنك الأسئلة، الخرائط، الإعدادات. من غير كلمات سر ولا مفاتيح ولا بيانات طلاب.'
        : 'All content as text: subjects, units, lessons, teachers, lectures, files, question bank, mind maps, settings. No passwords, keys or student data.'}</p>
      <p><a class="btn btn--ghost" href="/admin/backup/content.json">${ar ? 'حمّل المحتوى (.json)' : 'Download content (.json)'}</a></p>
      <p style="margin-top:14px"><a class="btn btn--ghost" href="/admin/backup/exams.json">${ar ? 'حمّل بيانات الامتحانات (.json)' : 'Download exam data (.json)'}</a></p>
      <p class="muted small">${ar
        ? 'ده احتياطي للمحتوى مش بديل عن نسخة قاعدة البيانات: التقدّم ونتايج الطلاب موجودين في نسخة الـ.db بس.'
        : 'This backs up content, not student progress: progress and results live only in the .db snapshot.'}</p>
    </section>
  </div>`;
  return adminShell(ctx, 'backup', body);
}

module.exports = {
  adminShell, adminNav, dashboard, libraryPage, filesPage, lecturesPage, inquiriesPage, studentsPage, studentPage, teachersPage, audioPage, communityPage, settingsPage, auditPage, mindmapsPage, motivationsPage, backupPage, codesPage, redeemPage };
