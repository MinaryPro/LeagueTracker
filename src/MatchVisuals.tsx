import { Coins, Crosshair, Eye, Flame, Swords, Wheat, Users, Trophy, Star } from 'lucide-react'
import type { Game } from './model'
import { kp } from './model'
import { lane, myMatchRank } from './matchScore'
import { fmt, pct } from './stats'
import { GearIcon, Portrait } from './ui'

export function Pick({ name }: { name: string }) {
  return (
    <span className="lanePick" title={name}>
      <Portrait name={name} />
      <b>{name}</b>
    </span>
  )
}

export function Matchup({ g }: { g: Game }) {
  const { partner, opponent, support } = lane(g)
  return (
    <div className="laneDuel" aria-label="Matchup">
      <div>
        <Pick name={g.champion} />
        {partner && <Pick name={partner} />}
      </div>
      <span className="versus">
        <Swords />
        VS
      </span>
      <div>
        {opponent ? <Pick name={opponent} /> : <small>Adversaire inconnu</small>}
        {support && <Pick name={support} />}
      </div>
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
        const ids = g[kind]?.length ? g[kind] : own?.[kind]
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

export function MatchStats({ g }: { g: Game }) {
  const me = g.roster?.find((x) => x.self)
  const allies = g.roster?.filter((x) => x.team === me?.team)
  const sum = (field: 'k' | 'd' | 'a') =>
    allies?.length === 5 ? allies.reduce((n, x) => n + x[field], 0) : undefined
  const tk = g.tk ?? sum('k')
  const damage = g.dmg ?? (me?.damage == null ? undefined : me.damage / 1000)
  const stats = [
    {
      icon: Users,
      label: 'Équipe',
      value: [tk, g.td ?? sum('d'), g.ta ?? sum('a')].map((v) => v ?? '–').join(' / '),
    },
    { icon: Crosshair, label: 'KP', value: pct(kp({ ...g, tk, k: g.k ?? me?.k, a: g.a ?? me?.a })) },
    { icon: Wheat, label: 'CS', value: g.cs ?? me?.cs ?? '—' },
    { icon: Flame, label: 'Dégâts', value: damage == null ? '—' : fmt(damage) + ' k' },
    { icon: Coins, label: 'Or', value: fmt(g.gold ?? me?.gold) },
    { icon: Eye, label: 'Vision', value: g.vision ?? me?.vision ?? '—' },
  ]
  return (
    <div className="matchNumbers">
      {stats.map(({ icon: Icon, label, value }) => (
        <div key={label}>
          <small>
            <Icon aria-hidden="true" />
            {label}
          </small>
          <b>{value}</b>
        </div>
      ))}
    </div>
  )
}
