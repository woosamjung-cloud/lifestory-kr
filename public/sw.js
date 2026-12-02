// 이불특급열차 서비스 워커: 잠금화면 알림만 담당 (화면 파일은 저장하지 않아 늘 최신 버전이 열림)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let m = {};
  try {
    m = e.data ? e.data.json() : {};
  } catch {
    m = { body: e.data ? e.data.text() : '' };
  }
  e.waitUntil(
    self.registration.showNotification(m.title || '이불특급열차', {
      body: m.body || '이불 밖은 추우니까, 이불특급열차 출발합니데이!',
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      tag: m.tag || 'blanket-express',
      renotify: false,
      data: { url: m.url || './' },
    }),
  );
});

// 알림을 누르면: 이미 열린 창이 있으면 그 창으로, 없으면 새로 열어 바로 그 장소로
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(
    (async () => {
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && 'focus' in c) {
          await c.focus();
          if ('navigate' in c) return c.navigate(url).catch(() => {});
          return;
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});
