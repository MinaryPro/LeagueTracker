import { useState, useEffect, useRef } from 'react'
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts'
import { Dialog, Portrait, GearStrip, GearIcon, useTracker, Spinner } from './ui'
import { detailSchema, duration, results, type MatchDetail, type Game, type MatchPlayer } from './model'
import { readMatchDetail, writeMatchDetail } from './storage'
import { rankPlayers } from './matchScore'
const digits = (n?: number) => (n == null ? '—' : n.toLocaleString('fr-FR'))
function Players({ data, g }: { data: MatchDetail; g: Game }) {
  const own = data.roster.find((p) => p.self)
  const winning = own
    ? g.result === 'win'
      ? own.team
      : data.roster.find((p) => p.team !== own.team)?.team
    : undefined
  const ranked = winning == null || g.result === 'remake' ? [] : rankPlayers(data.roster, winning)
  const [sort, setSort] = useState(false)
  const opponent =
    own?.role === 'Inconnu'
      ? undefined
      : data.roster.find((p) => p.team !== own?.team && p.role === own?.role)
  const row = (p: MatchPlayer, i: number) => {
    const rating = ranked.find((r) => r.player === p)
    return (
      <tr key={i} className={p.self ? 'myPlayer' : ''}>
        <td>
          {rating ? (
            <>
              <b>#{rating.rank}</b>
              <small>{rating.score.toFixed(1)} / 10</small>
              {rating.award && (
                <span className={'award ' + rating.award.toLowerCase()}>{rating.award}</span>
              )}
            </>
          ) : (
            '—'
          )}
        </td>
        <td>
          <div className="row">
            <Portrait name={p.champion} />
            <span>
              <b>{p.champion}</b>
              <small>
                {p.self ? 'Moi · ' : ''}
                {p.role}
              </small>
            </span>
          </div>
        </td>
        <td>
          <b>
            {p.k}/{p.d}/{p.a}
          </b>
        </td>
        <td>{digits(p.cs)}</td>
        <td>{digits(p.damage)}</td>
        <td>{digits(p.gold)}</td>
        <td>{digits(p.vision)}</td>
        <td>
          <GearStrip g={p} />
        </td>
      </tr>
    )
  }
  const table = (players: MatchPlayer[]) => (
    <div className="matchTableScroll">
      <table className="matchTable">
        <thead>
          <tr>
            {['Score', 'Champion', 'K/D/A', 'CS', 'Dégâts', 'Or', 'Vision', 'Build'].map((s) => (
              <th key={s}>{s}</th>
            ))}
          </tr>
        </thead>
        <tbody>{players.map(row)}</tbody>
      </table>
    </div>
  )
  return (
    <div className="stack">
      <div className="row spread wrap">
        <h3>Classement des joueurs</h3>
        <button onClick={() => setSort(!sort)}>{sort ? 'Voir par équipe' : 'Trier par score'}</button>
      </div>
      {sort && ranked.length
        ? table(ranked.map((r) => r.player))
        : [...new Set(data.roster.map((p) => p.team))].map((team) => (
            <section className={'teamBlock ' + (team === winning ? 'winning' : '')} key={team}>
              <h3>
                {team === own?.team ? 'Mon équipe' : 'Équipe adverse'}{' '}
                {g.result !== 'remake' && winning != null
                  ? team === winning
                    ? '· Victoire'
                    : '· Défaite'
                  : ''}
              </h3>
              {table(data.roster.filter((p) => p.team === team))}
            </section>
          ))}
      <details className="scoreExplain">
        <summary>Comment est calculé le score Minary ?</summary>
        <p>
          Score maison sur 10, non officiel : KDA 30 %, participation aux kills 25 %, dégâts 20 %, or 10
          %, farming 5 %, vision 10 %. Dégâts, or, farming et vision sont comparés au même rôle si
          possible. Les mesures absentes sont ignorées et les poids renormalisés. MVP = meilleur score de
          l’équipe gagnante ; ACE = meilleur score de l’équipe perdante. Cela reste une approximation,
          pas une mesure du niveau réel.
        </p>
      </details>
      {own && opponent && (
        <section className="matchCompare">
          <h3>Mon duel · {own.role}</h3>
          <div className="row spread">
            <b>{own.champion}</b>
            <b>{opponent.champion}</b>
          </div>
          {(['cs', 'damage', 'gold', 'vision'] as const).map((key, i) => (
            <div className="compareLine" key={key}>
              <b>{digits(own[key])}</b>
              <span>{['CS', 'Dégâts', 'Or', 'Vision'][i]}</span>
              <b>{digits(opponent[key])}</b>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
export function MatchDialog({ game: g }: { game: Game }) {
  const { p, demo, open } = useTracker()
  const key = [p.id, p.puuid ?? p.riot + '#' + p.tag, p.region, g.matchId].join('|')
  const [data, setData] = useState<MatchDetail | undefined>(g.roster ? { roster: g.roster } : undefined)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [code, setCode] = useState(''),
    [ask, setAsk] = useState(false)
  const [wantTimeline, setWantTimeline] = useState(false)
  const active = useRef(true),
    abort = useRef<AbortController | null>(null)
  useEffect(() => {
    active.current = true
    if (!demo && g.matchId)
      void readMatchDetail(key)
        .then((d) => {
          if (!active.current) return
          if (d) setData((old) => (old?.timeline ? old : d))
          else if (!g.roster && sessionStorage.getItem('sync-code') && !abort.current)
            void fetchDetail(false)
        })
        .catch(() => {})
    return () => {
      active.current = false
      abort.current?.abort()
    }
  }, [key, demo, g.matchId])
  async function fetchDetail(timeline: boolean, password?: string) {
    if (busy || (abort.current && !abort.current.signal.aborted) || demo || !g.matchId) return
    const pass = password || sessionStorage.getItem('sync-code')
    if (!pass) {
      setWantTimeline(timeline)
      setAsk(true)
      return
    }
    if (/^RGAPI-/i.test(pass)) {
      setError('Utilise ton code privé de synchronisation, jamais la clé Riot.')
      return
    }
    setBusy(true)
    setError('')
    setAsk(false)
    const ctrl = new AbortController()
    abort.current = ctrl
    try {
      const r = await fetch('./api/detail', {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + pass },
        body: JSON.stringify({
          name: p.riot,
          tag: p.tag,
          region: p.region,
          matchId: g.matchId,
          timeline,
        }),
      })
      const raw = await r.json()
      if (!r.ok) {
        if (r.status === 401) {
          sessionStorage.removeItem('sync-code')
          setAsk(true)
          setWantTimeline(timeline)
        }
        throw Error(
          r.status === 429
            ? 'Quota Riot atteint. Réessaie dans ' + (r.headers.get('Retry-After') || '60') + ' s.'
            : raw.error || 'Détails indisponibles.',
        )
      }
      const parsed = detailSchema.parse(raw)
      if (!active.current) return
      sessionStorage.setItem('sync-code', pass)
      setData(parsed)
      void writeMatchDetail(key, parsed).catch(() => {})
    } catch (e) {
      if (!ctrl.signal.aborted && active.current)
        setError(e instanceof Error ? e.message : 'Détails indisponibles.')
    } finally {
      abort.current = null
      if (active.current) setBusy(false)
    }
  }
  const timeline = data?.timeline
  return (
    <Dialog title="Fiche du match" wide>
      <div className="stack matchSheet">
        <div className={'matchHero ' + g.result}>
          <div className="row wrap">
            <Portrait name={g.champion} />
            <div>
              <h2>
                {results[g.result]} · {g.champion}
              </h2>
              <p>
                {g.role} · {duration(g.duration)} · {g.k ?? '—'}/{g.d ?? '—'}/{g.a ?? '—'}
              </p>
            </div>
          </div>
          <GearStrip g={g} />
        </div>
        {data ? (
          <Players data={data} g={g} />
        ) : (
          <p>
            Les anciennes parties ne contiennent pas encore la composition des équipes. Récupère les
            détails sans réimporter ton journal.
          </p>
        )}
        {!data && !demo && (
          <button disabled={busy} className="primary" onClick={() => void fetchDetail(false)}>
            Charger les 10 joueurs
          </button>
        )}
        {data && !timeline && !demo && g.matchId && (
          <button disabled={busy} onClick={() => void fetchDetail(true)}>
            Charger la chronologie (à la demande)
          </button>
        )}
        {ask && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              void fetchDetail(wantTimeline, code)
            }}
          >
            <label>
              Code privé de synchronisation
              <input
                type="password"
                autoComplete="off"
                minLength={12}
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <button className="primary">Charger</button>
          </form>
        )}
        {busy && (
          <div role="status" className="row">
            <Spinner /> Récupération Riot…
          </div>
        )}
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
        {timeline && (
          <section className="stack">
            <h3>Chronologie du match</h3>
            <div className="matchChart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={timeline.frames}>
                  <CartesianGrid stroke="#26364a" vertical={false} />
                  <XAxis dataKey="minute" unit=" min" />
                  <YAxis width={48} />
                  <Tooltip />
                  <Legend />
                  <Line
                    dataKey="allyGold"
                    name="Or allié"
                    stroke="#61ddc3"
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    dataKey="enemyGold"
                    name="Or adverse"
                    stroke="#f38299"
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="matchChart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={timeline.frames}>
                  <CartesianGrid stroke="#26364a" vertical={false} />
                  <XAxis dataKey="minute" unit=" min" />
                  <YAxis width={48} />
                  <Tooltip />
                  <Legend />
                  <Line
                    dataKey="cs"
                    name="Mes CS"
                    stroke="#61ddc3"
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    dataKey="opponentCs"
                    name="CS adverses"
                    stroke="#f38299"
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <h3>Achats et événements</h3>
            <div className="matchEvents">
              {timeline.events.map((e, i) => (
                <div className="row" key={i}>
                  <small>{e.minute} min</small>
                  {e.item != null && <GearIcon kind="items" id={e.item} />}
                  <span>{e.label}</span>
                </div>
              ))}
            </div>
          </section>
        )}
        <button onClick={() => open({ type: 'game', game: g, express: true })}>Mon débrief</button>
      </div>
    </Dialog>
  )
}
