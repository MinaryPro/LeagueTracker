import { test, expect, type Page } from '@playwright/test'
test.use({ serviceWorkers: 'block' })
// Only the browser fixture intercepts the SDK chunk. Production has no test login switch.
async function mockGoogle(page: Page, allowed = true, uid?: string) {
  await page.route('**/assets/firebaseClient-*.js', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `
    export default function(){
      let observe
      const user={uid:${JSON.stringify(uid)},email:'tracker@example.com',getIdToken:async force=>force?'renewed-token':'firebase-test-token'}
      return {
        subscribe(listener){
          observe=listener
          listener(sessionStorage.getItem('mock-session')?user:null)
          return ()=>{}
        },
        async signIn(){sessionStorage.setItem('mock-session','1');observe(user)},
        async signOut(){sessionStorage.removeItem('mock-session');observe(null)}
      }
    }
  `,
    }),
  )
  await page.route('**/api/status', (r) => {
    if (r.request().method() === 'GET')
      return r.fulfill({
        json: {
          configured: true,
          firebase: {
            projectId: 'demo-minary',
            authDomain: 'demo-minary.firebaseapp.com',
            apiKey: 'example',
          },
        },
      })
    expect(r.request().headers().authorization).toBe('Bearer firebase-test-token')
    return r.fulfill({ status: allowed ? 200 : 403, json: { authorized: allowed } })
  })
  await page.reload()
  await expect(page.locator('h1')).toBeVisible()
}
const login = (page: Page) => page.getByRole('button', { name: 'Se connecter avec Google' }).click()
const errors = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  errors.set(page, [])
  page.on('pageerror', (e) => errors.get(page)!.push(e.message))
  await page.route('https://ddragon.leagueoflegends.com/**', (r) => r.abort())
  await page.goto('/')
  await expect(page.getByText('Prêt pour la Faille ?')).toBeVisible()
})
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]))
async function navigate(page: Page, name: string) {
  if (await page.getByLabel('Menu', { exact: true }).isVisible())
    await page.getByLabel('Menu', { exact: true }).click()
  await page.locator('nav').getByRole('button', { name, exact: true }).click()
  await expect(page.locator('h1')).toHaveText(name)
}
const add = (page: Page) => page.locator('.actions .primary').click()
test.describe('Cache hors ligne', () => {
  test.use({ serviceWorkers: 'allow' })
  test('saisie hors ligne, rechargement, édition, filtre puis objectif', async ({ page, context }) => {
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await context.setOffline(true)
    await page.reload()
    await add(page)
    const dialog = page.locator('dialog')
    await dialog.getByLabel('Champion', { exact: true }).fill('Jinx')
    await dialog.getByLabel('Coller des statistiques').fill('Victoire 10/0/12 225 CS 31:45 +23 LP')
    await dialog.getByText('Appliquer les valeurs reconnues').click()
    await dialog.getByLabel('Note personnelle 8', { exact: true }).click()
    await dialog.getByText('Bon farm').click()
    await dialog.getByLabel('Commentaire').fill('Exemple local')
    await dialog.getByText('Enregistrer', { exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await page.reload()
    await navigate(page, 'Historique')
    await page.locator('.game summary').click()
    await expect(page.getByText('Exemple local')).toBeVisible()
    await expect(page.locator('.game summary')).toContainText('10 / 0 / 12')
    await page.getByText('Modifier', { exact: true }).click()
    await dialog.getByLabel('LP', { exact: true }).fill('0')
    await dialog.getByText('Enregistrer', { exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('.game summary')).toContainText('0 LP')
    await page.getByLabel('File', { exact: true }).selectOption('440')
    await expect(page.locator('.game')).toHaveCount(0)
    await page.getByLabel('File', { exact: true }).selectOption('420')
    await navigate(page, 'Objectifs')
    await page.getByText('Créer un objectif').click()
    await page.getByLabel('Cible').fill('20')
    await page.getByText('Enregistrer l’objectif').click()
    await expect(page.getByText('1 / 20')).toBeVisible()
  })
})
test('synchronisation simulée puis débrief et seconde synchro sans doublon', async ({ page }) => {
  const requests: string[] = []
  await mockGoogle(page)
  await page.route('**/api/sync', (r) => {
    expect(r.request().headers().authorization).toBe('Bearer firebase-test-token')
    requests.push(r.request().postData()!)
    return r.fulfill({
      json: {
        puuid: 'p',
        ids: ['EUW1_12'],
        ts: Date.now(),
        more: false,
        games: [
          {
            matchId: 'EUW1_12',
            id: 'EUW1_12',
            ts: Date.now() - 1900000,
            queue: '420',
            champion: 'Ashe',
            result: 'loss',
            role: 'ADC',
            k: 1,
            d: 8,
            a: 9,
          },
        ],
      },
    })
  })
  await page.locator('.hero .primary').click()
  await page.getByLabel('Nom Riot').fill('Mon nom')
  await page.getByLabel('Tagline').fill('EUW')
  await page.getByText('Enregistrer et synchroniser').click()
  await login(page)
  await page.getByText('Débriefer · Ashe').click()
  await page.getByLabel('Note personnelle 9', { exact: true }).click()
  await page.getByLabel('Commentaire').fill('privé')
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('dialog')).toHaveCount(0)
  await page.getByLabel('Synchroniser', { exact: true }).click()
  await expect.poll(() => requests.length).toBe(2)
  expect(requests[1]).not.toContain('privé')
  expect(requests[1]).toContain('EUW1_12')
  await expect(page.locator('.game')).toHaveCount(1)
  await expect(page.locator('.game summary')).toContainText('9/10')
  // The earlier sync format did not include players. One detail request should also populate the journal.
  let calls = 0
  await page.route('**/api/detail', (r) => {
    calls++
    return r.fulfill({
      json: {
        roster: Array.from({ length: 10 }, (_, i) => ({
          champion: i === 3 ? 'Ashe' : 'Champion' + i,
          team: i < 5 ? 200 : 100,
          self: i === 3,
          role: ['Top', 'Jungle', 'Mid', 'ADC', 'Support'][i % 5],
          k: i,
          d: 2,
          a: 4,
          items: [],
          spells: [],
          runes: [],
        })).reverse(),
      },
    })
  })
  await navigate(page, 'Historique')
  await page.locator('.game summary').click()
  await expect(page.locator('.autoScore')).toHaveCount(0)
  await page.getByRole('button', { name: 'Fiche du match', exact: true }).click()
  await expect(page.locator('.playerRow')).toHaveCount(10)
  await expect(page.locator('.teamScorePanel').first().locator('.playerRow').nth(3)).toHaveClass(
    /myPlayer/,
  )
  const rank = await page.locator('.myPlayer .playerPlace').innerText()
  const score = await page.locator('dialog .autoScore b').innerText()
  await page.getByLabel('Fermer', { exact: true }).click()
  await expect(page.locator('.game summary .rowRank')).toContainText(score)
  await expect(page.locator('.game summary .summaryRank')).toHaveText(rank)
  await page.reload()
  await navigate(page, 'Historique')
  await page.locator('.game summary').click()
  await expect(page.locator('.game summary .rowRank')).toContainText(score)
  await expect(page.locator('.game summary .summaryRank')).toHaveText(rank)
  await expect(page.locator('.gameDetail')).toContainText('privé')
  await expect(page.locator('.game summary')).toContainText('Perso 9/10')
  await expect(page.locator('.gameDetail')).not.toContainText('/10')
  await page.getByText('Modifier', { exact: true }).click()
  await expect(page.locator('dialog .autoScore b')).toHaveText(score)
  await expect(page.getByLabel('Place manuelle')).toHaveAttribute('placeholder', 'Auto · ' + rank)
  await expect(page.getByLabel('Note personnelle 9', { exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByText('Statistiques avancées et draft').click()
  await page.getByLabel('Place manuelle').fill('6')
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(page.locator('.game summary')).toContainText('Place saisie #6')
  await expect(page.locator('.game summary .rowRank')).toContainText(score)
  expect(calls).toBe(1)
})
test('démonstration temporaire, navigation et menus sans débordement à 375 et 1366 px', async ({
  page,
}) => {
  await page.getByText('Voir la démo').click()
  for (const width of [375, 1366]) {
    await page.setViewportSize({ width, height: 820 })
    for (const name of [
      'Historique',
      'Champions',
      'Matchups',
      'Progression',
      'Sessions',
      'Performance',
      'Objectifs',
      'Paramètres',
      'Dashboard',
    ]) {
      await navigate(page, name)
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(
        width,
      )
    }
  }
  await page.getByText('Quitter la démo').click()
  await page.reload()
  await expect(page.locator('.game')).toHaveCount(0)
})
test('menus et formulaire : contrôles arrondis, date lisible et aucun débordement mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await add(page)
  const dialog = page.locator('dialog')
  const select = dialog.getByLabel('File de partie')
  const date = dialog.locator('input[type=datetime-local]')
  const box = async (locator: typeof select) =>
    locator.evaluate((el) => {
      const rect = el.getBoundingClientRect(),
        style = getComputedStyle(el)
      return {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        bottom: rect.bottom,
        radius: parseFloat(style.borderTopLeftRadius),
      }
    })
  const selectBox = await box(select),
    dateBox = await box(date)
  expect(selectBox.radius).toBeGreaterThanOrEqual(14)
  expect(selectBox.height).toBeGreaterThanOrEqual(44)
  expect(dateBox.width).toBeGreaterThan(240)
  expect(dateBox.y).toBeGreaterThan(selectBox.bottom)
  const dBox = await dialog.boundingBox()
  expect(Math.abs(dBox!.x + dBox!.width / 2 - 195)).toBeLessThan(3)
  await select.selectOption('440')
  await expect(select).toHaveValue('440')
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})
test('OCR réellement exécuté en local sur une capture synthétique', async ({ page }) => {
  await add(page)
  const data = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 650
    c.height = 100
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, 650, 100)
    ctx.fillStyle = '#111'
    ctx.font = '42px Arial'
    ctx.fillText('Victory    12 / 3 / 8', 24, 65)
    return c.toDataURL().split(',')[1]
  })
  await page
    .locator('.drop input')
    .setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') })
  await page.getByText('Lire la capture').click()
  await expect(page.getByLabel('Coller des statistiques')).toHaveValue(/Victory/i, { timeout: 20000 })
})
test('mobile, rang et ajustement, profil, import JSON et sauvegarde restaurée', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByText('Définir mon rang').click()
  await page.getByLabel('Rang', { exact: true }).selectOption('Diamant')
  await page.getByLabel('LP', { exact: true }).fill('80')
  await page.getByText('Enregistrer le rang').click()
  await navigate(page, 'Progression')
  await page.getByText('Ajuster le rang').click()
  await page.getByText('Appliquer une variation').click()
  await page.getByLabel('Variation signée').fill('25')
  await page.getByText('Enregistrer le rang').click()
  await expect(page.locator('h2').first()).toContainText('Diamant III · 5 LP')
  await navigate(page, 'Paramètres')
  page.on('dialog', (d) => d.accept())
  await page.getByLabel('Importer une sauvegarde JSON').setInputFiles({
    name: 'old.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ profiles: [{ setup: { name: 'Legacy' }, games: [] }] })),
  })
  await expect(page.locator('h1')).toHaveText('Dashboard')
  await expect(page.locator('.profile strong')).toHaveText('Legacy · import')
  await navigate(page, 'Paramètres')
  await page.getByText('Restaurer la sauvegarde locale').click()
  await expect(page.locator('.profile strong')).toHaveText('Mon profil')
  await expect(page.locator('.metric').first()).toContainText('Diamant III')
})
test('quota temporaire puis reprise et rapprochement avec une saisie locale', async ({ page }) => {
  await add(page)
  const dialog = page.locator('dialog')
  await dialog.getByLabel('Champion', { exact: true }).fill('Jinx')
  await dialog.getByLabel('Commentaire').fill('Ma note locale')
  await dialog.getByText('Enregistrer', { exact: true }).click()
  await expect(dialog).toHaveCount(0)
  let calls = 0
  await mockGoogle(page)
  await page.route('**/api/sync', (r) => {
    if (++calls === 1)
      return r.fulfill({ status: 429, headers: { 'Retry-After': '1' }, json: { error: 'quota' } })
    return r.fulfill({
      json: {
        puuid: 'p',
        ids: ['EUW1_12'],
        ts: Date.now(),
        more: false,
        games: [
          {
            matchId: 'EUW1_12',
            id: 'EUW1_12',
            ts: Date.now() - 1900000,
            queue: '420',
            champion: 'Jinx',
            result: 'win',
            role: 'ADC',
            k: 5,
            d: 0,
            a: 7,
          },
        ],
      },
    })
  })
  await page.getByLabel('Synchroniser', { exact: true }).click()
  await page.getByLabel('Nom Riot').fill('Mon nom')
  await page.getByLabel('Tagline').fill('EUW')
  await page.getByText('Enregistrer et synchroniser').click()
  await login(page)
  await dialog.locator('select').selectOption({ index: 1 })
  await page.getByText('Confirmer l’import').click()
  await expect(dialog).toHaveCount(0)
  expect(calls).toBe(2)
  await expect(page.locator('.game')).toHaveCount(1)
  await page.locator('.game summary').click()
  await expect(page.getByText('Ma note locale')).toBeVisible()
  await expect(page.locator('.game summary')).toContainText('5 / 0 / 7')
})

