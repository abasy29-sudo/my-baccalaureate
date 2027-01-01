'use strict';
const { config } = require('../config');
const { esc, L, icon, layout, pageHead } = require('../views');

function authShell(ctx, inner, opts = {}) {
  const { lang, settings } = ctx;
  const foot = `${L(lang, 'اتعلم • راجع • حقق هدفك', 'Learn • Revise • Reach your goal')} · Created by <b>Ahmed</b>`;
  return `<div class="gz-auth">
  <section class="gz-card gz-auth__brand">
    <div class="gz-auth__logo"><img src="${esc(settings.site_logo || '/static/img/baczone-logo.png')}" alt="${esc(settings.site_name)}" width="92" height="92"></div>
    <h1>${esc(settings.site_name)}</h1>
    <p class="gz-auth__tag">${esc(L(lang, settings.site_tagline_ar, settings.site_tagline_en))}</p>
    <ul class="gz-auth__points">
      <li>${icon('check')}<span>${L(lang, 'مكتبة كاملة: مادة ← ترم ← وحدة ← درس ← ملفات', 'A full library: subject → term → unit → lesson → files')}</span></li>
      <li>${icon('check')}<span>${L(lang, 'محاضرات تفتح جوه الموقع وتحفظ لك آخر نقطة', 'Lectures that play in the site and remember where you stopped')}</span></li>
      <li>${icon('check')}<span>${L(lang, 'امتحانات، مراجعات، وBac AI في نفس المكان', 'Exams, revision and Bac AI in the same place')}</span></li>
    </ul>
    <p class="gz-auth__foot">${foot}</p>
  </section>
  <section class="gz-card gz-auth__card">
    ${opts.title ? `<h2>${esc(opts.title)}</h2>` : ''}
    ${opts.subtitle ? `<p class="gz-auth__sub">${esc(opts.subtitle)}</p>` : ''}
    ${inner}
  </section>
</div>`;
}

function loginPage(ctx, { error, next, notice } = {}) {
  const { lang } = ctx;
  const google = config.googleEnabled
    ? `<a class="btn btn--google" href="/auth/google${next ? `?next=${encodeURIComponent(next)}` : ''}">
         <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6.1C12.3 13.3 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.5c-.5 2.9-2.2 5.4-4.6 7l7.6 5.9c4.4-4.1 6.6-10.1 6.6-17.3z"/><path fill="#FBBC05" d="M10.4 28.7A14.5 14.5 0 0 1 9.6 24c0-1.6.3-3.2.8-4.7l-7.8-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 12-2.1 16-5.9l-7.6-5.9c-2.1 1.4-4.8 2.3-8.4 2.3-6.4 0-11.7-3.8-13.6-9.1l-7.8 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
         ${L(lang, 'الدخول بحساب Google', 'Continue with Google')}
       </a>
       <div class="divider"><span>${L(lang, 'أو', 'or')}</span></div>`
    : '';

  const body = `
    ${notice ? `<div class="alert alert--ok">${esc(notice)}</div>` : ''}
    ${error ? `<div class="alert alert--error">${esc(error)}</div>` : ''}
    ${google}
    <form method="post" action="/login" class="form" autocomplete="on">
      <input type="hidden" name="next" value="${esc(next || '/')}">
      <label class="field"><span>${L(lang, 'البريد الإلكتروني', 'Email')}</span>
        <input class="input" type="email" name="email" required autocomplete="email" placeholder="name@example.com"></label>
      <label class="field"><span>${L(lang, 'كلمة المرور', 'Password')}</span>
        <input class="input" type="password" name="password" required autocomplete="current-password" minlength="8" placeholder="••••••••"></label>
      <button class="btn btn--primary btn--block" type="submit">${L(lang, 'تسجيل الدخول', 'Sign in')}</button>
    </form>
    <p class="auth__switch">${L(lang, 'معندكش حساب؟', "Don't have an account?")} <a href="/register">${L(lang, 'اعمل حساب جديد', 'Create one')}</a></p>
    <p class="auth__switch"><a href="/recovery">${L(lang, 'الدخول بكود الاستعادة', 'Sign in with a recovery code')}</a></p>
    ${!config.googleEnabled ? `<p class="hint">${L(lang, 'الدخول بجوجل هيظهر هنا أول ما تضيف GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في ملف الإعدادات.', 'Google sign-in appears here once GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set in the server settings.')}</p>` : ''}
  `;
  return layout(ctx, { bare: true, body: authShell(ctx, body, { title: L(lang, 'تسجيل الدخول', 'Sign in'), subtitle: L(lang, 'أهلاً بيك تاني، كمّل من حيث وقفت.', 'Welcome back. Pick up where you left off.') }) });
}

