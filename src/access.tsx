import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { LogIn, LogOut, ShieldCheck, ShieldAlert, RefreshCw } from 'lucide-react'
import type { User } from 'firebase/auth'
import type googleClient from './firebaseClient'

type Client = ReturnType<typeof googleClient>
type Phase =
  | 'loading'
  | 'unconfigured'
  | 'signedOut'
  | 'popup'
  | 'checking'
  | 'authorized'
  | 'denied'
  | 'unavailable'
type State = { phase: Phase; message?: string; email?: string; uid?: string }
type Path = 'sync' | 'detail'
export type RiotRequest = (path: Path, body: unknown, signal: AbortSignal) => Promise<Response>
type Access = State & {
  login: () => Promise<void>
  logout: () => Promise<void>
  retry: () => void
  request: RiotRequest
}
const AccessContext = createContext<Access>(null!)
export const useAccess = () => useContext(AccessContext)

const denied = 'Ce compte Google n’est pas autorisé. Choisis le compte associé à ton UID.'
const unavailable = 'Accès Riot indisponible. Le journal local reste accessible.'
const expired = 'Session expirée. Reconnecte-toi avec Google.'

// Refresh at most once on an expired ID token. Never retry a forbidden identity.
async function send(user: User, path: Path | 'status', body: unknown, signal: AbortSignal) {
  for (const force of [false, true]) {
    signal.throwIfAborted()
    let token
    try {
      token = await user.getIdToken(force)
    } catch {
      throw Error('Connexion à Firebase impossible. Vérifie ta session et ta connexion.')
    }
    signal.throwIfAborted()
    const result = await fetch('./api/' + path, {
      method: 'POST',
      cache: 'no-store',
      credentials: 'omit',
      mode: 'same-origin',
      redirect: 'error',
      signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: body == null ? undefined : JSON.stringify(body),
    })
    if (result.status !== 401 || force) return result
  }
  throw Error(expired)
}

export function AccessProvider({ children }: { children: ReactNode }) {
  const [state, set] = useState<State>({ phase: 'loading' })
  const [attempt, retry] = useState(0)
  const client = useRef<Client | null>(null)
  const session = useRef<{ user: User; controller: AbortController } | null>(null)
  function clear() {
    session.current?.controller.abort()
    session.current = null
  }

  useEffect(() => {
    let active = true
    let unsubscribe: (() => void) | undefined
    const pending = new AbortController()
    set({ phase: 'loading' })
    async function init() {
      const r = await fetch('./api/status', {
        cache: 'no-store',
        mode: 'same-origin',
        redirect: 'error',
        signal: AbortSignal.any([pending.signal, AbortSignal.timeout(10000)]),
      })
      if (!r.ok || !r.headers.get('content-type')?.includes('application/json')) throw Error()
      const { firebase } = await r.json()
      if (!active) return
      if (!firebase?.projectId || !firebase.apiKey || !firebase.authDomain) {
        set({ phase: 'unconfigured' })
        return
      }
      const { default: create } = await import('./firebaseClient')
      if (!active) return
      const auth = create(firebase)
      client.current = auth
      unsubscribe = auth.subscribe(async (user) => {
        if (!active) return
        clear()
        if (!user) {
          set({ phase: 'signedOut' })
          return
        }
        const controller = new AbortController()
        session.current = { user, controller }
        const email = user.email ?? undefined
        set({ phase: 'checking', email })
        try {
          const response = await send(
            user,
            'status',
            null,
            AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
          )
          const ok = response.ok && (await response.json()).authorized === true
          if (!active || controller.signal.aborted) return
          if (ok) set({ phase: 'authorized', email, uid: user.uid })
          else if (response.status === 403) set({ phase: 'denied', email, message: denied })
          else
            set({
              phase: 'unavailable',
              email,
              message: response.status === 401 ? expired : unavailable,
            })
        } catch {
          if (active && !controller.signal.aborted)
            set({ phase: 'unavailable', email, message: unavailable })
        }
      })
    }
    void init().catch(() => {
      if (active) set({ phase: 'unavailable', message: unavailable })
    })
    const online = () => retry((i) => i + 1)
    window.addEventListener('online', online)
    return () => {
      active = false
      pending.abort()
      unsubscribe?.()
      clear()
      client.current = null
      window.removeEventListener('online', online)
    }
  }, [attempt])

  async function login() {
    if (!client.current || state.phase !== 'signedOut') return
    set({ phase: 'popup' })
    try {
      await client.current.signIn()
    } catch (e) {
      const code = (e as { code?: string }).code
      const message =
        code === 'auth/popup-closed-by-user'
          ? 'Connexion annulée.'
          : code === 'auth/popup-blocked'
            ? 'Autorise les fenêtres de connexion Google dans ton navigateur.'
            : code === 'auth/unauthorized-domain'
              ? 'Ce domaine doit être autorisé dans Firebase Authentication.'
              : 'Connexion Google impossible. Vérifie ta connexion et la configuration Firebase.'
      if (!session.current) set({ phase: 'signedOut', message })
    }
  }
  async function logout() {
    clear()
    set({ phase: 'checking' })
    try {
      await client.current?.signOut()
      set({ phase: 'signedOut' })
    } catch {
      set({ phase: 'unavailable', message: 'Déconnexion incomplète. Réessaie.', email: state.email })
    }
  }
  const request: RiotRequest = async (path, body, signal) => {
    const current = session.current
    if (!current || state.phase !== 'authorized') throw Error('Connexion Google requise.')
    const combined = AbortSignal.any([signal, current.controller.signal])
    const r = await send(current.user, path, body, combined)
    combined.throwIfAborted()
    if (r.status === 401 || r.status === 403 || r.status === 503) {
      const message = r.status === 403 ? denied : r.status === 401 ? expired : unavailable
      set({ phase: r.status === 403 ? 'denied' : 'unavailable', message, email: state.email })
      clear()
      throw Error(message)
    }
    return r
  }
  return (
    <AccessContext.Provider
      value={{ ...state, login, logout, request, retry: () => retry((i) => i + 1) }}
    >
      {children}
    </AccessContext.Provider>
  )
}

export function GoogleAccess() {
  const { phase, email, message, login, logout, retry } = useAccess()
  const signed = phase === 'authorized' || phase === 'denied' || (phase === 'unavailable' && email)
  return (
    <div className="stack googleAccess">
      {signed && (
        <div className="row wrap">
          {phase === 'authorized' ? <ShieldCheck className="green" /> : <ShieldAlert />}
          <strong>{phase === 'authorized' ? 'Accès Riot autorisé' : 'Accès Riot bloqué'}</strong>
          {email && <span>{email}</span>}
        </div>
      )}
      {phase === 'unconfigured' && (
        <div className="notice">
          Connexion Google non configurée. La saisie manuelle et l’OCR restent disponibles.
        </div>
      )}
      {message && (
        <div role="alert" className="notice">
          {message}
        </div>
      )}
      {(phase === 'checking' || phase === 'loading' || phase === 'popup') && (
        <small role="status">
          {phase === 'popup' ? 'Connexion à Google…' : 'Vérification de l’accès…'}
        </small>
      )}
      {phase === 'signedOut' && (
        <button type="button" className="primary" onClick={login}>
          <LogIn />
          Se connecter avec Google
        </button>
      )}
      {signed && (
        <button type="button" onClick={logout}>
          <LogOut />
          Se déconnecter
        </button>
      )}
      {(phase === 'unavailable' || phase === 'unconfigured') && (
        <button type="button" onClick={retry}>
          <RefreshCw />
          Réessayer
        </button>
      )}
    </div>
  )
}
