import test from 'node:test'
import assert from 'node:assert/strict'
import { initial } from '../src/model.ts'
import { journalAction, isEmptyJournal } from '../src/journalPolicy.ts'

const local = { empty: false, localHash: 'local', publish: false }
const remote = { remoteHash: 'remote', remoteGeneration: '2' }

test('le premier envoi est volontaire et un nouvel appareil récupère le journal', () => {
  assert.equal(journalAction(local), 'idle')
  assert.equal(journalAction({ ...local, empty: true, publish: true }), 'idle')
  assert.equal(journalAction({ ...local, publish: true }), 'push')
  assert.equal(journalAction({ ...local, ...remote, empty: true }), 'pull')
  assert.equal(journalAction({ ...local, ...remote, publish: true }), 'conflict')
})

test('modifications hors ligne, suppressions et conflits de révision', () => {
  assert.equal(journalAction({ ...local, ...remote, baseHash: 'local', baseGeneration: '1' }), 'pull')
  assert.equal(journalAction({ ...local, ...remote, baseHash: 'remote', baseGeneration: '2' }), 'push')
  assert.equal(journalAction({ ...local, ...remote, baseHash: 'old', baseGeneration: '1' }), 'conflict')
  assert.equal(journalAction({ ...local, baseGeneration: '1' }), 'missing')
  assert.equal(journalAction({ ...local, ...remote, localHash: 'remote' }), 'same')
})

test('seul le profil vierge peut être remplacé automatiquement sans révision commune', () => {
  const state = initial()
  assert.equal(isEmptyJournal(state), true)
  state.profiles[0].name = 'Mon journal'
  assert.equal(isEmptyJournal(state), false)
})

test('deux appareils conservent leurs profils distincts et les conflits restent bloqués', async () => {
  const { combineProfiles, profileHashes } = await import('../src/journalPolicy.ts')
  const a = initial(),
    b = initial()
  a.profiles[0].name = 'Principal'
  b.profiles[0].name = 'Secondaire'
  const combined = (await combineProfiles(b, a))!
  assert.deepEqual(
    combined.profiles.map((p) => p.name),
    ['Principal', 'Secondaire'],
  )
  assert.equal((await combineProfiles(b, combined))?.profiles.length, 2)
  const base = await profileHashes(combined)
  const copy = structuredClone(combined)
  copy.profiles[0].name = 'PC'
  combined.profiles[1].name = 'Mobile'
  assert.deepEqual(
    (await combineProfiles(copy, combined, base))?.profiles.map((p) => p.name),
    ['PC', 'Mobile'],
  )
  combined.profiles[0].name = 'Conflit'
  assert.equal(await combineProfiles(copy, combined, base), undefined)
  copy.profiles.shift()
  assert.equal(await combineProfiles(copy, combined, base), undefined)
  combined.profiles[0].name = 'Principal'
  assert.equal((await combineProfiles(copy, combined, base))?.profiles.length, 1)
})
