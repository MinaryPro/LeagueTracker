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

// Cache only versioned public game assets for offline journal views.
// Never cache Riot account, match or authentication requests.
const dragon = new URL('https://ddragon.leagueoflegends.com/')
self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== dragon.origin) return
  const versions = url.pathname === '/api/versions.json'
  if (!versions && !/^\/cdn\/(?:[\d.]+\/(?:data|img)\/|img\/perk-images\/)/.test(url.pathname)) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(key)
      const hit = await cache.match(request)
      if (hit && !versions) return hit
      try {
        const response = await fetch(request)
        if (response.ok) {
          await cache.put(request, response.clone()).catch(() => {})
        }
        return response.ok || !hit ? response : hit
      } catch (error) {
        if (hit) return hit
        throw error
      }
    })(),
  )
})
