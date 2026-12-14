import { randomUUID } from 'node:crypto'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { toDomainUser } from '../../application/securityApi'
import type { RoleSummary } from '../../application/services'
import UserAccessEditor from '../../components/seguridad/UserAccessEditor'
import UserPermissionsView from '../../components/seguridad/UserPermissionsView'
import { moduleCatalog } from '../../config/modules'
import { Permission, type PermissionCode, type SecurityModule } from '../../domain/security'
import { hashPassword } from './credentials'
import { securityTestDatabaseUrl, startSecurityIntegration } from './integration-fixture'
import type { PublicUser } from './model'
import { DEMO_PASSWORD } from './seed'

it.skipIf(!securityTestDatabaseUrl)('el administrador y un operador delegado asignan permisos directos dentro de su alcance', async () => {
  const api = await startSecurityIntegration()
  try {
    const admin = await api.login('admin')
    const passwordHash = await hashPassword(DEMO_PASSWORD)
    async function createUser() {
      const username = `qa-delegar-${randomUUID().slice(0, 12)}`
      const row = await api.db.usuario.create({ data: {
        nombre: 'Cuenta sintética para delegación de permisos', nombreUsuario: username,
        email: `${username}@example.test`, estado: 'ACTIVO', emailVerificadoEn: new Date(), passwordHash,
      } })
      return { id: Number(row.idUsuario), username }
    }

    const target = await createUser()
    const operator = await createUser()
    const grant = (cookie: string, userId: number, permissionCode: PermissionCode) => api.request('/security/actions', { cookie,
      body: { action: 'grantUserPermission', userId, permissionCode },
    })
    const session = async (cookie: string) => (await (await api.request('/auth/session', { cookie })).json() as { user: PublicUser }).user
    const targetCookie = await api.login(target.username)

    expect((await session(admin)).effectivePermissions).toContain('PRD_LOTES_VER')
    expect((await grant(admin, target.id, 'PRD_LOTES_VER')).status).toBe(204)
    expect(await session(targetCookie)).toMatchObject({ roleAssignments: [], directPermissions: ['PRD_LOTES_VER'], effectivePermissions: ['PRD_LOTES_VER'] })

    for (const code of ['SEG_USUARIOS_GESTIONAR', 'PRD_LOTES_VER', 'STK_ITEMS_VER'] as const) {
      const response = await grant(admin, operator.id, code)
      expect(response.status, await response.clone().text()).toBe(204)
    }
    const operatorCookie = await api.login(operator.username)
    const effectiveOperator = await session(operatorCookie)
    expect(effectiveOperator).toMatchObject({ roleAssignments: [], effectivePermissions: expect.arrayContaining(['SEG_USUARIOS_GESTIONAR', 'PRD_LOTES_VER', 'STK_ITEMS_VER']) })
    expect(effectiveOperator.effectivePermissions).not.toContain('SEG_ROLES_GESTIONAR')

    const overview = await api.request('/security', { cookie: operatorCookie })
    expect(overview.status).toBe(200)
    const { users, roles, permissions } = await overview.json() as { users: PublicUser[]; roles: RoleSummary[];
      permissions: { id: number; code: PermissionCode; name: string; module: SecurityModule; description: string }[] }
    const ignore = async () => {}
    const catalog = permissions.map(({ id, code, name, module, description }) => new Permission(id, code, name, module, description))
    const view = renderToStaticMarkup(<UserPermissionsView users={users} roles={roles} modules={moduleCatalog} canManage
      permissions={catalog} currentUser={toDomainUser(effectiveOperator)} onSaveAccess={ignore} />)
    expect(view).toContain(`aria-label="Editar accesos de @${target.username}"`)
    expect(view).not.toContain('aria-label="Editar accesos de @admin"')
    const editor = renderToStaticMarkup(<UserAccessEditor user={users.find(({ id }) => id === target.id)!}
      roles={roles} permissions={catalog} actorPermissions={new Set(effectiveOperator.effectivePermissions)} onCancel={ignore} onSave={ignore} />)
    expect(editor).toContain('value="PRD_LOTES_VER"')
    expect(editor).toContain('value="STK_ITEMS_VER"')
    expect(editor).not.toContain('value="CON_BALANCES_VER"')
    expect(editor).toContain('Revisar cambios')

    const deniedPermission = await grant(operatorCookie, target.id, 'CON_BALANCES_VER')
    expect(deniedPermission.status).toBe(403)
    expect(await deniedPermission.json()).toMatchObject({ code: 'PERMISO_DENEGADO', message: expect.stringContaining('CON_BALANCES_VER') })
    expect((await grant(operatorCookie, target.id, 'STK_ITEMS_VER')).status).toBe(204)
    expect((await session(targetCookie)).directPermissions.sort()).toEqual(['PRD_LOTES_VER', 'STK_ITEMS_VER'])

    expect((await grant(admin, target.id, 'CON_BALANCES_VER')).status).toBe(204)
    const deniedTarget = await grant(operatorCookie, target.id, 'SEG_USUARIOS_GESTIONAR')
    expect(deniedTarget.status).toBe(403)
    expect(await deniedTarget.json()).toMatchObject({ code: 'PERMISO_DENEGADO', message: expect.stringContaining('todos sus permisos efectivos') })
    expect((await session(targetCookie)).directPermissions.sort()).toEqual(['CON_BALANCES_VER', 'PRD_LOTES_VER', 'STK_ITEMS_VER'])
    const rejectedGrants = await api.db.eventoAuditoria.findMany({ where: {
      accion: 'RECHAZAR_GRANTUSERPERMISSION', idUsuario: BigInt(operator.id), entidadAfectada: 'Usuario',
      idEntidadAfectada: BigInt(target.id), resultado: 'RECHAZADO',
    }, orderBy: { idEvento: 'asc' } })
    expect(rejectedGrants.map(({ detalle }) => detalle?.split(' · ')[1])).toEqual(['CON_BALANCES_VER', 'SEG_USUARIOS_GESTIONAR'])
  } finally {
    await api.finish()
  }
})
