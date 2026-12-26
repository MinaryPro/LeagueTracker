import { useState, type ReactNode } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesCombined,
  Check,
  ChevronRight,
  ClipboardCheck,
  Flag,
  Flame,
  Gamepad2,
  History,
  Link2,
  Medal,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
} from 'lucide-react'
import { ResponsiveContainer, AreaChart, Area, Tooltip, XAxis, YAxis, CartesianGrid } from 'recharts'
import { useTracker, Empty, Panel, Next, Connect, Period, QueueChoice } from './ui'
import { clock, date, day, isRanked, queues, signed, results, type Game, type Rank } from './model'
import { rankName, timeline, points } from './ranks'
import { stats, pct, fmt, groups, sessions, advice } from './stats'
import { GameRows, GroupList, GoalList } from './Analysis'

function Emblem({ rank }: { rank?: Rank }) {
  const tint = rank
    ? [
        '#a78e86',
        '#f6955c',
        '#b2dafc',
        '#ffca62',
        '#4ddcde',
        '#2af0a9',
        '#76afff',
        '#d085ff',
        '#ff737a',
        '#ffe88f',
      ][
        [
          'Fer',
          'Bronze',
          'Argent',
          'Or',
          'Platine',
          'Émeraude',
          'Diamant',
          'Master',
          'Grandmaster',
          'Challenger',
        ].indexOf(rank.tier)
      ]
    : '#9bb0d0'
  return (
    <svg className="emblem" viewBox="0 0 100 90" fill="none" style={{ color: tint }} aria-hidden="true">
      <defs>
        <linearGradient id="steel" x2=".4" y2="1">
          <stop stopColor="#ebf6ff" />
          <stop offset=".35" stopColor="currentColor" />
          <stop offset=".55" stopColor="#516180" />
          <stop offset=".8" stopColor="currentColor" />
          <stop offset="1" stopColor="#293c5d" />
        </linearGradient>
      </defs>
      {[false, true].map((f) => (
        <g key={String(f)} transform={f ? 'translate(100 0) scale(-1 1)' : ''}>
          <path d="M37 34 3 19l11 22 17 9-17-4 9 12 13 3-9 2 23 22V54Z" fill="url(#steel)" />
          <path d="M6 22 28 38 38 37ZM14 41l20 7-8-7ZM25 58l12 2-9-5Z" fill="#263951" />
          <path d="M50 4 38 21 21 15l9 23 20 17Z" fill="url(#steel)" />
          <path d="M50 9 44 24l6 9z" fill="#2b3850" />
        </g>
      ))}
      <path
        d="m50 21 22 13-6 28-16 17-16-17-6-28z"
        fill="#182741"
        stroke="url(#steel)"
        strokeWidth="3"
      />
      <path d="m50 29 15 10-4 20-11 11-11-11-4-20Z" fill="currentColor" opacity=".35" />
      <path d="m50 29 15 10-15 9-15-9Z" fill="url(#steel)" />
      <path d="m50 48 11 11-11 11-11-11Z" fill="currentColor" />
      <path d="M50 29v41l11-11 4-20Z" fill="#111e36" opacity=".38" />
    </svg>
  )
}
function Metric({
  label,
  value,
  detail,
  icon,
  accent = '',
}: {
  label: string
  value: ReactNode
  detail: ReactNode
  icon: ReactNode
  accent?: string
}) {
  return (
    <section className={'panel metric ' + accent}>
      <div>
        <small>{label}</small>
        <b>{value}</b>
        <span>{detail}</span>
      </div>
      {icon}
    </section>
  )
}
function Changes() {
  const { p, all } = useTracker()
  const { series, rank, uncertain } = timeline(p, p.queue)
  function delta(days: number) {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    start.setDate(start.getDate() - days + 1)
    const before = series.findLast((s) => s.ts < +start)
    const slice = all.filter((g) => g.ts >= +start)
    const s = stats(slice)
    if (before && rank && series.at(-1)!.ts >= +start) {
      const estimate = uncertain || before.source === 'Projection'
      return (estimate ? '≈ ' : '') + signed(points(rank) - before.value) + ' LP'
    }
    if (s.lp == null) return '—'
    return (
      (slice.some((g) => g.estimated) ? '≈ ' : '') +
      signed(s.lp) +
      ' LP' +
      (s.known < s.n ? ' partiels' : '')
    )
  }
  return (
    <div className="row wrap changes">
      <span>
        Aujourd’hui <b>{delta(1)}</b>
      </span>
      <span>
        7 jours <b>{delta(7)}</b>
      </span>
      <span>
        30 jours <b>{delta(30)}</b>
      </span>
    </div>
  )
}
function LPChart() {
  const { p, filter, open, page } = useTracker()
  const { series } = timeline(p, p.queue)
  const data = series.filter((t) => !filter.days || Date.now() - t.ts <= filter.days * 86400000)
  const delta = data.length > 1 ? data.at(-1)!.value - data[0].value : undefined
  return (
    <Panel
      title="Progression des LP"
      icon={<ChartNoAxesCombined />}
      className="chart"
      action={
        page === 'Dashboard' ? (
          <Next to="Progression">Détails</Next>
        ) : (
          <button onClick={() => open({ type: 'rank' })}>Ajuster le rang</button>
        )
      }
    >
      {!isRanked(p.queue) ? (
        <Empty>Pas de classement en {queues[p.queue]}.</Empty>
      ) : data.length < 2 ? (
        <div className="plot">
          <Empty
            icon={<TrendingUp />}
            action={
              <button className="link" onClick={() => open({ type: 'rank' })}>
                {series.length ? 'Mettre à jour mon rang' : 'Définir mon rang'}
                <ArrowRight size={14} />
              </button>
            }
          >
            {!series.length
              ? 'Ajoute ton rang pour suivre ta progression.'
              : 'Deux relevés sont nécessaires sur cette période.'}
          </Empty>
        </div>
      ) : (
        <>
          <div className="row spread small">
            <strong className={delta! >= 0 ? 'green' : 'red'}>{signed(delta)} LP</strong>File entière ·{' '}
            {data.length} points
          </div>
          {page === 'Dashboard' && <Changes />}
          <div className="chartArea">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 12, right: 14, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="fill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" stopColor="#40e7ce" stopOpacity=".33" />
                    <stop offset="1" stopColor="#40e7ce" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#253245" strokeDasharray="4 4" />
                <XAxis
                  dataKey="ts"
                  tickFormatter={date}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={30}
                  tickMargin={10}
                />
                <YAxis
                  width={48}
                  tickLine={false}
                  axisLine={false}
                  domain={['dataMin - 10', 'dataMax + 10']}
                  tickFormatter={(v) => signed(Math.round(v - data[0].value))}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    const t = payload?.[0]?.payload as (typeof data)[number]
                    return active && t ? (
                      <div className="tip">
                        <b>
                          {rankName(t.rank)} · {t.rank.lp} LP
                        </b>
                        <br />
                        {date(t.ts)} · {clock(t.ts)} · {t.source}
                      </div>
                    ) : null
                  }}
                />
                <Area
                  dataKey="value"
                  type="linear"
                  stroke="#43e7cc"
                  strokeWidth={2.6}
                  fill="url(#fill)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </Panel>
  )
}
function Summary() {
  const { games } = useTracker()
  const s = stats(games)
  const entries = [
    ['KP', pct(s.kp)],
    ['CS/min', fmt(s.cs)],
    ['Vision', fmt(s.vision)],
    ['Dégâts', s.dmg == null ? '—' : fmt(s.dmg) + ' k'],
    ['KDA équipe', fmt(s.teamKda, 2)],
    ['Séries records', s.bestWin + ' V / ' + s.worstLoss + ' D'],
    ['Place moyenne', s.placement == null ? '—' : '#' + fmt(s.placement)],
    ['Top 2', s.placement == null ? '—' : String(s.top2)],
    ['Note sur 10', fmt(s.note)],
    ['Tilt sur 10', fmt(s.tilt)],
  ]
  return (
    <Panel title="Bilan des parties" icon={<Medal />}>
      <div className="summaryStats">
        {entries.map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <b>{value}</b>
          </div>
        ))}
      </div>
    </Panel>
  )
}
function Setup() {
  const { p, open, go, all } = useTracker()
  const done = [!!(p.riot && p.tag), !!all.length, !!p.goals.length]
  const actions = [() => open({ type: 'settings' }), () => open({ type: 'game' }), () => go('Objectifs')]
  return (
    <Panel
      title="Premiers pas"
      icon={<Flag />}
      action={<strong className="badge">{done.filter(Boolean).length} / 3</strong>}
    >
      {['Lier mon compte Riot', 'Ajouter ma première partie', 'Créer un objectif'].map((t, i) => (
        <button className={'task ' + (done[i] ? 'done' : '')} key={t} onClick={actions[i]}>
          <i>{done[i] ? <Check /> : [<Link2 />, <Gamepad2 />, <Target />][i]}</i>
          {t}
          <ChevronRight />
        </button>
      ))}
    </Panel>
  )
}
function Review({ game }: { game: Game }) {
  const { open } = useTracker()
  return (
    <button className="primary" onClick={() => open({ type: 'game', game, express: true })}>
      <ClipboardCheck />
      Débriefer · {game.champion}
    </button>
  )
}
export function Dashboard() {
  const { p, games, all, open, filter, toggleDemo, demo, go, sync } = useTracker()
  const { rank, uncertain } = timeline(p, p.queue)
  const s = stats(games),
    session = sessions(games)[0] ?? [],
    ss = stats(session)
  const pending = all.filter((g) => !g.reviewed),
    ranked = isRanked(p.queue)
  const first = !all.length,
    configured = p.tag && p.riot
  const latest = stats(games.filter((g) => g.result !== 'remake').slice(0, 10)),
    pool = groups(games, (g) => g.champion),
    vs = groups(games, (g) => g.matchup).sort((a, b) => a.wr! - b.wr!)
  const alert =
    all[0] &&
    Date.now() - all[0].ts < 7200000 &&
    ((p.tiltLimit > 0 && (all[0].tilt ?? 0) >= p.tiltLimit) ||
      (p.lossLimit > 0 && stats(sessions(all)[0]).streak <= -p.lossLimit))
  return (
    <>
      <div className="hero" style={p.banner ? { backgroundImage: 'url(' + p.banner + ')' } : {}}>
        <div className="heroInner">
          <div className="eyebrow">
            <Swords /> League of Legends {p.season && ' · ' + p.season}
          </div>
          <h2>
            {first
              ? 'Prêt pour la Faille ?'
              : pending.length
                ? 'Place au débrief'
                : 'Salut, ' + (p.riot || p.name) + ' !'}
          </h2>
          <p>
            {first
              ? configured
                ? 'Synchronise ton compte pour importer tes premières parties.'
                : 'Lie ton compte Riot pour importer automatiquement tes parties.'
              : pending.length
                ? pending.length +
                  (pending.length === 1 ? ' partie' : ' parties') +
                  ' à revoir en ' +
                  queues[p.queue] +
                  '. Note ton ressenti en quelques secondes.'
                : 'Tous tes débriefs sont à jour en ' + queues[p.queue] + '.'}
          </p>
          <div className="row wrap">
            {first ? (
              !configured ? (
                <Connect />
              ) : (
                <button className="primary" disabled={demo} onClick={() => sync()}>
                  Importer mes parties
                </button>
              )
            ) : pending.length ? (
              <Review game={pending[0]} />
            ) : (
              <button className="primary" onClick={() => go('Historique')}>
                <History />
                Mon historique
              </button>
            )}
            {first && !demo ? (
              <button className="ghost" onClick={toggleDemo}>
                Voir la démo <ArrowUpRight />
              </button>
            ) : (
              <button className="ghost" onClick={() => go('Objectifs')}>
                Mes objectifs <ArrowRight />
              </button>
            )}
          </div>
        </div>
      </div>
      {alert && (
        <div className="notice">
          Seuil de tilt ou série de défaites atteint. Pense à faire une pause avant la prochaine partie.
        </div>
      )}
      <div className="row spread summary">
        <h2>Vue d’ensemble</h2>
        <div className="row bar">
          <QueueChoice />
          <Period />
          <button className="filter" onClick={() => open({ type: 'filters' })} aria-label="Filtres">
            <SlidersHorizontal />
            {filter.champ || filter.role ? ' •' : ''}
          </button>
        </div>
      </div>
      {(filter.role || filter.champ) && (
        <small>
          Filtres actifs · {[filter.champ, filter.role].filter(Boolean).join(' · ')} · Le rang et les
          objectifs concernent la file entière.
        </small>
      )}
      <div className="metrics">
        <Metric
          label="Rang actuel"
          value={ranked ? rankName(rank) : 'Libre'}
          detail={
            rank ? (
              <>
                {rank.lp} LP {uncertain ? '· projection' : ''}
              </>
            ) : (
              queues[p.queue]
            )
          }
          icon={<Emblem rank={rank} />}
        />
        <Metric
          label="Winrate"
          value={s.n ? pct(s.wr) : '— %'}
          detail={
            <>
              <b className="green">{s.w} V</b> <span> / </span> <b className="red">{s.l} D</b>
            </>
          }
          icon={
            <div
              className="ring"
              style={{
                background:
                  'conic-gradient(var(--mint) ' +
                  (s.wr || 0) +
                  '%, ' +
                  (s.n ? 'var(--red)' : '#263548') +
                  ' 0)',
              }}
            >
              <Trophy />
            </div>
          }
          accent="teal"
        />
        <Metric
          label="KDA moyen"
          value={fmt(s.kda, 2)}
          detail={[s.kills, s.deaths, s.assists].map((v) => fmt(v)).join(' / ')}
          icon={<Swords className="bigIcon" />}
          accent="violet"
        />
        <Metric
          label="Série actuelle"
          value={s.streak ? Math.abs(s.streak) + (s.streak > 0 ? ' V' : ' D') : '—'}
          detail={
            s.n
              ? (latest.n === 1 ? 'Dernière' : latest.n + ' dernières') + ' · ' + pct(latest.wr)
              : 'Aucune partie'
          }
          icon={<Flame className="bigIcon" />}
          accent="amber"
        />
      </div>
      <div className="columns">
        <LPChart />
        {first ? (
          <Setup />
        ) : (
          <Panel title="Top champions" icon={<Shield />} action={<Next to="Champions" />}>
            <GroupList rows={pool.slice(0, 3)} portraits />
          </Panel>
        )}
      </div>
      <div className={first ? '' : 'columns'}>
        <Panel title="Dernières parties" icon={<History />} action={<Next to="Historique" />}>
          <GameRows list={games.slice(0, 5)} />
        </Panel>
        {!first && (
          <div className="stack">
            <Panel title="Dernière session" icon={<Flame />} action={<Next to="Sessions">Détails</Next>}>
              <div className="row spread">
                <strong>
                  {ss.w} V · {ss.l} D
                </strong>
                <span>{pct(ss.wr)}</span>
                <span>
                  {signed(ss.lp)} LP {ss.known < ss.n ? 'connus' : ''}
                </span>
              </div>
              <div className="row wrap formLine">
                {games.slice(0, 10).map((g) => (
                  <button
                    key={g.id}
                    className={g.result}
                    title={g.champion + ' · ' + results[g.result]}
                    onClick={() => open({ type: 'game', game: g })}
                  >
                    {results[g.result][0]}
                  </button>
                ))}
              </div>
            </Panel>
            <Panel title="Objectifs" icon={<Target />} action={<Next to="Objectifs">Gérer</Next>}>
              <GoalList compact />
            </Panel>
          </div>
        )}
      </div>
      {!first && <Summary />}
      {!first && (
        <div className="columns">
          <Panel
            title="Piste de progression"
            icon={<Sparkles />}
            action={<Next to="Performance & Mental">Mental</Next>}
          >
            <p>{advice(games)}</p>
          </Panel>
          <Panel title="Matchups difficiles" icon={<Swords />}>
            <GroupList rows={vs.slice(0, 3)} portraits />
          </Panel>
        </div>
      )}
    </>
  )
}
function Calendar() {
  const { all: games } = useTracker()
  const [selected, set] = useState(day(Date.now()))
  const items = games.filter((g) => day(g.ts) === selected)
  const calendar = new Map<string, Game[]>()
  for (const g of games) {
    const k = day(g.ts)
    if (!calendar.has(k)) calendar.set(k, [])
    calendar.get(k)!.push(g)
  }
  const days = Array.from({ length: 126 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - 125 + i)
    return day(+d)
  })
  return (
    <Panel title="Activité sur 18 semaines" icon={<CalendarDays />}>
      <div className="calendar">
        {days.map((d) => {
          const list = calendar.get(d) ?? [],
            s = stats(list)
          const info = d + ' · ' + s.w + ' V / ' + s.l + ' D · ' + signed(s.lp) + ' LP connus'
          return (
            <button
              key={d}
              title={info}
              aria-label={info}
              aria-pressed={selected === d}
              onClick={() => set(d)}
              className={list.length ? 'level' + Math.min(4, list.length) : ''}
            />
          )
        })}
      </div>
      <p>
        {selected} · {items.length} {items.length === 1 ? 'partie' : 'parties'} · {stats(items).w} V /{' '}
        {stats(items).l} D · {signed(stats(items).lp)} LP connus
      </p>
      {!!items.length && <GameRows list={items} />}
    </Panel>
  )
}
export function Progression() {
  const { p, update } = useTracker()
  const samples = p.samples.filter((s) => s.queue === p.queue)
  const { rank, uncertain } = timeline(p, p.queue)
  return (
    <>
      <div className="panel row spread wrap">
        <h2>
          <Medal />
          {rank
            ? rankName(rank) + ' · ' + rank.lp + ' LP' + (uncertain ? ' (projection)' : '')
            : 'Pas de rang'}
        </h2>
        {isRanked(p.queue) && <Changes />}
      </div>
      <LPChart />
      <Calendar />
      <Panel title="Relevés de classement" icon={<Trophy />}>
        {samples.length ? (
          <div className="stack">
            {samples.map((s, i) => {
              const prev = samples.slice(i + 1).find((x) => x.source === 'Riot')
              return (
                <div key={s.ts + i} className="row spread wrap small">
                  <span>
                    {date(s.ts)} · {clock(s.ts)}
                  </span>
                  <b>
                    {rankName(s)} · {s.lp} LP
                  </b>
                  <span>
                    {s.source} {s.reason}{' '}
                    {s.source === 'Riot' && prev
                      ? signed(points(s) - points(prev)) + ' LP depuis Riot'
                      : s.delta != null
                        ? signed(s.delta) + ' LP'
                        : ''}
                  </span>
                  {s.source !== 'Riot' && (
                    <button
                      className="link red"
                      onClick={() => {
                        if (confirm('Supprimer ce relevé ?'))
                          void update({ ...p, samples: p.samples.filter((x) => x !== s) })
                      }}
                    >
                      Retirer
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <p>Les relevés Riot et les ajustements manuels apparaîtront ici.</p>
        )}
      </Panel>
    </>
  )
}
