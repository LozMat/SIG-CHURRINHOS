import { DomainError } from '../domain/errors'
import {
  AuditEvent,
  AuditResult,
  DemoPasswordHashStrategy,
  Permission,
  PasswordHashStrategy,
  PermissionCode,
  RoleComposite,
  Session,
} from '../domain/security'
import {
  InventoriableItem,
  MovementDirection,
  MovementKind,
  MovementParams,
  ProductionBatch,
  StockExistence,
  StockMovement,
  StockMovementFactory,
} from '../domain/stock'
import { InMemoryDatabase, InMemoryUnitOfWork } from './database'
import { normalizeSecurityPolicy, type SecurityPolicy } from './securityPolicy'

export type Clock = () => Date

export type UserListItem = {
  id: number
  name: string
  email: string
  username: string
  status: string
  roles: string[]
  roleAssignments: { id: number; name: string }[]
  directPermissions: PermissionCode[]
  effectivePermissions: PermissionCode[]
  failedAttempts: number
  lockedUntil: Date | null
  lastAccessAt: Date | null
}

export type RoleSummary = {
  id: number
  name: string
  description: string
  childRoles: string[]
  permissionCodes: PermissionCode[]
  tree: string[]
}

export type AuditEventFilters = {
  userId?: number | 'ALL'
  module?: string
  action?: string
  result?: AuditResult | 'ALL'
}

export type SessionRow = {
  id: number
  userId: number
  userName: string
  username: string
  startedAt: Date
  expiresAt: Date
  active: boolean
  valid: boolean
  ipAddress: string
}

export type InventoryRow = {
  id: number
  code: string
  name: string
  kind: string
  unit: string
  currentStock: number
  minimumStock: number
  referenceCost: number
  active: boolean
  status: 'SIN_STOCK' | 'BAJO_MINIMO' | 'ALERTA' | 'NORMAL'
  updatedAt: Date | null
}

export type MovementRow = {
  id: number
  itemCode: string
  itemName: string
  kind: MovementKind
  direction: MovementDirection
  quantity: number
  unitCode: string
  reason: string
  occurredAt: Date
  userName: string
  previousBalance: number | null
  nextBalance: number | null
  originType: string | null
  originId: number | null
}

export type RecipeRow = {
  id: number
  productId: number
  productName: string
  version: number
  expectedYield: number
  unitCode: string
  active: boolean
}

export type ProductionRequirementRow = {
  itemId: number
  itemCode: string
  itemName: string
  requiredQuantity: number
  currentStock: number
  unitCode: string
  available: boolean
}

export type ProductionBatchRow = {
  id: number
  code: string
  productName: string
  targetUnits: number
  obtainedUnits: number
  stateName: string
  responsible: string
  createdAt: Date
  finishedAt: Date | null
  movementCount: number
}

export type RawMaterialPurchaseLine = {
  itemId: number
  quantityKg: number
}

export type MonthlyStockCategory = 'CHURRINHOS' | 'MATERIAS_PRIMAS'

export type MonthlyStockRow = {
  itemCode?: string
  name: string
  color: string
  darkColor?: string
  initialStockKg: number
  producedKg: number
  giftedKg: number
  soldKg: number
  stockKg: number
  observations: string
}

export type MonthlyStockSheet = {
  month: string
  category: MonthlyStockCategory
  rows: MonthlyStockRow[]
  totals: Omit<MonthlyStockRow, 'itemCode' | 'name' | 'color' | 'darkColor' | 'observations'>
}

export class SecurityApplicationService {
  constructor(
    private readonly db: InMemoryDatabase,
    private readonly passwordStrategy: PasswordHashStrategy = new DemoPasswordHashStrategy(),
    private readonly clock: Clock = () => new Date(),
    private readonly onRuntimeChange: () => void = () => undefined,
  ) {}

