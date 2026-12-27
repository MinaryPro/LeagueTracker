import 'fake-indexeddb/auto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gameSchema, initial, newProfile, type Game, type Sample } from '../src/model.ts'
import { move, points, timeline, merge, type Sync } from '../src/ranks.ts'
import { correlation, patterns, stats, sessions, progress } from '../src/stats.ts'
import { importProfiles, restore, save, load } from '../src/storage.ts'
import { parseText } from '../src/recognize.ts'

const game: Game = gameSchema.parse({
  id: 'm',
  matchId: 'm',
  queue: '420',
  champion: 'Jinx',
  ts: 500,
  role: 'ADC',
  result: 'win',
  k: 1,
  d: 0,
  a: 3,
  tk: 5,
  tilt: 0,
  vision: 0,
  cs: 0,
  duration: 1800,
})
const before: Sample = {
  source: 'Riot',
  ts: 100,
  queue: '420',
  tier: 'Diamant',
  div: 'II',
  lp: 90,
  wins: 5,
  losses: 2,
  head: 'old',
}
const after: Sample = { ...before, ts: 700, lp: 12, div: 'I', wins: 6, head: 'm' }
const batch: Sync = { puuid: 'p', ids: ['m', 'old'], games: [game], ts: 700, more: false, sample: after }
test('les zéros sont des données, les remakes et les statistiques absentes ne diluent pas les moyennes', () => {
  const s = stats([
    game,
    { ...game, result: 'remake', lp: 0, tilt: 10, k: 100 },
    { ...game, tilt: undefined, vision: 20, k: undefined, result: 'loss' },
  ])
  assert.equal(s.n, 2)
  assert.equal(s.wr, 50)
  assert.equal(s.tilt, 0)
  assert.equal(s.vision, 10)
  assert.equal(s.cs, 0)
  assert.equal(s.kda, 4)
  assert.equal(s.kp, 80)
  assert.equal(s.lp, undefined)
  assert.equal(stats([]).wr, undefined)
})
test('franchissement de division, Master+ et seuil de Fer', () => {
  assert.deepEqual(move(before, 22), { tier: 'Diamant', div: 'I', lp: 12 })
  assert.equal(points(move(before, -9000)), 0)
  assert.equal(
    points({ ...after, tier: 'Challenger', lp: 812 }),
    points({ ...after, tier: 'Master', lp: 812 }),
  )
  assert.equal(move({ ...after, tier: 'Grandmaster', lp: 812 }, 25).tier, 'Grandmaster')
  assert.equal(move({ ...after, tier: 'Master', lp: 12 }, -19).tier, 'Diamant')
})
test('une seule victoire confirmée, variation estimée et dernier relevé faisant foi', () => {
  const p = { ...newProfile(), samples: [before] }
  const q = merge(p, '420', batch)
  assert.equal(q.games[0].lp, 22)
  assert.equal(q.games[0].estimated, true)
  assert.equal(timeline(q, '420').rank?.lp, 12)
  assert.equal(timeline(q, '440').rank, undefined)
  const r = merge(
    { ...q, games: [{ ...q.games[0], lp: 0, note: 8, comment: 'gardé', tilt: 0, tags: ['test'] }] },
    '420',
    batch,
  )
  assert.equal(r.games.length, 1)
  assert.equal(r.games[0].comment, 'gardé')
  assert.equal(r.games[0].lp, 0)
  assert.throws(() => merge(q, '420', { ...batch, puuid: 'other' }))
})
test('pas de répartition de LP en cas de trou, de décalage, de remise à zéro ou de plusieurs parties', () => {
  const p = { ...newProfile(), samples: [before] }
  for (const diff of [
    { ids: ['m', 'gap', 'old'] },
    { sample: { ...after, wins: 3 } },
    { more: true },
    { games: [game, { ...game, matchId: 'b' }] },
    { sample: { ...after, ts: 999999999 } },
  ]) {
    const next = merge(p, '420', { ...batch, ...diff })
    assert.equal(next.games[0].lp, undefined)
  }
  assert.equal(merge({ ...p, ignored: ['m'] }, '420', batch).games.length, 0)
})
test('rapprochement explicite et dédoublonnage par profil', () => {
  const manual = {
    ...game,
    matchId: undefined,
    id: 'local',
    note: 10,
    lp: 0,
    tags: ['gg'],
    comment: 'test',
    reviewed: true,
  }
  const p = { ...newProfile(), games: [manual] }
  assert.equal(merge(p, '420', batch).games.length, 2)
  const next = merge(p, '420', { ...batch, games: [game, game] }, { m: 'local' })
  assert.equal(next.games.length, 1)
  assert.equal(next.games[0].note, 10)
  assert.equal(next.games[0].lp, 0)
  assert.equal(next.games[0].matchId, 'm')
  assert.equal(next.games[0].reviewed, true)
})
test('agrégations par session, seuil de corrélation et objectif de tilt à zéro', () => {
  const list = Array.from({ length: 10 }, (_, i): Game => ({
    ...game,
    ts: i * 2200000,
    result: i % 3 === 2 ? 'win' : 'loss',
    note: i % 3 === 2 ? 10 : 4,
  }))
  assert.equal(sessions([...list, { ...game, ts: 40000000 }]).length, 2)
  assert.equal(patterns(list)['Après une défaite'].find((x) => x.label.includes('2 défaites'))?.w, 3)
  assert.equal(correlation(list.slice(1)).r, undefined)
  assert.ok(Math.abs(correlation(list).r! - 1) < 1e-12)
  assert.equal(
    progress({ queue: '420', metric: 'Tilt max', target: 0 }, stats(list), undefined, list).done,
    true,
  )
})
test('OCR et texte collé, refus de choisir entre deux KDA', () => {
  assert.deepEqual(
    parseText('Jinx · Victoire · 12/0/8 · 32:14 · 241 CS · +22 LP · 19,5 k dmg', ['Jinx']),
    { champion: 'Jinx', result: 'win', k: 12, d: 0, a: 8, duration: 1934, cs: 241, lp: 22, dmg: 19.5 },
  )
  assert.equal(parseText('5/2/0 et 6/4/2').k, undefined)
})
test('migration JSON v4, restauration atomique IndexedDB, base historique intacte', async () => {
  const state = initial()
  const oldRank = { rank: 'Gold', div: 'III', lp: 0 }
  const raw = {
    profiles: [
      {
        setup: { name: 'Legacy', initialRank: oldRank, goalRank: 'Diamond' },
        currentRank: oldRank,
        counters: { Jinx: ['Caitlyn'] },
        links: [{ name: 'lol', url: 'https://example.com' }],
        rankHistory: [{ ...oldRank, season: '2025' }],
        games: [
          {
            id: 3,
            ts: 123456,
            champion: 'Jinx',
            role: 'ADC',
            k: 0,
            a: 0,
            d: 0,
            teamKda: { k: 0, d: 0, a: 0 },
            lpChange: 0,
            result: 'loss',
            vs: 0,
            tiltNote: 0,
            note: 1,
            rankAfter: oldRank,
            screenshot: 'data:image/png;base64,AAAA',
          },
        ],
      },
    ],
  }
  const next = importProfiles(state, raw)
  assert.equal(next.profiles[1].games[0].note, undefined)
  assert.equal(stats(next.profiles[1].games).top2, 1)
  assert.equal(next.profiles[1].games[0].tilt, 0)
  assert.equal(next.profiles[1].games[0].vision, 0)
  assert.equal(next.profiles[1].samples[0].tier, 'Or')
  assert.equal(state.profiles.length, 1)
  await save(state)
  await save(next, true)
  assert.equal((await restore()).active, state.active)
  assert.equal((await load()).profiles.length, 2)
  assert.equal(importProfiles(state, JSON.parse(JSON.stringify(next))).profiles.length, 3)
  assert.throws(() => importProfiles(state, { profiles: [{}] }))
  assert.equal(
    (await indexedDB.databases()).some((x) => x.name === 'mlt_db'),
    false,
  )
})

