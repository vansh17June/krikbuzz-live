import { useState } from 'react'
import {
  ChevronDown,
  ChartNoAxesColumn,
  Table2,
  Radio,
  MapPin,
  Trophy,
  Sparkles,
  Activity,
  ArrowDown,
  CircleDot,
  Zap,
  ListFilter,
} from 'lucide-react'
import {
  active,
  bowlerIndex,
  last,
  overs,
  rate,
  teams,
  type Board,
  type Ball,
  type Innings,
  type Standing,
} from '../lib/cricket'

function Flag({ team }: { team: number }) {
  return team === 0 ? (
    <svg className="flag" viewBox="0 0 60 40" aria-hidden="true">
      <path fill="#ff9334" d="M0 0h60v14H0z" />
      <path fill="white" d="M0 13h60v14H0z" />
      <path fill="#179747" d="M0 27h60v13H0z" />
      <g stroke="#173c91">
        <circle cx="30" cy="20" r="5.6" fill="none" />
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} strokeWidth=".32" d="M30 14.4v11.2" transform={`rotate(${i * 15} 30 20)`} />
        ))}
      </g>
    </svg>
  ) : (
    <svg className="flag" viewBox="0 0 60 40" aria-hidden="true">
      <path fill="#103888" d="M0 0h60v40H0z" />
      <svg width="30" height="20">
        <path stroke="white" strokeWidth="4" d="m0 0 30 20M0 20 30 0" />
        <path stroke="#ef4153" strokeWidth="1.6" d="m0 0 30 20M0 20 30 0" />
        <path stroke="white" strokeWidth="7" d="M0 10h30M15 0v20" />
        <path stroke="#ef4153" strokeWidth="4" d="M0 10h30M15 0v20" />
      </svg>
      {[
        [15, 30, 5.6],
        [45, 7, 3.1],
        [38, 18, 3],
        [53, 15, 3],
        [45, 32, 3],
        [50, 23, 1.7],
      ].map(([x, y, s]) => (
        <path
          key={y}
          fill="white"
          transform={`translate(${x} ${y}) scale(${s})`}
          d="M0-1 .22-.43 .78-.62 .49-.1 1 .22 .39 .3 .43 .91 0 .49-.43 .91-.39 .3-1 .22-.49-.1-.78-.62-.22-.43Z"
        />
      ))}
    </svg>
  )
}
export function Chip({ value }: { value: string }) {
  const kind =
    value === 'W'
      ? 'wicket'
      : value === '6'
        ? 'six'
        : value === '4'
          ? 'four'
          : value === '0'
            ? 'dot'
            : value.length > 1
              ? 'extra'
              : ''
  return (
    <span
      className={'ball ' + kind}
      aria-label={value === 'W' ? 'Wicket' : value === '0' ? 'Dot ball' : value}
    >
      {value}
    </span>
  )
}

