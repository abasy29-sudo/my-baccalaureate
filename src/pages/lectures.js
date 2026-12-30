'use strict';
const mmTree = require('./mindmap-tree');
const { esc, L, icon, layout, pageHead, progressBar, subjectName, kindLabel, kindIcon, fmtDuration, fmtDate, fmtRelative } = require('../views');
const { lectureCard } = require('./library');

/* ── the lectures index: subject → chapter → numbered lecture cards ── */
function groupBySubject(ctx, rows) {
  const groups = [];
  const bySubject = new Map();
  rows.forEach((l) => {
    const skey = l.subject_id || 0;
    if (!bySubject.has(skey)) {
      const g = {
        id: skey,
        name: l.subject_name || L(ctx.lang, 'بدون مادة', 'No subject'),
        slug: l.subject_slug || '',
        color: l.subject_color || '#2f6bff',
        teachers: [],
        index: new Map(),
        count: 0,
      };
      bySubject.set(skey, g);
      groups.push(g);
    }
    const g = bySubject.get(skey);
    const tkey = l.teacher_id || 0;
    if (!g.index.has(tkey)) {
      const t = {
        id: tkey,
        name: l.teacher_name || L(ctx.lang, 'بدون مدرس', 'No teacher'),
        photo: l.teacher_image ? String(l.teacher_image).split('/').pop() : '',
        channel: l.teacher_channel || '',
        top: l.teacher_tier === 'top',
        avatar: l.teacher_avatar || '',
        booklet: l.teacher_booklet || '',
        chapters: [],
        chapterIndex: new Map(),
        count: 0,
      };
      g.index.set(tkey, t);
      g.teachers.push(t);
    }
    const t = g.index.get(tkey);
    const ckey = l.chapter_id || 0;
    if (!t.chapterIndex.has(ckey)) {
      const c = {
        id: ckey,
        name: l.chapter_ar ? (ctx.lang === 'en' ? (l.chapter_en || l.chapter_ar) : l.chapter_ar) : L(ctx.lang, 'بدون فصل', 'No chapter'),
        lectures: [],
      };
      t.chapterIndex.set(ckey, c);
      t.chapters.push(c);
    }
    t.chapterIndex.get(ckey).lectures.push(l);
    t.count += 1;
    g.count += 1;
  });
  groups.forEach((g) => {
    g.teachers.forEach((t) => t.chapters.sort((a, b) => (a.id === 0 ? 1 : 0) - (b.id === 0 ? 1 : 0)));
    g.teachers.sort((a, b) => (a.id === 0 ? 1 : 0) - (b.id === 0 ? 1 : 0) || (b.top ? 1 : 0) - (a.top ? 1 : 0));
  });
  return groups;
}

function chapterTitle(c, subjectText) {
  if (!c.id) return c.name;
  return subjectText && c.name.indexOf(subjectText) === -1 ? `${c.name} — ${subjectText}` : c.name;
}

