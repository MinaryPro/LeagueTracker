import type { Game, MatchPlayer } from './model.ts'
// Relative, explainable match score (not official Riot or OP.GG rating).
export function rankPlayers(players: MatchPlayer[], winningTeam: number) {
  const metric = (p: MatchPlayer) => ({
    kda: (p.k + p.a) / Math.max(1, p.d),
    kp:
      (p.k + p.a) /
      Math.max(
        1,
        players.filter((q) => q.team === p.team).reduce((a, q) => a + q.k, 0),
      ),
    damage: p.damage,
    gold: p.gold,
    cs: p.cs,
    vision: p.vision,
  })
  const weights = { kda: 30, kp: 25, damage: 20, gold: 10, cs: 5, vision: 10 }
  const rated = players
    .map((p) => {
      const comparable = players.filter((q) => q.role === p.role)
      const roleGroup = comparable.length >= 2 && p.role !== 'Inconnu' ? comparable : players
      const own = metric(p)
      let sum = 0,
        weight = 0
      for (const k of Object.keys(weights) as (keyof typeof weights)[]) {
        const group = k === 'kda' || k === 'kp' ? players : roleGroup
        const vals = group.map((q) => metric(q)[k]).filter((v): v is number => v != null)
        const value = own[k]
        if (value == null || !vals.length) continue
        const max = Math.max(...vals)
        sum += weights[k] * (max === 0 ? 0 : value / max)
        weight += weights[k]
      }
      return { player: p, score: weight ? Math.round((sum / weight) * 1000) / 100 : 0 }
    })
    .sort((a, b) => b.score - a.score)
  return rated.map((r, i) => ({
    ...r,
    rank: i + 1,
    award:
      r === rated.find((x) => x.player.team === winningTeam)
        ? 'MVP'
        : r === rated.find((x) => x.player.team !== winningTeam)
          ? 'ACE'
          : undefined,
  }))
}

// The same immutable roster feeds the journal, statistics and both scoreboard views.
const cache = new WeakMap<
  MatchPlayer[],
  { result: Game['result']; rows: ReturnType<typeof rankPlayers> }
>()
export function matchRatings(roster: MatchPlayer[], result: Game['result']) {
  if (result === 'remake' || roster.length !== 10) return []
  const cached = cache.get(roster)
  if (cached?.result === result) return cached.rows
  const self = roster.filter((x) => x.self)
  if (self.length !== 1 || new Set(roster.map((x) => x.team)).size !== 2) return []
  const enemies = roster.filter((x) => x.team !== self[0].team)
  if (enemies.length !== 5) return []
  const rows = rankPlayers(roster, result === 'win' ? self[0].team : enemies[0].team)
  cache.set(roster, { result, rows })
  return rows
}

export function myMatchRank(g: Pick<Game, 'roster' | 'result'>) {
  return g.roster ? matchRatings(g.roster, g.result).find((x) => x.player.self) : undefined
}

export function lane(g: Game) {
  const me = g.roster?.find((x) => x.self)
  const role = g.role === 'Inconnu' ? me?.role : g.role
  const other = role === 'ADC' ? 'Support' : role === 'Support' ? 'ADC' : undefined
  const find = (ally: boolean, role?: Game['role']) =>
    me && role && role !== 'Inconnu'
      ? g.roster?.find((x) => x.role === role && !x.self && (x.team === me.team) === ally)?.champion
      : undefined
  return {
    partner: g.champion2 ?? find(true, other),
    opponent: g.matchup ?? find(false, role),
    support: g.matchup2 ?? find(false, other),
  }
}