test('sans configuration Firebase, aucun accès Google et le mode manuel reste accessible', async ({
  page,
}) => {
  await page.locator('.hero .primary').click()
  await page.getByLabel('Nom Riot').fill('Testeur')
  await page.getByLabel('Tagline').fill('EUW')
  await page.getByText('Enregistrer et synchroniser').click()
  await expect(page.getByText(/Connexion Google non configurée/)).toBeVisible()
  await expect(page.locator('input[type=password]')).toHaveCount(0)
  await expect(page.getByText('Se connecter avec Google')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await add(page)
  await expect(page.getByLabel('Champion', { exact: true })).toBeVisible()
})

test('rattrapage des anciennes parties après une première synchro sans doublon ni perte de notes', async ({
  page,
}) => {
  const calls: { since: number; known: string[] }[] = []
  const now = Date.now()
  const recent = {
    matchId: 'EUW1_RECENT',
    id: 'EUW1_RECENT',
    ts: now - 3600000,
    queue: '420',
    champion: 'Ashe',
    result: 'win',
    role: 'ADC',
    k: 7,
    d: 2,
    a: 10,
  }
  const older = {
    ...recent,
    id: 'EUW1_OLD',
    matchId: 'EUW1_OLD',
    ts: now - 10 * 86400000,
    champion: 'Jinx',
  }
  await mockGoogle(page)
  await page.route('**/api/sync', async (r) => {
    const input = JSON.parse(r.request().postData()!)
    calls.push(input)
    const matching = [recent, older].filter((g) => g.ts >= input.since)
    return r.fulfill({
      json: {
        puuid: 'p',
        ids: matching.map((g) => g.id),
        ts: now,
        more: false,
        games: matching.filter((g) => !input.known.includes(g.id)),
      },
    })
  })
  await page.locator('.hero .primary').click()
  await page.getByLabel('Nom Riot').fill('Testeur')
  await page.getByLabel('Tagline').fill('EUW')
  await page.getByLabel('Premier import').selectOption('1')
  await page.getByText('Enregistrer et synchroniser').click()
  await login(page)
  await page.getByText('Débriefer · Ashe').click()
  await page.getByLabel('Note personnelle 9', { exact: true }).click()
  await page.getByText('Enregistrer', { exact: true }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await navigate(page, 'Paramètres')
  await page.getByLabel('Premier import').selectOption('30')
  await page.getByRole('button', { name: 'Rechercher les anciennes parties', exact: true }).click()
  await page.getByRole('button', { name: 'Synchroniser', exact: true }).click()
  await expect.poll(() => calls.length).toBe(2)
  expect(calls[1].since).toBeLessThan(now - 29 * 86400000)
  expect(calls[1].known).toContain('EUW1_RECENT')
  await navigate(page, 'Historique')
  await expect(page.locator('.game')).toHaveCount(2)
  await expect(page.locator('.game summary').filter({ hasText: 'Ashe' })).toContainText('9/10')
})

test('fiche match : classement, MVP/ACE, cache de chronologie, ancien journal intact', async ({
  page,
}, testInfo) => {
  const roster = Array.from({ length: 10 }, (_, i) => ({
    champion: 'Champion' + i,
    team: i < 5 ? 100 : 200,
    self: i === 0,
    role: 'Top',
    k: i,
    d: 2,
    a: 4,
    cs: 130,
    vision: 15,
    damage: 16000 + i * 10,
    gold: 10000,
    items: [1001, 3006, 3031, 3085, 3072, 3036, 3363],
    runes: [8008, 9101, 9104, 8014, 8345, 8304, 5001, 5008, 5005],
    spells: [4, 7],
  }))
  let detailCalls = 0
  await mockGoogle(page)
  await page.route('**/api/sync', (r) =>
    r.fulfill({
      json: {
        puuid: 'p',
        ids: ['EUW1_12'],
        ts: Date.now(),
        more: false,
        games: [
          {
            matchId: 'EUW1_12',
            id: 'EUW1_12',
            ts: Date.now() - 1900000,
            queue: '420',
            champion: 'Champion0',
            role: 'Top',
            result: 'win',
            k: 1,
            d: 2,
            a: 4,
            roster,
          },
        ],
      },
    }),
  )
  await page.route('**/api/detail', (r) => {
    expect(r.request().headers().authorization).toBe('Bearer firebase-test-token')
    detailCalls++
    return r.fulfill({
      json: {
        roster,
        timeline: {
          frames: [
            { minute: 0, allyGold: 2500, enemyGold: 2500, cs: 0, opponentCs: 0 },
            { minute: 1, allyGold: 3000, enemyGold: 2800, cs: 4, opponentCs: 2 },
          ],
          events: [{ minute: 1, type: 'ITEM_PURCHASED', item: 1001, label: 'Achat' }],
        },
      },
    })
  })
  await page.locator('.hero .primary').click()
  await page.getByLabel('Nom Riot').fill('Testeur')
  await page.getByLabel('Tagline').fill('EUW')
  await page.getByText('Enregistrer et synchroniser').click()
  await login(page)
  await page.getByText('Débriefer · Champion0').click()
  await expect(page.getByLabel('Tilt 0', { exact: true })).toHaveCount(0)
  await page.getByLabel('Note personnelle 9', { exact: true }).click()
  await page.getByLabel('Commentaire').fill('note conservée')
  await page.keyboard.press('Control+Enter')
  await navigate(page, 'Historique')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('.game')).not.toHaveAttribute('open', '')
  await expect(page.getByRole('button', { name: 'Fiche du match', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.getByRole('button', { name: 'Fiche du match', exact: true }).click()
  await expect(page.locator('.matchTable')).toHaveCount(2)
  await expect(page.locator('.matchTable .playerRow')).toHaveCount(10)
  const panels = page.locator('.teamScorePanel')
  await expect(panels).toHaveCount(2)
  const panelRects = () =>
    panels.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect()
        return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width }
      }),
    )
  const mobile = await panelRects()
  expect(mobile[1].y).toBeGreaterThan(mobile[0].bottom)
  expect(Math.abs(mobile[0].x - mobile[1].x)).toBeLessThan(2)
  await expect(page.locator('.matchTeamTitle')).toHaveCount(2)
  await expect(page.locator('.teamTotals')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('fiche-mobile.png') })
  expect(
    await page.locator('.matchTableScroll').evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true)
  await page.getByRole('button', { name: 'Classement', exact: true }).click()
  await expect(page.locator('.matchTable')).toHaveCount(1)
  await expect(page.locator('.matchTable .playerRow').first().locator('.playerRating')).toContainText(
    '#1',
  )
  await expect(page.locator('.matchTable .playerRow').last().locator('.playerRating')).toContainText(
    '#10',
  )
  await page.getByRole('button', { name: 'Par équipes', exact: true }).click()
  for (const width of [768, 1024, 1060, 1280, 1366, 1920]) {
    const height = width === 1280 ? 720 : 900
    await page.setViewportSize({ width, height })
    const desktop = await panelRects()
    const rows = page.locator('.matchTable .playerRow')
    await expect(rows.locator('.playerBuild .gearIcon')).toHaveCount(70)
    const heights = await rows.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().y))
    expect(heights.slice(0, 5)).toEqual(heights.slice(5))
    expect(
      await page
        .locator('dialog, .matchTable, .playerBuild, .playerKda, .playerStats')
        .evaluateAll((els) => els.every((el) => el.scrollWidth <= el.clientWidth + 1)),
    ).toBe(true)
    expect(Math.abs(desktop[0].y - desktop[1].y)).toBeLessThan(2)
    if (width === 1280) expect(desktop[0].bottom).toBeLessThan(height - 12)
    expect(desktop[1].x).toBeGreaterThanOrEqual(desktop[0].right)
    expect(Math.abs(desktop[0].width - desktop[1].width)).toBeLessThan(2)
    expect(
      await page.locator('.matchTableScroll').evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true)
  }
  await page.setViewportSize({ width: 1366, height: 900 })
  await page.screenshot({ path: testInfo.outputPath('fiche-desktop.png') })
  await expect(page.locator('.matchTable .playerRow')).toHaveCount(10)
  await expect(page.locator('.matchTable tr.allyPlayer')).toHaveCount(5)
  await expect(page.locator('.matchTable tr.enemyPlayer')).toHaveCount(5)
  await expect(page.getByText('MVP', { exact: true })).toBeVisible()
  await expect(page.getByText('ACE', { exact: true })).toBeVisible()
  expect(detailCalls).toBe(0)
  await page.getByText('Charger la chronologie (à la demande)').click()
  await expect(page.getByText('Chronologie du match')).toBeVisible()
  expect(detailCalls).toBe(1)
  await page.getByLabel('Fermer', { exact: true }).click()
  await page.reload()
  await navigate(page, 'Historique')
  await page.locator('.game summary').click()
  await expect(page.getByText('note conservée')).toBeVisible()
  await page.getByRole('button', { name: 'Fiche du match', exact: true }).click()
  await expect(page.getByText('Chronologie du match')).toBeVisible()
  expect(detailCalls).toBe(1)
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test.describe('catalogue Data Dragon simulé', () => {
  test.use({ serviceWorkers: 'block' })
  const icons = ['Jinx', 'Nami', 'Caitlyn', 'Lux']
  test.beforeEach(async ({ page }) => {
    const champions = [...icons, 'Yone', 'Taliyah']
    await page.route('https://ddragon.leagueoflegends.com/**', (r) => {
      const url = new URL(r.request().url())
      const headers = { 'Access-Control-Allow-Origin': '*' }
      const json = (data: unknown) => r.fulfill({ headers, json: data })
      if (url.pathname.endsWith('/versions.json')) return json(['15.1.1'])
      if (url.pathname.endsWith('/champion.json'))
        return json({ data: Object.fromEntries(champions.map((id) => [id, { id, name: id }])) })
      if (url.pathname.endsWith('/item.json'))
        return json({ data: { 3006: { name: 'Jambières du berzerker' } } })
      if (url.pathname.endsWith('/summoner.json'))
        return json({
          data: { flash: { key: '4', name: 'Saut éclair', image: { full: 'SummonerFlash.png' } } },
        })
      if (url.pathname.endsWith('/runesReforged.json'))
        return json([
          {
            slots: [
              { runes: [{ id: 8008, name: 'Tempo mortel', icon: 'perk-images/Styles/Tempo.png' }] },
            ],
          },
        ])
      if (url.pathname.endsWith('/3031.png')) return r.abort()
      if (url.pathname.endsWith('.png'))
        return r.fulfill({
          headers,
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="32" fill="#30c7b5"/></svg>',
        })
      return r.abort()
    })
    await page.reload()
  })
  test('portraits des duos, objets, sorts, runes et icônes de secours', async ({ page }) => {
    await page.getByText('Voir la démo').click()
    await navigate(page, 'Historique')
    const game = page.locator('.game').first()
    await game.locator('summary').click()
    const detail = game.locator('.gameDetail')
    await expect(detail.locator('.laneDuel img')).toHaveCount(4)
    for (const name of icons)
      await expect(detail.locator('.laneDuel img[alt="' + name + '"]')).toHaveAttribute(
        'src',
        new RegExp('/img/champion/' + name + '[.]png$'),
      )
    await expect(detail.locator('.gearIcon.items img').first()).toHaveAttribute(
      'src',
      /\/15\.1\.1\/img\/item\/3006.png$/,
    )
    await expect(detail.locator('.gearIcon.spells img')).toHaveAttribute(
      'src',
      /\/img\/spell\/SummonerFlash.png$/,
    )
    await expect(detail.locator('.gearIcon.runes img')).toHaveAttribute(
      'src',
      /\/cdn\/img\/perk-images\/Styles\/Tempo.png$/,
    )
    await expect(detail.locator('.gearIcon.items svg')).toHaveCount(1)
    await expect(detail.locator('.gearIcon.spells svg')).toHaveCount(1)
    await expect(detail.locator('.gearIcon.runes')).toHaveCount(6)
    await expect(detail.locator('.laneDuel')).toHaveText('')
    await expect(detail).not.toContainText(/5001|5005|5008|\/10/)
    await expect(detail.locator('.matchNumbers .duelMetric')).toHaveCount(6)
    await expect(detail.locator('.duelTrack i')).toHaveCount(12)
    await expect
      .poll(() =>
        detail
          .locator('img')
          .evaluateAll((imgs) => imgs.every((x) => (x as HTMLImageElement).naturalWidth > 0)),
      )
      .toBe(true)
    await expect(detail.locator('.ratingLine')).toHaveCount(0)
    await expect(game.locator('summary .summaryRank')).toBeVisible()
    await expect(game.locator('summary .summaryScore')).toBeVisible()
    await navigate(page, 'Matchups')
    await expect(page.locator('.pairPics img').first()).toBeVisible()
  })
  test('Yone contre Taliyah, statistiques en miroir et synthèse unique', async ({ page }) => {
    const roster = Array.from({ length: 10 }, (_, i) => ({
      champion: i === 2 ? 'Yone' : i === 7 ? 'Taliyah' : 'Champion' + i,
      team: i < 5 ? 100 : 200,
      self: i === 2,
      role: ['Top', 'Jungle', 'Mid', 'ADC', 'Support'][i % 5],
      k: i === 2 ? 9 : i === 7 ? 10 : 6,
      d: 5,
      a: i === 2 ? 11 : 7,
      vision: i === 2 ? 15 : 30,
      cs: i === 2 ? 242 : 200,
      gold: i === 2 ? 15235 : 11000,
      damage: i === 2 ? 38300 : 21000,
      items: [],
      spells: [],
      runes: [8008, 9101, 9104, 8014, 8345, 8304, 5001, 5008, 5005],
    }))
    await mockGoogle(page)
    await page.route('**/api/sync', (r) =>
      r.fulfill({
        json: {
          puuid: 'p',
          ids: ['EUW1_2345'],
          ts: Date.now(),
          more: false,
          games: [
            {
              id: 'EUW1_2345',
              matchId: 'EUW1_2345',
              ts: Date.now() - 1900000,
              queue: '420',
              champion: 'Yone',
              role: 'Mid',
              result: 'win',
              k: 9,
              d: 5,
              a: 11,
              tk: 57,
              td: 34,
              ta: 45,
              roster,
            },
          ],
        },
      }),
    )
    await page.locator('.hero .primary').click()
    await page.getByLabel('Nom Riot').fill('Testeur')
    await page.getByLabel('Tagline').fill('EUW')
    await page.getByText('Enregistrer et synchroniser').click()
    await login(page)
    await expect(page.getByText('Débriefer · Yone')).toBeVisible()
    await navigate(page, 'Historique')
    await page.locator('.game summary').click()
    const detail = page.locator('.gameDetail')
    const duel = detail.locator('.laneDuel')
    await expect(duel).toHaveText('')
    await expect(duel.locator('img')).toHaveCount(2)
    for (const name of ['Yone', 'Taliyah']) {
      const img = duel.locator('img[alt="' + name + '"]')
      await expect(img).toHaveAttribute('src', new RegExp('/img/champion/' + name + '[.]png$'))
      await expect
        .poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0)
    }
    await expect(detail.locator('.gearIcon.runes')).toHaveCount(6)
    await expect(detail).not.toContainText(/5001|5005|5008|\/10/)
    const row = (name: string) => detail.locator('.duelMetric').filter({ hasText: name })
    await expect(row('KDA équipe').locator('b').first()).toHaveText('57 / 34 / 45')
    await expect(row('KP').locator('b').first()).toHaveText('35 %')
    await expect(row('KP').locator('i').first()).toHaveAttribute('style', /width: 35%/)
    await expect(row('Vision').locator('i').first()).toHaveAttribute('style', /width: 50%/)
    await expect(row('Dégâts').locator('b')).toHaveText(['38,3 k', '21 k'])
    await expect(row('CS').locator('b')).toHaveText(['242', '200'])
    await expect(row('Or').locator('b').first()).toHaveText('15 235')
    for (const width of [320, 375, 430, 540, 720, 1280]) {
      await page.setViewportSize({ width, height: 850 })
      expect(
        await detail
          .locator('.duelMetric, .compareHeader, .matchComparison, .gearStrip')
          .evaluateAll((nodes) => nodes.every((el) => el.scrollWidth <= el.clientWidth + 1)),
      ).toBe(true)
      await expect(detail.locator('.lineups .portrait').first()).toBeVisible()
    }
  })
})

