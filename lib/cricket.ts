export const teams = [
  {
    code: 'IND',
    name: 'India',
    players: [
      'Rohit Sharma',
      'Shubman Gill',
      'Virat Kohli',
      'Suryakumar Yadav',
      'Rishabh Pant',
      'Hardik Pandya',
      'Ravindra Jadeja',
      'Axar Patel',
      'Kuldeep Yadav',
      'Jasprit Bumrah',
      'Arshdeep Singh',
    ],
  },
  {
    code: 'AUS',
    name: 'Australia',
    players: [
      'Travis Head',
      'Mitchell Marsh',
      'Josh Inglis',
      'Glenn Maxwell',
      'Tim David',
      'Marcus Stoinis',
      'Cameron Green',
      'Pat Cummins',
      'Mitchell Starc',
      'Adam Zampa',
      'Josh Hazlewood',
    ],
  },
]
export const buckets = ['0-5', '6-10', '11+'] as const
export type Bucket = (typeof buckets)[number]
export const bucketOf = (runs: number) => buckets[runs <= 5 ? 0 : runs <= 10 ? 1 : 2]
export const points = (pick: Bucket, actual: Bucket) =>
  [10, 3, 0][Math.abs(buckets.indexOf(pick) - buckets.indexOf(actual))]
export const overs = (b: number) => Math.trunc(b / 6) + '.' + (b % 6)
export const rate = (runs: number, balls: number) => (balls ? +((6 * runs) / balls).toFixed(2) : 0)
export const last = (s: string) => s.split(' ').at(-1)!
export const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)]
export function inningsFor(team: number) {
  return {
    team,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    wides: 0,
    noBalls: 0,
    striker: 0,
    partner: 1,
    freeHit: false,
    batting: teams[team].players.map((name) => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, out: '' })),
    bowling: teams[1 - team].players
      .slice(-5)
      .reverse()
      .map((name) => ({ name, balls: 0, runs: 0, wickets: 0 })),
    thisOver: [] as string[],
    overRuns: 0,
    completed: [] as number[],
  }
}
export type Innings = ReturnType<typeof inningsFor>
export type Summary = { title: string; highlights: string[]; ai: boolean }
export type Board = {
  cycle: number
  innings: number
  cards: Innings[]
  ended: boolean
  result: string
  summaries: Summary[]
  previous?: { result: string; summary: Summary }
}
export const newMatch = (cycle = 1): Board => ({
  cycle,
  innings: 1,
  cards: [inningsFor((cycle - 1) % 2)],
  ended: false,
  result: '',
  summaries: [],
})
export const active = (b: Board) => b.cards[b.innings - 1]
export const score = (c: Innings) => ({
  runs: c.runs,
  wickets: c.wickets,
  overs: overs(c.legalBalls),
  legalBalls: c.legalBalls,
  runRate: rate(c.runs, c.legalBalls),
})
export const bowlerIndex = (n: number) => Math.floor(n / 6) % 5
export const ready = (b: Board) => {
  if (b.result) return { cycle: b.cycle + 1, innings: 1, over: 1 }
  if (b.ended) return { cycle: b.cycle, innings: 2, over: 1 }
  const c = active(b)
  const over = c.completed.length + 1 + Number(c.thisOver.length > 0)
  if (over > 20)
    return b.innings === 1
      ? { cycle: b.cycle, innings: 2, over: 1 }
      : { cycle: b.cycle + 1, innings: 1, over: 1 }
  return { cycle: b.cycle, innings: b.innings, over }
}
export type Ball = {
  type: 'ball'
  matchId: 'demo'
  cycle: number
  seq: number
  innings: number
  over: number
  ball: number
  label: string
  batter: string
  bowler: string
  runs: number
  extras: number
  totalRuns: number
  extraType: '' | 'wide' | 'no-ball'
  isWicket: boolean
  isLegal: boolean
  freeHit: boolean
  shot: string
  symbol: string
  score: ReturnType<typeof score>
  commentary: string
  ai: boolean
  timestamp: number
  overTotal?: number
  end?: string
}
export type Chat = { id: number; name: string; text: string; at: number }
export type Standing = { name: string; userId: string; points: number; correct: number; rank: number }
export type Pick = {
  cycle: number
  innings: number
  over: number
  bucket: Bucket
  points: number | null
  void: boolean
}
export type User = { name: string; email: string; id: string; role: string }
export function summary(c: Innings): Summary {
  const top = [...c.batting].sort((a, b) => b.runs - a.runs)[0]
  const best = [...c.bowling].sort((a, b) => b.wickets - a.wickets || b.balls - a.balls)[0]
  const rope = c.batting.reduce((n, p) => n + p.fours + p.sixes, 0)
  return {
    title: `${teams[c.team].name} finish on ${c.runs}/${c.wickets} in ${overs(c.legalBalls)} overs`,
    ai: false,
    highlights: [
      `${top.name} made ${top.runs} off ${top.balls} balls.`,
      `${best.name} took ${best.wickets} for ${best.runs}.`,
      `${rope} boundaries and ${c.extras} extras.`,
    ],
  }
}

