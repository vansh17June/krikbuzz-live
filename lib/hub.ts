import { WebSocket, WebSocketServer } from 'ws'
import { Client } from 'pg'
import Redis from 'ioredis'
import { db, history } from './db'

type Stream = { cursor: number; queue: string[] | null; alive: boolean }
const peers = new Map<WebSocket, Stream>()
function send(ws: WebSocket, raw: string) {
  if (ws.readyState !== WebSocket.OPEN) return
  if (ws.bufferedAmount > 4 * 1024 * 1024) return ws.close(1013, 'Reconnect to replay')
  ws.send(raw)
}
function forward(ws: WebSocket, s: Stream, raw: string, seq?: number) {
  if (s.queue) {
    if (s.queue.length >= 2000) return ws.close(1013, 'Resume from last delivery')
    s.queue.push(raw)
    return
  }
  if (seq !== undefined) {
    if (seq <= s.cursor) return
    if (seq !== s.cursor + 1) return ws.close(1013, 'Replay needed')
    s.cursor = seq
  }
  send(ws, raw)
}
async function join(ws: WebSocket, since: number | null) {
  // Register BEFORE reading the watermark. No new committed ball can slip between replay and live.
  const stream: Stream = { cursor: since ?? 0, queue: [], alive: true }
  peers.set(ws, stream)
  ws.on('pong', () => {
    stream.alive = true
  })
  ws.on('close', () => peers.delete(ws))
  ws.on('error', () => ws.terminate())
  const match = await db.match.findUniqueOrThrow({ where: { id: 'demo' } })
  if (since === null || stream.cursor > match.seq) stream.cursor = match.seq
  while (stream.cursor < match.seq && ws.readyState === WebSocket.OPEN) {
    const batch = await history(stream.cursor, match.seq, 300)
    if (!batch.length) throw Error('Gap in history')
    for (const ball of batch) {
      if (ws.readyState !== WebSocket.OPEN) return
      while (ws.bufferedAmount > 512 * 1024 && ws.readyState === WebSocket.OPEN)
        await new Promise((r) => setTimeout(r, 20))
      send(ws, JSON.stringify(ball))
      stream.cursor = ball.seq
    }
  }
  send(ws, JSON.stringify({ type: 'sync', seq: match.seq, board: match.board }))
  const queue = stream.queue!
  stream.queue = null
  for (const raw of queue) {
    const item = JSON.parse(raw)
    forward(ws, stream, raw, item.type === 'ball' ? item.seq : undefined)
  }
}
export async function hub() {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false })
  wss.on('connection', (ws, req) => {
    const url = new URL(req.url!, 'http://localhost')
    const since = url.searchParams.get('since')
    if (
      url.searchParams.get('matchId') !== 'demo' ||
      (since !== null && (!/^\d+$/.test(since) || !Number.isSafeInteger(Number(since))))
    )
      return ws.close(1008, 'Invalid match or cursor')
    void join(ws, since === null ? null : Number(since)).catch(() => ws.close(1011, 'Replay failed'))
  })
  let cursor = (await db.event.findFirst({ orderBy: { id: 'desc' } }))?.id ?? 0
  let draining = false,
    requested = false
  async function drain() {
    if (draining) {
      requested = true
      return
    }
    draining = true
    try {
      do {
        requested = false
        const rows = await db.event.findMany({
          where: { id: { gt: cursor } },
          orderBy: { id: 'asc' },
          take: 128,
        })
        for (const row of rows) {
          cursor = row.id
          const data = row.data as { type: string; seq?: number }
          const raw = JSON.stringify(data)
          for (const [ws, stream] of peers)
            forward(ws, stream, raw, data.type === 'ball' ? data.seq : undefined)
        }
        if (rows.length === 128) requested = true
      } while (requested)
    } catch {
      console.warn('Event stream will retry')
    } finally {
      draining = false
    }
  }
  if (process.env.REDIS_URL) {
    const redis = new Redis(process.env.REDIS_URL)
    redis.on('error', () => {})
    redis.on('message', drain)
    void redis.subscribe('krik:demo').catch(() => console.warn('Redis unavailable, using event log'))
  } else {
    const listener = new Client({ connectionString: process.env.DATABASE_URL })
    listener.on('notification', drain)
    listener.on('error', () => console.warn('Using event log for updates'))
    await listener.connect()
    await listener.query('LISTEN krik_events')
  }
  // Outbox also heals a lost notification, even if the Redis socket went away.
  setInterval(drain, 400).unref()
  setInterval(() => {
    for (const [ws, s] of peers) {
      if (!s.alive) ws.terminate()
      else {
        s.alive = false
        ws.ping()
      }
    }
  }, 15000).unref()
  return wss
}
