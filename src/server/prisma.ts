import { Prisma, PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

export function createPrisma(url = process.env.DATABASE_URL) {
  if (!url) throw new Error('Configurá DATABASE_URL para conectar con PostgreSQL.')
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
}

/** Reintenta conflictos de concurrencia. Cada intento usa una transacción nueva. */
export async function transact<T>(db: PrismaClient, work: (tx: Prisma.TransactionClient) => Promise<T>, options?: { timeout?: number }): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.$transaction(work, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, ...options })
    } catch (error) {
      if (attempt >= 4 || !(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2034') throw error
    }
  }
}
