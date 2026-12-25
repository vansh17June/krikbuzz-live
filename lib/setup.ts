import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { config } from 'dotenv'
import { Client } from 'pg'
import push from 'web-push'

export function configure() {
  config({ path: ['.env.local', '.env'], quiet: true })
  const local = !process.env.DATABASE_URL
  const port = Number(process.env.PORT || 3000)
  if (local) {
    const dir = '.local'
    mkdirSync(dir, { recursive: true })
    const file = path.join(dir, 'config.json')
    if (!existsSync(file)) {
      const keys = push.generateVAPIDKeys()
      writeFileSync(
        file,
        JSON.stringify({
          password: randomBytes(24).toString('hex'),
          secret: randomBytes(40).toString('hex'),
          keys,
        }),
        { mode: 0o600, flag: 'wx' },
      )
    }
    const { password, secret, keys } = JSON.parse(readFileSync(file, 'utf8'))
    process.env.DATABASE_URL = `postgresql://krik:${password}@127.0.0.1:${Number(process.env.LOCAL_PG_PORT || 55439)}/postgres`
    process.env.NEXTAUTH_SECRET ||= secret
    process.env.VAPID_PUBLIC_KEY ||= keys.publicKey
    process.env.VAPID_PRIVATE_KEY ||= keys.privateKey
  }
  if (!process.env.NEXTAUTH_SECRET || process.env.NEXTAUTH_SECRET.length < 32)
    throw Error('Set NEXTAUTH_SECRET to at least 32 random characters')
  process.env.NEXTAUTH_URL ||= process.env.RENDER_EXTERNAL_URL || `http://localhost:${port}`
  return { local, port }
}

export async function startDB(local: boolean) {
  const url = process.env.DATABASE_URL!
  let shutdown = async () => {}
  if (local) {
    const { default: EmbeddedPostgres } = await import('embedded-postgres')
    const databaseDir = path.resolve('.local', 'pg')
    const server = new EmbeddedPostgres({
      databaseDir,
      port: Number(new URL(url).port),
      user: 'krik',
      password: new URL(url).password,
      authMethod: 'scram-sha-256',
      persistent: true,
      initdbFlags: ['--encoding=UTF8', '--locale=C'],
      postgresFlags: ['-h', '127.0.0.1'],
      onLog: () => {},
    })
    if (!existsSync(path.join(databaseDir, 'PG_VERSION'))) await server.initialise()
    await server.start()
    shutdown = () => server.stop()
  }
  const client = new Client({ connectionString: url })
  await client.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(8172003)')
    await client.query('CREATE TABLE IF NOT EXISTS krik_migrations (version INT PRIMARY KEY)')
    const { rowCount } = await client.query('INSERT INTO krik_migrations VALUES (1) ON CONFLICT DO NOTHING')
    if (rowCount) await client.query(readFileSync('prisma/001.sql', 'utf8'))
    await client.query('COMMIT')
  } finally {
    await client.end()
  }
  return shutdown
}
