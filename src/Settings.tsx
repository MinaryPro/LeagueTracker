import { GoogleAccess } from './access'
import { useLayoutEffect, useState, type FormEvent } from 'react'
import { Database, Download, ExternalLink, Plus, Shield, Trash2, UserRound } from 'lucide-react'
import { Dialog, Panel, Select, useTracker } from './ui'
import {
  newProfile,
  profileSchema,
  queues,
  regions,
  tiers,
  divisions,
  recent,
  isoLocal,
  type Queue,
  type Profile,
  type Rank,
  type Sample,
} from './model'
import { move, rankName, timeline, apex } from './ranks'
import { download, importProfiles, restore } from './storage'

export async function picture(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) || file.size > 8000000)
    throw Error('Choisis une image PNG, JPEG, GIF ou WebP de moins de 8 Mo.')
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(Error('Lecture impossible'))
    reader.readAsDataURL(file)
  })
}
export function NewProfile() {
  const { state, commit, go } = useTracker()
  const [name, set] = useState('')
  return (
    <Dialog title="Nouveau profil">
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!name.trim()) return
          const p = newProfile(name.trim())
          if (await commit({ ...state, active: p.id, profiles: [...state.profiles, p] }))
            go('Paramètres')
        }}
      >
        <label>
          Nom du profil
          <input required maxLength={32} value={name} onChange={(e) => set(e.target.value)} />
        </label>
        <button className="primary">Créer le profil</button>
      </form>
    </Dialog>
  )
}
// Keep drafts protected even if sign-in completes while a field is being edited.
function useSettingsDraft(form: string, dirty: boolean) {
  const { settingsDrafts } = useTracker()
  useLayoutEffect(() => {
    if (!dirty) return
    settingsDrafts.add(form)
    return () => {
      settingsDrafts.delete(form)
    }
  }, [settingsDrafts, form, dirty])
}

