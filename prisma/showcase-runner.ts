import type { PrismaClient } from '@prisma/client'
import { generateBalance } from '../src/server/accounting/reports'
import { transact } from '../src/server/prisma'
import { writeAudit } from '../src/server/security/audit'
import type { Actor } from '../src/server/security/auth'
import { loadRoles, toDomainUser, toPublicUser, userRelations } from '../src/server/security/model'
import { populateShowcase } from './showcase-data'
import { verifyShowcase } from './showcase-integrity'
import type { ShowcasePlan } from './showcase-plan'

export function runShowcase(db: PrismaClient, plan: ShowcasePlan) {
  return transact(db, async (tx) => {
    const [lock] = await tx.$queryRaw<{ acquired: boolean }[]>`SELECT pg_try_advisory_xact_lock(781982, 15) AS acquired`
    if (!lock.acquired) throw new Error('Otra carga histórica está en curso en esta base. Volvé a intentar al terminar.')
    const completed = await tx.eventoAuditoria.findFirst({ where: { accion: 'SHOWCASE_CARGA_COMPLETA', detalle: plan.prefix } })
    if (completed) return { repeated: true, summary: await verifyShowcase(tx, plan) }

    const accounts = await tx.usuario.findMany({
      where: { estado: 'ACTIVO', emailVerificadoEn: { not: null }, usuarioRoles: { some: { rol: { nombre: 'Administrador', activo: true } } } },
      include: userRelations, orderBy: { idUsuario: 'asc' },
    })
    const { roles } = await loadRoles(tx)
    const required = ['CON_COMPRAS_REGISTRAR', 'CON_VENTAS_REGISTRAR', 'CON_MOVIMIENTOS_REGISTRAR', 'CON_BALANCES_GENERAR',
      'PRD_RECETAS_GESTIONAR', 'PRD_LOTES_GESTIONAR', 'STK_MOVIMIENTOS_REGISTRAR', 'STK_AJUSTES_REGISTRAR'] as const
    const admin = accounts.map((row) => ({ row, user: toPublicUser(row, toDomainUser(row, roles)) }))
      .find(({ user }) => required.every((code) => user.effectivePermissions.includes(code)))
    if (!admin) throw new Error('La carga requiere una cuenta Administrador activa con permisos operativos. Ejecutá npm run db:seed:demo.')
    const actor: Actor = { id: admin.row.idUsuario, user: admin.user, sessionId: 0n, ip: '127.0.0.1' }
    await populateShowcase(tx, actor, plan)
    for (const { period } of plan.months) {
      const balance = await generateBalance(tx, period, actor.id)
      await writeAudit(tx, { actorId: actor.id, ip: actor.ip, module: 'CONTABILIDAD', action: 'SHOWCASE_GENERAR_BALANCE',
        entity: 'BalanceMensual', entityId: balance.id, detail: `${plan.prefix} · ${period}` })
    }
    const summary = await verifyShowcase(tx, plan)
    await writeAudit(tx, { actorId: actor.id, ip: actor.ip, module: 'CONTABILIDAD', action: 'SHOWCASE_CARGA_COMPLETA',
      entity: 'CargaHistorica', detail: plan.prefix })
    return { repeated: false, summary }
  }, { timeout: 120_000 })
}
