'use strict';
const { config } = require('../config');
const { esc, L, icon, layout, pageHead, badge, avatar, fmtRelative, fmtDate, kindLabel, kindIcon, fmtDuration, subjectName, NAV } = require('../views');

const SOON = {
  audio: { phase: 2, ar: 'المكتبة الصوتية', en: 'Audio library', descAr: 'قرآن كريم بمجموعة قراء، أناشيد، وأصوات تركيز (مطر، أمواج، نار، ضوضاء بيضاء) بمشغل واحد مع مؤقت إيقاف.', descEn: 'Quran with several reciters, nasheeds, and focus sounds (rain, waves, fire, white noise) in one player with a sleep timer.' },
  study: { phase: 4, ar: 'ركن المذاكرة', en: 'Study room', descAr: 'قاعة مشتركة حقيقية بالوقت الحقيقي: كل طالب بياخد مكتب، والعداد شغال، مع بومودورو وغرف خاصة للأصدقاء.', descEn: 'A real shared room in real time: each student takes a desk, the timer runs, with Pomodoro and private friend rooms.' },
  nexora: { phase: 3, ar: 'Nexora AI', en: 'Nexora AI', descAr: 'مساعد بيشرح ويلخص ويجاوب من ملفاتك المرفوعة، مع ذكر المصدر والصفحة. محتاج مفتاح خدمة ذكاء اصطناعي.', descEn: 'An assistant that explains, summarises and answers from your uploaded files, citing source and page. Needs an AI service key.' },
  notebook: { phase: 2, ar: 'كشكول الملاحظات', en: 'Notebook', descAr: 'كشكول بقلم وتظليل وأشكال وورق مسطر، سبورة بيضاء، وتصدير PDF.', descEn: 'A notebook with pen, highlighter, shapes, ruled paper, a whiteboard, and PDF export.' },
  qbank: { phase: 3, ar: 'بنك الأسئلة', en: 'Question bank', descAr: 'أسئلة اختيار من متعدد وصح/خطأ وأكمل ومقالي، مرتبة بالمادة والدرس ومستوى الصعوبة.', descEn: 'MCQ, true/false, fill-in and essay questions by subject, lesson and difficulty.' },
  exams: { phase: 3, ar: 'الامتحانات', en: 'Exams', descAr: 'امتحانات بمؤقت وتصحيح تلقائي ومراجعة إجابات، وامتحان من أخطائك السابقة.', descEn: 'Timed exams with auto-marking, answer review, and exams built from your own mistakes.' },
  mistakes: { phase: 3, ar: 'أخطائي', en: 'My mistakes', descAr: 'كل سؤال تغلط فيه بيتسجل بإجابتك والإجابة الصح وسبب الغلط، مع عدد مرات الغلط.', descEn: 'Every question you get wrong, with your answer, the right one, why, and how often you missed it.' },
  cards: { phase: 3, ar: 'بطاقات المراجعة', en: 'Flashcards', descAr: 'بطاقات بمراجعة متباعدة، من ملاحظاتك أو من أخطائك.', descEn: 'Spaced-repetition cards, made from your notes or your mistakes.' },
  schedule: { phase: 4, ar: 'جدول المذاكرة', en: 'Study schedule', descAr: 'جدول أسبوعي بمهام وأولويات، مع إعادة جدولة المهام المتراكمة.', descEn: 'A weekly plan with tasks and priorities, and rescheduling for what piled up.' },
  community: { phase: 5, ar: 'مجتمع البكالوريا', en: 'Community', descAr: 'أسئلة ومناقشات لكل مادة، إجابات مفيدة، ومراجعة بلاغات من المشرف.', descEn: 'Questions and discussions per subject, helpful answers, and reports reviewed by the admin.' },
  stats: { phase: 4, ar: 'الإحصائيات', en: 'Statistics', descAr: 'ساعات المذاكرة لكل مادة، الامتحانات، متوسط الدرجات، ونقاط القوة والضعف.', descEn: 'Study hours per subject, exams, average marks, strengths and weaknesses.' },
};

