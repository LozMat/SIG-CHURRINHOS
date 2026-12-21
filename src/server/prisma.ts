import { auditContext } from './security/auditContext'
import { randomInt } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { Prisma, PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

export function createPrisma(url = process.env.DATABASE_URL) {
  if (!url) throw new Error('Configurá DATABASE_URL para conectar con PostgreSQL.')
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
}

export function isTransactionConflict(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) return error.code === 'P2034'
  if (!(error instanceof Error) || error.name !== 'DriverAdapterError') return false
  const cause = 'cause' in error ? error.cause : undefined
  return typeof cause === 'object' && cause !== null && 'kind' in cause && cause.kind === 'TransactionWriteConflict'
}

/** Reintenta conflictos de concurrencia. Cada intento usa una transacción nueva. */
export async function transact<T>(db: PrismaClient, work: (tx: Prisma.TransactionClient) => Promise<T>, options?: { timeout?: number }): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.$transaction(async (tx) => {
        const context = auditContext.getStore()
        if (context) {
          // SET LOCAL se revierte al terminar el intento, incluso si el pool reutiliza la conexión.
          await tx.$queryRaw`SELECT set_config('sig.correlacion', ${context.correlationId}, true)`
        }
        return work(tx)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, ...options })
    } catch (error) {
      if (attempt >= 6 || !isTransactionConflict(error)) throw error
      await delay(5 * 2 ** attempt + randomInt(15))
    }
  }
}
