import { getApp } from 'firebase/app'
import { Bytes, doc, getDocFromServer, getFirestore, runTransaction } from 'firebase/firestore'
import { z } from 'zod'
import { stateSchema } from './model.ts'

const maxChunks = 16
const chunkSize = 400_000
const manifestSchema = z.object({
  generation: z.uuid(),
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  count: z.number().int().min(1).max(maxChunks),
})
export type Manifest = z.infer<typeof manifestSchema>

export async function journalHash(bytes: Uint8Array<ArrayBuffer>) {
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function journalFirestore(uid: string) {
  const db = getFirestore(getApp('minary'))
  const root = doc(db, 'journals', uid)
  const chunk = (index: number) => doc(root, 'chunks', String(index))
  const manifest = (snapshot: Awaited<ReturnType<typeof getDocFromServer>>) =>
    snapshot.exists() ? manifestSchema.parse(snapshot.data()) : undefined
  return {
    async head() {
      return manifest(await getDocFromServer(root))
    },
    async read(expected: Manifest) {
      const rows = await Promise.all(
        Array.from({ length: expected.count }, (_, index) => getDocFromServer(chunk(index))),
      )
      const parts = rows.map((row) => {
        const part = row.data()
        if (part?.generation !== expected.generation || !(part.data instanceof Bytes))
          throw Error('Le journal distant a changé pendant la lecture. Réessaie.')
        return part.data.toUint8Array()
      })
      const data = new Uint8Array(parts.reduce((size, part) => size + part.length, 0))
      let offset = 0
      for (const part of parts) {
        data.set(part, offset)
        offset += part.length
      }
      if ((await journalHash(data)) !== expected.hash) throw Error('Sauvegarde distante incomplète.')
      return stateSchema.parse(JSON.parse(new TextDecoder().decode(data)))
    },
    async write(previous: Manifest | undefined, bytes: Uint8Array<ArrayBuffer>, hash: string) {
      const count = Math.ceil(bytes.length / chunkSize)
      if (count > maxChunks)
        throw new RangeError(
          'Journal trop volumineux pour la synchronisation (6,4 Mo). Exporte une sauvegarde JSON.',
        )
      const generation = crypto.randomUUID()
      await runTransaction(db, async (tx) => {
        const current = manifest(await tx.get(root))
        if (current?.generation !== previous?.generation)
          throw Error('Un autre appareil a modifié le journal. Relance la synchronisation.')
        for (let index = 0; index < count; index++) {
          const start = index * chunkSize
          tx.set(chunk(index), {
            generation,
            data: Bytes.fromUint8Array(bytes.slice(start, start + chunkSize)),
          })
        }
        for (let index = count; index < (current?.count ?? 0); index++) tx.delete(chunk(index))
        tx.set(root, { generation, hash, count })
      })
      return { generation, hash }
    },
  }
}