function chapterCard(ctx, l, num) {
  const { lang } = ctx;
  if (l.external_url && !l.youtube_id) {
    return `<a class="lecture-card lecture-card--ext" href="${esc(l.external_url)}" target="_blank" rel="noopener">
      <div class="thumb thumb--ext">
        <span class="thumb__fallback">${icon('external')}</span>
        <span class="lec-num">${num}</span>
        ${l.duration_sec ? `<span class="thumb__time">${fmtDuration(l.duration_sec)}</span>` : ''}
      </div>
      <div class="lecture-card__body">
        <span class="term-pill term-pill--paid">${L(lang, 'على منصة المدرس', 'On the teacher’s platform')}</span>
        <h3>${esc(l.title)}</h3>
        <p>${l.duration_sec ? fmtDuration(l.duration_sec) + ' · ' : ''}${esc(l.description || L(lang, 'باقي الفصل على منصة المدرس بفلوس.', 'The rest of the chapter is paid on the teacher’s platform.'))}</p>
      </div>
    </a>`;
  }
  const thumb = l.youtube_id
    ? `<img class="thumb__img" src="https://i.ytimg.com/vi/${esc(l.youtube_id)}/mqdefault.jpg" alt="" loading="lazy">`
    : `<span class="thumb__fallback">${icon('play')}</span>`;
  const adminTools = ctx.user && ctx.user.role === 'admin'
    ? `<form class="lec-del" method="post" action="/admin/lectures" onsubmit="return confirm('${L(lang, 'حذف المحاضرة دي نهائيًا؟', 'Delete this lecture for good?')}')">
        <input type="hidden" name="action" value="lecture.delete"><input type="hidden" name="id" value="${l.id}">
        <button class="iconbtn iconbtn--danger" title="${L(lang, 'حذف المحاضرة', 'Delete lecture')}">${icon('trash')}</button>
      </form>`
    : '';
  let star = '';
  try { star = require('./favorites').favButton(ctx, { kind: 'lecture', itemId: l.id, title: l.title, href: '/lectures/' + l.id, back: '/lectures' }); } catch (e) { star = ''; }
  return `<div class="lec-wrap">${star}<a class="lecture-card" href="/lectures/${l.id}" data-search="${esc(`${l.title} ${l.teacher_name || ''} ${l.chapter_ar || ''} ${l.subject_name || ''}`.toLowerCase())}">
    <div class="thumb">
      ${thumb}
      <span class="lec-num">${num}</span>
      ${l.duration_sec ? `<span class="thumb__time">${fmtDuration(l.duration_sec)}</span>` : ''}
      ${l.completed ? `<span class="thumb__done">${icon('check')}</span>` : ''}
      <span class="thumb__play">${icon('play')}</span>
    </div>
    <div class="lecture-card__body">
      <h3>${esc(l.title)}</h3>
      <p>${l.duration_sec ? fmtDuration(l.duration_sec) : L(lang, 'المدة مش محددة', 'Length not set')}${l.teacher_name ? ` · ${esc(l.teacher_name)}` : ''}</p>
      ${l.pct ? progressBar(l.pct) : ''}
    </div>
  </a>${adminTools}</div>`;
}

