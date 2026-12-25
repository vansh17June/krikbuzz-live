import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import type { NextApiRequest, NextApiResponse } from 'next'
import type { NextAuthOptions } from 'next-auth'
import { getToken } from 'next-auth/jwt'
import Credentials from 'next-auth/providers/credentials'
import { z } from 'zod'
import { ApiError, db, limit } from './db'
import type { User } from './cricket'
import { Prisma } from '@prisma/client'

const fields = { id: true, name: true, role: true, email: true }
const login = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).max(128),
})
const signup = login.extend({
  name: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[\p{L}\p{M}\p{N} ._'-]+$/u),
})
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    )
  })
async function credentials(data: unknown, create = false): Promise<User> {
  const { email, password } = login.parse(data)
  await limit('login:' + digest(email), 12, 60000)
  if (create) {
    const { name } = signup.parse(data)
    const salt = randomBytes(16).toString('hex')
    const encoded = salt + ':' + (await derive(password, salt)).toString('hex')
    return db.user.create({ data: { email, name, password: encoded }, select: fields })
  }
  const user = await db.user.findUnique({ where: { email } })
  const [salt, stored] = user?.password.split(':') ?? ['dummy', '']
  const key = await derive(password, salt)
  if (!user || !timingSafeEqual(key, Buffer.from(stored, 'hex')))
    throw new ApiError(401, 'Incorrect email or password.')
  return { email, name: user.name, id: user.id, role: user.role }
}
export const authOptions: NextAuthOptions = {
  session: { strategy: 'jwt', maxAge: 86400 * 7 },
  providers: [
    Credentials({
      name: 'Email',
      credentials: { email: { type: 'email' }, password: { type: 'password' } },
      async authorize(data) {
        try {
          return await credentials(data)
        } catch (e) {
          if (e instanceof ApiError || e instanceof z.ZodError) return null
          throw e
        }
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) token.role = (user as User).role
      return token
    },
    session({ session, token }) {
      Object.assign(session.user!, { id: token.sub, role: token.role })
      return session
    },
  },
  pages: { signIn: '/' },
}
export async function identity(req: NextApiRequest) {
  let user: User | null = null
  if (req.headers.authorization) {
    const raw = req.headers.authorization.match(/^Bearer ([a-f0-9]{64})$/i)?.[1]
    if (raw) {
      const record = await db.session.findUnique({
        where: { digest: digest(raw) },
        include: { user: { select: fields } },
      })
      if (record && record.expiresAt > new Date()) user = record.user
    }
  } else {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
    if (token?.sub) user = await db.user.findUnique({ where: { id: token.sub }, select: fields })
  }
  if (!user) throw new ApiError(401, 'Sign in first.')
  return user
}
export function guard(req: NextApiRequest) {
  if (req.method !== 'POST') throw new ApiError(405, 'POST required.')
  if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
    throw new ApiError(403, 'Origin rejected.')
  if (
    !req.headers['content-type']?.startsWith('application/json') &&
    req.headers['content-length'] !== '0' &&
    req.headers['content-length']
  )
    throw new ApiError(415, 'Use JSON.')
}
export function problem(res: NextApiResponse, e: unknown) {
  if (e instanceof ApiError) return res.status(e.status).json({ error: e.message })
  if (e instanceof z.ZodError)
    return res
      .status(400)
      .json({ error: 'Check ' + String(e.issues[0]?.path[0] ?? 'the request') + '. ' + e.issues[0]?.message })
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
    return res.status(409).json({ error: 'That entry already exists.' })
  console.error('API error', e instanceof Error ? e.name : 'unknown')
  return res.status(500).json({ error: 'Something went wrong. Try again.' })
}
export const access = (create: boolean) => async (req: NextApiRequest, res: NextApiResponse) => {
  res.setHeader('Cache-Control', 'no-store')
  try {
    guard(req)
    const user = await credentials(req.body, create)
    const token = randomBytes(32).toString('hex')
    await db.session.create({
      data: { digest: digest(token), userId: user.id, expiresAt: new Date(Date.now() + 86400000) },
    })
    return res.json({ token, user })
  } catch (e) {
    return problem(res, e)
  }
}
