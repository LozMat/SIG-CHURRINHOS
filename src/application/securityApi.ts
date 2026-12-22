import { api, sendJson } from '../lib/api'
import { Permission, RoleComposite, User, type AuditEvent, type PermissionCode, type UserStatus } from '../domain/security'
import type { SecurityPolicy } from './securityPolicy'
import type { RoleSummary, SessionRow, UserListItem } from './services'

type NullableDate = string | null

type SerializedUser = Omit<UserListItem, 'lastAccessAt' | 'lockedUntil'> & {
  lastAccessAt: NullableDate
  lockedUntil: NullableDate
  mustChangePassword?: boolean
  emailVerifiedAt?: NullableDate
}

export type SecurityUser = UserListItem & { mustChangePassword?: boolean; emailVerifiedAt?: Date | null }
export type SecurityRole = RoleSummary & { childRoleIds?: number[]; directPermissionCodes?: PermissionCode[] }
export type AuditIdentity = Pick<UserListItem, 'id' | 'name' | 'username'>
export type SecuritySession = SessionRow & { closedAt?: Date | null }
export type SecurityAuditEvent = Omit<AuditEvent, 'clone'> & { view?: string | null; sessionId?: string | null; correlationId: string; userName?: string | null }
export type AuditQuery = Partial<Record<'upperId' | 'sessionId' | 'text' | 'correlationId' | 'eventId' | 'userId' | 'module' | 'action' | 'entity' | 'entityId' | 'result' | 'from' | 'until', string>>
const authLinkModes = ['verify-email', 'accept-invitation', 'reset-password', 'reset-admin-password'] as const
export type AuthLink = { mode: (typeof authLinkModes)[number]; token: string }

export type AccountIdentity = { name: string; email: string; username: string }
export type PasswordInput = { password: string; passwordConfirmation: string }
export type RoleInput = { name: string; description: string; permissionCodes: PermissionCode[]; childRoleIds: number[] }
export type UpdateUserAccessInput = {
  userId: number
  roleIds: number[]
  permissionCodes: PermissionCode[]
  expectedRoleIds: number[]
  expectedPermissionCodes: PermissionCode[]
}

type SerializedAuditEvent = Omit<SecurityAuditEvent, 'occurredAt'> & { occurredAt: string }

type SerializedSession = Omit<SessionRow, 'startedAt' | 'expiresAt'> & { startedAt: string; expiresAt: string; closedAt?: NullableDate }

type SerializedSecurityOverview = {
  users: SerializedUser[]
  roles: SecurityRole[]
  permissions: Omit<Permission, 'collectPermissions' | 'containsPermission' | 'describe'>[]
  sessions: SerializedSession[]
  auditEvents: SerializedAuditEvent[]
  auditUsers: AuditIdentity[]
  policy: SecurityPolicy | null
}

export type SecurityOverview = {
  users: SecurityUser[]
  roles: SecurityRole[]
  permissions: Permission[]
  sessions: SecuritySession[]
  auditEvents: SecurityAuditEvent[]
  auditUsers: AuditIdentity[]
  policy: SecurityPolicy | null
}

// La API autentica la sesión mediante la cookie que envía el navegador.
function request<T>(path: string, body?: unknown) {
  return body === undefined ? api<T>(`/api${path}`) : sendJson<T>(`/api${path}`, body)
}

function parseDate(value: NullableDate | undefined) {
  return value ? new Date(value) : null
}

function parseSession(session: SerializedSession): SecuritySession {
  return { ...session, startedAt: new Date(session.startedAt), expiresAt: new Date(session.expiresAt), closedAt: parseDate(session.closedAt) }
}

function parseAuditEvent(event: SerializedAuditEvent): SecurityAuditEvent {
  return { ...event, occurredAt: new Date(event.occurredAt) }
}

function parseUser(user: SerializedUser): SecurityUser {
  return {
    ...user,
    lastAccessAt: parseDate(user.lastAccessAt),
    lockedUntil: parseDate(user.lockedUntil),
    emailVerifiedAt: user.emailVerifiedAt === undefined ? undefined : parseDate(user.emailVerifiedAt),
  }
}

// La navegación y los módulos trabajan con User a partir de los permisos efectivos que devuelve el servidor.
export function toDomainUser(account: SecurityUser) {
  const permissions = account.effectivePermissions.map((code, index) =>
    new Permission(index + 1, code, code, 'SEGURIDAD', ''),
  )
  const roles = account.roleAssignments.map(({ id, name }) => new RoleComposite(id, name, ''))
  return new User(account.id, account.name, account.email, account.username, '', account.status as UserStatus, roles,
    permissions, account.failedAttempts, account.lockedUntil, account.lastAccessAt)
}

