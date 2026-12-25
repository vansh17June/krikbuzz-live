const CACHE = 'krik-shell-v1'
const ASSETS = ['/', '/mark.svg', '/stadium.webp', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest']
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      await cache.addAll(ASSETS)
      const html = await (await cache.match('/')).text()
      const paths = Array.from(html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g), (m) => m[1])
      await Promise.allSettled([...new Set(paths)].map((path) => cache.add(path)))
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      await Promise.all(
        (await caches.keys())
          .filter((k) => k.startsWith('krik-shell-') && k !== CACHE)
          .map((k) => caches.delete(k)),
      )
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (
    event.request.method !== 'GET' ||
    url.origin !== location.origin ||
    (!ASSETS.includes(url.pathname) && !url.pathname.startsWith('/_next/static/'))
  )
    return
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      const key = url.pathname === '/' ? '/' : event.request
      const cached = await cache.match(key)
      if (cached && url.pathname.startsWith('/_next/static/')) return cached
      try {
        const response = await fetch(event.request)
        if (response.ok) await cache.put(key, response.clone())
        return response
      } catch {
        return cached || Response.error()
      }
    })(),
  )
})
self.addEventListener('push', (event) => {
  if (!event.data) return
  const { title, body, tag } = event.data.json()
  event.waitUntil(self.registration.showNotification(title, { body, tag, icon: '/icon-192.png' }))
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window' })
      .then((windows) => windows[0]?.focus() || self.clients.openWindow('/')),
  )
})
