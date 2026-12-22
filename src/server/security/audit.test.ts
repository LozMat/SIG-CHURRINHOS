import { randomUUID } from 'node:crypto'
import type { PrismaClient } from '@prisma/client'
import type { Request } from 'express'
import { expect, it, vi } from 'vitest'
import { auditContext } from './auditContext'
import { recordFailure } from './audit'

it('conserva la plantilla y el ID al rechazar, nunca el cuerpo, las cabeceras o el query string', async () => {
  const create = vi.fn()
  const findFirst = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ idEvento: 1n })
  const db = { eventoAuditoria: { create, findFirst } } as unknown as PrismaClient
  const secret = randomUUID()
  const req = {
    originalUrl: '/api/accounting/operations/77/correct?token=' + secret,
    method: 'POST',
    route: { path: '/operations/:id/correct' },
    ip: '127.0.0.1',
    headers: { cookie: secret },
    body: { password: secret },
  } as unknown as Request
  const correlationId = randomUUID()
  await auditContext.run({ db, startedAt: new Date(), correlationId, actorId: 5n }, async () => {
    await recordFailure(req, 500)
    await recordFailure(req, 500)
  })
  expect(create).toHaveBeenCalledTimes(1)
  expect(create).toHaveBeenCalledWith({
    data: {
      correlacion: correlationId,
      idUsuario: 5n,
      accion: 'SOLICITUD_FALLIDA',
      modulo: 'CONTABILIDAD',
      entidadAfectada: '/operations/:id/correct',
      idEntidadAfectada: 77n,
      resultado: 'ERROR',
      detalle: 'POST /operations/:id/correct · HTTP 500',
      ipOrigen: '127.0.0.1',
    },
  })
})
