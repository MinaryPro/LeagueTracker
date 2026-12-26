import type { MatchPlayer } from './model.ts'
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

export function myMatchRank(g: import('./model.ts').Game) {
  const me = g.roster?.find((x) => x.self)
  if (!me || !g.roster || g.result === 'remake') return undefined
  const winner = g.result === 'win' ? me.team : g.roster.find((x) => x.team !== me.team)?.team
  return winner == null ? undefined : rankPlayers(g.roster, winner).find((x) => x.player === me)
}
