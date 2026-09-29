import path from 'node:path'
import { config as loadEnv } from 'dotenv'
import { PrismaClient } from '@prisma/client'
import { E2E_EMAIL_PREFIX } from './test-users'

/** Deletes the throwaway e2e users. Their data goes with them (cascade delete). */
export default async function globalTeardown(): Promise<void> {
  loadEnv({ path: path.resolve(__dirname, '../.env'), quiet: true })
  const prisma = new PrismaClient()
  try {
    const { count } = await prisma.user.deleteMany({
      where: { email: { startsWith: E2E_EMAIL_PREFIX } },
    })
    console.log(`Deleted ${count} e2e test user(s).`)
  } finally {
    await prisma.$disconnect()
  }
}