// All changes to the current scorecard happen here, under the match row lock.
export function deliver(old: Board, seq: number) {
  let b = structuredClone(old)
  if (b.result) {
    b = { ...newMatch(old.cycle + 1), previous: { result: old.result, summary: old.summaries[1] } }
  } else if (b.ended) {
    b.cards.push(inningsFor(1 - b.cards[0].team))
    b.innings = 2
    b.ended = false
  }
  const c = active(b),
    bat = c.batting[c.striker],
    bowl = c.bowling[bowlerIndex(c.legalBalls)]
  const over = c.completed.length + 1,
    ball = (c.legalBalls % 6) + 1
  const freeHit = c.freeHit
  const roll = Math.random()
  const extraType: Ball['extraType'] = roll < 0.02 ? 'wide' : roll < 0.032 ? 'no-ball' : ''
  const isLegal = !extraType,
    extras = +!isLegal
  const wicket = isLegal && !freeHit && roll < 0.083
  const r = Math.random()
  const runs =
    wicket || extraType === 'wide'
      ? 0
      : r < 0.33
        ? 0
        : r < 0.65
          ? 1
          : r < 0.775
            ? 2
            : r < 0.79
              ? 3
              : r < (over > 15 ? 0.91 : 0.94)
                ? 4
                : 6
  const totalRuns = runs + extras
  const symbol =
    extraType === 'wide' ? 'Wd' : extraType ? (runs ? `Nb+${runs}` : 'Nb') : wicket ? 'W' : String(runs)
  const shot = wicket
    ? 'bowled'
    : extraType === 'wide'
      ? 'down the leg side'
      : pick(
          [
            ['defended back to the bowler', 'blocked on the front foot', 'cut straight to point'],
            ['tucked off the pads', 'guided to third man', 'pushed into the covers'],
            ['driven into the gap', 'worked behind square', 'cut past point'],
            ['chased down at deep midwicket', 'pulled into the deep'],
            ['driven through extra cover', 'swept behind square', 'cut hard past point'],
            [],
            ['launched over long-on', 'pulled over deep square leg', 'lifted straight down the ground'],
          ][runs],
        )
  c.runs += totalRuns
  c.extras += extras
  c.wides += +(extraType === 'wide')
  c.noBalls += +(extraType === 'no-ball')
  c.legalBalls += +isLegal
  c.freeHit = extraType === 'no-ball' || (freeHit && !isLegal)
  c.thisOver.push(symbol)
  c.overRuns += totalRuns
  bowl.balls += +isLegal
  bowl.runs += totalRuns
  bat.runs += runs
  bat.balls += +(extraType !== 'wide')
  bat.fours += +(runs === 4)
  bat.sixes += +(runs === 6)
  const swap = () => {
    ;[c.striker, c.partner] = [c.partner, c.striker]
  }
  if (wicket) {
    bat.out = 'b ' + bowl.name
    bowl.wickets++
    if (++c.wickets < 10) c.striker = c.wickets + 1
  } else if (runs % 2) swap()
  const event: Ball = {
    type: 'ball',
    matchId: 'demo',
    cycle: b.cycle,
    seq,
    innings: b.innings,
    over,
    ball,
    label: `${over - 1}.${ball}`,
    batter: bat.name,
    bowler: bowl.name,
    runs,
    extras,
    totalRuns,
    extraType,
    isLegal,
    isWicket: wicket,
    freeHit,
    symbol,
    shot,
    score: score(c),
    timestamp: Date.now(),
    ai: false,
    commentary: '',
  }
  event.commentary = describe(event)
  if (isLegal && ball === 6) {
    event.overTotal = c.overRuns
    c.completed.push(c.overRuns)
    c.overRuns = 0
    c.thisOver = []
    swap()
  }
  const target = b.cards[0].runs + 1
  if (c.legalBalls === 120 || c.wickets === 10 || (b.innings === 2 && c.runs >= target)) {
    b.ended = true
    b.summaries.push(summary(c))
    if (b.innings === 2) {
      const diff = target - 1 - c.runs
      b.result =
        diff === 0
          ? 'Match tied'
          : diff < 0
            ? `${teams[c.team].name} win by ${10 - c.wickets} wicket${c.wickets === 9 ? '' : 's'}`
            : `${teams[1 - c.team].name} win by ${diff} run${diff === 1 ? '' : 's'}`
    }
    event.end = b.result || b.summaries[0].title
  }
  return { board: b, event }
}

export function describe(d: Ball) {
  if (d.isWicket) return `Bowled! ${last(d.bowler)} gets through ${last(d.batter)}’s defence.`
  if (d.extraType === 'wide') return 'Wide down the leg side. One extra and another delivery.'
  const call = d.extraType ? 'No-ball! ' : d.freeHit ? 'Free hit! ' : ''
  const amount = ['no run', 'a single', 'two runs', 'three runs', 'FOUR', '', 'SIX'][d.runs]
  const line = d.shot[0].toUpperCase() + d.shot.slice(1)
  return call + line + ', ' + amount + (d.runs >= 4 ? '!' : '.')
}
