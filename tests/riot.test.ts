import nock from 'nock'
import { generateKeyPairSync, sign } from 'node:crypto'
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
const env = {
  RIOT_API_KEY: 'server-only-sentinel',
  FIREBASE_ALLOWED_UID: 'owner-uid',
  FIREBASE_PROJECT_ID: 'demo-minary',
  FIREBASE_WEB_API_KEY: 'AIza' + 'X'.repeat(35),
}

test('Firebase Admin vérifie le jeton Google et protège les deux routes avant toute requête Riot', async () => {
  // Exercise the real certificate/signature verification path with a temporary local issuer.
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const issuer = nock('https://www.googleapis.com')
    .get('/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com')
    .reply(
      200,
      { local: publicKey.export({ format: 'pem', type: 'spki' }) },
      { 'cache-control': 'public, max-age=3600' },
    )
  const encode = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  function token(overrides: Record<string, unknown> = {}) {
    const claims = {
      iat: now,
      auth_time: now,
      exp: now + 600,
      aud: env.FIREBASE_PROJECT_ID,
      iss: 'https://securetoken.google.com/' + env.FIREBASE_PROJECT_ID,
      sub: env.FIREBASE_ALLOWED_UID,
      firebase: { sign_in_provider: 'google.com' },
      ...overrides,
    }
    const data = encode({ alg: 'RS256', kid: 'local', typ: 'JWT' }) + '.' + encode(claims)
    return data + '.' + sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url')
  }
  let calls = 0
  const app = api({ ...env, SYNC_PASSWORD: 'old-code-must-not-work' }, async (url, init) => {
    ++calls
    assert.equal(new Headers(init?.headers).get('X-Riot-Token'), env.RIOT_API_KEY)
    assert.equal(new Headers(init?.headers).get('Authorization'), null)
    if (String(url).includes('accounts/')) return Response.json({ puuid: 'player' })
    if (String(url).includes('/ids?')) return Response.json(['EUW1_12'])
    if (String(url).includes('entries/')) return Response.json([])
    return Response.json(raw)
  })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/'
  const send = (path: string, bearer?: string, data: unknown = input) =>
    fetch(base + path, {
      method: 'POST',
      headers: {
        ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    })
  try {
    const status = await fetch(base + 'status')
    assert.match(status.headers.get('cache-control') ?? '', /no-store/)
    assert.deepEqual(await status.json(), {
      configured: true,
      firebase: {
        apiKey: env.FIREBASE_WEB_API_KEY,
        authDomain: 'demo-minary.firebaseapp.com',
        projectId: env.FIREBASE_PROJECT_ID,
      },
    })
    const owner = token()
    const invalid = [
      undefined,
      'old-code-must-not-work',
      owner.slice(0, -12) + 'AAAAAAAAAAAA',
      token({ exp: now - 180 }),
      token({ aud: 'demo-elsewhere' }),
      token({ iss: 'https://example.net' }),
    ]
    const forbidden = [
      token({ sub: 'other-uid' }),
      token({ firebase: { sign_in_provider: 'password' } }),
      token({ firebase: { sign_in_provider: 'google.com', tenant: 'other' } }),
    ]
    for (const path of ['status', 'sync', 'detail']) {
      for (const value of invalid) assert.equal((await send(path, value)).status, 401)
      for (const value of forbidden) assert.equal((await send(path, value)).status, 403)
    }
    assert.equal(calls, 0)
    assert.equal((await send('status', owner)).status, 200)
    assert.equal((await send('sync', owner, { ...input, region: 'example.com' })).status, 400)
    assert.equal((await send('sync', owner, { ...input, screenshot: 'x' })).status, 400)
    const detail = { name: input.name, tag: input.tag, region: input.region, matchId: 'EUW1_12' }
    assert.equal((await send('sync', owner)).status, 200)
    assert.equal((await send('detail', owner, detail)).status, 200)
    assert.ok(calls > 0)
    const before = calls
    assert.equal((await send('detail', forbidden[0], detail)).status, 403)
    assert.equal(calls, before)
    issuer.done()
  } finally {
    nock.cleanAll()
    server.close()
  }
})

test('service fermé sans UID unique, en mode émulateur ou si la clé Riot est utilisée comme clé Web', async () => {
  for (const config of [
    { FIREBASE_ALLOWED_UID: '' },
    { FIREBASE_ALLOWED_UID: 'one,two' },
    { FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' },
    { RIOT_API_KEY: env.FIREBASE_WEB_API_KEY },
  ]) {
    const server = api({ ...env, ...config }).listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/'
      const result = await (await fetch(base + 'status')).json()
      assert.equal(result.configured, false)
      assert.ok(!JSON.stringify(result).includes(config.RIOT_API_KEY ?? env.RIOT_API_KEY))
      for (const path of ['sync', 'detail', 'status'])
        assert.equal((await fetch(base + path, { method: 'POST' })).status, 503)
    } finally {
      server.close()
    }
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
