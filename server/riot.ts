import { z } from 'zod'
import {
  gameSchema,
  queueSchema,
  regionSchema,
  regions,
  sampleSchema,
  tierKeys,
  tiers,
  isRanked,
  type Game,
} from '../src/model.ts'
import type { Sync } from '../src/ranks.ts'

export const requestSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(32)
      .regex(/^[\p{L}\p{M}\p{N} _.·-]+$/u)
      .refine((n) => !['.', '..'].includes(n)),
    tag: z
      .string()
      .trim()
      .regex(/^[\p{L}\p{N}]{1,10}$/u),
    region: regionSchema,
    queue: queueSchema,
    since: z.number().int().nonnegative(),
    known: z.array(z.string().max(64)).max(5000),
  })
  .strict()

const n = z.number(),
  s = z.string()
const participant = z
  .object({
    puuid: s,
    championName: s,
    teamId: n,
    teamPosition: s.optional(),
    win: z.boolean(),
    gameEndedInEarlySurrender: z.boolean().optional(),
    kills: n,
    assists: n,
    deaths: n,
    totalMinionsKilled: n.optional(),
    neutralMinionsKilled: n.optional(),
    visionScore: n.optional(),
    totalDamageDealtToChampions: n.optional(),
    goldEarned: n.optional(),
    summoner1Id: n.optional(),
    summoner2Id: n.optional(),
    perks: z
      .object({
        styles: z.array(z.object({ selections: z.array(z.object({ perk: n })) })),
        statPerks: z.record(s, n).optional(),
      })
      .optional(),
  })
  .catchall(z.unknown())
