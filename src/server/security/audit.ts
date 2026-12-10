import type { Prisma, PrismaClient } from '@prisma/client'
import type { AuditResult } from '../../domain/security'

export type AuditInput = {
  actorId?: bigint | null
  module: string
  action: string
  entity: string
  entityId?: bigint | number | null
  result?: AuditResult
  detail?: string
  ip: string
}

// El evento de un cambio comparte la transacción con la entidad afectada.
export function writeAudit(db: Pick<PrismaClient | Prisma.TransactionClient, 'eventoAuditoria'>, event: AuditInput) {
  return db.eventoAuditoria.create({
    data: {
      idUsuario: event.actorId,
      accion: event.action,
      modulo: event.module,
      entidadAfectada: event.entity,
      idEntidadAfectada: event.entityId == null ? null : BigInt(event.entityId),
      resultado: event.result ?? 'OK',
      detalle: event.detail?.slice(0, 500),
      ipOrigen: event.ip.slice(0, 45),
    },
  })
}