function lecturesIndex(ctx, data) {
  const { lang } = ctx;
  const q = data.q || '';
  const chapterId = data.chapterId || 0;
  const sub = data.subject ? `subject=${esc(data.subject.slug)}` : '';
  const termLink = (t) => `/lectures?${[sub, t ? 'term=' + t : ''].filter(Boolean).join('&')}`;
  const groups = groupBySubject(ctx, data.lectures);
  const filtering = Boolean(q || chapterId || data.term || data.teacherId);

  const filters = `<div class="chips">
    <a class="chip ${!data.subject ? 'is-active' : ''}" href="/lectures${data.term ? '?term=' + data.term : ''}">${L(lang, 'كل المواد', 'All subjects')}</a>
    ${data.subjects.map((s) => `<a class="chip ${data.subject && data.subject.slug === s.slug ? 'is-active' : ''}" href="/lectures?subject=${esc(s.slug)}${data.term ? '&term=' + data.term : ''}">${esc(subjectName(s, lang))}</a>`).join('')}
  </div>
  <div class="term-tabs" role="tablist">
    <a class="term-tab ${!data.term ? 'is-active' : ''}" href="${termLink('')}">${L(lang, 'الترمين', 'Both terms')}</a>
    <a class="term-tab ${data.term === 'term1' ? 'is-active' : ''}" href="${termLink('term1')}">${L(lang, 'الترم الأول', 'Term 1')}<span>${(data.termCounts && data.termCounts.term1) || 0}</span></a>
    <a class="term-tab ${data.term === 'term2' ? 'is-active' : ''}" href="${termLink('term2')}">${L(lang, 'الترم الثاني', 'Term 2')}<span>${(data.termCounts && data.termCounts.term2) || 0}</span></a>
  </div>`;

  /* an empty chapter that repeats a chapter name which does have lectures is dropped */
  const chapterList = (() => {
    const rows = (data.chapters || []);
    const withLectures = new Set(rows.filter((c) => c.lecture_count > 0).map((c) => c.name_ar));
    const seen = new Set();
    return rows.filter((c) => {
      if (!c.lecture_count && withLectures.has(c.name_ar)) return false;
      const key = c.name_ar + ':' + (c.lecture_count > 0 ? '1' : '0');
      if (seen.has(key) && !c.lecture_count) return false;
      seen.add(key);
      return true;
    });
  })();

  const nameCount = {};
  chapterList.forEach((c) => { nameCount[c.name_ar] = (nameCount[c.name_ar] || 0) + 1; });
  const chapterOptions = chapterList.map((c) => {
    const who = nameCount[c.name_ar] > 1 && c.teacher_names ? ` — ${c.teacher_names}` : '';
    const label = `${c.subject_ar ? c.subject_ar + ' · ' : ''}${c.name_ar}${who}${c.lecture_count ? ` (${c.lecture_count})` : ''}`;
    return `<option value="${c.id}" ${chapterId === c.id ? 'selected' : ''}>${esc(label)}</option>`;
  }).join('');

  const chapterLink = (id) => {
    const parts = [];
    if (data.subject) parts.push('subject=' + encodeURIComponent(data.subject.slug));
    if (data.teacherId) parts.push('teacher=' + data.teacherId);
    if (data.term) parts.push('term=' + data.term);
    if (q) parts.push('q=' + encodeURIComponent(q));
    if (id) parts.push('chapter=' + id);
    return '/lectures' + (parts.length ? '?' + parts.join('&') : '');
  };

  const tools = `<form class="lec-tools" method="get" action="/lectures" role="search">
    ${data.subject ? `<input type="hidden" name="subject" value="${esc(data.subject.slug)}">` : ''}
    <label class="lec-tools__q">
      ${icon('search')}
      <input class="input" type="search" name="q" value="${esc(q)}" placeholder="${L(lang, 'ابحث باسم المحاضرة أو المدرس…', 'Search by lecture or teacher…')}" aria-label="${L(lang, 'بحث', 'Search')}">
    </label>
    <select class="input" name="teacher" aria-label="${L(lang, 'المدرس', 'Teacher')}">
      <option value="">${L(lang, 'كل المدرسين', 'All teachers')}</option>
      ${(data.teachers || []).map((t) => `<option value="${t.id}" ${Number(data.teacherId) === t.id ? 'selected' : ''}>${esc(t.name)}${t.lecture_count ? ` (${t.lecture_count})` : ''}</option>`).join('')}
    </select>
    <select class="input" name="chapter" aria-label="${L(lang, 'الفصل', 'Chapter')}">
      <option value="">${L(lang, 'كل الفصول', 'All chapters')}</option>
      ${chapterOptions}
    </select>
    <select class="input" name="term" aria-label="${L(lang, 'الترم', 'Term')}">
      <option value="">${L(lang, 'الترمين', 'Both terms')}</option>
      <option value="term1" ${data.term === 'term1' ? 'selected' : ''}>${L(lang, 'الترم الأول', 'Term 1')}</option>
      <option value="term2" ${data.term === 'term2' ? 'selected' : ''}>${L(lang, 'الترم الثاني', 'Term 2')}</option>
    </select>
    <button class="btn btn--primary" type="submit">${L(lang, 'بحث', 'Search')}</button>
    ${filtering ? `<a class="btn btn--ghost" href="/lectures${sub ? '?' + sub : ''}">${L(lang, 'مسح الفلتر', 'Clear filters')}</a>` : ''}
  </form>`;

  const chapterChips = chapterList.length ? `<div class="chips chips--tight lec-chapters">
    <a class="chip ${!chapterId ? 'is-active' : ''}" href="${chapterLink(0)}">${L(lang, 'كل الفصول', 'All chapters')}</a>
    ${chapterList.map((c) => `<a class="chip ${chapterId === c.id ? 'is-active' : ''} ${c.lecture_count ? '' : 'chip--empty'}" href="${chapterLink(c.id)}">${esc(c.name_ar)} <span class="chip__n">${c.lecture_count || L(lang, 'فاضي', 'empty')}</span></a>`).join('')}
  </div>` : '';

  const sections = groups.map((g) => `
    <section class="subj-block">
      <div class="subj-block__head">
        <h2><span class="subj-dot" style="--b:${esc(g.color)}"></span>${esc(g.name)}</h2>
        <span class="tiny">${g.count} ${L(lang, 'محاضرة', 'lectures')}</span>
      </div>
      ${g.teachers.map((t) => `
        <section class="teacher-block" id="teacher-${t.id}">
          <div class="teacher-block__head">
            ${t.photo
              ? `<img class="teacher-block__photo" src="/uploads/images/${esc(t.photo)}" alt="${esc(t.name)}" loading="lazy">`
              : t.avatar
                ? `<img class="teacher-block__photo teacher-block__photo--round" src="${esc(t.avatar)}" alt="${esc(t.name)}" loading="lazy" width="56" height="56" referrerpolicy="no-referrer">`
                : `<span class="avatar avatar--lg" style="--av:${esc(g.color)}">${esc(t.name.charAt(0))}</span>`}
            <div class="teacher-block__meta">
              <h3>${t.top ? '<span class="tier-star" aria-hidden="true">⭐</span> ' : ''}${esc(t.name)}${t.top ? ` <span class="tier-badge">${L(lang, 'الأفضل', 'Top')}</span>` : ''}</h3>
              <small>${t.count} ${L(lang, 'محاضرة', 'lectures')} · ${t.chapters.length} ${L(lang, 'فصل', 'chapters')}</small>
            </div>
            ${t.booklet ? `<a class="btn btn--sm teacher-block__bk" href="${esc(t.booklet)}" target="_blank" rel="noopener">${icon('pdf')}${L(lang, 'الملزمة', 'Booklet')}</a>` : ''}
            ${t.channel ? `<a class="btn btn--ghost btn--sm teacher-block__ch" href="${esc(t.channel)}" target="_blank" rel="noopener">${icon('external')}${L(lang, 'قناته', 'Channel')}</a>` : ''}
          </div>
          ${t.chapters.map((c) => `
            <section class="chapter">
              <div class="chapter__head">
                <h4>${esc(chapterTitle(c, g.name))}</h4>
                <span class="tiny chapter__count">${c.lectures.length} ${L(lang, 'محاضرة', 'lectures')}</span>
              </div>
              <div class="grid grid--3">${c.lectures.map((l, i) => chapterCard(ctx, l, i + 1)).join('')}</div>
            </section>`).join('')}
        </section>`).join('')}
    </section>`).join('');

  const activeChapter = (data.chapters || []).find((c) => c.id === chapterId);
  const empty = filtering
    ? `<div class="card"><div class="empty">${icon('search')}<p>${activeChapter
        ? L(lang, `مفيش محاضرات في «${activeChapter.name_ar}» لسه.`, `No lectures in “${activeChapter.name_ar}” yet.`)
        : L(lang, 'مفيش محاضرات مطابقة للفلتر ده.', 'No lectures match these filters.')}</p><a class="btn btn--ghost btn--sm" href="${chapterLink(0)}">${L(lang, 'شيل الفلتر', 'Clear filters')}</a></div></div>`
    : `<div class="card"><div class="empty">${icon('video')}<p>${L(lang, 'لسه مفيش محاضرات منشورة هنا.', 'No published lectures here yet.')}</p><small>${ctx.user.role === 'admin' ? L(lang, 'ضيف المادة والفصل وأول محاضرة من لوحة المشرف.', 'Add the subject, the chapter and the first lecture from the admin panel.') : L(lang, 'المشرف لسه بيضيف المحاضرات.', 'The admin is still adding lectures.')}</small></div></div>`;

  const body = `
  ${pageHead(ctx, L(lang, 'المحاضرات', 'Lectures'), L(lang, 'مرتبة بالمادة ثم الفصل. كل محاضرة بتتفرّج عليها جوه الموقع من يوتيوب، والموقع بيحفظ لك آخر نقطة وصلت لها.', 'Ordered by subject then chapter. Every lecture plays inside the site from YouTube, and it remembers where you stopped.'), ctx.user.role === 'admin' ? `<a class="btn btn--primary" href="/admin/lectures">${icon('plus')}${L(lang, 'إضافة محاضرة', 'Add lecture')}</a>` : '')}
  ${filters}
  ${tools}
  ${chapterChips}
  ${sections || empty}
  ${require('./inquiries').inquiryForm(ctx, { subjectId: data.subject ? data.subject.id : '', page: '/lectures' })}
  ${data.teachers && data.teachers.length ? `
  <section class="card">
    <div class="card__head"><h3>${L(lang, 'المدرسون وقنواتهم', 'Teachers and their channels')}</h3><span class="badge badge--muted">${data.teachers.length}</span></div>
    <div class="teacher-grid">
      ${data.teachers.map((t) => {
        const photo = t.image_path ? String(t.image_path).split('/').pop() : '';
        const term = t.term === 'term2' ? L(lang, 'الترم الثاني', 'Term 2') : L(lang, 'الترم الأول', 'Term 1');
        return `<article class="teacher">
          <div class="teacher__top">
            ${photo ? `<img class="teacher__photo" src="/uploads/images/${esc(photo)}" alt="${esc(t.name)}" loading="lazy">` : `<span class="avatar" style="--av:${esc(t.subject_color || '#2f6bff')}">${esc(t.name.charAt(0))}</span>`}
            <div class="teacher__meta">
              <strong>${esc(t.name)}</strong>
              <small>${esc(L(lang, t.subject_ar || '—', t.subject_en || t.subject_ar || '—'))} · ${term}</small>
            </div>
          </div>
          <div class="teacher__foot">
            <span class="tiny">${t.lecture_count} ${L(lang, 'محاضرة', 'lectures')}</span>
            ${t.channel_url ? `<a class="btn btn--ghost btn--sm" href="${esc(t.channel_url)}" target="_blank" rel="noopener">${L(lang, 'قناته', 'His channel')}</a>` : ''}
          </div>
        </article>`;
      }).join('')}
    </div>
    <p class="hint">${L(lang, 'القنوات دي بيضيفها المشرف من لوحة التحكم — مفيش مدرس مضاف من عندنا.', 'The admin adds these channels from the admin panel — no teacher is added on our side.')}</p>
  </section>` : ''}
  <p class="hint">${L(lang, 'الفيديوهات بتتشغّل بـ embed من يوتيوب على قناة صاحبها — مش بننزّلها ولا بنرفعها على السيرفر.', 'Videos are embedded from YouTube on their owner’s channel — nothing is downloaded or re-uploaded to our server.')}</p>`;
  return layout(ctx, { title: L(lang, 'المحاضرات', 'Lectures'), active: 'lectures', body, scripts: `<script src="/static/js/lectures.js?v=1" defer></script>` });
}

