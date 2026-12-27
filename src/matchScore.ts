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

// Individual metrics use the selected opponent, including any manual lane correction.
// Team KDA and participation require the full team, unless its totals were recorded.
export function duelStats(g: Game) {
  const me = g.roster?.find((p) => p.self)
  const { opponent } = lane(g)
  const normalize = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')
  const enemies = me ? g.roster?.filter((p) => p.team !== me.team) : undefined
  const rival = opponent
    ? enemies?.find((p) => normalize(p.champion) === normalize(opponent))
    : undefined
  const allies = me ? g.roster?.filter((p) => p.team === me.team) : undefined
  const total = (players: MatchPlayer[] | undefined, stat: 'k' | 'd' | 'a') =>
    players?.length === 5 ? players.reduce((sum, p) => sum + p[stat], 0) : undefined
  const team = (k?: number, d?: number, a?: number) => ({
    kills: k,
    totals: [k, d, a].some((n) => n != null) ? [k, d, a].map((n) => n ?? '–').join(' / ') : undefined,
    ratio: k != null && a != null && d != null ? (k + a) / Math.max(d, 1) : undefined,
  })
  const ownTeam = team(
    g.tk ?? total(allies, 'k'),
    g.td ?? total(allies, 'd'),
    g.ta ?? total(allies, 'a'),
  )
  const otherTeam = team(total(enemies, 'k'), total(enemies, 'd'), total(enemies, 'a'))
  const participation = (kills?: number, k?: number, a?: number) =>
    kills && k != null && a != null ? Math.round(((k + a) * 100) / kills) : undefined
  return {
    ownTeam,
    otherTeam,
    player: {
      kp: participation(ownTeam.kills, g.k ?? me?.k, g.a ?? me?.a),
      cs: g.cs ?? me?.cs,
      vision: g.vision ?? me?.vision,
      damage: g.dmg ?? (me?.damage == null ? undefined : me.damage / 1000),
      gold: g.gold ?? me?.gold,
    },
    rival: rival && {
      kp: participation(otherTeam.kills, rival.k, rival.a),
      cs: rival.cs,
      vision: rival.vision,
      damage: rival.damage == null ? undefined : rival.damage / 1000,
      gold: rival.gold,
    },
  }
}
