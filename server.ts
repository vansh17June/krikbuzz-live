import { createServer } from 'node:http'
import { configure, startDB } from './lib/setup'
async function main() {
  const dev = process.argv.includes('--dev')
  if (process.argv.includes('--live-ai')) process.env.AI_MODE = 'live'
  Object.assign(process.env, { NODE_ENV: dev ? 'development' : 'production' })
  process.env.NEXT_TELEMETRY_DISABLED = '1'
  const { local, port } = configure()
  if (process.argv.includes('--live-ai') && !process.env.GEMINI_API_KEY)
    throw Error('Set GEMINI_API_KEY to enable live AI.')
  const host = process.env.HOST_BIND || (local ? '127.0.0.1' : '0.0.0.0')
  const stopDB = await startDB(local)
  const { default: next } = await import('next')
  const { runGame } = await import('./lib/game')
  const { hub } = await import('./lib/hub')
  const app = next({ dev, hostname: host, port, webpack: true })
  await app.prepare()
  await runGame()
  const sockets = await hub()
  const handle = app.getRequestHandler()
  const upgrade = app.getUpgradeHandler()
  const http = createServer((req, res) => handle(req, res))
  http.on('upgrade', (req, socket, head) => {
    if (req.url?.split('?')[0] !== '/ws') return void upgrade(req, socket, head)
    sockets.handleUpgrade(req, socket, head, (ws) => sockets.emit('connection', ws, req))
  })
  http.listen(port, host, () => console.log('Krikbuzz Live ready at ' + process.env.NEXTAUTH_URL))
  let closing = false
  async function stop() {
    if (closing) return
    closing = true
    http.close()
    for (const ws of sockets.clients) ws.close(1001, 'Going away')
    await stopDB()
    process.exit()
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}
main().catch((err) => {
  console.error(err)
  process.exit(1)
})
