self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    if (self.registration.getNotifications) {
      const previous = await self.registration.getNotifications();
      previous
        .filter(notification => String(notification.tag || '').startsWith('temo-video-call'))
        .forEach(notification => notification.close());
    }
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();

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

    if (isVideoCall) {
      // Suppress only when the actual video-call screen is open and visible.
      const checks = visibleWindows.map(client => new Promise(resolve => {
        const channel = new MessageChannel();
        const timer = setTimeout(() => { channel.port1.close(); resolve(false); }, 1200);
        channel.port1.onmessage = event => {
          clearTimeout(timer);
          resolve(event.data === true || event.data?.active === true);
          channel.port1.close();
        };
        try {
          client.postMessage({ type: 'TEMO_CHECK_VIDEO_CALL_ACTIVE' }, [channel.port2]);
        } catch (_) {
          clearTimeout(timer);
          channel.port1.close();
          resolve(false);
        }
      }));
      if ((await Promise.all(checks)).some(Boolean)) return;
    } else if (visibleWindows.length) {
      return;
    }

    await self.registration.showNotification(title, options);
  })());
});
