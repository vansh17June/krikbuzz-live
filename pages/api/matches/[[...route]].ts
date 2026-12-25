import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'
import { active, buckets, ready, score, type Board, type Chat } from '../../../lib/cricket'
import { db, locked, standings, ApiError, emit, history, json, limit, unpack } from '../../../lib/db'
import { aiMode, answer, moderate } from '../../../lib/ai'
import { guard, identity, problem } from '../../../lib/auth'
import { tick, wake } from '../../../lib/game'

export const config = { api: { bodyParser: { sizeLimit: '8kb' }, responseLimit: false } }
const id = 'demo'
const error = (code: number, message: string): never => {
  throw new ApiError(code, message)
}
async function feed() {
  const data = await db.message.findMany({
    where: { matchId: id },
    include: { user: { select: { name: true } } },
    orderBy: { id: 'desc' },
    take: 60,
  })
  return data
    .reverse()
    .map<Chat>((m) => ({ id: m.id, text: m.text, name: m.user.name, at: m.createdAt.getTime() }))
}
const clean = z
  .string()
  .trim()
  .min(1)
  .max(320)
  .regex(/^[^\x00-\x08\x0B-\x1F\u202a-\u202e]+$/u)
export default async function api(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store')
  try {
    const parts = req.query.route || []
    const [match, path, sub] = parts
    if ((match && match !== id) || parts.length > 3 || (sub && !(path === 'predictions' && sub === 'me')))
      error(404, 'Match or endpoint not found.')
    if (req.method === 'GET') {
      const current = await db.match.findUniqueOrThrow({ where: { id } })
      const { seq } = current,
        board = current.board as unknown as Board
      const meta = {
        id,
        matchId: id,
        status: 'live',
        seq,
        cycle: board.cycle,
        innings: board.innings,
        teams: ['India', 'Australia'],
        score: score(active(board)),
        nextPrediction: ready(board),
      }
      if (!match) return res.json({ matches: [meta] })
      if (!path) {
        const [recent, messages, leaderboard] = await Promise.all([
          db.ball.findMany({
            where: { matchId: id, cycle: board.cycle, seq: { lte: seq } },
            orderBy: { seq: 'desc' },
            take: 300,
          }),
          feed(),
          standings(db, board.cycle),
        ])
        return res.json({
          ...meta,
          board,
          balls: recent.map(unpack),
          messages,
          leaderboard,
          ai: aiMode(),
          pushKey: process.env.VAPID_PRIVATE_KEY ? process.env.VAPID_PUBLIC_KEY : null,
        })
      }
      if (path === 'scorecard') return res.json({ ...meta, board })
      if (path === 'summary') return res.json({ summaries: board.summaries, previous: board.previous })
      if (path === 'balls') {
        const since = z.coerce
          .number()
          .int()
          .nonnegative()
          .parse(req.query.since ?? 0)
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.write('{"balls":[')
        let cursor = since
        while (cursor < seq && !res.destroyed) {
          const rows = await history(cursor, seq)
          if (!rows.length) break
          const ok = res.write((cursor === since ? '' : ',') + rows.map((r) => JSON.stringify(r)).join(','))
          cursor = rows.at(-1)!.seq
          if (!ok && !res.destroyed)
            await new Promise<void>((resolve) => {
              function done() {
                res.off('close', done)
                res.off('drain', done)
                resolve()
              }
              res.once('close', done).once('drain', done)
            })
        }
        return res.end(']}')
      }
      if (path === 'leaderboard') {
        const cycle = z.coerce
          .number()
          .int()
          .positive()
          .parse(req.query.cycle ?? board.cycle)
        return res.json({ cycle, leaderboard: await standings(db, cycle) })
      }
      if (path === 'chat') return res.json({ messages: await feed() })
      if (path === 'predictions') {
        const user = await identity(req)
        const predictions = await db.prediction.findMany({
          where: { userId: user.id, matchId: id, cycle: { gte: board.cycle } },
          orderBy: { createdAt: 'desc' },
          select: { cycle: true, innings: true, over: true, bucket: true, points: true, void: true },
        })
        return res.json({ predictions, nextPrediction: ready(board) })
      }
      return error(404, 'Unknown endpoint.')
    }
    const user = await identity(req)
    guard(req)
    if (path === 'simulate') {
      if (user.role !== 'admin') return error(403, 'Admin access required.')
      return res.json({ ball: await tick(true) })
    }
    if (path === 'predictions' && !sub) {
      const value = z
        .object({
          cycle: z.number().int().positive().optional(),
          innings: z.number().int().min(1).max(2),
          over: z.number().int().min(1).max(20),
          bucket: z.enum(buckets),
        })
        .parse(req.body)
      const prediction = await locked(async (tx, board) => {
        const target = ready(board)
        if (
          value.over !== target.over ||
          value.innings !== target.innings ||
          (value.cycle !== undefined && value.cycle !== target.cycle)
        )
          return error(409, 'That over is locked. Choose the upcoming over.')
        const where = { matchId: id, userId: user.id, ...target }
        const exists = await tx.prediction.findFirst({ where })
        if (exists) return error(409, 'You already predicted this over.')
        return tx.prediction.create({ data: { ...where, bucket: value.bucket } })
      })
      return res.status(201).json({ prediction })
    }
    if (path === 'chat') {
      const text = clean.parse(req.body?.text)
      await limit('chat:' + user.id, 5, 10000)
      await moderate(text)
      const message = await locked(async (tx) => {
        const row = await tx.message.create({ data: { userId: user.id, matchId: id, text } })
        const message = { id: row.id, text, name: user.name, at: row.createdAt.getTime() }
        await emit(tx, { type: 'chat', message })
        return message
      })
      wake()
      return res.status(201).json({ message })
    }
    if (path === 'ask') {
      const question = clean.parse(req.body?.question)
      await limit('ask:' + user.id, 12, 60000)
      const row = await db.match.findUniqueOrThrow({ where: { id } })
      const board = row.board as unknown as Board
      const recent = await db.ball.findMany({
        where: { matchId: id, cycle: board.cycle, innings: board.innings, seq: { lte: row.seq } },
        orderBy: { seq: 'desc' },
        take: 6,
      })
      return res.json({ answer: await answer(question, board, recent.map(unpack)), seq: row.seq })
    }
    return error(404, 'Unknown endpoint.')
  } catch (e) {
    if (res.headersSent) return res.destroy()
    return problem(res, e)
  }
}
