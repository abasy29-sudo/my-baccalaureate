/* مشغل المحاضرات: بيحوّل أي إطار يوتيوب في الصفحة لمشغل بشريط تحكم كامل (تشغيل، ±١٠ ثواني،
   صوت، سرعة، ملء الشاشة، ويحفظ مكان الوقوف لكل فيديو). بيشتغل مع أكتر من فيديو في نفس الصفحة،
   وبتحمّل واجهة يوتيوب مرة واحدة بس. */
(function () {
  if (window.__bpPlayerLoaded) return;
  window.__bpPlayerLoaded = true;

  var API_SRC = 'https://www.youtube.com/iframe_api';
  var apiPromise = null;
  var players = [];

  function loadApi() {
    if (apiPromise) return apiPromise;
    apiPromise = new Promise(function (resolve) {
      if (window.YT && window.YT.Player) return resolve();
      var prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () {
        if (typeof prev === 'function') { try { prev(); } catch (e) {} }
        resolve();
      };
      if (!document.querySelector('script[src="' + API_SRC + '"]')) {
        var s = document.createElement('script');
        s.src = API_SRC;
        s.async = true;
        document.head.appendChild(s);
      }
    });
    return apiPromise;
  }

  function fmt(s) {
    s = Math.floor(s || 0);
    var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0');
    return h ? h + ':' + String(m).padStart(2, '0') + ':' + x : m + ':' + x;
  }
  function saved(id) { try { return Number(localStorage.getItem('bp-pos-' + id)) || 0; } catch (e) { return 0; } }
  function savePos(id, v) { try { localStorage.setItem('bp-pos-' + id, Math.floor(v)); } catch (e) {} }

  var TEMPLATE = [
    '<div class="bp">',
    '  <div class="bp-screen"><div class="bp-holder"></div></div>',
    '  <div class="bp-bar">',
    '    <input class="bp-seek" type="range" min="0" max="1000" value="0" aria-label="موضع الفيديو">',
    '    <div class="bp-row">',
    '      <button class="bp-play" type="button" aria-label="تشغيل"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></button>',
    '      <button class="bp-back" type="button" aria-label="رجوع ١٠ ثواني">−10</button>',
    '      <button class="bp-fwd" type="button" aria-label="تقديم ١٠ ثواني">+10</button>',
    '      <span class="bp-time">0:00 / 0:00</span>',
    '      <span class="bp-pct" hidden></span>',
    '      <button class="bp-mute" type="button" aria-label="كتم الصوت">🔊</button>',
    '      <input class="bp-vol" type="range" min="0" max="100" value="100" aria-label="مستوى الصوت">',
    '      <select class="bp-speed" aria-label="السرعة">',
    '        <option value="0.75">0.75x</option><option value="1" selected>1x</option>',
    '        <option value="1.25">1.25x</option><option value="1.5">1.5x</option><option value="2">2x</option>',
    '      </select>',
    '      <select class="bp-quality" aria-label="الجودة" hidden></select>',
    '      <button class="bp-fs" type="button" aria-label="ملء الشاشة">⛶</button>',
    '    </div>',
    '    <p class="bp-msg" role="status"></p>',
    '  </div>',
    '</div>'
  ].join('');

  function build(host, videoId, index) {
    host.innerHTML = TEMPLATE;
    var root = host.querySelector('.bp');
    root.setAttribute('data-video', videoId);
    var holder = root.querySelector('.bp-holder');
    holder.id = 'bp-player-' + index;
    var msg = root.querySelector('.bp-msg');
    var seek = root.querySelector('.bp-seek');
    var dragging = false;
    var ready = false;
    var player = null;

    loadApi().then(function () {
      player = new window.YT.Player(holder.id, {
        videoId: videoId,
        playerVars: { controls: 0, playsinline: 1, rel: 0, start: Math.floor(saved(videoId)) },
        events: {
          onReady: function () {
            ready = true;
            if (saved(videoId)) msg.textContent = 'هتكمل من ' + fmt(saved(videoId));
          },
          onStateChange: function (e) {
            var playing = e.data === window.YT.PlayerState.PLAYING;
            root.querySelector('.bp-play').innerHTML = playing
              ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>'
              : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
            root.querySelector('.bp-play').setAttribute('aria-label', playing ? 'إيقاف مؤقت' : 'تشغيل');
            if (playing) msg.textContent = '';
            if (e.data === window.YT.PlayerState.ENDED) savePos(videoId, 0);
          },
          onError: function () {
            msg.textContent = 'الفيديو مش متاح للتشغيل هنا. جرّب فيديو تاني أو افتحه على يوتيوب.';
          }
        }
      });
      players.push(player);
    });

    function on(sel, ev, fn) {
      var el = root.querySelector(sel);
      if (el) el.addEventListener(ev, function (e) { if (ready && player) fn(e); });
    }
    on('.bp-play', 'click', function () {
      if (player.getPlayerState() === 1) player.pauseVideo(); else player.playVideo();
    });
    on('.bp-back', 'click', function () { player.seekTo(Math.max(0, player.getCurrentTime() - 10), true); });
    on('.bp-fwd', 'click', function () { player.seekTo(player.getCurrentTime() + 10, true); });
    on('.bp-speed', 'change', function (e) { player.setPlaybackRate(Number(e.target.value)); });
    on('.bp-vol', 'input', function (e) {
      player.unMute();
      player.setVolume(Number(e.target.value));
      root.querySelector('.bp-mute').textContent = '🔊';
    });
    on('.bp-mute', 'click', function () {
      var muted = player.isMuted();
      if (muted) player.unMute(); else player.mute();
      root.querySelector('.bp-mute').textContent = muted ? '🔊' : '🔇';
    });
    on('.bp-seek', 'input', function () {
      dragging = true;
      seek.style.setProperty('--p', (seek.value / 10) + '%');
    });
    on('.bp-seek', 'change', function () {
      player.seekTo((seek.value / 1000) * player.getDuration(), true);
      dragging = false;
    });
    root.querySelector('.bp-fs').addEventListener('click', function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (root.requestFullscreen) root.requestFullscreen().catch(function () { root.classList.toggle('bp-full'); });
      else root.classList.toggle('bp-full');
    });
    setInterval(function () {
      if (!ready || !player || !player.getCurrentTime) return;
      var t = player.getCurrentTime(), d = player.getDuration();
      if (!d) return;
      if (!dragging) seek.value = (t / d) * 1000;
      seek.style.setProperty('--p', (seek.value / 10) + '%');
      root.querySelector('.bp-time').textContent = fmt(t) + ' / ' + fmt(d);
      if (player.getPlayerState() === 1) savePos(videoId, t);
    }, 500);
  }


  /* شريط التحكم لوحده — بيتركّب على مشغل جاهز (صفحة المحاضرة بتبني مشغلها بنفسها
     وبتنادي window.bpAttach، فحفظ التقدّم والملاحظات والامتحان بتفضل زي ما هي). */
  var BAR_TEMPLATE = [
    '<div class="bp-bar">',
    '  <input class="bp-seek" type="range" min="0" max="1000" value="0" aria-label="موضع الفيديو">',
    '  <div class="bp-row">',
    '    <button class="bp-play" type="button" aria-label="تشغيل"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></button>',
    '    <button class="bp-back" type="button" aria-label="رجوع ١٠ ثواني">−10</button>',
    '    <button class="bp-fwd" type="button" aria-label="تقديم ١٠ ثواني">+10</button>',
    '    <span class="bp-time">0:00 / 0:00</span>',
    '    <span class="bp-pct" hidden></span>',
    '    <button class="bp-mute" type="button" aria-label="كتم الصوت">🔊</button>',
    '    <input class="bp-vol" type="range" min="0" max="100" value="100" aria-label="مستوى الصوت">',
    '    <select class="bp-speed" aria-label="السرعة">',
    '      <option value="0.75">0.75x</option><option value="1" selected>1x</option>',
    '      <option value="1.25">1.25x</option><option value="1.5">1.5x</option><option value="2">2x</option>',
    '    </select>',
    '    <button class="bp-fs" type="button" aria-label="ملء الشاشة">⛶</button>',
    '  </div>',
    '  <p class="bp-msg" role="status"></p>',
    '</div>'
  ].join('');

  /* window.bpAttach(yt, mount, videoId) — بيركّب الشريط على مشغل موجود */
  window.bpAttach = function (yt, mount, videoId) {
    if (!yt || !mount || mount.querySelector('.bp-bar')) return;
    var bar = document.createElement('div');
    bar.className = 'bp bp--attach';
    bar.setAttribute('data-video', videoId || '');
    bar.innerHTML = BAR_TEMPLATE;
    mount.appendChild(bar);
    var msg = bar.querySelector('.bp-msg');
    var seek = bar.querySelector('.bp-seek');
    var playBtn = bar.querySelector('.bp-play');
    var dragging = false;
    function state() { try { return yt.getPlayerState(); } catch (e) { return -1; } }
    function paint(playing) {
      playBtn.innerHTML = playing
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
      playBtn.setAttribute('aria-label', playing ? 'إيقاف مؤقت' : 'تشغيل');
    }
    playBtn.addEventListener('click', function () {
      if (state() === 1) yt.pauseVideo(); else yt.playVideo();
    });
    bar.querySelector('.bp-back').addEventListener('click', function () {
      yt.seekTo(Math.max(0, (yt.getCurrentTime() || 0) - 10), true);
    });
    bar.querySelector('.bp-fwd').addEventListener('click', function () {
      yt.seekTo((yt.getCurrentTime() || 0) + 10, true);
    });
    bar.querySelector('.bp-speed').addEventListener('change', function (e) {
      try { yt.setPlaybackRate(Number(e.target.value)); } catch (err) {}
    });
    bar.querySelector('.bp-vol').addEventListener('input', function (e) {
      try { yt.unMute(); yt.setVolume(Number(e.target.value)); } catch (err) {}
      bar.querySelector('.bp-mute').textContent = '🔊';
    });
    bar.querySelector('.bp-mute').addEventListener('click', function () {
      try {
        var muted = yt.isMuted();
        if (muted) yt.unMute(); else yt.mute();
        bar.querySelector('.bp-mute').textContent = muted ? '🔊' : '🔇';
      } catch (err) {}
    });
    seek.addEventListener('input', function () {
      dragging = true;
      seek.style.setProperty('--p', (seek.value / 10) + '%');
    });
    seek.addEventListener('change', function () {
      var d = yt.getDuration ? yt.getDuration() : 0;
      if (d) yt.seekTo((seek.value / 1000) * d, true);
      dragging = false;
    });
    bar.querySelector('.bp-fs').addEventListener('click', function () {
      var target = mount.closest('.player') || mount;
      if (document.fullscreenElement) document.exitFullscreen();
      else if (target.requestFullscreen) target.requestFullscreen().catch(function () { target.classList.toggle('bp-full'); });
      else target.classList.toggle('bp-full');
    });
    /* ── اختيار الجودة (من يوتيوب نفسه) ─────────────────────────── */
    var qSel = bar.querySelector('.bp-quality');
    var QUALITY_AR = { highres: 'أعلى جودة', hd2160: '4K', hd1440: '1440p', hd1080: '1080p', hd720: '720p', large: '480p', medium: '360p', small: '240p', tiny: '144p', auto: 'تلقائي' };
    var qualityFilled = false;
    function fillQuality() {
      if (qualityFilled || !qSel) return;
      var levels = [];
      try { levels = yt.getAvailableQualityLevels ? yt.getAvailableQualityLevels() : []; } catch (e) { levels = []; }
      if (!levels || !levels.length) return;
      var current = '';
      try { current = yt.getPlaybackQuality ? yt.getPlaybackQuality() : ''; } catch (e) {}
      qSel.innerHTML = '<option value="default">الجودة: تلقائي</option>' + levels.map(function (q) {
        return '<option value="' + q + '">' + (QUALITY_AR[q] || q) + '</option>';
      }).join('');
      if (current && levels.indexOf(current) >= 0) qSel.value = current;
      qSel.hidden = false;
      qualityFilled = true;
    }
    if (qSel) {
      qSel.addEventListener('change', function (e) {
        var v = e.target.value;
        try {
          if (v === 'default') {
            if (yt.setPlaybackQualityRange) yt.setPlaybackQualityRange('default', 'default');
          } else {
            if (yt.setPlaybackQualityRange) yt.setPlaybackQualityRange(v, v);
            if (yt.setPlaybackQuality) yt.setPlaybackQuality(v);
          }
        } catch (err) {}
      });
    }

    /* ── المشغل المصغّر: لما الفيديو يخرج من الشاشة وهو شغّال ─────── */
    var stageBox = mount.closest('.player') || mount;
    var sentinel = document.createElement('div');
    sentinel.className = 'bp-sentinel';
    sentinel.setAttribute('aria-hidden', 'true');
    if (stageBox.parentNode) stageBox.parentNode.insertBefore(sentinel, stageBox);
    function setMini(on) {
      stageBox.classList.toggle('player--mini', !!on);
      document.body.classList.toggle('has-mini-player', !!on);
    }
    stageBox.addEventListener('click', function (e) {
      if (!stageBox.classList.contains('player--mini')) return;
      e.preventDefault();
      setMini(false);
      sentinel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) setMini(false);
          else if (state() === 1) setMini(true);
        });
      }, { threshold: 0.12 });
      io.observe(sentinel);
    }

    if (window.YT && window.YT.PlayerState) {
      /* حالة التشغيل بتيجي من player.js عن طريق setInterval بسيط */
    }
    var last = -1;
    setInterval(function () {
      var st = state();
      if (st !== last) { last = st; paint(st === 1); if (st === 1) msg.textContent = ''; }
      var t = yt.getCurrentTime ? yt.getCurrentTime() : 0;
      var d = yt.getDuration ? yt.getDuration() : 0;
      if (!d) return;
      fillQuality();
      if (state() !== 1 && stageBox.classList.contains('player--mini')) setMini(false);
      if (!dragging) seek.value = (t / d) * 1000;
      seek.style.setProperty('--p', (seek.value / 10) + '%');
      bar.querySelector('.bp-time').textContent = fmt(t) + ' / ' + fmt(d);
      paintPct(bar, t, d);
    }, 500);
    return bar;
  };


  /* window.bpAttachVideo(video, mount) — نفس الشريط لكن على ملف فيديو مرفوع (مش يوتيوب) */
  window.bpAttachVideo = function (video, mount) {
    if (!video || !mount || mount.querySelector('.bp-bar')) return;
    var bar = document.createElement('div');
    bar.className = 'bp bp--attach bp--file';
    bar.innerHTML = BAR_TEMPLATE;
    mount.appendChild(bar);
    try { video.controls = false; } catch (e) {}
    var msg = bar.querySelector('.bp-msg');
    var seek = bar.querySelector('.bp-seek');
    var playBtn = bar.querySelector('.bp-play');
    var dragging = false;
    function paint() {
      var playing = !video.paused && !video.ended;
      playBtn.innerHTML = playing
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
      playBtn.setAttribute('aria-label', playing ? 'إيقاف مؤقت' : 'تشغيل');
    }
    playBtn.addEventListener('click', function () {
      if (video.paused) video.play().catch(function () {}); else video.pause();
    });
    bar.querySelector('.bp-back').addEventListener('click', function () {
      video.currentTime = Math.max(0, video.currentTime - 10);
    });
    bar.querySelector('.bp-fwd').addEventListener('click', function () {
      video.currentTime = Math.min(video.duration || 0, video.currentTime + 10);
    });
    bar.querySelector('.bp-speed').addEventListener('change', function (e) {
      video.playbackRate = Number(e.target.value);
    });
    bar.querySelector('.bp-vol').addEventListener('input', function (e) {
      video.muted = false;
      video.volume = Number(e.target.value) / 100;
      bar.querySelector('.bp-mute').textContent = '🔊';
    });
    bar.querySelector('.bp-mute').addEventListener('click', function () {
      video.muted = !video.muted;
      bar.querySelector('.bp-mute').textContent = video.muted ? '🔇' : '🔊';
    });
    seek.addEventListener('input', function () {
      dragging = true;
      seek.style.setProperty('--p', (seek.value / 10) + '%');
    });
    seek.addEventListener('change', function () {
      if (video.duration) video.currentTime = (seek.value / 1000) * video.duration;
      dragging = false;
    });
    bar.querySelector('.bp-fs').addEventListener('click', function () {
      var target = mount.closest('.player') || mount;
      if (document.fullscreenElement) document.exitFullscreen();
      else if (target.requestFullscreen) target.requestFullscreen().catch(function () { target.classList.toggle('bp-full'); });
      else target.classList.toggle('bp-full');
    });
    video.addEventListener('play', paint);
    video.addEventListener('pause', paint);
    video.addEventListener('ended', paint);
    video.addEventListener('error', function () {
      msg.textContent = 'مش قادرين نشغّل الملف ده دلوقتي. جرّب تحديث الصفحة.';
    });
    setInterval(function () {
      var d = video.duration || 0;
      if (!d) return;
      if (!dragging) seek.value = (video.currentTime / d) * 1000;
      seek.style.setProperty('--p', (seek.value / 10) + '%');
      bar.querySelector('.bp-time').textContent = fmt(video.currentTime) + ' / ' + fmt(d);
      paintPct(bar, video.currentTime, d);
    }, 500);
    paint();
    return bar;
  };

  /* نسبة المشاهدة — بتظهر جوه الشريط وتفضل محفوظة في المتصفح */
  function paintPct(bar, t, d) {
    var el = bar.querySelector('.bp-pct');
    if (!el) return;
    if (!d || d < 30) { el.hidden = true; return; }
    var pct = Math.min(100, Math.max(0, Math.round((t / d) * 100)));
    if (pct < 1) { el.hidden = true; return; }
    el.hidden = false;
    el.textContent = 'شوهد ' + pct + '٪';
    el.classList.toggle('is-done', pct >= 92);
  }

  function videoIdFrom(iframe) {
    var src = iframe.getAttribute('src') || '';
    var m = /(?:youtube\.com\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{6,})/.exec(src);
    return m ? m[1] : '';
  }

  function upgrade() {
    var frames = document.querySelectorAll('iframe[src*="youtube.com/embed/"]');
    var list = [];
    Array.prototype.forEach.call(frames, function (f) {
      if (f.closest('.bp') || f.getAttribute('data-bp-done') === '1') return;
      var id = videoIdFrom(f);
      if (!id) return;
      f.setAttribute('data-bp-done', '1');
      list.push([f, id]);
    });
    list.forEach(function (pair, i) {
      var host = document.createElement('div');
      host.className = 'bp-host';
      var frame = pair[0];
      if (frame.parentNode) frame.parentNode.replaceChild(host, frame);
      build(host, pair[1], i + 1);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', upgrade);
  else upgrade();
})();
