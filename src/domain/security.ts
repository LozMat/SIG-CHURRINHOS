import { DomainError } from './errors'

export type PermissionCode =
  | 'CLI_VER'
  | 'CLI_CREAR'
  | 'CLI_EDITAR'
  | 'CLI_INACTIVAR'
  | 'CLI_APROBAR'
  | 'VAR_VER'
  | 'VAR_EDITAR'
  | 'VAR_IMPORTAR'
  | 'VAR_EXPORTAR'
  | 'VAR_RESTAURAR'
  | 'PRD_APROBAR'
  | 'PRD_CONSUMOS'
  | 'CON_CORREGIR'
  | 'SEG_USUARIOS_VER'
  | 'SEG_USUARIOS_GESTIONAR'
  | 'SEG_ROLES_GESTIONAR'
  | 'SEG_AUDITORIA_VER'
  | 'STK_ITEMS_VER'
  | 'STK_ITEMS_GESTIONAR'
  | 'STK_MOVIMIENTOS_REGISTRAR'
  | 'STK_AJUSTES_REGISTRAR'
  | 'STK_TRAZABILIDAD_VER'
  | 'PRD_RECETAS_GESTIONAR'
  | 'PRD_LOTES_GESTIONAR'
  | 'PRD_LOTES_VER'
  | 'CON_MOVIMIENTOS_VER'
  | 'CON_COMPRAS_REGISTRAR'
  | 'CON_VENTAS_REGISTRAR'
  | 'CON_MOVIMIENTOS_REGISTRAR'
  | 'CON_DESCUENTOS_AUTORIZAR'
  | 'CON_BALANCES_GENERAR'
  | 'CON_BALANCES_VER'

export type SecurityModule = 'CLIENTES' | 'VARIABLES' | 'SEGURIDAD' | 'STOCK' | 'PRODUCCION' | 'CONTABILIDAD'
export type UserStatus = 'ACTIVO' | 'INACTIVO' | 'BLOQUEADO'
export type AuditResult = 'OK' | 'RECHAZADO' | 'ERROR'

export abstract class SecurityNode {
  protected constructor(
    public readonly id: number,
    public readonly name: string,
    public readonly description: string,
  ) {}

  abstract containsPermission(code: PermissionCode): boolean
  abstract collectPermissions(): Permission[]
  abstract describe(indent?: number): string[]
}

export class Permission extends SecurityNode {
  constructor(
    id: number,
    public readonly code: PermissionCode,
    name: string,
    public readonly module: SecurityModule,
    description: string,
  ) {
    super(id, name, description)
  }

  containsPermission(code: PermissionCode) {
    return this.code === code
  }

  collectPermissions() {
    return [this]
  }

  describe(indent = 0) {
    return [`${' '.repeat(indent)}- ${this.code}`]
  }
}

export class RoleComposite extends SecurityNode {
  private readonly children: SecurityNode[] = []

  constructor(id: number, name: string, description: string) {
    super(id, name, description)
  }

  add(child: SecurityNode) {
    this.children.push(child)
    return this
  }

  getChildren() {
    return [...this.children]
  }

  containsPermission(code: PermissionCode): boolean {
    return this.children.some((child) => child.containsPermission(code))
  }

  collectPermissions() {
    const unique = new Map<PermissionCode, Permission>()
    this.children.flatMap((child) => child.collectPermissions()).forEach((permission) => unique.set(permission.code, permission))
    return [...unique.values()]
  }

  childRoleNames() {
    return this.children.filter((child) => child instanceof RoleComposite).map((child) => child.name)
  }

  containsRole(roleId: number): boolean {
    return this.children.some((child) => child instanceof RoleComposite && (child.id === roleId || child.containsRole(roleId)))
  }

  describe(indent = 0) {
    return [
      `${' '.repeat(indent)}+ ${this.name}`,
      ...this.children.flatMap((child) => child.describe(indent + 2)),
    ]
  }
}

export interface PasswordHashStrategy {
  hash(rawPassword: string): string
  verify(rawPassword: string, hash: string): boolean
}

export class DemoPasswordHashStrategy implements PasswordHashStrategy {
  hash(rawPassword: string) {
    return `demo:${[...rawPassword].reverse().join('')}`
  }

  verify(rawPassword: string, hash: string) {
    return this.hash(rawPassword) === hash
  }
}

