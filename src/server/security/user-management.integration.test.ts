import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AccountIdentity, SecurityAction } from '../../application/securityApi'
import { hashPassword } from './credentials'
import { securityTestDatabaseUrl, startSecurityIntegration } from './integration-fixture'
import type { PublicUser } from './model'
import { DEMO_PASSWORD } from './seed'

describe.skipIf(!securityTestDatabaseUrl)('Administración de cuentas mediante la API y PostgreSQL', () => {
  let api: Awaited<ReturnType<typeof startSecurityIntegration>>
  let admin: string
  let passwordHash: string

  beforeAll(async () => {
    api = await startSecurityIntegration(async () => { throw new Error('SMTP de prueba fuera de servicio') })
    admin = await api.login('admin')
    passwordHash = await hashPassword(DEMO_PASSWORD)
  })
  afterAll(async () => api?.finish())

  async function createUser() {
    const username = `qa-usuario-${randomUUID().slice(0, 12)}`
    const user = await api.db.usuario.create({ data: {
      nombre: 'Cuenta QA de usuarios', nombreUsuario: username, email: `${username}@example.test`,
      passwordHash, estado: 'ACTIVO', emailVerificadoEn: new Date(),
    } })
    return { id: Number(user.idUsuario), name: user.nombre, username, email: user.email }
  }

  async function action(body: SecurityAction, expected = 204, cookie = admin) {
    const response = await api.request('/security/actions', { cookie, body })
    expect(response.status, await response.clone().text()).toBe(expected)
    return response
  }

  async function expectListed(userId: number, data: Partial<PublicUser>) {
    const response = await api.request('/security', { cookie: admin })
    expect(response.status).toBe(200)
    const { users } = await response.json() as { users: PublicUser[] }
    expect(users.find((user) => user.id === userId)).toMatchObject(data)
  }

  it('edita la identidad, rechaza perfiles sin permiso y conserva la auditoría', async () => {
    const { id, ...identity } = await createUser()
    const changed: AccountIdentity = { ...identity, name: 'Nombre editado por QA' }
    const vendor = await api.login('vendedor')
    const denied = await action({ action: 'updateUser', userId: id, ...changed }, 403, vendor)
    expect(await denied.json()).toMatchObject({ code: 'PERMISO_DENEGADO' })
    await expectListed(id, identity)

    await action({ action: 'updateUser', userId: id, ...changed })
    await expectListed(id, changed)
    const audit = await api.db.eventoAuditoria.findFirstOrThrow({ where: {
      accion: 'ACTUALIZAR_USUARIO', idEntidadAfectada: BigInt(id), resultado: 'OK',
    } })
    expect(audit.detalle).toContain(changed.name)
  })

  it('solicita motivo, revoca una sesión activa y recupera el acceso al reactivar', async () => {
    const user = await createUser()
    const { idRol } = await api.db.rol.findUniqueOrThrow({ where: { nombre: 'Auditor' } })
    await action({ action: 'assignRoleToUser', userId: user.id, roleId: idRol })
    const cookie = await api.login(user.username)
    const protectedRequest = (currentCookie: string) => api.request('/security/audit', { cookie: currentCookie })
    expect((await protectedRequest(cookie)).status).toBe(200)

    const missingReason = await action({ action: 'setUserActive', userId: user.id, active: false, reason: '   ' }, 400)
    expect(await missingReason.json()).toMatchObject({ code: 'MOTIVO_REQUERIDO' })
    expect((await protectedRequest(cookie)).status).toBe(200)

    const reason = 'Prueba de baja lógica'
    await action({ action: 'setUserActive', userId: user.id, active: false, reason })
    await expectListed(user.id, { status: 'INACTIVO' })
    expect((await protectedRequest(cookie)).status).toBe(401)
    const rejected = await api.request('/auth/login', { body: { identifier: user.username, password: DEMO_PASSWORD } })
    expect(rejected.status).toBe(403)
    expect(await rejected.json()).toMatchObject({ code: 'USUARIO_NO_HABILITADO' })
    const closedSessions = await api.db.sesion.findMany({ where: { idUsuario: BigInt(user.id) } })
    expect(closedSessions).toHaveLength(1)
    expect(closedSessions[0]).toMatchObject({ activa: false, fechaCierre: expect.any(Date) })

    await action({ action: 'setUserActive', userId: user.id, active: true })
    await expectListed(user.id, { status: 'ACTIVO' })
    expect((await protectedRequest(cookie)).status).toBe(401)
    expect((await protectedRequest(await api.login(user.username))).status).toBe(200)
    const audit = await api.db.eventoAuditoria.findMany({ where: {
      accion: { in: ['DESACTIVAR_USUARIO', 'ACTIVAR_USUARIO'] }, idEntidadAfectada: BigInt(user.id),
    }, orderBy: { idEvento: 'asc' } })
    expect(audit.map(({ accion }) => accion)).toEqual(['DESACTIVAR_USUARIO', 'ACTIVAR_USUARIO'])
    expect(audit[0].detalle).toContain(reason)
  })

  it('mantiene al último administrador habilitado aunque llame al endpoint directamente', async () => {
    const response = await api.request('/auth/session', { cookie: admin })
    const { user } = await response.json() as { user: PublicUser }
    const rejected = await action({ action: 'setUserActive', userId: user.id, active: false, reason: 'Prueba de protección' }, 409)
    expect(await rejected.json()).toMatchObject({ code: 'ADMIN_REQUERIDO' })
    await expectListed(user.id, { status: 'ACTIVO' })
    expect((await api.request('/security/audit', { cookie: admin })).status).toBe(200)
  })

  it('comunica que la edición quedó guardada cuando falla el correo de verificación', async () => {
    const { id, ...identity } = await createUser()
    const cookie = await api.login(identity.username)
    const email = `editado-${identity.email}`
    const response = await action({ action: 'updateUser', userId: id, ...identity, email }, 200)
    expect(await response.json()).toMatchObject({ warning: expect.stringContaining('Cambios guardados. Falló el envío') })
    await expectListed(id, { email, emailVerifiedAt: null })
    const userSession = await api.request('/auth/session', { cookie })
    expect(await userSession.json()).toEqual({ user: null })
    const audit = await api.db.eventoAuditoria.findFirstOrThrow({ where: {
      accion: 'ENVIAR_CORREO', idEntidadAfectada: BigInt(id), resultado: 'ERROR',
    } })
    expect(audit.detalle).toContain('VERIFICAR_EMAIL')
  })
})
