'use strict';
/* Nexora chat: sends the question to our own server, which talks to Gemini. */
(function () {
  const log = document.getElementById('nxLog');
  const form = document.getElementById('nxForm');
  const input = document.getElementById('nxInput');
  if (!form || !log) return;

  const checkForm = document.getElementById('nxCheckForm');
  const verdict = document.getElementById('nxVerdict');
  const checkCard = document.getElementById('nxCheck');

  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function bubble(role, text, cls) {
    const el = document.createElement('div');
    el.className = 'nx-msg ' + (role === 'user' ? 'nx-msg--me' : 'nx-msg--ai') + (cls ? ' ' + cls : '');
    el.innerHTML = (role === 'user' ? '' : '<span class="nx-msg__ava"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/></svg></span>') +
      '<div class="nx-msg__body">' + esc(text).replace(/\n/g, '<br>') + '</div>';
    log.appendChild(el);
    if (role !== 'user' && window.__nxActions) window.__nxActions(el, text);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  function typing() {
    const el = document.createElement('div');
    el.className = 'nx-msg nx-msg--ai nx-msg--typing';
    el.innerHTML = '<span class="nx-msg__ava"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/></svg></span><div class="nx-msg__body"><span class="nx-dots"><i></i><i></i><i></i></span></div>';
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  function send(text) {
    const q = String(text || '').trim();
    if (!q) return;
    bubble('user', q);
    input.value = '';
    input.style.height = 'auto';
    const wait = typing();
    const sendBtn = form.querySelector('button[type="submit"]');
    if (sendBtn) sendBtn.disabled = true;
    fetch('/api/nexora', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: q }),
    })
      .then((r) => r.json().then((data) => ({ ok: r.ok, data })))
      .then(({ ok, data }) => {
        wait.remove();
        if (!ok) {
          bubble('assistant', (data && data.error) || 'حصلت مشكلة، جرّب تاني.', 'nx-msg--error');
        } else {
          bubble('assistant', data.reply);
        }
      })
      .catch(() => {
        wait.remove();
        bubble('assistant', 'مش قادر أوصل للسيرفر دلوقتي. جرّب تاني بعد شوية.', 'nx-msg--error');
      })
      .finally(() => { if (sendBtn) sendBtn.disabled = false; input.focus(); });
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    send(input.value);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send(input.value);
    }
  });

  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 160) + 'px';
  });

  document.querySelectorAll('.nx-quick').forEach((btn) => {
    btn.addEventListener('click', () => {
      const open = btn.getAttribute('data-open');
      if (open === 'check' && checkCard) {
        checkCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const q = checkForm && checkForm.querySelector('[name="question"]');
        if (q) q.focus();
        return;
      }
      const fill = btn.getAttribute('data-fill') || '';
      input.value = fill;
      input.focus();
      input.dispatchEvent(new Event('input'));
    });
  });

  if (checkForm) {
    checkForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = new FormData(checkForm);
      const payload = {
        question: String(data.get('question') || '').trim(),
        answer: String(data.get('answer') || '').trim(),
        correct: String(data.get('correct') || '').trim(),
      };
      if (!payload.question || !payload.answer) return;
      const btn = checkForm.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      if (verdict) {
        verdict.hidden = false;
        verdict.className = 'nx__verdict';
        verdict.innerHTML = '<span class="nx-dots"><i></i><i></i><i></i></span> بصحّح…';
      }
      fetch('/api/nexora/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
        .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
        .then(({ ok, d }) => {
          if (!verdict) return;
          verdict.hidden = false;
          if (!ok) {
            verdict.className = 'nx__verdict is-bad';
            verdict.textContent = (d && d.error) || 'حصلت مشكلة في التصحيح.';
            return;
          }
          verdict.className = 'nx__verdict ' + (d.correct ? 'is-good' : 'is-bad');
          verdict.innerHTML =
            '<strong>' + (d.correct ? 'إجابتك صح ✅' : 'إجابتك مش مظبوطة ❌') + '</strong>' +
            (d.correct_answer ? '<p><b>الإجابة الصح:</b> ' + esc(d.correct_answer) + '</p>' : '') +
            (d.explanation ? '<p>' + esc(d.explanation) + '</p>' : '') +
            (d.saved ? '<p class="nx__saved">اتحفظت في «أخطائي».</p>' : '');
        })
        .catch(() => {
          if (verdict) { verdict.hidden = false; verdict.className = 'nx__verdict is-bad'; verdict.textContent = 'مش قادر أوصل للسيرفر.'; }
        })
        .finally(() => { if (btn) btn.disabled = false; });
    });
  }

  const imgBtn = document.getElementById('nxImageBtn');
  if (imgBtn) {
    imgBtn.addEventListener('click', () => {
      const typed = (input && input.value || '').trim();
      const promptText = typed || (window.prompt('اوصف الصورة اللي عايزها') || '').trim();
      if (!promptText) return;
      bubble('user', 'اعمل صورة: ' + promptText);
      if (input) { input.value = ''; input.style.height = 'auto'; }
      const wait = typing();
      imgBtn.disabled = true;
      fetch('/api/nexora/image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: promptText }) })
        .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
        .then(({ ok, d }) => {
          wait.remove();
          if (!ok) { bubble('assistant', (d && d.error) || 'مش قادر أعمل الصورة دلوقتي.', 'nx-msg--error'); return; }
          const el = document.createElement('div');
          el.className = 'nx-msg nx-msg--ai';
          el.innerHTML = '<span class="nx-msg__ava"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/></svg></span>' +
            '<div class="nx-msg__body"><img class="nx-img" src="' + d.url + '" alt="' + String(d.prompt).replace(/"/g, '') + '"><a class="nx-dl" href="' + d.url + '" download="mybac-picture.jpg">⬇ تحميل الصورة</a><span class="nx-img__cap">' + String(d.prompt).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }) + '</span></div>';
          log.appendChild(el);
          log.scrollTop = log.scrollHeight;
        })
        .catch(() => { wait.remove(); bubble('assistant', 'مش قادر أوصل للسيرفر.', 'nx-msg--error'); })
        .finally(() => { imgBtn.disabled = false; });
    });
  }

  log.scrollTop = log.scrollHeight;
  if (input) input.focus();
})();

