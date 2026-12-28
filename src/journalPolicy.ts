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

// Compare each profile against the last shared version. An absent profile can
// represent either a new profile on the other device or a deletion.
export async function profileHashes(state: State) {
  return Promise.all(
    state.profiles.map(async (profile) => {
      const bytes = new TextEncoder().encode(JSON.stringify(profile))
      const digest = await crypto.subtle.digest('SHA-256', bytes)
      return [profile.id, Array.from(new Uint8Array(digest)).join('.')] as const
    }),
  )
}

export async function combineProfiles(
  local: State,
  remote: State,
  baseline?: Awaited<ReturnType<typeof profileHashes>>,
) {
  const base = new Map(baseline)
  const left = new Map(await profileHashes(local))
  const right = new Map(await profileHashes(remote))
  if (left.size !== local.profiles.length || right.size !== remote.profiles.length) return
  const profiles: State['profiles'] = []
  for (const id of new Set([...right.keys(), ...left.keys()])) {
    const a = left.get(id)
    const b = right.get(id)
    const old = base.get(id)
    if (a !== b && a !== old && b !== old) return
    const source = a === old ? remote : local
    const profile = source.profiles.find((item) => item.id === id)
    if (profile) profiles.push(profile)
  }
  if (!profiles.length) return
  const active =
    profiles.find((p) => p.id === local.active) ??
    profiles.find((p) => p.id === remote.active) ??
    profiles[0]
  return { version: local.version, active: active.id, profiles }
}