  login(identifier: string, password: string, ipAddress: string) {
    const now = this.clock()
    const normalizedIdentifier = identifier.trim().toLowerCase()
    const user = this.db.users.find(
      (candidate) =>
        candidate.email.toLowerCase() === normalizedIdentifier ||
        candidate.username.toLowerCase() === normalizedIdentifier,
    )

    if (!user) {
      this.audit(null, 'SEGURIDAD', 'LOGIN', 'RECHAZADO', 'Credenciales inválidas.', 'Usuario', null, ipAddress)
      throw new DomainError('CREDENCIALES_INVALIDAS', 'Usuario o contraseña inválidos.')
    }

    if (!user.isActive(now)) {
      this.audit(user.id, 'SEGURIDAD', 'LOGIN', 'RECHAZADO', 'Usuario bloqueado o inactivo.', 'Usuario', user.id, ipAddress)
      throw new DomainError('USUARIO_NO_HABILITADO', 'La cuenta no se encuentra habilitada.')
    }

    if (password.length < this.db.securityPolicy.minPasswordLength || !user.verifyPassword(password, this.passwordStrategy)) {
      user.registerFailedAttempt(now, this.db.securityPolicy.maxFailedAttempts, this.db.securityPolicy.lockMinutes)
      this.audit(user.id, 'SEGURIDAD', 'LOGIN', 'RECHAZADO', 'Credenciales inválidas.', 'Usuario', user.id, ipAddress)
      throw new DomainError('CREDENCIALES_INVALIDAS', 'Usuario o contraseña inválidos.')
    }

    user.registerSuccessfulLogin(now)
    const session = new Session(
      this.db.nextId('session'),
      user.id,
      this.passwordStrategy.hash(`${user.id}:${now.toISOString()}`),
      now,
      new Date(now.getTime() + this.db.securityPolicy.sessionHours * 60 * 60_000),
      true,
      ipAddress,
    )
    this.db.sessions.push(session)
    this.audit(user.id, 'SEGURIDAD', 'LOGIN', 'OK', 'Inicio de sesión exitoso.', 'Sesion', session.id, ipAddress)
    return session
  }

  logout(sessionId: number) {
    const session = this.db.sessions.find((candidate) => candidate.id === sessionId)
    if (!session) return
    session.close()
    this.audit(session.userId, 'SEGURIDAD', 'LOGOUT', 'OK', 'Cierre de sesión.', 'Sesion', session.id, session.ipAddress)
  }

  getCurrentUser(sessionId: number) {
    const now = this.clock()
    const session = this.db.sessions.find((candidate) => candidate.id === sessionId)
    if (!session || !session.isValid(now)) return null
    return this.db.users.find((user) => user.id === session.userId) ?? null
  }

  requirePermission(userId: number, code: PermissionCode) {
    const user = this.findUser(userId)
    user.requirePermission(code)
    return user
  }

  setUserActive(actorId: number, userId: number, active: boolean) {
    this.requirePermission(actorId, 'SEG_USUARIOS_GESTIONAR')
    const user = this.findUser(userId)
    user.status = active ? 'ACTIVO' : 'INACTIVO'
    if (active) {
      user.failedAttempts = 0
      user.lockedUntil = null
    }
    this.audit(actorId, 'SEGURIDAD', active ? 'ACTIVAR_USUARIO' : 'DESACTIVAR_USUARIO', 'OK', user.email, 'Usuario', user.id)
  }

  createRole(actorId: number, name: string, description: string, permissionCodes: PermissionCode[]) {
    this.requirePermission(actorId, 'SEG_ROLES_GESTIONAR')
    const cleanName = name.trim()
    if (!cleanName) throw new DomainError('ROL_NOMBRE_REQUERIDO', 'El nombre del rol es obligatorio.')
    if (this.db.roles.some((role) => role.name.toLowerCase() === cleanName.toLowerCase())) {
      throw new DomainError('ROL_DUPLICADO', 'Ya existe un rol con ese nombre.')
    }
    const uniqueCodes = [...new Set(permissionCodes)]
    if (uniqueCodes.length === 0) throw new DomainError('ROL_SIN_PERMISOS', 'El rol debe tener al menos un permiso.')

    const role = new RoleComposite(this.nextRoleId(), cleanName, description.trim() || 'Rol personalizado.')
    uniqueCodes.forEach((code) => role.add(this.findPermission(code)))
    this.db.roles.push(role)
    this.audit(actorId, 'SEGURIDAD', 'CREAR_ROL', 'OK', cleanName, 'Rol', role.id)
    return role
  }

  grantUserPermission(actorId: number, userId: number, permissionCode: PermissionCode) {
    this.requirePermission(actorId, 'SEG_USUARIOS_GESTIONAR')
    const user = this.findUser(userId)
    const permission = this.findPermission(permissionCode)
    user.grantDirectPermission(permission)
    this.audit(actorId, 'SEGURIDAD', 'ASIGNAR_PERMISO_DIRECTO', 'OK', `${user.username}: ${permission.code}`, 'Usuario', user.id)
    return user
  }

  revokeUserPermission(actorId: number, userId: number, permissionCode: PermissionCode) {
    this.requirePermission(actorId, 'SEG_USUARIOS_GESTIONAR')
    const user = this.findUser(userId)
    user.revokeDirectPermission(permissionCode)
    this.audit(actorId, 'SEGURIDAD', 'QUITAR_PERMISO_DIRECTO', 'OK', `${user.username}: ${permissionCode}`, 'Usuario', user.id)
    return user
  }