test('refus Google sans envoi à Riot et déconnexion sans perte du journal', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('sync-code', 'obsolete'))
  await mockGoogle(page, false)
  expect(await page.evaluate(() => sessionStorage.getItem('sync-code'))).toBeNull()
  let calls = 0
  await page.route(/\/api\/(sync|detail)$/, (r) => {
    calls++
    return r.fulfill({ status: 401 })
  })
  await add(page)
  const form = page.locator('dialog')
  await form.getByLabel('Champion', { exact: true }).fill('Yone')
  await form.getByLabel('LP', { exact: true }).fill('13')
  await form.getByLabel('Commentaire').fill('Note conservée après déconnexion')
  await form.getByLabel('Note personnelle 8', { exact: true }).click()
  await form.getByText('Enregistrer', { exact: true }).click()
  await expect(form).toHaveCount(0)
  await page.getByLabel('Synchroniser', { exact: true }).click()
  await form.getByLabel('Nom Riot').fill('Testeur')
  await form.getByLabel('Tagline').fill('EUW')
  await form.getByText('Enregistrer et synchroniser').click()
  await login(page)
  await expect(form.getByText(/Ce compte Google n’est pas autorisé/)).toBeVisible()
  await form.getByText('Se déconnecter').click()
  await expect(form.getByText('Se connecter avec Google')).toBeVisible()
  await page.reload()
  await navigate(page, 'Historique')
  await page.locator('.game summary').click()
  await expect(page.locator('.game summary')).toContainText('13 LP')
  await expect(page.locator('.game summary')).toContainText('Perso 8/10')
  await expect(page.getByText('Note conservée après déconnexion')).toBeVisible()
  expect(calls).toBe(0)
})

