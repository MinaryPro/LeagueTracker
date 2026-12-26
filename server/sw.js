const prefix = 'minary:' + self.registration.scope + ':'
const key = prefix + VERSION
self.addEventListener('install', (e) => e.waitUntil(caches.open(key).then((c) => c.addAll(FILES))))
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const old of await caches.keys())
        if (old.startsWith(prefix) && old !== key) await caches.delete(old)
      await self.clients.claim()
    })(),
  ),
)
// Only route the app shell through the cache. API calls must always reach the server.
const shell = new Set(FILES.map((file) => new URL(file, self.registration.scope).href))
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return
  const url = new URL(e.request.url)
  url.search = ''
  if (!shell.has(url.href)) return
  e.respondWith(
    (async () => {
      const cache = await caches.open(key)
      return (await cache.match(e.request, { ignoreSearch: true })) || fetch(e.request)
    })(),
  )
})
