import { InstallButton, InstallGuide } from './InstallApp'
import { isEmptyJournal, journalAction, combineProfiles, profileHashes } from './journalPolicy'
import type { Manifest } from './journalFirestore'
import { AccessProvider, useAccess } from './access'
import { createRoot } from 'react-dom/client'
import { useState, useEffect, useRef } from 'react'
import {
  BrainCircuit,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronLeft,
  Clock3,
  History,
  LayoutDashboard,
  Menu,
  RefreshCw,
  Settings,
  Shield,
  Swords,
  Target,
  X,
  ArrowUpRight,
} from 'lucide-react'
import {
  type MatchPlayer,
  type Profile,
  type State,
  type Queue,
  queues,
  date,
  clock,
  recent,
} from './model'
import {
  Context,
  type Page,
  type Modal,
  useTracker,
  emptyFilter,
  Add,
  Offline,
  QueueChoice,
  Period,
  DragonContext,
  useDataDragon,
  Filters,
  Spinner,
  Dialog,
  ChampionsList,
} from './ui'
import {
  load,
  save,
  cachedTeams,
  detailKey,
  download,
  journalBaseline,
  saveBaseline,
  cloudBackup,
} from './storage'
import { merge } from './ranks'
import { SyncDialog, MergeDialog, Quota, fetchGames, candidates } from './sync'
import { demoState } from './demo'
import { Dashboard, Progression } from './Dashboard'
import { HistoryPage, Analysis, Goals, GoalDialog } from './Analysis'
import { SettingsPage, RankDialog, ProfileForm, NewProfile } from './Settings'
import { GameDialog } from './GameDialog'
import { MatchDialog } from './MatchDetail'
import './style.css'

