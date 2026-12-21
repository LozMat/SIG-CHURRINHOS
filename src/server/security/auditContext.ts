import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import type { PrismaClient } from '@prisma/client'
import type { RequestHandler } from 'express'

type Context = { db: PrismaClient; correlationId: string; actorId?: bigint }
export const auditContext = new AsyncLocalStorage<Context>()

export function correlate(db: PrismaClient): RequestHandler {
  return (_req, res, next) => {
    const correlationId = randomUUID()
    res.set('X-Correlation-ID', correlationId)
    auditContext.run({ db, correlationId }, next)
  }
}
