'use strict';
const { config } = require('../config');
const { RECITERS, SURAHS, NASHEEDS, reciterById, surahUrl } = require('../audio');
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
  const active = opts.reciter || 'minshawi';
  const reciter = reciterById(active);

  const chips = RECITERS.map((r) => `
    <a class="chip ${r.id === active ? 'is-active' : ''}" href="/audio/${r.id}">
      <span class="chip__dot"></span>${esc(L(lang, r.nameAr, r.nameEn))}
      <small>${esc(L(lang, r.styleAr, r.styleEn))}</small>
    </a>`).join('');

  const missing = reciter.missing || [];
  const surahs = SURAHS.map((name, i) => {
    const n = i + 1;
    if (missing.indexOf(n) !== -1) {
      return `<button class="surah is-off" type="button" disabled title="${L(lang, 'مش متاحة عند القارئ ده', 'Not available for this reciter')}">
      <span class="surah__n">${n}</span><span class="surah__name">${esc(name)}</span></button>`;
    }
    return `<button class="surah" type="button" data-surah="${n}" data-name="${esc(name)}">
      <span class="surah__n">${n}</span><span class="surah__name">${esc(name)}</span></button>`;
  }).join('');

  const focus = FOCUS.map((f) => `
    <button class="focus" type="button" data-focus="${f.id}">
      <span class="focus__ic">${icon('audio')}</span>
      <span class="focus__label">${esc(L(lang, f.ar, f.en))}</span>
      <span class="focus__state" data-state="${f.id}"></span>
    </button>`).join('');

  const body = `
  ${pageHead(ctx, L(lang, 'المكتبة الصوتية', 'Audio library'), L(lang, 'تلاوات تتذاع من سيرفراتها الأصلية، وأصوات تركيز بتتولّد في المتصفح نفسه — مفيش أي ملف صوتي محفوظ على سيرفر الموقع.', 'Recitations streamed from their original servers, and focus sounds generated in your own browser — no audio files are stored on this server.'))}

  <div class="audio-tabs" role="tablist">
    <button class="audio-tab is-active" type="button" data-tab="quran" role="tab">${icon('audio')} ${L(lang, 'القرآن الكريم', 'Quran')}</button>
    <button class="audio-tab" type="button" data-tab="nasheed" role="tab">${icon('star')} ${L(lang, 'أناشيد', 'Nasheeds')}</button>
    <button class="audio-tab" type="button" data-tab="focus" role="tab">${icon('spark')} ${L(lang, 'أصوات التركيز', 'Focus sounds')}</button>
  </div>

  <section class="audio-panel is-active" id="panel-quran">
    <div class="card">
      <div class="card__head"><h3>${L(lang, 'القرّاء', 'Reciters')}</h3><span class="badge badge--muted">${RECITERS.length}</span></div>
      <div class="chips">${chips}</div>
      <p class="hint">${L(lang, 'التلاوات من MP3Quran وتُبَث من سيرفراتهم مباشرة، مش من سيرفر الموقع.', 'Recitations come from MP3Quran and stream from their servers, not from this site.')}</p>
      <p class="hint">${L(lang, 'عبد الرحمن مسعد دوّرنا عليه في مكتبات التلاوات اللي بنبث منها (MP3Quran و Quran.com و QuranicAudio) ومفيش عندهم تلاوات مرخّصة ليه، فمش مضاف هنا بدل ما نحط رابط مش مضمون الحقوق.', 'Abdulrahman Mossad is not in the recitation libraries we stream from (MP3Quran, Quran.com, QuranicAudio) with a licence we can point to, so he is not listed rather than linking to a source we cannot vouch for.')}</p>
    </div>

    <div class="card">
      <div class="card__head">
        <h3>${L(lang, 'السور', 'Surahs')} — ${esc(L(lang, reciter.nameAr, reciter.nameEn))}</h3>
        <input class="input input--search" id="surahSearch" type="search" placeholder="${L(lang, 'دوّر على سورة…', 'Find a surah…')}" aria-label="${L(lang, 'بحث في السور', 'Search surahs')}">
      </div>
      <div class="surah-grid" id="surahGrid" data-reciter="${esc(reciter.id)}" data-server="${esc(reciter.server)}" data-reciter-name="${esc(L(lang, reciter.nameAr, reciter.nameEn))}">${surahs}</div>
      <p class="hint" id="surahEmpty" hidden>${L(lang, 'مفيش سورة بالاسم ده.', 'No surah matches that name.')}</p>
    </div>
  </section>


  <section class="audio-panel" id="panel-nasheed" hidden>
    <div class="card">
      <div class="card__head"><h3>${L(lang, 'أناشيد للمذاكرة', 'Nasheeds for studying')}</h3><span class="badge badge--muted">${NASHEEDS.length}</span></div>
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
        ${NASHEEDS.map((n, i) => `
        <article class="nasheed" data-yt="${esc(n.yt)}" data-title="${esc(L(lang, n.titleAr, n.titleEn))}">
          <div class="nasheed__body">
            <strong>${esc(L(lang, n.titleAr, n.titleEn))}</strong>
            <small>${esc(L(lang, n.artistAr, n.artistEn))}</small>
          </div>
          <button class="btn btn--ghost btn--sm nasheed__play" type="button" data-index="${i}">${icon('play')} ${L(lang, 'تشغيل', 'Play')}</button>
        </article>`).join('')}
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
      <select class="input input--tiny" id="pbSpeed" aria-label="${L(lang, 'السرعة', 'Speed')}">
        <option value="0.75">0.75×</option><option value="1" selected>1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option>
      </select>
      <button class="iconbtn" type="button" id="pbClose" aria-label="${L(lang, 'إغلاق المشغل', 'Close player')}">${icon('close')}</button>
    </div>
    <audio id="pbAudio" preload="none" crossorigin="anonymous"></audio>
  </div>`;

  return layout(ctx, {
    title: L(lang, 'المكتبة الصوتية', 'Audio library'),
    active: 'audio',
    body,
    scripts: `<script src="/static/js/audio.js?v=${config.siteVersion}" defer></script>`,
  });
}

module.exports = { audioPage, FOCUS };
