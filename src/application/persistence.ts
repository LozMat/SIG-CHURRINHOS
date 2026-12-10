import type { InMemoryDatabase } from './database'
import { AuditEvent, RoleComposite, Session } from '../domain/security'
import type { AuditResult, PermissionCode } from '../domain/security'
import { defaultSecurityPolicy, normalizeSecurityPolicy, type SecurityPolicy } from './securityPolicy'

export const SECURITY_STATE_STORAGE_KEY = 'sig-churrinhos-security-state-v1'
export const SECURITY_RUNTIME_STORAGE_KEY = 'sig-churrinhos-security-runtime-v1'

type StoragePort = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

type PersistedRole = {
  id: number
  name: string
  description: string
  permissionCodes: PermissionCode[]
}

type PersistedUserAccess = {
  id: number
  roleIds: number[]
  directPermissionCodes: PermissionCode[]
}

type PersistedSecurityState = {
  version: 1
  customRoles: PersistedRole[]
  userAccess: PersistedUserAccess[]
  policy?: SecurityPolicy
}

type PersistedSession = {
  id: number
  userId: number
  tokenHash: string
  startedAt: string
  expiresAt: string
  active: boolean
  ipAddress: string
}

type PersistedAuditEvent = {
  id: number
  userId: number | null
  occurredAt: string
  action: string
  module: string
  affectedEntity: string
  affectedEntityId: number | null
  result: AuditResult
  detail: string
  ipAddress: string
}

type PersistedSecurityRuntimeState = {
  version: 1
  sessions: PersistedSession[]
  auditEvents: PersistedAuditEvent[]
}

const builtInRoleIds = new Set([1, 2, 3, 4, 5])

export function restoreSecurityState(db: InMemoryDatabase, storage = browserStorage()) {
  if (!storage) return false
  const rawState = storage.getItem(SECURITY_STATE_STORAGE_KEY)
  if (!rawState) return false

  try {
    applySecurityState(db, JSON.parse(rawState) as PersistedSecurityState)
    return true
  } catch {
    storage.removeItem(SECURITY_STATE_STORAGE_KEY)
    return false
  }
}

export function persistSecurityState(db: InMemoryDatabase, storage = browserStorage()) {
  if (!storage) return
  storage.setItem(SECURITY_STATE_STORAGE_KEY, JSON.stringify(captureSecurityState(db)))
}

export function clearPersistedSecurityState(storage = browserStorage()) {
  storage?.removeItem(SECURITY_STATE_STORAGE_KEY)
  storage?.removeItem(SECURITY_RUNTIME_STORAGE_KEY)
}

export function restoreSecurityRuntimeState(db: InMemoryDatabase, storage = browserStorage()) {
  if (!storage) return false
  const rawState = storage.getItem(SECURITY_RUNTIME_STORAGE_KEY)
  if (!rawState) return false

  try {
    applySecurityRuntimeState(db, JSON.parse(rawState) as PersistedSecurityRuntimeState)
    return true
  } catch {
    storage.removeItem(SECURITY_RUNTIME_STORAGE_KEY)
    return false
  }
}

export function persistSecurityRuntimeState(db: InMemoryDatabase, storage = browserStorage()) {
  if (!storage) return
  storage.setItem(SECURITY_RUNTIME_STORAGE_KEY, JSON.stringify(mergeRuntimeState(readRuntimeState(storage), captureSecurityRuntimeState(db))))
}

export function captureSecurityState(db: InMemoryDatabase): PersistedSecurityState {
  return {
    version: 1,
    customRoles: db.roles
      .filter((role) => !builtInRoleIds.has(role.id))
      .map((role) => ({
        id: role.id,
        name: role.name,
        description: role.description,
        permissionCodes: role.collectPermissions().map((permission) => permission.code),
      })),
    userAccess: db.users.map((user) => ({
      id: user.id,
      roleIds: user.roles.map((role) => role.id),
      directPermissionCodes: user.directPermissions.map((permission) => permission.code),
    })),
    policy: { ...db.securityPolicy },
  }
}

