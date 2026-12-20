import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { securityTestDatabaseUrl, startSecurityIntegration } from './integration-fixture'
import { loadRoles, toDomainUser, userRelations } from './model'

const migrationFile = new URL('../../../prisma/migrations/20261214000200_restore_legacy_batch_read_grant/migration.sql', import.meta.url)

it.skipIf(!securityTestDatabaseUrl).each([
  { method: 'matriz inicial anterior', edited: false, different: false, repaired: true },
  { method: 'rol con modificación auditada', edited: true, different: false, repaired: false },
  { method: 'rol con composición personalizada', edited: false, different: true, repaired: false },
])('reconcilia PRD_LOTES_VER según el historial de $method', async ({ edited, different, repaired }) => {
  const api = await startSecurityIntegration()
  const rollback = new Error('Revertir los cambios del fixture de la matriz de accesos')
  try {
    const migration = await readFile(migrationFile, 'utf8')
    await expect(api.db.$transaction(async (tx) => {
      const admin = await tx.usuario.findUniqueOrThrow({ where: { nombreUsuario: 'admin' }, include: userRelations })
      const auditor = await tx.rol.findUniqueOrThrow({ where: { nombre: 'Auditor' } })
      const permission = await tx.permiso.findUniqueOrThrow({ where: { codigo: 'PRD_LOTES_VER' } })
      // Reconstruir la composición anterior a la incorporación de Clientes.
      await tx.rolPermiso.deleteMany({ where: { idRol: auditor.idRol, permiso: { modulo: 'CLIENTES' } } })
      const assignment = { idRol: auditor.idRol, idPermiso: permission.idPermiso }
      const key = { idRol_idPermiso: assignment }
      await tx.rolPermiso.delete({ where: key })
      if (edited) await tx.eventoAuditoria.create({ data: {
        idUsuario: admin.idUsuario, modulo: 'SEGURIDAD', accion: 'ACTUALIZAR_ROL', entidadAfectada: 'Rol',
        idEntidadAfectada: BigInt(auditor.idRol), resultado: 'OK', detalle: 'Edición sintética', ipOrigen: 'sistema',
      } })
      if (different) {
        const extra = await tx.permiso.findUniqueOrThrow({ where: { codigo: 'CON_DESCUENTOS_AUTORIZAR' } })
        await tx.rolPermiso.create({ data: { idRol: auditor.idRol, idPermiso: extra.idPermiso } })
      }

      const hasPermission = async () => toDomainUser(admin, (await loadRoles(tx)).roles).hasPermission('PRD_LOTES_VER')
      expect(await hasPermission()).toBe(false)
      const systemAudit = { accion: 'RECONCILIAR_PERMISO_INICIAL', idEntidadAfectada: BigInt(auditor.idRol), idUsuario: null }
      const before = await tx.eventoAuditoria.count({ where: systemAudit })

      await tx.$executeRawUnsafe(migration)
      await tx.$executeRawUnsafe(migration)

      expect(Boolean(await tx.rolPermiso.findUnique({ where: key }))).toBe(repaired)
      expect(await hasPermission()).toBe(repaired)
      expect(await tx.eventoAuditoria.count({ where: systemAudit })).toBe(before + Number(repaired))
      throw rollback
    })).rejects.toBe(rollback)
  } finally {
    await api.finish()
  }
})
