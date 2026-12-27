import express from 'express'
import { firebaseAccess } from './firebase.ts'
import { ApiError, requestSchema, detailRequestSchema, riotClient } from './riot.ts'

export function api(env: Record<string, string | undefined>, call = fetch) {
  const app = express()
  const key = env.RIOT_API_KEY?.trim() || ''
  const sync = riotClient(key, call)
  let busy = false,
    windowStart = 0,
    requests = 0
  app.disable('x-powered-by')
  const protect = firebaseAccess(app, env)
  // Gate every Riot call, including reads served by the Riot client cache.
  app.use(['/api/sync', '/api/detail'], protect, (_req, res, next) => {
    if (Date.now() - windowStart > 60000) {
      windowStart = Date.now()
      requests = 0
    }
    if (++requests > 24) {
      res.set('Retry-After', '60')
      res.status(429).json({ error: 'Trop de demandes.' })
      return
    }
    next()
  })
  app.post(
    '/api/sync',
    (_req, res, next) => {
      // Diagnostic minimal : no auth headers, Riot ID, request body or personal match details.
      const started = Date.now()
      res.on('finish', () => {
        if (env.VERCEL === '1')
          console.info(
            JSON.stringify({
              event: 'minary_sync',
              status: res.statusCode,
              durationMs: Date.now() - started,
              imported: res.locals.imported,
              more: res.locals.more,
            }),
          )
      })
      next()
    },
    express.json({ limit: '192kb' }),
    async (req, res) => {
      const fail = (status: number, error: string) => {
        res.status(status).json({ error })
      }
      const input = requestSchema.safeParse(req.body)
      if (!input.success) return fail(400, 'Vérifie le nom, le tag et la région.')
      if (busy) return fail(409, 'Une synchronisation est déjà en cours.')
      busy = true
      try {
        const data = await sync(input.data)
        res.locals.imported = data.games.length
        res.locals.more = data.more
        res.json(data)
      } catch (e) {
        if (e instanceof ApiError) {
          if (e.retry) res.set('Retry-After', String(e.retry))
          fail(e.status, e.message)
        } else fail(502, 'Connexion ou réponse Riot invalide. Réessaie plus tard.')
      } finally {
        busy = false
      }
    },
  )
  app.post('/api/detail', express.json({ limit: '4kb' }), async (req, res) => {
    const fail = (status: number, error: string) => res.status(status).json({ error })
    const input = detailRequestSchema.safeParse(req.body)
    if (!input.success) return fail(400, 'Compte ou partie invalide.')
    if (busy) return fail(409, 'Une requête Riot est déjà en cours.')
    busy = true
    try {
      res.json(await sync.detail(input.data))
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.retry) res.set('Retry-After', String(e.retry))
        fail(e.status, e.message)
      } else fail(502, 'Détails Riot indisponibles. Réessaie plus tard.')
    } finally {
      busy = false
    }
  })
  const invalid: express.ErrorRequestHandler = (_err, _req, res, _next) => {
    res.status(400).json({ error: 'Requête invalide.' })
  }
  app.use(invalid)
  return app
}