function settingsPage(ctx, { error, notice, stats, notify }) {
  const { lang, user, settings } = ctx;
  const PRAYERS = [
    { key: 'Fajr', ar: 'الفجر', en: 'Fajr' },
    { key: 'Dhuhr', ar: 'الظهر', en: 'Dhuhr' },
    { key: 'Asr', ar: 'العصر', en: 'Asr' },
    { key: 'Maghrib', ar: 'المغرب', en: 'Maghrib' },
    { key: 'Isha', ar: 'العشاء', en: 'Isha' },
  ];
  let manual = {};
  try { manual = JSON.parse(user.prayer_manual || '{}') || {}; } catch (e) { manual = {}; }
  const autoTimes = (notify && notify.times) || {};
  const hhmm = (min) => `${String(Math.floor((Number(min) || 0) / 60)).padStart(2, '0')}:${String((Number(min) || 0) % 60).padStart(2, '0')}`;
  const colors = ['#2f6bff', '#22d3ee', '#8b5cf6', '#f59e0b', '#10b981', '#ef4444', '#ec4899', '#64748b'];
  const body = `
  ${pageHead(ctx, L(lang, 'الإعدادات', 'Settings'), L(lang, 'بيانات حسابك وتفضيلاتك — كلها محفوظة على السيرفر.', 'Your account and preferences — saved on the server.'))}
  ${error ? `<div class="alert alert--error">${esc(error)}</div>` : ''}
  ${notice ? `<div class="alert alert--ok">${esc(notice)}</div>` : ''}
  <div class="grid grid--2 grid--wide">
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'حسابي', 'My account')}</h3></div>
      <form method="post" action="/settings" class="form">
        <input type="hidden" name="action" value="profile">
        <label class="field"><span>${L(lang, 'الاسم الظاهر', 'Display name')}</span>
          <input class="input" type="text" name="name" value="${esc(user.name)}" maxlength="60" required></label>
        <div class="field"><span>${L(lang, 'لون الصورة الرمزية', 'Avatar colour')}</span>
          <div class="swatches">
            ${colors.map((c) => `<label class="swatch" style="--sw:${c}"><input type="radio" name="avatar_color" value="${c}" ${user.avatar_color === c ? 'checked' : ''}><span></span></label>`).join('')}
          </div>
        </div>
        <div class="field-row">
          <label class="field"><span>${L(lang, 'اللغة', 'Language')}</span>
            <select class="input" name="lang"><option value="ar" ${user.lang === 'ar' ? 'selected' : ''}>العربية</option><option value="en" ${user.lang === 'en' ? 'selected' : ''}>English</option></select></label>
          <label class="field"><span>${L(lang, 'الوضع', 'Theme')}</span>
            <select class="input" name="theme"><option value="dark" ${user.theme === 'dark' ? 'selected' : ''}>${L(lang, 'ليلي', 'Dark')}</option><option value="light" ${user.theme === 'light' ? 'selected' : ''}>${L(lang, 'نهاري', 'Light')}</option></select></label>
        </div>
        <button class="btn btn--primary" type="submit">${L(lang, 'حفظ', 'Save')}</button>
      </form>
    </section>

    <section class="card" id="notify">
      <div class="card__head"><h3>${L(lang, 'الإشعارات والتنبيهات', 'Notifications')}</h3>
        <span class="push-state" data-push-state>${L(lang, 'بنشوف حالة المتصفح…', 'Checking this browser…')}</span></div>
      <p class="hint">${L(lang, 'الإشعارات بتتبعت لحسابك انت بس، على الأجهزة اللي تفعّلها. لازم تسمح للمتصفح مرة واحدة — بعد كده بيشتغل لوحده.', 'Notifications go to your account only, on the devices you turn on. The browser asks once, then it runs on its own.')}</p>
      <div class="push-actions">
        <button class="btn btn--primary" type="button" id="pushOn" data-vapid="${esc((notify && notify.publicKey) || '')}">${icon('bell')}${L(lang, 'شغّل الإشعارات', 'Turn on notifications')}</button>
        <button class="btn btn--ghost" type="button" id="pushTest" ${(notify && notify.subs) ? '' : 'hidden'}>${L(lang, 'جرّب إشعار', 'Send a test')}</button>
        <span class="tiny">${esc(String((notify && notify.subs) || 0))} ${L(lang, 'جهاز مفعّل', 'device(s) on')}</span>
      </div>
      <div class="callout callout--warn" data-push-fallback hidden>
        <strong>${L(lang, 'المتصفح ده مش هيدعم الإشعارات', 'This browser will not send notifications')}</strong>
        <p>${L(lang, 'لو على الآيفون: لازم تضيف الموقع للشاشة الرئيسية الأول (زر المشاركة ← «إضافة إلى الشاشة الرئيسية»)، وبعدها الإشعارات تشتغل من جوه التطبيق. على أندرويد كروم بتشتغل عادي.', 'On iPhone you must add the site to your home screen first (Share → Add to Home Screen); notifications then work from inside the app. On Android Chrome it works as it is.')}</p>
      </div>

      <form method="post" action="/settings" class="form form--grid notify-form">
        <input type="hidden" name="action" value="notify">
        <div class="field field--wide check-row">
          <label class="switch"><input type="checkbox" name="notif_prayer" value="1" ${Number(user.notif_prayer) ? 'checked' : ''}><span></span>${L(lang, 'تنبيه الصلاة قبل الأذان بـ١٠ دقايق', 'Prayer alert 10 minutes before the adhan')}</label>
        </div>
        <div class="field field--wide check-row">
          <label class="switch"><input type="checkbox" name="notif_lessons" value="1" ${Number(user.notif_lessons) ? 'checked' : ''}><span></span>${L(lang, 'تنبيه قبل موعد الدرس بنص ساعة', 'Lesson reminder 30 minutes before')}</label>
        </div>
        <div class="field field--wide check-row">
          <label class="switch"><input type="checkbox" name="notif_cards" value="1" ${Number(user.notif_cards) ? 'checked' : ''}><span></span>${L(lang, 'تذكير البطاقات المستحقة', 'Flashcard reminders')}</label>
          <label class="switch"><input type="checkbox" name="notif_motivation" value="1" ${Number(user.notif_motivation) ? 'checked' : ''}><span></span>${L(lang, 'صور تحفيزية من وقت للتاني', 'A motivational picture now and then')}</label>
        </div>

        <div class="field field--wide notify-sub">
          <h4>${L(lang, 'مواعيد الصلاة', 'Prayer times')}</h4>
          <p class="hint">${L(lang, 'بتتحسب لموقعك أوتوماتيك (طريقة الهيئة المصرية العامة للمساحة). تقدر تكتبها بنفسك لو عايز.', 'Worked out for your place automatically (Egyptian General Authority of Survey). You can also type them yourself.')}</p>
        </div>
        <label class="field"><span>${L(lang, 'المكان', 'Place')}</span><input class="input" name="prayer_place" value="${esc(user.prayer_place || 'سنفا')}" maxlength="80"></label>
        <label class="field"><span>${L(lang, 'الطريقة', 'Mode')}</span><select class="input" name="prayer_mode">
          <option value="auto" ${user.prayer_mode === 'manual' ? '' : 'selected'}>${L(lang, 'أوتوماتيك حسب الموقع', 'Automatic from the location')}</option>
          <option value="manual" ${user.prayer_mode === 'manual' ? 'selected' : ''}>${L(lang, 'المواعيد اللي أكتبها', 'The times I type')}</option>
        </select></label>
        <label class="field"><span>${L(lang, 'خط العرض', 'Latitude')}</span><input class="input" name="prayer_lat" dir="ltr" value="${esc(String(Number(user.prayer_lat) || 30.6))}"></label>
        <label class="field"><span>${L(lang, 'خط الطول', 'Longitude')}</span><input class="input" name="prayer_lon" dir="ltr" value="${esc(String(Number(user.prayer_lon) || 31.25))}"></label>
        ${PRAYERS.map((p) => `<label class="field"><span>${esc(L(lang, p.ar, p.en))}${autoTimes[p.key] && user.prayer_mode !== 'manual' ? ` <small class="tiny">(${esc(autoTimes[p.key])})</small>` : ''}</span>
          <input class="input" type="time" name="prayer_${p.key}" value="${esc(manual[p.key] || autoTimes[p.key] || '')}"></label>`).join('')}

        <div class="field field--wide notify-sub">
          <h4>${L(lang, 'ساعات الهدوء', 'Quiet hours')}</h4>
          <p class="hint">${L(lang, 'مفيش إشعارات مذاكرة في الوقت ده — تنبيه الصلاة بس هو اللي بيعدّي.', 'No study reminders during this window — only the prayer alert gets through.')}</p>
        </div>
        <label class="field"><span>${L(lang, 'من', 'From')}</span><input class="input" type="time" name="quiet_from" value="${esc(hhmm(user.quiet_from))}"></label>
        <label class="field"><span>${L(lang, 'إلى', 'To')}</span><input class="input" type="time" name="quiet_to" value="${esc(hhmm(user.quiet_to))}"></label>
        <div class="field field--wide"><button class="btn btn--primary" type="submit">${L(lang, 'حفظ إعدادات الإشعارات', 'Save notification settings')}</button></div>
      </form>
    </section>


      <section class="card">
        <div class="card__head"><h3>${L(lang, 'صورتي', 'My photo')}</h3></div>
        <form method="post" action="/settings" class="form" id="avatarForm">
          <input type="hidden" name="action" value="avatar.save">
          <input type="hidden" name="photo" id="avatarData" value="">
          <div class="avatar-edit">
            ${avatar(user, 'avatar--xl')}
            <div class="avatar-edit__side">
              <label class="btn btn--ghost btn--sm avatar-pick">
                ${icon('upload')}${L(lang, 'اختار صورة من الجهاز أو الكاميرا', 'Pick a picture from the device or the camera')}
                <input type="file" id="avatarFile" accept="image/*" hidden>
              </label>
              <p class="hint">${L(lang, 'بتتقص مربع تلقائي وبتتصغر 320×320، والحد الأقصى 12 ميجا.', 'It is cropped square and shrunk to 320×320. Maximum 12 MB.')}</p>
              <img id="avatarPreview" class="avatar avatar--xl avatar--photo" alt="" hidden>
              <p class="alert alert--error" id="avatarErr" hidden></p>
              <div class="dict-form__actions">
                <button class="btn btn--primary btn--sm" type="submit" id="avatarSave" disabled>${icon('check')}${L(lang, 'احفظ الصورة', 'Save the picture')}</button>
                ${user.avatar_path ? `<button class="btn btn--ghost btn--sm" type="button" id="avatarClear">${icon('trash')}${L(lang, 'امسحها وارجع للحرف', 'Remove it and go back to the letter')}</button>` : ''}
              </div>
            </div>
          </div>
        </form>
      </section>

    <section class="card">
      <div class="card__head"><h3>${L(lang, 'بيانات الحساب', 'Account details')}</h3></div>
      <dl class="kv">
        <div><dt>${L(lang, 'البريد', 'Email')}</dt><dd>${esc(user.email)}</dd></div>
        <div><dt>${L(lang, 'طريقة الدخول', 'Sign-in method')}</dt><dd>${user.provider === 'google' ? 'Google' : L(lang, 'بريد وكلمة مرور', 'Email and password')}</dd></div>
        <div><dt>${L(lang, 'الصلاحية', 'Role')}</dt><dd>${user.role === 'admin' ? badge(L(lang, 'مشرف', 'Admin'), 'brand') : badge(L(lang, 'طالب', 'Student'), 'muted')}</dd></div>
        <div><dt>${L(lang, 'تاريخ الانضمام', 'Joined')}</dt><dd>${fmtDate(user.created_at, lang)}</dd></div>
      </dl>
      ${stats ? `<div class="mini-stats">
        <div><b>${stats.lectures}</b><span>${L(lang, 'محاضرة', 'lectures')}</span></div>
        <div><b>${stats.notes}</b><span>${L(lang, 'ملاحظة', 'notes')}</span></div>
        <div><b>${stats.files}</b><span>${L(lang, 'ملف', 'files')}</span></div>
      </div>` : ''}
      ${user.provider === 'local' ? `
      <div class="card__head card__head--sub"><h3>${L(lang, 'تغيير كلمة المرور', 'Change password')}</h3></div>
      <form method="post" action="/settings" class="form">
        <input type="hidden" name="action" value="password">
        <label class="field"><span>${L(lang, 'كلمة المرور الحالية', 'Current password')}</span><input class="input" type="password" name="current" required autocomplete="current-password"></label>
        <label class="field"><span>${L(lang, 'كلمة المرور الجديدة', 'New password')}</span><input class="input" type="password" name="next" required minlength="8" autocomplete="new-password"></label>
        <button class="btn btn--ghost" type="submit">${L(lang, 'تغيير', 'Change')}</button>
      </form>` : `<p class="hint">${L(lang, 'الدخول بحساب Google — كلمة المرور بتتدار من جوجل.', 'You sign in with Google, so the password is managed there.')}</p>`}

      <div class="card__head card__head--sub"><h3>${L(lang, 'كود الاستعادة', 'Recovery code')}</h3></div>
      <p class="hint">${L(lang, 'كود بيتعرض مرة واحدة بس وبيتحفظ عندنا مشفّر — إحنا نفسنا مش بنقدر نشوفه. لو نسيت كلمة المرور أو مش معاك جوجل، بتدخل بيه من صفحة «الدخول بكود الاستعادة» على أي جهاز.', 'A code shown once and stored hashed here — not even we can read it. If you forget your password or cannot use Google, it gets you in from the “Sign in with a recovery code” page on any device.')}</p>
      <p class="hint">${user.recovery_hash ? L(lang, 'عندك كود متسجل دلوقتي.', 'You have a code saved right now.') : L(lang, 'مفيش كود لسه — اعمل واحد دلوقتي.', 'No code yet — make one now.')}</p>
      <form method="post" action="/settings" class="form">
        <input type="hidden" name="action" value="recovery">
        <button class="btn btn--ghost" type="submit">${L(lang, 'اعمل كود جديد', 'Make a new code')}</button>
      </form>
      <p class="hint">${L(lang, 'لما تعمل كود جديد، القديم بيبطّل على طول.', 'Making a new code stops the old one working straight away.')}</p>
    </section>
  </div>`;
  return layout(ctx, { title: L(lang, 'الإعدادات', 'Settings'), active: 'settings', body, scripts: '<script src="/static/js/avatar.js?v=' + config.assetVersion + '" defer></script>' });
}

