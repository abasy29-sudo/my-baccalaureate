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

  log.scrollTop = log.scrollHeight;
  if (input) input.focus();
})();
