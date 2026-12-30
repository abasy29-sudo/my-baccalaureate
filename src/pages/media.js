'use strict';
/* قسمان: بودكاست «عقلية» (حلقات المذاكرة) وتلاوات الشيخ د. أحمد العربي.
   التشغيل من يوتيوب نفسه بمشغل داخل الصفحة — مفيش ملفات صوت على السيرفر. */
const { esc, L, icon, layout, pageHead } = require('../views');
const podcast = require('../podcast-seed');
const { RECITER, SURAHS } = require('../quran-seed');

const thumb = (yt) => `https://i.ytimg.com/vi/${esc(yt)}/hqdefault.jpg`;

/* كارت بيفتح مشغل يوتيوب في نفس المكان أول ما تدوس */
function mediaCard(ctx, { yt, title, sub, meta }) {
  const { lang } = ctx;
  return `<article class="mcard" data-yt="${esc(yt)}" data-title="${esc(title)}">
  <button class="mcard__play" type="button" aria-label="${L(lang, 'شغّل', 'Play')} ${esc(title)}">
    <img class="mcard__img" src="${thumb(yt)}" alt="${esc(title)}" loading="lazy" width="480" height="360">
    <span class="mcard__btn">${icon('play')}</span>
  </button>
  <div class="mcard__body">
    <h3 class="mcard__title">${esc(title)}</h3>
    ${sub ? `<p class="mcard__sub">${esc(sub)}</p>` : ''}
    ${meta ? `<p class="mcard__meta">${esc(meta)}</p>` : ''}
  </div>
</article>`;
}

const PLAYER_JS = `<script>
(function () {
  document.querySelectorAll('.mcard__play').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var card = btn.closest('.mcard');
      var id = card && card.getAttribute('data-yt');
      if (!id) return;
      var frame = document.createElement('iframe');
      frame.className = 'mcard__frame';
      frame.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0';
      frame.title = card.getAttribute('data-title') || '';
      frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen = true;
      frame.setAttribute('loading', 'lazy');
      card.classList.add('is-playing');
      card.insertBefore(frame, card.firstChild);
      btn.remove();
    });
  });
})();
</script>`;

function podcastPage(ctx) {
  const { lang } = ctx;
  const cats = podcast.CATEGORIES.map((c) => {
    const eps = podcast.EPISODES.filter((e) => e.cat === c.key);
    if (!eps.length) return '';
    return `<section class="msec">
      <div class="msec__head"><h2>${esc(lang === 'en' ? c.en : c.ar)}</h2><span class="tiny">${eps.length} ${L(lang, 'حلقة', 'episodes')}</span></div>
      <div class="mgrid">${eps.map((e) => mediaCard(ctx, { yt: e.yt, title: lang === 'en' ? e.en : e.ar, sub: lang === 'en' ? e.ar : e.en })).join('')}</div>
    </section>`;
  }).join('');

  const body = `
  ${pageHead(ctx, L(lang, 'بودكاست «عقلية»', 'Aqleya Podcast'), L(lang, 'حلقات عن المذاكرة والتركيز وتنظيم الوقت — من قناة «مُنعم». الحلقات اللي مش عن التحصيل مش موجودة هنا.', 'Episodes about studying, focus and time — from the Moneim channel. Non-study episodes are left out.'))}
  <div class="mnote">
    <a class="btn btn--ghost btn--sm" href="${esc(podcast.CHANNEL)}" target="_blank" rel="noopener">${icon('external')}${L(lang, 'القناة على يوتيوب', 'Channel on YouTube')}</a>
    <span class="tiny">${L(lang, 'التشغيل من يوتيوب داخل الموقع — مفيش ملفات صوت عندنا.', 'Streamed from YouTube inside the site — no audio files on our server.')}</span>
  </div>
  ${cats}
  ${PLAYER_JS}`;
  return layout(ctx, { title: L(lang, 'بودكاست عقلية', 'Aqleya Podcast'), active: 'podcast', body });
}

function quranPage(ctx) {
  const { lang } = ctx;
  const list = SURAHS.map((s) => mediaCard(ctx, {
    yt: s.yt,
    title: lang === 'en' ? s.en : s.ar,
    sub: RECITER[lang === 'en' ? 'en' : 'ar'],
    meta: L(lang, `ترتيبها في المصحف: ${s.order}`, `Mushaf order: ${s.order}`),
  })).join('');

  const body = `
  ${pageHead(ctx, L(lang, 'تلاوات الشيخ د. أحمد العربي', 'Recitations — Dr. Ahmed El-Araby'), L(lang, 'السور الكاملة المتاحة بصوته. الاستماع من يوتيوب داخل الموقع.', 'The complete surahs available in his voice, streamed from YouTube inside the site.'))}
  <div class="mnote">
    <a class="btn btn--ghost btn--sm" href="${esc(RECITER.channel)}" target="_blank" rel="noopener">${icon('external')}${L(lang, 'قناته', 'His channel')}</a>
    <span class="tiny">${L(lang, '٥ سور كاملة — الباقي لسه ما نزلش بصوته على قناته.', '5 complete surahs — the rest are not on his channel yet.')}</span>
  </div>
  <section class="msec"><div class="mgrid">${list}</div></section>
  ${PLAYER_JS}`;
  return layout(ctx, { title: L(lang, 'تلاوات', 'Recitations'), active: 'quran', body });
}

module.exports = { podcastPage, quranPage };