function lecturePage(ctx, data) {
  const { lang } = ctx;
  const { lecture, subject, lesson, teacher, files, notes, next, prev, state, related } = data;
  const isYouTube = Boolean(lecture.youtube_id);
  const pos = state ? Number(state.position_sec) || 0 : 0;
  const dur = Number(lecture.duration_sec) || 0;
  const pct = dur ? Math.min(100, (pos / dur) * 100) : 0;

  const noteItems = notes.length ? notes.map((n) => `
    <div class="note-item" data-note="${n.id}">
      <button class="note-item__time" data-seek="${Number(n.at_sec)}">${fmtDuration(n.at_sec)}</button>
      <p>${esc(n.body)}</p>
      <button class="iconbtn iconbtn--sm" data-note-delete="${n.id}" title="${L(lang, 'حذف', 'Delete')}">${icon('trash')}</button>
    </div>`).join('') : `<p class="empty-inline">${L(lang, 'مفيش ملاحظات لسه. اكتب ملاحظة وهيتربط وقتها بالفيديو.', 'No notes yet. A note you write is pinned to the video time.')}</p>`;

  const mm = subject ? mmTree.findLesson(subject.slug, lecture.title) : null;
  const body = `
  <nav class="crumbs"><a href="/lectures">${L(lang, 'المحاضرات', 'Lectures')}</a>${icon('arrow')}${subject ? `<a href="/library/s/${esc(subject.slug)}">${esc(subjectName(subject, lang))}</a>${icon('arrow')}` : ''}<span>${esc(lecture.title)}</span></nav>
  ${mm ? `<div class="mm-lecture-link"><a class="btn btn--sm" href="/mindmaps/${esc(mm.key)}?lesson=${esc(mm.lessonId)}">${L(lang, 'خريطة الدرس', 'Lesson mind map')}</a></div>` : ''}

  <div class="watch">
    <section class="watch__main">
      <div class="player" id="player"
           data-kind="${isYouTube ? 'youtube' : 'file'}"
           ${isYouTube ? `data-yt="${esc(lecture.youtube_id)}"` : `data-src="/media/lecture/${lecture.id}"`}
           data-lecture="${lecture.id}"
           data-position="${pos}"
           data-duration="${dur}">
        <div class="player__stage" id="stage">
          ${isYouTube
            ? `<div class="player__embed" id="ytHost"><img class="yt-poster" alt="" src="https://i.ytimg.com/vi/${esc(lecture.youtube_id)}/maxresdefault.jpg" onload="var s=document.getElementById('ytSkel'); if(s) s.remove();" onerror="this.onerror=null;this.src='https://i.ytimg.com/vi/${esc(lecture.youtube_id)}/hqdefault.jpg'; var s=document.getElementById('ytSkel'); if(s) s.remove();"><div class="yt-skel" id="ytSkel"></div></div>`
            : `<video id="video" class="player__video" controls playsinline preload="metadata"></video>`}
          <div class="player__spinner" id="spinner" hidden></div>
          <div class="player__fail" id="ytFail" hidden>
            ${icon('video')}
            <p><strong>${L(lang, 'الفيديو مش شغال جوه الموقع.', 'This video will not play inside the site.')}</strong></p>
            <small id="ytFailWhy">${L(lang, 'جرّب تفتحه على يوتيوب.', 'Try opening it on YouTube.')}</small>
            ${isYouTube ? `<a class="btn btn--primary btn--sm" href="https://www.youtube.com/watch?v=${esc(lecture.youtube_id)}" target="_blank" rel="noopener">${icon('external')}${L(lang, 'افتحها على يوتيوب', 'Open on YouTube')}</a>` : ''}
            ${lecture.exam_url ? `<a class="btn btn--sm" href="${esc(lecture.exam_url)}">${icon('exam')}${L(lang, 'امتحان المحاضرة', 'Lecture exam')} — ${lecture.exam_questions} ${L(lang, 'سؤال', 'questions')}</a>` : ''}
          </div>
        </div>
      </div>
      <p class="player-meta">
        <span class="player-meta__t">${esc(lecture.title)}</span>
        <span class="player-meta__dot">·</span><span>${esc(teacher ? teacher.name : L(lang, 'بدون مدرس', 'No teacher'))}</span>
        <span class="player-meta__dot">·</span><span>${fmtDuration(dur)}</span>
        ${isYouTube ? `<button class="player-meta__resume" id="resumeBtn" type="button" hidden>${icon('play')}${L(lang, 'استكمال من آخر نقطة', 'Resume where you stopped')}</button>` : ''}
      </p>

      <div class="watch__info">
        <div class="watch__head">
          <h1>${esc(lecture.title)}</h1>
          <div class="watch__badges">
            ${subject ? `<span class="badge" style="--b:${esc(subject.color)}">${esc(subjectName(subject, lang))}</span>` : ''}
            ${lesson ? `<span class="badge badge--muted">${esc(lang === 'en' ? lesson.name_en : lesson.name_ar)}</span>` : ''}
            ${teacher ? `<span class="badge badge--muted">${esc(teacher.name)}</span>` : ''}
            <span class="badge badge--muted">${icon('clock')}${fmtDuration(dur)}</span>
            <span class="badge badge--muted">${fmtDate(lecture.created_at, lang)}</span>
          </div>
        </div>
        <div class="watch__actions">
          <button class="btn btn--ghost" id="favBtn" data-fav="${state && state.favorite ? 1 : 0}">${icon('star')}<span id="favLabel">${state && state.favorite ? L(lang, 'في المفضلة', 'In favourites') : L(lang, 'أضف للمفضلة', 'Add to favourites')}</span></button>
          <button class="btn btn--ghost" id="doneBtn" data-done="${state && state.completed ? 1 : 0}">${icon('check')}<span id="doneLabel">${state && state.completed ? L(lang, 'مكتملة', 'Completed') : L(lang, 'علّمها كمكتملة', 'Mark complete')}</span></button>
          ${prev ? `<a class="btn btn--ghost" href="/lectures/${prev.id}">${icon('arrow', 'flip')}${L(lang, 'السابقة', 'Previous')}</a>` : ''}
          ${next ? `<a class="btn btn--ghost" href="/lectures/${next.id}">${L(lang, 'التالية', 'Next')}${icon('arrow')}</a>` : ''}
        </div>
        ${lecture.youtube_id ? `<p class="orig-link"><a href="https://www.youtube.com/watch?v=${esc(lecture.youtube_id)}" target="_blank" rel="noopener">${L(lang, 'الفيديو الأصلي على يوتيوب', 'The original video on YouTube')}${icon('external')}</a></p>` : ''}
        ${lecture.description ? `<div class="watch__desc">${esc(lecture.description).replace(/\n/g, '<br>')}</div>` : ''}
        ${require('./inquiries').inquiryForm(ctx, { lectureId: lecture.id, subjectId: lecture.subject_id || '', page: '/lectures/' + lecture.id })}
        ${files.length ? `<div class="watch__files">
          <h3>${L(lang, 'ملزمة المحاضرة', 'Lecture booklet')}</h3>
          ${files.map((f) => `<a class="file-chip" href="/library/f/${f.id}" target="_blank" rel="noopener">${icon(kindIcon(f.kind))}<span>${esc(lang === 'en' ? (f.title_en || f.title_ar) : f.title_ar)}</span>${icon('external')}</a>`).join('')}
          <p class="hint">${L(lang, 'الملزمة بتفتح في صفحة لوحدها، مش جنب الفيديو.', 'The booklet opens on its own page, not beside the video.')}</p>
        </div>` : ''}
      </div>
    </section>

    <aside class="watch__side">
      <section class="card">
        <div class="card__head"><h3>${L(lang, 'ملاحظاتي', 'My notes')}</h3><span class="tiny" id="noteCount">${notes.length}</span></div>
        <form class="note-form" id="noteForm">
          <textarea class="input input--area" id="noteBody" rows="2" maxlength="600" placeholder="${L(lang, 'اكتب ملاحظة على اللحظة دي…', 'Write a note at this moment…')}" required></textarea>
          <div class="note-form__row">
            <span class="tiny">${L(lang, 'الوقت:', 'At:')} <b id="noteTime">0:00</b></span>
            <button class="btn btn--sm btn--primary" type="submit">${L(lang, 'إضافة', 'Add')}</button>
          </div>
        </form>
        <div class="notes" id="notes">${noteItems}</div>
      </section>
      ${related.length ? `<section class="card">
        <div class="card__head"><h3>${L(lang, 'محاضرات تانية', 'More lectures')}</h3></div>
        <div class="list">${related.map((l) => `<a class="list__item" href="/lectures/${l.id}"><span class="list__ic">${icon('play')}</span><span class="list__text"><strong>${esc(l.title)}</strong><small>${esc(l.subject_name || '')} · ${fmtDuration(l.duration_sec)}</small></span></a>`).join('')}</div>
      </section>` : ''}
    </aside>
  </div>`;
  return layout(ctx, { title: lecture.title, active: 'lectures', body, scripts: `<script src="/static/js/player.js?v=9" defer></script>` });
}

module.exports = { lecturesIndex, lecturePage };
