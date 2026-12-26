import { csMin, kp, recent, type Game, type Goal, type Rank } from './model.ts'
import { tiers } from './model.ts'
import { points, apex } from './ranks.ts'
export const fmt = (v?: number, precision = 1) =>
  v == null ? '—' : v.toLocaleString('fr-FR', { maximumFractionDigits: precision })
export const pct = (n?: number) => (n == null ? '—' : fmt(n) + ' %')
const valid = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
function mean(list: (number | undefined)[]) {
  const nums = list.filter(valid)
  return nums.length ? nums.reduce((s, n) => s + n, 0) / nums.length : undefined
}
export function stats(games: Game[]) {
  const real = games.filter((g) => g.result !== 'remake'),
    n = real.length,
    w = real.filter((g) => g.result === 'win').length
  const kills = real.filter((g) => g.k != null && g.d != null && g.a != null)
  const sum = (field: 'k' | 'd' | 'a') => kills.reduce((total, g) => total + g[field]!, 0)
  const teams = real.filter((g) => g.tk != null && g.td != null && g.ta != null)
  const teamKda = teams.length
    ? teams.reduce((total, g) => total + g.tk! + g.ta!, 0) /
      Math.max(
        1,
        teams.reduce((total, g) => total + g.td!, 0),
      )
    : undefined
  const lp = real.map((g) => g.lp).filter(valid)
  let streak = 0
  for (const g of real) {
    if (g.result !== real[0].result) break
    streak++
  }
  let bestWin = 0,
    worstLoss = 0,
    run = 0
  for (const g of real) {
    if (g.result === 'win') {
      run = Math.max(0, run) + 1
      bestWin = Math.max(bestWin, run)
    } else {
      run = Math.min(0, run) - 1
      worstLoss = Math.max(worstLoss, -run)
    }
  }
  return {
    n,
    w,
    l: n - w,
    teamKda,
    bestWin,
    worstLoss,
    top2: real.filter((g) => g.placement && g.placement <= 2).length,
    placement: mean(real.map((g) => g.placement)),
    wr: n ? (w / n) * 100 : undefined,
    streak: streak * (real[0]?.result === 'loss' ? -1 : 1),
    kda: kills.length ? (sum('k') + sum('a')) / Math.max(1, sum('d')) : undefined,
    cs: mean(real.map(csMin)),
    kp: mean(real.map(kp)),
    vision: mean(real.map((g) => g.vision)),
    dmg: mean(real.map((g) => g.dmg)),
    tilt: mean(real.map((g) => g.tilt)),
    note: mean(real.map((g) => g.note)),
    lp: lp.length ? lp.reduce((a, b) => a + b, 0) : undefined,
    known: lp.length,
    kills: mean(kills.map((g) => g.k)),
    deaths: mean(kills.map((g) => g.d)),
    assists: mean(kills.map((g) => g.a)),
  }
}
export type Stats = ReturnType<typeof stats>
export function groups(games: Game[], key: (g: Game) => string | undefined) {
  const buckets = new Map<string, Game[]>()
  for (const g of games) {
    const k = key(g)
    if (!k || g.result === 'remake') continue
    if (!buckets.has(k)) buckets.set(k, [])
    buckets.get(k)!.push(g)
  }
  return Array.from(buckets, ([label, items]) => ({ label, ...stats(items) })).sort((a, b) => b.n - a.n)
}
export function sessions(games: Game[]) {
  const result: Game[][] = []
  for (const g of games.toSorted(recent)) {
    const current = result.at(-1)
    if (!current || current.at(-1)!.ts - (g.ts + (g.duration ?? 0) * 1000) > 3600000) result.push([g])
    else current.push(g)
  }
  return result
}
export function lengthMinutes(s: Game[]) {
  return Math.round((s[0].ts - s.at(-1)!.ts) / 60000 + (s[0].duration ?? 0) / 60)
}
export function patterns(games: Game[]) {
  const loss = new Map<Game, string>(),
    position = new Map<Game, string>(),
    time = new Map<Game, string>()
  for (const s of sessions(games)) {
    let defeats = 0,
      count = 0
    for (const g of s.toReversed()) {
      if (g.result === 'remake') continue
      loss.set(
        g,
        defeats > 1
          ? 'Après 2 défaites ou plus'
          : defeats
            ? 'Après 1 défaite'
            : 'Sans défaite juste avant',
      )
      defeats = g.result === 'loss' ? defeats + 1 : 0
      position.set(g, ++count >= 5 ? '5ᵉ partie ou plus' : 'Partie ' + count)
      const mins = (g.ts - s.at(-1)!.ts) / 60000
      time.set(g, mins < 60 ? '1ʳᵉ heure' : mins < 120 ? '2ᵉ heure' : 'Au-delà de 2 h')
    }
  }
  return {
    Tilt: groups(games, (g) =>
      g.tilt == null
        ? undefined
        : g.tilt < 4
          ? 'Calme · 0 à 3'
          : g.tilt < 7
            ? 'Tendu · 4 à 6'
            : 'Tilt élevé · 7 à 10',
    ),
    'Note personnelle': groups(games, (g) =>
      g.note == null ? undefined : g.note < 5 ? '0 à 4' : g.note < 8 ? '5 à 7' : '8 à 10',
    ),
    'Après une défaite': groups(games, (g) => loss.get(g)),
    'Position en session': groups(games, (g) => position.get(g)),
    'Temps en session': groups(games, (g) => time.get(g)),
    Jour: groups(games, (g) => new Date(g.ts).toLocaleDateString('fr-FR', { weekday: 'long' })),
    'Heure de début': groups(games, (g) => new Date(g.ts).getHours() + ' h'),
    Tags: [...new Set(games.flatMap((g) => g.tags))]
      .map((label) => ({ label, ...stats(games.filter((g) => g.tags.includes(label))) }))
      .filter((s) => s.n),
  }
}
export function correlation(games: Game[]) {
  const pairs = games.filter((g) => g.note != null && g.result !== 'remake')
  const avg = mean(pairs.map((g) => g.note)) ?? 0,
    wr = (stats(pairs).wr ?? 0) / 100
  let xy = 0,
    xx = 0,
    yy = 0
  for (const g of pairs) {
    const x = g.note! - avg,
      y = Number(g.result === 'win') - wr
    xy += x * y
    xx += x * x
    yy += y * y
  }
  return { n: pairs.length, r: pairs.length >= 10 && xx && yy ? xy / Math.sqrt(xx * yy) : undefined }
}
export function advice(games: Game[]) {
  const rows = patterns(games)['Après une défaite']
  const low = rows.find((r) => r.label.startsWith('Après 2')),
    baseline = rows.find((r) => r.label.startsWith('Sans'))
  if (low && baseline && Math.min(low.n, baseline.n) >= 10 && low.wr! + 10 < baseline.wr!)
    return (
      'Teste une pause après deux défaites. Tu gagnes ' +
      pct(low.wr) +
      ' des parties suivantes (' +
      low.n +
      '), contre ' +
      pct(baseline.wr) +
      ' sans défaite juste avant (' +
      baseline.n +
      ').'
    )
  const pool = groups(games, (g) => g.champion)
    .filter((g) => g.n >= 10)
    .sort((a, b) => b.wr! - a.wr!)
  if (pool.length > 1 && pool[0].wr! > pool[1].wr! + 5)
    return (
      'Essaie de privilégier ' +
      pool[0].label +
      ' sur ta prochaine session. Tu as gagné ' +
      pool[0].w +
      ' parties sur ' +
      pool[0].n +
      ' avec ce champion, contre ' +
      pool[1].w +
      ' sur ' +
      pool[1].n +
      ' avec ' +
      pool[1].label +
      '.'
    )
  return 'Note tes parties et ton tilt pour comparer des groupes d’au moins 10 parties. Les écarts observés ne prouvent pas de lien de cause à effet.'
}
export function progress(goal: Goal, s: Stats, rank: Rank | undefined, games: Game[]) {
  const maxTilt = games.filter((g) => g.result !== 'remake' && g.tilt != null).map((g) => g.tilt!)
  const val = {
    Rang: rank && points(rank),
    LP: rank?.lp,
    'CS/min': s.cs,
    KDA: s.kda,
    Vision: s.vision,
    Winrate: s.wr,
    Parties: s.n,
    'Tilt max': maxTilt.length ? Math.max(...maxTilt) : undefined,
  }[goal.metric]
  const target = goal.metric === 'Rang' && goal.rank ? points(goal.rank) : goal.target
  let done = val != null && (goal.metric === 'Tilt max' ? val <= target : val >= target)
  if (goal.metric === 'Rang' && goal.rank && rank && apex(goal.rank.tier)) {
    const diff = tiers.indexOf(rank.tier) - tiers.indexOf(goal.rank.tier)
    done = diff > 0 || (diff === 0 && rank.lp >= goal.rank.lp)
  }
  return {
    val,
    done,
    percent: done
      ? 100
      : val == null || goal.metric === 'Tilt max' || !target
        ? 0
        : Math.min(99, (100 * val) / target),
  }
}
