import { randomUUID } from 'node:crypto'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { getVisibleModulesForUser } from '../../application/navigation'
import { toDomainUser, type SecurityUser } from '../../application/securityApi'
import type { StockSnapshot } from '../../application/stockApi'
import ProduccionModule from '../../components/produccion/ProduccionModule'
import { moduleCatalog } from '../../config/modules'
import { hashPassword } from '../security/credentials'
import { securityTestDatabaseUrl, startSecurityIntegration } from '../security/integration-fixture'
import { DEMO_PASSWORD } from '../security/seed'

it.skipIf(!securityTestDatabaseUrl)('PRD_LOTES_VER permite consultar lotes en solitario y respeta la revocación', async () => {
  const api = await startSecurityIntegration()
  try {
    const admin = await api.login('admin')
    const username = `qa-lotes-${randomUUID().slice(0, 10)}`
    const account = await api.db.usuario.create({ data: {
      nombre: 'Lectura de lotes QA', nombreUsuario: username, email: `${username}@example.test`,
      passwordHash: await hashPassword(DEMO_PASSWORD), estado: 'ACTIVO', emailVerificadoEn: new Date(),
    } })
    const userId = Number(account.idUsuario)
    const cookie = await api.login(username)
    const getStock = (session = cookie) => api.request('/stock', { cookie: session })
    const permissions = async (session: string) => (await (await api.request('/auth/session', { cookie: session })).json()).user as SecurityUser
    const change = async (action: string, fields: object) => {
      const response = await api.request('/security/actions', { cookie: admin, body: { action, userId, ...fields } })
      expect(response.status, await response.clone().text()).toBe(204)
    }
    const direct = { permissionCode: 'PRD_LOTES_VER' }
    const access = (user: SecurityUser) => getVisibleModulesForUser(toDomainUser(user), moduleCatalog).map(({ id }) => id)

    expect((await getStock()).status).toBe(403)
    expect(access(await permissions(cookie))).not.toContain('produccion')
    await change('grantUserPermission', direct)
    const granted = await permissions(cookie)
    expect(granted.roleAssignments).toEqual([])
    expect(granted.effectivePermissions).toEqual(['PRD_LOTES_VER'])
    expect(access(granted)).toEqual(['dashboard', 'produccion', 'arquitectura'])
    const result = await getStock()
    expect(result.status).toBe(200)
    const snapshot = await result.json() as StockSnapshot
    expect(snapshot).toMatchObject({ inventory: [], movements: [], recipes: [], units: [] })
    const batch = snapshot.batches.find((row) => row.code === 'LOT-DEMO-001')!
    expect(batch).toMatchObject({ recipeVersion: 1, consumptions: expect.arrayContaining([expect.objectContaining({ itemName: expect.any(String), unitCode: expect.any(String) })]) })

    const screen = renderToStaticMarkup(<ProduccionModule currentUser={toDomainUser(granted)} snapshot={snapshot} onDataChange={() => {}} />)
    expect(screen).toContain('Lotes de producción')
    expect(screen).toContain('Buscar lote o producto')
    expect(screen).toContain('Ver lote')
    expect(screen).not.toContain('Nuevo lote')
    expect(screen).not.toContain('Recetas')

    const writes = [['/stock/batches', 'POST'], [`/stock/batches/${batch.id}`, 'PATCH'], ['/stock/recipes', 'POST'],
      ...['validate', 'start', 'finish', 'waste', 'adjust', 'cancel'].map((action) => [`/stock/batches/${batch.id}/${action}`, 'POST'])]
    for (const [path, method] of writes) {
      const response = await api.request(path, { cookie, method, body: {} })
      expect(response.status, path).toBe(403)
      expect(await response.json()).toMatchObject({ code: 'PERMISO_DENEGADO' })
    }
    expect((await api.request(`/stock/recipes/${batch.recipeId}/preview?target=1`, { cookie })).status).toBe(403)
    const newCookie = await api.login(username)
    expect((await getStock(newCookie)).status).toBe(200)

    const role = await api.db.rol.create({ data: { nombre: `Solo lotes ${username}`, descripcion: 'Regresión de herencia',
      rolPermisos: { create: { permiso: { connect: { codigo: 'PRD_LOTES_VER' } } } } } })
    await change('assignRoleToUser', { roleId: role.idRol })
    expect((await permissions(newCookie)).effectivePermissions).toEqual(['PRD_LOTES_VER'])
    await change('revokeUserPermission', direct)
    expect((await getStock(newCookie)).status).toBe(200)
    await change('revokeRoleFromUser', { roleId: role.idRol })
    expect((await getStock(newCookie)).status).toBe(403)
    expect(access(await permissions(newCookie))).not.toContain('produccion')
  } finally {
    await api.finish()
  }
}, 15_000)
