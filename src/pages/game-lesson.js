'use strict';
const { esc, L, icon, layout, pageHead } = require('../views');

/* اسم الدرس للعرض: بنشيل أي بادئة من نوع «امتحان/اختبار/كويز …» لأن دي أسامي امتحانات مش دروس. */
function lessonTitle(raw) {
  let t = String(raw == null ? '' : raw).trim();
  if (!t) return 'الدرس';
  const parts = t.split(/\s*[—–]\s*|\s+-\s+/).filter(Boolean);
  if (parts.length > 1 && /^(امتحان|اختبار|كويز|أسئلة|اسئلة|مراجعة|تدريب|نموذج)/.test(parts[0])) {
    t = parts.slice(1).join(' — ').trim();
  }
  t = t.replace(/^(امتحان شامل|امتحان|اختبار|كويز)\s+/, '').trim();
  return t || 'الدرس';
}


/* صفحة الدرس: شات شرح بين شخصيتين، وبعدها جولة ١٥ سؤال على نفس الدرس. */
function lessonPage(ctx, data) {
  const { lang } = ctx;
  const exam = Object.assign({}, data.exam || {});
  exam.title = lessonTitle(exam.title);
  const messages = data.messages || [];
  const script = JSON.stringify(messages).replace(/</g, '\\u003c');
  const minutes = Math.max(1, Math.round((messages.length * 3.3) / 60));
  const TEACHERS = {
    arabic: { ar: 'محمد صلاح', en: 'Mohamed Salah', img: '/static/img/teachers/arabic.jpg' },
    physics: { ar: 'عبد المعبود', en: 'Abdel Maaboud', img: '/static/img/teachers/physics.jpg' },
    english: { ar: 'محمود رضوان انجلشاوي', en: 'Mahmoud Radwan', img: '/static/img/teachers/english.jpg' },
    history: { ar: 'أحمد عادل', en: 'Ahmed Adel', img: '/static/img/teachers/history.jpg' },
  };
  const T = TEACHERS[exam.subjectSlug] || { ar: 'أستاذ المادة', en: 'Subject teacher', img: '' };
  const teacherName = L(lang, T.ar, T.en);
  const studentName = L(lang, 'أحمد', 'Ahmed');
  const teacherImg = T.img;
  const body = `
  <div class="bz-ls__crumb"><a href="/game">${icon('back')}${L(lang, 'ذاكر والعب', 'Study & play')}</a>
    <span>·</span><a href="/game?subject=${encodeURIComponent(exam.subjectSlug || '')}">${esc(exam.subject || '')}</a>
    ${exam.unit ? `<span>·</span><span class="tiny">${esc(exam.unit)}</span>` : ''}</div>

  <section class="gz-card bz-ls__notif" id="bzLsNotif">
    <span class="bz-ls__notif-ic">${icon('chat')}</span>
    <div class="bz-ls__notif-txt">
      <b>${L(lang, 'شرح الدرس', 'Lesson chat')}</b>
      <small>${esc(exam.title || '')} · ${messages.length} ${L(lang, 'رسالة', 'messages')} · ${minutes} ${L(lang, 'دقيقة', 'min')}</small>
    </div>
    <span class="bz-ls__notif-time">${L(lang, 'الآن', 'now')}</span>
  </section>

  <section class="gz-card bz-ls" id="bzLesson" data-script="${esc(script)}" data-exam="${esc(exam.slug || '')}" data-teacher="${esc(teacherName)}" data-asker="${esc(studentName)}" data-timg="${esc(teacherImg)}">
    <header class="bz-ls__head">
      <span class="bz-ls__ava">${icon('chat')}</span>
      <div>
        <b>${esc(exam.title || '')}</b>
        <small>${esc(exam.subject || '')}${exam.unit ? ' · ' + esc(exam.unit) : ''} · ${esc(studentName)} و${esc(teacherName)}</small>
      </div>
      <span class="bz-ls__ticks">${icon('check')}${icon('check')}</span>
    </header>

    <div class="bz-ls__stream" id="bzLsStream" aria-live="polite"></div>

    <div class="bz-ls__typing" id="bzLsTyping" hidden><span></span><span></span><span></span></div>
    <p class="bz-ls__disclaimer">${L(lang, 'الشرح من إعداد منصة Bac Zone 2027 — مش اقتباس من كلام المدرس.', 'Explainer written by Bac Zone 2027 — not a quote from the teacher.')}</p>

    <div class="bz-ls__bar">
      <button class="gz-btn gz-btn--primary gz-btn--sm" type="button" id="bzLsPlay">${icon('play')}<span>${L(lang, 'تشغيل', 'Play')}</span></button>
      <button class="gz-btn gz-btn--ghost gz-btn--sm" type="button" id="bzLsNext">${L(lang, 'التالي', 'Next')}</button>
      <button class="gz-btn gz-btn--ghost gz-btn--sm" type="button" id="bzLsRestart">${L(lang, 'من الأول', 'Restart')}</button>
      <div class="bz-ls__speeds" role="group" aria-label="${L(lang, 'السرعة', 'Speed')}">
        <button type="button" class="bz-ls__speed" data-speed="0.75">٠.٧٥×</button>
        <button type="button" class="bz-ls__speed is-on" data-speed="1">١×</button>
        <button type="button" class="bz-ls__speed" data-speed="1.5">١.٥×</button>
        <button type="button" class="bz-ls__speed" data-speed="2">٢×</button>
      </div>
      <span class="bz-ls__prog" id="bzLsProg">0 ${L(lang, 'من', 'of')} ${messages.length}</span>
    </div>
    <div class="gz-bar bz-ls__bar-line"><i id="bzLsBar" style="width:0%"></i></div>
  </section>

  <section class="gz-card bz-ls__cta" id="bzLsCta" hidden>
    <div>
      <h3>${L(lang, 'يلا نطبّق', 'Now let’s practise')}</h3>
      <p class="tiny">${L(lang, '١٥ سؤال سريع على نفس الدرس — نتيجة الجولة بتتحسب في مستواك.', '15 quick questions on the same lesson — the round counts towards your level.')}</p>
    </div>
    <div class="bz-ls__cta-actions">
      <a class="gz-btn gz-btn--primary" href="/game?lesson=${encodeURIComponent(exam.slug || '')}">${icon('play')}${L(lang, 'ابدأ ١٥ سؤال', 'Start 15 questions')}</a>
      <a class="gz-btn gz-btn--ghost" href="/game?subject=${encodeURIComponent(exam.subjectSlug || '')}">${L(lang, 'دروس تانية', 'Other lessons')}</a>
    </div>
  </section>

  <div class="bz-ls__gap" aria-hidden="true"></div>

  <script src="/static/js/dialogue.js?v=${require('../config').config.assetVersion}" defer></script>`;
  return layout(ctx, { title: exam.title || L(lang, 'درس', 'Lesson'), active: 'game', body });
}

module.exports = { lessonPage };