test('MVP et ACE sont attribués une fois, score borné, sans dépendance de Riot', async () => {
  const { rankPlayers } = await import('../src/matchScore.ts')
  const players = Array.from({ length: 10 }, (_, i) => ({
    champion: 'Champion' + i,
    team: i < 5 ? 100 : 200,
    self: i === 0,
    role: 'Top' as const,
    k: i,
    d: 1,
    a: 3,
    items: [],
    spells: [],
    runes: [],
    gold: 1000 + i * 100,
  }))
  const result = rankPlayers(players, 100)
  assert.equal(result.length, 10)
  assert.equal(result.filter((r) => r.award === 'MVP').length, 1)
  assert.equal(result.find((r) => r.award === 'MVP')?.player.team, 100)
  assert.equal(result.find((r) => r.award === 'ACE')?.player.team, 200)
  assert.ok(result.every((r) => r.score >= 0 && r.score <= 10))
})

test('note et place Minary indépendantes du débrief et des corrections manuelles', async () => {
  const { demoState } = await import('../src/demo.ts')
  const { myMatchRank, lane } = await import('../src/matchScore.ts')
  const g = demoState().profiles[0].games[0]
  const initial = structuredClone(g)
  const score = myMatchRank(g)!
  assert.ok(score.score > 0 && score.score <= 10)
  assert.equal(stats([g]).minary, score.score)
  assert.equal(stats([g]).placement, score.rank)
  assert.equal(stats([g]).note, undefined)
  const corrected = { ...g, placement: 10, note: 3, matchup: 'Jhin' }
  assert.equal(stats([corrected]).note, 3)
  assert.equal(stats([corrected]).placement, 10)
  assert.equal(stats([corrected]).minary, score.score)
  assert.equal(stats([corrected]).top2, 0)
  assert.deepEqual(lane(corrected), { partner: 'Nami', opponent: 'Jhin', support: 'Lux' })
  assert.equal(myMatchRank({ ...g, result: 'remake' }), undefined)
  assert.equal(myMatchRank({ ...g, roster: g.roster!.slice(0, 9) }), undefined)
  assert.equal(myMatchRank({ ...g, roster: g.roster!.map((p) => ({ ...p, self: false })) }), undefined)
  assert.deepEqual(g, initial)
})

test('graphiques du duel, unités, zéros, vis-à-vis corrigé et données incomplètes', async () => {
  const { duelStats } = await import('../src/matchScore.ts')
  const { demoState } = await import('../src/demo.ts')
  const g = demoState().profiles[0].games[0]
  const original = structuredClone(g)
  const values = duelStats({ ...g, vision: 0, cs: 0, dmg: 0, gold: 0, k: 0, a: 0 })
  assert.deepEqual(values.player, { kp: 0, vision: 0, cs: 0, damage: 0, gold: 0 })
  assert.equal(values.rival?.damage, g.roster![8].damage! / 1000)
  assert.equal(duelStats({ ...g, matchup: 'Lux' }).rival?.vision, g.roster![9].vision)
  assert.equal(duelStats({ ...g, matchup: 'Non identifié' }).rival, undefined)
  const manual = duelStats({ ...game, roster: undefined, tk: 0 })
  assert.equal(manual.player.kp, undefined)
  assert.equal(manual.ownTeam.ratio, undefined)
  assert.equal(manual.rival, undefined)
  assert.deepEqual(g, original)
})
