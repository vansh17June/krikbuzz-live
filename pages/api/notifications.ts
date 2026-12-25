import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'
import { db, json, limit } from '../../lib/db'
import { guard, problem } from '../../lib/auth'

export default async function push(req: NextApiRequest, res: NextApiResponse) {
  try {
    guard(req)
    await limit('push:' + req.socket.remoteAddress, 20, 60000)
    const endpoint = z
      .string()
      .url()
      .max(2048)
      .refine((value) => {
        const url = new URL(value)
        return (
          url.protocol === 'https:' &&
          !url.username &&
          !url.password &&
          !url.port &&
          /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)$/i.test(
            url.hostname,
          )
        )
      })
      .parse(req.body?.endpoint)
    if (req.body.unsubscribe) await db.subscription.deleteMany({ where: { endpoint } })
    else {
      const key = z.string().regex(/^[a-zA-Z0-9_-]{12,200}={0,2}$/)
      const keys = z.object({ auth: key, p256dh: key }).parse(req.body?.keys)
      const details = json({ endpoint, keys })
      await db.subscription.upsert({
        where: { endpoint },
        create: { endpoint, details },
        update: { details },
      })
    }
    res.json({ ok: true })
  } catch (e) {
    problem(res, e)
  }
}