/* ── live voice through our own relay: mic up, spoken answer down ── */
(function () {
  const mic = document.getElementById('nxMic');
  const stopBtn = document.getElementById('nxStop');
  const status = document.getElementById('nxLiveStatus');
  if (!mic) return;

  let sessionId = null;
  let es = null;
  let inCtx = null;
  let outCtx = null;
  let micStream = null;
  let node = null;
  let playing = [];
  let isPlaying = false;
  let live = false;

  function setStatus(text, tone) {
    if (!status) return;
    status.hidden = !text;
    status.textContent = text || '';
    status.className = 'nx__live-status' + (tone ? ' is-' + tone : '');
  }

  function teardown() {
    live = false;
    try { if (node) node.disconnect(); } catch (e) {}
    try { if (micStream) micStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { if (inCtx) inCtx.close(); } catch (e) {}
    try { if (outCtx) outCtx.close(); } catch (e) {}
    try { if (es) es.close(); } catch (e) {}
    node = null; micStream = null; inCtx = null; outCtx = null; es = null; playing = []; isPlaying = false;
    if (mic) mic.disabled = false;
    if (stopBtn) stopBtn.hidden = true;
  }

  async function end() {
    const id = sessionId;
    sessionId = null;
    teardown();
    setStatus('', '');
    if (id) {
      try {
        const r = await fetch('/api/nexora/voice/stop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: id }) });
        const d = await r.json();
        if (d && d.seconds) setStatus('خلصت المكالمة (' + d.seconds + ' ثانية صوت)', '');
      } catch (e) {}
    }
  }

  function b64FromInt16(buf) {
    const bytes = new Uint8Array(buf.buffer);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(bin);
  }

  function playChunk(b64) {
    if (!outCtx) return;
    const raw = atob(b64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const samples = new Int16Array(bytes.buffer);
    const buf = outCtx.createBuffer(1, samples.length, 24000);
    const chan = buf.getChannelData(0);
    for (let i = 0; i < samples.length; i++) chan[i] = samples[i] / 32768;
    playing.push(buf);
    if (!isPlaying) drain();
  }

  function drain() {
    if (!outCtx || !playing.length) { isPlaying = false; return; }
    isPlaying = true;
    const buf = playing.shift();
    const src = outCtx.createBufferSource();
    src.buffer = buf;
    src.connect(outCtx.destination);
    src.onended = drain;
    src.start();
  }

  function openStream() {
    es = new EventSource('/api/nexora/voice/stream?id=' + encodeURIComponent(sessionId));
    es.onmessage = function (ev) {
      let m = null;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.type === 'audio') { playChunk(m.data); setStatus('بيتكلم…', 'live'); }
      if (m.type === 'interrupted') { playing = []; }
      if (m.type === 'turnComplete') { setStatus('دورك… اتكلم', 'live'); }
      if (m.type === 'text' && m.text) appendText(m.text);
      if (m.type === 'error') { setStatus('حصلت مشكلة في المكالمة: ' + m.message, 'bad'); }
      if (m.type === 'closed') { if (live) { setStatus('المكالمة اتقفلت.', ''); teardown(); } }
    };
  }

  function startCapture() {
    inCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
    const source = inCtx.createMediaStreamSource(micStream);
    node = inCtx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = function (e) {
      if (!live || !sessionId) return;
      const input = e.inputBuffer.getChannelData(0);
      const pcm = new Int16Array(input.length);
      let peak = 0;
      for (let i = 0; i < input.length; i++) {
        const v = Math.max(-1, Math.min(1, input[i]));
        peak = Math.max(peak, Math.abs(v));
        pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
      }
      if (peak < 0.005) return;
      fetch('/api/nexora/voice/audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: sessionId, data: b64FromInt16(pcm) }),
        keepalive: true,
      }).catch(function () {});
    };
    source.connect(node);
    node.connect(inCtx.destination);
  }

  async function start() {
    mic.disabled = true;
    setStatus('بفتح المايك…', 'live');
    try {
      outCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
      micStream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      setStatus('محتاج إذن المايك من المتصفح.', 'bad');
      teardown();
      if (mic) mic.disabled = false;
      return;
    }
    setStatus('بجهّز المكالمة…', 'live');
    try {
      const r = await fetch('/api/nexora/voice/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const d = await r.json();
      if (!r.ok || !d.id) throw new Error((d && d.error) || 'no session');
      sessionId = d.id;
    } catch (e) {
      setStatus((e && e.message) || 'مش قادر أفتح المكالمة دلوقتي.', 'bad');
      teardown();
      if (mic) mic.disabled = false;
      return;
    }
    live = true;
    openStream();
    startCapture();
    if (stopBtn) stopBtn.hidden = false;
    setStatus('اتكلم… أنا سامعك', 'live');
  }

  mic.addEventListener('click', function () { if (live) end(); else start(); });
  if (stopBtn) stopBtn.addEventListener('click', end);
  window.addEventListener('pagehide', function () { if (live) end(); });

  /* used by the automated check: talk without a microphone */
  window.__nxVoice = {
    start: async function () {
      const r = await fetch('/api/nexora/voice/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const d = await r.json();
      if (!r.ok) return d;
      sessionId = d.id;
      live = true;
      outCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
      openStream();
      return d;
    },
    say: function (text) {
      return fetch('/api/nexora/voice/text', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: sessionId, text: text }) }).then(function (r) { return r.json(); });
    },
    stop: function () { return end(); },
    id: function () { return sessionId; },
  };
})();


