// Wakes up when a song lands, even with the site closed. It stores nothing and touches no other request.

const pages = async box => (await clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(c => new URL(c.url).pathname === `/${box}/box`);

self.addEventListener('push', event => {
  let news = {};
  try { news = event.data.json(); } catch (_) { /* still has to show something */ }
  const { box = '', body = 'Someone dropped a song in your box.', quiet = false } = news;
  event.waitUntil(Promise.all([
    registration.showNotification('গানবাক্স', {
      body,
      icon: '/img/app-192.png',
      badge: '/img/badge.png',
      tag: `box-${box}`, // the next one takes the place of this one
      renotify: !quiet,
      silent: quiet,
      data: { box },
    }),
    pages(box).then(open => open.forEach(c => c.postMessage({ landed: box }))),
  ]));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const { box } = event.notification.data || {};
  event.waitUntil((async () => {
    const [page] = await pages(box);
    if (page) return page.focus();
    return clients.openWindow(box ? `/${box}/box` : '/');
  })());
});