test('renouvellement unique du jeton et déconnexion Google dans les paramètres', async ({ page }) => {
  await mockGoogle(page)
  const headers: string[] = []
  await page.route('**/api/sync', (r) => {
    headers.push(r.request().headers().authorization)
    if (headers.length === 1) return r.fulfill({ status: 401, json: { error: 'expiré' } })
    return r.fulfill({ json: { puuid: 'p', ids: [], ts: Date.now(), games: [], more: false } })
  })
  await page.locator('.hero .primary').click()
  await page.getByLabel('Nom Riot').fill('Testeur')
  await page.getByLabel('Tagline').fill('EUW')
  await page.getByText('Enregistrer et synchroniser').click()
  await login(page)
  await expect(page.getByLabel('Résultat de la synchronisation Riot')).toContainText(
    'Aucune partie trouvée',
  )
  expect(headers).toEqual(['Bearer firebase-test-token', 'Bearer renewed-token'])
  await navigate(page, 'Paramètres')
  await page.getByText('Se déconnecter').click()
  await page.getByLabel('Synchroniser', { exact: true }).click()
  await expect(page.locator('dialog').getByText('Se connecter avec Google')).toBeVisible()
  expect(headers.length).toBe(2)
})

test('synchronisation automatique uniquement après restauration de la session autorisée', async ({
  page,
}) => {
  await mockGoogle(page)
  let calls = 0
  await page.route('**/api/sync', (r) => {
    expect(r.request().headers().authorization).toBe('Bearer firebase-test-token')
    calls++
    return r.fulfill({ json: { puuid: 'p', ids: [], ts: Date.now(), games: [], more: false } })
  })
  await page.locator('.hero .primary').click()
  await page.getByLabel('Nom Riot').fill('Testeur')
  await page.getByLabel('Tagline').fill('EUW')
  await page.getByLabel(/Synchroniser à l’ouverture/).check()
  await page.getByText('Enregistrer et synchroniser').click()
  await login(page)
  const report = page.getByLabel('Résultat de la synchronisation Riot')
  await expect(report).toContainText('Aucune partie trouvée')
  expect(calls).toBe(1)
  await page.reload()
  await expect(report).toContainText('Aucune partie trouvée')
  expect(calls).toBe(2)
  await navigate(page, 'Paramètres')
  await page.getByText('Se déconnecter').click()
  await expect(page.getByText('Se connecter avec Google')).toBeVisible()
  await page.reload()
  await navigate(page, 'Paramètres')
  await expect(page.getByText('Se connecter avec Google')).toBeVisible()
  await expect(page.locator('dialog')).toHaveCount(0)
  expect(calls).toBe(2)
})

