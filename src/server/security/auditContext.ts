import { activityViews, type ActivityModule } from '../../domain/activity'
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import type { PrismaClient } from '@prisma/client'
import type { RequestHandler } from 'express'

type Context = { db: PrismaClient; startedAt: Date; correlationId: string; actorId?: bigint; sessionId?: bigint; view?: string }
export const auditContext = new AsyncLocalStorage<Context>()

export function correlate(db: PrismaClient): RequestHandler {
  return (req, res, next) => {
    const correlationId = randomUUID()
    res.set('X-Correlation-ID', correlationId)
    const parts = req.get('X-SIG-View')?.split('/')
    const valid = parts?.length === 2 && Object.prototype.hasOwnProperty.call(activityViews, parts[0]) &&
      (activityViews[parts[0] as ActivityModule] as readonly string[]).includes(parts[1])
    auditContext.run({ db, startedAt: new Date(), correlationId, view: valid ? parts.join('/') : undefined }, next)
  }
}
