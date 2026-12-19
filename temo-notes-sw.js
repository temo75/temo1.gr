// TEMO_PWA_FETCH_V1: network-first pass-through; existing push behavior remains unchanged.
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request));
});

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('notificationclick', event => {
  event.waitUntil((async () => {
    const scopeUrl = new URL(self.registration.scope);
    let targetUrl;
    try {
      targetUrl = new URL(event.notification.data || './', scopeUrl);
    } catch (e) {
      targetUrl = scopeUrl;
    }
    if (targetUrl.origin !== scopeUrl.origin || !targetUrl.pathname.startsWith(scopeUrl.pathname)) {
      targetUrl = scopeUrl;
    }

    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = clients.find(candidate => {
      try {
        const url = new URL(candidate.url);
        return url.origin === scopeUrl.origin && url.pathname.startsWith(scopeUrl.pathname);
      } catch (e) {
        return false;
      }
    });

    if (client) {
      if (client.url !== targetUrl.href && 'navigate' in client) {
        try {
          await client.navigate(targetUrl.href);
          return client.focus();
        } catch (e) {
          return self.clients.openWindow(targetUrl.href);
        }
      }
      return client.focus();
    }

    return self.clients.openWindow(targetUrl.href);
  })());
});

self.addEventListener('push', event => {
  let data = {};

  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = {
      title: '\u200B',
      body: event.data ? event.data.text() : 'ახალი შეხსენება'
    };
  }

  if (data.stop === true) {
    event.waitUntil((async () => {
      const notes = await self.registration.getNotifications({ tag: 'temo-video-call' });
      notes.forEach(notification => notification.close());
    })());
    return;
  }

  if (data.soundOnly === true) {
    event.waitUntil((async () => {
      const tag = String(data.tag || 'temo-admin-sound');
      await self.registration.showNotification('\u200B', {
        body: '',
        tag,
        renotify: true,
        requireInteraction: false,
        silent: false,
        data: data.url || './'
      });
      await new Promise(resolve => setTimeout(resolve, 3000));
      const notifications = await self.registration.getNotifications({ tag });
      notifications.forEach(notification => notification.close());
    })());
    return;
  }

  const title = typeof data.title === 'string' && data.title.length > 0 ? data.title : '\u200B';

  const isVideoCall = String(data.tag || '').startsWith('temo-video-call');
  const notificationTag = isVideoCall ? 'temo-video-call' : (data.tag || 'temo-note-reminder');

  const options = {
    body: data.body || 'შეხსენების დრო მოვიდა',
    icon: data.icon || './icon.png',
    image: data.image || './notification-banner.jpg',
    badge: data.badge || './badge.png',
    tag: notificationTag,
    requireInteraction: data.requireInteraction !== false,
    renotify: data.renotify !== false,
    ...(isVideoCall ? {} : (Array.isArray(data.vibrate) ? { vibrate: data.vibrate } : {})),
    data: data.url || './'
  };

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const visibleWindows = windows.filter(client => {
      try {
        const url = new URL(client.url);
        return url.origin === self.location.origin &&
          url.pathname.startsWith(new URL(self.registration.scope).pathname) &&
          client.visibilityState === 'visible';
      } catch (_) { return false; }
    });

    // Always show video-call pushes, even if Android reports a stale visible tab.
    // Suppress only ordinary reminders while TEMO is already visible.
    const isDesktopChat = data.desktopOnly === true;
    if (!isVideoCall && !isDesktopChat && visibleWindows.length) return;

    await self.registration.showNotification(title, options);
  })());
});