  assignRoleToUser(actorId: number, userId: number, roleId: number) {
    this.requirePermission(actorId, 'SEG_USUARIOS_GESTIONAR')
    const user = this.findUser(userId)
    const role = this.findRole(roleId)
    user.assignRole(role)
    this.audit(actorId, 'SEGURIDAD', 'ASIGNAR_ROL_USUARIO', 'OK', `${user.username}: ${role.name}`, 'Usuario', user.id)
    return user
  }

  revokeRoleFromUser(actorId: number, userId: number, roleId: number) {
    this.requirePermission(actorId, 'SEG_USUARIOS_GESTIONAR')
    const user = this.findUser(userId)
    const role = this.findRole(roleId)
    user.revokeRole(roleId)
    this.audit(actorId, 'SEGURIDAD', 'QUITAR_ROL_USUARIO', 'OK', `${user.username}: ${role.name}`, 'Usuario', user.id)
    return user
  }

  deleteRole(actorId: number, roleId: number) {
    this.requirePermission(actorId, 'SEG_ROLES_GESTIONAR')
    const role = this.findRole(roleId)
    const assignedUsers = this.db.users.filter((user) => user.roles.some((assignedRole) => assignedRole.id === role.id))
    if (assignedUsers.length > 0) {
      throw new DomainError('ROL_ASIGNADO', 'No se puede eliminar un rol asignado a usuarios.')
    }
    const parentRole = this.db.roles.find((candidate) => candidate.id !== role.id && candidate.containsRole(role.id))
    if (parentRole) {
      throw new DomainError('ROL_COMPUESTO', 'No se puede eliminar un rol utilizado dentro de otro rol compuesto.')
    }
    this.db.roles = this.db.roles.filter((candidate) => candidate.id !== role.id)
    this.audit(actorId, 'SEGURIDAD', 'ELIMINAR_ROL', 'OK', role.name, 'Rol', role.id)
  }

  listUsers(): UserListItem[] {
    return this.db.users.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      username: user.username,
      status: user.status,
      roles: user.roles.map((role) => role.name),
      roleAssignments: user.roles.map((role) => ({ id: role.id, name: role.name })),
      directPermissions: user.directPermissions.map((permission) => permission.code),
      effectivePermissions: user.accessTree().collectPermissions().map((permission) => permission.code),
      failedAttempts: user.failedAttempts,
      lockedUntil: user.lockedUntil,
      lastAccessAt: user.lastAccessAt,
    }))
  }

  listRoles(): RoleSummary[] {
    return this.db.roles.map((role) => ({
      id: role.id,
      name: role.name,
      description: role.description,
      childRoles: role.childRoleNames(),
      permissionCodes: role.collectPermissions().map((permission) => permission.code),
      tree: role.describe(),
    }))
  }

  listPermissions() {
    return [...this.db.permissions]
  }

  listAuditEvents(filters: AuditEventFilters = {}) {
    return [...this.db.auditEvents]
      .filter((event) => filters.userId === undefined || filters.userId === 'ALL' || event.userId === filters.userId)
      .filter((event) => !filters.module || event.module === filters.module)
      .filter((event) => !filters.action || event.action === filters.action)
      .filter((event) => filters.result === undefined || filters.result === 'ALL' || event.result === filters.result)
      .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
  }

  listSessions(): SessionRow[] {
    const now = this.clock()
    return [...this.db.sessions]
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
      .map((session) => {
        const user = this.db.users.find((candidate) => candidate.id === session.userId)
        return {
          id: session.id,
          userId: session.userId,
          userName: user?.name ?? 'Usuario eliminado',
          username: user?.username ?? 'sin_usuario',
          startedAt: session.startedAt,
          expiresAt: session.expiresAt,
          active: session.active,
          valid: session.isValid(now),
          ipAddress: session.ipAddress,
        }
      })
  }

  getSecurityPolicy(): SecurityPolicy {
    return { ...this.db.securityPolicy }
  }

  updateSecurityPolicy(actorId: number, policy: Partial<SecurityPolicy>) {
    this.requirePermission(actorId, 'SEG_USUARIOS_GESTIONAR')
    this.db.securityPolicy = normalizeSecurityPolicy({ ...this.db.securityPolicy, ...policy })
    this.audit(actorId, 'SEGURIDAD', 'ACTUALIZAR_POLITICA', 'OK', 'Política de seguridad actualizada.', 'PoliticaSeguridad', null)
    return this.getSecurityPolicy()
  }

  audit(
    userId: number | null,
    module: string,
    action: string,
    result: AuditResult,
    detail: string,
    affectedEntity = 'Sistema',
    affectedEntityId: number | null = null,
    ipAddress = '127.0.0.1',
  ) {
    this.db.auditEvents.push(
      new AuditEvent(this.db.nextId('audit'), userId, this.clock(), action, module, affectedEntity, affectedEntityId, result, detail, ipAddress),
    )
    this.onRuntimeChange()
  }

  private findUser(userId: number) {
    const user = this.db.users.find((candidate) => candidate.id === userId)
    if (!user) throw new DomainError('USUARIO_INEXISTENTE', 'El usuario solicitado no existe.')
    return user
  }

  private findPermission(code: PermissionCode): Permission {
    const permission = this.db.permissions.find((candidate) => candidate.code === code)
    if (!permission) throw new DomainError('PERMISO_INEXISTENTE', 'El permiso solicitado no existe.')
    return permission
  }

  private findRole(roleId: number): RoleComposite {
    const role = this.db.roles.find((candidate) => candidate.id === roleId)
    if (!role) throw new DomainError('ROL_INEXISTENTE', 'El rol solicitado no existe.')
    return role
  }

  private nextRoleId() {
    return Math.max(0, ...this.db.roles.map((role) => role.id)) + 1
  }
}