export function Score({ b, live }: { b: Board; live: boolean }) {
  const c = active(b),
    opponent = 1 - c.team,
    target = b.cards[0].runs + 1
  const previous = b.innings === 2 ? b.cards[0] : undefined
  const runs = target - c.runs,
    left = 120 - c.legalBalls
  const batting = c.batting[c.striker],
    other = c.batting[c.partner],
    bowler = c.bowling[bowlerIndex(Math.min(c.legalBalls, 119))]
  const status =
    b.result ||
    (b.ended
      ? `${teams[opponent].name} need ${target} to win`
      : previous
        ? `${teams[c.team].name} need ${runs} from ${left} balls`
        : `${teams[c.team].name} chose to bat`)
  const symbols = c.thisOver
  return (
    <section className="scorebox panel" id="match" aria-label="Live scoreboard">
      <div className="hero">
        <div className="meta flex items-center gap-3">
          <span className={'badge ' + (live ? '' : 'paused')}>
            <i />
            {live ? 'Live' : 'Saved'}
          </span>
          <b>T20</b>
          <span className="sep" /> {b.innings === 1 ? '1st' : '2nd'} innings{' '}
          <span className="venue">
            <MapPin size={14} /> Wankhede Stadium, Mumbai
          </span>
        </div>
        <div className="teams">
          <div className="team">
            <h2>
              <Flag team={c.team} />
              {teams[c.team].name}
            </h2>
            <div className="total" aria-live="polite" aria-atomic="true">
              <strong key={c.runs + '-' + c.wickets}>
                {c.runs}/{c.wickets}
              </strong>
              <span>
                ({overs(c.legalBalls)} <em>Ov</em>)
              </span>
            </div>
          </div>
          <div className="versus">vs</div>
          <div className="team opponent">
            <h2>
              <Flag team={opponent} />
              {teams[opponent].name}
            </h2>
            {previous ? (
              <div className="total">
                <strong>
                  {previous.runs}/{previous.wickets}
                </strong>
                <span>
                  ({overs(previous.legalBalls)} <em>Ov</em>)
                </span>
              </div>
            ) : (
              <div className="waiting">Yet to bat</div>
            )}
          </div>
        </div>
        <div className="situation">
          <span>{status}</span>
          <div>
            CRR <b>{rate(c.runs, c.legalBalls).toFixed(2)}</b>
            {previous && !b.ended && (
              <>
                {' '}
                <i /> RRR <b>{rate(runs, left).toFixed(2)}</b>
              </>
            )}
            {!previous && c.legalBalls > 0 && !b.ended && (
              <span className="proj">
                <i /> Projected <b>{Math.round((c.runs * 120) / c.legalBalls)}</b>
              </span>
            )}
          </div>
        </div>
      </div>
      <div className="strip">
        <div className="over">
          <span>This over</span>
          <div className="chips">
            {symbols.map((s, i) => (
              <Chip key={i} value={s} />
            ))}
            {Array.from({ length: b.ended ? 0 : 6 - (c.legalBalls % 6) }, (_, i) => (
              <span key={'f' + i} className="ball future" />
            ))}
            {b.ended && !symbols.length && <b>Complete</b>}
          </div>
        </div>
        <span className="overruns">
          {c.overRuns} {c.overRuns === 1 ? 'run' : 'runs'}
        </span>
      </div>
      <div className="batters">
        <div>
          <span>
            <span className="strike">▰</span>
            {last(batting.name)}
          </span>
          <b>
            {batting.runs} <small>({batting.balls})</small>
          </b>
        </div>
        <div>
          <span>{last(other.name)}</span>
          <b>
            {other.runs} <small>({other.balls})</small>
          </b>
        </div>
        <div>
          <span>
            <CircleDot size={13} />
            {last(bowler.name)}
          </span>
          <b>
            {bowler.wickets}/{bowler.runs} <small>({overs(bowler.balls)})</small>
          </b>
        </div>
      </div>
    </section>
  )
}