test('journal Firebase récupéré sur un deuxième appareil sans import JSON', async ({
  page,
  browser,
}) => {
  let remote: { generation: string; hash: string; value: string } | undefined
  async function prepare(device: Page) {
    await device.route('https://ddragon.leagueoflegends.com/**', (r) => r.abort())
    await device.route('**/assets/journalFirestore-*.js', (r) =>
      r.fulfill({
        contentType: 'text/javascript',
        body: `
        export const journalHash = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join(',')
        export const journalFirestore = () => ({
          head: async () => (await (await fetch('/mock-journal')).json()) ?? undefined,
          read: async head => JSON.parse(head.value),
          write: async (old, bytes, hash) => (await fetch('/mock-journal', {
            method:'POST',body:JSON.stringify({generation: crypto.randomUUID(),hash,value:new TextDecoder().decode(bytes)})
          })).json()
        })
      `,
      }),
    )
    await device.route('**/mock-journal', (r) => {
      if (r.request().method() === 'POST') remote = r.request().postDataJSON()
      return r.fulfill({ json: remote ?? null })
    })
    await mockGoogle(device, true, 'journal-owner')
    await navigate(device, 'Paramètres')
    await login(device)
    await expect(device.getByText('Accès Riot autorisé')).toBeVisible()
  }
  await prepare(page)
  await page.getByRole('button', { name: 'Profil', exact: true }).click()
  await page.locator('dialog').getByLabel('Nom du profil').fill('Deuxième profil')
  await page.getByText('Créer le profil', { exact: true }).click()
  await expect(page.locator('.profile strong')).toHaveText('Deuxième profil')
  await navigate(page, 'Dashboard')
  await add(page)
  const form = page.locator('dialog')
  await form.getByLabel('Champion', { exact: true }).fill('Yone')
  await form.getByLabel('LP', { exact: true }).fill('13')
  await form.getByLabel('Commentaire').fill('Débrief de mon appareil principal')
  await form.getByLabel('Note personnelle 8', { exact: true }).click()
  await form.getByText('Enregistrer', { exact: true }).click()
  await navigate(page, 'Paramètres')
  await page.getByRole('button', { name: 'Synchroniser le journal' }).click()
  await expect(page.getByText('Journal synchronisé avec Firebase.')).toBeVisible()
  const second = await browser.newContext({ baseURL: 'http://127.0.0.1:4189', serviceWorkers: 'block' })
  try {
    const device = await second.newPage()
    await device.goto('/')
    await prepare(device)
    // Stay on the sign-in page until the profiles arrive, without manually switching pages.
    await expect(device.getByLabel('Nom du profil', { exact: true })).toHaveValue('Deuxième profil')
    await expect(device.locator('.profile select option')).toHaveText([
      'Mon profil',
      'Deuxième profil',
      '+ Nouveau profil',
    ])
    const profileName = device.getByLabel('Nom du profil', { exact: true })
    await profileName.fill('Saisie en cours')
    const renameRemote = async (name: string) => {
      const copy = JSON.parse(remote!.value)
      copy.profiles[1].name = name
      const value = JSON.stringify(copy)
      const hash = Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))),
      ).join(',')
      remote = { generation: crypto.randomUUID(), hash, value }
      await device.evaluate(() => window.dispatchEvent(new Event('online')))
    }
    await renameRemote('Profil renommé')
    await expect(device.getByText(/Des profils sont disponibles sur Firebase/)).toBeVisible()
    await expect(profileName).toHaveValue('Saisie en cours')
    await navigate(device, 'Historique')
    await expect(device.locator('.profile strong')).toHaveText('Profil renommé')
    await navigate(device, 'Paramètres')
    await renameRemote('Profil final')
    await expect(profileName).toHaveValue('Profil final')
    await navigate(device, 'Historique')
    await expect(device.locator('.game summary')).toContainText('13 LP')
    await expect(device.locator('.game summary')).toContainText('Perso 8/10')
    await device.locator('.game summary').click()
    await expect(device.getByText('Débrief de mon appareil principal')).toBeVisible()
  } finally {
    await second.close()
  }
  const third = await browser.newContext({ baseURL: 'http://127.0.0.1:4189', serviceWorkers: 'block' })
  try {
    const device = await third.newPage()
    await device.goto('/')
    await navigate(device, 'Paramètres')
    await device.getByLabel('Nom du profil', { exact: true }).fill('Portable')
    await device.getByText('Enregistrer le profil', { exact: true }).click()
    await expect(device.locator('.profile strong')).toHaveText('Portable')
    await prepare(device)
    await device.getByRole('button', { name: 'Réunir les profils' }).click({ timeout: 8000 })
    const names = ['Mon profil', 'Profil final', 'Portable', '+ Nouveau profil']
    await expect(device.locator('.profile select option')).toHaveText(names)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(page.locator('.profile select option')).toHaveText(names)
    await device.reload()
    await expect(device.locator('.profile select option')).toHaveText(names)
  } finally {
    await third.close()
  }
})

test('installation proposée une seule fois après acceptation dans le navigateur', async ({ page }) => {
  const button = page.getByRole('button', { name: 'Installer l’application' })
  await expect(button).toBeVisible()
  await page.evaluate(() => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => {
        document.body.dataset.prompted = 'yes'
      },
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    })
    window.dispatchEvent(event)
  })
  await button.click()
  await expect(page.locator('body')).toHaveAttribute('data-prompted', 'yes')
  await expect(button).toHaveCount(0)
})

for (const [platform, expected] of [
  ['iPhone', 'Sur l’écran d’accueil'],
  ['Android', 'Ajouter à l’écran d’accueil'],
  ['Windows', 'Installer ce site en tant qu’application'],
]) {
  test('guide d’installation sur ' + platform, async ({ page }) => {
    await page.setViewportSize({ width: platform === 'Windows' ? 1366 : 375, height: 812 })
    await page.evaluate((name) => {
      Object.defineProperty(navigator, 'userAgent', { value: name })
    }, platform)
    if (platform !== 'Windows') await page.getByLabel('Menu', { exact: true }).click()
    await page.getByRole('button', { name: 'Installer l’application' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText(expected)
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })
}
