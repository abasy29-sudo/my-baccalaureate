/* Minimal lecture player: YouTube's own iframe and controls, plus progress saving.
   No custom buttons, no overlay — the frame takes every touch itself. */
(function () {
  const root = document.getElementById('player');
  if (!root) return;
  const kind = root.dataset.kind;
  const lectureId = Number(root.dataset.lecture) || 0;
  const startAt = Number(root.dataset.position) || 0;
  const resumeBtn = document.getElementById('resumeBtn');
  const failBox = document.getElementById('ytFail');
  const spinner = document.getElementById('spinner');
  let adapter = null;
  let yt = null;
  let lastSaved = 0;

  function saveProgress(force) {
    if (!adapter || !lectureId) return;
    const cur = adapter.time() || 0;
    const len = adapter.length() || 0;
    if (!force && Math.abs(cur - lastSaved) < 5) return;
    lastSaved = cur;
    const done = len > 0 && cur / len > 0.95 ? 1 : 0;
    const body = JSON.stringify({ lectureId, position: cur, duration: len, completed: done, watched: 0 });
    if (force && navigator.sendBeacon) {
      navigator.sendBeacon('/api/progress', new Blob([body], { type: 'application/json' }));
    } else {
      fetch('/api/progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).catch(() => {});
    }
  }
  setInterval(() => { if (adapter) saveProgress(false); }, 10000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveProgress(true); });
  window.addEventListener('pagehide', () => saveProgress(true));

  function showFail(text) {
    if (failBox) {
      failBox.hidden = false;
      const why = document.getElementById('ytFailWhy');
      if (why && text) why.textContent = text;
    }
    if (spinner) spinner.hidden = true;
  }

  if (kind === 'youtube') {
    const ytId = root.dataset.yt;
    const host = document.getElementById('ytHost');
    let booted = false;

    function killCaptions() {
      try { if (yt && yt.unloadModule) yt.unloadModule('captions'); } catch (e) {}
    }

    function create() {
      yt = new window.YT.Player(host, {
        videoId: ytId,
        playerVars: {
          rel: 0, modestbranding: 1, iv_load_policy: 3, cc_load_policy: 0, cc_lang_pref: 'ar',
          playsinline: 1, controls: (typeof window.bpAttach === 'function' ? 0 : 1), fs: 1, origin: location.origin, enablejsapi: 1, hl: 'ar',
        },
        events: {
          onReady: () => {
            window.__ytPlayer = yt;
            if (typeof window.bpAttach === 'function') {
              /* الشريط بيتركّب على صندوق المشغل نفسه: يوتيوب بيستبدل #ytHost بإطار، فالابن لازم يكون برّه */
              try { window.bpAttach(yt, root, ytId); } catch (e) {}
            }
            adapter = {
              time: () => (yt.getCurrentTime ? yt.getCurrentTime() : 0),
              length: () => (yt.getDuration ? yt.getDuration() : 0),
              playing: () => yt.getPlayerState && yt.getPlayerState() === 1,
              seek: (t) => { if (yt.seekTo) yt.seekTo(Math.max(0, t), true); },
              play: () => { if (yt.playVideo) yt.playVideo(); },
            };
            const skel = document.getElementById('ytSkel');
            if (skel) skel.remove();
            if (spinner) spinner.hidden = true;
            if (resumeBtn) {
              const len = adapter.length() || 0;
              if (startAt > 30 && (!len || startAt < len - 20)) resumeBtn.hidden = false;
            }
            killCaptions();
          },
          onStateChange: (ev) => {
            if (ev.data === 1) killCaptions();
            if (ev.data === 0) saveProgress(true);
          },
          onError: (ev) => {
            const code = ev && ev.data;
            showFail(code === 101 || code === 150
              ? 'صاحب الفيديو قافل التشغيل على مواقع تانية.'
              : code === 100
                ? 'الفيديو مش موجود أو اتحذف.'
                : 'الفيديو مش متاح للتشغيل جوه الموقع دلوقتي.');
          },
        },
      });
    }

    function boot() {
      if (booted) return;
      booted = true;
      if (spinner) spinner.hidden = false;
      if (window.YT && window.YT.Player) return create();
      window.onYouTubeIframeAPIReady = create;
      if (!document.getElementById('yt-api')) {
        const tag = document.createElement('script');
        tag.id = 'yt-api';
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.onerror = () => showFail('مش قادرين نحمّل مشغل يوتيوب دلوقتي.');
        document.head.appendChild(tag);
      }
    }

    if (resumeBtn) {
      resumeBtn.addEventListener('click', () => {
        if (!adapter) return;
        adapter.seek(startAt);
        adapter.play();
        resumeBtn.hidden = true;
      });
    }

    if (host && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => { if (e.isIntersecting) { io.disconnect(); boot(); } });
      }, { rootMargin: '400px 0px' });
      io.observe(host);
    } else {
      boot();
    }
  } else {
    const video = document.getElementById('video');
    if (video) {
      video.src = root.dataset.src;
      adapter = {
        time: () => video.currentTime || 0,
        length: () => video.duration || 0,
        playing: () => !video.paused,
        seek: (t) => { video.currentTime = Math.max(0, t); },
        play: () => { video.play().catch(() => {}); },
      };
      if (typeof window.bpAttachVideo === 'function') {
        try { window.bpAttachVideo(video, root); } catch (e) {}
      }
      video.addEventListener('timeupdate', () => saveProgress(false));
      video.addEventListener('ended', () => saveProgress(true));
      if (resumeBtn && startAt > 30) resumeBtn.hidden = false;
      if (resumeBtn) {
        resumeBtn.addEventListener('click', () => {
          video.currentTime = startAt;
          video.play().catch(() => {});
          resumeBtn.hidden = true;
        });
      }
    }
  }
})();
