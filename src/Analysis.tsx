import { useState } from 'react'
import {
  Activity,
  BrainCircuit,
  Check,
  ChevronDown,
  Clock,
  Plus,
  Shield,
  Swords,
  Target,
  Trash2,
  Users,
} from 'lucide-react'
import { Line, LineChart, Tooltip, ResponsiveContainer, XAxis, YAxis, CartesianGrid } from 'recharts'
import { baseRank, RankFields } from './Settings'
import { useTracker, Empty, Dialog, Panel, Select, Portrait, GearIcon, GearStrip } from './ui'
import {
  date,
  clock,
  duration,
  isRanked,
  goals,
  results,
  signed,
  kdaText,
  kp,
  csMin,
  queues,
  type Game,
  type Goal,
  type Rank,
} from './model'
import {
  progress,
  sessions,
  stats,
  correlation,
  lengthMinutes,
  advice,
  groups,
  patterns,
  fmt,
  pct,
  type Stats,
} from './stats'
import { rankName, timeline } from './ranks'
import { myMatchRank } from './matchScore'

export function GameRows({ list }: { list: Game[] }) {
  const { open } = useTracker()
  if (!list.length)
    return (
      <Empty
        action={
          <button className="link" onClick={() => open({ type: 'game' })}>
            <Plus />
            Ajouter une partie
          </button>
        }
      >
        Aucune partie à afficher.
      </Empty>
    )
  return (
    <div>
      {list.map((g) => {
        const score = myMatchRank(g)
        return (
          <div key={g.id} className={'gameCard ' + (g.matchId || g.roster ? 'hasMatch' : '')}>
            <details className={'game ' + g.result}>
              <summary>
                <Portrait name={g.champion} />
                <div>
                  <b>{g.champion}</b>
                  <small>
                    {g.role} · {date(g.ts)}
                  </small>
                </div>
                <div>
                  <strong>{results[g.result]}</strong>
                  <small>{duration(g.duration)}</small>
                </div>
                <div>
                  <b>{kdaText(g)}</b>
                  <small>{fmt(csMin(g))} CS/min</small>
                  <GearStrip g={g} compact />
                </div>
                <div>
                  <b>
                    {g.estimated ? '≈ ' : ''}
                    {signed(g.lp)} LP
                  </b>
                  <small>
                    {g.reviewed ? (g.note != null ? g.note + '/10' : 'Suivi') : 'À débriefer'}
                  </small>
                  {score && (
                    <span className="matchRankChip" title="Score Minary, non officiel">
                      #{score.rank} · {score.score.toFixed(1)}
                      {score.award ? ' · ' + score.award : ''}
                    </span>
                  )}
                </div>
                <ChevronDown />
              </summary>
              <div className="stack gameDetail">
                <div className="row wrap">
                  <span>
                    {date(g.ts)} {clock(g.ts)}
                  </span>
                  <span>{queues[g.queue]}</span>
                  <span title={g.matchId || 'Manuel'}>{g.matchId ? 'Partie Riot' : 'Manuel'}</span>
                  <span>
                    LP ·{' '}
                    {g.lp == null
                      ? 'inconnus'
                      : g.result === 'remake'
                        ? 'remake'
                        : g.estimated
                          ? 'estimés'
                          : 'manuels'}
                  </span>
                </div>
                <b>
                  {g.champion} {g.champion2 && ' + ' + g.champion2} vs {g.matchup || '—'}{' '}
                  {g.matchup2 && ' + ' + g.matchup2}
                </b>
                <div className="row wrap">
                  <span>Équipe · {[g.tk, g.td, g.ta].map((v) => v ?? '–').join(' / ')}</span>
                  <span>KP · {pct(kp(g))}</span>
                  <span>Vision · {g.vision ?? '—'}</span>
                  <span>{g.cs ?? '—'} CS</span>
                  <span>Dégâts · {fmt(g.dmg)} k</span>
                  <span>Or · {fmt(g.gold)}</span>
                </div>
                <div className="compactGameGear">
                  {(['items', 'spells', 'runes'] as const).map((kind, i) =>
                    g[kind]?.length ? (
                      <div key={kind}>
                        <small>{['Objets', 'Sorts', 'Runes'][i]}</small>
                        <span className="gearStrip">
                          {g[kind]?.map((id, j) => (
                            <GearIcon key={j} kind={kind} id={id} />
                          ))}
                        </span>
                      </div>
                    ) : null,
                  )}
                </div>
                {g.roster && (
                  <div className="row wrap matchLineups">
                    {[...new Set(g.roster.map((x) => x.team))].map((team) => (
                      <div key={team} className="row">
                        <small>
                          {g.roster?.find((x) => x.self)?.team === team ? 'Alliés' : 'Adversaires'}
                        </small>
                        {g
                          .roster!.filter((x) => x.team === team)
                          .map((x, i) => (
                            <span title={x.champion} key={i}>
                              <Portrait name={x.champion} />
                            </span>
                          ))}
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  Note · {g.note ?? '—'}/10　Place · {g.placement ?? '—'}/10
                </div>
                {g.tags.length > 0 && (
                  <b>{g.tags.filter((t) => t.toLowerCase() !== 'tilt').join(' · ')}</b>
                )}
                {g.draft && <p>Draft · {g.draft}</p>}
                {g.comment && <p>{g.comment}</p>}
                <div className="row wrap">
                  {g.screenshot && (
                    <button onClick={() => open({ type: 'image', src: g.screenshot! })}>Capture</button>
                  )}
                  <button onClick={() => open({ type: 'game', game: g })}>Modifier</button>
                  {!g.reviewed && (
                    <button
                      className="primary"
                      onClick={() => open({ type: 'game', game: g, express: true })}
                    >
                      Débrief express
                    </button>
                  )}
                </div>
              </div>
            </details>
            {(g.matchId || g.roster) && (
              <button
                type="button"
                className="gameMatchButton"
                aria-label="Fiche du match"
                title="Fiche du match"
                onClick={() => open({ type: 'match', game: g })}
              >
                <Users aria-hidden="true" />
                <span>Match</span>
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
export function HistoryPage() {
  const { games } = useTracker()
  const [find, search] = useState(''),
    [sort, order] = useState('recent'),
    [type, filter] = useState('all'),
    [limit, more] = useState(25)
  const list = games.filter(
    (g) =>
      (type === 'all' || type === g.result || (type === 'review' && !g.reviewed)) &&
      [g.champion, g.matchup, g.champion2, g.matchup2, g.comment, g.draft, g.matchId, ...g.tags]
        .join(' ')
        .toLowerCase()
        .includes(find.toLowerCase()),
  )
  if (sort === 'old') list.reverse()
  if (sort === 'lp') list.sort((a, b) => (b.lp ?? -Infinity) - (a.lp ?? -Infinity))
  if (sort === 'note') list.sort((a, b) => (b.note ?? -1) - (a.note ?? -1))
  return (
    <Panel title={'Parties · ' + list.length}>
      <div className="row wrap tools">
        <input
          type="search"
          aria-label="Recherche"
          placeholder="Champion, adversaire, tag, commentaire…"
          value={find}
          onChange={(e) => search(e.target.value)}
        />
        <Select
          label="Résultat"
          value={type}
          onChange={filter}
          options={{ all: 'Tous les résultats', ...results, review: 'À débriefer' }}
        />
        <Select
          label="Tri"
          value={sort}
          onChange={order}
          options={{
            recent: 'Plus récentes',
            old: 'Plus anciennes',
            note: 'Meilleure note',
            lp: 'Plus de LP',
          }}
        />
      </div>
      <GameRows list={list.slice(0, limit)} />
      {list.length > limit && <button onClick={() => more(limit + 25)}>Afficher la suite</button>}
    </Panel>
  )
}
export function GroupList({
  rows,
  portraits = false,
  extended = false,
}: {
  rows: (Stats & { label: string })[]
  portraits?: boolean
  extended?: boolean
}) {
  if (!rows.length) return <p>Aucune donnée pour cette sélection.</p>
  return (
    <div>
      {rows.map((s) => (
        <div key={s.label} className="groupRow">
          <div className="row spread">
            {portraits && <Portrait name={s.label} />}
            <div className="grow">
              <b>{s.label}</b>
              <small>
                {s.n} partie{s.n > 1 ? 's' : ''} · {s.w} V / {s.l} D
              </small>
            </div>
            <div className="meter">
              <i style={{ width: s.wr + '%' }} />
            </div>
            <b className={s.wr! >= 50 ? 'green' : 'red'}>{pct(s.wr)}</b>
          </div>
          {extended && (
            <small>
              KDA {fmt(s.kda, 2)} · {fmt(s.cs)} CS/min · KP {pct(s.kp)} · Vision {fmt(s.vision)} · Note{' '}
              {fmt(s.note)} · {signed(s.lp)} LP connus
            </small>
          )}
        </div>
      ))}
    </div>
  )
}
function Counters() {
  const { p, update } = useTracker(),
    [champ, set] = useState(''),
    [counter, pick] = useState('')
  return (
    <Panel title="Mes contres" icon={<Shield />}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault()
          const k = champ.trim(),
            v = counter.trim()
          if (!k || !v) return
          const prev = Object.hasOwn(p.counters, k) ? p.counters[k] : []
          if (await update({ ...p, counters: { ...p.counters, [k]: [...new Set([...prev, v])] } }))
            pick('')
        }}
      >
        <div className="pair">
          <label>
            Face à<input required list="champions" value={champ} onChange={(e) => set(e.target.value)} />
          </label>
          <label>
            Je choisis
            <input list="champions" required value={counter} onChange={(e) => pick(e.target.value)} />
          </label>
        </div>
        <button>Ajouter un contre</button>
        {Object.entries(p.counters)
          .filter(([k, v]) => v.length && k.toLowerCase().includes(champ.toLowerCase()))
          .map(([k, list]) => (
            <div className="row wrap" key={k}>
              <b>{k}</b>
              {list.map((c) => (
                <button
                  type="button"
                  className="chip"
                  key={c}
                  onClick={() =>
                    update({ ...p, counters: { ...p.counters, [k]: list.filter((t) => t !== c) } })
                  }
                >
                  {c} ×
                </button>
              ))}
            </div>
          ))}
      </form>
    </Panel>
  )
}
function Trends() {
  const { games } = useTracker()
  const [metric, set] = useState('KDA')
  const data = games
    .filter((g) => g.result !== 'remake')
    .slice(0, 40)
    .reverse()
    .map((g, i) => ({
      name: i + 1,
      value: metric === 'KDA' ? stats([g]).kda : metric === 'Vision' ? g.vision : csMin(g),
    }))
  return (
    <Panel
      title="Évolution"
      icon={<Activity />}
      action={
        <Select label="Mesure" options={['KDA', 'Vision', 'CS/min']} value={metric} onChange={set} />
      }
    >
      <small>40 dernières parties au maximum, de la plus ancienne à la plus récente.</small>
      {data.some((d) => d.value != null) ? (
        <div className="chartArea">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid stroke="#243445" vertical={false} />
              <XAxis dataKey="name" />
              <YAxis width={35} />
              <Tooltip contentStyle={{ background: '#10182a' }} formatter={(v) => fmt(Number(v))} />
              <Line name={metric} dataKey="value" stroke="#ad8aff" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p>Pas encore de mesure.</p>
      )}
    </Panel>
  )
}
export function Analysis() {
  const { page, games } = useTracker()
  if (page === 'Champions')
    return (
      <div className="pair align">
        <Panel title="Par champion" icon={<Shield />}>
          <GroupList rows={groups(games, (g) => g.champion)} extended portraits />
        </Panel>
        <div className="stack">
          <Panel title="Par rôle">
            <GroupList rows={groups(games, (g) => g.role)} extended />
          </Panel>
          <Trends />
        </div>
      </div>
    )
  if (page === 'Matchups')
    return (
      <div className="pair align">
        <Panel title="Adversaires · par winrate" icon={<Swords />}>
          <GroupList
            rows={groups(games, (g) => g.matchup).sort((a, b) => b.wr! - a.wr!)}
            extended
            portraits
          />
        </Panel>
        <div className="stack">
          <Panel title="Synergies botlane" icon={<Users />}>
            <GroupList
              rows={groups(games, (g) => (g.champion2 ? g.champion + ' + ' + g.champion2 : undefined))}
              extended
            />
          </Panel>
          <Counters />
        </div>
      </div>
    )
  if (page === 'Sessions')
    return (
      <>
        <p>
          Une pause de plus d’une heure sépare deux sessions. La durée utilise les heures de début si la
          durée d’une partie manque.
        </p>
        {!games.length && <Empty>Aucune session pour ces filtres.</Empty>}
        {sessions(games).map((list) => {
          const s = stats(list)
          return (
            <Panel
              key={list[0].id}
              title={
                date(list.at(-1)!.ts) +
                ' · ' +
                clock(list.at(-1)!.ts) +
                ' · ' +
                lengthMinutes(list) +
                ' min'
              }
              icon={<Clock />}
              action={
                <b>
                  {s.w} V / {s.l} D
                </b>
              }
            >
              <p>
                {pct(s.wr)} de victoires · KDA {fmt(s.kda, 2)} · {fmt(s.cs)} CS/min · KP {pct(s.kp)} ·
                KDA équipe {fmt(s.teamKda, 2)} · {signed(s.lp)} LP connus
              </p>
              <GameRows list={list} />
            </Panel>
          )
        })}
      </>
    )
  const { r, n } = correlation(games)
  return (
    <>
      <Panel title="Bilan personnel" icon={<BrainCircuit />}>
        <p>{advice(games)}</p>
        <p>
          Corrélation note et victoire · {r == null ? 'non calculable' : fmt(r, 2)} ({n} parties notées).
          Le coefficient varie de −1 à 1. Il faut au moins 10 notes et une variation des deux mesures.
          Ces associations ne prouvent pas de causalité.
        </p>
      </Panel>
      <Trends />
      <div className="pair align">
        {Object.entries(patterns(games)).map(([title, rows]) => (
          <Panel key={title} title={title}>
            <GroupList rows={rows} />
          </Panel>
        ))}
      </div>
    </>
  )
}
export function GoalList({ compact = false }: { compact?: boolean }) {
  const { all, p, open, update } = useTracker()
  const list = p.goals.filter((x) => x.queue === p.queue && x.metric !== 'Tilt max'),
    s = stats(all),
    { rank } = timeline(p, p.queue)
  if (!list.length)
    return (
      <Empty
        icon={<Target />}
        action={
          <button className="link" onClick={() => open({ type: 'goal' })}>
            Créer un objectif
          </button>
        }
      >
        Aucun objectif en {queues[p.queue]}.
      </Empty>
    )
  return (
    <div className="stack">
      {list.slice(0, compact ? 3 : undefined).map((g) => {
        const { val, done, percent } = progress(g, s, rank, all)
        return (
          <div key={g.metric}>
            <div className="row spread">
              <b>{g.metric}</b>
              <span className="row">
                {g.rank
                  ? (rank ? rankName(rank) : '—') + ' → ' + rankName(g.rank) + ' · ' + g.rank.lp + ' LP'
                  : fmt(val) + ' / ' + fmt(g.target)}
                {done && <Check className="green" />}
                {!compact && (
                  <button
                    className="icon"
                    aria-label={'Supprimer ' + g.metric}
                    onClick={() => update({ ...p, goals: p.goals.filter((x) => x !== g) })}
                  >
                    <Trash2 />
                  </button>
                )}
              </span>
            </div>
            <div className="meter goal">
              <i style={{ width: percent + '%' }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}
export function Goals() {
  const { open } = useTracker()
  return (
    <Panel
      title="Objectifs de la file"
      icon={<Target />}
      action={
        <button className="primary" onClick={() => open({ type: 'goal' })}>
          <Plus />
          Objectif
        </button>
      }
    >
      <GoalList />
      <p>
        Un objectif par mesure et par file. Une nouvelle cible remplace la précédente. Les LP sont ceux
        de la division actuelle.
      </p>
    </Panel>
  )
}
export function GoalDialog() {
  const { p, update } = useTracker()
  const [metric, set] = useState<Goal['metric']>('Parties'),
    [target, value] = useState(''),
    [rank, choose] = useState<Rank>(baseRank)
  return (
    <Dialog title="Définir un objectif">
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const goal: Goal = {
            metric,
            queue: p.queue,
            target: +target,
            rank: metric === 'Rang' ? rank : undefined,
          }
          void update(
            {
              ...p,
              goals: [...p.goals.filter((g) => g.queue !== p.queue || g.metric !== metric), goal],
            },
            true,
          )
        }}
      >
        <label>
          Mesure
          <Select
            label="Mesure"
            options={goals.filter(
              (g) => g !== 'Tilt max' && (isRanked(p.queue) || !['LP', 'Rang'].includes(g)),
            )}
            value={metric}
            onChange={(v) => set(v as Goal['metric'])}
          />
        </label>
        {metric === 'Rang' ? (
          <RankFields rank={rank} set={choose} />
        ) : (
          <label>
            Cible
            <input
              required
              type="number"
              step={['LP', 'Parties'].includes(metric) ? 1 : 'any'}
              min="0"
              max={metric === 'Winrate' ? 100 : undefined}
              value={target}
              onChange={(e) => value(e.target.value)}
            />
          </label>
        )}
        <button className="primary">Enregistrer l’objectif</button>
      </form>
    </Dialog>
  )
}
