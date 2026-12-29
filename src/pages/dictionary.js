'use strict';
const { esc, L, icon, layout, pageHead, badge } = require('../views');

const TAGS = [
  { id: 'forgot', ar: 'بنساها', en: 'I forget it' },
  { id: 'new', ar: 'جديدة', en: 'New to me' },
];

function tagLabel(lang, id) {
  const t = TAGS.find((x) => x.id === id) || TAGS[0];
  return L(lang, t.ar, t.en);
}

function dictionaryPage(ctx, opts) {
  const { lang } = ctx;
  const entries = opts.entries || [];
  const subjects = opts.subjects || [];
  const editing = opts.editing || null;
  const err = opts.err || '';
  const ok = opts.ok || '';

  const subjectName = (id) => {
    const s = subjects.find((x) => Number(x.id) === Number(id));
    return s ? (lang === 'en' ? s.name_en : s.name_ar) : '';
  };

  const cards = entries.map((e) => {
    const subject = subjectName(e.subject_id);
    return `<article class="dict-card" data-id="${e.id}" data-word="${esc(e.word)}" data-haystack="${esc(`${e.word} ${e.meaning} ${e.example}`.toLowerCase())}" data-created="${esc(e.created_at)}">
      <div class="dict-card__top">
        <span class="dict-card__word" dir="ltr" lang="en">${esc(e.word)}</span>
        <button class="iconbtn dict-say" type="button" data-say="${esc(e.word)}" title="${L(lang, 'اسمع النطق', 'Hear it')}" aria-label="${L(lang, 'اسمع النطق', 'Hear it')}">${icon('audio')}</button>
      </div>
      ${e.meaning ? `<p class="dict-card__meaning">${esc(e.meaning)}</p>` : ''}
      ${e.example ? `<p class="dict-card__example" dir="ltr" lang="en">${esc(e.example)}</p>` : ''}
      <div class="dict-card__tags">
        ${badge(tagLabel(lang, e.tag), e.tag === 'forgot' ? 'brand' : 'muted')}
        ${subject ? badge(subject, 'muted') : ''}
      </div>
      <div class="dict-card__actions">
        ${e.card_id
          ? `<a class="btn btn--ghost btn--sm" href="/cards">${icon('cards')}${L(lang, 'في البطاقات', 'In flashcards')}</a>`
          : `<form method="post" action="/dictionary/to-card">
              <input type="hidden" name="id" value="${e.id}">
              <button class="btn btn--ghost btn--sm" type="submit">${icon('cards')}${L(lang, 'حوّل الكلمة لبطاقة مراجعة', 'Turn it into a flashcard')}</button>
            </form>`}
        <a class="iconbtn" href="/dictionary?edit=${e.id}" title="${L(lang, 'تعديل', 'Edit')}" aria-label="${L(lang, 'تعديل', 'Edit')}">${icon('edit')}</a>
        <form method="post" action="/dictionary/delete" onsubmit="return confirm('${L(lang, 'حذف الكلمة؟', 'Delete this word?')}')">
          <input type="hidden" name="id" value="${e.id}">
          <button class="iconbtn iconbtn--danger" title="${L(lang, 'حذف', 'Delete')}" aria-label="${L(lang, 'حذف', 'Delete')}">${icon('trash')}</button>
        </form>
      </div>
    </article>`;
  }).join('');

  const form = `
    <form method="post" action="/dictionary" class="form dict-form" id="dictForm">
      ${editing ? `<input type="hidden" name="id" value="${editing.id}">` : ''}
      <label class="field"><span>${L(lang, 'الكلمة', 'Word')}</span>
        <input class="input input--en" name="word" dir="ltr" lang="en" maxlength="80" required autocomplete="off" spellcheck="false" value="${esc(editing ? editing.word : '')}" placeholder="example"></label>
      <label class="field"><span>${L(lang, 'المعنى بالعربي', 'Meaning in Arabic')}</span>
        <input class="input" name="meaning" maxlength="200" required value="${esc(editing ? editing.meaning : '')}" placeholder="${L(lang, 'المعنى', 'the meaning')}"></label>
      <label class="field"><span>${L(lang, 'مثال جملة (اختياري)', 'Example sentence (optional)')}</span>
        <input class="input input--en" name="example" dir="ltr" lang="en" maxlength="200" autocomplete="off" spellcheck="false" value="${esc(editing ? editing.example : '')}" placeholder="I forget this word every time."></label>
      <div class="field-row">
        <label class="field"><span>${L(lang, 'المادة / السياق (اختياري)', 'Subject (optional)')}</span>
          <select class="input" name="subject_id"><option value="">${L(lang, 'بدون مادة', 'No subject')}</option>
            ${subjects.map((s) => `<option value="${s.id}" ${editing && Number(editing.subject_id) === Number(s.id) ? 'selected' : ''}>${esc(lang === 'en' ? s.name_en : s.name_ar)}</option>`).join('')}
          </select></label>
        <div class="field"><span>${L(lang, 'الوسم', 'Tag')}</span>
          <div class="dict-tags">
            ${TAGS.map((t) => `<label class="dict-tag"><input type="radio" name="tag" value="${t.id}" ${(!editing && t.id === 'forgot') || (editing && editing.tag === t.id) ? 'checked' : ''}><span>${esc(L(lang, t.ar, t.en))}</span></label>`).join('')}
          </div>
        </div>
      </div>
      <div class="dict-form__actions">
        <button class="btn btn--primary" type="submit">${icon(editing ? 'check' : 'plus')}${editing ? L(lang, 'حفظ التعديلات', 'Save changes') : L(lang, 'أضف الكلمة', 'Add the word')}</button>
        ${editing ? `<a class="btn btn--ghost" href="/dictionary">${L(lang, 'إلغاء', 'Cancel')}</a>` : ''}
      </div>
    </form>`;

  const body = `
  ${pageHead(ctx, L(lang, 'قاموس الكلمات', 'Word Dictionary'), L(lang, 'أي كلمة إنجليزي بتنساها أو جديدة عليك، ضيفها هنا وهنفكّرك بيها.', 'Any English word you forget or meet for the first time: add it here and we will remind you.'))}

  ${err ? `<div class="alert alert--error">${esc(err)}</div>` : ''}
  ${ok ? `<div class="alert alert--ok">${esc(ok)}</div>` : ''}

  <section class="card dict-add">
    <div class="card__head"><h3>${editing ? L(lang, 'تعديل الكلمة', 'Edit the word') : L(lang, 'كلمة جديدة', 'New word')}</h3>${editing ? '' : `<span class="badge badge--muted">${entries.length}</span>`}</div>
    ${form}
  </section>

  <section class="card">
    <div class="card__head">
      <h3>${L(lang, 'كلماتي', 'My words')}</h3>
      <span class="badge badge--muted" id="dictCount">${entries.length}</span>
    </div>
    <div class="dict-toolbar">
      <div class="search dict-search">${icon('search')}
        <input id="dictSearch" type="search" placeholder="${L(lang, 'دوّر على كلمة أو معنى…', 'Find a word or a meaning…')}" aria-label="${L(lang, 'بحث في القاموس', 'Search the dictionary')}" autocomplete="off">
      </div>
      <div class="dict-sort" role="group" aria-label="${L(lang, 'الترتيب', 'Sort')}">
        <button class="chip chip--sort is-active" type="button" data-sort="new">${L(lang, 'الأحدث', 'Newest')}</button>
        <button class="chip chip--sort" type="button" data-sort="abc">${L(lang, 'أبجدي', 'A-Z')}</button>
      </div>
    </div>
    <p class="hint dict-speech-note" id="dictSpeechNote" hidden>${L(lang, 'جهازك مفيهوش صوت إنجليزي، فزرار النطق مقفول. تقدر تنزّل صوت إنجليزي من إعدادات الجهاز.', 'This device has no English voice, so the pronunciation button is off. You can add an English voice in the device settings.')}</p>
    <div class="dict-list" id="dictList">${cards || `<div class="empty">${icon('book')}<p>${L(lang, 'مفيش كلمات لسه. ابدأ بأول كلمة فوق.', 'No words yet. Start with the first one above.')}</p></div>`}</div>
    <p class="hint" id="dictEmpty" hidden>${L(lang, 'مفيش كلمة بالبحث ده.', 'No word matches that search.')}</p>
  </section>`;

  return layout(ctx, {
    title: L(lang, 'قاموس الكلمات', 'Word Dictionary'),
    active: 'dictionary',
    body,
    scripts: '<script src="/static/js/dictionary.js?v=' + require('../config').config.assetVersion + '" defer></script>',
  });
}

module.exports = { dictionaryPage, TAGS };
