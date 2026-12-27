import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Heart,
  HeartPulse,
  Shield,
  ShieldPlus,
  Swords as Blades,
  Timer,
  Footprints,
  ShieldCheck,
  Zap,
  Diamond,
  Package,
  ChevronDown,
  X,
  ChevronRight,
  Swords,
  Link2,
  Plus,
  CloudOff,
  LoaderCircle,
} from 'lucide-react'
import { queues, roles, type Game, type Profile, type Queue, type State } from './model'
import type { Sync } from './ranks'
export type Page =
  | 'Dashboard'
  | 'Historique'
  | 'Champions'
  | 'Matchups'
  | 'Progression'
  | 'Sessions'
  | 'Performance'
  | 'Objectifs'
  | 'Paramètres'
export type Modal =
  | { type: 'game'; game?: Game; express?: boolean }
  | { type: 'rank' | 'new' | 'sync' | 'settings' | 'goal' | 'filters' }
  | { type: 'image'; src: string }
  | { type: 'match'; game: Game }
  | { type: 'merge'; data: Sync; queue: Queue }
export type Filter = { days: number; champ: string; role: string }
export const emptyFilter: Filter = { days: 0, champ: '', role: '' }
export type Tracker = {
  p: Profile
  state: State
  page: Page
  go: (page: Page) => void
  open: (modal: Modal | null) => void
  update: (p: Profile, close?: boolean) => Promise<boolean>
  commit: (s: State, backup?: boolean) => Promise<boolean>
  notify: (msg: string) => void
  filter: Filter
  setFilter: (f: Filter) => void
  games: Game[]
  all: Game[]
  demo: boolean
  toggleDemo: () => void
  busy: boolean
  sync: (password?: string) => void
  rememberTeam: (key: string, roster: NonNullable<Game['roster']>) => void
  syncResult: string
}
export const Context = createContext<Tracker>(null!)
export function useTracker() {
  return useContext(Context)
}
export function Dialog({
  title,
  children,
  wide = false,
}: {
  title: string
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const { open } = useTracker()
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={wide ? 'wide' : ''}
      onCancel={() => open(null)}
      onClick={(e) => {
        if (e.target === ref.current) open(null)
      }}
    >
      <div>
        <header className="row spread">
          <h2>{title}</h2>
          <button className="icon" aria-label="Fermer" onClick={() => open(null)}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function Select({
  value,
  onChange,
  label,
  options,
  icon,
}: {
  value: string
  onChange: (v: string) => void
  label: string
  options: Record<string, string> | readonly string[]
  icon?: ReactNode
}) {
  return (
    <span className="select">
      {icon}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {Array.isArray(options)
          ? options.map((o) => <option key={o}>{o}</option>)
          : Object.entries(options).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
      </select>
      <ChevronDown size={14} />
    </span>
  )
}
export function QueueChoice() {
  const { p, update, setFilter } = useTracker()
  return (
    <Select
      icon={<Swords />}
      value={p.queue}
      label="File"
      options={queues}
      onChange={(v) => {
        setFilter(emptyFilter)
        void update({ ...p, queue: v as Queue })
      }}
    />
  )
}
export function Filters() {
  const { all, filter, setFilter } = useTracker()
  return (
    <div className="row wrap filters">
      <QueueChoice />
      <Period />
      <Select
        label="Champion"
        options={{
          '': 'Tous les champions',
          ...Object.fromEntries(all.map((g) => [g.champion, g.champion])),
        }}
        value={filter.champ}
        onChange={(champ) => setFilter({ ...filter, champ })}
      />
      <Select
        label="Rôle"
        options={{ '': 'Tous les rôles', ...Object.fromEntries(roles.map((r) => [r, r])) }}
        value={filter.role}
        onChange={(role) => setFilter({ ...filter, role })}
      />
      {(filter.champ || filter.role || !!filter.days) && (
        <button className="link" onClick={() => setFilter(emptyFilter)}>
          Réinitialiser
        </button>
      )}
    </div>
  )
}
export function Period() {
  const { filter, setFilter } = useTracker()
  return (
    <Select
      label="Période"
      value={String(filter.days)}
      options={{ 0: 'Tout le temps', 7: '7 jours', 30: '30 jours', 90: '90 jours', 365: '1 an' }}
      onChange={(v) => setFilter({ ...filter, days: +v })}
    />
  )
}
export function Empty({
  children,
  icon = <Swords />,
  action,
}: {
  children: ReactNode
  icon?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <i>{icon}</i>
      {children}
      {action}
    </div>
  )
}
export function Next({ to, children = 'Tout voir' }: { to: Page; children?: ReactNode }) {
  const { go } = useTracker()
  return (
    <button className="link" onClick={() => go(to)}>
      {children}
      <ChevronRight size={14} />
    </button>
  )
}
export function Panel({
  title,
  icon,
  action,
  children,
  className = '',
}: {
  title: string
  icon?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={'panel ' + className}>
      <div className="row spread panelHead">
        <h2>
          {icon}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}
export function Add() {
  const { open } = useTracker()
  return (
    <button className="primary" onClick={() => open({ type: 'game' })}>
      <Plus />
      Ajouter une partie
    </button>
  )
}
export function Connect() {
  const { open } = useTracker()
  return (
    <button className="primary" onClick={() => open({ type: 'settings' })}>
      <Link2 />
      Lier mon compte Riot
    </button>
  )
}
export function Spinner() {
  return <LoaderCircle className="spin" />
}
export function Offline() {
  return (
    <span className="row">
      <CloudOff /> Hors ligne
    </span>
  )
}

type Dragon = {
  version: string
  names: Record<string, string>
  items: Record<string, string>
  spells: Record<string, string>
  runes: Record<string, string>
  spellIcons: Record<string, string>
  runeIcons: Record<string, string>
}
const base = 'https://ddragon.leagueoflegends.com/'
export const DragonContext = createContext<Dragon>({
  version: '',
  names: {},
  items: {},
  spells: {},
  runes: {},
  spellIcons: {},
  runeIcons: {},
})
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
export function useDataDragon() {
  const [info, set] = useState<Dragon>({
    version: '',
    names: {},
    items: {},
    spells: {},
    runes: {},
    spellIcons: {},
    runeIcons: {},
  })
  useEffect(() => {
    const get = async (url: string) => {
      const r = await fetch(base + url)
      if (!r.ok) throw Error()
      return r.json()
    }
    async function load() {
      const version = (await get('api/versions.json'))[0]
      if (!/^\d+\.\d+\.\d+$/.test(version)) return
      const data = (file: string) => get('cdn/' + version + '/data/fr_FR/' + file + '.json')
      set((d) => ({ ...d, version }))
      // A missing catalogue must not suppress the other images.
      await Promise.allSettled([
        data('champion').then((champions) => {
          const names: Record<string, string> = {}
          for (const c of Object.values<{ id: string; name: string }>(champions.data)) {
            names[key(c.name)] = c.id
            names[key(c.id)] = c.id
          }
          names.monkeyking = 'MonkeyKing'
          names.wukong = 'MonkeyKing'
          set((d) => ({ ...d, names }))
        }),
        data('item').then((items) => {
          const labels = Object.fromEntries(
            Object.entries<{ name: string }>(items.data).map(([k, v]) => [k, v.name]),
          )
          set((d) => ({ ...d, items: labels }))
        }),
        data('summoner').then((spells) => {
          const all = Object.values<{ key: string; name: string; image: { full: string } }>(spells.data)
          const labels = Object.fromEntries(all.map((s) => [s.key, s.name]))
          const spellIcons = Object.fromEntries(all.map((s) => [s.key, s.image.full]))
          set((d) => ({ ...d, spells: labels, spellIcons }))
        }),
        data('runesReforged').then((paths) => {
          const runes: Record<string, string> = {},
            runeIcons: Record<string, string> = {}
          for (const path of paths)
            for (const slot of path.slots)
              for (const r of slot.runes) {
                runes[r.id] = r.name
                runeIcons[r.id] = r.icon
              }
          set((d) => ({ ...d, runes, runeIcons }))
        }),
      ])
    }
    load().catch(() => {})
  }, [])
  return info
}
export function Portrait({ name }: { name: string }) {
  const { version, names } = useContext(DragonContext)
  const id = names[key(name)]
  const [failed, setFailed] = useState('')
  const hue = Array.from(name).reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 0)
  return (
    <span
      className="portrait"
      title={name}
      style={{
        background:
          'linear-gradient(140deg,hsl(' + hue + ' 46% 37%),hsl(' + ((hue + 45) % 360) + ' 43% 18%))',
      }}
    >
      {id && id !== failed ? (
        <img
          alt={name}
          crossOrigin="anonymous"
          loading="lazy"
          src={base + 'cdn/' + version + '/img/champion/' + id + '.png'}
          onError={() => setFailed(id)}
        />
      ) : (
        name.slice(0, 2).toUpperCase()
      )}
    </span>
  )
}

// Stat shards aren't part of Data Dragon's runesReforged catalogue.
const shards: Record<number, [string, typeof Heart]> = {
  5001: ['PV par niveau', HeartPulse],
  5002: ['Armure', Shield],
  5003: ['Résistance magique', ShieldPlus],
  5005: ['Vitesse d’attaque', Zap],
  5007: ['Accélération de compétence', Timer],
  5008: ['Force adaptative', Blades],
  5010: ['Vitesse de déplacement', Footprints],
  5011: ['PV', Heart],
  5013: ['Ténacité et résistance aux ralentissements', ShieldCheck],
}
export function GearIcon({ kind, id }: { kind: 'items' | 'spells' | 'runes'; id: number }) {
  const d = useContext(DragonContext)
  const [failed, setFailed] = useState('')
  const shard = kind === 'runes' ? shards[id] : undefined
  const name =
    d[kind][id] || shard?.[0] || { items: 'Objet', spells: 'Sort', runes: 'Rune' }[kind] + ' ' + id
  const Icon = shard?.[1] ?? { items: Package, spells: Zap, runes: Diamond }[kind]
  const path =
    kind === 'items'
      ? d.version && 'cdn/' + d.version + '/img/item/' + id + '.png'
      : kind === 'spells'
        ? d.spellIcons[id] && 'cdn/' + d.version + '/img/spell/' + d.spellIcons[id]
        : d.runeIcons[id] && 'cdn/img/' + d.runeIcons[id]
  return (
    <span
      className={'gearIcon ' + kind + (shard ? ' shard' : '')}
      title={name}
      role="img"
      aria-label={name}
    >
      {path && failed !== path ? (
        <img
          crossOrigin="anonymous"
          loading="lazy"
          alt=""
          src={base + path}
          onError={() => setFailed(path)}
        />
      ) : (
        <Icon aria-hidden="true" />
      )}
    </span>
  )
}
export function GearStrip({
  g,
  compact = false,
}: {
  g: Pick<Game, 'items' | 'spells' | 'runes'>
  compact?: boolean
}) {
  return (
    <span className={'gearStrip ' + (compact ? 'compact' : '')}>
      {g.items?.map((id, i) => (
        <GearIcon key={'i' + i} kind="items" id={id} />
      ))}
      {!compact && g.spells?.map((id, i) => <GearIcon key={'s' + i} kind="spells" id={id} />)}
      {!compact && g.runes?.slice(0, 2).map((id, i) => <GearIcon key={'r' + i} kind="runes" id={id} />)}
    </span>
  )
}
export function ChampionsList() {
  const { names } = useContext(DragonContext),
    { p } = useTracker()
  return (
    <datalist id="champions">
      {[...new Set([...Object.values(names), ...p.games.map((g) => g.champion)])].sort().map((name) => (
        <option key={name}>{name}</option>
      ))}
    </datalist>
  )
}
