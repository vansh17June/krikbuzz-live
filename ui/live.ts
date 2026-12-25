import { create } from 'zustand'
import { useEffect } from 'react'
import type { Ball, Board, Chat, Standing } from '../lib/cricket'

export async function api<T = any>(url: string, data?: unknown): Promise<T> {
  const res = await fetch(url, {
    cache: 'no-store',
    ...(data === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }),
  })
  const json = await res.json().catch(() => null)
  if (!res.ok || !json) throw Error(json?.error || 'Connection unavailable. Try again.')
  return json
}
export const base = '/api/matches/demo'
type Snapshot = {
  board: Board
  seq: number
  balls: Ball[]
  messages: Chat[]
  leaderboard: Standing[]
  ai: string
  pushKey?: string
}
type Status = 'loading' | 'connecting' | 'live' | 'reconnecting' | 'offline' | 'error'
type Live = { data?: Snapshot; status: Status; version: number; connect: () => void }
export const useLive = create<Live>(() => ({ status: 'loading', version: 0, connect: () => {} }))
const cache = 'krik:score:v1'
function save(data: Snapshot) {
  try {
    localStorage.setItem(cache, JSON.stringify({ ...data, messages: [], balls: data.balls.slice(0, 70) }))
  } catch {}
}
export function useStream() {
  useEffect(() => {
    let done = false,
      attempts = 0,
      epoch = 0,
      timer: ReturnType<typeof setTimeout>,
      socket: WebSocket | undefined
    let activity = Date.now()
    const set = useLive.setState,
      get = useLive.getState
    const change = (patch: Partial<Snapshot>, persist = false) => {
      const data = { ...get().data!, ...patch }
      set({ data })
      if (persist) save(data)
    }
    try {
      const data = JSON.parse(localStorage.getItem(cache) || 'null')
      if (data?.board && data.balls) set({ data, status: navigator.onLine ? 'connecting' : 'offline' })
    } catch {}
    function later() {
      clearTimeout(timer)
      if (done) return
      set({ status: navigator.onLine ? (get().data ? 'reconnecting' : 'error') : 'offline' })
      timer = setTimeout(connect, Math.min(12000, 600 * 2 ** attempts++) + Math.random() * 350)
    }
    async function connect() {
      if (done) return
      const id = ++epoch
      clearTimeout(timer)
      socket?.close()
      const stale = () => done || epoch !== id
      if (!navigator.onLine) return later()
      try {
        if (!get().data) {
          const data = await api<Snapshot>(base)
          if (stale()) return
          save(data)
          set({ data, status: 'connecting' })
        }
        let cursor = get().data!.seq
        const ws = new WebSocket(
          `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=demo&since=${cursor}`,
        )
        socket = ws
        activity = Date.now()
        ws.onclose = () => {
          if (!stale()) later()
        }
        ws.onerror = () => ws.close()
        ws.onmessage = ({ data }) => {
          if (stale()) return
          activity = Date.now()
          const item = JSON.parse(data)
          const state = get().data!
          if (item.type === 'sync') {
            const reset = item.seq < cursor
            cursor = item.seq
            change({ board: item.board, seq: cursor, ...(reset ? { balls: [] } : {}) }, true)
            attempts = 0
            set({ status: 'live', version: get().version + 1 })
            // Refresh ephemeral events missed offline without rolling the live score back.
            void api<Snapshot>(base)
              .then((snapshot) => {
                if (stale()) return
                const now = get().data!
                if (now.board.cycle !== snapshot.board.cycle) return
                const messages = [
                  ...snapshot.messages,
                  ...now.messages.filter((m) => m.id > (snapshot.messages.at(-1)?.id ?? 0)),
                ].slice(-60)
                const balls = [
                  ...now.balls.filter((b) => b.seq > snapshot.seq),
                  ...snapshot.balls.filter((b) => b.seq <= now.seq),
                ]
                change(
                  {
                    messages,
                    balls,
                    ai: snapshot.ai,
                    pushKey: snapshot.pushKey,
                    ...(snapshot.seq >= now.seq ? { leaderboard: snapshot.leaderboard } : {}),
                  },
                  true,
                )
              })
              .catch(() => {})
          } else if (item.type === 'ball') {
            if (item.seq <= cursor) return
            if (item.seq !== cursor + 1) {
              ws.close()
              return
            }
            cursor = item.seq
            const { board, ...ball } = item
            const fresh = state.board.cycle !== item.cycle
            const balls = [ball, ...state.balls.filter((b) => b.cycle === item.cycle)].slice(0, 300)
            if (board) {
              change({ board, seq: cursor, balls, ...(fresh ? { leaderboard: [] } : {}) }, true)
              if (fresh || board.ended) set({ version: get().version + 1 })
            } else change({ balls })
          } else if (item.type === 'commentary') {
            change({
              balls: state.balls.map((b) =>
                b.seq === item.seq ? { ...b, commentary: item.commentary, ai: true } : b,
              ),
            })
          } else if (item.type === 'chat') {
            if (!state.messages.some((m) => m.id === item.message.id))
              change({ messages: [...state.messages, item.message].slice(-60) })
          } else if (item.type === 'leaderboard' && state.board.cycle === item.cycle) {
            change({ leaderboard: item.leaderboard })
            set({ version: get().version + 1 })
          } else if (item.type === 'summary') {
            const board = structuredClone(state.board)
            if (board.cycle === item.cycle) board.summaries[item.innings - 1] = item.summary
            else if (board.previous && board.cycle === item.cycle + 1 && item.innings === 2)
              board.previous.summary = item.summary
            change({ board }, true)
          }
        }
      } catch {
        if (!stale()) later()
      }
    }
    const offline = () => {
      epoch++
      socket?.close()
      later()
    }
    const watch = setInterval(() => {
      if (socket && socket.readyState < 2 && Date.now() - activity > 12000) void connect()
    }, 3000)
    window.addEventListener('online', connect)
    window.addEventListener('offline', offline)
    set({ connect })
    void connect()
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      void navigator.serviceWorker.register('/sw.js').catch(() => {})
    }
    return () => {
      done = true
      clearInterval(watch)
      clearTimeout(timer)
      socket?.close()
      window.removeEventListener('online', connect)
      window.removeEventListener('offline', offline)
    }
  }, [])
  return useLive()
}
