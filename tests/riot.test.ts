import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalize, riotClient, requestSchema, ApiError } from '../server/riot.ts'
import { api } from '../server/app.ts'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
const me = {
  puuid: 'player',
  championName: 'Jinx',
  teamPosition: 'BOTTOM',
  teamId: 100,
  kills: 5,
  deaths: 0,
  assists: 7,
  win: true,
  totalMinionsKilled: 207,
  neutralMinionsKilled: 3,
  totalDamageDealtToChampions: 12345,
  item0: 1001,
  item1: 0,
  summoner1Id: 4,
  perks: { styles: [{ selections: [{ perk: 8000 }] }] },
}
const raw = {
  metadata: { matchId: 'EUW1_12' },
  info: {
    queueId: 420,
    gameStartTimestamp: Date.now() - 1900000,
    gameDuration: 1800,
    participants: [
      me,
      { ...me, puuid: 'other', championName: 'Nami', teamPosition: 'UTILITY' },
      { ...me, puuid: 'other2', championName: 'Lux', teamPosition: 'UTILITY', teamId: 200 },
      { ...me, puuid: 'other3', championName: 'Caitlyn', teamId: 200 },
    ],
  },
}
const input = requestSchema.parse({
  name: 'Test A',
  tag: 'EUW',
  region: 'EUW1',
  queue: '420',
  known: [],
  since: Date.now() - 86400000,
})
test('Match-V5, coéquipiers, unités, remakes et reddition normale', () => {
  const g = normalize(raw, 'player')
  assert.equal(g.champion2, 'Nami')
  assert.equal(g.matchup, 'Caitlyn')
  assert.equal(g.matchup2, 'Lux')
  assert.equal(g.tk, 10)
  assert.equal(g.cs, 210)
  assert.equal(g.dmg, 12.345)
  assert.deepEqual(g.items, [1001])
  assert.deepEqual(g.runes, [8000])
  assert.deepEqual(g.spells, [4])
  const end = { ...raw.info, participants: [{ ...me, gameEndedInEarlySurrender: true }] }
  assert.equal(normalize({ ...raw, info: { ...end, gameDuration: 190 } }, 'player').result, 'remake')
  assert.equal(normalize({ ...raw, info: end }, 'player').result, 'win')
})
test('Account-V1 régional, Match-V5 régional et League-V4 plateforme, cache et file', async () => {
  const urls: string[] = []
  const sync = riotClient('secret', async (url, init) => {
    const path = String(url)
    urls.push(path)
    assert.equal(new Headers(init?.headers).get('X-Riot-Token'), 'secret')
    if (path.includes('accounts/')) return Response.json({ puuid: 'player' })
    if (path.includes('/ids?')) return Response.json(['EUW1_12'])
    if (path.includes('entries/'))
      return Response.json([
        {
          queueType: 'RANKED_SOLO_5x5',
          tier: 'EMERALD',
          rank: 'IV',
          leaguePoints: 12,
          wins: 4,
          losses: 3,
        },
      ])
    return Response.json(raw)
  })
  const data = await sync(input)
  assert.equal(data.games.length, 1)
  assert.equal(data.sample?.tier, 'Émeraude')
  assert.match(urls[0], /europe.api.riotgames.com.*Test%20A\/EUW/)
  assert.match(urls[1], /queue=420/)
  assert.match(urls[3], /euw1.api.riotgames.com.*entries\/by-puuid\/player/)
  assert.equal((await sync({ ...input, known: ['EUW1_12'] })).games.length, 0)
  assert.equal(urls.length, 5)
})
test('429 bloque même la prochaine requête et 403 est traduit sans exposer de clé', async () => {
  let calls = 0
  const sync = riotClient('secret', async () => {
    calls++
    return new Response(null, { status: 429, headers: { 'Retry-After': '12' } })
  })
  for (let i = 0; i < 2; i++)
    await assert.rejects(sync(input), (e: ApiError) => e.status === 429 && e.retry === 12)
  assert.equal(calls, 1)
  await assert.rejects(
    riotClient('secret', async () => new Response(null, { status: 403 }))(input),
    /expirée/,
  )
})
test('serveur authentifié, routes et données strictement limitées', async () => {
  const app = api(
    { RIOT_API_KEY: 'secret', SYNC_PASSWORD: 'password-test-123' },
    async () => new Response(null, { status: 403 }),
  )
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const send = (data: unknown, code = 'password-test-123') =>
      fetch('http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/sync', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + code, 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
    assert.equal((await send(input, 'wrong')).status, 401)
    assert.equal((await send({ ...input, region: 'example.com' })).status, 400)
    assert.equal((await send({ ...input, screenshot: 'x' })).status, 400)
    const response = await send(input)
    assert.equal(response.status, 502)
    assert.ok(!(await response.text()).includes('secret'))
  } finally {
    server.close()
  }
})

test('fiche de match et chronologie : propriété vérifiée, stats minimisées, cache', async () => {
  const rosterRaw = {
    ...raw,
    info: {
      ...raw.info,
      participants: raw.info.participants.map((p, i) => ({
        ...p,
        participantId: i + 1,
        riotIdGameName: 'SensitiveName',
      })),
    },
  }
  const urls: string[] = []
  const client = riotClient('secret', async (url) => {
    const path = String(url)
    urls.push(path)
    if (path.includes('accounts/')) return Response.json({ puuid: 'player' })
    if (path.endsWith('/timeline'))
      return Response.json({
        info: {
          frames: [
            {
              timestamp: 60000,
              participantFrames: {
                '1': { totalGold: 500, minionsKilled: 3 },
                '2': { totalGold: 400 },
                '3': { totalGold: 300 },
                '4': { totalGold: 200, minionsKilled: 2 },
              },
              events: [{ timestamp: 60000, type: 'ITEM_PURCHASED', participantId: 1, itemId: 1001 }],
            },
          ],
        },
      })
    return Response.json(rosterRaw)
  })
  const req = { name: 'Test A', tag: 'EUW', region: 'EUW1' as const, matchId: 'EUW1_12', timeline: true }
  const d = await client.detail(req)
  assert.equal(d.roster.length, 4)
  assert.equal(d.roster.filter((p) => p.self).length, 1)
  assert.equal(d.timeline?.frames[0].allyGold, 900)
  assert.equal(d.timeline?.frames[0].enemyGold, 500)
  assert.equal(d.timeline?.events[0].item, 1001)
  assert.ok(!JSON.stringify(d).includes('SensitiveName'))
  assert.ok(!JSON.stringify(d).includes('puuid'))
  await client.detail(req)
  assert.equal(urls.length, 3)
  await assert.rejects(client.detail({ ...req, matchId: 'NA1_12' }), /région/)
})