export class StockApplicationService {
  private readonly factory = new StockMovementFactory()
  private readonly unitOfWork: InMemoryUnitOfWork

  constructor(
    private readonly db: InMemoryDatabase,
    private readonly security: SecurityApplicationService,
    private readonly clock: Clock = () => new Date(),
  ) {
    this.unitOfWork = new InMemoryUnitOfWork(db)
  }

  listInventory(): InventoryRow[] {
    return this.db.items.map((item) => {
      const existence = this.findOrCreateExistence(item)
      return {
        id: item.id,
        code: item.code,
        name: item.name,
        kind: item.kind,
        unit: item.unit.code,
        currentStock: existence.currentStock,
        minimumStock: existence.minimumStock,
        referenceCost: item.referenceCost,
        active: item.active,
        status: this.resolveStockStatus(existence.currentStock, existence.minimumStock),
        updatedAt: existence.updatedAt,
      }
    })
  }

  listMonthlyStockSheets(category: MonthlyStockCategory): MonthlyStockSheet[] {
    if (category === 'CHURRINHOS') {
      return this.listFinishedProductMonthlyStockSheets()
    }

    return monthlyStockSheets
      .filter((sheet) => sheet.category === category)
      .map((sheet) => ({
        ...sheet,
        rows: this.applyMonthlyMovementOverlay(sheet.category, sheet.month, sheet.rows.map((row) => ({ ...row }))),
      }))
      .map((sheet) => ({
        ...sheet,
        totals: sumMonthlyRows(sheet.rows),
      }))
  }

  private listFinishedProductMonthlyStockSheets(): MonthlyStockSheet[] {
    const finishedProducts = this.db.items.filter((item) => item.kind === 'PRODUCTO_TERMINADO' && item.active)
    return finishedProductMonthlyStockSheets.map((sheet) => {
      const rows = finishedProducts.map((product, index) => {
        const values = sheet.valuesByCode[product.code] ?? createEmptyMonthlyStockValues(finishedProductRowColors[index % finishedProductRowColors.length])
        return {
          itemCode: product.code,
          name: product.name,
          ...values,
          observations: values.observations || `${product.code} - producto terminado`,
        }
      })
      const rowsWithMovements = this.applyMonthlyMovementOverlay('CHURRINHOS', sheet.month, rows)
      return {
        month: sheet.month,
        category: 'CHURRINHOS',
        rows: rowsWithMovements,
        totals: sumMonthlyRows(rowsWithMovements),
      }
    })
  }

  private applyMonthlyMovementOverlay(category: MonthlyStockCategory, month: string, rows: MonthlyStockRow[]) {
    const targetMonth = month.toUpperCase()
    const rowsByCode = new Map(rows.flatMap((row) => row.itemCode ? [[row.itemCode, row]] : []))

    this.db.movements
      .filter((movement) => monthName(movement.occurredAt) === targetMonth)
      .forEach((movement) => {
        const item = this.findItem(movement.itemId)
        const row = rowsByCode.get(item.code)
        if (!row) return

        if (category === 'CHURRINHOS' && movement.kind === 'PRODUCCION_INGRESO') {
          row.producedKg = addKg(row.producedKg, movement.quantity)
          row.stockKg = addKg(row.stockKg, movement.quantity)
        }

        if (category === 'MATERIAS_PRIMAS' && (movement.kind === 'PRODUCCION_CONSUMO' || movement.kind === 'MERMA')) {
          row.soldKg = addKg(row.soldKg, movement.quantity)
          row.stockKg = addKg(row.stockKg, -movement.quantity)
        }

        if (category === 'MATERIAS_PRIMAS' && movement.kind === 'ENTRADA_MANUAL') {
          row.producedKg = addKg(row.producedKg, movement.quantity)
          row.stockKg = addKg(row.stockKg, movement.quantity)
        }
      })

    return rows
  }

