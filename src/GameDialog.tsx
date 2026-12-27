import { useState, useEffect, useContext, useRef, type FormEvent } from 'react'
import { Check, ChevronDown, ImagePlus, ScanText, Trash2, X } from 'lucide-react'
import {
  gameSchema,
  isoLocal,
  uid,
  kdaText,
  number,
  duration,
  queues,
  roles,
  isRanked,
  results,
  recent,
  kp,
  csMin,
  type Game,
  type Queue,
} from './model'
import { Dialog, DragonContext, Portrait, Select, Spinner, useTracker } from './ui'
import { parseText } from './recognize'
import { Rating, Matchup } from './MatchVisuals'
import { myMatchRank } from './matchScore'
import { picture } from './Settings'
import { fmt, pct } from './stats'

const labels: Partial<Record<keyof Game, string>> = {
  champion: 'Champion',
  k: 'Kills',
  d: 'Morts',
  a: 'Assists',
  tk: 'Kills équipe',
  td: 'Morts équipe',
  ta: 'Assists équipe',
  cs: 'CS',
  csm: 'CS/min',
  vision: 'Vision',
  dmg: 'Dégâts (k)',
  gold: 'Gold',
  placement: 'Place manuelle',
  lp: 'LP',
  duration: 'Durée',
  result: 'Résultat',
  matchup: 'Adversaire',
  matchup2: 'Duo adverse',
  champion2: 'Duo allié',
  draft: 'Draft',
  items: 'Objets',
  spells: 'Sorts',
  runes: 'Runes',
}
function Scale({
  name,
  min,
  value,
  onChange,
}: {
  name: string
  min: number
  value?: number
  onChange: (n?: number) => void
}) {
  return (
    <div>
      <div className="row spread">
        <strong>{name}</strong>
        <small>{value == null ? 'Facultatif' : value + ' / 10'}</small>
      </div>
      <div className={'scale ' + (min ? '' : 'tilt')}>
        {Array.from({ length: 11 - min }, (_, i) => i + min).map((v) => (
          <button
            type="button"
            aria-label={name + ' ' + v}
            key={v}
            aria-pressed={v === value}
            onClick={() => onChange(v === value ? undefined : v)}
          >
            {v}
          </button>
        ))}
      </div>
    </div>
  )
}
export function GameDialog({ original, express = false }: { original?: Game; express?: boolean }) {
  const { p, all, notify, update } = useTracker()
  const { names } = useContext(DragonContext)
  const pasted = useRef<HTMLTextAreaElement>(null)
  const [g, set] = useState<Game>(
    () =>
      original ?? {
        id: uid(),
        queue: p.queue,
        ts: Date.now(),
        champion: '',
        result: 'win',
        role: all[0]?.role ?? 'Inconnu',
        reviewed: false,
        tags: [],
      },
  )
  const [text, read] = useState(''),
    [detail, show] = useState(!express),
    [ocr, scanning] = useState(false),
    [error, fail] = useState(''),
    [custom, tag] = useState(''),
    [tags, options] = useState([...new Set([...p.tags, ...g.tags])])
  const [time, writeTime] = useState(g.duration == null ? '' : duration(g.duration))
  const patch = (part: Partial<Game>) => {
    set((prev) => ({ ...prev, ...part }))
    fail('')
  }
  const detected = parseText(text, [
    ...new Set([...Object.values(names), ...all.map((g) => g.champion)]),
  ])
  function apply() {
    patch({ ...detected, ...(detected.lp != null ? { estimated: false } : {}) })
    if (detected.duration != null) writeTime(duration(detected.duration))
    show(true)
    read('')
  }
  async function file(image: File) {
    try {
      patch({ screenshot: await picture(image) })
    } catch (e) {
      fail((e as Error).message)
    }
  }
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      const image = e.clipboardData?.files[0]
      if (image) {
        e.preventDefault()
        void file(image)
      } else if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement))
        read(e.clipboardData?.getData('text') ?? '')
    }
    function key(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey
      )
        return
      if (/^\d$/.test(e.key)) patch({ note: Number(e.key) || 10 })
    }
    document.addEventListener('paste', paste)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('paste', paste)
      document.removeEventListener('keydown', key)
    }
  }, [])
  const champ = (key: 'champion' | 'matchup' | 'champion2' | 'matchup2') => (
    <label>
      {labels[key]}
      <input
        list="champions"
        required={key === 'champion'}
        value={g[key] || ''}
        onChange={(e) => patch({ [key]: e.target.value })}
        placeholder="Rechercher…"
      />
    </label>
  )
  const score = myMatchRank(g)
  const num = (key: keyof Game) => (
    <label key={key}>
      {labels[key]}
      <input
        type="number"
        step={['csm', 'dmg'].includes(key) ? 'any' : 1}
        min={key === 'lp' ? undefined : key === 'placement' ? 1 : 0}
        max={key === 'placement' ? 10 : undefined}
        value={String(g[key] ?? '')}
        placeholder={key === 'placement' && score ? 'Auto · #' + score.rank : '—'}
        onChange={(e) =>
          patch({ [key]: number(e.target.value), ...(key === 'lp' ? { estimated: false } : {}) })
        }
      />
    </label>
  )
  async function submit(reviewed: boolean) {
    if (!g.champion.trim() || !Number.isFinite(g.ts) || g.ts > Date.now() + 60000)
      return fail('Vérifie le champion et la date.')
    if (time && !/^\d{1,3}:[0-5]\d$/.test(time)) {
      show(true)
      return fail('Durée attendue en minutes et secondes, par exemple 32:04.')
    }
    const lp =
      g.result === 'remake'
        ? 0
        : !isRanked(g.queue) || g.lp == null
          ? undefined
          : g.result === 'loss'
            ? -Math.abs(g.lp)
            : Math.abs(g.lp)
    const newTag = custom.trim()
    const chosen = newTag ? [...new Set([...g.tags, newTag])] : g.tags
    const parsed = gameSchema.safeParse({
      ...g,
      // An old match may have players supplied by the detail cache for display only.
      roster: p.games.find((x) => x.id === g.id)?.roster,
      tags: chosen,
      lp,
      estimated: !!g.estimated && lp === original?.lp,
      duration: time ? Number(time.split(':')[0]) * 60 + Number(time.split(':')[1]) : undefined,
      reviewed,
    })
    if (!parsed.success) {
      show(true)
      return fail(
        'Statistique invalide. Vérifie le champ ' + parsed.error.issues[0].path.join(' ') + '.',
      )
    }
    const games = [parsed.data, ...p.games.filter((x) => x.id !== g.id)].sort(recent)
    if (
      await update(
        { ...p, games, tags: newTag ? [...new Set([...tags, newTag])] : tags, queue: g.queue },
        true,
      )
    )
      notify(reviewed ? 'Partie enregistrée.' : 'Débrief reporté.')
  }
  function toggle(t: string) {
    patch({ tags: g.tags.includes(t) ? g.tags.filter((x) => x !== t) : [...g.tags, t] })
  }
  function addTag() {
    const t = custom.trim()
    if (t) {
      options([...new Set([...tags, t])])
      if (!g.tags.includes(t)) toggle(t)
      tag('')
    }
  }
  async function runOcr() {
    scanning(true)
    fail('')
    try {
      const content = await (await import('./ocr')).readImage(g.screenshot!)
      read(content)
      requestAnimationFrame(() => pasted.current?.scrollIntoView({ block: 'center' }))
      if (!content.trim()) fail('Aucun texte reconnu. Essaie une capture recadrée.')
    } catch {
      fail('Lecture OCR impossible. Vérifie le chargement du modèle.')
    } finally {
      scanning(false)
    }
  }
  return (
    <Dialog
      wide
      title={express ? 'Débrief express' : original ? 'Modifier la partie' : 'Ajouter une partie'}
    >
      <form
        className="stack"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void submit(true)
        }}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault()
            e.currentTarget.requestSubmit()
          }
        }}
      >
        {original && (
          <div className="row spread wrap recap">
            <div className="row">
              <Portrait name={g.champion} />
              <b>{g.champion}</b>
              <span className={g.result}>{results[g.result]}</span>
            </div>
            {kdaText(g)} · {fmt(csMin(g))} CS/min · {pct(kp(g))} KP
            <button className="link" type="button" onClick={() => show(!detail)}>
              {detail ? 'Réduire' : 'Statistiques'}
              <ChevronDown />
            </button>
          </div>
        )}
        {original && (
          <div className="duelRating">
            <Matchup g={g} />
            <Rating g={g} />
          </div>
        )}
        {(detail || text) && (
          <div className="stack">
            <label>
              Coller des statistiques
              <textarea
                ref={pasted}
                rows={2}
                placeholder="Jinx · Victoire · 12/3/8 · 32:14 · 241 CS · +22 LP"
                value={text}
                onChange={(e) => read(e.target.value)}
              />
            </label>
            {text && (
              <div className="notice stack">
                {Object.keys(detected).length ? (
                  <>
                    <b>À vérifier avant application</b>
                    <div className="row wrap">
                      {Object.entries(detected).map(([k, v]) => (
                        <span key={k}>
                          {labels[k as keyof Game]} ·{' '}
                          {k === 'duration'
                            ? duration(+v)
                            : k === 'result'
                              ? results[v as Game['result']]
                              : String(v)}
                        </span>
                      ))}
                    </div>
                    <button type="button" onClick={apply}>
                      Appliquer les valeurs reconnues
                    </button>
                  </>
                ) : (
                  <>Aucun champ certain. Isole la ligne du joueur.</>
                )}
              </div>
            )}
          </div>
        )}
        {detail && (
          <>
            <div className="row choices">
              {(['win', 'loss', 'remake'] as const).map((r) => (
                <button
                  key={r}
                  className={r}
                  type="button"
                  aria-pressed={g.result === r}
                  onClick={() =>
                    patch({ result: r, estimated: false, lp: g.result === 'remake' ? undefined : g.lp })
                  }
                >
                  {results[r]}
                </button>
              ))}
            </div>
            <div className="pair">
              <label>
                File
                <Select
                  label="File de partie"
                  value={g.queue}
                  options={g.matchId ? { [g.queue]: queues[g.queue] } : queues}
                  onChange={(q) => patch({ queue: q as Queue })}
                />
              </label>
              <label>
                Début
                <input
                  type="datetime-local"
                  required
                  value={Number.isFinite(g.ts) ? isoLocal(g.ts) : ''}
                  max={isoLocal(Date.now())}
                  onChange={(e) => patch({ ts: new Date(e.target.value).getTime() })}
                />
              </label>
              {champ('champion')}
              <label>
                Rôle
                <Select
                  label="Rôle joué"
                  options={roles}
                  value={g.role}
                  onChange={(role) => patch({ role: role as Game['role'] })}
                />
              </label>
              {champ('matchup')}
              <label>
                Durée (mm:ss)
                <input value={time} onChange={(e) => writeTime(e.target.value)} placeholder="32:14" />
              </label>
              {(g.role === 'ADC' || g.role === 'Support' || g.champion2 || g.matchup2) && (
                <>
                  {champ('champion2')}
                  {champ('matchup2')}
                </>
              )}
            </div>
            <div className="triple">{(['k', 'd', 'a'] as const).map(num)}</div>
            <details>
              <summary>Statistiques avancées et draft</summary>
              <div className="triple">
                {(['tk', 'td', 'ta', 'cs', 'csm', 'vision', 'dmg', 'gold', 'placement'] as const).map(
                  num,
                )}
              </div>
              <small>
                CS/min calculés à partir des CS et de la durée si la case est vide. {pct(kp(g))} KP.
              </small>
              {(['items', 'spells', 'runes'] as const).map((k) => (
                <label key={k}>
                  {labels[k]} · identifiants séparés par des espaces
                  <input
                    defaultValue={g[k]?.join(' ')}
                    onChange={(e) =>
                      patch({
                        [k]: e.target.value.trim()
                          ? e.target.value.trim().split(/[ ,]+/).map(Number)
                          : [],
                      })
                    }
                  />
                </label>
              ))}
              <label>
                Draft
                <input value={g.draft || ''} onChange={(e) => patch({ draft: e.target.value })} />
              </label>
            </details>
          </>
        )}
        {isRanked(g.queue) && g.result !== 'remake' && (
          <div className="row lp">
            {num('lp')}
            <small>
              {g.estimated
                ? 'Estimation Riot, modifiable.'
                : 'Variation facultative, signe selon le résultat. Vide = inconnu.'}
            </small>
          </div>
        )}
        <Scale min={1} name="Note personnelle" value={g.note} onChange={(note) => patch({ note })} />
        <div className="row wrap tags">
          {tags
            .filter((t) => t.toLowerCase() !== 'tilt')
            .map((t) => (
              <button
                type="button"
                className="chip"
                key={t}
                aria-pressed={g.tags.includes(t)}
                onClick={() => toggle(t)}
              >
                {t}
              </button>
            ))}
          <input
            aria-label="Tag libre"
            placeholder="+ Nouveau tag"
            value={custom}
            onChange={(e) => tag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addTag()
              }
            }}
          />
          {custom && (
            <button type="button" onClick={addTag}>
              Ajouter
            </button>
          )}
        </div>
        <label>
          Commentaire
          <textarea
            rows={2}
            placeholder="Un point à retenir ?"
            value={g.comment || ''}
            onChange={(e) => patch({ comment: e.target.value })}
          />
        </label>
        <div
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            const f = e.dataTransfer.files[0]
            if (f) void file(f)
          }}
        >
          <label className="row">
            <ImagePlus />
            Déposer ou coller une capture (Ctrl + V)
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void file(f)
              }}
            />
          </label>
          {g.screenshot && (
            <div className="row wrap">
              <img width="80" src={g.screenshot} alt="Aperçu" />
              <button type="button" onClick={runOcr} disabled={ocr}>
                {ocr ? <Spinner /> : <ScanText />}Lire la capture
              </button>
              <button
                type="button"
                aria-label="Retirer la capture"
                onClick={() => patch({ screenshot: undefined })}
              >
                <X />
              </button>
            </div>
          )}
        </div>
        <small>Touches 1 à 9 pour noter, 0 pour 10. Ctrl + Entrée pour enregistrer.</small>
        <footer>
          {error && (
            <p role="alert" className="red">
              {error}
            </p>
          )}
          <div className="row wrap spread">
            {original && (
              <button
                type="button"
                className="icon red"
                aria-label="Supprimer la partie"
                onClick={() => {
                  if (
                    confirm('Supprimer cette partie ? Elle sera ignorée à la prochaine synchronisation.')
                  )
                    void update(
                      {
                        ...p,
                        games: p.games.filter((x) => x.id !== g.id),
                        ignored: g.matchId ? [...p.ignored, g.matchId] : p.ignored,
                      },
                      true,
                    )
                }}
              >
                <Trash2 />
              </button>
            )}
            <button type="button" className="link" onClick={() => submit(false)}>
              Débriefer plus tard
            </button>
            <button className="primary" disabled={ocr}>
              <Check />
              Enregistrer
            </button>
          </div>
        </footer>
      </form>
    </Dialog>
  )
}
