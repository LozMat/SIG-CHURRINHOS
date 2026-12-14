import { useState } from 'react'
import type { FormEvent } from 'react'
import type { RoleSummary, UserListItem } from '../../application/services'
import type { ModuleDescriptor } from '../../config/modules'
import type { Permission, PermissionCode, User } from '../../domain/security'
import Badge from '../ui/Badge'
import { FormNotice } from './AccountFields'
import { useActionFeedback } from './useActionFeedback'

interface UserPermissionsViewProps {
  users: UserListItem[]
  roles: RoleSummary[]
  permissions: Permission[]
  modules: ModuleDescriptor[]
  currentUser: User
  canManage: boolean
  onGrantRole: (userId: number, roleId: number) => Promise<void>
  onRevokeRole: (userId: number, roleId: number) => Promise<void>
  onGrantPermission: (userId: number, permissionCode: PermissionCode) => Promise<void>
  onRevokePermission: (userId: number, permissionCode: PermissionCode) => Promise<void>
}

export default function UserPermissionsView({
  users,
  roles,
  permissions,
  modules,
  currentUser,
  canManage,
  onGrantRole,
  onRevokeRole,
  onGrantPermission,
  onRevokePermission,
}: UserPermissionsViewProps) {
  const [userId, setSelectedUserId] = useState(0)
  const [roleId, setSelectedRoleId] = useState(0)
  const [code, setSelectedPermission] = useState<PermissionCode | ''>('')
  const selectedUser = users.find((user) => user.id === userId)
  const actorPermissions = new Set(currentUser.accessTree().collectPermissions().map((permission) => permission.code))
  const canManageAccess = (user: UserListItem) => user.id === currentUser.id || user.effectivePermissions.every((permission) => actorPermissions.has(permission))
  const canGrantToSelectedUser = selectedUser && canManageAccess(selectedUser)
  const delegablePermissions = permissions.filter((permission) => actorPermissions.has(permission.code))
  const delegableRoles = roles.filter((role) => role.permissionCodes.every((permissionCode) => actorPermissions.has(permissionCode)))
  const hasDirectPermission = (permissionCode: PermissionCode) => selectedUser?.directPermissions.includes(permissionCode)
  const hasRole = (id: number) => selectedUser?.roleAssignments.some((role) => role.id === id)
  const selectedRole = delegableRoles.find((role) => role.id === roleId && !hasRole(role.id))
  const selectedPermission = delegablePermissions.find((permission) => permission.code === code && !hasDirectPermission(permission.code))
  const permissionsByRole = new Map(roles.map((role) => [role.id, role.permissionCodes]))
  const { busy, message, error, perform, clear } = useActionFeedback()

  function chooseUser(id: number) {
    clear()
    setSelectedUserId(id)
    setSelectedRoleId(0)
    setSelectedPermission('')
  }

  function submitGrantRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (canGrantToSelectedUser && selectedRole && !busy) {
      void perform(async () => {
        await onGrantRole(selectedUser.id, selectedRole.id)
        setSelectedRoleId(0)
      }, `Se asignó el rol ${selectedRole.name} a @${selectedUser.username}.`)
    }
  }

  function submitGrantPermission(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (canGrantToSelectedUser && selectedPermission && !busy) {
      void perform(async () => {
        await onGrantPermission(selectedUser.id, selectedPermission.code)
        setSelectedPermission('')
      }, `Se asignó ${selectedPermission.code} directamente a @${selectedUser.username}.`)
    }
  }

  function revokeRole(user: UserListItem, role: UserListItem['roleAssignments'][number]) {
    if (user.roleAssignments.length <= 1 && !window.confirm(`¿Quitar el último rol asignado a ${user.name}?`)) return
    void perform(() => onRevokeRole(user.id, role.id), `Se quitó el rol ${role.name} de @${user.username}.`)
  }

  return (
    <div className="space-y-5">
      {canManage && <div className="grid gap-4 xl:grid-cols-2">
        <form className="rounded-lg border border-slate-200 bg-white p-4" onSubmit={submitGrantRole}>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1">
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-500" htmlFor="role-user">
                Usuario
              </label>
              <UserSelect id="role-user" onChange={chooseUser} users={users} value={selectedUser?.id ?? 0} disabled={busy} />
            </div>
            <div className="min-w-56 flex-1">
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-500" htmlFor="role-id">
                Rol
              </label>
              <select
                className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                id="role-id"
                onChange={(event) => setSelectedRoleId(Number(event.target.value))}
                value={selectedRole?.id ?? 0}
                disabled={busy || !canGrantToSelectedUser}
              >
                <option value={0} disabled>Elegí un rol</option>
                {delegableRoles.map((role) => (
                  <option key={role.id} value={role.id} disabled={hasRole(role.id)}>{role.name}{hasRole(role.id) ? ' · Ya asignado' : ''}</option>
                ))}
              </select>
            </div>
            <button
              className="rounded-md bg-cyan-700 px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-white disabled:cursor-not-allowed disabled:opacity-40"
              disabled={busy || !canGrantToSelectedUser || !selectedRole}
              type="submit"
            >
              Asignar rol
            </button>
          </div>
        </form>

        <form className="rounded-lg border border-slate-200 bg-white p-4" onSubmit={submitGrantPermission}>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1">
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-500" htmlFor="custom-permission-user">
                Usuario
              </label>
              <UserSelect id="custom-permission-user" onChange={chooseUser} users={users} value={selectedUser?.id ?? 0} disabled={busy} />
            </div>
            <div className="min-w-64 flex-1">
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-500" htmlFor="custom-permission-code">
                Permiso directo
              </label>
              <select
                className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                id="custom-permission-code"
                onChange={(event) => setSelectedPermission(event.target.value as PermissionCode)}
                value={selectedPermission?.code ?? ''}
                disabled={busy || !canGrantToSelectedUser}
              >
                <option value="" disabled>Elegí un permiso</option>
                {delegablePermissions.map((permission) => (
                  <option key={permission.code} value={permission.code} disabled={hasDirectPermission(permission.code)}>
                    {permission.code} - {permission.name}
                    {hasDirectPermission(permission.code) && ' · Ya asignado directamente'}
                  </option>
                ))}
              </select>
            </div>
            <button
              className="rounded-md bg-cyan-700 px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-white disabled:cursor-not-allowed disabled:opacity-40"
              disabled={busy || !canGrantToSelectedUser || !selectedPermission}
              type="submit"
            >
              Asignar permiso
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-600">Podés asignar permisos efectivos de tu cuenta. El destinatario también puede recibir el mismo permiso mediante un rol.</p>
        </form>
      </div>}

      {canManage && selectedUser && !canGrantToSelectedUser && (
        <p className="text-sm text-slate-600">Para administrar el acceso de @{selectedUser.username}, tu cuenta debe abarcar todos sus permisos efectivos.</p>
      )}

      <FormNotice message={message} error={error} />

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wide text-slate-900">Acceso efectivo por usuario</h2>
            <p className="mt-1 text-xs text-slate-500">Los permisos efectivos reúnen las asignaciones directas y los permisos de todos los roles del usuario.</p>
          </div>
        </div>
        <div className="overflow-auto">
          <table className="w-full min-w-[1120px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Usuario</th>
                <th className="px-4 py-3">Módulos habilitados</th>
                <th className="px-4 py-3">Roles asignados</th>
                <th className="px-4 py-3">Permisos directos</th>
                <th className="px-4 py-3">Herencia y acceso efectivo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((user) => (
                <tr className="hover:bg-slate-50" key={user.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{user.name}</div>
                    <div className="text-xs text-slate-500">@{user.username}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {visibleModulesFor(user, modules).map((module) => <Badge key={module.id} tone="success">{module.label}</Badge>)}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      {user.roleAssignments.length === 0 && <span className="text-xs text-slate-500">Sin roles</span>}
                      {user.roleAssignments.map((role) => (
                        <span className="inline-flex items-center gap-1" key={role.id}>
                          <Badge>{role.name}</Badge>
                          {canManage && canManageAccess(user) && <button
                            aria-label={`Quitar rol ${role.name} de @${user.username}`}
                            className="rounded border border-slate-300 px-1.5 py-0.5 text-xs font-bold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                            disabled={busy}
                            onClick={() => revokeRole(user, role)}
                            type="button"
                          >
                            Quitar
                          </button>}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      {user.directPermissions.length === 0 && <span className="text-xs text-slate-500">Sin permisos directos</span>}
                      {user.directPermissions.map((permissionCode) => (
                        <span className="inline-flex items-center gap-1" key={permissionCode}>
                          <Badge tone="info">{permissionCode}</Badge>
                          {canManage && canManageAccess(user) && <button
                            aria-label={`Quitar permiso directo ${permissionCode} de @${user.username}`}
                            className="rounded border border-slate-300 px-1.5 py-0.5 text-xs font-bold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                            disabled={busy}
                            onClick={() => void perform(() => onRevokePermission(user.id, permissionCode), `Se quitó la asignación directa de ${permissionCode} de @${user.username}.`)}
                            type="button"
                          >
                            Quitar
                          </button>}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <PermissionDetails label="Permisos heredados" codes={[
                      ...new Set(user.roleAssignments.flatMap(({ id }) => permissionsByRole.get(id) ?? [])),
                    ]} />
                    <PermissionDetails label="Permisos efectivos" codes={user.effectivePermissions} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

function PermissionDetails({ label, codes }: { label: string; codes: PermissionCode[] }) {
  return (
    <details className="min-w-44 py-0.5">
      <summary className="cursor-pointer text-xs font-semibold text-slate-700">{label} ({codes.length})</summary>
      {codes.length ? (
        <ul className="mt-1 space-y-1 text-xs text-slate-600">
          {[...codes].sort().map((code) => <li key={code}>{code}</li>)}
        </ul>
      ) : <p className="mt-1 text-xs text-slate-500">Sin permisos</p>}
    </details>
  )
}

function UserSelect({
  id,
  onChange,
  users,
  value,
  disabled,
}: {
  id: string
  onChange: (userId: number) => void
  users: UserListItem[]
  value: number
  disabled: boolean
}) {
  return (
    <select
      className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
      id={id}
      disabled={disabled}
      onChange={(event) => onChange(Number(event.target.value))}
      value={value}
    >
      <option value={0} disabled>Elegí un usuario</option>
      {users.map((user) => (
        <option key={user.id} value={user.id}>{user.username} - {user.name}</option>
      ))}
    </select>
  )
}

function visibleModulesFor(user: UserListItem, modules: ModuleDescriptor[]) {
  return modules.filter((module) => (
    Boolean(module.permissions?.length) &&
    module.permissions?.some((permission) => user.effectivePermissions.includes(permission))
  ))
}
