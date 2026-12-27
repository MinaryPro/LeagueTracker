import { Fragment, useState, useEffect, useRef } from 'react'
import './match-responsive.css'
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
import { Dialog, Portrait, GearIcon, visibleRunes, useTracker, Spinner } from './ui'
import {
  detailSchema,
  duration,
  results,
  date,
  queues,
  type MatchDetail,
  type Game,
  type MatchPlayer,
} from './model'
import { detailKey, readMatchDetail, writeMatchDetail } from './storage'
import { matchRatings, lane } from './matchScore'
import { Loadout, Pick, Rating } from './MatchVisuals'
import { roles } from './model'
import { fmt } from './stats'
const digits = (n?: number) => (n == null ? '—' : n.toLocaleString('fr-FR'))
function Players({ data, g }: { data: MatchDetail; g: Game }) {
  const own = data.roster.find((p) => p.self)
  const winning = own
    ? g.result === 'win'
      ? own.team
      : data.roster.find((p) => p.team !== own.team)?.team
    : undefined
  const ranked = matchRatings(data.roster, g.result)
  const duel = lane(g)
  const opponent = data.roster.find((p) => p.team !== own?.team && p.champion === duel.opponent)
  const [sortByScore, setSortByScore] = useState(false)
  const teams = [...new Set(data.roster.map((p) => p.team))]
  const orderedTeams = teams.sort((a, b) => Number(b === own?.team) - Number(a === own?.team))
  const maxDamage = Math.max(1, ...data.roster.map((p) => p.damage ?? 0))
  const totals = (team: number) => {
    const players = data.roster.filter((p) => p.team === team)
    return {
      kills: players.reduce((sum, p) => sum + p.k, 0),
      gold: players.every((p) => p.gold != null)
        ? players.reduce((sum, p) => sum + (p.gold ?? 0), 0)
        : undefined,
    }
  }
  const compact = (n?: number) =>
    n == null
      ? '—'
      : n >= 1000
        ? (n / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' k'
        : digits(n)
  const row = (p: MatchPlayer) => {
    const rating = ranked.find((r) => r.player === p)
    const teamKills = totals(p.team).kills
    const participation = teamKills > 0 ? Math.round(((p.k + p.a) / teamKills) * 100) : 0
    return (
      <tr
        key={data.roster.indexOf(p)}
        className={
          'playerRow ' +
          (p.team === own?.team ? 'allyPlayer' : 'enemyPlayer') +
          (p.self ? ' myPlayer' : '')
        }
      >
        <td className="playerIdentity">
          <div className="playerWho">
            <Portrait name={p.champion} />
            <span className="playerName" title={p.champion}>
              <b>{p.champion}</b>
              <small>
                {p.self ? 'Moi · ' : ''}
                {p.role}
                {sortByScore && (p.team === own?.team ? ' · Allié' : ' · Adversaire')}
              </small>
            </span>
          </div>
          <div className="playerAbilities">
            {p.spells.map((id, i) => (
              <GearIcon key={'s' + i} kind="spells" id={id} />
            ))}
            {visibleRunes(p.runes)
              .slice(0, 2)
              .map((id, i) => (
                <GearIcon key={'r' + i} kind="runes" id={id} />
              ))}
          </div>
        </td>
        <td className="playerRating">
          {rating ? (
            <>
              <b>{fmt(rating.score)}</b>
              <span className="playerPlace">#{rating.rank}</span>
              {rating.award && (
                <span className={'award ' + rating.award.toLowerCase()}>{rating.award}</span>
              )}
            </>
          ) : (
            '—'
          )}
        </td>
        <td className="playerKda">
          <b>
            {p.k}/<span>{p.d}</span>/{p.a}
          </b>
          <small>{((p.k + p.a) / Math.max(1, p.d)).toFixed(2)}:1</small>
          <small>{participation}% KP</small>
        </td>
        <td className="playerDamage">
          <b title={digits(p.damage)}>{compact(p.damage)}</b>
          {p.damage != null && (
            <span className="damageTrack">
              <i style={{ width: (p.damage / maxDamage) * 100 + '%' }} />
            </span>
          )}
          <small>{p.cs ?? '—'} CS</small>
        </td>
        <td className="playerStats">
          <small>
            Or <b>{digits(p.gold)}</b>
          </small>
          <small>
            Vision <b>{digits(p.vision)}</b>
          </small>
        </td>
        <td className="playerBuild">
          <span className="gearStrip compact">
            {p.items.map((id, i) => (
              <GearIcon key={i} kind="items" id={id} />
            ))}
          </span>
        </td>
      </tr>
    )
  }
  const groupHeading = (team: number) => {
    const ally = team === own?.team
    return (
      <caption className={'matchTeamTitle teamCaption ' + (ally ? 'ally' : 'enemy')}>
        <span>
          {g.result === 'remake' || winning == null
            ? 'Équipe'
            : team === winning
              ? 'Victoire'
              : 'Défaite'}
        </span>
        <small>{ally ? 'Mon équipe' : 'Équipe adverse'}</small>
      </caption>
    )
  }
  const teamSummary =
    teams.length === 2
      ? (() => {
          const a = totals(orderedTeams[0]),
            b = totals(orderedTeams[1])
          const bar = (label: string, left?: number, right?: number) => {
            const percent =
              left != null && right != null && left + right > 0 ? (left / (left + right)) * 100 : 50
            return (
              <div className="teamTotal">
                <div>
                  <b>{digits(left)}</b>
                  <span>{label}</span>
                  <b>{digits(right)}</b>
                </div>
                <div className="teamTotalBar" aria-hidden="true">
                  <i style={{ width: percent + '%' }} />
                  <i style={{ width: 100 - percent + '%' }} />
                </div>
              </div>
            )
          }
          return (
            <div
              className={'teamTotals ' + (orderedTeams[0] === own?.team ? 'alliedFirst' : 'enemyFirst')}
            >
              <div className="teamCompareLegend">
                <span>{orderedTeams[0] === own?.team ? 'Mon équipe' : 'Équipe adverse'}</span>
                <span>{orderedTeams[1] === own?.team ? 'Mon équipe' : 'Équipe adverse'}</span>
              </div>
              {bar('Kills', a.kills, b.kills)}
              {bar('Or total', a.gold, b.gold)}
            </div>
          )
        })()
      : null
  const headings = (
    <thead>
      <tr>
        {['Champion', 'Minary', 'KDA', 'Dégâts', 'Statistiques', 'Objets'].map((s) => (
          <th key={s} scope="col">
            {s}
          </th>
        ))}
      </tr>
    </thead>
  )
  return (
    <div className="stack">
      <div className="matchRankingHeading">
        <h3>Les {data.roster.length} joueurs</h3>
        {!!ranked.length && (
          <div className="matchViewSwitch" role="group" aria-label="Affichage des joueurs">
            <button type="button" aria-pressed={!sortByScore} onClick={() => setSortByScore(false)}>
              Par équipes
            </button>
            <button type="button" aria-pressed={sortByScore} onClick={() => setSortByScore(true)}>
              Classement
            </button>
          </div>
        )}
      </div>
      <div className="matchTableScroll matchScoresFrame">
        {sortByScore ? (
          <table className="matchTable compactScoreboard" aria-label="Classement global">
            {headings}
            <tbody>{(ranked.length ? ranked.map((r) => r.player) : data.roster).map(row)}</tbody>
          </table>
        ) : (
          <div className="matchTeamsGrid" data-paired={orderedTeams.length === 2}>
            {orderedTeams.map((team, index) => (
              <Fragment key={team}>
                {index === 1 && teamSummary}
                <div className="teamScorePanel" data-slot={index}>
                  <table className="matchTable compactScoreboard">
                    {groupHeading(team)}
                    {headings}
                    <tbody>
                      {data.roster
                        .filter((p) => p.team === team)
                        .sort((a, b) => roles.indexOf(a.role) - roles.indexOf(b.role))
                        .map(row)}
                    </tbody>
                  </table>
                </div>
              </Fragment>
            ))}
          </div>
        )}
      </div>
      <details className="scoreExplain">
        <summary>Comment est calculé le score Minary ?</summary>
        <p>
          La note Minary sur 10 pondère le KDA à 30 %, la participation aux kills à 25 %, les dégâts à 20
          %, l’or à 10 %, le farming à 5 % et la vision à 10 %. Dégâts, or, farming et vision sont
          comparés au même rôle si possible. Les mesures absentes sont ignorées et les poids
          renormalisés. Le meilleur score de l’équipe gagnante reçoit le badge MVP et celui de l’équipe
          perdante le badge ACE. Ce score est une estimation locale indépendante de Riot.
        </p>
      </details>
      {own && opponent && (
        <section className="matchCompare">
          <h3>Mon duel · {g.role}</h3>
          <div className="row spread">
            <Pick name={own.champion} />
            <Pick name={opponent.champion} />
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
  const { p, demo, open, rememberTeam } = useTracker()
  const key = detailKey(p, g.matchId ?? '')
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
          if (d) {
            if (!g.roster) rememberTeam(key, d.roster)
            setData((old) => (old?.timeline ? old : { ...d, roster: g.roster ?? d.roster }))
          } else if (!g.roster && sessionStorage.getItem('sync-code') && !abort.current)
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
      if (!g.roster) rememberTeam(key, parsed.roster)
      setData({ ...parsed, roster: g.roster ?? parsed.roster })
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
  const display = { ...g, roster: data?.roster ?? g.roster }
  return (
    <Dialog title="Fiche du match" wide>
      <div className="stack matchSheet">
        <div className={'matchHero compactMatchHero ' + g.result}>
          <div className="matchHeroTop">
            <b>{results[g.result]}</b>
            <span>{duration(g.duration)}</span>
            <small>
              {queues[g.queue]} · {date(g.ts)}
            </small>
          </div>
          <div className="matchHeroMain">
            <div className="heroChampion">
              <Portrait name={g.champion} />
              <div>
                <b>{g.champion}</b>
                <small>{g.role}</small>
              </div>
            </div>
            <div className="heroKda">
              <b>
                {g.k ?? '—'} / <em>{g.d ?? '—'}</em> / {g.a ?? '—'}
              </b>
              <small>
                {g.k != null && g.d != null && g.a != null
                  ? ((g.k + g.a) / Math.max(1, g.d)).toFixed(2) + ':1 KDA'
                  : 'KDA —'}
              </small>
            </div>
            <div className="heroStats">
              <small>CS {g.cs ?? '—'}</small>
              <small>Vision {g.vision ?? '—'}</small>
              <small>
                LP {g.lp == null ? '—' : (g.estimated ? '≈ ' : '') + (g.lp > 0 ? '+' : '') + g.lp}
              </small>
            </div>
          </div>
          <Rating g={display} />
          <Loadout g={display} />
        </div>
        {data ? (
          <Players data={data} g={display} />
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
        <button onClick={() => open({ type: 'game', game: display, express: true })}>Mon débrief</button>
      </div>
    </Dialog>
  )
}
