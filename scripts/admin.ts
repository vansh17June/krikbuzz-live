import { configure } from '../lib/setup'
import { PrismaClient } from '@prisma/client'
configure()
const db = new PrismaClient()
async function promote() {
  const email = process.argv[2]?.trim().toLowerCase()
  if (!email) throw Error('Provide the email address of an existing user. Start the app first.')
  await db.user.update({ where: { email }, data: { role: 'admin' } })
  console.log('Admin role granted. Sign in again to refresh the menu.')
}
promote()
  .catch((err) => {
    console.error(err.message)
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