export function applySecurityState(db: InMemoryDatabase, state: PersistedSecurityState) {
  if (state.version !== 1) throw new Error('Versión de persistencia inválida.')

  const permissionsByCode = new Map(db.permissions.map((permission) => [permission.code, permission]))
  db.securityPolicy = normalizeSecurityPolicy(state.policy ?? defaultSecurityPolicy)

  for (const persistedRole of state.customRoles) {
    if (db.roles.some((role) => role.id === persistedRole.id)) continue
    const role = new RoleComposite(persistedRole.id, persistedRole.name, persistedRole.description)
    persistedRole.permissionCodes.forEach((code) => {
      const permission = permissionsByCode.get(code)
      if (permission) role.add(permission)
    })
    db.roles.push(role)
  }

  const rolesById = new Map(db.roles.map((role) => [role.id, role]))

  state.userAccess.forEach((persistedUser) => {
    const user = db.users.find((candidate) => candidate.id === persistedUser.id)
    if (!user) return
    user.roles = persistedUser.roleIds.flatMap((roleId) => {
      const role = rolesById.get(roleId)
      return role ? [role] : []
    })
    user.directPermissions = persistedUser.directPermissionCodes.flatMap((code) => {
      const permission = permissionsByCode.get(code)
      return permission ? [permission] : []
    })
  })
}

export function captureSecurityRuntimeState(db: InMemoryDatabase): PersistedSecurityRuntimeState {
  return {
    version: 1,
    sessions: db.sessions.map((session) => ({
      id: session.id,
      userId: session.userId,
      tokenHash: session.tokenHash,
      startedAt: session.startedAt.toISOString(),
      expiresAt: session.expiresAt.toISOString(),
      active: session.active,
      ipAddress: session.ipAddress,
    })),
    auditEvents: db.auditEvents.map((event) => ({
      id: event.id,
      userId: event.userId,
      occurredAt: event.occurredAt.toISOString(),
      action: event.action,
      module: event.module,
      affectedEntity: event.affectedEntity,
      affectedEntityId: event.affectedEntityId,
      result: event.result,
      detail: event.detail,
      ipAddress: event.ipAddress,
    })),
  }
}

export function applySecurityRuntimeState(db: InMemoryDatabase, state: PersistedSecurityRuntimeState) {
  if (state.version !== 1) throw new Error('Versión de runtime inválida.')

  db.sessions = state.sessions.map((session) => new Session(
    session.id,
    session.userId,
    session.tokenHash,
    new Date(session.startedAt),
    new Date(session.expiresAt),
    session.active,
    session.ipAddress,
  ))
  db.auditEvents = state.auditEvents.map((event) => new AuditEvent(
    event.id,
    event.userId,
    new Date(event.occurredAt),
    event.action,
    event.module,
    event.affectedEntity,
    event.affectedEntityId,
    event.result,
    event.detail,
    event.ipAddress,
  ))
  db.ensureNextId('session', Math.max(0, ...db.sessions.map((session) => session.id)) + 1)
  db.ensureNextId('audit', Math.max(0, ...db.auditEvents.map((event) => event.id)) + 1)
}

function readRuntimeState(storage: StoragePort): PersistedSecurityRuntimeState {
  const rawState = storage.getItem(SECURITY_RUNTIME_STORAGE_KEY)
  if (!rawState) return emptyRuntimeState()
  try {
    const state = JSON.parse(rawState) as PersistedSecurityRuntimeState
    return state.version === 1 ? state : emptyRuntimeState()
  } catch {
    return emptyRuntimeState()
  }
}

function mergeRuntimeState(
  existing: PersistedSecurityRuntimeState,
  current: PersistedSecurityRuntimeState,
): PersistedSecurityRuntimeState {
  return {
    version: 1,
    sessions: mergeById(existing.sessions, current.sessions).sort((a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime()),
    auditEvents: mergeById(existing.auditEvents, current.auditEvents).sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()),
  }
}

function mergeById<T extends { id: number }>(left: T[], right: T[]) {
  const merged = new Map<number, T>()
  left.forEach((item) => merged.set(item.id, item))
  right.forEach((item) => merged.set(item.id, item))
  return [...merged.values()]
}

function emptyRuntimeState(): PersistedSecurityRuntimeState {
  return {
    version: 1,
    sessions: [],
    auditEvents: [],
  }
}

function browserStorage(): StoragePort | null {
  if (typeof window === 'undefined') return null
  return window.localStorage
}
