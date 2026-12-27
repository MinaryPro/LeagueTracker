// Run only against the isolated, loopback-only Firebase Authentication emulator.
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import express from 'express'
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { requireGoogleUid } from '../server/firebase.ts'

const host = '127.0.0.1:9099'
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, host)
assert.ok(!process.env.VERCEL)
const projectId = 'demo-minary'
const config = { projectId, authDomain: projectId + '.firebaseapp.com', apiKey: 'AIza' + 'X'.repeat(35) }
const admin = getAuth(initializeApp({ projectId }))
const [owner, other] = ['owner', 'other'].map((role) => {
  const uid = role + randomUUID()
  const email = uid + '@example.com'
  return { uid, email, emailVerified: true, providerData: [{ providerId: 'google.com', uid, email }] }
})
assert.equal((await admin.importUsers([owner, other])).successCount, 2)
const app = express()
const allowed = requireGoogleUid(owner.uid, (token) => admin.verifyIdToken(token))
app.get('/api/status', (_req, res) => res.json({ configured: true, firebase: config }))
app.post('/api/status', allowed, (_req, res) => res.json({ authorized: true }))
let requests = 0
app.post('/api/sync', allowed, (_req, res) => {
  requests++
  res.json({ ok: true })
})
// The upstream Google account chooser is the only simulated boundary.
// Send a fictitious Google credential through the Web SDK to the Auth emulator.
const chooser = {
  name: 'local-google-chooser',
  setup(builder) {
    builder.onResolve({ filter: /^firebase\/auth$/ }, (args) =>
      args.importer.endsWith('firebaseClient.ts')
        ? { path: 'local-chooser', namespace: 'chooser' }
        : undefined,
    )
    builder.onLoad({ filter: /.*/, namespace: 'chooser' }, () => ({
      resolveDir: process.cwd(),
      contents: `
      export * from 'firebase/auth'
      import {GoogleAuthProvider,signInWithCredential} from 'firebase/auth'
      export function signInWithPopup(auth,provider){
        if(provider.providerId!=='google.com')throw Error('Google expected')
        const {uid,email}=window.testIdentity
        const credential=GoogleAuthProvider.credential(JSON.stringify({sub:uid,email,email_verified:true}))
        return signInWithCredential(auth,credential)
      }`,
    }))
  },
}
const bundle = await build({
  plugins: [chooser],
  stdin: {
    resolveDir: process.cwd(),
    loader: 'tsx',
    contents: `
import {initializeApp} from 'firebase/app'
import {getAuth,connectAuthEmulator} from 'firebase/auth'
import {createRoot} from 'react-dom/client'
import {AccessProvider, GoogleAccess, useAccess} from './src/access'
const app=initializeApp(${JSON.stringify(config)},'minary')
connectAuthEmulator(getAuth(app),'http://${host}',{disableWarnings:true})
function Test(){
 const access=useAccess()
 return <><GoogleAccess/><button disabled={access.phase!=='authorized'} onClick={()=>access.request('sync',{},new AbortController().signal)}>Importer</button></>
}
createRoot(document.body).render(<AccessProvider><Test/></AccessProvider>)
`,
  },
  jsx: 'automatic',
  write: false,
  bundle: true,
})
app.get('/', (_req, res) =>
  res
    .type('html')
    .send(
      '<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body><script src="/test.js"></script></body></html>',
    ),
)
app.get('/test.js', (_req, res) => res.type('js').send(bundle.outputFiles[0].text))
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
})
try {
  const ctx = await browser.newContext()
  // No external providers, accounts, credentials or Riot requests.
  await ctx.route('**/*', (r) =>
    new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort(),
  )
  const page = await ctx.newPage()
  page.setDefaultTimeout(10000)
  await page.goto('http://127.0.0.1:' + server.address().port)
  const login = page.getByText('Se connecter avec Google')
  async function pick(account) {
    await page.evaluate((user) => {
      window.testIdentity = user
    }, account)
    await login.click()
  }
  await pick(owner)
  await page.getByText('Accès Riot autorisé').waitFor()
  const synced = page.waitForResponse((r) => r.url().endsWith('/api/sync'))
  await page.getByText('Importer').click()
  assert.equal((await synced).status(), 200)
  await page.reload()
  await page.getByText('Accès Riot autorisé').waitFor()
  console.log('Google emulator sign-in, authorized request and session restoration OK')
  await page.getByText('Se déconnecter').click()
  await login.waitFor()
  await page.reload()
  await login.waitFor()
  assert.equal(await page.getByText('Importer').isDisabled(), true)
  assert.equal(
    (await page.request.post('http://127.0.0.1:' + server.address().port + '/api/sync')).status(),
    401,
  )
  console.log('Sign-out, persistence cleared and anonymous refusal OK')
  const denied = page.waitForResponse(
    (r) => r.url().endsWith('/api/status') && r.request().method() === 'POST',
  )
  await pick(other)
  assert.equal((await denied).status(), 403)
  await page.getByText(/Ce compte Google n’est pas autorisé/).waitFor()
  assert.equal(await page.getByText('Importer').isDisabled(), true)
  assert.equal(requests, 1)
  console.log('Other Google UID refused, no additional import OK')
} finally {
  await browser.close()
  server.close()
  await admin.deleteUsers([owner.uid, other.uid])
}
