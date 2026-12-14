import { useState } from 'react'
import type { FormEvent } from 'react'
import type { RoleSummary, UserListItem } from '../../application/services'
import type { ModuleDescriptor } from '../../config/modules'
import type { Permission, PermissionCode } from '../../domain/security'
import Badge from '../ui/Badge'
import { FormNotice } from './AccountFields'
import { useActionFeedback } from './useActionFeedback'

interface UserPermissionsViewProps {
  users: UserListItem[]
  roles: RoleSummary[]
  permissions: Permission[]
  modules: ModuleDescriptor[]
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
  canManage,
  onGrantRole,
  onRevokeRole,
  onGrantPermission,
  onRevokePermission,
}: UserPermissionsViewProps) {
  const [userId, setSelectedUserId] = useState(0)
  const [roleId, setSelectedRoleId] = useState(0)
  const [code, setSelectedPermission] = useState<PermissionCode | ''>('')
  const selectedUserId = users.some((user) => user.id === userId) ? userId : users[0]?.id ?? 0
  const selectedRoleId = roles.some((role) => role.id === roleId) ? roleId : roles[0]?.id ?? 0
  const selectedPermission = permissions.find((permission) => permission.code === code)?.code ?? permissions[0]?.code
  const permissionsByRole = new Map(roles.map((role) => [role.id, role.permissionCodes]))
  const { busy, message, error, perform } = useActionFeedback()

  function submitGrantRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (selectedUserId && selectedRoleId) {
      void perform(() => onGrantRole(selectedUserId, selectedRoleId), 'Rol asignado al usuario.')
    }
  }

  function submitGrantPermission(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (selectedUserId && selectedPermission) {
      void perform(() => onGrantPermission(selectedUserId, selectedPermission), 'Permiso personalizado asignado.')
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
              <UserSelect id="role-user" onChange={setSelectedUserId} users={users} value={selectedUserId} />
            </div>
            <div className="min-w-56 flex-1">
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-500" htmlFor="role-id">
                Rol
              </label>
              <select
                className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                id="role-id"
                onChange={(event) => setSelectedRoleId(Number(event.target.value))}
                value={selectedRoleId}
              >
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>{role.name}</option>
                ))}
              </select>
            </div>
            <button
              className="rounded-md bg-cyan-700 px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-white disabled:cursor-not-allowed disabled:opacity-40"
              disabled={busy || !selectedUserId || !selectedRoleId}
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
              <UserSelect id="custom-permission-user" onChange={setSelectedUserId} users={users} value={selectedUserId} />
            </div>
            <div className="min-w-64 flex-1">
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-500" htmlFor="custom-permission-code">
                Permiso directo
              </label>
              <select
                className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                id="custom-permission-code"
                onChange={(event) => setSelectedPermission(event.target.value as PermissionCode)}
                value={selectedPermission ?? ''}
              >
                {permissions.map((permission) => (
                  <option key={permission.code} value={permission.code}>{permission.code} - {permission.name}</option>
                ))}
              </select>
            </div>
            <button
              className="rounded-md bg-cyan-700 px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-white disabled:cursor-not-allowed disabled:opacity-40"
              disabled={busy || !selectedUserId || !selectedPermission}
              type="submit"
            >
              Asignar permiso
            </button>
          </div>
        </form>
      </div>}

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
                          {canManage && <button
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
                          {canManage && <button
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
}: {
  id: string
  onChange: (userId: number) => void
  users: UserListItem[]
  value: number
}) {
  return (
    <select
      className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
      id={id}
      onChange={(event) => onChange(Number(event.target.value))}
      value={value}
    >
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
