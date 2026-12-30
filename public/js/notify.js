/* Notifications in the page.
   Three jobs: register the service worker (needed for install and for push), run the
   "turn on notifications" button on the settings page, and — while any tab is open —
   show a reminder at the right moment even if the server is asleep. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };

  var supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(function () { /* older browser, no harm */ });
  }

  /* ---- in-page reminders while the site is open -------------------- */
  var timers = {};
  function showLocal(item) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      var n = new Notification(item.title, {
        body: item.body || '',
        icon: '/static/img/icon-192.png',
        badge: '/static/img/favicon-32.png',
        tag: item.tag || 'mb-local',
        dir: 'rtl',
        lang: 'ar',
        data: { url: item.url || '/' }
      });
      n.onclick = function () {
        window.focus();
        if (item.url) location.href = item.url;
        n.close();
      };
    } catch (e) { /* some browsers only allow this from the service worker */ }
  }

  function schedule(items) {
    var now = Date.now();
    items.forEach(function (item) {
      var at = new Date(item.at).getTime();
      if (!isFinite(at)) return;
      var key = item.tag || String(at);
      if (timers[key]) return;
      var delay = at - now;
      if (delay < 0 || delay > 90 * 60 * 1000) return;
      timers[key] = setTimeout(function () { showLocal(item); delete timers[key]; }, delay);
    });
  }

  function poll() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    fetch('/api/notify/upcoming', { credentials: 'same-origin', headers: { accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) { if (data && data.items) schedule(data.items); })
      .catch(function () { /* offline: nothing to schedule */ });
  }
  if (document.body) { poll(); setInterval(poll, 5 * 60 * 1000); }

  /* ---- settings page ---------------------------------------------- */
  var btn = $('#pushOn');
  var stateEl = $('[data-push-state]');
  var testBtn = $('#pushTest');
  var fallback = $('[data-push-fallback]');

  function setState(text, tone) {
    if (!stateEl) return;
    stateEl.textContent = text;
    stateEl.className = 'push-state' + (tone ? ' push-state--' + tone : '');
  }

  function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(base64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
    return out;
  }

  function saveSub(sub) {
    return fetch('/api/push/subscribe', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(sub)
    }).then(function (r) { return r.ok; });
  }

  function enable() {
    if (!supported) {
      setState('المتصفح ده مش بيدعم الإشعارات', 'warn');
      if (fallback) fallback.hidden = false;
      return;
    }
    Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') {
        setState('الإشعارات مرفوضة من المتصفح — تقدر تسمح بيها من إعدادات الموقع في المتصفح', 'warn');
        return;
      }
      var keyPromise = (btn && btn.getAttribute('data-vapid'))
        ? Promise.resolve(btn.getAttribute('data-vapid'))
        : fetch('/api/push/key', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : { key: '' }; }).then(function (d) { return d.key || ''; });
      return keyPromise.then(function (key) {
      return navigator.serviceWorker.ready.then(function (reg) {
        return reg.pushManager.getSubscription().then(function (existing) {
          if (existing) return existing;
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
        });
      }).then(function (sub) {
        return saveSub(sub.toJSON()).then(function (ok) {
          setState(ok ? 'الإشعارات مفعّلة على الجهاز ده' : 'حصلت مشكلة في الحفظ — جرّب تاني', ok ? 'ok' : 'warn');
          if (ok && testBtn) testBtn.hidden = false;
          if (ok) markSidebarOn();
        });
      });
      });
    }).catch(function () {
      setState('مش قادر أشغّل الإشعارات على المتصفح ده', 'warn');
      if (fallback) fallback.hidden = false;
    });
  }

  if (btn) {
    if (!supported) {
      setState('المتصفح ده مش بيدعم الإشعارات', 'warn');
      if (fallback) fallback.hidden = false;
      btn.disabled = true;
    } else if (Notification.permission === 'granted') {
      setState('الإشعارات مسموحة على الجهاز ده', 'ok');
      if (testBtn) testBtn.hidden = false;
    } else if (Notification.permission === 'denied') {
      setState('الإشعارات مرفوضة — لازم تسمح بيها من إعدادات المتصفح للموقع', 'warn');
    } else {
      setState('الإشعارات مش مفعّلة لسه', '');
    }
    btn.addEventListener('click', function (e) { e.preventDefault(); enable(); });
  }

  /* ---- sidebar button: turns them on, and turns them off again ---- */
  var side = document.getElementById('pushOnSide');
  function sideLabel(on) {
    if (!side) return;
    var label = side.querySelector('.nav__label');
    if (label) label.textContent = on ? 'الإشعارات مفعّلة — إيقاف' : 'فعّل الإشعارات';
    side.classList.toggle('is-on', !!on);
  }
  function markSidebarOn() { sideLabel(true); }

  function disable() {
    if (!navigator.serviceWorker) return;
    navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (sub) {
      if (!sub) return null;
      var endpoint = sub.endpoint;
      return sub.unsubscribe().then(function () {
        return fetch('/api/push/unsubscribe', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ endpoint: endpoint })
        });
      });
    }).then(function () {
      sideLabel(false);
      setState('الإشعارات متوقفة على الجهاز ده', '');
    }).catch(function () { setState('مش قادر أوقف الإشعارات — جرّب من إعدادات المتصفح', 'warn'); });
  }

  if (side) {
    if (!supported) {
      side.hidden = true;
    } else if (Notification.permission === 'granted' && navigator.serviceWorker) {
      navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); })
        .then(function (sub) { sideLabel(!!sub); })
        .catch(function () { sideLabel(false); });
    }
    side.addEventListener('click', function (e) {
      e.preventDefault();
      if (side.classList.contains('is-on')) disable();
      else enable();
    });
  }

  if (testBtn) {
    testBtn.addEventListener('click', function (e) {
      e.preventDefault();
      fetch('/api/push/test', { method: 'POST', credentials: 'same-origin' })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d && d.sent) setState('اتبعت إشعار تجريبي — استنى ثانية', 'ok');
          else setState('مفيش إشعار وصل: اتأكد إنك مفعّل الإشعارات على الجهاز ده', 'warn');
        })
        .catch(function () { setState('الإرسال فشل — جرّب تاني', 'warn'); });
    });
  }
})();
