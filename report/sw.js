/* DASIFILL 앱 알림 (2026-12-20)
 * 서버(Push.gs)는 「깨어나라」만 보냅니다. 깨어나면 최신 알림 내용을 서버에 물어 띄웁니다.
 * fetch 는 가로채지 않습니다 — 앱 화면·캐시에는 아무 영향이 없습니다. */
var API = 'https://script.google.com/macros/s/AKfycbym4-GzQSpHY9yEK7nm6NGbXRf1AIZve1-TmeiZsL7PPbU6qllWhdDzGphpLROHsw/exec';
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('push', function (e) {
  e.waitUntil((async function () {
    var m = { title: 'DASIFILL', body: '새 알림이 있습니다 — 눌러서 앱을 여세요', url: './' };
    try {
      var c = await caches.open('dsf-push');
      var r = await c.match('key');
      var key = r ? await r.text() : '';
      var res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'pushLatest', key: key, data: {} }) });
      var j = await res.json();
      if (j && j.ok && j.msg) m = j.msg;
    } catch (x) { /* 내용을 못 받아도 알림은 띄웁니다 */ }
    await self.registration.showNotification(m.title, {
      body: m.body, icon: 'icons/icon-192.png', tag: m.id || 'dsf', renotify: true, data: { url: m.url || './' }
    });
  })());
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (ws) {
    for (var i = 0; i < ws.length; i++) {
      if (ws[i].url.indexOf(self.registration.scope) === 0 && 'focus' in ws[i]) {
        return ws[i].focus().then(function (w) { return w && w.navigate ? w.navigate(url) : w; });
      }
    }
    return clients.openWindow(url);
  }));
});