const pages = {
  Dashboard: LayoutDashboard,
  Historique: History,
  Champions: Shield,
  Matchups: Swords,
  Progression: ChartNoAxesCombined,
  Sessions: Clock3,
  Performance: BrainCircuit,
  Objectifs: Target,
  Paramètres: Settings,
}
function Shell() {
  const { p, state, commit, go, page, open, busy, sync, demo, toggleDemo, syncResult } = useTracker()
  const [menu, setMenu] = useState(false),
    [online, setOnline] = useState(navigator.onLine)
  const last = p.synced[p.queue]
  useEffect(() => {
    const listen = () => setOnline(navigator.onLine)
    window.addEventListener('online', listen)
    window.addEventListener('offline', listen)
    return () => {
      window.removeEventListener('online', listen)
      window.removeEventListener('offline', listen)
    }
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false)
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement ||
        document.querySelector('dialog') ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey
      )
        return
      if (!busy && e.key === 'n') open({ type: 'game' })
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  return (
    <>
      {menu && <button className="scrim" onClick={() => setMenu(false)} aria-label="Fermer le menu" />}
      <aside className={menu ? 'visible' : ''}>
        <div className="brand">
          <img src="./logo.svg" alt="" />
          MINARY <b>TRACKER</b>
          <button className="mobile icon" aria-label="Replier" onClick={() => setMenu(false)}>
            <ChevronLeft />
          </button>
        </div>
        <div className="profile row">
          <span
            className="avatar"
            style={
              p.avatar
                ? {
                    backgroundImage: 'url(' + p.avatar + ')',
                    backgroundPosition: 'center',
                    backgroundSize: 'cover',
                  }
                : {}
            }
          />
          <div>
            <strong>{p.name}</strong>
            <small>
              {p.region} · {p.riot ? p.riot + '#' + p.tag : 'Profil local'}
            </small>
          </div>
          <ChevronDown size={16} />
          <select
            aria-label="Profil"
            value={p.id}
            disabled={busy}
            onChange={async (e) => {
              const active = e.target.value
              setMenu(false)
              if (!active) open({ type: 'new' })
              else if (await commit({ ...state, active })) go('Dashboard')
            }}
          >
            {state.profiles.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
            <option value="">+ Nouveau profil</option>
          </select>
        </div>
        <nav>
          {(Object.keys(pages) as Page[]).map((label, i) => {
            const Icon = pages[label]
            return (
              <div key={label} className={i === 8 ? 'bottom' : ''}>
                {i === 0 && <h4>Suivi</h4>}
                {i === 4 && <h4>Analyse</h4>}
                {i === 8 && (
                  <div className="links">
                    {p.links.map((l, i) => (
                      <a href={l.url} key={i} target="_blank" rel="noopener noreferrer">
                        {l.name}
                        <ArrowUpRight size={14} />
                      </a>
                    ))}
                  </div>
                )}
                <button
                  className={page === label ? 'active' : ''}
                  aria-current={page === label ? 'page' : undefined}
                  onClick={() => {
                    go(label)
                    setMenu(false)
                  }}
                >
                  <Icon />
                  {label}
                </button>
              </div>
            )
          })}
          <InstallButton closeMenu={() => setMenu(false)} />
        </nav>
        <div className="status">
          {!online ? (
            <Offline />
          ) : (
            <>
              <i className={last ? 'live' : ''} />
              {demo
                ? 'Données fictives'
                : last
                  ? 'Synchro · ' + date(last) + ' ' + clock(last)
                  : 'Mode local'}
            </>
          )}
        </div>
      </aside>
      <main>
        {demo && (
          <div className="demo row spread">
            Démo · Données fictives, modifications temporaires
            <button onClick={toggleDemo}>
              <X />
              Quitter la démo
            </button>
          </div>
        )}
        <header className="top row spread">
          <div className="row">
            <button className="mobile icon" aria-label="Menu" onClick={() => setMenu(true)}>
              <Menu />
            </button>
            <h1>{page}</h1>
          </div>
          <div className="row actions">
            <button
              className="sync"
              aria-label="Synchroniser"
              disabled={busy || !online || demo}
              onClick={() => sync()}
            >
              {busy ? <Spinner /> : <RefreshCw />}
              <span>{busy ? 'Import en cours' : 'Synchroniser'}</span>
            </button>
            <Add />
          </div>
        </header>
        {!demo && syncResult && (
          <div
            className="notice"
            role="status"
            aria-label="Résultat de la synchronisation Riot"
            style={{ marginBottom: 16 }}
          >
            {syncResult}
          </div>
        )}
        {page === 'Dashboard' ? (
          <Dashboard />
        ) : page === 'Paramètres' ? (
          <SettingsPage />
        ) : (
          <>
            {page === 'Objectifs' || page === 'Progression' ? (
              <div className="row bar">
                <QueueChoice />
                {page === 'Progression' && <Period />}
              </div>
            ) : (
              <Filters />
            )}
            {page === 'Historique' ? (
              <HistoryPage />
            ) : page === 'Progression' ? (
              <Progression />
            ) : page === 'Objectifs' ? (
              <Goals />
            ) : (
              <Analysis />
            )}
          </>
        )}
      </main>
    </>
  )
}
function Capture({ src }: { src: string }) {
  const [zoom, set] = useState(1)
  return (
    <Dialog title="Capture" wide>
      <div className="row">
        <button onClick={() => set(Math.max(1, zoom - 0.5))}>−</button>
        <button onClick={() => set(1)}>{zoom * 100} %</button>
        <button onClick={() => set(Math.min(5, zoom + 0.5))}>+</button>
      </div>
      <div className="preview">
        <img style={{ width: zoom * 100 + '%' }} src={src} alt="Capture de fin de partie" />
      </div>
    </Dialog>
  )
}
function Modals({ modal: m }: { modal: Modal }) {
  const { open } = useTracker()
  switch (m.type) {
    case 'install':
      return <InstallGuide />
    case 'match':
      return <MatchDialog game={m.game} />
    case 'game':
      return <GameDialog original={m.game} express={m.express} />
    case 'settings':
      return (
        <Dialog title="Compte Riot">
          <ProfileForm modal />
        </Dialog>
      )
    case 'rank':
      return <RankDialog />
    case 'new':
      return <NewProfile />
    case 'goal':
      return <GoalDialog />
    case 'image':
      return <Capture src={m.src} />
    case 'sync':
      return <SyncDialog />
    case 'merge':
      return <MergeDialog data={m.data} queue={m.queue} />
    case 'filters':
      return (
        <Dialog title="Filtres">
          <div className="stack">
            <Filters />
            <button className="primary" onClick={() => open(null)}>
              Voir les résultats
            </button>
          </div>
        </Dialog>
      )
  }
}
function App({ initial }: { initial: State }) {
  const [state, set] = useState(initial),
    [page, setPage] = useState<Page>('Dashboard'),
    [modal, open] = useState<Modal | null>(null),
    [filter, setFilter] = useState(emptyFilter),
    [busy, setBusy] = useState(false),
    [message, notify] = useState(''),
    [syncReport, setSyncReport] = useState<{ profile: string; queue: Queue; text: string }>()
  const real = useRef<State | null>(null),
    writing = useRef(false),
    demo = !!real.current
  const [imported, progress] = useState(0),
    [wait, countDown] = useState(0)
  const controller = useRef<AbortController | null>(null)
  const dragon = useDataDragon()
  const p = state.profiles.find((x) => x.id === state.active) ?? state.profiles[0]
  const [teams, setTeams] = useState(new Map<string, MatchPlayer[]>())
  const identity = detailKey(p, '')
  useEffect(() => {
    let active = true
    setTeams(new Map())
    if (!demo)
      void cachedTeams(p)
        .then((rows) => {
          if (active && rows.size) setTeams((prev) => new Map([...rows, ...prev]))
        })
        .catch(() => {})
    return () => {
      active = false
    }
  }, [identity, demo])
  const all = p.games
    .filter((g) => g.queue === p.queue)
    .map((g) => {
      const roster = g.matchId && !g.roster ? teams.get(detailKey(p, g.matchId)) : undefined
      return roster ? { ...g, roster } : g
    })
    .sort(recent)
  const games = all.filter(
    (g) =>
      (!filter.days || Date.now() - g.ts <= filter.days * 86400000) &&
      (!filter.role || filter.role === g.role) &&
      (!filter.champ || filter.champ === g.champion),
  )
  useEffect(() => {
    const id = setTimeout(() => notify(''), 6000)
    return () => clearTimeout(id)
  }, [message])
  function go(to: Page) {
    setPage(to)
    open(null)
    window.scrollTo(0, 0)
  }
  function toggleDemo() {
    if (busy || writing.current) return
    if (real.current) {
      set(real.current)
      real.current = null
    } else {
      real.current = state
      set(demoState())
    }
    setFilter(emptyFilter)
    go('Dashboard')
  }
  async function persist(s: State, backup = false) {
    if (writing.current) return false
    writing.current = true
    try {
      if (!real.current) await save(s, backup)
      set(s)
      if (state.active !== s.active) setFilter(emptyFilter)
      return true
    } catch (e) {
      notify(e instanceof Error ? 'Sauvegarde impossible. ' + e.message : 'Sauvegarde impossible.')
      return false
    } finally {
      writing.current = false
    }
  }
  async function commit(s: State, backup = false) {
    if (busy) {
      notify('Attends la fin de la synchronisation.')
      return false
    }
    return persist(s, backup)
  }
  async function update(profile: Profile, close = false) {
    const ok = await commit({
      ...state,
      profiles: state.profiles.map((x) => (x.id === profile.id ? profile : x)),
    })
    if (ok && close) open(null)
    return ok
  }
  const access = useAccess()
  const [cloudMessage, setCloudMessage] = useState('')
  const [cloudConflict, setCloudConflict] = useState<Manifest>()
  const [cloudBusy, setCloudBusy] = useState(false)
  const cloudRunning = useRef(false)
  const settingsDrafts = useRef(new Set<string>())
  const latest = useRef({ state, busy, modal, demo, uid: access.uid })
  latest.current = { state, busy, modal, demo, uid: access.uid }

  async function syncJournal(intent?: 'publish' | 'local' | 'remote' | 'download' | 'combine') {
    const uid = access.uid
    const usable = () =>
      latest.current.uid === uid &&
      latest.current.state === state &&
      !latest.current.demo &&
      !latest.current.busy &&
      !latest.current.modal &&
      !writing.current
    if (!uid || cloudRunning.current || !usable()) return
    if (!navigator.onLine) {
      setCloudMessage('Hors ligne. La synchronisation reprendra à la reconnexion.')
      return
    }

    cloudRunning.current = true
    setCloudBusy(true)
    try {
      const { journalFirestore, journalHash } = await import('./journalFirestore')
      const cloud = journalFirestore(uid)
      const bytes = new TextEncoder().encode(JSON.stringify(state))
      const [remote, baseline, hash] = await Promise.all([
        cloud.head(),
        journalBaseline(uid),
        journalHash(bytes),
      ])
      if (!usable()) return
      if (intent && intent !== 'publish') {
        if (!remote || remote.generation !== cloudConflict?.generation) {
          setCloudConflict(remote)
          setCloudMessage('Le journal distant a changé. Vérifie les deux versions avant de choisir.')
          return
        }
      }
      const action = journalAction({
        empty: isEmptyJournal(state),
        localHash: hash,
        remoteHash: remote?.hash,
        remoteGeneration: remote?.generation,
        baseHash: baseline?.hash,
        baseGeneration: baseline?.generation,
        publish: intent === 'publish',
      })
      if (intent === 'download' && remote) {
        const copy = await cloud.read(remote)
        if (usable()) download(copy)
        return
      }
      if (intent === 'local' || (intent !== 'remote' && action === 'push')) {
        if (intent === 'local' && remote) {
          const copy = await cloud.read(remote)
          if (!usable()) return
          download(copy)
        }
        const next = await cloud.write(remote, bytes, hash)
        await saveBaseline(uid, { ...next, profiles: await profileHashes(state) })
      } else if (
        remote &&
        (intent === 'remote' || action === 'pull' || action === 'conflict' || intent === 'combine')
      ) {
        const canApply = () => {
          if (!usable()) return false
          if (!settingsDrafts.current.size) return true
          setCloudMessage(
            'Des profils sont disponibles sur Firebase. Enregistre tes modifications en cours ou quitte les paramètres pour les récupérer.',
          )
          return false
        }
        if (!canApply()) return
        if (
          action === 'conflict' &&
          intent !== 'remote' &&
          intent !== 'combine' &&
          !baseline?.profiles
        ) {
          setCloudConflict(remote)
          setCloudMessage(
            'Cet appareil et Firebase ont chacun un journal. Réunis les profils pour les retrouver sur les deux appareils.',
          )
          return
        }
        const incoming = await cloud.read(remote)
        if (!canApply()) return
        const mergeProfiles = intent === 'combine' || (intent !== 'remote' && action === 'conflict')
        const next = mergeProfiles
          ? await combineProfiles(state, incoming, baseline?.profiles)
          : incoming
        if (!next) {
          setCloudConflict(remote)
          setCloudMessage(
            'Un même profil a des modifications incompatibles. Les deux journaux sont conservés. Exporte chaque version avant de choisir.',
          )
          return
        }
        const profiles = await profileHashes(next)
        if (!canApply()) return
        let saved = { generation: remote.generation, hash: remote.hash }
        if (mergeProfiles) {
          const merged = new TextEncoder().encode(JSON.stringify(next))
          const mergedHash = await journalHash(merged)
          if (!canApply()) return
          if (mergedHash !== remote.hash) saved = await cloud.write(remote, merged, mergedHash)
          if (!canApply()) return
        }
        writing.current = true
        try {
          if (intent === 'remote') download(state)
          await save(next, false, { uid, baseline: { ...saved, profiles } })
          set(next)
          setFilter(emptyFilter)
          setSyncReport(undefined)
          notify(
            next.profiles.length === 1
              ? '1 profil récupéré depuis Firebase.'
              : next.profiles.length + ' profils récupérés depuis Firebase.',
          )
        } finally {
          writing.current = false
        }
      } else if (remote && action === 'same') {
        if (baseline?.generation !== remote.generation || !baseline.profiles)
          await saveBaseline(uid, { ...remote, profiles: await profileHashes(state) })
      } else {
        setCloudConflict(undefined)
        setCloudMessage(
          action === 'missing'
            ? 'Journal distant introuvable. Ta copie locale est conservée.'
            : isEmptyJournal(state)
              ? 'Aucun journal dans Firebase. Lance le premier envoi sur l’appareil qui contient tes profils.'
              : 'Aucun journal dans Firebase. Clique sur « Synchroniser le journal » pour envoyer tes profils.',
        )
        return
      }
      if (latest.current.uid === uid) {
        setCloudConflict(undefined)
        setCloudMessage('Journal synchronisé avec Firebase.')
      }
    } catch (error) {
      if (latest.current.uid === uid)
        setCloudMessage(
          (error as { code?: string })?.code === 'permission-denied'
            ? 'Firebase refuse l’accès au journal. Vérifie les règles Firestore.'
            : error instanceof RangeError
              ? error.message
              : 'Synchronisation du journal indisponible. Tes données restent sur cet appareil.',
        )
    } finally {
      cloudRunning.current = false
      setCloudBusy(false)
    }
  }

  const checkJournal = useRef(syncJournal)
  checkJournal.current = syncJournal
  useEffect(() => {
    setCloudConflict(undefined)
    setCloudMessage('')
  }, [access.uid])
  useEffect(() => {
    if (!access.uid || demo || busy || modal) return
    const check = () => {
      if (document.visibilityState === 'visible') void checkJournal.current()
    }
    const timer = window.setTimeout(check, 700)
    const interval = window.setInterval(check, 15000)
    window.addEventListener('online', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearTimeout(timer)
      window.clearInterval(interval)
      window.removeEventListener('online', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [access.uid, state, demo, busy, modal, page])
  async function sync() {
    if (busy || demo || writing.current) return
    const report = (text: string) => setSyncReport({ profile: p.id, queue: p.queue, text })
    setSyncReport(undefined)
    if (!p.riot || !p.tag) {
      report('Renseigne ton compte Riot pour synchroniser.')
      open({ type: 'settings' })
      return
    }
    if (access.phase !== 'authorized') {
      open({ type: 'sync' })
      return
    }
    const abort = new AbortController()
    controller.current = abort
    progress(0)
    setBusy(true)
    open(null)
    try {
      let current = p,
        count = 0,
        retries = 0
      const q = p.queue,
        since = Math.max(0, p.synced[q] ? p.synced[q]! - 2 * 86400000 : Date.now() - p.days * 86400000)
      while (true) {
        let data
        try {
          data = await fetchGames(current, access.request, since, abort.signal)
        } catch (e) {
          if (!(e instanceof Quota) || e.seconds > 125 || ++retries > 3) throw e
          for (let seconds = e.seconds; seconds > 0; seconds--) {
            abort.signal.throwIfAborted()
            countDown(seconds)
            await new Promise((resolve) => setTimeout(resolve, 1000))
          }
          countDown(0)
          continue
        }
        abort.signal.throwIfAborted()
        if (current.puuid && current.puuid !== data.puuid)
          throw Error('Compte différent. Crée un autre profil.')
        if (data.games.some((g) => candidates(current, g).length)) {
          report('Des parties sont à rapprocher de ton historique. Vérifie les correspondances.')
          open({ type: 'merge', data, queue: q })
          return
        }
        const next = merge(current, q, data)
        count += next.games.length - current.games.length
        if (
          !(await persist({ ...state, profiles: state.profiles.map((x) => (x.id === p.id ? next : x)) }))
        )
          return
        progress(count)
        if (!data.more) {
          const result = count
            ? count + (count === 1 ? ' partie importée en ' : ' parties importées en ') + queues[q] + '.'
            : data.ids.length === 0
              ? 'Aucune partie trouvée en ' +
                queues[q] +
                ' depuis le ' +
                date(since) +
                '. Vérifie la file ou élargis la période dans Paramètres.'
              : 'Déjà à jour en ' + queues[q] + '.'
          report(result)
          notify(result)
          return
        }
        if (current.games.length === next.games.length)
          throw Error('Import interrompu. Vérifie la période.')
        current = next
        await new Promise((resolve) => setTimeout(resolve, 1300))
      }
    } catch (e) {
      const result = abort.signal.aborted
        ? 'Synchronisation interrompue. Les lots enregistrés sont conservés.'
        : e instanceof TypeError
          ? 'Serveur inaccessible. Vérifie ta connexion.'
          : e instanceof Error
            ? e.message
            : 'Échec de la synchronisation.'
      report(result)
      notify(result)
    } finally {
      countDown(0)
      controller.current = null
      setBusy(false)
    }
  }
  // Wait for the restored Google session without starting a popup or interrupting a draft.
  const initialSync = useRef(true)
  useEffect(() => {
    if (!initialSync.current || access.phase === 'loading' || access.phase === 'checking') return
    initialSync.current = false
    if (
      access.phase === 'authorized' &&
      p.auto &&
      p.riot &&
      p.tag &&
      navigator.onLine &&
      !modal &&
      !demo &&
      state === initial
    )
      void sync()
  }, [access.phase, modal, demo, state])
  return (
    <Context.Provider
      value={{
        p,
        state,
        go,
        page,
        open,
        commit,
        update,
        notify,
        filter,
        setFilter,
        all,
        games,
        demo,
        toggleDemo,
        busy,
        sync,
        settingsDrafts: settingsDrafts.current,
        cloudJournal: access.uid
          ? {
              message: cloudMessage,
              conflict: !!cloudConflict,
              busy: cloudBusy,
              sync: syncJournal,
              exportBackup: async () => {
                const uid = access.uid!
                try {
                  const backup = await cloudBackup(uid)
                  if (latest.current.uid === uid) {
                    if (backup) download(backup)
                    else notify('Aucune copie avant récupération du journal Firebase.')
                  }
                } catch {
                  notify('Impossible de lire la copie locale précédente.')
                }
              },
            }
          : undefined,
        rememberTeam: (key, roster) => setTeams((prev) => new Map(prev).set(key, roster)),
        syncResult: syncReport?.profile === p.id && syncReport.queue === p.queue ? syncReport.text : '',
      }}
    >
      <DragonContext.Provider value={dragon}>
        <div inert={busy}>
          <Shell />
        </div>
        {busy && (
          <div className="pending">
            <Spinner />
            <span role="status">
              {wait
                ? 'Quota Riot · reprise dans ' + wait + ' s'
                : imported
                  ? imported + ' parties enregistrées…'
                  : 'Synchronisation Riot en cours…'}
            </span>
            <button onClick={() => controller.current?.abort()}>Arrêter</button>
          </div>
        )}
        <ChampionsList />
        {modal && <Modals modal={modal} />}
        {message && (
          <button
            className="toast"
            role="status"
            popover="manual"
            ref={(el) => {
              if (el && typeof el.showPopover === 'function' && !el.matches(':popover-open'))
                el.showPopover()
            }}
            onClick={() => notify('')}
          >
            {message}
            <X />
          </button>
        )}
      </DragonContext.Provider>
    </Context.Provider>
  )
}
// Discard only the obsolete per-tab credential. Never touch the journal or profile stores.
try {
  sessionStorage.removeItem('sync-code')
} catch {
  /* Storage may be restricted. */
}
const root = createRoot(document.getElementById('root')!)
load()
  .then((initial) =>
    root.render(
      <AccessProvider>
        <App initial={initial} />
      </AccessProvider>,
    ),
  )
  .catch(() =>
    root.render(
      <p>
        Impossible d’ouvrir IndexedDB. Autorise le stockage local et recharge la page. Aucune donnée n’a
        été remplacée.
      </p>,
    ),
  )
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {})
