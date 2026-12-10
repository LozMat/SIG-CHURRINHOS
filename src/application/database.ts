import { AuditEvent, Permission, RoleComposite, Session, User } from '../domain/security'
import {
  InventoriableItem,
  ProductionBatch,
  RecipeVersion,
  StockExistence,
  StockMovement,
  UnitOfMeasure,
} from '../domain/stock'
import { defaultSecurityPolicy, type SecurityPolicy } from './securityPolicy'

export type SequenceName =
  | 'session'
  | 'audit'
  | 'movement'
  | 'existence'
  | 'production'

type DatabaseSnapshot = {
  users: User[]
  sessions: Session[]
  auditEvents: AuditEvent[]
  units: UnitOfMeasure[]
  items: InventoriableItem[]
  existences: StockExistence[]
  movements: StockMovement[]
  recipes: RecipeVersion[]
  productions: ProductionBatch[]
  securityPolicy: SecurityPolicy
  sequences: Record<SequenceName, number>
}

export class InMemoryDatabase {
  permissions: Permission[] = []
  roles: RoleComposite[] = []
  users: User[] = []
  sessions: Session[] = []
  auditEvents: AuditEvent[] = []
  units: UnitOfMeasure[] = []
  items: InventoriableItem[] = []
  existences: StockExistence[] = []
  movements: StockMovement[] = []
  recipes: RecipeVersion[] = []
  productions: ProductionBatch[] = []
  securityPolicy: SecurityPolicy = { ...defaultSecurityPolicy }

  private sequences: Record<SequenceName, number> = {
    session: 1,
    audit: 1,
    movement: 1,
    existence: 1,
    production: 1,
  }

  nextId(sequence: SequenceName) {
    const id = this.sequences[sequence]
    this.sequences[sequence] += 1
    return id
  }

  ensureNextId(sequence: SequenceName, nextId: number) {
    this.sequences[sequence] = Math.max(this.sequences[sequence], nextId)
  }

  snapshot(): DatabaseSnapshot {
    const rolesById = new Map(this.roles.map((role) => [role.id, role]))
    const permissionsById = new Map(this.permissions.map((permission) => [permission.id, permission]))
    const unitsByCode = new Map(this.units.map((unit) => [unit.code, unit.clone()]))

    return {
      users: this.users.map((user) => user.clone(rolesById, permissionsById)),
      sessions: this.sessions.map((session) => session.clone()),
      auditEvents: this.auditEvents.map((event) => event.clone()),
      units: [...unitsByCode.values()],
      items: this.items.map((item) => item.clone(unitsByCode.get(item.unit.code) ?? item.unit.clone())),
      existences: this.existences.map((existence) => existence.clone()),
      movements: this.movements.map((movement) => movement.clone()),
      recipes: this.recipes.map((recipe) => recipe.clone()),
      productions: this.productions.map((production) => production.clone()),
      securityPolicy: { ...this.securityPolicy },
      sequences: { ...this.sequences },
    }
  }

  restore(snapshot: DatabaseSnapshot) {
    this.users = snapshot.users
    this.sessions = snapshot.sessions
    this.auditEvents = snapshot.auditEvents
    this.units = snapshot.units
    this.items = snapshot.items
    this.existences = snapshot.existences
    this.movements = snapshot.movements
    this.recipes = snapshot.recipes
    this.productions = snapshot.productions
    this.securityPolicy = { ...snapshot.securityPolicy }
    this.sequences = { ...snapshot.sequences }
  }
}

export class InMemoryUnitOfWork {
  constructor(private readonly db: InMemoryDatabase) {}

  run<T>(work: () => T): T {
    const snapshot = this.db.snapshot()
    try {
      return work()
    } catch (error) {
      this.db.restore(snapshot)
      throw error
    }
  }
}
