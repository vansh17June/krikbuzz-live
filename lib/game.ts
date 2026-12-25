import { db, emit, json, locked, seed, standings } from './db'
import { active, buckets, bucketOf, deliver, points, type Board, type Ball } from './cricket'
import { commentary, recap } from './ai'
import push from 'web-push'
import Redis from 'ioredis'

const matchId = 'demo'
let publisher: Redis | undefined
export function wake() {
  if (!process.env.REDIS_URL) return
  if (!publisher) {
    publisher = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1, enableOfflineQueue: false })
    publisher.on('error', () => {})
  }
  void publisher.publish('krik:demo', 'updated').catch(() => {})
}

export async function tick(force = false) {
  const result = await locked(async (tx, b, seq, due) => {
    if (!due && !force) return
    const { board, event } = deliver(b, seq + 1)
    const { cycle, innings, over, overTotal } = event
    const where = { matchId, cycle, innings, over, points: null, void: false }
    const { commentary: line, ...record } = event
    await tx.ball.create({
      data: { matchId, seq: event.seq, cycle, innings, over, data: json(record), commentary: line },
    })
    await tx.match.update({ where: { id: matchId }, data: { board: json(board), seq: event.seq } })
    await emit(tx, { ...event, board })
    if (overTotal !== undefined) {
      const actual = bucketOf(overTotal)
      for (const bucket of buckets) {
        await tx.prediction.updateMany({
          where: { ...where, bucket },
          data: { points: points(bucket, actual) },
        })
      }
      await emit(tx, {
        type: 'leaderboard',
        cycle,
        innings,
        over,
        actual,
        overTotal,
        leaderboard: await standings(tx, cycle),
      })
    } else if (board.ended) {
      await tx.prediction.updateMany({ where, data: { void: true } })
    }
    if (board.ended) {
      await tx.prediction.updateMany({
        where: { matchId, cycle, innings, points: null },
        data: { void: true },
      })
      if (board.result && over < 20) {
        // Closing a chase also opens the first over of the next cycle.
        await tx.prediction.updateMany({ where: { matchId, cycle, points: null }, data: { void: true } })
      }
      await tx.innings.create({
        data: {
          matchId,
          cycle,
          innings,
          stats: json(active(board)),
          summary: json(board.summaries[innings - 1]),
          result: board.result || null,
        },
      })
      await emit(tx, {
        type: board.result ? 'match_end' : 'innings_end',
        cycle,
        innings,
        result: board.result,
        summary: board.summaries[innings - 1],
      })
    }
    await tx.$executeRaw`UPDATE "Match" SET "nextAt"=(clock_timestamp() AT TIME ZONE 'UTC') + INTERVAL '2500 milliseconds' WHERE id='demo'`
    return { event, board }
  })
  if (result) {
    wake()
    const { event, board } = result
    void enrich(event, board).catch((e) => console.error('Commentary update failed', e.name))
    if (board.ended) void summarize(event, board).catch((e) => console.error('Summary update failed', e.name))
    if (event.isWicket) void notify(event).catch(() => console.warn('Push delivery unavailable'))
  }
  return result?.event
}

async function enrich(event: Ball, board: Board) {
  const line = await commentary(event)
  if (!line) return
  const seq = event.seq
  await locked(async (tx) => {
    await tx.ball.update({ where: { matchId_seq: { matchId, seq } }, data: { commentary: line, ai: true } })
    await emit(tx, { type: 'commentary', seq, cycle: board.cycle, commentary: line, ai: true })
  })
  wake()
}
async function summarize(event: Ball, b: Board) {
  const { cycle, innings } = event
  const summary = await recap(b.summaries[innings - 1])
  if (!summary.ai) return
  await locked(async (tx, current) => {
    await tx.innings.update({
      where: { matchId_cycle_innings: { matchId, cycle, innings } },
      data: { summary: json(summary) },
    })
    if (current.cycle === cycle) current.summaries[innings - 1] = summary
    else if (current.cycle === cycle + 1 && innings === 2 && current.previous)
      current.previous.summary = summary
    await tx.match.update({ where: { id: matchId }, data: { board: json(current) } })
    await emit(tx, { type: 'summary', cycle, innings, summary })
  })
  wake()
}
async function notify(d: Ball) {
  const { VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: priv } = process.env
  if (!pub || !priv) return
  const payload = JSON.stringify({
    title: `Wicket! ${d.score.runs}/${d.score.wickets}`,
    body: `${d.batter} bowled by ${d.bowler} · ${d.label} overs`,
    tag: 'wicket-' + d.seq,
  })
  const rows = await db.subscription.findMany()
  for (let i = 0; i < rows.length; i += 20) {
    await Promise.allSettled(
      rows.slice(i, i + 20).map(async (r) => {
        try {
          await push.sendNotification(r.details as unknown as push.PushSubscription, payload, {
            TTL: 30,
            timeout: 6000,
            vapidDetails: { subject: process.env.NEXTAUTH_URL!, publicKey: pub, privateKey: priv },
          })
        } catch (e) {
          if ([404, 410].includes((e as { statusCode: number }).statusCode))
            await db.subscription.deleteMany({ where: { endpoint: r.endpoint } })
        }
      }),
    )
  }
}
export async function runGame() {
  await seed()
  // Database time and the row lock arbitrate between replicas after restarts.
  let inProgress = false
  async function step() {
    if (inProgress) return
    inProgress = true
    try {
      const [state] = await db.$queryRaw<
        { due: boolean }[]
      >`SELECT "nextAt" <= (clock_timestamp() AT TIME ZONE 'UTC') AS due FROM "Match" WHERE id='demo'`
      if (state.due) await tick()
    } catch (err) {
      console.error('Simulator tick failed', err)
    } finally {
      inProgress = false
    }
  }
  await step()
  setInterval(step, 100).unref()
  setInterval(() => {
    void Promise.all([
      db.event.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 600000) } } }),
      db.rate.deleteMany({ where: { updatedAt: { lt: new Date(Date.now() - 3600000) } } }),
      db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
    ]).catch(() => console.warn('Cleanup deferred'))
  }, 60000).unref()
}