export class User {
  constructor(
    public readonly id: number,
    public name: string,
    public email: string,
    public username: string,
    public readonly passwordHash: string,
    public status: UserStatus,
    public roles: RoleComposite[],
    public directPermissions: Permission[] = [],
    public failedAttempts = 0,
    public lockedUntil: Date | null = null,
    public lastAccessAt: Date | null = null,
  ) {}

  isActive(now: Date) {
    if (this.status === 'INACTIVO') return false
    if (this.lockedUntil && this.lockedUntil > now) return false
    if (this.status === 'BLOQUEADO' && (!this.lockedUntil || this.lockedUntil <= now)) {
      this.status = 'ACTIVO'
      this.lockedUntil = null
      this.failedAttempts = 0
    }
    return this.status === 'ACTIVO'
  }

  verifyPassword(rawPassword: string, strategy: PasswordHashStrategy) {
    return strategy.verify(rawPassword, this.passwordHash)
  }

  registerFailedAttempt(now: Date, limit = 5, lockMinutes = 15) {
    this.failedAttempts += 1
    if (this.failedAttempts >= limit) {
      this.status = 'BLOQUEADO'
      this.lockedUntil = new Date(now.getTime() + lockMinutes * 60_000)
    }
  }

  registerSuccessfulLogin(now: Date) {
    this.failedAttempts = 0
    this.lockedUntil = null
    this.status = 'ACTIVO'
    this.lastAccessAt = now
  }

  hasPermission(code: PermissionCode) {
    return this.accessTree().containsPermission(code)
  }

  accessTree() {
    const root = new RoleComposite(0, `${this.username}: acceso efectivo`, 'Roles asignados y permisos personalizados.')
    this.roles.forEach((role) => root.add(role))
    if (this.directPermissions.length > 0) root.add(this.specialPermissionsRole())
    return root
  }

  specialPermissionsRole() {
    const role = new RoleComposite(-this.id, `${this.username}: permisos especiales`, 'Permisos personalizados asignados al usuario.')
    this.directPermissions.forEach((permission) => role.add(permission))
    return role
  }

  grantDirectPermission(permission: Permission) {
    if (!this.directPermissions.some((current) => current.code === permission.code)) {
      this.directPermissions.push(permission)
    }
  }

  revokeDirectPermission(code: PermissionCode) {
    this.directPermissions = this.directPermissions.filter((permission) => permission.code !== code)
  }

  assignRole(role: RoleComposite) {
    if (!this.roles.some((current) => current.id === role.id)) {
      this.roles.push(role)
    }
  }

  revokeRole(roleId: number) {
    this.roles = this.roles.filter((role) => role.id !== roleId)
  }

  requirePermission(code: PermissionCode) {
    if (!this.hasPermission(code)) {
      throw new DomainError('PERMISO_DENEGADO', `El usuario ${this.username} no posee el permiso ${code}.`)
    }
  }

  clone(rolesById: Map<number, RoleComposite>, permissionsById = new Map<number, Permission>()) {
    return new User(
      this.id,
      this.name,
      this.email,
      this.username,
      this.passwordHash,
      this.status,
      this.roles.map((role) => rolesById.get(role.id) ?? role),
      this.directPermissions.map((permission) => permissionsById.get(permission.id) ?? permission),
      this.failedAttempts,
      this.lockedUntil ? new Date(this.lockedUntil) : null,
      this.lastAccessAt ? new Date(this.lastAccessAt) : null,
    )
  }
}

export class Session {
  constructor(
    public readonly id: number,
    public readonly userId: number,
    public readonly tokenHash: string,
    public readonly startedAt: Date,
    public expiresAt: Date,
    public active: boolean,
    public readonly ipAddress: string,
  ) {}

  isValid(now: Date) {
    return this.active && this.expiresAt > now
  }

  close() {
    this.active = false
  }

  clone() {
    return new Session(
      this.id,
      this.userId,
      this.tokenHash,
      new Date(this.startedAt),
      new Date(this.expiresAt),
      this.active,
      this.ipAddress,
    )
  }
}

export class AuditEvent {
  constructor(
    public readonly id: number,
    public readonly userId: number | null,
    public readonly occurredAt: Date,
    public readonly action: string,
    public readonly module: string,
    public readonly affectedEntity: string,
    public readonly affectedEntityId: number | null,
    public readonly result: AuditResult,
    public readonly detail: string,
    public readonly ipAddress: string,
  ) {}

  clone() {
    return new AuditEvent(
      this.id,
      this.userId,
      new Date(this.occurredAt),
      this.action,
      this.module,
      this.affectedEntity,
      this.affectedEntityId,
      this.result,
      this.detail,
      this.ipAddress,
    )
  }
}
