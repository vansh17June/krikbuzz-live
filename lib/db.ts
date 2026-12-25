import { PrismaClient, Prisma } from '@prisma/client'
import type { Ball, Board, Standing } from './cricket'
import { newMatch } from './cricket'
const shared = globalThis as typeof globalThis & { krikDB?: PrismaClient }
export const db = (shared.krikDB ??= new PrismaClient())
export type Tx = Prisma.TransactionClient
export const json = (x: unknown) => JSON.parse(JSON.stringify(x)) as Prisma.InputJsonValue
export class ApiError extends Error {
  constructor(
    public status: number,
    msg: string,
  ) {
    super(msg)
  }
}
export async function seed() {
  await db.match.upsert({
    where: { id: 'demo' },
    create: { id: 'demo', board: json(newMatch()) },
    update: {},
  })
}
export function locked<T>(work: (tx: Tx, b: Board, seq: number, due: boolean) => Promise<T>) {
  return db.$transaction(
    async (tx) => {
      const [row] = await tx.$queryRaw<{ board: Board; seq: number; due: boolean }[]>`
      SELECT board,seq, "nextAt" <= (clock_timestamp() AT TIME ZONE 'UTC') AS due
      FROM "Match" WHERE id='demo' FOR UPDATE`
      return work(tx, row.board, row.seq, row.due)
    },
    { maxWait: 5000, timeout: 10000 },
  )
}
export async function emit(tx: Tx, data: unknown) {
  const { id } = await tx.event.create({ data: { data: json(data) }, select: { id: true } })
  await tx.$executeRaw`SELECT pg_notify('krik_events', ${String(id)})`
  return id
}
export const unpack = (x: { data: Prisma.JsonValue; commentary: string; ai: boolean }): Ball => ({
  ...(x.data as unknown as Ball),
  commentary: x.commentary,
  ai: x.ai,
})
export async function history(after: number, to: number, limit = 500) {
  const rows = await db.ball.findMany({
    where: { matchId: 'demo', seq: { gt: after, lte: to } },
    orderBy: { seq: 'asc' },
    take: limit,
  })
  return rows.map(unpack)
}
export async function standings(tx: Tx, cycle: number) {
  const rows = await tx.$queryRaw<Standing[]>`
    WITH totals AS (
      SELECT p."userId", u.name, sum(p.points)::int AS points,
       count(*) FILTER (WHERE p.points=10)::int AS correct,
       max(p."createdAt") FILTER (WHERE p.points>0) AS reached
      FROM "Prediction" p JOIN "User" u ON u.id=p."userId"
      WHERE p."matchId"='demo' AND cycle=${cycle} AND p.points IS NOT NULL AND NOT p.void
      GROUP BY p."userId",u.name
    ) SELECT *, (row_number() OVER (ORDER BY points DESC,correct DESC,reached,"userId"))::int AS rank
    FROM totals ORDER BY rank LIMIT 100`
  return rows
}
// Durable rolling windows shared by every API instance, including concurrent requests.
export async function limit(key: string, count: number, ms: number) {
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`
    const row = await tx.rate.findUnique({ where: { key } })
    const now = Date.now()
    const times = ((row?.times ?? []) as number[]).filter((t) => t > now - ms)
    if (times.length >= count) throw new ApiError(429, 'Too many requests. Try again in a moment.')
    times.push(now)
    await tx.rate.upsert({ where: { key }, create: { key, times }, update: { times } })
  })
}
