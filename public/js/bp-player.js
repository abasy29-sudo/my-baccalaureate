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
    '      <button class="bp-mute" type="button" aria-label="كتم الصوت">🔊</button>',
    '      <input class="bp-vol" type="range" min="0" max="100" value="100" aria-label="مستوى الصوت">',
    '      <select class="bp-speed" aria-label="السرعة">',
    '        <option value="0.75">0.75x</option><option value="1" selected>1x</option>',
    '        <option value="1.25">1.25x</option><option value="1.5">1.5x</option><option value="2">2x</option>',
    '      </select>',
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
