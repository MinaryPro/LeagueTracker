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