  listMovements(): MovementRow[] {
    return [...this.db.movements]
      .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
      .map((movement) => {
        const item = this.findItem(movement.itemId)
        const user = this.db.users.find((candidate) => candidate.id === movement.userId)
        return {
          id: movement.id,
          itemCode: item.code,
          itemName: item.name,
          kind: movement.kind,
          direction: movement.direction,
          quantity: movement.quantity,
          unitCode: movement.unitCode,
          reason: movement.reason,
          occurredAt: movement.occurredAt,
          userName: user?.name ?? 'Sistema',
          previousBalance: movement.previousBalance,
          nextBalance: movement.nextBalance,
          originType: movement.originType,
          originId: movement.originId,
        }
      })
  }

  listRecipes(): RecipeRow[] {
    return this.db.recipes.map((recipe) => {
      const product = this.findItem(recipe.productId)
      return {
        id: recipe.id,
        productId: recipe.productId,
        productName: product.name,
        version: recipe.version,
        expectedYield: recipe.expectedYield,
        unitCode: recipe.unitCode,
        active: recipe.active,
      }
    })
  }

  listProductionBatches(): ProductionBatchRow[] {
    return [...this.db.productions]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((batch) => ({
        id: batch.id,
        code: batch.code,
        productName: this.findItem(batch.productId).name,
        targetUnits: batch.targetUnits,
        obtainedUnits: batch.obtainedUnits,
        stateName: batch.stateName,
        responsible: this.db.users.find((user) => user.id === batch.responsibleUserId)?.name ?? 'Sistema',
        createdAt: batch.createdAt,
        finishedAt: batch.finishedAt,
        movementCount: batch.movementIds.length,
      }))
  }

  previewProduction(recipeId: number, targetUnits: number): ProductionRequirementRow[] {
    const recipe = this.findRecipe(recipeId)
    return recipe.calculateFor(targetUnits).map((requirement) => {
      const item = this.findItem(requirement.itemId)
      const existence = this.findOrCreateExistence(item)
      return {
        itemId: item.id,
        itemCode: item.code,
        itemName: item.name,
        requiredQuantity: requirement.quantity,
        currentStock: existence.currentStock,
        unitCode: requirement.unitCode,
        available: existence.currentStock >= requirement.quantity,
      }
    })
  }

  registerManualMovement(input: {
    actorId: number
    itemId: number
    direction: MovementDirection
    quantity: number
    reason: string
  }) {
    let item: InventoriableItem | null = null

    try {
      this.security.requirePermission(input.actorId, 'STK_MOVIMIENTOS_REGISTRAR')
      item = this.findItem(input.itemId)
      const selectedItem = item
      const movement = this.unitOfWork.run(() => {
        const params = this.baseMovementParams(input.actorId, selectedItem, input.quantity, input.reason)
        const created =
          input.direction === 'ENTRADA'
            ? this.factory.createManualEntry(params)
            : this.factory.createManualExit(params)
        return this.recordMovement(created)
      })
      this.security.audit(input.actorId, 'STOCK', 'REGISTRAR_MOVIMIENTO', 'OK', input.reason, 'MovimientoStock', movement.id)
      return movement
    } catch (error) {
      this.security.audit(
        input.actorId,
        'STOCK',
        'REGISTRAR_MOVIMIENTO',
        error instanceof DomainError && error.code === 'PERMISO_DENEGADO' ? 'RECHAZADO' : 'ERROR',
        this.errorMessage(error),
        item ? 'ItemInventariable' : 'Sistema',
        item?.id ?? null,
      )
      throw error
    }
  }

  purchaseRawMaterials(input: {
    actorId: number
    supplier: string
    lines: RawMaterialPurchaseLine[]
  }) {
    this.security.requirePermission(input.actorId, 'STK_MOVIMIENTOS_REGISTRAR')
    const supplier = input.supplier.trim() || 'Proveedor no informado'
    if (input.lines.length === 0) {
      throw new DomainError('COMPRA_SIN_DETALLE', 'La compra debe incluir al menos una materia prima.')
    }

    try {
      const movements = this.unitOfWork.run(() => input.lines.map((line) => {
        const item = this.findItem(line.itemId)
        if (item.kind !== 'MATERIA_PRIMA') {
          throw new DomainError('ITEM_NO_COMPRABLE', 'La compra solo puede incluir materias primas.')
        }
        const movement = this.factory.createManualEntry({
          ...this.baseMovementParams(input.actorId, item, line.quantityKg, `Compra a ${supplier}`),
          originType: 'Compra',
        })
        return this.recordMovement(movement)
      }))

      this.security.audit(input.actorId, 'STOCK', 'COMPRAR_MATERIAS_PRIMAS', 'OK', `${supplier}: ${movements.length} items`, 'MovimientoStock', movements[0]?.id ?? null)
      return movements
    } catch (error) {
      this.security.audit(input.actorId, 'STOCK', 'COMPRAR_MATERIAS_PRIMAS', 'ERROR', this.errorMessage(error), 'Sistema', null)
      throw error
    }
  }

