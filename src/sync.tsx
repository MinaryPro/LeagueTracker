import { useState, useEffect } from 'react'
import { date, clock, kdaText, gameSchema, sampleSchema, type Profile, type Queue } from './model'
import { z } from 'zod'
import { merge, type Sync } from './ranks'
import { Dialog, useTracker } from './ui'
const responseSchema = z.object({
  puuid: z.string(),
  ids: z.array(z.string()),
  ts: z.number(),
  games: z.array(gameSchema),
  more: z.boolean(),
  sample: sampleSchema.optional(),
})
export class Quota extends Error {
  seconds: number
  constructor(seconds: number) {
    super('Quota atteint. Réessaie dans ' + seconds + ' s.')
    this.seconds = seconds
  }
}
export async function fetchGames(
  p: Profile,
  code: string,
  since: number,
  signal: AbortSignal,
): Promise<Sync> {
  const known = [
    ...p.games
      .filter((g) => g.queue === p.queue)
      .map((g) => g.matchId)
      .filter(Boolean),
    ...p.ignored,
  ].slice(0, 5000)
  const r = await fetch('./api/sync', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + code },
    redirect: 'error',
    body: JSON.stringify({ name: p.riot, tag: p.tag, region: p.region, queue: p.queue, known, since }),
  })
  if (!r.headers.get('content-type')?.includes('application/json'))
    throw Error('Serveur Riot indisponible. Vérifie la configuration de l’hébergement.')
  const raw = await r.json()
  if (!r.ok) {
    if (r.status === 401) sessionStorage.removeItem('sync-code')
    if (r.status === 429) throw new Quota(Number(r.headers.get('Retry-After')) || 60)
    throw Error(raw.error || 'Échec de la synchronisation.')
  }
  return responseSchema.parse(raw)
}
export function SyncDialog() {
  const { sync } = useTracker()
  const [code, set] = useState('')
  const [configured, status] = useState<boolean>()
  useEffect(() => {
    fetch('./api/status')
      .then((r) => r.json())
      .then((data) => status(data.configured === true))
      .catch(() => status(false))
  }, [])
  return (
    <Dialog title="Accès à la synchronisation">
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (!configured || /^RGAPI-/i.test(code)) return
          sessionStorage.setItem('sync-code', code)
          sync(code)
        }}
      >
        {configured === false && (
          <div className="notice">
            Serveur Riot absent ou non configuré. Sur Vercel, renseigne RIOT_API_KEY et SYNC_PASSWORD
            dans les variables d’environnement et redéploie. En local, utilise le fichier .env.
            La saisie manuelle et l’OCR restent disponibles.
          </div>
        )}
        <p>
          Entre le code personnel SYNC_PASSWORD du serveur. L’accès reste actif dans cet onglet jusqu’à
          sa fermeture.
        </p>
        <label>
          Code de synchronisation
          <input
            required
            type="password"
            disabled={!configured}
            autoComplete="off"
            minLength={12}
            pattern="[!-~]+"
            title="12 caractères minimum, sans espaces ni accents"
            value={code}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        {/^RGAPI-/i.test(code) && <p className="red">Ne saisis jamais la clé Riot ici.</p>}
        <button disabled={!configured || /^RGAPI-/i.test(code)} className="primary">
          Synchroniser
        </button>
      </form>
    </Dialog>
  )
}
export function candidates(p: Profile, g: Sync['games'][number]) {
  return p.games.filter((m) => m.queue === g.queue && !m.matchId && Math.abs(m.ts - g.ts) < 5400000)
}
export function MergeDialog({ data, queue }: { data: Sync; queue: Queue }) {
  const { p, update, notify } = useTracker()
  const [links, set] = useState<Record<string, string>>({})
  return (
    <Dialog title="Vérifier les correspondances">
      <div className="stack">
        <p>
          Une saisie manuelle est proche de ces parties. Choisis laquelle enrichir avec les statistiques
          Riot. Ton débrief, tes LP et ta capture seront conservés.
        </p>
        {data.games.map((g) => {
          const options = candidates(p, g)
          return options.length ? (
            <label key={g.id}>
              {date(g.ts)} · {clock(g.ts)} · {g.champion} · {kdaText(g)}
              <select
                value={links[g.matchId!] || ''}
                onChange={(e) => set({ ...links, [g.matchId!]: e.target.value })}
              >
                <option value="">Conserver séparément</option>
                {options.map((m) => (
                  <option
                    key={m.id}
                    value={m.id}
                    disabled={Object.values(links).includes(m.id) && links[g.matchId!] !== m.id}
                  >
                    {clock(m.ts)} · {m.champion} · {kdaText(m)}
                  </option>
                ))}
              </select>
            </label>
          ) : null
        })}
        <button
          className="primary"
          onClick={async () => {
            if (await update(merge(p, queue, data, links), true))
              notify(
                data.more
                  ? 'Lot enregistré. Relance la synchronisation pour poursuivre.'
                  : 'Parties synchronisées.',
              )
          }}
        >
          Confirmer l’import
        </button>
      </div>
    </Dialog>
  )
}
