import { describe, expect, it } from 'vitest'
import { createApplicationServices } from './services'
import {
  persistSecurityRuntimeState,
  persistSecurityState,
  restoreSecurityRuntimeState,
  restoreSecurityState,
  SECURITY_RUNTIME_STORAGE_KEY,
  SECURITY_STATE_STORAGE_KEY,
} from './persistence'
import { createSeedDatabase } from '../data/seed'
import { getVisibleModulesForUser, resolveDefaultModuleForUser } from './navigation'
import { moduleCatalog } from '../config/modules'

describe('SIG-Churrinhos PMV domain services', () => {
  it('permite iniciar sesión a todos los usuarios seed con contraseña 123', () => {
    const db = createSeedDatabase()
    const { security } = createApplicationServices(db, fixedClock)

    for (const user of db.users) {
      expect(() => security.login(user.username, '123', '10.0.0.7')).not.toThrow()
      expect(() => security.login(user.username, `${user.username}123`, '10.0.0.7')).toThrow('Usuario o contraseña inválidos.')
    }
  })

  it('enfoca cada rol en su módulo principal al iniciar', () => {
    const db = createSeedDatabase()
    const users = new Map(db.users.map((user) => [user.username, user]))

    expect(resolveDefaultModuleForUser(users.get('admin')!)).toBe('seguridad')
    expect(resolveDefaultModuleForUser(users.get('stock')!)).toBe('stock')
    expect(resolveDefaultModuleForUser(users.get('produccion')!)).toBe('produccion')
    expect(resolveDefaultModuleForUser(users.get('contable')!)).toBe('contabilidad')
  })

  it('permite crear roles nuevos con permisos elegidos', () => {
    const db = createSeedDatabase()
    const { security } = createApplicationServices(db, fixedClock)
    const admin = db.users.find((user) => user.username === 'admin')!

    const role = security.createRole(admin.id, 'Encargado de muestras', 'Gestiona consultas de stock para muestras.', [
      'STK_ITEMS_VER',
      'STK_TRAZABILIDAD_VER',
    ])

    expect(role.name).toBe('Encargado de muestras')
    expect(role.containsPermission('STK_ITEMS_VER')).toBe(true)
    expect(security.listRoles().some((summary) => summary.name === 'Encargado de muestras')).toBe(true)
    expect(security.listRoles().map((summary) => summary.name)).toContain('Encargado de muestras')
  })

  it('configura política de seguridad, sesiones y auditoría filtrable', () => {
    const db = createSeedDatabase()
    const { security } = createApplicationServices(db, fixedClock)
    const admin = db.users.find((user) => user.username === 'admin')!

    security.updateSecurityPolicy(admin.id, {
      minPasswordLength: 3,
      maxFailedAttempts: 2,
      lockMinutes: 10,
      sessionHours: 2,
    })

    const session = security.login('admin', '123', '10.0.0.1')

    expect(session.expiresAt.getTime() - session.startedAt.getTime()).toBe(2 * 60 * 60_000)
    expect(security.getSecurityPolicy().maxFailedAttempts).toBe(2)
    expect(security.listSessions().find((row) => row.id === session.id)).toMatchObject({
      username: 'admin',
      valid: true,
      ipAddress: '10.0.0.1',
    })

    expect(() => security.login('stock', 'mal', '10.0.0.2')).toThrow('Usuario o contraseña inválidos.')
    expect(() => security.login('stock', 'mal', '10.0.0.2')).toThrow('Usuario o contraseña inválidos.')

    expect(db.users.find((user) => user.username === 'stock')?.status).toBe('BLOQUEADO')
    expect(security.listAuditEvents({ action: 'LOGIN', result: 'RECHAZADO' })).toHaveLength(2)
    expect(security.listAuditEvents({ module: 'SEGURIDAD', action: 'ACTUALIZAR_POLITICA' })).toHaveLength(1)
    expect(security.listAuditEvents({ userId: admin.id, result: 'OK' }).every((event) => event.userId === admin.id && event.result === 'OK')).toBe(true)
  })

  it('sincroniza sesiones y auditoría entre pestañas mediante runtime persistido', () => {
    const storage = createMemoryStorage()
    const firstTabDb = createSeedDatabase()
    const firstTab = createApplicationServices(firstTabDb, fixedClock, () => persistSecurityRuntimeState(firstTabDb, storage))

    firstTab.security.login('admin', '123', '10.0.0.1')

    const secondTabDb = createSeedDatabase()
    restoreSecurityRuntimeState(secondTabDb, storage)
    const secondTab = createApplicationServices(secondTabDb, fixedClock, () => persistSecurityRuntimeState(secondTabDb, storage))

    expect(secondTab.security.listSessions().map((session) => session.username)).toContain('admin')
    expect(secondTab.security.listAuditEvents({ action: 'LOGIN', result: 'OK' })).toHaveLength(1)

    secondTab.security.login('stock', '123', '10.0.0.2')
    restoreSecurityRuntimeState(firstTabDb, storage)

    expect(storage.getItem(SECURITY_RUNTIME_STORAGE_KEY)).toContain('"userId":2')
    expect(firstTab.security.listSessions().map((session) => session.username)).toEqual(expect.arrayContaining(['admin', 'stock']))
    expect(firstTab.security.listAuditEvents({ action: 'LOGIN', result: 'OK' })).toHaveLength(2)
  })

  it('permite dar permisos personalizados a un usuario', () => {
    const db = createSeedDatabase()
    const { security } = createApplicationServices(db, fixedClock)
    const admin = db.users.find((user) => user.username === 'admin')!
    const auditor = db.users.find((user) => user.username === 'auditor')!

    expect(auditor.hasPermission('STK_MOVIMIENTOS_REGISTRAR')).toBe(false)
    security.grantUserPermission(admin.id, auditor.id, 'STK_MOVIMIENTOS_REGISTRAR')
    expect(auditor.hasPermission('STK_MOVIMIENTOS_REGISTRAR')).toBe(true)
    expect(security.listUsers().find((user) => user.username === 'auditor')?.directPermissions).toContain('STK_MOVIMIENTOS_REGISTRAR')
  })

  it('muestra Producción a Micaela Stock cuando recibe permisos directos del módulo', () => {
    for (const permission of ['PRD_LOTES_GESTIONAR', 'PRD_RECETAS_GESTIONAR'] as const) {
      const db = createSeedDatabase()
      const { security } = createApplicationServices(db, fixedClock)
      const admin = db.users.find((user) => user.username === 'admin')!
      const micaela = db.users.find((user) => user.username === 'stock')!

      expect(getVisibleModulesForUser(micaela, moduleCatalog).map((module) => module.id)).not.toContain('produccion')
      security.grantUserPermission(admin.id, micaela.id, permission)

      expect(micaela.hasPermission(permission)).toBe(true)
      expect(getVisibleModulesForUser(micaela, moduleCatalog).map((module) => module.id)).toContain('produccion')
    }
  })

  it('aplica roles personalizados al acceso efectivo de Micaela Stock', () => {
    const db = createSeedDatabase()
    const { security } = createApplicationServices(db, fixedClock)
    const admin = db.users.find((user) => user.username === 'admin')!
    const micaela = db.users.find((user) => user.username === 'stock')!
    const role = security.createRole(admin.id, 'Apoyo de producción', 'Puede consultar y gestionar recetas vigentes.', [
      'PRD_RECETAS_GESTIONAR',
    ])

    expect(getVisibleModulesForUser(micaela, moduleCatalog).map((module) => module.id)).not.toContain('produccion')

    security.assignRoleToUser(admin.id, micaela.id, role.id)

    expect(micaela.hasPermission('PRD_RECETAS_GESTIONAR')).toBe(true)
    expect(security.listUsers().find((user) => user.username === 'stock')?.roleAssignments.map((assignedRole) => assignedRole.name)).toContain('Apoyo de producción')
    expect(getVisibleModulesForUser(micaela, moduleCatalog).map((module) => module.id)).toContain('produccion')

    security.revokeRoleFromUser(admin.id, micaela.id, role.id)

    expect(micaela.hasPermission('PRD_RECETAS_GESTIONAR')).toBe(false)
    expect(getVisibleModulesForUser(micaela, moduleCatalog).map((module) => module.id)).not.toContain('produccion')
  })

  it('persiste roles y permisos especiales sobre una nueva carga seed', () => {
    const storage = createMemoryStorage()
    const db = createSeedDatabase()
    const { security } = createApplicationServices(db, fixedClock)
    const admin = db.users.find((user) => user.username === 'admin')!
    const micaela = db.users.find((user) => user.username === 'stock')!
    const role = security.createRole(admin.id, 'Producción temporal', 'Acceso especial persistente.', ['PRD_RECETAS_GESTIONAR'])

    security.assignRoleToUser(admin.id, micaela.id, role.id)
    security.grantUserPermission(admin.id, micaela.id, 'PRD_LOTES_GESTIONAR')
    persistSecurityState(db, storage)

    const reloadedDb = createSeedDatabase()
    restoreSecurityState(reloadedDb, storage)
    const reloadedMicaela = reloadedDb.users.find((user) => user.username === 'stock')!

    expect(storage.getItem(SECURITY_STATE_STORAGE_KEY)).toContain('Producción temporal')
    expect(reloadedMicaela.hasPermission('PRD_RECETAS_GESTIONAR')).toBe(true)
    expect(reloadedMicaela.hasPermission('PRD_LOTES_GESTIONAR')).toBe(true)
    expect(getVisibleModulesForUser(reloadedMicaela, moduleCatalog).map((module) => module.id)).toContain('produccion')
  })

  it('permite quitar permisos personalizados a un usuario', () => {
    const db = createSeedDatabase()
    const { security } = createApplicationServices(db, fixedClock)
    const admin = db.users.find((user) => user.username === 'admin')!
    const auditor = db.users.find((user) => user.username === 'auditor')!

    security.grantUserPermission(admin.id, auditor.id, 'STK_MOVIMIENTOS_REGISTRAR')
    security.revokeUserPermission(admin.id, auditor.id, 'STK_MOVIMIENTOS_REGISTRAR')

    expect(auditor.hasPermission('STK_MOVIMIENTOS_REGISTRAR')).toBe(false)
    expect(security.listUsers().find((user) => user.username === 'auditor')?.directPermissions).not.toContain('STK_MOVIMIENTOS_REGISTRAR')
  })

  it('permite eliminar roles personalizados no asignados', () => {
    const db = createSeedDatabase()
    const { security } = createApplicationServices(db, fixedClock)
    const admin = db.users.find((user) => user.username === 'admin')!

    const role = security.createRole(admin.id, 'Temporal pruebas', 'Rol a eliminar.', ['STK_ITEMS_VER'])
    security.deleteRole(admin.id, role.id)

    expect(security.listRoles().some((summary) => summary.id === role.id)).toBe(false)
  })

  it('resuelve permisos heredados por Composite en roles', () => {
    const db = createSeedDatabase()
    const { security } = createApplicationServices(db, fixedClock)
    const admin = db.users.find((user) => user.username === 'admin')
    const stock = db.users.find((user) => user.username === 'stock')

    expect(admin?.hasPermission('SEG_USUARIOS_GESTIONAR')).toBe(true)
    expect(admin?.hasPermission('PRD_LOTES_GESTIONAR')).toBe(true)
    expect(stock?.hasPermission('SEG_USUARIOS_GESTIONAR')).toBe(false)
    expect(security.listRoles().find((role) => role.name === 'Administrador')?.childRoles).toContain('Responsable de Stock')
  })

  it('bloquea temporalmente tras intentos inválidos y registra auditoría', () => {
    const db = createSeedDatabase()
    const { security } = createApplicationServices(db, fixedClock)

    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(() => security.login('stock@sig.local', 'mal', '10.0.0.9')).toThrow('Usuario o contraseña inválidos.')
    }

    const stock = db.users.find((user) => user.username === 'stock')
    expect(stock?.status).toBe('BLOQUEADO')
    expect(security.listAuditEvents().filter((event) => event.action === 'LOGIN' && event.result === 'RECHAZADO')).toHaveLength(5)
  })

  it('rechaza una salida que dejaría stock negativo sin modificar el saldo', () => {
    const db = createSeedDatabase()
    const { security, stock } = createApplicationServices(db, fixedClock)
    const session = security.login('stock@sig.local', '123', '10.0.0.10')
    const sugarBefore = stock.listInventory().find((item) => item.code === 'MP-002')

    expect(() => stock.registerManualMovement({
      actorId: session.userId,
      itemId: sugarBefore?.id ?? 0,
      direction: 'SALIDA',
      quantity: 999,
      reason: 'Prueba de stock negativo',
    })).toThrow('stock negativo')

    const sugarAfter = stock.listInventory().find((item) => item.code === 'MP-002')
    expect(sugarAfter?.currentStock).toBe(sugarBefore?.currentStock)
  })

  it('expone stock mensual de Churrinhos como vista principal', () => {
    const db = createSeedDatabase()
    const { stock } = createApplicationServices(db, fixedClock)

    const sheets = stock.listMonthlyStockSheets('CHURRINHOS')
    const july = sheets.find((sheet) => sheet.month === 'JULIO')
    const finishedProducts = stock.listInventory().filter((item) => item.kind === 'PRODUCTO_TERMINADO').map((item) => item.name)
    const recipes = stock.listRecipes().map((recipe) => recipe.productName)
    const finishedProductUnits = stock.listInventory().filter((item) => item.kind === 'PRODUCTO_TERMINADO').map((item) => item.unit)

    expect(sheets[0]?.category).toBe('CHURRINHOS')
    expect(july?.rows.map((row) => row.name)).toEqual(finishedProducts)
    expect(recipes).toEqual(finishedProducts)
    expect(finishedProductUnits.every((unit) => unit === 'kg')).toBe(true)
    expect(stock.listRecipes().every((recipe) => recipe.unitCode === 'kg')).toBe(true)
    expect(july?.rows.map((row) => row.name)).toEqual([
      'Churrinho Nutella',
      'Churrinho dulce de leche',
      'Churrinho pistacho',
      'Churrinho solo masa',
      'Churrinho pastelera',
    ])
    expect(july?.totals.stockKg).toBeCloseTo(33.84)
  })

  it('expone materias primas con la misma estructura mensual', () => {
    const db = createSeedDatabase()
    const { stock } = createApplicationServices(db, fixedClock)

    const sheets = stock.listMonthlyStockSheets('MATERIAS_PRIMAS')
    const july = sheets.find((sheet) => sheet.month === 'JULIO')

    expect(july?.rows.map((row) => row.name)).toContain('Harina 0000')
    expect(july?.rows[0]).toHaveProperty('initialStockKg')
    expect(july?.rows[0]).toHaveProperty('producedKg')
    expect(july?.rows[0]).toHaveProperty('giftedKg')
    expect(july?.rows[0]).toHaveProperty('soldKg')
    expect(july?.rows[0]).toHaveProperty('stockKg')
  })

  it('nombra materias primas como ingreso y pérdida en la vista mensual', () => {
    const db = createSeedDatabase()
    const { stock } = createApplicationServices(db, fixedClock)
    const july = stock.listMonthlyStockSheets('MATERIAS_PRIMAS').find((sheet) => sheet.month === 'JULIO')

    expect(july?.rows.find((row) => row.name === 'Harina 0000')?.producedKg).toBe(25)
    expect(july?.rows.find((row) => row.name === 'Harina 0000')?.soldKg).toBe(18.2)
  })

  it('compra una lista de materias primas y actualiza stock mensual', () => {
    const db = createSeedDatabase()
    const { security, stock } = createApplicationServices(db, fixedClock)
    const session = security.login('stock@sig.local', '123', '10.0.0.20')
    const flourBefore = stock.listInventory().find((item) => item.code === 'MP-001')
    const sugarBefore = stock.listInventory().find((item) => item.code === 'MP-002')

    const movements = stock.purchaseRawMaterials({
      actorId: session.userId,
      supplier: 'Distribuidora Norte',
      lines: [
        { itemId: flourBefore?.id ?? 0, quantityKg: 7.5 },
        { itemId: sugarBefore?.id ?? 0, quantityKg: 3 },
      ],
    })

    const flourAfter = stock.listInventory().find((item) => item.code === 'MP-001')
    const sugarAfter = stock.listInventory().find((item) => item.code === 'MP-002')
    const july = stock.listMonthlyStockSheets('MATERIAS_PRIMAS').find((sheet) => sheet.month === 'JULIO')

    expect(movements).toHaveLength(2)
    expect(flourAfter?.currentStock).toBe((flourBefore?.currentStock ?? 0) + 7.5)
    expect(sugarAfter?.currentStock).toBe((sugarBefore?.currentStock ?? 0) + 3)
    expect(july?.rows.find((row) => row.itemCode === 'MP-001')?.producedKg).toBeCloseTo(32.5)
    expect(july?.rows.find((row) => row.itemCode === 'MP-002')?.producedKg).toBeCloseTo(11)
    expect(security.listAuditEvents().some((event) => event.action === 'COMPRAR_MATERIAS_PRIMAS' && event.result === 'OK')).toBe(true)
  })

  it('audita un intento de movimiento sin permiso desde servicio', () => {
    const db = createSeedDatabase()
    const { security, stock } = createApplicationServices(db, fixedClock)
    const session = security.login('produccion@sig.local', '123', '10.0.0.12')
    const flour = stock.listInventory().find((item) => item.code === 'MP-001')

    expect(() => stock.registerManualMovement({
      actorId: session.userId,
      itemId: flour?.id ?? 0,
      direction: 'ENTRADA',
      quantity: 1,
      reason: 'Intento sin permiso',
    })).toThrow('no posee el permiso')

    expect(security.listAuditEvents().some((event) => (
      event.action === 'REGISTRAR_MOVIMIENTO' &&
      event.result === 'RECHAZADO' &&
      event.detail.includes('no posee el permiso')
    ))).toBe(true)
  })

  it('finaliza producción por lote generando consumos e ingreso terminado', () => {
    const db = createSeedDatabase()
    const { security, stock } = createApplicationServices(db, fixedClock)
    const session = security.login('produccion@sig.local', '123', '10.0.0.11')
    const flourBefore = stock.listInventory().find((item) => item.code === 'MP-001')
    const productBefore = stock.listInventory().find((item) => item.code === 'PT-001')

    const batch = stock.finishProductionBatch({
      actorId: session.userId,
      recipeId: 1,
      targetUnits: 12,
      obtainedUnits: 10,
      observations: 'Test de lote válido',
    })

    const flourAfter = stock.listInventory().find((item) => item.code === 'MP-001')
    const productAfter = stock.listInventory().find((item) => item.code === 'PT-001')
    const julyChurrinhos = stock.listMonthlyStockSheets('CHURRINHOS').find((sheet) => sheet.month === 'JULIO')
    const julyRawMaterials = stock.listMonthlyStockSheets('MATERIAS_PRIMAS').find((sheet) => sheet.month === 'JULIO')
    const nutellaRow = julyChurrinhos?.rows.find((row) => row.itemCode === 'PT-001')
    const flourRow = julyRawMaterials?.rows.find((row) => row.itemCode === 'MP-001')

    expect(batch.stateName).toBe('FINALIZADO')
    expect(batch.movementIds).toHaveLength(6)
    expect(flourAfter?.currentStock).toBe((flourBefore?.currentStock ?? 0) - 5)
    expect(productAfter?.currentStock).toBe((productBefore?.currentStock ?? 0) + 10)
    expect(nutellaRow?.producedKg).toBeCloseTo(22)
    expect(nutellaRow?.stockKg).toBeCloseTo(24.2)
    expect(flourRow?.soldKg).toBeCloseTo(23.2)
    expect(flourRow?.stockKg).toBeCloseTo(49.8)
  })
})

function fixedClock() {
  return new Date('2026-07-07T12:00:00-03:00')
}

function createMemoryStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }
}