const match = z.object({
  metadata: z.object({ matchId: s }),
  info: z.object({
    gameStartTimestamp: n,
    gameDuration: n,
    queueId: n,
    participants: z.array(participant),
  }),
})
const positions: Record<string, Game['role']> = {
  TOP: 'Top',
  JUNGLE: 'Jungle',
  MIDDLE: 'Mid',
  BOTTOM: 'ADC',
  UTILITY: 'Support',
}
export function normalize(raw: unknown, puuid: string): Game {
  const {
    metadata: { matchId },
    info: { gameStartTimestamp, gameDuration, queueId, participants },
  } = match.parse(raw)
  const me = participants.find((i) => i.puuid === puuid)
  if (!me) throw Error('participant')
  const team = participants.filter((i) => i.teamId === me.teamId)
  const sum = (field: 'kills' | 'deaths' | 'assists') => team.reduce((v, p) => v + p[field], 0)
  const pick = (pos: string | undefined, ally = false) =>
    pos && positions[pos]
      ? participants.find((i) => i.teamPosition === pos && (i.teamId === me.teamId) === ally)
          ?.championName
      : undefined
  const duo =
    me.teamPosition === 'BOTTOM' ? 'UTILITY' : me.teamPosition === 'UTILITY' ? 'BOTTOM' : undefined
  const remake = gameDuration < 300 && participants.some((p) => p.gameEndedInEarlySurrender)
  return gameSchema.parse({
    id: matchId,
    matchId,
    queue: String(queueId),
    ts: gameStartTimestamp,
    duration: Math.round(gameDuration),
    result: remake ? 'remake' : me.win ? 'win' : 'loss',
    lp: remake ? 0 : undefined,
    champion: me.championName,
    role: positions[me.teamPosition ?? ''] ?? 'Inconnu',
    matchup: pick(me.teamPosition),
    champion2: pick(duo, true),
    matchup2: pick(duo),
    k: me.kills,
    d: me.deaths,
    a: me.assists,
    tk: sum('kills'),
    td: sum('deaths'),
    ta: sum('assists'),
    vision: me.visionScore,
    dmg: me.totalDamageDealtToChampions == null ? undefined : me.totalDamageDealtToChampions / 1000,
    gold: me.goldEarned,
    cs:
      me.totalMinionsKilled == null ? undefined : me.totalMinionsKilled + (me.neutralMinionsKilled ?? 0),
    items: Array.from({ length: 7 }, (_, i) => me['item' + i]).filter(Boolean),
    spells: [me.summoner1Id, me.summoner2Id].filter(Boolean),
    runes: me.perks
      ? [
          ...me.perks.styles.flatMap((st) => st.selections.map((p) => p.perk)),
          ...Object.values(me.perks.statPerks ?? {}),
        ]
      : [],
  })
}
export class ApiError extends Error {
  status: number
  retry?: number
  constructor(status: number, message: string, retry?: number) {
    super(message)
    this.status = status
    this.retry = retry
  }
}
const entry = z.object({ queueType: s, tier: s, rank: s, leaguePoints: n, wins: n, losses: n })
export function riotClient(key: string, call = fetch) {
  const cache = new Map<string, { expires: number; value: unknown }>()
  let blocked = 0
  const times: number[] = []
  async function get(host: string, path: string, ttl = 0): Promise<unknown> {
    const url = 'https://' + host + '.api.riotgames.com' + path
    const now = Date.now(),
      hit = cache.get(url)
    if (hit && hit.expires > now) return hit.value
    while (times.length && times[0] <= now - 120000) times.shift()
    if (times.length >= 90) blocked = Math.max(blocked, times[0] + 120000)
    if (times.length >= 16) blocked = Math.max(blocked, times[times.length - 16] + 1000)
    if (now < blocked)
      throw new ApiError(429, 'Limite de synchronisation.', Math.ceil((blocked - now) / 1000))
    times.push(now)
    const r = await call(url, {
      headers: { 'X-Riot-Token': key },
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    })
    if (r.status === 429) {
      const sec = Math.max(1, Number(r.headers.get('Retry-After')) || 120)
      blocked = Date.now() + sec * 1000
      throw new ApiError(429, 'Quota Riot atteint.', sec)
    }
    if ([401, 403].includes(r.status))
      throw new ApiError(502, 'Clé Riot refusée ou expirée. Vérifie le serveur.')
    if (r.status === 404)
      throw new ApiError(404, 'Compte ou partie introuvable. Vérifie le Riot ID et la région.')
    if (!r.ok) throw new ApiError(502, 'Riot indisponible. Réessaie plus tard.')
    const value = await r.json()
    if (ttl) {
      if (cache.size >= 160) cache.delete(cache.keys().next().value!)
      cache.set(url, { value, expires: now + ttl })
    }
    return value
  }
  return async ({
    name,
    tag,
    region,
    queue,
    known,
    since,
  }: z.infer<typeof requestSchema>): Promise<Sync> => {
    const host = regions[region],
      platform = region.toLowerCase(),
      enc = encodeURIComponent
    const { puuid } = z
      .object({ puuid: s.regex(/^[\w-]+$/) })
      .parse(
        await get(
          host === 'sea' ? 'asia' : host,
          '/riot/account/v1/accounts/by-riot-id/' + enc(name) + '/' + enc(tag),
          600000,
        ),
      )
    const start = Math.floor(Math.max(since, Date.now() - 365 * 86400000) / 1000)
    const ids: string[] = []
    for (let page = 0; page < 10; page++) {
      const batch = z
        .array(s.regex(/^[\w-]+$/))
        .parse(
          await get(
            host,
            '/lol/match/v5/matches/by-puuid/' +
              puuid +
              '/ids?queue=' +
              queue +
              '&startTime=' +
              start +
              '&start=' +
              page * 100 +
              '&count=100',
            3000,
          ),
        )
      ids.push(...batch)
      if (batch.length < 100) break
      if (page === 9) throw new ApiError(400, 'Trop de parties. Réduis la période.')
    }
    const seen = new Set(known),
      missing = [...new Set(ids)].filter((id) => !seen.has(id))
    const games: Game[] = []
    const more = missing.length > 8
    for (const id of missing.slice(0, 8)) {
      const g = normalize(await get(host, '/lol/match/v5/matches/' + id, 3600000), puuid)
      if (g.queue !== queue || g.matchId !== id) throw Error('match')
      games.push(g)
    }
    const data: Sync = { puuid, games, ids, more, ts: Date.now() }
    if (!more && isRanked(queue)) {
      const league = entry.array().parse(await get(platform, '/lol/league/v4/entries/by-puuid/' + puuid))
      const row = league.find(
        (l) => l.queueType === (queue === '420' ? 'RANKED_SOLO_5x5' : 'RANKED_FLEX_SR'),
      )
      if (row)
        data.sample = sampleSchema.parse({
          queue,
          ts: data.ts,
          source: 'Riot',
          tier: tiers[tierKeys.indexOf(row.tier)],
          div: row.rank,
          lp: row.leaguePoints,
          wins: row.wins,
          losses: row.losses,
          head: ids[0],
        })
    }
    return data
  }
}
