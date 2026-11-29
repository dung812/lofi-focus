/*
 * Notification click handling for the Lofi Focus service worker (loaded by the generated sw.js through `importScripts`).
 * Tapping the "phase finished" notification brings the existing app window to the front, or opens one if there is none.
 */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if ('focus' in client) return client.focus();
      }
      return self.clients.openWindow('/');
    })(),
  );
});
