import { openDB } from 'idb'
import { z } from 'zod'
import {
  uid,
  initial,
  stateSchema,
  detailSchema,
  type MatchDetail,
  profileSchema,
  tiers,
  tierKeys,
  recent,
  type State,
  type Rank,
  type Queue,
  type Profile,
} from './model.ts'

const db = () =>
  openDB('minary-tracker', 1, {
    upgrade(db) {
      db.createObjectStore('journal')
    },
  })
let revision = 0
export async function load(): Promise<State> {
  const conn = await db()
  try {
    const record = await conn.get('journal', 'active')
    revision = record?.revision ?? 0
    return record ? stateSchema.parse(record.state) : initial()
  } finally {
    conn.close()
  }
}
export type JournalBaseline = {
  generation: string
  hash: string
  profiles?: (readonly [string, string])[]
}
export async function journalBaseline(uid: string): Promise<JournalBaseline | undefined> {
  const conn = await db()
  try {
    const tx = conn.transaction('journal')
    const record = await tx.store.get('active')
    if ((record?.revision ?? 0) !== revision)
      throw new RangeError('Journal modifié dans un autre onglet. Recharge cette page.')
    return await tx.store.get('firebase-baseline:' + uid)
  } finally {
    conn.close()
  }
}
export async function cloudBackup(uid: string): Promise<State | undefined> {
  const conn = await db()
  try {
    const backup = await conn.get('journal', 'firebase-backup:' + uid)
    return backup === undefined ? undefined : stateSchema.parse(backup)
  } finally {
    conn.close()
  }
}
export async function saveBaseline(uid: string, baseline: JournalBaseline) {
  const conn = await db()
  try {
    await conn.put('journal', baseline, 'firebase-baseline:' + uid)
  } finally {
    conn.close()
  }
}
export async function save(
  state: State,
  backup = false,
  cloud?: { uid: string; baseline: JournalBaseline },
) {
  const validated = stateSchema.safeParse(state)
  if (!validated.success)
    throw Error('Données invalides. Vérifie le champ ' + validated.error.issues[0].path.join('.') + '.')
  const conn = await db()
  try {
    const tx = conn.transaction('journal', 'readwrite')
    const record = await tx.store.get('active')
    if ((record?.revision ?? 0) !== revision)
      throw Error('Modifications dans un autre onglet. Recharge la page.')
    if (backup) await tx.store.put(record?.state ?? initial(), 'backup')
    await tx.store.put({ state: validated.data, revision: revision + 1 }, 'active')
    if (cloud) {
      await tx.store.put(record?.state ?? initial(), 'firebase-backup:' + cloud.uid)
      await tx.store.put(cloud.baseline, 'firebase-baseline:' + cloud.uid)
    }
    await tx.done
    revision++
  } finally {
    conn.close()
  }
}
export async function restore() {
  const conn = await db()
  try {
    const backup = await conn.get('journal', 'backup')
    if (!backup) throw Error('Aucune sauvegarde avant import.')
    return stateSchema.parse(backup)
  } finally {
    conn.close()
  }
}
export function download(state: State) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'minary-' + new Date().toISOString().slice(0, 10) + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
const str = z.string()
const oldRank = z.object({
  rank: str,
  div: str.nullish(),
  lp: z.coerce.number().default(0),
  season: str.optional(),
})
function rank(r: z.infer<typeof oldRank>): Rank {
  const t = tierKeys.indexOf(r.rank.toUpperCase())
  if (t < 0) throw Error('Rang inconnu')
  return { tier: tiers[t], div: (r.div || 'I') as Rank['div'], lp: r.lp }
}
const oldProfile = z.object({
  setup: z.object({
    name: str,
    queue: str.optional(),
    season: str.optional(),
    profileIcon: str.optional(),
    bgImage: str.optional(),
    initialRank: oldRank.optional(),
    goalRank: str.optional(),
  }),
  currentRank: oldRank.optional(),
  games: z.array(z.object({ ts: z.number(), rankAfter: oldRank.nullish() }).catchall(z.unknown())),
  lpAdjustments: z
    .array(
      z.object({
        ts: z.number(),
        delta: z.number(),
        reason: str.optional(),
        note: str.optional(),
        rankAfter: oldRank,
      }),
    )
    .default([]),
  rankHistory: z.array(oldRank).default([]),
  links: z.array(z.object({ name: str, url: str })).optional(),
  counters: z.record(str, z.array(str)).optional(),
})
function migrate(p: z.infer<typeof oldProfile>): Profile {
  const queue: Queue = /flex/i.test(p.setup.queue || '') ? '440' : '420'
  const games = p.games
    .map((g) => {
      const team = g.teamKda as Record<string, number> | undefined
      const fields = Object.fromEntries(Object.entries(g).filter(([, v]) => v != null))
      return {
        ...fields,
        placement: g.note ?? undefined,
        note: undefined,
        ts: g.ts,
        rankAfter: g.rankAfter,
        id: uid(),
        queue,
        tk: team?.k ?? g.teamk ?? undefined,
        td: team?.d,
        ta: team?.a,
        vision: g.vs ?? undefined,
        lp: g.lpChange ?? undefined,
        tilt: g.tiltNote ?? undefined,
        reviewed: true,
      }
    })
    .sort(recent)
  const samples = []
  if (p.setup.initialRank)
    samples.push({
      ...rank(p.setup.initialRank),
      source: 'Manuel',
      ts: Math.max(0, (games.at(-1)?.ts ?? Date.now()) - 1),
      queue,
    })
  for (const g of games)
    if (g.rankAfter) samples.push({ ...rank(g.rankAfter), source: 'Manuel', ts: g.ts, queue })
  for (const a of p.lpAdjustments)
    samples.push({
      ...rank(a.rankAfter),
      source: 'Manuel',
      reason: [a.reason, a.note].filter(Boolean).join(' · '),
      ts: a.ts,
      delta: a.delta,
      queue,
    })
  if (p.currentRank) samples.push({ ...rank(p.currentRank), source: 'Manuel', ts: Date.now(), queue })
  const local = (url?: string) => (url?.startsWith('data:image/') ? url : undefined)
  return profileSchema.parse({
    name: p.setup.name || 'Profil importé',
    season: p.setup.season,
    id: uid(),
    queue,
    games,
    samples: samples.sort(recent),
    avatar: local(p.setup.profileIcon),
    banner: local(p.setup.bgImage),
    counters: p.counters,
    links: p.links?.filter((l) => /^https?:\/\//i.test(l.url)),
    history: p.rankHistory.filter((r) => r.rank).map((r) => ({ ...rank(r), season: r.season || '' })),
    goals: p.setup.goalRank
      ? [{ queue, metric: 'Rang', rank: rank({ rank: p.setup.goalRank, div: 'IV', lp: 0 }), target: 0 }]
      : [],
  })
}
export function importProfiles(state: State, raw: unknown): State {
  const imported =
    raw && typeof raw === 'object' && 'version' in raw
      ? stateSchema.parse(raw).profiles
      : z
          .object({ profiles: oldProfile.array().min(1) })
          .parse(raw)
          .profiles.map(migrate)
  const extra = imported.map((p) => ({ ...p, auto: false, id: uid(), name: p.name + ' · import' }))
  return { ...state, profiles: [...state.profiles, ...extra], active: extra[0].id }
}

// Independent cache entries never replace or mutate the active journal.
export async function readMatchDetail(key: string): Promise<MatchDetail | undefined> {
  const conn = await db()
  try {
    const row = await conn.get('journal', 'match-detail:' + key)
    if (!row || row.expires < Date.now()) return undefined
    const checked = detailSchema.safeParse(row.data)
    return checked.success ? checked.data : undefined
  } finally {
    conn.close()
  }
}
export async function writeMatchDetail(key: string, data: MatchDetail) {
  const conn = await db()
  try {
    await conn.put(
      'journal',
      { expires: Date.now() + 30 * 86400000, data: detailSchema.parse(data) },
      'match-detail:' + key,
    )
  } finally {
    conn.close()
  }
}

// Match details are a separate cache. Only hydrate the display, never rewrite the journal.
export const detailKey = (p: Profile, id: string) =>
  [p.id, p.puuid ?? p.riot + '#' + p.tag, p.region, id].join('|')

export async function cachedTeams(profile: Profile) {
  const missing = profile.games.filter((g) => g.matchId && !g.roster)
  const teams = new Map<string, MatchDetail['roster']>()
  if (!missing.length) return teams
  const conn = await db()
  try {
    const store = conn.transaction('journal').store
    await Promise.all(
      missing.map(async (g) => {
        const key = detailKey(profile, g.matchId!)
        const row = await store.get('match-detail:' + key)
        if (!row || row.expires < Date.now()) return
        const checked = detailSchema.safeParse(row.data)
        if (checked.success) teams.set(key, checked.data.roster)
      }),
    )
    return teams
  } finally {
    conn.close()
  }
}
