'use strict';
/* صفحات «تريكات العربي» — قائمة القسم + صفحة لكل درس. */
const { esc, L, icon, layout, pageHead, subjectName } = require('../views');
const { GROUP_ORDER } = require('../tricks-seed');

function groupLabel(lang, name) {
  if (lang !== 'en') return name;
  return name === 'النصوص' ? 'Texts' : 'Grammar';
}

function indexPage(ctx, { subjects, pages }) {
  const { lang } = ctx;
  const bySubject = subjects.map((s) => {
    const mine = pages.filter((p) => Number(p.subject_id) === Number(s.id));
    const order = GROUP_ORDER[s.slug] || [];
    const names = order.slice();
    mine.forEach((p) => { if (names.indexOf(p.group_name) === -1) names.push(p.group_name); });
    const groups = names.map((name) => ({ name, items: mine.filter((p) => p.group_name === name) }));
    return { subject: s, groups };
  }).filter((x) => x.groups.length);
  const body = `
  <nav class="crumbs"><a href="/library">${L(lang, 'المكتبة', 'Library')}</a>${icon('arrow')}<span>${L(lang, 'تريكات المواد كلها', 'Tricks for every subject')}</span></nav>
  ${pageHead(ctx, L(lang, 'تريكات المواد كلها', 'Tricks for every subject'),
    L(lang, 'تريكات كل مادة مقسّمة على أقسامها. كل درس بتريكته الأساسية الأول وبعدها التفاصيل.', 'Tricks for every subject, split by its sections. Each lesson with its main trick first, then the details.'),
    '')}
  ${bySubject.length ? bySubject.map(({ subject, groups }) => `
    <section class="term">
      <h2 class="term__title">${esc(subjectName(subject, lang))}</h2>
      ${groups.map((g) => `
        <div class="unit">
          <h3 class="unit__title">${esc(groupLabel(lang, g.name))} <small class="muted">${g.items.length ? g.items.length + ' ' + L(lang, 'صفحة', 'page(s)') : L(lang, 'لسه فاضي — المحتوى جاي', 'empty for now')}</small></h3>
          ${g.items.length ? `<div class="grid grid--3">
            ${g.items.map((p) => `
              <a class="card tool-card" href="/tricks/${esc(p.slug)}" style="--sub:${esc(subject.color)}">
                <span class="tool-card__ic">${icon('book')}</span>
                <h3>${esc(p.title)}</h3>
                <p class="muted">${esc(String(p.trick || '').slice(0, 90))}</p>
                <span class="tool-card__cta">${L(lang, 'افتح الدرس', 'Open lesson')} ${icon('arrow')}</span>
              </a>`).join('')}
          </div>` : `<p class="empty-inline">${L(lang, 'القسم ده لسه فاضي، المحتوى جاي.', 'This section is empty for now.')}</p>`}
        </div>`).join('')}
    </section>`).join('')
    : `<div class="empty"><p>${L(lang, 'لسه مفيش تريكات.', 'No tricks yet.')}</p></div>`}`;
  return layout(ctx, { title: L(lang, 'تريكات المواد كلها', 'Tricks for every subject'), active: 'library', body });
}

function lessonPage(ctx, { subject, page }) {
  const { lang } = ctx;
  let items = [];
  try { items = JSON.parse(page.items || '[]'); } catch (e) { items = []; }
  let sections = [];
  try { sections = JSON.parse(page.sections || '[]'); } catch (e) { sections = []; }
  let blocks = [];
  try { blocks = JSON.parse(page.blocks || '[]'); } catch (e) { blocks = []; }
  const body = `
  <nav class="crumbs"><a href="/library">${L(lang, 'المكتبة', 'Library')}</a>${icon('arrow')}<a href="/tricks">${L(lang, 'تريكات المواد كلها', 'Tricks for every subject')}</a>${icon('arrow')}<span>${esc(page.title)}</span></nav>
  <article class="trick-page">
    <h1 class="trick-page__title">${esc(page.title)}</h1>
    ${page.intro ? `<p class="trick-page__intro">${esc(page.intro)}</p>` : ''}
    ${page.trick ? `<div class="trick-hero">
      <span class="trick-hero__label">${L(lang, 'التريكة', 'The trick')}</span>
      <p class="trick-hero__text">${esc(page.trick)}</p>
    </div>` : ''}
    ${blocks.length ? `<div class="trick-blocks">
      ${blocks.map((b, i) => `<section class="trick-block${b.hi ? ' trick-block--hi' : ''}">
        <h2><span class="trick-block__no">${String(i + 1).padStart(2, '0')}</span>${esc(b.h || '')}</h2>
        ${(b.lines || []).map((line) => {
          const bullet = /^[-•]\s/.test(line);
          return `<p class="trick-line${bullet ? ' is-bullet' : ''}">${esc(line)}</p>`;
        }).join('')}
      </section>`).join('')}
    </div>` : ''}
    ${sections.length ? `<div class="trick-sections">
      ${sections.map((sec) => `<section class="trick-section">
        <h2>${esc(sec.h || '')}</h2>
        ${(sec.lines || []).map((line) => {
          const ok = line.indexOf('✔') !== -1;
          const bad = line.indexOf('✘') !== -1;
          const cls = ok ? ' is-ok' : (bad ? ' is-bad' : '');
          const head = /^(أ|ب|ج|د|هـ|و|ز)\)/.test(line);
          return `<p class="trick-line${cls}${head ? ' is-head' : ''}">${esc(line)}</p>`;
        }).join('')}
      </section>`).join('')}
    </div>` : ''}
    ${items.length ? `<ol class="trick-list">
      ${items.map((t, i) => `<li class="trick-item"><span class="trick-item__no">${String(i + 1).padStart(2, '0')}</span><p>${esc(t)}</p></li>`).join('')}
    </ol>` : ''}
    ${page.body ? `<div class="trick-details">
      <h2>${L(lang, 'التفاصيل', 'Details')}</h2>
      <p>${esc(page.body)}</p>
    </div>` : ''}
  </article>
  <div style="margin-top:18px"><a class="btn" href="/tricks">${L(lang, 'كل التريكات', 'All tricks')}</a></div>`;
  return layout(ctx, { title: page.title, active: 'library', body });
}

module.exports = { indexPage, lessonPage };
