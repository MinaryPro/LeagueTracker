import { getApps, initializeApp } from 'firebase-admin/app'
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth'
import type { Express, RequestHandler } from 'express'

type VerifyToken = (token: string) => Promise<Pick<DecodedIdToken, 'uid' | 'firebase'>>

// ID-token validation needs the project ID and Google's public certificates only.
function verifier(projectId: string): VerifyToken {
  const name = 'minary-' + projectId
  const app = getApps().find((x) => x.name === name) ?? initializeApp({ projectId }, name)
  const auth = getAuth(app)
  return (token) => auth.verifyIdToken(token)
}

export function firebaseAccess(app: Express, env: Record<string, string | undefined>) {
  const projectId = env.FIREBASE_PROJECT_ID?.trim() ?? ''
  const apiKey = env.FIREBASE_WEB_API_KEY?.trim() ?? ''
  const allowed = env.FIREBASE_ALLOWED_UID ?? ''
  const riot = env.RIOT_API_KEY?.trim()
  // Never send the server key, an account UID or an arbitrary environment object to the browser.
  const firebase =
    /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId) &&
    /^AIza[\w-]{30,50}$/.test(apiKey) &&
    apiKey !== riot
      ? { projectId, apiKey, authDomain: projectId + '.firebaseapp.com' }
      : undefined
  // The Admin SDK otherwise accepts unsigned emulator tokens when this variable is present.
  const emulator = env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST
  const configured = !!(firebase && riot && /^[A-Za-z0-9_-]{1,128}$/.test(allowed) && !emulator)
  const verify = configured ? verifier(projectId) : undefined

  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store')
    next()
  })
  // Google sign-in can be set up before the owner's UID is known. Access still fails closed.
  app.get('/api/status', (_req, res) => {
    res.json({ configured, firebase })
  })
  const protect = requireGoogleUid(allowed, verify)
  app.post('/api/status', protect, (_req, res) => {
    res.json({ authorized: true })
  })
  return protect
}

export function requireGoogleUid(allowed: string, verify: VerifyToken | undefined): RequestHandler {
  return async (req, res, next) => {
    if (!verify) {
      res.status(503).json({ error: 'Accès Riot non configuré. Le journal local reste disponible.' })
      return
    }
    const header = req.get('Authorization') ?? ''
    const match = /^Bearer ([^\s,]{1,8192})$/i.exec(header)
    if (!match) {
      res.status(401).json({ error: 'Connexion Google requise.' })
      return
    }
    let identity
    try {
      identity = await verify(match[1])
    } catch {
      res.status(401).json({ error: 'Session Firebase expirée ou invalide.' })
      return
    }
    if (
      identity.uid !== allowed ||
      identity.firebase?.sign_in_provider !== 'google.com' ||
      identity.firebase.tenant
    ) {
      res.status(403).json({ error: 'Ce compte Google n’est pas autorisé.' })
      return
    }
    next()
  }
}