function registerPage(ctx, { error, notice } = {}) {
  const { lang } = ctx;
  const open = ctx.settings.allow_signups === '1';
  if (!open) {
    return layout(ctx, { bare: true, body: authShell(ctx, `<div class="alert alert--warn">${L(lang, 'التسجيل مقفول حالياً. كلّم المشرف.', 'Sign-ups are closed right now. Contact the admin.')}</div><a class="btn btn--ghost btn--block" href="/login">${L(lang, 'رجوع لتسجيل الدخول', 'Back to sign in')}</a>`, { title: L(lang, 'حساب جديد', 'Create account') }) });
  }
  const google = config.googleEnabled
    ? `<a class="btn btn--google" href="/auth/google">${L(lang, 'إنشاء حساب بجوجل', 'Sign up with Google')}</a><div class="divider"><span>${L(lang, 'أو', 'or')}</span></div>`
    : '';
  const body = `
    ${notice ? `<div class="alert alert--ok">${esc(notice)}</div>` : ''}
    ${error ? `<div class="alert alert--error">${esc(error)}</div>` : ''}
    ${google}
    <form method="post" action="/register" class="form">
      <label class="field"><span>${L(lang, 'الاسم', 'Name')}</span>
        <input class="input" type="text" name="name" required maxlength="60" placeholder="${L(lang, 'اسمك زي ما تحب يظهر', 'How your name should appear')}"></label>
      <label class="field"><span>${L(lang, 'البريد الإلكتروني', 'Email')}</span>
        <input class="input" type="email" name="email" required autocomplete="email" placeholder="name@example.com"></label>
      <label class="field"><span>${L(lang, 'كلمة المرور', 'Password')}</span>
        <input class="input" type="password" name="password" required minlength="8" autocomplete="new-password" placeholder="${L(lang, '٨ حروف على الأقل', 'At least 8 characters')}"></label>
      <button class="btn btn--primary btn--block" type="submit">${L(lang, 'إنشاء الحساب', 'Create account')}</button>
    </form>
    <p class="auth__switch">${L(lang, 'عندك حساب؟', 'Already registered?')} <a href="/login">${L(lang, 'سجّل الدخول', 'Sign in')}</a></p>
  `;
  return layout(ctx, { bare: true, body: authShell(ctx, body, { title: L(lang, 'حساب جديد', 'Create account'), subtitle: L(lang, 'حساب واحد لكل الطلاب، وبياناتك خاصة بيك لوحدك.', 'One account per student. Your data stays yours.') }) });
}

function recoveryLoginPage(ctx, { error } = {}) {
  const { lang } = ctx;
  const body = `
    ${error ? `<div class="alert alert--error">${esc(error)}</div>` : ''}
    <p class="auth__sub">${L(lang, 'اكتب كود الاستعادة اللي ظهر لك وقت التسجيل. مش محتاج بريد ولا كلمة مرور ولا جوجل.', 'Type the recovery code you were given when you signed up. No email, no password, no Google needed.')}</p>
    <form method="post" action="/recovery" class="form">
      <label class="field"><span>${L(lang, 'كود الاستعادة', 'Recovery code')}</span>
        <input class="input input--code" type="text" name="code" required autocomplete="off" spellcheck="false" dir="ltr" placeholder="XXXX-XXXX-XXXX"></label>
      <button class="btn btn--primary btn--block" type="submit">${L(lang, 'دخول', 'Sign in')}</button>
    </form>
    <p class="auth__switch"><a href="/login">${L(lang, 'رجوع لتسجيل الدخول بالبريد', 'Back to email sign-in')}</a></p>
  `;
  return layout(ctx, { bare: true, body: authShell(ctx, body, { title: L(lang, 'الدخول بكود الاستعادة', 'Sign in with a recovery code'), subtitle: L(lang, 'الكود بيدخّلك حسابك من أي جهاز.', 'The code gets you into your account from any device.') }) });
}

function recoveryCodePage(ctx, { code, regenerated } = {}) {
  const { lang } = ctx;
  const has = Boolean(code);
  const body = `
  ${pageHead(ctx,
    regenerated ? L(lang, 'كود الاستعادة الجديد', 'Your new recovery code') : L(lang, 'كود الاستعادة بتاعك', 'Your recovery code'),
    L(lang, 'الكود ده بيتعرض مرة واحدة بس. بعد كده مش هيتعرض تاني.', 'This is shown once only. It will not be shown again.'))}
  <section class="card code-card">
    ${has ? `
      <p class="code-card__label">${L(lang, 'الكود بتاعك', 'Your code')}</p>
      <p class="code-card__code" dir="ltr">${esc(code)}</p>
      <p class="code-card__save">${L(lang, 'احفظ الكود ده كويس', 'Keep this code somewhere safe')}</p>
      <p class="hint">${L(lang, 'لو نسيت كلمة المرور أو مش معاك جوجل، افتح صفحة «الدخول بكود الاستعادة» من أي جهاز واكتبه. الكود محفوظ عندنا مشفّر — إحنا نفسنا مش بنقدر نشوفه، فلو ضاع اعمل واحد جديد من الإعدادات.', 'If you forget your password or cannot use Google, open “Sign in with a recovery code” on any device and type it. It is stored hashed here — not even we can read it, so if it is lost, make a new one in settings.')}</p>
      <div class="page-actions">
        <a class="btn btn--primary" href="/">${L(lang, 'تمام، كمّل', 'Done, continue')}</a>
        <a class="btn btn--ghost" href="/settings">${L(lang, 'الإعدادات', 'Settings')}</a>
      </div>`
    : `<div class="empty">${icon('shield')}<p>${L(lang, 'الكود مش معروض هنا لأنه بيتعرض مرة واحدة بس. لو مش شايفه، اعمل كود جديد من الإعدادات.', 'The code is not shown here because it is only shown once. If you did not save it, make a new one in settings.')}</p></div>
      <div class="page-actions"><a class="btn btn--primary" href="/settings">${L(lang, 'الإعدادات', 'Settings')}</a></div>`}
  </section>`;
  return layout(ctx, { title: L(lang, 'كود الاستعادة', 'Recovery code'), active: 'settings', body });
}

function errorPage(ctx, code, message) {
  const lang = (ctx && ctx.lang) || 'ar';
  return layout(ctx, {
    title: String(code),
    bare: !(ctx && ctx.user),
    body: `<div class="state-page"><div class="state-page__code">${code}</div><p>${esc(message)}</p><a class="btn btn--primary" href="/">${L(lang, 'الرئيسية', 'Home')}</a></div>`,
  });
}

module.exports = { loginPage, registerPage, recoveryLoginPage, recoveryCodePage, errorPage, authShell };
