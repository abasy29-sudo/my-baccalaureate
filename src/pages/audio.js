'use strict';
const { config } = require('../config');
const { SURAHS, surahUrl, missingList, listReciters, getReciter, listTracks, listAnthems, reciterPhoto, anthemCover, initial } = require('../audio');
const { esc, L, icon, layout, pageHead, badge } = require('../views');

const FOCUS = [
  { id: 'rain', ar: 'مطر', en: 'Rain' },
  { id: 'sea', ar: 'بحر وأمواج', en: 'Sea' },
  { id: 'fire', ar: 'نار', en: 'Fire' },
  { id: 'wind', ar: 'ريح', en: 'Wind' },
  { id: 'forest', ar: 'غابة', en: 'Forest' },
  { id: 'birds', ar: 'عصافير', en: 'Birds' },
  { id: 'white', ar: 'ضوضاء بيضاء', en: 'White noise' },
];

function audioPage(ctx, opts) {
  const { lang } = ctx;
  const anthems = listAnthems();
  const reciters = listReciters();
  const reciter = getReciter(opts.reciter) || { slug: '', name_ar: '—', name_en: '—', style_ar: '', style_en: '', base_url: '', missing: '' };
  const active = reciter.slug;

  const chips = reciters.map((r) => {
    const photo = reciterPhoto(r);
    const face = photo
      ? `<img class="chip__photo" src="${esc(photo)}" alt="" width="28" height="28" loading="lazy" decoding="async">`
      : `<span class="chip__avatar" aria-hidden="true">${esc(initial(L(lang, r.name_ar, r.name_en || r.name_ar)))}</span>`;
    return `
    <a class="chip ${r.slug === active ? 'is-active' : ''}" href="/audio/${esc(r.slug)}">
      ${face}${esc(L(lang, r.name_ar, r.name_en || r.name_ar))}
      <small>${esc(L(lang, r.style_ar, r.style_en || r.style_ar))}</small>
    </a>`;
  }).join('');

  const missing = missingList(reciter);
  const fullQuran = String(reciter.base_url || '').trim() ? SURAHS.map((name, i) => {
    const n = i + 1;
    if (missing.indexOf(n) !== -1) {
      return `<button class="surah is-off" type="button" disabled title="${L(lang, 'مش متاحة عند القارئ ده', 'Not available for this reciter')}">
      <span class="surah__n">${n}</span><span class="surah__name">${esc(name)}</span></button>`;
    }
    return `<button class="surah" type="button" data-surah="${n}" data-name="${esc(name)}" data-url="${esc(surahUrl(reciter, n))}">
      <span class="surah__n">${n}</span><span class="surah__name">${esc(name)}</span></button>`;
  }).join('') : '';
  const extra = listTracks(reciter.id).map((t, i) => `
    <button class="surah surah--extra" type="button" data-surah="-${t.id}" data-name="${esc(L(lang, t.title_ar, t.title_en || t.title_ar))}" data-url="${esc(t.url)}">
      <span class="surah__n">${i + 1}</span><span class="surah__name">${esc(L(lang, t.title_ar, t.title_en || t.title_ar))}</span></button>`).join('');
  const surahs = fullQuran + extra;

  const focus = FOCUS.map((f) => `
    <button class="focus" type="button" data-focus="${f.id}">
      <img class="focus__art" src="/static/img/focus/${f.id}.svg" alt="" width="240" height="160" loading="lazy" decoding="async">
      <span class="focus__label">${esc(L(lang, f.ar, f.en))}</span>
      <span class="focus__state" data-state="${f.id}"></span>
    </button>`).join('');

  const reciterPhotoUrl = reciterPhoto(reciter);
  const reciterName = L(lang, reciter.name_ar, reciter.name_en || reciter.name_ar);
  const reciterFace = reciterPhotoUrl
    ? `<img class="reciter-head__photo" src="${esc(reciterPhotoUrl)}" alt="${esc(reciterName)}" width="112" height="112" loading="lazy" decoding="async">`
    : `<span class="reciter-head__card" aria-hidden="true"><b>${esc(initial(reciterName))}</b></span>`;

  const body = `
  ${pageHead(ctx, L(lang, 'المكتبة الصوتية', 'Audio library'), L(lang, 'تلاوات تتذاع من سيرفراتها الأصلية، وأصوات تركيز بتتولّد في المتصفح نفسه — مفيش أي ملف صوتي محفوظ على سيرفر الموقع.', 'Recitations streamed from their original servers, and focus sounds generated in your own browser — no audio files are stored on this server.'))}

  <div class="audio-tabs" role="tablist">
    <button class="audio-tab is-active" type="button" data-tab="quran" role="tab">${icon('audio')} ${L(lang, 'القرآن الكريم', 'Quran')}</button>
    <button class="audio-tab" type="button" data-tab="nasheed" role="tab">${icon('star')} ${L(lang, 'أناشيد', 'Nasheeds')}</button>
    <button class="audio-tab" type="button" data-tab="focus" role="tab">${icon('spark')} ${L(lang, 'أصوات التركيز', 'Focus sounds')}</button>
  </div>

  <section class="audio-panel is-active" id="panel-quran">
    <div class="card">
      <div class="reciter-head">
        ${reciterFace}
        <div class="reciter-head__meta">
          <strong>${esc(reciterName)}</strong>
          <small>${esc(L(lang, reciter.style_ar, reciter.style_en || reciter.style_ar))}</small>
          <span class="reciter-head__count">${SURAHS.length} ${L(lang, 'سورة', 'surahs')}</span>
        </div>
      </div>
      <div class="card__head"><h3>${L(lang, 'القرّاء', 'Reciters')}</h3><span class="badge badge--muted">${reciters.length}</span></div>
      <div class="chips">${chips}</div>
      <p class="hint">${L(lang, 'التلاوات من MP3Quran وتُبَث من سيرفراتهم مباشرة، مش من سيرفر الموقع.', 'Recitations come from MP3Quran and stream from their servers, not from this site.')}</p>
      <p class="hint hint--tiny">${L(lang, 'صور القرّاء صور حقيقية، محفوظة عندنا بحجم صغير: المينشاوي والمعيقلي والعفاسي من ويكيميديا كومنز برخص المشاع الإبداعي (المينشاوي: ملكية عامة، المعيقلي: CC BY-SA 3.0 — هيثم الدخين، العفاسي: CC BY-SA 4.0)، وياسر الدوسري وإسلام صبحي الصور بتاعتهم جت من صاحب الموقع نفسه. القارئ اللي مفيش له صورة متاحة بيظهر بكارت باسمه بدل صورة مش بتاعته.', 'Reciter photos are real pictures, stored here as small files: Al-Minshawi, Al-Muaiqly and Alafasy from Wikimedia Commons under free licences (public domain, CC BY-SA 3.0 — Haitham Al-Dukhayn, CC BY-SA 4.0), and Yasser al-Dosari and Islam Sobhi from the site owner himself. A reciter with no available photo gets a name card instead of a photo that is not theirs.')}</p>
      ${!reciters.length ? `<p class="hint">${L(lang, 'مفيش قرّاء مضافين لسه. المشرف بيضيفهم من لوحة التحكم.', 'No reciters yet. The admin adds them from the admin panel.')}</p>` : ''}
    </div>

    <div class="card">
      <div class="card__head">
        <h3>${L(lang, 'السور', 'Surahs')} — ${esc(L(lang, reciter.name_ar, reciter.name_en || reciter.name_ar))}</h3>
        <input class="input input--search" id="surahSearch" type="search" placeholder="${L(lang, 'دوّر على سورة…', 'Find a surah…')}" aria-label="${L(lang, 'بحث في السور', 'Search surahs')}">
      </div>
      <div class="surah-grid" id="surahGrid" data-reciter="${esc(reciter.slug)}" data-server="${esc(reciter.base_url)}" data-reciter-name="${esc(L(lang, reciter.name_ar, reciter.name_en || reciter.name_ar))}">${surahs}</div>
      <p class="hint" id="surahEmpty" hidden>${L(lang, 'مفيش سورة بالاسم ده.', 'No surah matches that name.')}</p>
    </div>
  </section>


  <section class="audio-panel" id="panel-nasheed" hidden>
    <div class="card">
      <div class="card__head"><h3>${L(lang, 'أناشيد للمذاكرة', 'Nasheeds for studying')}</h3><span class="badge badge--muted">${anthems.length}</span></div>
      <div class="anthem-player" id="anthemPlayer" hidden>
        <div class="anthem-player__head">
          <span class="anthem-player__kicker">${L(lang, 'بيتذاع جوه الصفحة', 'Playing in this page')}</span>
          <strong id="anthemTitle"></strong>
          <button class="iconbtn" type="button" id="anthemClose" aria-label="${L(lang, 'إغلاق', 'Close')}">${icon('close')}</button>
        </div>
        <div class="anthem-controls">
          <button class="iconbtn anthem-btn" type="button" id="anthemPrev" aria-label="${L(lang, 'اللي قبله', 'Previous')}">${icon('back')}</button>
          <button class="iconbtn anthem-btn anthem-btn--main" type="button" id="anthemToggle" aria-label="${L(lang, 'تشغيل', 'Play')}">${icon('play')}</button>
          <button class="iconbtn anthem-btn" type="button" id="anthemNext" aria-label="${L(lang, 'اللي بعده', 'Next')}">${icon('next')}</button>
          <span class="anthem-time" id="anthemTime">0:00</span>
          <input class="anthem-seek" id="anthemSeek" type="range" min="0" max="1000" step="1" value="0" aria-label="${L(lang, 'موضع التشغيل', 'Seek')}">
          <span class="anthem-time" id="anthemDur">0:00</span>
          <span class="anthem-vol-icon" aria-hidden="true">${icon('audio')}</span>
          <input class="anthem-vol" id="anthemVol" type="range" min="0" max="100" step="1" value="100" aria-label="${L(lang, 'الصوت', 'Volume')}">
        </div>
        <div class="anthem-host" id="anthemHost" aria-hidden="true"></div>
      </div>
      <p class="page-sub">${L(lang, 'الأناشيد دي بتتذاع كاملة من قنوات أصحابها الرسمية على يوتيوب، جوه الصفحة من غير ما تظهر صورة ولا تفتح تاب جديد. مفيش أي ملف محفوظ عندنا، والحقوق لأصحابها.', 'These play in full from the artists official YouTube uploads, inside this page with no picture and no new tab. Nothing is stored on this site and the rights stay with the artists.')}</p>
      <p class="hint">${L(lang, 'لو الإعلان اللي بيجي قبل الأنشودة ضايقك، اضغط تشغيل تاني بعد شوية — مشغل يوتيوب هو اللي بيحطّه مش احنا.', 'If an ad plays before a track, press play again in a moment — YouTube puts that there, not us.')}</p>

      <div class="nasheed-grid">
        ${anthems.length ? anthems.map((n, i) => `
        <article class="nasheed" data-yt="${esc(n.youtube_id)}" data-audio="${esc(n.audio_url || '')}" data-title="${esc(L(lang, n.title_ar, n.title_en || n.title_ar))}">
          ${anthemCover(n)
            ? `<div class="nasheed__cover"><img src="${esc(anthemCover(n))}" alt="${esc(L(lang, n.title_ar, n.title_en || n.title_ar))}" width="480" height="270" loading="lazy" decoding="async"></div>`
            : `<div class="nasheed__cover nasheed__cover--card"><span>${esc(L(lang, n.artist_ar, n.artist_en || n.artist_ar))}</span><b>${esc(L(lang, n.title_ar, n.title_en || n.title_ar))}</b></div>`}
          <div class="nasheed__body">
            <strong>${esc(L(lang, n.title_ar, n.title_en || n.title_ar))}</strong>
            <small>${esc(L(lang, n.artist_ar, n.artist_en || n.artist_ar))}</small>
          </div>
          <button class="btn btn--ghost btn--sm nasheed__play" type="button" data-index="${i}">${icon('play')} ${L(lang, 'تشغيل', 'Play')}</button>
        </article>`).join('') : `<p class="empty-inline">${L(lang, 'مفيش أناشيد مضافين لسه.', 'No anthems yet.')}</p>`}
      </div>
    </div>
  </section>

  <section class="audio-panel" id="panel-focus" hidden>
    <div class="card">
      <div class="card__head"><h3>${L(lang, 'أصوات التركيز', 'Focus sounds')}</h3></div>
      <p class="page-sub">${L(lang, 'أصوات بتتولّد في المتصفح لحظيًا — بتفضل شغالة وانت بتتنقل في الموقع، ومعاها مؤقت نوم.', 'Sounds generated live in your browser — they keep playing as you move around the site, with a sleep timer.')}</p>
      <div class="focus-grid">${focus}</div>
      <div class="focus-controls">
        <label class="field field--inline"><span>${L(lang, 'الصوت', 'Volume')}</span>
          <input class="input" id="focusVol" type="range" min="0" max="1" step="0.01" value="0.5"></label>
        <label class="field field--inline"><span>${L(lang, 'مؤقت النوم', 'Sleep timer')}</span>
          <select class="input" id="sleepSel">
            <option value="0">${L(lang, 'بدون', 'Off')}</option>
            <option value="15">15 ${L(lang, 'دقيقة', 'min')}</option>
            <option value="30">30 ${L(lang, 'دقيقة', 'min')}</option>
            <option value="45">45 ${L(lang, 'دقيقة', 'min')}</option>
            <option value="60">60 ${L(lang, 'دقيقة', 'min')}</option>
          </select></label>
        <span class="sleep-left" id="sleepLeft"></span>
      </div>
    </div>
  </section>

  <div class="player-bar" id="playerBar" hidden>
    <div class="player-bar__now">
      <span class="player-bar__kicker" id="pbKicker">${L(lang, 'بيتذاع دلوقتي', 'Now playing')}</span>
      <strong id="pbTitle">—</strong>
    </div>
    <div class="player-bar__ctrls">
      <button class="iconbtn" type="button" id="pbPrev" aria-label="${L(lang, 'السابق', 'Previous')}">${icon('back')}</button>
      <button class="pbtn pbtn--main" type="button" id="pbPlay" aria-label="${L(lang, 'تشغيل', 'Play')}">${icon('play')}</button>
      <button class="iconbtn" type="button" id="pbNext" aria-label="${L(lang, 'التالي', 'Next')}">${icon('next')}</button>
      <span class="player-bar__time" id="pbTime">0:00</span>
      <input class="player-bar__seek" id="pbSeek" type="range" min="0" max="1000" value="0" aria-label="${L(lang, 'موضع التشغيل', 'Seek')}">
      <button class="iconbtn" type="button" id="pbClose" aria-label="${L(lang, 'إغلاق المشغل', 'Close player')}">${icon('close')}</button>
    </div>
    <audio id="pbAudio" preload="none" crossorigin="anonymous"></audio>
  </div>`;

  return layout(ctx, {
    title: L(lang, 'المكتبة الصوتية', 'Audio library'),
    active: 'audio',
    body,
    scripts: `<script src="/static/js/audio.js?v=${config.assetVersion}" defer></script>`,
  });
}

module.exports = { audioPage, FOCUS };
