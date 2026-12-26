import { z } from 'zod'
export const queues = {
  '420': 'Solo/Duo',
  '440': 'Flex',
  '400': 'Draft',
  '490': 'Partie rapide',
  '450': 'ARAM',
  '700': 'Clash',
}
export type Queue = keyof typeof queues
export const isRanked = (q: Queue) => q === '420' || q === '440'
export const regions = {
  EUW1: 'europe',
  EUN1: 'europe',
  TR1: 'europe',
  RU: 'europe',
  ME1: 'europe',
  NA1: 'americas',
  BR1: 'americas',
  LA1: 'americas',
  LA2: 'americas',
  KR: 'asia',
  JP1: 'asia',
  OC1: 'sea',
  SG2: 'sea',
  TW2: 'sea',
  VN2: 'sea',
}
export const roles = ['Top', 'Jungle', 'Mid', 'ADC', 'Support', 'Inconnu'] as const
export const tiers = [
  'Fer',
  'Bronze',
  'Argent',
  'Or',
  'Platine',
  'Émeraude',
  'Diamant',
  'Master',
  'Grandmaster',
  'Challenger',
] as const
export const divisions = ['IV', 'III', 'II', 'I'] as const
export const tierKeys = [
  'IRON',
  'BRONZE',
  'SILVER',
  'GOLD',
  'PLATINUM',
  'EMERALD',
  'DIAMOND',
  'MASTER',
  'GRANDMASTER',
  'CHALLENGER',
]
export const goals = ['Rang', 'LP', 'CS/min', 'KDA', 'Vision', 'Winrate', 'Parties', 'Tilt max'] as const
export const defaultTags = [
  'Bonne lane',
  'Mauvais positionnement',
  'Bon farm',
  'Mauvaise macro',
  'Bon teamfight',
  'Mauvais focus',
  'Fatigue',
  'Bonne vision',
  'Erreur de draft',
  'Comeback',
  'Concentré',
]
export const uid = () => crypto.randomUUID()
const num = z.number(),
  str = z.string(),
  opt = num.optional(),
  nat = num.int().nonnegative(),
  count = nat.optional(),
  timestamp = nat.max(8640000000000000)
