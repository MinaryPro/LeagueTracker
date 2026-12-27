import { newProfile, type Game, type State } from './model.ts'
export function demoState(): State {
  const p = newProfile('Démo')
  const now = Date.now() - 2100000
  p.goals = [
    { queue: '420', metric: 'Parties', target: 60 },
    { queue: '420', metric: 'KDA', target: 4 },
    { queue: '420', metric: 'CS/min', target: 8 },
  ]
  for (let i = 0; i < 48; i++) {
    const ts = now - Math.floor(i / 3) * 86400000 - (i % 3) * 2600000
    const win = (i * 17) % 29 < 17
    const g: Game = {
      id: 'demo' + i,
      ts,
      queue: '420',
      champion: ['Jinx', 'Kaisa', 'Jinx', 'Ashe', 'Ezreal'][i % 5],
      champion2: i % 2 ? 'Lux' : 'Nami',
      matchup: ['Caitlyn', 'Varus', 'MissFortune'][i % 3],
      role: 'ADC',
      result: win ? 'win' : 'loss',
      lp: win ? 22 + (i % 4) : -19 - (i % 3),
      k: win ? 8 + (i % 6) : i % 6,
      d: win ? 2 + (i % 4) : 6 + (i % 3),
      a: 8 + (i % 5),
      cs: 219 + (i % 8) * 4,
      vision: 17 + (i % 8),
      dmg: 21 + (i % 12),
      duration: 1900 + (i % 5) * 60,
      reviewed: i > 1,
      note: i > 1 ? (win ? 8 : 5) : undefined,
      tilt: i > 1 ? (win ? 1 : 6) : undefined,
      tags: i % 4 ? [] : ['Bonne lane'],
    }
    g.items = [3006, 3031, 3085, 3072, 3036, 3363]
    g.spells = [4, 7]
    g.runes = [8008, 9101, 9104, 8014, 8345, 8304, 5001, 5008, 5005]
    g.roster = Array.from({ length: 10 }, (_, j) => ({
      champion:
        j === 3
          ? g.champion
          : [
              'Garen',
              'LeeSin',
              'Ahri',
              'Jinx',
              g.champion2!,
              'Darius',
              'Vi',
              'Syndra',
              g.matchup!,
              i % 2 ? 'Nami' : 'Lux',
            ][j],
      team: j < 5 ? 100 : 200,
      self: j === 3,
      role: (['Top', 'Jungle', 'Mid', 'ADC', 'Support'] as const)[j % 5],
      k: j === 3 ? g.k! : 2 + ((j + i) % 7),
      d: j === 3 ? g.d! : 2 + (j % 5),
      a: j === 3 ? g.a! : 5 + (j % 6),
      cs: j === 3 ? g.cs : j % 5 === 4 ? 30 : 140 + j * 8,
      damage: j === 3 ? g.dmg! * 1000 : 12000 + j * 1400,
      gold: 10000 + j * 400,
      vision: j === 3 ? g.vision : 12 + j * 4,
      items: j === 3 ? g.items! : [1001, 1055, 3072],
      spells: [4, 7],
      runes: [8008, 9101],
    }))
    const allies = g.roster.filter((x) => x.team === 100)
    g.tk = allies.reduce((sum, p) => sum + p.k, 0)
    g.td = allies.reduce((sum, p) => sum + p.d, 0)
    g.ta = allies.reduce((sum, p) => sum + p.a, 0)
    g.gold = g.roster[3].gold
    p.games.push(g)
  }
  p.samples = [
    {
      ts: p.games.at(-1)!.ts - 1000,
      queue: '420',
      tier: 'Émeraude',
      div: 'II',
      lp: 52,
      source: 'Manuel',
    },
  ]
  return { version: 1, active: p.id, profiles: [p] }
}
