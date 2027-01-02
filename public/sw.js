/* Service worker: offline shell + Web Push notifications.
   No audio file is attached anywhere — the phone's own notification sound and vibration
   are all that play, so nothing musical ever fires. */
var VERSION = 'mb-v5';
/* الشل الكامل: كل حاجة الصفحة محتاجاها عشان تفتح أوفلاين بنفس الشكل */
var SHELL = [
  '/',
  '/static/css/app.css',
  '/static/css/glass.css',
  '/static/js/app.js',
  '/static/js/fileoverlay.js',
  '/static/js/countdown.js',
  '/static/js/notify.js',
  '/static/js/today.js',
  '/static/js/bp-player.js',
  '/static/img/icon-192.png',
  '/static/img/icon-512.png',
  '/static/img/baczone-logo.png',
  '/manifest.webmanifest'
];
/* صفحات بتتخزن بعد أول زيارة، فبتفتح أوفلاين زي ما الطالب شافها آخر مرة */
var KEEP_PAGES = 40;
var OFFLINE = '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
  + '<meta name="viewport" content="width=device-width,initial-scale=1"><title>مفيش نت</title></head>'
  + '<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#05070f;color:#e8eef7;font-family:system-ui,Tahoma,sans-serif">'
  + '<div style="text-align:center;padding:24px"><h1 style="font-size:22px">مفيش نت دلوقتي</h1>'
  + '<p style="color:#8b98a9">الصفحة دي مش متخزّنة على الجهاز. جرّب تفتحها تاني لما النت يرجع.</p>'
  + '<a href="/" style="color:#3b82f6">الرئيسية</a></div></body></html>';

/* كل صفحة بتتخزن بتاخد مكان، فبنمسح الأقدم لما العدد يزيد — الكاش مش هيكبر بلا نهاية */
function trimPages(cache) {
  return cache.keys().then(function (reqs) {
    var pages = reqs.filter(function (r) {
      try { var u = new URL(r.url); return u.origin === self.location.origin && !/^\/static\//.test(u.pathname) && u.pathname !== '/'; } catch (e) { return false; }
    });
    if (pages.length <= KEEP_PAGES) return null;
    return Promise.all(pages.slice(0, pages.length - KEEP_PAGES).map(function (r) { return cache.delete(r); }));
  }).catch(function () { return null; });
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(VERSION).then(function (cache) {
      return Promise.all(SHELL.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { return k === VERSION ? null : caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  /* never cache file contents, media or API traffic */
  if (/^\/(files|media|api)\//.test(url.pathname) || url.pathname.indexOf('/lecture-exams/api') === 0) return;
  if (url.pathname === '/sw.js') return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(VERSION).then(function (c) {
          return c.put(req, copy).then(function () { return trimPages(c); });
        }).catch(function () {});
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) {
          return hit || caches.match('/').then(function (home) {
            return home || new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
          });
        });
      })
    );
    return;
  }

  if (url.pathname.indexOf('/static/') === 0) {
    event.respondWith(
      caches.match(req).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (res) {
          var copy = res.clone();
          caches.open(VERSION).then(function (c) { c.put(req, copy); }).catch(function () {});
          return res;
        });
      })
    );
  }
});

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { title: 'Bac Zone 2027', body: '' }; }
  var title = data.title || 'Bac Zone 2027';
  var options = {
    body: data.body || '',
    icon: '/static/img/icon-192.png',
    badge: '/static/img/favicon-32.png',
    dir: 'rtl',
    lang: 'ar',
    tag: data.tag || 'mb',
    renotify: false,
    requireInteraction: !!data.requireInteraction,
    silent: false,
    vibrate: [120, 60, 120],
    data: { url: data.url || '/' }
  };
  if (data.image) options.image = data.image;
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i += 1) {
        var c = list[i];
        if ('focus' in c) { c.navigate(url); return c.focus(); }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
      return null;
    })
  );
});
