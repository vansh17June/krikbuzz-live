import type { NextApiRequest, NextApiResponse } from 'next'
export default function health(req: NextApiRequest, res: NextApiResponse) {
  res.status(req.method === 'GET' ? 200 : 405).json({ status: 'ok' })
}