function notificationsPage(ctx, items) {
  const { lang } = ctx;
  const body = `
  ${pageHead(ctx, L(lang, 'الإشعارات', 'Notifications'), L(lang, 'كل اللي حصل في حسابك.', 'Everything that happened on your account.'))}
  <section class="card">
    ${items.length ? `<div class="list">${items.map((n) => `<div class="list__item list__item--static ${n.read_at ? '' : 'is-unread'}"><span class="list__ic">${icon('bell')}</span><span class="list__text"><strong>${esc(n.title)}</strong><small>${esc(n.body || '')} · ${fmtRelative(n.created_at, lang)}</small></span>${n.read_at ? '' : badge(L(lang, 'جديد', 'new'), 'brand')}</div>`).join('')}</div>`
      : `<div class="empty">${icon('bell')}<p>${L(lang, 'مفيش إشعارات.', 'No notifications.')}</p></div>`}
  </section>`;
  return layout(ctx, { title: L(lang, 'الإشعارات', 'Notifications'), active: '', body });
}

function searchPage(ctx, q, results) {
  const { lang } = ctx;
  const section = (title, items, render) => items.length ? `<section class="card"><div class="card__head"><h3>${esc(title)}</h3><span class="tiny">${items.length}</span></div><div class="list">${items.map(render).join('')}</div></section>` : '';
  const body = `
  ${pageHead(ctx, L(lang, 'البحث', 'Search'), q ? L(lang, `نتايج البحث عن «${esc(q)}»`, `Results for “${esc(q)}”`) : L(lang, 'اكتب كلمة في مربع البحث فوق.', 'Type something in the search box above.'))}
  ${q ? `<div class="stack">
    ${section(L(lang, 'الدروس', 'Lessons'), results.lessons, (l) => `<a class="list__item" href="/library/l/${l.id}"><span class="list__ic">${icon('library')}</span><span class="list__text"><strong>${esc(lang === 'en' ? l.name_en : l.name_ar)}</strong><small>${esc(lang === 'en' ? l.subject_name_en : l.subject_name_ar)}</small></span></a>`)}
    ${section(L(lang, 'الملفات', 'Files'), results.files, (f) => `<a class="list__item" href="/library/f/${f.id}"><span class="list__ic">${icon(kindIcon(f.kind))}</span><span class="list__text"><strong>${esc(lang === 'en' ? (f.title_en || f.title_ar) : f.title_ar)}</strong><small>${esc(kindLabel(f.kind, lang))}</small></span></a>`)}
    ${section(L(lang, 'المحاضرات', 'Lectures'), results.lectures, (l) => `<a class="list__item" href="/lectures/${l.id}"><span class="list__ic">${icon('play')}</span><span class="list__text"><strong>${esc(l.title)}</strong><small>${esc(l.subject_name || '')}</small></span></a>`)}
    ${(!results.lessons.length && !results.files.length && !results.lectures.length) ? `<div class="card"><div class="empty">${icon('search')}<p>${L(lang, 'مفيش نتايج.', 'No results.')}</p></div></div>` : ''}
  </div>` : ''}`;
  return layout(ctx, { title: L(lang, 'البحث', 'Search'), active: '', body });
}

