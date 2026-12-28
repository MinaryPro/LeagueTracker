import assert from 'node:assert/strict'
import { initializeApp as initializeAdmin } from 'firebase-admin/app'
import { getAuth as getAdminAuth } from 'firebase-admin/auth'
import { initializeApp } from 'firebase/app'
import {
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signOut,
} from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore, terminate } from 'firebase/firestore'
import { journalFirestore, journalHash } from '../src/journalFirestore.ts'
import { initial } from '../src/model.ts'

assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099')
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080')
const app = initializeApp({ projectId: 'demo-minary', apiKey: 'fake-api-key' }, 'minary')
const auth = getAuth(app)
const db = getFirestore(app)
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
connectFirestoreEmulator(db, '127.0.0.1', 8080)
const cloud = journalFirestore('journal-owner')
async function login(uid) {
  const credential = GoogleAuthProvider.credential(
    JSON.stringify({ sub: uid, email: uid + '@example.com', email_verified: true }),
  )
  const { user } = await signInWithCredential(auth, credential)
  assert.equal(user.uid, uid)
}
const denied = { code: 'permission-denied' }
const admin = getAdminAuth(initializeAdmin({ projectId: 'demo-minary' }))
const users = ['journal-owner', 'other-owner'].map((uid) => {
  const email = uid + '@example.com'
  return { uid, email, emailVerified: true, providerData: [{ providerId: 'google.com', uid, email }] }
})
assert.equal((await admin.importUsers(users)).successCount, 2)
try {
  await assert.rejects(cloud.head(), denied)
  await login('journal-owner')
  assert.equal(await cloud.head(), undefined)
  const journal = initial()
  journal.profiles[0].name = 'Journal de test'
  const bytes = new TextEncoder().encode(JSON.stringify(journal))
  const hash = await journalHash(bytes)
  const saved = await cloud.write(undefined, bytes, hash)
  const head = await cloud.head()
  assert.equal(head?.generation, saved.generation)
  assert.deepEqual(await cloud.read(head), journal)
  await assert.rejects(cloud.write(undefined, bytes, hash), /autre appareil/)
  await signOut(auth)
  await login('other-owner')
  await assert.rejects(cloud.head(), denied)
  await assert.rejects(journalFirestore('other-owner').head(), denied)
  console.log('Firestore journal, revision and owner-only rules OK')
} finally {
  await signOut(auth)
  await terminate(db)
}