  finishProductionBatch(input: {
    actorId: number
    recipeId: number
    targetUnits: number
    obtainedUnits: number
    waste?: { itemId: number; quantity: number; reason: string }
    observations?: string
  }) {
    this.security.requirePermission(input.actorId, 'PRD_LOTES_GESTIONAR')
    const recipe = this.findRecipe(input.recipeId)
    const product = this.findItem(recipe.productId)
    const now = this.clock()

    try {
      const batch = this.unitOfWork.run(() => {
        const production = new ProductionBatch(
          this.db.nextId('production'),
          `LOT-${now.getFullYear()}-${String(this.db.productions.length + 1).padStart(3, '0')}`,
          product.id,
          recipe.id,
          input.targetUnits,
          0,
          input.actorId,
          now,
          null,
          'BORRADOR',
          [],
          input.observations ?? '',
        )

        production.transitionTo('VALIDANDO_STOCK')
        const requirements = this.previewProduction(recipe.id, input.targetUnits)
        const missing = requirements.filter((requirement) => !requirement.available)
        if (missing.length > 0) {
          production.transitionTo('RECHAZADO')
          throw new DomainError(
            'STOCK_INSUFICIENTE',
            `Faltan insumos: ${missing.map((row) => `${row.itemName} (${row.requiredQuantity - row.currentStock} ${row.unitCode})`).join(', ')}.`,
          )
        }

        production.transitionTo('CONFIRMADO')
        production.transitionTo('EN_PRODUCCION')

        const movementIds = requirements.map((requirement) => {
          const movement = this.factory.createProductionConsumption({
            id: this.db.nextId('movement'),
            itemId: requirement.itemId,
            userId: input.actorId,
            occurredAt: now,
            quantity: requirement.requiredQuantity,
            unitCode: requirement.unitCode,
            reason: `Consumo lote ${production.code}`,
            originId: production.id,
          })
          return this.recordMovement(movement).id
        })

        if (input.waste && input.waste.quantity > 0) {
          const wasteItem = this.findItem(input.waste.itemId)
          const wasteMovement = this.factory.createWaste({
            id: this.db.nextId('movement'),
            itemId: wasteItem.id,
            userId: input.actorId,
            occurredAt: now,
            quantity: input.waste.quantity,
            unitCode: wasteItem.unit.code,
            reason: input.waste.reason,
            originId: production.id,
          })
          movementIds.push(this.recordMovement(wasteMovement).id)
          production.transitionTo('CON_MERMA')
        }

        const outputMovement = this.factory.createProductionOutput({
          id: this.db.nextId('movement'),
          itemId: product.id,
          userId: input.actorId,
          occurredAt: now,
          quantity: input.obtainedUnits,
          unitCode: product.unit.code,
          reason: `Ingreso producto terminado ${production.code}`,
          originId: production.id,
        })
        movementIds.push(this.recordMovement(outputMovement).id)
        production.finish(input.obtainedUnits, movementIds, now)
        this.db.productions.push(production)
        return production
      })

      this.security.audit(input.actorId, 'PRODUCCION', 'FINALIZAR_LOTE', 'OK', batch.code, 'Produccion', batch.id)
      return batch
    } catch (error) {
      this.security.audit(input.actorId, 'PRODUCCION', 'FINALIZAR_LOTE', 'ERROR', this.errorMessage(error), 'Receta', recipe.id)
      throw error
    }
  }

  private recordMovement(movement: StockMovement) {
    const item = this.findItem(movement.itemId)
    const existence = this.findOrCreateExistence(item)
    const previous = existence.currentStock
    existence.apply(movement, movement.occurredAt)
    movement.withBalances(previous, existence.currentStock)
    this.db.movements.push(movement)
    return movement
  }

  private baseMovementParams(userId: number, item: InventoriableItem, quantity: number, reason: string): MovementParams {
    return {
      id: this.db.nextId('movement'),
      itemId: item.id,
      userId,
      occurredAt: this.clock(),
      quantity,
      unitCode: item.unit.code,
      reason,
    }
  }

  private findItem(itemId: number) {
    const item = this.db.items.find((candidate) => candidate.id === itemId)
    if (!item) throw new DomainError('ITEM_INEXISTENTE', 'El item inventariable no existe.')
    return item
  }

