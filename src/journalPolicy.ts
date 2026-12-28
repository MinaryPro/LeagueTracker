import { initial, type State } from './model.ts'

export function journalAction({
  empty,
  localHash,
  remoteHash,
  baseHash,
  baseGeneration,
  remoteGeneration,
  publish,
}: {
  empty: boolean
  localHash: string
  remoteHash?: string
  baseHash?: string
  baseGeneration?: string
  remoteGeneration?: string
  publish: boolean
}) {
  if (!remoteGeneration) {
    if (publish && !empty) return 'push'
    return baseGeneration ? 'missing' : 'idle'
  }
  if (localHash === remoteHash) return 'same'
  if ((!baseGeneration && empty) || localHash === baseHash) return 'pull'
  if (baseGeneration === remoteGeneration) return 'push'
  return 'conflict'
}

export function isEmptyJournal(state: State) {
  const sample = initial()
  if (state.profiles.length !== 1) return false
  const profile = state.profiles[0]
  return JSON.stringify({ ...profile, id: sample.active }) === JSON.stringify(sample.profiles[0])
}