export function getAuthLink(): AuthLink | null {
  const parameters = new URLSearchParams(window.location.search)
  for (const mode of authLinkModes) {
    const token = parameters.get(mode)
    if (token) return { mode, token }
  }
  return null
}

export function clearAuthLink() {
  const url = new URL(window.location.href)
  for (const mode of authLinkModes) url.searchParams.delete(mode)
  window.history.replaceState(window.history.state, '', url)
}

function auditParameters(filters: AuditQuery, paging?: { page: number; size: number }) {
  const parameters = new URLSearchParams(paging ? { page: String(paging.page), size: String(paging.size) } : undefined)
  for (const [key, value] of Object.entries(filters)) {
    if (value) parameters.set(key, value)
  }
  return parameters
}

export const securityApi = {
  async session() {
    const { user } = await request<{ user: SerializedUser | null }>('/auth/session')
    return user ? parseUser(user) : null
  },
  async login(identifier: string, password: string) {
    const { user } = await request<{ user: SerializedUser }>('/auth/login', { identifier, password })
    return parseUser(user)
  },
  logout: () => request<void>('/auth/logout', {}),
  register: (input: AccountIdentity & PasswordInput) => request<void>('/auth/register', input),
  verifyEmail: (token: string) => request<void>('/auth/verify-email', { token }),
  forgotPassword: (email: string) => request<{ message: string; offerRegistration?: boolean }>('/auth/forgot-password', { email }),
  setPasswordFromLink: (mode: Exclude<AuthLink['mode'], 'verify-email'>, token: string, input: PasswordInput) =>
    request<{ message: string }>(`/auth/${mode}`, { token, ...input }),
  checkPassword: (currentPassword: string) => request<{ valid: boolean }>('/auth/check-password', { currentPassword }),
  changePassword: (currentPassword: string, input: PasswordInput) => request<void>('/auth/change-password', { currentPassword, ...input }),
  async overview(signal?: AbortSignal): Promise<SecurityOverview> {
    const overview = await api<SerializedSecurityOverview>('/api/security', { signal })
    return {
      ...overview,
      users: overview.users.map(parseUser),
      permissions: overview.permissions.map(({ id, code, name, module, description }) => new Permission(id, code, name, module, description)),
      sessions: overview.sessions.map(parseSession),
      auditEvents: overview.auditEvents.map(parseAuditEvent),
    }
  },
  async sessions(page: number, size: number, signal?: AbortSignal) {
    const { sessions } = await api<{ sessions: SerializedSession[] }>(`/api/security/sessions?page=${page}&size=${size}`, { signal })
    return sessions.map(parseSession)
  },
  async audit(filters: AuditQuery, page: number, size: number, signal?: AbortSignal) {
    const { auditEvents, more, upperId } = await api<{ auditEvents: SerializedAuditEvent[];more:boolean;upperId:number }>(`/api/security/audit?${auditParameters(filters, { page, size })}`, { signal })
    return {events:auditEvents.map(parseAuditEvent),more,upperId}
  },
  auditChanges: (id:number,signal?:AbortSignal)=>api<{tabla:string;antes:Record<string,unknown>|null;despues:Record<string,unknown>|null}[]>('/api/security/audit/'+id+'/changes',{signal}),
  exportAudit: (filters: AuditQuery) => `/api/security/audit/export?${auditParameters(filters)}`,
  action: (input: SecurityAction) => request<{ warning: string } | undefined>('/security/actions', input),
}

export type SecurityAction =
  | ({ action: 'createUser' } & AccountIdentity)
  | ({ action: 'updateUser'; userId: number } & AccountIdentity)
  | { action: 'setUserActive'; userId: number; active: boolean; reason?: string }
  | { action: 'resetUserPassword'; userId: number }
  | ({ action: 'setTemporaryPassword'; userId: number; confirmed: true } & PasswordInput)
  | ({ action: 'createRole' } & RoleInput)
  | ({ action: 'updateRole'; roleId: number } & RoleInput)
  | { action: 'deleteRole'; roleId: number }
  | { action: 'assignRoleToUser' | 'revokeRoleFromUser'; userId: number; roleId: number }
  | { action: 'grantUserPermission' | 'revokeUserPermission'; userId: number; permissionCode: PermissionCode }
  | ({ action: 'updateUserAccess' } & UpdateUserAccessInput)
  | { action: 'updateSecurityPolicy'; policy: SecurityPolicy }
  | { action: 'revokeSession'; sessionId: number }