  private findRecipe(recipeId: number) {
    const recipe = this.db.recipes.find((candidate) => candidate.id === recipeId)
    if (!recipe) throw new DomainError('RECETA_INEXISTENTE', 'La receta solicitada no existe.')
    return recipe
  }

  private findOrCreateExistence(item: InventoriableItem): StockExistence {
    let existence = this.db.existences.find((candidate) => candidate.itemId === item.id)
    if (!existence) {
      existence = new StockExistence(this.db.nextId('existence'), item.id, 0, item.minimumStock, this.clock())
      this.db.existences.push(existence)
    }
    return existence
  }

  private resolveStockStatus(currentStock: number, minimumStock: number): InventoryRow['status'] {
    if (currentStock <= 0) return 'SIN_STOCK'
    if (currentStock < minimumStock) return 'BAJO_MINIMO'
    if (currentStock <= minimumStock * 1.5) return 'ALERTA'
    return 'NORMAL'
  }

  private errorMessage(error: unknown) {
    return error instanceof Error ? error.message : 'Error desconocido.'
  }
}

export function createApplicationServices(db: InMemoryDatabase, clock: Clock = () => new Date(), onRuntimeChange?: () => void) {
  const security = new SecurityApplicationService(db, new DemoPasswordHashStrategy(), clock, onRuntimeChange)
  const stock = new StockApplicationService(db, security, clock)
  return { security, stock }
}

type MonthlyStockValues = Omit<MonthlyStockRow, 'name'>

type FinishedProductMonthlyStockSheet = {
  month: string
  valuesByCode: Record<string, MonthlyStockValues>
}

const finishedProductRowColors = [
  { color: '#c99b70', darkColor: '#765336' },
  { color: '#e5d36a', darkColor: '#75662a' },
  { color: '#a8dcca', darkColor: '#35645c' },
  { color: '#ddd6b5', darkColor: '#6b6447' },
  { color: '#d46f82', darkColor: '#7b3d4b' },
]

const finishedProductMonthlyStockSheets: FinishedProductMonthlyStockSheet[] = [
  {
    month: 'JULIO',
    valuesByCode: {
      'PT-001': { color: '#c99b70', darkColor: '#765336', initialStockKg: 3.6, producedKg: 12, giftedKg: 0, soldKg: 1.4, stockKg: 14.2, observations: 'Receta Nutella v1.' },
      'PT-002': { color: '#e5d36a', darkColor: '#75662a', initialStockKg: 6.7, producedKg: 0, giftedKg: 0, soldKg: 3.4, stockKg: 3.3, observations: 'Receta dulce de leche v1.' },
      'PT-003': { color: '#a8dcca', darkColor: '#35645c', initialStockKg: 5.32, producedKg: 0, giftedKg: 0, soldKg: 1.65, stockKg: 3.67, observations: 'Receta pistacho v1.' },
      'PT-004': { color: '#ddd6b5', darkColor: '#6b6447', initialStockKg: 11.1, producedKg: 0, giftedKg: 0, soldKg: 4.4, stockKg: 6.7, observations: 'Receta solo masa v1.' },
      'PT-005': { color: '#d46f82', darkColor: '#7b3d4b', initialStockKg: 9.62, producedKg: 0, giftedKg: 0, soldKg: 3.65, stockKg: 5.97, observations: 'Receta pastelera v1.' },
    },
  },
  {
    month: 'JUNIO',
    valuesByCode: {
      'PT-001': { color: '#c99b70', darkColor: '#765336', initialStockKg: 9.88, producedKg: 14.52, giftedKg: 0, soldKg: 20.8, stockKg: 3.6, observations: 'Cierre usado como stock inicial de julio.' },
      'PT-002': { color: '#e5d36a', darkColor: '#75662a', initialStockKg: 11.2, producedKg: 18.8, giftedKg: 0, soldKg: 23.3, stockKg: 6.7, observations: 'Cierre usado como stock inicial de julio.' },
      'PT-003': { color: '#a8dcca', darkColor: '#35645c', initialStockKg: 6.32, producedKg: 11.8, giftedKg: 0, soldKg: 12.8, stockKg: 5.32, observations: 'Cierre usado como stock inicial de julio.' },
      'PT-004': { color: '#ddd6b5', darkColor: '#6b6447', initialStockKg: 8.6, producedKg: 9.2, giftedKg: 0, soldKg: 6.7, stockKg: 11.1, observations: 'Cierre usado como stock inicial de julio.' },
      'PT-005': { color: '#d46f82', darkColor: '#7b3d4b', initialStockKg: 5.5, producedKg: 8.1, giftedKg: 0, soldKg: 3.98, stockKg: 9.62, observations: 'Cierre usado como stock inicial de julio.' },
    },
  },
]

