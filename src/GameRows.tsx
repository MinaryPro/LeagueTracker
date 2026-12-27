import { useState } from 'react'
import { ChevronDown, Users, Plus, Pencil, Image, MessageSquareText, Clock, Swords } from 'lucide-react'
import { useTracker, Portrait, GearStrip, Empty } from './ui'
import { type Game, date, clock, queues, signed, duration, csMin, kdaText, results, day } from './model'
import { myMatchRank } from './matchScore'
import { fmt, stats, pct } from './stats'
import { Matchup, Loadout, MatchStats } from './MatchVisuals'
import './game-history.css'

function Lineups({ g }: { g: Game }) {
  const own = g.roster?.find((p) => p.self)
  if (!own || !g.roster) return null
  return (
    <div className="lineups">
      {[true, false].map((ally) => (
        <div key={String(ally)}>
          <small>{ally ? 'Alliés' : 'Adversaires'}</small>
          <div>
            {g
              .roster!.filter((p) => (p.team === own.team) === ally)
              .map((p, i) => (
                <span key={i} title={p.champion + ' · ' + p.role} aria-label={p.champion}>
                  <Portrait name={p.champion} />
                </span>
              ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function Details({ g }: { g: Game }) {
  const { open } = useTracker()
  const tags = g.tags.filter((t) => t.toLowerCase() !== 'tilt')
  return (
    <div className="gameDetail">
      <div className="gameMeta">
        <span>
          <Clock />
          {date(g.ts)} · {clock(g.ts)}
        </span>
        <span>
          <Swords />
          {queues[g.queue]}
        </span>
        <span title={g.matchId}>{g.matchId ? 'Riot' : 'Manuel'}</span>
        <span>
          {g.result === 'remake'
            ? 'Remake'
            : g.lp == null
              ? 'LP inconnus'
              : g.estimated
                ? 'LP estimés'
                : 'LP saisis'}
        </span>
      </div>
      <section className="matchComparison" aria-label="Comparaison du match">
        <div className="compareHeader">
          <Matchup g={g} portraitsOnly />
          <Lineups g={g} />
        </div>
        <MatchStats g={g} />
      </section>
      {!g.roster && g.matchId && g.result !== 'remake' && (
        <small>Ouvre la fiche pour charger les dix joueurs.</small>
      )}
      <Loadout g={g} />
      {!!tags.length && (
        <div className="gameTags">
          {tags.map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>
      )}
      {g.draft && (
        <p>
          <b>Draft</b> · {g.draft}
        </p>
      )}
      {g.comment && <p>{g.comment}</p>}
      <div className="gameActions">
        {g.screenshot && (
          <button onClick={() => open({ type: 'image', src: g.screenshot! })}>
            <Image />
            Capture
          </button>
        )}
        <button onClick={() => open({ type: 'game', game: g })}>
          <Pencil />
          Modifier
        </button>
        {!g.reviewed && (
          <button className="primary" onClick={() => open({ type: 'game', game: g, express: true })}>
            <MessageSquareText />
            Débrief express
          </button>
        )}
      </div>
    </div>
  )
}
function GameRow({ g }: { g: Game }) {
  const { open } = useTracker()
  const [expanded, setExpanded] = useState(false)
  const score = myMatchRank(g)
  const hasMatch = !!(g.matchId || g.roster)
  const inventory = g.items?.length ? g : (g.roster?.find((x) => x.self) ?? g)
  return (
    <div className={'gameCard ' + (hasMatch ? 'hasMatch' : '')}>
      <details className={'game ' + g.result} onToggle={(e) => setExpanded(e.currentTarget.open)}>
        <summary>
          <div className="rowPick">
            <Portrait name={g.champion} />
            <div>
              <b title={g.champion}>{g.champion}</b>
              <small>
                {g.role} · {date(g.ts)}
              </small>
            </div>
          </div>
          <div className="rowResult">
            <strong>{results[g.result]}</strong>
            <small>{duration(g.duration)}</small>
          </div>
          <div className="rowKda">
            <b>{kdaText(g)}</b>
            <small>{fmt(csMin(g))} CS/min</small>
          </div>
          <div className="rowItems">{!expanded && <GearStrip g={inventory} compact />}</div>
          <div className="rowLp">
            <b>
              {g.estimated ? '≈ ' : ''}
              {signed(g.lp)} LP
            </b>
            <small>
              {g.note != null ? 'Perso ' + g.note + '/10' : g.reviewed ? 'Suivi' : 'À débriefer'}
            </small>
          </div>
          <div className="rowRank">
            {score ? (
              <>
                <b title="Place et note Minary">
                  <span className="summaryRank">#{score.rank}</span>{' '}
                  <strong className="summaryScore">{fmt(score.score)}</strong>
                  <small>/10</small>
                </b>
                {g.placement != null && (
                  <small className="manualRank">Place saisie #{g.placement}</small>
                )}
                {score.award ? (
                  <span className={'award ' + score.award.toLowerCase()}>{score.award}</span>
                ) : g.placement != null ? null : (
                  <small>Minary</small>
                )}
              </>
            ) : g.placement != null ? (
              <>
                <b>#{g.placement}</b>
                <small>Place saisie</small>
              </>
            ) : null}
          </div>
          <ChevronDown className="rowToggle" aria-hidden="true" />
        </summary>
        {expanded && <Details g={g} />}
      </details>
      {hasMatch && (
        <button
          type="button"
          className="gameMatchButton"
          aria-label="Fiche du match"
          title="Fiche du match"
          onClick={() => open({ type: 'match', game: g })}
        >
          <Users />
          <span>Fiche du match</span>
        </button>
      )}
    </div>
  )
}
function DaySummary({ list }: { list: Game[] }) {
  const s = stats(list)
  return (
    <div className="journalDay">
      <b>
        {new Date(list[0].ts).toLocaleDateString('fr-FR', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        })}
      </b>
      <span className="green">{s.w} V</span>
      <span className="red">{s.l} D</span>
      <span>{pct(s.wr)}</span>
      <span>
        KDA <b>{fmt(s.kda, 2)}</b>
      </span>
      {s.lp != null && (
        <span>
          {signed(s.lp)} LP {s.known < s.n ? 'connus' : ''}
        </span>
      )}
    </div>
  )
}
export function GameRows({ list, groupDays = false }: { list: Game[]; groupDays?: boolean }) {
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
  const groups = new Map<string, Game[]>()
  for (const g of list) {
    const key = groupDays ? day(g.ts) : 'list'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(g)
  }
  return (
    <div className="matchJournal">
      {Array.from(groups, ([key, rows]) => (
        <div key={key}>
          {groupDays && <DaySummary list={rows} />}
          {rows.map((g) => (
            <GameRow key={g.id} g={g} />
          ))}
        </div>
      ))}
    </div>
  )
}
