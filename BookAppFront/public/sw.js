/* Read On Me 웹 푸시 서비스워커: 앱이 닫혀 있을 때 기기 알림을 띄우고, 누르면 해당 화면을 연다. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Safari(WebKit)는 푸시마다 기기 알림을 띄우지 않으면 구독을 끊을 수 있어, 화면이 보여도 알림을 띄운다.
const mustShowEveryPush = /AppleWebKit/.test(self.navigator.userAgent) && !/Chrome|Chromium/.test(self.navigator.userAgent);

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (error) {
    data = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const visible = windows.filter((client) => client.visibilityState === 'visible'
      && new URL(client.url).origin === self.location.origin);
    // 앱을 쓰는 중이면 기기 알림 대신 화면 위 토스트로 알린다(알림함에는 이미 들어가 있다).
    if (visible.length && !mustShowEveryPush) {
      visible.forEach((client) => client.postMessage({ type: 'readonme-push', payload: data }));
      return;
    }
    await self.registration.showNotification(data.title || 'Read On Me', {
      body: data.body || '',
      icon: '/galpi-app-icon-192.png',
      badge: '/galpi-app-icon-192.png',
      tag: data.nid ? `notification-${data.nid}` : undefined,
      data: { url: data.url || '/notifications' },
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/notifications', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (open) {
      await open.focus();
      return open.navigate(target);
    }
    return self.clients.openWindow(target);
  })());
});
