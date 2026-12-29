/* Service worker: receives Web Push and shows the notification.
   No audio file is attached anywhere — the phone's own notification sound and vibration
   are all that play, so nothing musical ever fires. */
self.addEventListener('install', function (event) {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { title: 'My Baccalaureate', body: '' }; }
  var title = data.title || 'My Baccalaureate';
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
