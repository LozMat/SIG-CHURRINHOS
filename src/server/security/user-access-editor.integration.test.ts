import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SecurityAction, UpdateUserAccessInput } from '../../application/securityApi'
import type { PermissionCode } from '../../domain/security'
import { hashPassword } from './credentials'
import { securityTestDatabaseUrl, startSecurityIntegration } from './integration-fixture'
import type { PublicUser } from './model'
import { DEMO_PASSWORD } from './seed'

describe.skipIf(!securityTestDatabaseUrl)('Editor de acceso por usuario en PostgreSQL', () => {
  let api: Awaited<ReturnType<typeof startSecurityIntegration>>
  let admin: string
  let passwordHash: string
  let stock: number
  let auditor: number
  let production: number

  beforeAll(async () => {
    api = await startSecurityIntegration()
    admin = await api.login('admin')
    passwordHash = await hashPassword(DEMO_PASSWORD)
    const roles = await api.db.rol.findMany({ where: { nombre: { in: ['Responsable de Stock', 'Auditor', 'Responsable de Producción'] } } })
    stock = roles.find(({ nombre }) => nombre === 'Responsable de Stock')!.idRol
    auditor = roles.find(({ nombre }) => nombre === 'Auditor')!.idRol
    production = roles.find(({ nombre }) => nombre === 'Responsable de Producción')!.idRol
  })
  afterAll(async () => api?.finish())

  async function createUser(codes: PermissionCode[] = []) {
    const username = `qa-editor-${randomUUID().slice(0, 12)}`
    const user = await api.db.usuario.create({ data: {
      nombre: 'Cuenta QA editor de acceso', nombreUsuario: username, email: `${username}@example.test`,
      passwordHash, estado: 'ACTIVO', emailVerificadoEn: new Date(),
      usuarioPermisos: { create: codes.map((codigo) => ({ permiso: { connect: { codigo } } })) },
    } })
    return { id: Number(user.idUsuario), username }
  }

  async function session(cookie: string) {
    const response = await api.request('/auth/session', { cookie })
    expect(response.status).toBe(200)
    return (await response.json() as { user: PublicUser }).user
  }

  function save(userId: number, draft: Partial<UpdateUserAccessInput>, cookie = admin) {
    const body: SecurityAction = { action: 'updateUserAccess', userId, roleIds: [], permissionCodes: [], expectedRoleIds: [], expectedPermissionCodes: [], ...draft }
    return api.request('/security/actions', { cookie, body })
  }

  async function successfulEvents(userId: number) {
    return api.db.eventoAuditoria.findMany({ where: { idEntidadAfectada: BigInt(userId), resultado: 'OK',
      accion: { in: ['ASIGNAR_ROL_USUARIO', 'QUITAR_ROL_USUARIO', 'ASIGNAR_PERMISO_DIRECTO', 'QUITAR_PERMISO_DIRECTO'] } }, orderBy: { idEvento: 'asc' } })
  }

  it('aplica altas y bajas juntas, conserva vínculos sin cambios y actualiza la sesión del destinatario', async () => {
    const user = await createUser(['STK_ITEMS_VER', 'CON_BALANCES_VER'])
    const inactive = await api.db.rol.create({ data: { nombre: `Rol inactivo de ${user.username}`, activo: false } })
    const assignedAt = new Date('2000-01-01T00:00:00.000Z')
    await api.db.usuarioRol.createMany({ data: [stock, auditor, inactive.idRol].map((idRol) => ({ idUsuario: BigInt(user.id), idRol, fechaAsignacion: assignedAt })) })
    const cookie = await api.login(user.username)
    expect((await session(cookie)).roleAssignments.map(({ id }) => id)).toEqual(expect.arrayContaining([stock, auditor]))

    const response = await save(user.id, {
      roleIds: [production, stock], expectedRoleIds: [auditor, stock],
      permissionCodes: ['PRD_LOTES_VER', 'CON_BALANCES_VER'], expectedPermissionCodes: ['CON_BALANCES_VER', 'STK_ITEMS_VER'],
    })
    expect(response.status, await response.clone().text()).toBe(204)
    const after = await session(cookie)
    expect(after.roleAssignments.map(({ id }) => id).sort()).toEqual([production, stock].sort())
    expect(after.directPermissions.sort()).toEqual(['CON_BALANCES_VER', 'PRD_LOTES_VER'])
    expect(after.effectivePermissions).toEqual(expect.arrayContaining(['CON_BALANCES_VER', 'PRD_LOTES_VER', 'STK_ITEMS_VER']))
    const unchanged = await api.db.usuarioRol.findMany({ where: { idUsuario: BigInt(user.id), idRol: { in: [stock, inactive.idRol] } } })
    expect(unchanged).toHaveLength(2)
    expect(unchanged.every(({ fechaAsignacion }) => fechaAsignacion.getTime() === assignedAt.getTime())).toBe(true)
    const events = await successfulEvents(user.id)
    expect(events.map(({ accion, detalle }) => [accion, detalle])).toEqual([
      ['ASIGNAR_ROL_USUARIO', `${user.username}: Responsable de Producción`], ['QUITAR_ROL_USUARIO', `${user.username}: Auditor`],
      ['ASIGNAR_PERMISO_DIRECTO', `${user.username}: PRD_LOTES_VER`], ['QUITAR_PERMISO_DIRECTO', `${user.username}: STK_ITEMS_VER`],
    ])
    const noop = await save(user.id, { roleIds: [production, stock], expectedRoleIds: [stock, production],
      permissionCodes: ['PRD_LOTES_VER', 'CON_BALANCES_VER'], expectedPermissionCodes: ['CON_BALANCES_VER', 'PRD_LOTES_VER'] })
    expect(noop.status).toBe(204)
    expect(await successfulEvents(user.id)).toHaveLength(4)
  })

  it('rechaza un permiso no delegable y conserva todos los cambios del editor sin aplicar', async () => {
    const actor = await createUser(['SEG_USUARIOS_GESTIONAR', 'STK_ITEMS_VER'])
    const user = await createUser()
    const actorCookie = await api.login(actor.username)
    const denied = await save(user.id, { permissionCodes: ['STK_ITEMS_VER', 'PRD_LOTES_VER'] }, actorCookie)
    expect(denied.status).toBe(403)
    expect(await denied.json()).toMatchObject({ code: 'PERMISO_DENEGADO', message: expect.stringContaining('PRD_LOTES_VER') })
    expect(await api.db.usuarioPermiso.count({ where: { idUsuario: BigInt(user.id) } })).toBe(0)
    expect(await successfulEvents(user.id)).toHaveLength(0)
    const rejectedEvent = await api.db.eventoAuditoria.findFirst({ where: {
      idUsuario: BigInt(actor.id), accion: 'RECHAZAR_UPDATEUSERACCESS', resultado: 'RECHAZADO',
    } })
    expect(rejectedEvent).toMatchObject({ entidadAfectada: 'Usuario', idEntidadAfectada: BigInt(user.id), detalle: expect.stringContaining('PRD_LOTES_VER') })

    const invalid = await api.request('/security/actions', { cookie: admin, body: {
      action: 'updateUserAccess', userId: user.id, roleIds: [stock], permissionCodes: ['QA_PERMISO_INEXISTENTE'], expectedRoleIds: [], expectedPermissionCodes: [],
    } })
    expect(invalid.status).toBe(404)
    expect(await invalid.json()).toMatchObject({ code: 'PERMISO_INEXISTENTE' })
    expect(await api.db.usuarioRol.count({ where: { idUsuario: BigInt(user.id) } })).toBe(0)
    expect(await successfulEvents(user.id)).toHaveLength(0)

    const prohibitedRole = await save(user.id, { roleIds: [stock] }, actorCookie)
    expect(prohibitedRole.status).toBe(403)
    expect(await prohibitedRole.json()).toMatchObject({ code: 'PERMISO_DENEGADO', message: expect.stringContaining('Responsable de Stock') })

    const restrictedUser = await createUser(['PRD_LOTES_VER'])
    const prohibitedTarget = await save(restrictedUser.id, {
      expectedPermissionCodes: ['PRD_LOTES_VER'], permissionCodes: ['PRD_LOTES_VER', 'STK_ITEMS_VER'],
    }, actorCookie)
    expect(prohibitedTarget.status).toBe(403)
    expect(await prohibitedTarget.json()).toMatchObject({ code: 'PERMISO_DENEGADO', message: expect.stringContaining('todos sus permisos efectivos') })
    expect(await successfulEvents(restrictedUser.id)).toHaveLength(0)

    const userWithoutGrantPermission = await api.login(user.username)
    const wrongProfile = await save(user.id, { permissionCodes: ['STK_ITEMS_VER'] }, userWithoutGrantPermission)
    expect(wrongProfile.status).toBe(403)
    expect(await wrongProfile.json()).toMatchObject({ code: 'PERMISO_DENEGADO' })
  })

  it('detecta ediciones en paralelo y guarda solo las asignaciones de una de ellas', async () => {
    const user = await createUser()
    const drafts = [
      { roleIds: [stock], permissionCodes: ['CON_BALANCES_VER'] as PermissionCode[] },
      { roleIds: [production], permissionCodes: ['PRD_LOTES_VER'] as PermissionCode[] },
    ]
    const results = await Promise.all(drafts.map((draft) => save(user.id, draft)))
    expect(results.map(({ status }) => status).sort()).toEqual([204, 409])
    const conflict = await results.find(({ status }) => status === 409)!.json()
    expect(conflict).toMatchObject({ code: 'ACCESO_DESACTUALIZADO' })
    const accepted = drafts[results.findIndex(({ status }) => status === 204)]
    const after = await session(await api.login(user.username))
    expect(after.roleAssignments.map(({ id }) => id)).toEqual(accepted.roleIds)
    expect(after.directPermissions).toEqual(accepted.permissionCodes)
    expect(await successfulEvents(user.id)).toHaveLength(2)
  })

  it('revierte la edición completa si dejaría al sistema sin administradores', async () => {
    const before = await session(admin)
    const previousEvents = await successfulEvents(before.id)
    const denied = await save(before.id, {
      expectedRoleIds: before.roleAssignments.map(({ id }) => id), expectedPermissionCodes: before.directPermissions,
      permissionCodes: ['STK_ITEMS_VER'],
    })
    expect(denied.status, await denied.clone().text()).toBe(409)
    expect(await denied.json()).toMatchObject({ code: 'ADMIN_REQUERIDO' })
    expect(await session(admin)).toMatchObject({ roleAssignments: before.roleAssignments, directPermissions: before.directPermissions })
    expect(await successfulEvents(before.id)).toHaveLength(previousEvents.length)
  })
})