function Scorecard({ c, ended }: { c: Innings; ended: boolean }) {
  return (
    <div className="tables">
      <table>
        <thead>
          <tr>
            <th>Batter</th>
            <th>R</th>
            <th>B</th>
            <th>4s</th>
            <th>6s</th>
            <th>SR</th>
          </tr>
        </thead>
        <tbody>
          {c.batting.map((p, i) =>
            [c.striker, c.partner].includes(i) || p.balls || p.out ? (
              <tr key={p.name}>
                <td>
                  {p.name}
                  {i === c.striker && !ended && <b className="green"> *</b>}
                  <small>{p.out || 'not out'}</small>
                </td>
                <td>{p.runs}</td>
                <td>{p.balls}</td>
                <td>{p.fours}</td>
                <td>{p.sixes}</td>
                <td>{p.balls ? ((100 * p.runs) / p.balls).toFixed(1) : '–'}</td>
              </tr>
            ) : null,
          )}
        </tbody>
      </table>
      <p>
        Extras <strong>{c.extras}</strong> · {c.wides} wides, {c.noBalls} no-balls
      </p>
      <p className="totalrow">
        Total{' '}
        <strong>
          {c.runs}/{c.wickets} ({overs(c.legalBalls)} Ov)
        </strong>
      </p>
      <table>
        <thead>
          <tr>
            <th>Bowler</th>
            <th>O</th>
            <th>R</th>
            <th>W</th>
            <th>Eco</th>
          </tr>
        </thead>
        <tbody>
          {c.bowling
            .filter((p) => p.balls || p.runs)
            .map((p) => (
              <tr key={p.name}>
                <td>{p.name}</td>
                <td>{overs(p.balls)}</td>
                <td>{p.runs}</td>
                <td>{p.wickets}</td>
                <td>{rate(p.runs, p.balls).toFixed(2)}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  )
}
function Analysis({ c }: { c: Innings }) {
  const runs = [...c.completed, ...(c.thisOver.length ? [c.overRuns] : [])]
  const max = Math.max(12, ...runs)
  return (
    <div className="analysis">
      <h3>Runs by over</h3>
      <div className="bars">
        {Array.from({ length: 20 }, (_, i) => (
          <div key={i} style={{ height: ((runs[i] ?? 0) / max) * 100 + '%' }} title={'Over ' + (i + 1)}>
            <b>{runs[i]}</b>
            <span>{i + 1}</span>
          </div>
        ))}
      </div>
      <div className="facts">
        {[
          ['Fours', c.batting.reduce((n, p) => n + p.fours, 0)],
          ['Sixes', c.batting.reduce((n, p) => n + p.sixes, 0)],
          ['Extras', c.extras],
          ['Run rate', rate(c.runs, c.legalBalls).toFixed(2)],
        ].map(([name, n]) => (
          <div key={name}>
            {name}
            <strong>{n}</strong>
          </div>
        ))}
      </div>
    </div>
  )
}
export function Feed({ b, balls }: { b: Board; balls: Ball[] }) {
  const [tab, choose] = useState(0),
    [filter, filterBy] = useState('All balls'),
    [team, setTeam] = useState<number>()
  const [limit, setLimit] = useState(18)
  const innings = team ?? b.innings
  const shown = balls.filter(
    (d) => filter === 'All balls' || (filter === 'Wickets' ? d.isWicket : d.runs >= 4),
  )
  const summary = b.summaries[innings - 1]
  return (
    <section id="details" className="panel details">
      <div className="tabs">
        {[Radio, Table2, ChartNoAxesColumn].map((Icon, i) => (
          <button
            key={i}
            className={tab === i ? 'current' : ''}
            aria-pressed={tab === i}
            onClick={() => choose(i)}
          >
            <Icon size={17} />
            {['Commentary', 'Scorecard', 'Analysis'][i]}
          </button>
        ))}
        {!tab && (
          <label className="filter">
            <ListFilter size={15} />
            <span>{filter}</span>
            <ChevronDown size={12} />
            <select aria-label="Filter deliveries" value={filter} onChange={(e) => filterBy(e.target.value)}>
              {['All balls', 'Boundaries', 'Wickets'].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {tab > 0 ? (
        <>
          <div className="teamSwitch">
            {b.cards.map((c, i) => (
              <button key={i} className={innings === i + 1 ? 'chosen' : ''} onClick={() => setTeam(i + 1)}>
                <Flag team={c.team} />
                {teams[c.team].code} {c.runs}/{c.wickets}
              </button>
            ))}
          </div>
          {summary && (
            <div className="summary">
              <strong>{summary.title}</strong>
              {summary.highlights.map((h) => (
                <p key={h}>{h}</p>
              ))}
            </div>
          )}
          {tab === 1 ? (
            <Scorecard c={b.cards[innings - 1]} ended={innings !== b.innings || b.ended} />
          ) : (
            <Analysis c={b.cards[innings - 1]} />
          )}
          {b.previous && (
            <details className="summary">
              <summary>Previous match · {b.previous.result}</summary>
              <strong>{b.previous.summary.title}</strong>
              {b.previous.summary.highlights.map((x) => (
                <p key={x}>{x}</p>
              ))}
            </details>
          )}
        </>
      ) : (
        <div>
          {!shown.length && (
            <div className="empty">
              <Activity />
              No matching deliveries yet.
            </div>
          )}
          {shown.slice(0, limit).map((d, i) => (
            <div key={d.seq} className="delivery">
              {d.end && <div className="end">{d.end}</div>}
              {d.overTotal !== undefined && (
                <div className="end">
                  End of over {d.over}{' '}
                  <b>
                    {d.overTotal} runs · {d.score.runs}/{d.score.wickets}
                  </b>
                </div>
              )}
              <div className="deliveryRow">
                <time>{d.label}</time>
                <Chip value={d.symbol} />
                <div>
                  <h3>
                    {last(d.bowler)} <span>to</span> {last(d.batter)}{' '}
                    {d.ai && <Sparkles size={13} aria-label="AI commentary" />}
                  </h3>
                  <p>{d.commentary}</p>
                </div>
                {i === 0 && d.seq === balls[0].seq && <span className="latest">Latest</span>}
              </div>
            </div>
          ))}
          {shown.length > limit && (
            <button className="more" onClick={() => setLimit(limit + 25)}>
              Earlier deliveries <ArrowDown size={16} />
            </button>
          )}
        </div>
      )}
    </section>
  )
}
export function Rankings({ rows, id }: { rows: Standing[]; id?: string }) {
  return (
    <div className="rankings">
      <Trophy className="gold" size={30} />
      <h2>Leaderboard</h2>
      <p>10 points for an exact pick, 3 for a neighbouring bucket.</p>
      {rows.length ? (
        <table>
          <thead>
            <tr>
              <th>Rank</th>
              <th>Fan</th>
              <th>Correct</th>
              <th>Points</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.userId} className={r.userId === id ? 'green' : ''}>
                <td>#{r.rank}</td>
                <td>
                  {r.name} {r.userId === id ? '(you)' : ''}
                </td>
                <td>{r.correct}</td>
                <td>{r.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="empty">
          <Zap />
          Standings appear when a predicted over ends.
        </div>
      )}
    </div>
  )
}
