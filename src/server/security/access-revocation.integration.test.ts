import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SecurityAction } from '../../application/securityApi'
import type { PermissionCode } from '../../domain/security'
import { hashPassword } from './credentials'
import { securityTestDatabaseUrl, startSecurityIntegration } from './integration-fixture'
import type { PublicUser } from './model'
import { DEMO_PASSWORD } from './seed'

describe.skipIf(!securityTestDatabaseUrl)('Revocación de asignaciones de usuario en PostgreSQL', () => {
  let api: Awaited<ReturnType<typeof startSecurityIntegration>>
  let admin: string
  let passwordHash: string

  const sharedPermission = 'PRD_LOTES_VER'
  const directPermissions: PermissionCode[] = ['STK_ITEMS_VER', 'PRD_LOTES_VER', 'CON_BALANCES_VER']

  beforeAll(async () => {
    api = await startSecurityIntegration()
    admin = await api.login('admin')
    passwordHash = await hashPassword(DEMO_PASSWORD)
  })
  afterAll(async () => api?.finish())

  async function createUser() {
    const username = `qa-acceso-${randomUUID().slice(0, 12)}`
    const user = await api.db.usuario.create({ data: {
      nombre: 'Cuenta QA revocaciones', nombreUsuario: username, email: `${username}@example.test`,
      passwordHash, estado: 'ACTIVO', emailVerificadoEn: new Date(),
    } })
    return { id: Number(user.idUsuario), username }
  }

  async function action(body: SecurityAction, expected = 204, cookie = admin) {
    const response = await api.request('/security/actions', { cookie, body })
    expect(response.status, await response.clone().text()).toBe(expected)
    return response
  }

  async function access(userId: number) {
    const response = await api.request('/security', { cookie: admin })
    expect(response.status).toBe(200)
    const { users } = await response.json() as { users: PublicUser[] }
    const user = users.find((candidate) => candidate.id === userId)
    expect(user).toBeDefined()
    return user!
  }

  async function session(cookie: string) {
    const response = await api.request('/auth/session', { cookie })
    expect(response.status).toBe(200)
    return (await response.json() as { user: PublicUser }).user
  }

  it('quita solo el rol B y conserva el permiso compartido por A', async () => {
    const user = await createUser()
    const otherUser = await createUser()
    const roleNames = ['A', 'B', 'C'].map((label) => `QA ${label} ${randomUUID()}`)
    const rolePermissions: PermissionCode[][] = [[sharedPermission], [sharedPermission, 'STK_ITEMS_VER'], ['CON_BALANCES_VER']]
    const roleIds: number[] = []
    for (const [index, name] of roleNames.entries()) {
      await action({ action: 'createRole', name, description: '', permissionCodes: rolePermissions[index], childRoleIds: [] })
      const role = await api.db.rol.findUniqueOrThrow({ where: { nombre: name } })
      roleIds.push(role.idRol)
      await action({ action: 'assignRoleToUser', userId: user.id, roleId: role.idRol })
    }
    await action({ action: 'assignRoleToUser', userId: otherUser.id, roleId: roleIds[1] })
    const cookie = await api.login(user.username)
    expect((await session(cookie)).effectivePermissions).toContain('STK_ITEMS_VER')

    await action({ action: 'revokeRoleFromUser', userId: user.id, roleId: roleIds[1] })

    const updated = await access(user.id)
    expect(updated.roleAssignments.map(({ id }) => id).sort()).toEqual([roleIds[0], roleIds[2]].sort())
    expect(updated.effectivePermissions.sort()).toEqual(['CON_BALANCES_VER', sharedPermission].sort())
    expect((await session(cookie)).effectivePermissions.sort()).toEqual(updated.effectivePermissions)
    expect((await access(otherUser.id)).roleAssignments).toEqual([{ id: roleIds[1], name: roleNames[1] }])
    expect((await access(otherUser.id)).effectivePermissions.sort()).toEqual(rolePermissions[1].sort())

    const response = await action({ action: 'revokeRoleFromUser', userId: user.id, roleId: roleIds[1] }, 404)
    expect(await response.json()).toMatchObject({ code: 'ASIGNACION_INEXISTENTE' })
    const events = await api.db.eventoAuditoria.findMany({ where: {
      accion: 'QUITAR_ROL_USUARIO', idEntidadAfectada: BigInt(user.id),
    } })
    expect(events).toHaveLength(1)
    expect(events[0].detalle).toContain(roleNames[1])
  })

  it.each(directPermissions)('quita solo el permiso directo %s de tres asignaciones', async (permissionCode) => {
    const user = await createUser()
    for (const code of directPermissions) await action({ action: 'grantUserPermission', userId: user.id, permissionCode: code })

    await action({ action: 'revokeUserPermission', userId: user.id, permissionCode })

    const expected = directPermissions.filter((code) => code !== permissionCode).sort()
    const updated = await access(user.id)
    expect(updated.directPermissions.sort()).toEqual(expected)
    expect(updated.effectivePermissions.sort()).toEqual(expected)
    const response = await action({ action: 'revokeUserPermission', userId: user.id, permissionCode }, 404)
    expect(await response.json()).toMatchObject({ code: 'ASIGNACION_INEXISTENTE' })
    const events = await api.db.eventoAuditoria.findMany({ where: {
      accion: 'QUITAR_PERMISO_DIRECTO', idEntidadAfectada: BigInt(user.id),
    } })
    expect(events).toHaveLength(1)
    expect(events[0].detalle).toContain(permissionCode)
  })

  it('conserva el permiso efectivo heredado al quitar su asignación directa', async () => {
    const user = await createUser()
    const auditorRole = await api.db.rol.findUniqueOrThrow({ where: { nombre: 'Auditor' } })
    await action({ action: 'assignRoleToUser', userId: user.id, roleId: auditorRole.idRol })
    await action({ action: 'grantUserPermission', userId: user.id, permissionCode: sharedPermission })
    const cookie = await api.login(user.username)

    await action({ action: 'revokeUserPermission', userId: user.id, permissionCode: sharedPermission })

    expect((await access(user.id)).directPermissions).toEqual([])
    expect((await session(cookie)).effectivePermissions).toContain(sharedPermission)
  })
})