export const queueSchema = z.enum(Object.keys(queues) as Queue[])
export const regionSchema = z.enum(Object.keys(regions) as (keyof typeof regions)[])
export const rankSchema = z.object({ tier: z.enum(tiers), div: z.enum(divisions), lp: nat })
export type Rank = z.infer<typeof rankSchema>
export const sampleSchema = rankSchema.extend({
  queue: queueSchema,
  ts: timestamp,
  source: z.enum(['Riot', 'Manuel', 'Ajustement']),
  reason: str.optional(),
  wins: count,
  losses: count,
  head: str.optional(),
  delta: opt,
})
export type Sample = z.infer<typeof sampleSchema>
const img = str.regex(/^data:image\/(?:png|webp|jpeg|jpg|gif);base64,[A-Za-z0-9+/=\s]+$/i).optional()
export const playerSchema = z.object({
  champion: str.max(80),
  team: nat,
  self: z.boolean(),
  role: z.enum(roles),
  k: nat,
  d: nat,
  a: nat,
  cs: count,
  vision: count,
  damage: count,
  gold: count,
  items: z.array(nat).max(7),
  spells: z.array(nat).max(2),
  runes: z.array(nat).max(12),
})
export type MatchPlayer = z.infer<typeof playerSchema>
export const rosterSchema = z.array(playerSchema).min(1).max(20)
export const timelineSchema = z.object({
  frames: z
    .array(z.object({ minute: nat, allyGold: nat, enemyGold: nat, cs: count, opponentCs: count }))
    .max(240),
  events: z
    .array(z.object({ minute: nat, type: str.max(40), item: count, label: str.max(100) }))
    .max(500),
})
export const detailSchema = z.object({ roster: rosterSchema, timeline: timelineSchema.optional() })
export type MatchDetail = z.infer<typeof detailSchema>
export const gameSchema = z.object({
  id: str,
  ts: timestamp,
  queue: queueSchema,
  matchId: str.optional(),
  champion: str.trim().min(1),
  result: z.enum(['win', 'loss', 'remake']),
  role: z.enum(roles),
  matchup: str.optional(),
  champion2: str.optional(),
  matchup2: str.optional(),
  duration: count,
  k: count,
  d: count,
  a: count,
  tk: count,
  td: count,
  ta: count,
  cs: count,
  csm: opt,
  vision: count,
  dmg: opt,
  gold: count,
  roster: rosterSchema.optional(),
  items: z.array(nat).optional(),
  spells: z.array(nat).optional(),
  runes: z.array(nat).optional(),
  lp: num.int().optional(),
  estimated: z.boolean().optional(),
  placement: nat.min(1).max(10).optional(),
  note: nat.min(1).max(10).optional(),
  tilt: nat.max(10).optional(),
  tags: z.array(str).default([]),
  comment: str.optional(),
  draft: str.optional(),
  screenshot: img,
  reviewed: z.boolean().default(false),
})
export type Game = z.infer<typeof gameSchema>
export const goalSchema = z.object({
  queue: queueSchema,
  metric: z.enum(goals),
  target: num.nonnegative(),
  rank: rankSchema.optional(),
})
export type Goal = z.infer<typeof goalSchema>
export const profileSchema = z.object({
  id: str,
  name: str.trim().min(1),
  queue: queueSchema.default('420'),
  region: regionSchema.default('EUW1'),
  riot: str.default(''),
  tag: str.default(''),
  auto: z.boolean().default(false),
  days: nat.min(1).max(365).default(30),
  puuid: str.optional(),
  season: str.default(''),
  avatar: img,
  banner: img,
  tiltLimit: nat.max(10).default(7),
  lossLimit: nat.default(3),
  games: z.array(gameSchema).default([]),
  samples: z.array(sampleSchema).default([]),
  ignored: z.array(str).default([]),
  synced: z.partialRecord(queueSchema, timestamp).default({}),
  tags: z.array(str).default(defaultTags),
  goals: z.array(goalSchema).default([]),
  counters: z.record(str, z.array(str)).default({}),
  links: z.array(z.object({ name: str, url: z.url({ protocol: /^https?$/ }) })).default([]),
  history: z.array(rankSchema.extend({ season: str })).default([]),
})
export type Profile = z.infer<typeof profileSchema>
export const stateSchema = z.object({
  version: z.literal(1),
  active: str,
  profiles: z.array(profileSchema).min(1),
})
export type State = z.infer<typeof stateSchema>
export const newProfile = (name = 'Mon profil') => profileSchema.parse({ name, id: uid() })
export function initial(): State {
  const p = newProfile()
  return { version: 1, active: p.id, profiles: [p] }
}
export const recent = (a: { ts: number }, b: { ts: number }) => b.ts - a.ts
export const signed = (n?: number) => (n == null ? '—' : (n > 0 ? '+' : '') + n)
export function isoLocal(ts: number) {
  const d = new Date(ts)
  return new Date(ts - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export const day = (ts: number) => isoLocal(ts).slice(0, 10)
export const date = (ts: number) =>
  new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
export const clock = (ts: number) =>
  new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
export const duration = (s?: number) =>
  s == null ? '—' : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
export const number = (s: string) => (s.trim() === '' ? undefined : Number(s.replace(',', '.')))
export const kdaText = (g: Game) => [g.k, g.d, g.a].map((v) => v ?? '–').join(' / ')
export const kp = (g: Game) =>
  g.tk && g.k != null && g.a != null ? Math.round(((g.k + g.a) * 100) / g.tk) : undefined
export const csMin = (g: Game) =>
  g.csm ?? (g.duration && g.cs != null ? (g.cs * 60) / g.duration : undefined)
export const results = { win: 'Victoire', loss: 'Défaite', remake: 'Remake' }