/* ── أزرار على رد المساعد: «اسمع» و«خريطة ذهنية» ───────────────── */
(function () {
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* الصوت: صوت المتصفح العربي — مفيش مفتاح ولا تكلفة */
  let speaking = null;
  function pickArabicVoice() {
    const vs = window.speechSynthesis ? speechSynthesis.getVoices() : [];
    return vs.find((v) => /^ar/i.test(v.lang)) || null;
  }
  function speak(text, btn) {
    if (!('speechSynthesis' in window)) { btn.textContent = 'الصوت مش مدعوم'; return; }
    if (speaking) { speechSynthesis.cancel(); if (speaking === btn) { speaking = null; btn.textContent = '🔊 اسمع'; return; } }
    const u = new SpeechSynthesisUtterance(String(text || '').replace(/[#*_`>]/g, '').slice(0, 4000));
    const v = pickArabicVoice();
    if (v) u.voice = v;
    u.lang = (v && v.lang) || 'ar-EG';
    u.rate = 0.98;
    u.onend = u.onerror = () => { speaking = null; btn.textContent = '🔊 اسمع'; };
    speaking = btn;
    btn.textContent = '⏹ وقّف';
    speechSynthesis.speak(u);
  }
  if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => {};

  /* خريطة ذهنية: من نص الرد نفسه — عنوان + فروع + أوراق */
  function treeFromText(text) {
    const clean = String(text || '').replace(/\r/g, '').trim();
    const parts = clean.split(/\n+|(?<=[.!؟])\s+/).map((x) => x.trim()).filter((x) => x.length > 1);
    const words = (s, n) => s.split(/\s+/).slice(0, n).join(' ');
    const title = words(parts[0] || 'خريطة', 7).replace(/[.:،]$/, '');
    const branches = [];
    parts.slice(1).forEach((line) => {
      if (branches.length >= 5) return;
      const bits = line.split(/[،,؛;]/).map((x) => x.trim()).filter(Boolean);
      branches.push({ title: words(bits[0] || line, 7), leaves: bits.slice(1, 4).map((x) => words(x, 6)) });
    });
    if (!branches.length) {
      clean.split(/[،,؛;]/).slice(1, 5).forEach((x) => branches.push({ title: words(x.trim(), 6), leaves: [] }));
    }
    return { title, branches };
  }

  function drawMap(tree) {
    const W = 1400, branchGap = 150;
    const rows = Math.ceil((tree.branches.length || 1) / 2);
    const H = Math.max(380, 140 + rows * 2 * branchGap);
    const cx = W / 2, cy = H / 2;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('width', '100%');
    svg.style.background = '#0b1020';
    svg.style.borderRadius = '12px';
    const mk = (t, a) => { const e = document.createElementNS(NS, t); Object.keys(a).forEach((k) => e.setAttribute(k, a[k])); return e; };
    const text = (x, y, s, size, fill, weight) => {
      const t = mk('text', { x: x, y: y, fill: fill, 'font-size': size, 'font-family': 'system-ui,Tahoma,sans-serif', 'text-anchor': 'middle', 'font-weight': weight || 400, direction: 'rtl' });
      t.textContent = s; svg.appendChild(t); return t;
    };
    // مركز — عرضه على قد النص عشان مايتعداش الإطار
    const label = tree.title.slice(0, 40);
    const rx = Math.max(240, Math.min(620, label.length * 12 + 60)), ry = 52;
    svg.appendChild(mk('rect', { x: cx - rx / 2, y: cy - ry / 2, width: rx, height: ry, rx: 26, fill: '#6c4cf1' }));
    text(cx, cy + 8, label, 20, '#fff', 700);
    const n = tree.branches.length || 1;
    tree.branches.forEach((b, i) => {
      const side = i % 2 === 0 ? 1 : -1;
      const step = Math.floor(i / 2) + 1;
      const bx = cx + side * (rx / 2 + 230 + (step - 1) * 40);
      const k = Math.ceil((i + 1) / 2);
      const by = cy + (i % 2 === 0 ? -k : k) * branchGap;
      svg.appendChild(mk('path', { d: 'M' + cx + ',' + cy + ' Q' + ((cx + bx) / 2) + ',' + by + ' ' + bx + ',' + by, stroke: '#3a4a7a', fill: 'none', 'stroke-width': 2 }));
      const w = 200, h = 44;
      svg.appendChild(mk('rect', { x: bx - w / 2, y: by - h / 2, width: w, height: h, rx: 14, fill: '#16203a', stroke: '#2a3757' }));
      text(bx, by + 6, b.title.slice(0, 28), 15, '#e8ecf8', 600);
      b.leaves.slice(0, 3).forEach((leaf, j) => {
        const lx = bx + side * 130, ly = by - 20 + j * 26;
        svg.appendChild(mk('path', { d: 'M' + (bx + side * w / 2) + ',' + by + ' L' + lx + ',' + ly, stroke: '#2a3757', fill: 'none', 'stroke-width': 1.5 }));
        text(lx + side * 55, ly + 5, leaf.slice(0, 22), 12, '#aab4cc');
      });
    });
    return svg;
  }

  function openMap(text) {
    const tree = treeFromText(text);
    const dlg = document.createElement('dialog');
    dlg.className = 'nx-mapdlg';
    dlg.style.cssText = 'width:min(96vw,1000px);border:1px solid #1e2742;border-radius:16px;background:#0b1020;color:#e8ecf8;padding:14px';
    const head = document.createElement('div');
    head.style.cssText = 'display:flex;gap:8px;align-items:center;margin-bottom:10px';
    head.innerHTML = '<strong style="flex:1">خريطة ذهنية</strong>';
    const dl = document.createElement('button'); dl.className = 'chip'; dl.textContent = '⬇ تحميل كصورة';
    const close = document.createElement('button'); close.className = 'chip'; close.textContent = 'اقفل';
    head.appendChild(dl); head.appendChild(close);
    const svg = drawMap(tree);
    dlg.appendChild(head); dlg.appendChild(svg);
    document.body.appendChild(dlg);
    dlg.showModal();
    close.onclick = () => { dlg.close(); dlg.remove(); };
    dl.onclick = () => {
      const xml = new XMLSerializer().serializeToString(svg);
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = 2000; c.height = Math.round(2000 * (svg.viewBox.baseVal.height / svg.viewBox.baseVal.width));
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#0b1020'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const a = document.createElement('a');
        a.href = c.toDataURL('image/png'); a.download = 'mindmap.png'; a.click();
      };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
    };
  }

  window.__nxActions = function (el, text) {
    const body = el.querySelector('.nx-msg__body');
    if (!body || !String(text || '').trim()) return;
    const bar = document.createElement('div');
    bar.className = 'nx-acts';
    const say = document.createElement('button');
    say.type = 'button'; say.className = 'chip chip--sm'; say.textContent = '🔊 اسمع';
    say.onclick = () => speak(text, say);
    const map = document.createElement('button');
    map.type = 'button'; map.className = 'chip chip--sm'; map.textContent = '🧠 خريطة ذهنية';
    map.onclick = () => openMap(text);
    bar.appendChild(say); bar.appendChild(map);
    body.appendChild(bar);
  };
})();