export function ProfileForm({ modal = false }: { modal?: boolean }) {
  const { p, update, notify, open, demo, setFilter } = useTracker()
  const [edits, set] = useState<Profile>()
  const [readingImage, setReadingImage] = useState(false)
  const draft = edits ?? p
  useSettingsDraft('profil', !modal && (readingImage || !!edits))
  const field = (k: 'riot' | 'tag' | 'name' | 'season', text: string, placeholder = '') => (
    <label>
      {text}
      <input
        maxLength={k === 'tag' ? 10 : 32}
        required={k === 'name' || (modal && ['riot', 'tag'].includes(k))}
        placeholder={placeholder}
        value={draft[k]}
        onChange={(e) =>
          set({ ...draft, [k]: k === 'tag' ? e.target.value.replace(/^#/, '') : e.target.value })
        }
      />
    </label>
  )
  async function submit(e: FormEvent) {
    e.preventDefault()
    const data = { ...draft, riot: draft.riot.trim(), tag: draft.tag.trim() }
    if (!!data.tag !== !!data.riot || (modal && !data.riot))
      return notify('Renseigne à la fois ton nom Riot et ton tag.')
    if (p.puuid && p.region !== draft.region)
      return notify('Pour changer de région, crée un profil distinct.')
    const backfill = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'backfill'
    // Keep games, notes and ignored match IDs. Only discard the incremental cursor
    // when the requested depth changes, or the user explicitly requests a backfill.
    const synced = data.days !== p.days ? {} : { ...p.synced }
    if (backfill) delete synced[data.queue]
    const result = profileSchema.safeParse({
      ...p,
      synced,
      name: data.name,
      region: data.region,
      queue: data.queue,
      season: data.season,
      riot: data.riot,
      tag: data.tag,
      days: data.days,
      auto: data.auto,
      avatar: data.avatar,
      banner: data.banner,
      tiltLimit: data.tiltLimit,
      lossLimit: data.lossLimit,
    })
    if (!result.success) return notify('Vérifie les champs du profil.')
    if (await update(result.data, modal)) {
      set(undefined)
      if (p.queue !== data.queue) setFilter({ days: 0, role: '', champ: '' })
      if (modal && !demo && data.tag) open({ type: 'sync' })
      else
        notify(
          backfill || data.days !== p.days
            ? 'Période d’import enregistrée. Clique sur Synchroniser pour rechercher les anciennes parties.'
            : 'Profil enregistré.',
        )
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      {!modal && (
        <div className="pair">
          {field('name', 'Nom du profil')}
          {field('season', 'Saison', 'Split 1')}
        </div>
      )}
      <div className="pair">
        {field('riot', 'Nom Riot', 'Nom de jeu')}
        {field('tag', 'Tagline', 'EUW')}
      </div>
      <div className="pair">
        <label>
          Région
          <Select
            label="Région"
            options={Object.keys(regions)}
            value={draft.region}
            onChange={(v) => set({ ...draft, region: v as Profile['region'] })}
          />
        </label>
        <label>
          File suivie
          <Select
            label="File suivie"
            options={queues}
            value={draft.queue}
            onChange={(v) => set({ ...draft, queue: v as Queue })}
          />
        </label>
      </div>
      <label>
        Période de recherche des anciennes parties
        <Select
          label="Premier import"
          value={String(draft.days)}
          options={{ 1: '24 heures', 7: '7 jours', 30: '30 jours', 90: '90 jours', 365: '1 an' }}
          onChange={(v) => set({ ...draft, days: +v })}
        />
      </label>
      <label className="row">
        <input
          type="checkbox"
          checked={draft.auto}
          onChange={(e) => set({ ...draft, auto: e.target.checked })}
        />
        Synchroniser à l’ouverture si la session Google est autorisée
      </label>
      <small>
        La synchronisation nécessite le serveur Minary configuré. Seuls ton Riot ID, ta région, la file,
        la période et les identifiants de parties sont envoyés au serveur avec ton jeton Firebase.
      </small>
      {!modal && (
        <>
          <div className="pair">
            <label>
              Défaites de suite (0 = désactivée)
              <input
                type="number"
                min={0}
                value={draft.lossLimit}
                onChange={(e) => set({ ...draft, lossLimit: +e.target.value })}
              />
            </label>
          </div>
          <div className="pair">
            {(['avatar', 'banner'] as const).map((k) => (
              <div key={k}>
                <label>
                  {k === 'avatar' ? 'Avatar' : 'Bannière'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const f = e.target.files?.[0]
                      if (f)
                        try {
                          setReadingImage(true)
                          const url = await picture(f)
                          set((d) => ({ ...(d ?? p), [k]: url }))
                        } catch (e) {
                          notify((e as Error).message)
                        } finally {
                          setReadingImage(false)
                        }
                    }}
                  />
                </label>
                {draft[k] && (
                  <button
                    type="button"
                    className="link"
                    onClick={() => set({ ...draft, [k]: undefined })}
                  >
                    Retirer
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
      <button className="primary">
        {modal ? 'Enregistrer et synchroniser' : 'Enregistrer le profil'}
      </button>
      {!modal && !demo && (
        <>
          <button type="submit" name="action" value="backfill" disabled={!draft.riot || !draft.tag}>
            Rechercher les anciennes parties
          </button>
          <small>
            Enregistre la période choisie et relance la recherche pour la file sélectionnée au prochain
            clic sur Synchroniser. Tes parties et débriefs existants restent intacts ; aucun doublon
            n’est ajouté.
          </small>
        </>
      )}
    </form>
  )
}
export const baseRank: Rank = { tier: 'Fer', div: 'IV', lp: 0 }
export function RankFields({ rank, set }: { rank: Rank; set: (r: Rank) => void }) {
  return (
    <div className="row wrap rankFields">
      <label>
        Rang
        <Select
          label="Rang"
          options={tiers}
          value={rank.tier}
          onChange={(v) =>
            set({ tier: v as Rank['tier'], div: apex(v as Rank['tier']) ? 'I' : 'IV', lp: 0 })
          }
        />
      </label>
      {!apex(rank.tier) && (
        <label>
          Division
          <Select
            label="Division"
            value={rank.div}
            options={divisions}
            onChange={(v) => set({ ...rank, div: v as Rank['div'] })}
          />
        </label>
      )}
      <label>
        LP
        <input
          required
          type="number"
          min="0"
          max={apex(rank.tier) ? 9999 : 99}
          value={rank.lp}
          onChange={(e) => set({ ...rank, lp: +e.target.value })}
        />
      </label>
    </div>
  )
}
export function RankDialog() {
  const { p, update } = useTracker()
  const curr = timeline(p, p.queue).rank
  const [rank, set] = useState<Rank>(curr ?? baseRank),
    [reason, why] = useState(''),
    [adjust, toggle] = useState(false),
    [delta, change] = useState(''),
    [date, when] = useState('')
  return (
    <Dialog title={'Classement · ' + queues[p.queue]}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const actual = adjust && curr ? move(curr, Number(delta)) : rank
          const sample: Sample = {
            tier: actual.tier,
            div: actual.div,
            lp: actual.lp,
            delta: adjust ? Number(delta) : undefined,
            queue: p.queue,
            source: adjust ? 'Ajustement' : 'Manuel',
            ts: !adjust && date ? new Date(date).getTime() : Date.now(),
            reason,
          }
          void update({ ...p, samples: [sample, ...p.samples].sort(recent) }, true)
        }}
      >
        {curr && (
          <label className="row">
            <input type="checkbox" checked={adjust} onChange={(e) => toggle(e.target.checked)} />
            Appliquer une variation au rang actuel
          </label>
        )}
        {adjust ? (
          <label>
            Variation signée en LP
            <input type="number" required value={delta} onChange={(e) => change(e.target.value)} />
          </label>
        ) : (
          <>
            <RankFields rank={rank} set={set} />
            <label>
              Date du relevé (par défaut, maintenant)
              <input
                type="datetime-local"
                value={date}
                max={isoLocal(Date.now())}
                onChange={(e) => when(e.target.value)}
              />
            </label>
          </>
        )}
        <label>
          Motif facultatif
          <input
            placeholder="Placement, pénalité, correction…"
            value={reason}
            onChange={(e) => why(e.target.value)}
          />
        </label>
        <button className="primary">Enregistrer le rang</button>
      </form>
    </Dialog>
  )
}
function Archives() {
  const { p, update } = useTracker()
  const [rank, set] = useState<Rank>(baseRank),
    [season, name] = useState('')
  useSettingsDraft('archives', !!season || rank !== baseRank)
  return (
    <Panel title="Saisons précédentes" icon={<Shield />}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault()
          if (await update({ ...p, history: [{ season, ...rank }, ...p.history] })) {
            name('')
            set(baseRank)
          }
        }}
      >
        <label>
          Saison
          <input required value={season} onChange={(e) => name(e.target.value)} />
        </label>
        <RankFields rank={rank} set={set} />
        <button>Archiver le classement</button>
        {p.history.map((s, i) => (
          <div className="row spread" key={i}>
            {s.season} · {rankName(s)} · {s.lp} LP
            <button
              type="button"
              className="icon"
              aria-label="Retirer la saison"
              onClick={() => update({ ...p, history: p.history.filter((x) => x !== s) })}
            >
              <Trash2 />
            </button>
          </div>
        ))}
      </form>
    </Panel>
  )
}
function Data() {
  const { commit, state, notify, go, demo } = useTracker()
  return (
    <Panel title="Stockage local" icon={<Database />}>
      <div className="stack">
        <p>
          Les données restent dans ce navigateur. Un export inclut les captures et les profils. L’import
          ajoute des copies et conserve une sauvegarde de l’état précédent.
        </p>
        <button disabled={demo} onClick={() => download(state)}>
          <Download />
          Exporter en JSON
        </button>
        {!demo && (
          <>
            <label>
              Importer une sauvegarde JSON
              <input
                type="file"
                accept=".json"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (!file) return
                  try {
                    const next = importProfiles(state, JSON.parse(await file.text()))
                    if (
                      confirm(
                        'Ajouter ' + (next.profiles.length - state.profiles.length) + ' profil(s) ?',
                      ) &&
                      (await commit(next, true))
                    )
                      go('Dashboard')
                  } catch {
                    notify('Export non reconnu ou invalide. Les profils existants restent intacts.')
                  }
                }}
              />
            </label>
            <button
              onClick={async () => {
                if (
                  confirm(
                    'Restaurer la sauvegarde précédente ? L’état actuel deviendra la sauvegarde de secours.',
                  )
                )
                  try {
                    if (await commit(await restore(), true)) go('Dashboard')
                  } catch {
                    notify('Aucune sauvegarde disponible.')
                  }
              }}
            >
              Restaurer la sauvegarde locale
            </button>
          </>
        )}
      </div>
    </Panel>
  )
}
function Extras() {
  const { p, update } = useTracker()
  const [name, set] = useState(''),
    [url, link] = useState(''),
    [tag, tagName] = useState('')
  useSettingsDraft('extras', !!(name || url || tag))
  return (
    <>
      <Panel title="Tags de débrief">
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            if (tag.trim() && (await update({ ...p, tags: [...new Set([...p.tags, tag.trim()])] })))
              tagName('')
          }}
        >
          <div className="row wrap">
            {p.tags.map((t) => (
              <button
                type="button"
                className="chip"
                key={t}
                onClick={() => update({ ...p, tags: p.tags.filter((x) => x !== t) })}
              >
                {t} ×
              </button>
            ))}
          </div>
          <div className="row">
            <input
              aria-label="Nouveau tag"
              placeholder="Nouveau tag"
              required
              value={tag}
              onChange={(e) => tagName(e.target.value)}
            />
            <button>Ajouter</button>
          </div>
        </form>
      </Panel>
      <Panel title="Liens rapides" icon={<ExternalLink />}>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            if (await update({ ...p, links: [...p.links, { name, url }] })) {
              set('')
              link('')
            }
          }}
        >
          {p.links.map((l, i) => (
            <div className="row spread" key={i}>
              {l.name}
              <button
                type="button"
                aria-label="Retirer le lien"
                className="icon"
                onClick={() => update({ ...p, links: p.links.filter((x) => x !== l) })}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          <input
            aria-label="Nom du lien"
            placeholder="Nom"
            required
            value={name}
            onChange={(e) => set(e.target.value)}
          />
          <input
            aria-label="URL du lien"
            placeholder="https://…"
            required
            type="url"
            pattern="https?://.+"
            value={url}
            onChange={(e) => link(e.target.value)}
          />
          <button>Ajouter un lien</button>
        </form>
      </Panel>
    </>
  )
}
export function SettingsPage() {
  const { p, state, open, commit, go, demo, cloudJournal } = useTracker()
  return (
    <div key={p.id} className="pair align">
      <div className="stack">
        <Panel
          title="Profil et compte Riot"
          icon={<UserRound />}
          action={
            <button className="link" onClick={() => open({ type: 'new' })}>
              <Plus />
              Profil
            </button>
          }
        >
          <ProfileForm key={p.queue} />
          <div className="row wrap bottomActions">
            {state.profiles.length > 1 && (
              <button
                className="red"
                onClick={async () => {
                  const profiles = state.profiles.filter((x) => x !== p)
                  if (
                    confirm('Supprimer ce profil et ses parties ?') &&
                    (await commit({ ...state, profiles, active: profiles[0].id }, true))
                  )
                    go('Dashboard')
                }}
              >
                Supprimer le profil
              </button>
            )}
          </div>
        </Panel>
        {!demo && (
          <Panel title="Accès Google" icon={<Shield />}>
            <GoogleAccess />
            <small>
              La connexion autorise les requêtes Riot. La déconnexion conserve le journal et les notes
              sur cet appareil.
            </small>
          </Panel>
        )}
        {!demo && cloudJournal && (
          <Panel title="Journal Firebase" icon={<Database />}>
            <div className="stack">
              <small>Profils, parties, notes et réglages partagés entre tes appareils.</small>
              <p role="status">
                {cloudJournal.busy ? 'Synchronisation du journal…' : cloudJournal.message}
              </p>
              <div className="row wrap">
                <button disabled={cloudJournal.busy} onClick={() => void cloudJournal.exportBackup()}>
                  Exporter la copie locale précédente
                </button>
                {cloudJournal.conflict ? (
                  <>
                    <button
                      className="primary"
                      disabled={cloudJournal.busy}
                      onClick={() => void cloudJournal.sync('combine')}
                    >
                      Réunir les profils
                    </button>
                    <button
                      disabled={cloudJournal.busy}
                      onClick={() => void cloudJournal.sync('download')}
                    >
                      Télécharger la version Firebase
                    </button>
                    <button
                      disabled={cloudJournal.busy}
                      onClick={() => void cloudJournal.sync('remote')}
                    >
                      Utiliser Firebase et exporter la copie locale
                    </button>
                    <button disabled={cloudJournal.busy} onClick={() => void cloudJournal.sync('local')}>
                      Utiliser la copie locale et exporter la version Firebase
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      disabled={cloudJournal.busy}
                      onClick={() => void cloudJournal.sync('publish')}
                    >
                      Synchroniser le journal
                    </button>
                  </>
                )}
              </div>
            </div>
          </Panel>
        )}
        <Archives />
      </div>
      <div className="stack">
        <Data />
        <Extras />
        <small>
          Minary Tracker isn’t endorsed by Riot Games and doesn’t reflect the views or opinions of Riot
          Games or anyone officially involved in producing or managing League of Legends. League of
          Legends and Riot Games are trademarks or registered trademarks of Riot Games, Inc.
        </small>
      </div>
    </div>
  )
}
