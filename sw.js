/* DE 06 Service Worker: Network-First for app code, Cache-First only for local WOFF2 fonts, plus Web Push handlers. */
'use strict';

const FONT_CACHE = 'de06-fonts-v1';

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== FONT_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch { return; }
  if (url.origin !== self.location.origin) return;

  // Cache-First ONLY for local WOFF2 fonts
  if (/\/fonts\/[^/]+\.woff2$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(FONT_CACHE).then(cache =>
        cache.match(req).then(cached => {
          if (cached) return cached;
          return fetch(req).then(res => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          });
        })
      )
    );
    return;
  }

  // Network-First for HTML/JS/CSS and all other same-origin requests (never cache stale app code)
  event.respondWith(fetch(req));
});

self.addEventListener('push', event => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: event.data.text() };
    }
  }
  const title = String(payload.title || 'DIGITAL ENTREPRENEUR 06');
  const body = String(payload.body || '');
  const icon = String(payload.icon || 'media/icon-192.png');
  const badge = String(payload.badge || 'media/icon-192.png');
  const targetUrl = String(payload.url || (payload.data && payload.data.url) || '/index.html');

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon,
      badge,
      data: { url: targetUrl }
    })
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const rawUrl = (event.notification && event.notification.data && event.notification.data.url) || '/index.html';
  let targetUrl = self.location.origin + '/index.html';
  try {
    const parsed = new URL(rawUrl, self.location.origin);
    if (parsed.origin === self.location.origin) targetUrl = parsed.href;
  } catch {}

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windowClients => {
      for (let i = 0; i < windowClients.length; i++) {
        const client = windowClients[i];
        if (client.url && client.url.startsWith(self.location.origin)) {
          return client.focus().then(() => (typeof client.navigate === 'function' ? client.navigate(targetUrl) : client));
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
