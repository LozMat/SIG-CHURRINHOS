import { auditContext } from './auditContext'
import type { Request } from 'express'
import type { Prisma, PrismaClient } from '@prisma/client'
import type { AuditResult } from '../../domain/security'

export type AuditInput = {
  actorId?: bigint | null
  sessionId?: bigint
  occurredAt?: Date
  module: string
  action: string
  entity: string
  entityId?: bigint | number | null
  result?: AuditResult
  detail?: string
  ip: string
}

// El evento de un cambio comparte la transacción con la entidad afectada.
export function writeAudit(
  db: Pick<PrismaClient | Prisma.TransactionClient, 'eventoAuditoria'>,
  event: AuditInput,
) {
  return db.eventoAuditoria.create({
    data: {
      fechaHora: event.occurredAt,
      correlacion: auditContext.getStore()?.correlationId,
      vista: auditContext.getStore()?.view,
      idSesion: event.sessionId ?? auditContext.getStore()?.sessionId,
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

// Luego del rollback solo se conservan eventos que se hayan confirmado por separado.
export async function recordFailure(req: Request, status: number) {
  const context = auditContext.getStore()
  if (!context) return
  const { db, correlationId, actorId } = context
  const recorded = await db.eventoAuditoria.findFirst({
    where: { correlacion: correlationId, resultado: { in: ['RECHAZADO', 'ERROR'] } },
    select: { idEvento: true },
  })
  if (recorded) return
  const [area, resource, id] = req.originalUrl.split('?')[0].split('/').slice(2)
  const modules: Record<string, string> = {
    auth: 'SEGURIDAD',
    security: 'SEGURIDAD',
    customers: 'CLIENTES',
    assignments: 'CLIENTES',
    stock: resource === 'batches' || resource === 'recipes' ? 'PRODUCCION' : 'STOCK',
    accounting: 'CONTABILIDAD',
    policy: 'VARIABLES',
    dashboard: 'PANEL',
    reports: 'INFORMES',
  }
  const target = ['customers', 'assignments'].includes(area) ? resource : id
  const paths: Record<string, string> = {
    'reset-password': 'RESTABLECER_PASSWORD',
    'forgot-password': 'SOLICITAR_RESTABLECIMIENTO',
    'accept-invitation': 'ACEPTAR_INVITACION',
    'verify-email': 'VERIFICAR_EMAIL',
    'reset-admin-password': 'CONFIRMAR_RESTABLECIMIENTO_ADMIN',
    'change-password': 'CAMBIAR_PASSWORD',
    login: 'LOGIN',
  }
  const name = area === 'auth' && Object.hasOwnProperty.call(paths, resource) ? paths[resource] : undefined
  const route = typeof req.route?.path === 'string' ? req.route.path : 'Solicitud'
  const entityId = target && /^\d{1,15}$/.test(target) ? BigInt(target) : undefined
  await writeAudit(db, {
    module: Object.hasOwnProperty.call(modules, area) ? modules[area] : 'SISTEMA',
    action:
      status === 429
        ? 'LIMITE_SOLICITUDES'
        : (name ?? (status === 401 || status === 403 ? 'AUTORIZACION_DENEGADA' : 'SOLICITUD_FALLIDA')),
    entity: route.slice(0, 80),
    entityId,
    ip: req.ip ?? 'local',
    actorId,
    result: status >= 500 ? 'ERROR' : 'RECHAZADO',
    detail: req.method + ' ' + route + ' · HTTP ' + status,
  })
}

export function readAudit(
  db: PrismaClient,
  actor: { id: bigint; ip: string },
  module: string,
  entity: string,
  action: string,
  entityId?: bigint | number,
  detail?: string,
) {
  // Las lecturas simultáneas pueden terminar en otro orden que el de llegada.
  return writeAudit(db, {
    actorId: actor.id, ip: actor.ip, module, entity, entityId, action, detail,
    occurredAt: auditContext.getStore()?.startedAt,
  })
}
