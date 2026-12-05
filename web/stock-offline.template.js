// The build supplies a content-addressed shell list. Only the synthetic demo is cached from the API.
const allowed = new Set(shell)
const prefix = 'market-making-stock-shell-'
const offlineDemo = '/api/stock-replay/demo'

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(cacheName)
      await cache.addAll(shell)
      await self.skipWaiting()
    } catch (error) {
      await caches.delete(cacheName)
      throw error
    }
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith(fetch(request).catch(async () => (await caches.match('/')) ?? Response.error()))
  } else if (allowed.has(url.pathname)) {
    if (url.pathname === offlineDemo) {
      event.respondWith(fetch(request).catch(async () => (await caches.match(offlineDemo)) ?? Response.error()))
    } else {
      event.respondWith(caches.match(request).then(response => response ?? fetch(request)))
    }
  }
})
