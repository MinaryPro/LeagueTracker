import { Coins, Crosshair, Eye, Flame, Swords, Wheat, Users, Trophy, Star } from 'lucide-react'
import type { Game } from './model'
import { duelStats, lane, myMatchRank } from './matchScore'
import { fmt, pct } from './stats'
import { GearIcon, Portrait, visibleRunes } from './ui'

export function Pick({ name }: { name: string }) {
  return (
    <span className="lanePick" title={name}>
      <Portrait name={name} />
      <b>{name}</b>
    </span>
  )
}

export function Matchup({ g, portraitsOnly = false }: { g: Game; portraitsOnly?: boolean }) {
  const { partner, opponent, support } = lane(g)
  const Champion = portraitsOnly ? Portrait : Pick
  return (
    <div className="laneDuel" role="group" aria-label="Matchup">
      <div>
        <Champion name={g.champion} />
        {partner && <Champion name={partner} />}
      </div>
      {(opponent || support) && (
        <>
          <span className="versus" aria-label="contre">
            <Swords aria-hidden="true" />
          </span>
          <div>
            {opponent && <Champion name={opponent} />}
            {support && <Champion name={support} />}
          </div>
        </>
      )}
    </div>
  )
}

export function Rating({ g }: { g: Game }) {
  const score = myMatchRank(g)
  if (!score && g.placement == null && g.note == null) return null
  return (
    <div className="ratingLine">
      {score && (
        <>
          <span className="autoScore" title="Note Minary calculée sur les dix joueurs">
            <Star />
            Minary <b>{fmt(score.score)}/10</b>
          </span>
          <span className="autoRank">
            <Trophy />
            Place <b>#{score.rank}/10</b>
          </span>
          {score.award && <span className={'award ' + score.award.toLowerCase()}>{score.award}</span>}
        </>
      )}
      {g.placement != null && (
        <span>
          Place saisie <b>#{g.placement}</b>
        </span>
      )}
      {g.note != null && (
        <span>
          Note perso <b>{g.note}/10</b>
        </span>
      )}
    </div>
  )
}

export function Loadout({ g }: { g: Game }) {
  const own = g.roster?.find((x) => x.self)
  return (
    <div className="loadout">
      {(['items', 'spells', 'runes'] as const).map((kind, i) => {
        const raw = g[kind]?.length ? g[kind] : own?.[kind]
        const ids = kind === 'runes' && raw ? visibleRunes(raw) : raw
        if (!ids?.length) return null
        return (
          <div key={kind}>
            <small>{['Objets', 'Sorts', 'Runes'][i]}</small>
            <span className="gearStrip">
              {ids.map((id, j) => (
                <GearIcon key={j} kind={kind} id={id} />
              ))}
            </span>
          </div>
        )
      })}
    </div>
  )
}

const measures = [
  {
    key: 'kp',
    icon: Crosshair,
    label: 'KP',
    title: 'Participation aux éliminations de son équipe',
    format: pct,
  },
  { key: 'vision', icon: Eye, label: 'Vision', title: 'Score de vision', format: fmt },
  { key: 'cs', icon: Wheat, label: 'CS', title: 'Sbires et monstres tués', format: fmt },
  {
    key: 'damage',
    icon: Flame,
    label: 'Dégâts',
    title: 'Dégâts aux champions en milliers',
    format: (n?: number) => (n == null ? '—' : fmt(n) + ' k'),
  },
  { key: 'gold', icon: Coins, label: 'Or', title: 'Or gagné', format: fmt },
] as const

export function MatchStats({ g }: { g: Game }) {
  const { player, rival, ownTeam, otherTeam } = duelStats(g)
  const metrics = [
    {
      label: 'KDA équipe',
      icon: Users,
      title: 'Éliminations / morts / assists de chaque équipe. Les barres comparent les ratios KDA.',
      left: ownTeam.ratio,
      right: otherTeam.ratio,
      leftText: ownTeam.totals,
      rightText: otherTeam.totals,
      percent: false,
    },
    ...measures.map(({ key, format, ...measure }) => ({
      ...measure,
      left: player[key],
      right: rival?.[key],
      leftText: format(player[key]),
      rightText: format(rival?.[key]),
      percent: key === 'kp',
    })),
  ].filter(
    (m) =>
      m.left != null ||
      m.right != null ||
      (m.leftText && m.leftText !== '—') ||
      (m.rightText && m.rightText !== '—'),
  )
  if (!metrics.length) return null
  const compare = !!(rival || otherTeam.totals)
  return (
    <div className={'matchNumbers' + (compare ? ' paired' : ' unpaired')}>
      {metrics.map(({ label, icon: Icon, title, left, right, leftText, rightText, percent }) => {
        const max = percent ? 100 : Math.max(left ?? 0, right ?? 0)
        const width = (v: number) => Math.max(0, Math.min(100, max ? (v * 100) / max : 0)) + '%'
        const track = (v?: number) => (
          <span className="duelTrack" aria-hidden="true">
            {v != null && (percent || (left != null && right != null)) && (
              <i style={{ width: width(v) }} />
            )}
          </span>
        )
        return (
          <div
            className="duelMetric"
            key={label}
            title={title}
            role="img"
            aria-label={
              label + ' · ' + (leftText ?? '—') + (compare ? ' contre ' + (rightText ?? '—') : '')
            }
          >
            <b>{leftText ?? '—'}</b>
            {track(left)}
            <small>
              <Icon aria-hidden="true" />
              {label}
            </small>
            {compare && (
              <>
                {track(right)}
                <b>{rightText ?? '—'}</b>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
