import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { getVisibleModulesForUser } from '../../application/navigation'
import { toDomainUser, type SecurityUser } from '../../application/securityApi'
import { moduleCatalog } from '../../config/modules'
import { hashPassword } from '../security/credentials'
import { securityTestDatabaseUrl, startSecurityIntegration } from '../security/integration-fixture'
import { DEMO_PASSWORD } from '../security/seed'

it.skipIf(!securityTestDatabaseUrl)('un administrador puede otorgar y revocar la lectura de stock en una cuenta existente sin roles', async () => {
  const api = await startSecurityIntegration()
  const permissionCode = 'STK_ITEMS_VER'
  try {
    const admin = await api.login('admin')
    const username = `qa-catalogo-${randomUUID().slice(0, 10)}`
    const account = await api.db.usuario.create({ data: {
      nombre: 'Lectura de stock QA', nombreUsuario: username, email: `${username}@example.test`,
      passwordHash: await hashPassword(DEMO_PASSWORD), estado: 'ACTIVO', emailVerificadoEn: new Date(),
    } })
    const cookie = await api.login(username)
    const requestStock = () => api.request('/stock', { cookie })
    const readSession = async () => (await (await api.request('/auth/session', { cookie })).json()).user as SecurityUser
    const visible = (user: SecurityUser) => getVisibleModulesForUser(toDomainUser(user), moduleCatalog).map(({ id }) => id)
    const change = async (action: 'grantUserPermission' | 'revokeUserPermission') => {
      const response = await api.request('/security/actions', {
        cookie: admin, body: { action, userId: Number(account.idUsuario), permissionCode },
      })
      expect(response.status, await response.clone().text()).toBe(204)
    }

    expect((await requestStock()).status).toBe(403)
    expect(visible(await readSession())).not.toContain('stock')
    const vendor = await api.login('vendedor')
    const forbidden = await api.request('/security/actions', {
      cookie: vendor, body: { action: 'grantUserPermission', userId: Number(account.idUsuario), permissionCode },
    })
    expect(forbidden.status).toBe(403)
    const rejected = await api.db.eventoAuditoria.findFirst({ where: {
      accion: 'RECHAZAR_GRANTUSERPERMISSION', idEntidadAfectada: account.idUsuario,
    } })
    expect(rejected).toMatchObject({ entidadAfectada: 'Usuario', detalle: expect.stringContaining(permissionCode), resultado: 'RECHAZADO' })

    await change('grantUserPermission')
    const session = await readSession()
    expect(session).toMatchObject({ roleAssignments: [], directPermissions: [permissionCode], effectivePermissions: [permissionCode] })
    expect(visible(session)).toEqual(['dashboard', 'stock', 'arquitectura'])

    const catalog = await requestStock()
    expect(catalog.status).toBe(200)
    expect(await catalog.json()).toMatchObject({
      inventory: expect.arrayContaining([expect.objectContaining({ code: expect.any(String) })]),
      movements: [], recipes: [], batches: [],
    })
    expect((await api.request('/stock/items', { cookie, body: {} })).status).toBe(403)
    expect((await api.request('/stock/movements', { cookie, body: {} })).status).toBe(403)
    const event = await api.db.eventoAuditoria.findFirst({ where: { accion: 'ASIGNAR_PERMISO_DIRECTO', idEntidadAfectada: account.idUsuario } })
    expect(event).toMatchObject({ detalle: `${username}: ${permissionCode}`, resultado: 'OK' })

    await change('revokeUserPermission')
    expect((await requestStock()).status).toBe(403)
    expect(visible(await readSession())).not.toContain('stock')
  } finally {
    await api.finish()
  }
}, 15_000)