const monthlyStockSheets: MonthlyStockSheet[] = [
  {
    month: 'JULIO',
    category: 'MATERIAS_PRIMAS',
    rows: [
      { itemCode: 'MP-001', name: 'Harina 0000', color: '#ddd6b5', darkColor: '#5b5540', initialStockKg: 48, producedKg: 25, giftedKg: 0, soldKg: 18.2, stockKg: 54.8, observations: 'Consumo por producción y ajuste.' },
      { itemCode: 'MP-002', name: 'Azúcar común', color: '#e5d36a', darkColor: '#665a2e', initialStockKg: 12, producedKg: 8, giftedKg: 0, soldKg: 6.7, stockKg: 13.3, observations: '' },
      { itemCode: 'MP-003', name: 'Aceite girasol', color: '#a8dcca', darkColor: '#38615e', initialStockKg: 30, producedKg: 10, giftedKg: 0, soldKg: 8.4, stockKg: 31.6, observations: '' },
      { itemCode: 'MP-004', name: 'Huevos', color: '#d46f82', darkColor: '#733947', initialStockKg: 5, producedKg: 3, giftedKg: 0, soldKg: 2.2, stockKg: 5.8, observations: 'Medido en kg equivalentes.' },
      { itemCode: 'MP-005', name: 'Dulce de leche repostero', color: '#c99b70', darkColor: '#684a31', initialStockKg: 8, producedKg: 5, giftedKg: 0, soldKg: 4.5, stockKg: 8.5, observations: '' },
    ],
    totals: { initialStockKg: 103, producedKg: 51, giftedKg: 0, soldKg: 40, stockKg: 114 },
  },
  {
    month: 'JUNIO',
    category: 'MATERIAS_PRIMAS',
    rows: [
      { itemCode: 'MP-001', name: 'Harina 0000', color: '#ddd6b5', darkColor: '#5b5540', initialStockKg: 42, producedKg: 30, giftedKg: 0, soldKg: 24, stockKg: 48, observations: '' },
      { itemCode: 'MP-002', name: 'Azúcar común', color: '#e5d36a', darkColor: '#665a2e', initialStockKg: 10, producedKg: 9, giftedKg: 0, soldKg: 7, stockKg: 12, observations: '' },
      { itemCode: 'MP-003', name: 'Aceite girasol', color: '#a8dcca', darkColor: '#38615e', initialStockKg: 24, producedKg: 15, giftedKg: 0, soldKg: 9, stockKg: 30, observations: '' },
      { itemCode: 'MP-004', name: 'Huevos', color: '#d46f82', darkColor: '#733947', initialStockKg: 6, producedKg: 2, giftedKg: 0, soldKg: 3, stockKg: 5, observations: '' },
      { itemCode: 'MP-005', name: 'Dulce de leche repostero', color: '#c99b70', darkColor: '#684a31', initialStockKg: 9, producedKg: 4, giftedKg: 0, soldKg: 5, stockKg: 8, observations: '' },
    ],
    totals: { initialStockKg: 91, producedKg: 60, giftedKg: 0, soldKg: 48, stockKg: 103 },
  },
]

function createEmptyMonthlyStockValues(colors: { color: string; darkColor: string }): MonthlyStockValues {
  return {
    ...colors,
    initialStockKg: 0,
    producedKg: 0,
    giftedKg: 0,
    soldKg: 0,
    stockKg: 0,
    observations: '',
  }
}

function sumMonthlyRows(rows: MonthlyStockRow[]): MonthlyStockSheet['totals'] {
  return rows.reduce(
    (totals, row) => ({
      initialStockKg: Number((totals.initialStockKg + row.initialStockKg).toFixed(3)),
      producedKg: Number((totals.producedKg + row.producedKg).toFixed(3)),
      giftedKg: Number((totals.giftedKg + row.giftedKg).toFixed(3)),
      soldKg: Number((totals.soldKg + row.soldKg).toFixed(3)),
      stockKg: Number((totals.stockKg + row.stockKg).toFixed(3)),
    }),
    { initialStockKg: 0, producedKg: 0, giftedKg: 0, soldKg: 0, stockKg: 0 },
  )
}

function addKg(current: number, delta: number) {
  return Number((current + delta).toFixed(3))
}

function monthName(date: Date) {
  return [
    'ENERO',
    'FEBRERO',
    'MARZO',
    'ABRIL',
    'MAYO',
    'JUNIO',
    'JULIO',
    'AGOSTO',
    'SEPTIEMBRE',
    'OCTUBRE',
    'NOVIEMBRE',
    'DICIEMBRE',
  ][date.getMonth()]
}