function soonPage(ctx, key) {
  const { lang } = ctx;
  const info = SOON[key] || { phase: 2, ar: key, en: key, descAr: '', descEn: '' };
  const body = `
  <div class="state-page">
    <span class="state-page__ic">${icon('clock')}</span>
    <p class="page-eyebrow">${L(lang, `المرحلة ${info.phase}`, `Phase ${info.phase}`)}</p>
    <h1 class="page-title">${esc(L(lang, info.ar, info.en))}</h1>
    <p class="state-page__text">${esc(L(lang, info.descAr, info.descEn))}</p>
    <p class="state-page__text muted">${L(lang, 'القسم ده متخطط ومش مبني في المرحلة الأولى. مش هيظهر كأنه شغال قبل ما يتبني فعلاً.', 'This section is planned but not built in phase 1. It will never look live before it actually is.')}</p>
    <div class="page-actions"><a class="btn btn--primary" href="/library">${L(lang, 'مكتبة البكالوريا', 'Baccalaureate Library')}</a><a class="btn btn--ghost" href="/status">${L(lang, 'حالة كل الأقسام', 'All sections status')}</a></div>
  </div>`;
  return layout(ctx, { title: L(lang, info.ar, info.en), active: key, body });
}

function statusPage(ctx, info) {
  const { lang } = ctx;
  const row = (label, ok, okText, noText) => `<tr><td>${esc(label)}</td><td>${ok ? badge(okText, 'ok') : badge(noText, 'warn')}</td></tr>`;
  const phases = [
    { n: 1, ar: 'الهوية، الرئيسية، الحسابات، لوحة المشرف، المكتبة، رفع الملفات، مشغل المحاضرات', en: 'Identity, home, accounts, admin panel, library, uploads, lecture player', done: true },
    { n: 2, ar: 'المكتبة الصوتية، كشكول الملاحظات، الأناشيد — كلها شغالة', en: 'Audio library, notebook, anthems — all live', done: true },
    { n: 3, ar: 'بنك الأسئلة، الامتحانات، أخطائي، بطاقات المراجعة، وNexora AI — كلهم شغالين', en: 'Question bank, exams, mistakes, flashcards, and Nexora AI — all live', done: true },
    { n: 4, ar: 'جدول المذاكرة والإحصائيات والإنجازات — شغالة', en: 'Study schedule, statistics and badges — live', done: true },
    { n: 5, ar: 'المجتمع — شغال. الناقص: المسابقات وتقسيم المحاضرات وقارئ PDF', en: 'Community — live. Still missing: competitions, lecture segmentation, PDF reader', done: false },
  ];
  const body = `
  ${pageHead(ctx, L(lang, 'حالة الموقع والخدمات', 'Site & service status'), L(lang, 'إيه اللي شغال فعلاً، وإيه اللي محتاج خدمة خارجية أو لسه مش مبني.', 'What actually works, what needs an external service, and what is not built yet.'))}
  <div class="grid grid--2 grid--wide">
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'الخدمات', 'Services')}</h3></div>
      <table class="table">
        <tbody>
          ${row(L(lang, 'قاعدة البيانات (SQLite على السيرفر)', 'Database (SQLite on the server)'), true, L(lang, 'شغالة', 'running'), '')}
          ${row(L(lang, 'تخزين الملفات (مجلد السيرفر)', 'File storage (server folder)'), true, L(lang, 'شغال', 'running'), '')}
          ${row(L(lang, 'بريد المشرف (ADMIN_EMAIL)', 'Admin email (ADMIN_EMAIL)'), info.adminConfigured, L(lang, 'محدد', 'set'), L(lang, 'لسه placeholder', 'still a placeholder'))}
          ${row(L(lang, 'الدخول بجوجل', 'Google sign-in'), info.google, L(lang, 'مفعّل', 'enabled'), L(lang, 'محتاج مفاتيح', 'needs keys'))}
          ${row(L(lang, 'مفاتيح Gemini', 'Gemini keys'), info.aiKey, L(lang, 'متصل', 'set'), L(lang, 'مش مضبوط', 'not set'))}
          <tr><td>${L(lang, 'عدد المفاتيح', 'Keys configured')}</td><td>${Number(info.aiKeys) || 0}</td></tr>
          ${row(L(lang, 'GitHub Models', 'GitHub Models'), info.githubKey, L(lang, 'متصل', 'set'), L(lang, 'مش مضبوط', 'not set'))}
          ${row(L(lang, 'Groq', 'Groq'), info.groqKey, L(lang, 'متصل', 'set'), L(lang, 'مش مضبوط', 'not set'))}
          ${row(L(lang, 'Nexora AI', 'Nexora AI'), info.ai, L(lang, 'شغال', 'live'), L(lang, 'محتاج مفتاح', 'needs a key'))}
        </tbody>
      </table>
      <p class="hint">${L(lang, 'الدخول بالبريد وكلمة المرور شغال دايماً كبديل محلي للدخول بجوجل.', 'Email and password sign-in always works as a local alternative to Google.')}</p>
    </section>
    <section class="card">
      <div class="card__head"><h3>${L(lang, 'المراحل', 'Phases')}</h3></div>
      <ul class="phase-list">
        ${phases.map((p) => `<li class="${p.done ? 'is-done' : ''}"><span class="phase-list__n">${p.n}</span><span>${esc(L(lang, p.ar, p.en))}</span>${p.done ? badge(L(lang, 'متبني', 'built'), 'ok') : badge(L(lang, 'لسه', 'pending'), 'muted')}</li>`).join('')}
      </ul>
    </section>
  </div>`;
  return layout(ctx, { title: L(lang, 'الحالة', 'Status'), active: '', body });
}

module.exports = { settingsPage, notificationsPage, searchPage, soonPage, statusPage, SOON };
