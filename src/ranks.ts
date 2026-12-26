import {
  tiers,
  divisions,
  recent,
  type Rank,
  type Sample,
  type Profile,
  type Queue,
  type Game,
} from './model.ts'

export const apex = (tier: Rank['tier']) => tiers.indexOf(tier) >= 7
export const points = (r: Rank) =>
  apex(r.tier) ? 2800 + r.lp : tiers.indexOf(r.tier) * 400 + divisions.indexOf(r.div) * 100 + r.lp
export const rankName = (r?: Rank) => (r ? r.tier + (apex(r.tier) ? '' : ' ' + r.div) : 'Non classé')
export function move(r: Rank, delta: number): Rank {
  const n = Math.max(0, points(r) + delta)
  if (n >= 2800) return { tier: apex(r.tier) ? r.tier : 'Master', div: 'I', lp: n - 2800 }
  return { tier: tiers[Math.floor(n / 400)], div: divisions[Math.floor(n / 100) % 4], lp: n % 100 }
}
export function timeline(p: Profile, q: Queue) {
  const events: (Game | Sample)[] = [...p.games, ...p.samples]
    .filter((x) => x.queue === q)
    .sort((a, b) => a.ts - b.ts)
  const series: { ts: number; value: number; rank: Rank; source: string }[] = []
  let rank: Rank | undefined
  let uncertain = false
  for (const e of events) {
    if ('tier' in e) {
      rank = e.source === 'Ajustement' && rank && e.delta != null ? move(rank, e.delta) : e
      if (e.source !== 'Ajustement') uncertain = false
    } else {
      if (!rank || e.result === 'remake') continue
      if (e.lp == null) {
        uncertain = true
        continue
      }
      rank = move(rank, e.lp)
      uncertain = true
    }
    series.push({ ts: e.ts, value: points(rank), rank, source: 'tier' in e ? e.source : 'Projection' })
  }
  return { rank, series, uncertain }
}
export type Sync = {
  puuid: string
  games: Game[]
  sample?: Sample
  ids: string[]
  ts: number
  more: boolean
}
// Only two consecutive Riot observations with matching game counters can bound a single result.
export function merge(p: Profile, q: Queue, data: Sync, links: Record<string, string> = {}): Profile {
  if (p.puuid && p.puuid !== data.puuid) throw Error('Compte Riot différent. Crée un autre profil.')
  const prev = p.samples.filter((x) => x.queue === q).sort(recent)[0],
    next = data.sample
  const known = new Set([...p.games.map((g) => g.matchId), ...p.ignored])
  const incoming = data.games.filter((g) => {
    if (g.queue !== q || !g.matchId || known.has(g.matchId)) return false
    known.add(g.matchId)
    return true
  })
  const used = new Set<string>()
  const added = incoming.map((g) => {
    const manual = p.games.find(
      (m) => !m.matchId && m.queue === q && !used.has(m.id) && m.id === links[g.matchId!],
    )
    if (manual) used.add(manual.id)
    const result = manual
      ? {
          ...g,
          id: manual.id,
          placement: manual.placement,
          note: manual.note,
          tilt: manual.tilt,
          tags: manual.tags,
          comment: manual.comment,
          draft: manual.draft,
          screenshot: manual.screenshot,
          reviewed: manual.reviewed,
          lp: g.result === 'remake' ? 0 : manual.lp,
        }
      : g
    if (
      !data.more &&
      prev?.source === 'Riot' &&
      next &&
      result.lp == null &&
      g.result !== 'remake' &&
      next.ts - prev.ts < 86400000 &&
      g.ts > prev.ts &&
      g.ts <= next.ts &&
      incoming.length === 1 &&
      data.ids[0] === g.matchId &&
      (prev.head ? data.ids[1] === prev.head : data.ids.length === 1) &&
      next.wins === Number(prev.wins) + Number(g.result === 'win') &&
      next.losses === Number(prev.losses) + Number(g.result === 'loss')
    ) {
      const delta = points(next) - points(prev)
      if (Math.abs(delta) <= 60 && delta !== 0 && delta > 0 === (g.result === 'win'))
        return { ...result, lp: delta, estimated: true }
    }
    return result
  })
  return {
    ...p,
    puuid: data.puuid,
    games: [...p.games.filter((g) => !used.has(g.id)), ...added].sort(recent),
    samples: next && !data.more ? [next, ...p.samples] : p.samples,
    synced: data.more ? p.synced : { ...p.synced, [q]: data.ts },
  }
}
