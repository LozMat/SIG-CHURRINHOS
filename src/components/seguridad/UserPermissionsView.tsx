import { useListActivity } from '../../application/activity'
import { PdfReport } from '../ui/PdfReport'
import { matches } from '../../lib/search'
import { useState } from 'react'
import type { UpdateUserAccessInput } from '../../application/securityApi'
import type { RoleSummary, UserListItem } from '../../application/services'
import type { ModuleDescriptor } from '../../config/modules'
import type { Permission, PermissionCode, User } from '../../domain/security'
import Badge from '../ui/Badge'
import { FormNotice } from './AccountFields'
import UserAccessEditor from './UserAccessEditor'

interface UserPermissionsViewProps {
  users: UserListItem[]
  roles: RoleSummary[]
  permissions: Permission[]
  modules: ModuleDescriptor[]
  currentUser: User
  canManage: boolean
  onSaveAccess: (input: UpdateUserAccessInput) => Promise<void>
}

export default function UserPermissionsView({
  users, roles, permissions, modules, currentUser, canManage, onSaveAccess,
}: UserPermissionsViewProps) {
  const [query,setQuery]=useState('')
  const filtered=users.filter(u=>matches(query,u.name,u.username,u.email))
  const listActivity = useListActivity('Accesos', query, {})
  const [editing, setEditing] = useState<UserListItem | null>(null)
  const [message, setMessage] = useState('')
  const actorPermissions = new Set(currentUser.accessTree().collectPermissions().map((permission) => permission.code))
  const canEdit = (user: UserListItem) => canManage && (user.id === currentUser.id
    || user.effectivePermissions.every((permission) => actorPermissions.has(permission)))
  const permissionsByRole = new Map(roles.map((role) => [role.id, role.permissionCodes]))

  return (
    <div className="space-y-4">
      <FormNotice message={message} />
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-black uppercase tracking-wide text-slate-900">Acceso efectivo por usuario</h2>
          <p className="mt-1 text-xs text-slate-500">Los permisos efectivos reúnen las asignaciones directas y los permisos de todos los roles del usuario.</p>
        </div>
        <input {...listActivity} type="search" className="m-3 rounded border p-2" aria-label="Buscar usuario" placeholder="Buscar usuario" value={query} onChange={e=>setQuery(e.target.value)}/>
        <PdfReport kind="Usuarios" className="px-4 py-2" title="Acceso efectivo por usuario" metadata={[`${filtered.length} cuentas`]}>
          <div className="overflow-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3" scope="col">Usuario</th>
                  <th className="px-4 py-3" scope="col">Módulos habilitados</th>
                  <th className="px-4 py-3" scope="col">Roles asignados</th>
                  <th className="px-4 py-3" scope="col">Permisos directos</th>
                  <th className="px-4 py-3" scope="col">Herencia y acceso efectivo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((user) => (
                  <tr className="align-top hover:bg-slate-50" key={user.id}>
                    <th className="min-w-40 px-4 py-3 text-left font-normal" scope="row">
                      {canEdit(user) ? (
                        <button className="text-left font-semibold text-cyan-700 underline decoration-cyan-600/50 underline-offset-2 hover:decoration-current"
                          aria-label={`Editar accesos de @${user.username}`}
                          onClick={() => { setMessage(''); setEditing(user) }} type="button">{user.name}</button>
                      ) : <div className="font-semibold text-slate-900">{user.name}</div>}
                      <div className="text-xs text-slate-500">@{user.username}</div>
                    </th>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {visibleModulesFor(user, modules).map((module) => <Badge key={module.id} tone="success">{module.label}</Badge>)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        {user.roleAssignments.length === 0 && <span className="text-xs text-slate-500">Sin roles</span>}
                        {user.roleAssignments.map((role) => <Badge key={role.id}>{role.name}</Badge>)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        {user.directPermissions.length === 0 && <span className="text-xs text-slate-500">Sin permisos directos</span>}
                        {user.directPermissions.map((code) => <Badge key={code} tone="info">{code}</Badge>)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <PermissionDetails label="Permisos heredados" codes={[
                        ...new Set(user.roleAssignments.flatMap(({ id }) => permissionsByRole.get(id) ?? [])),
                      ]} />
                      <PermissionDetails label="Permisos efectivos" codes={user.effectivePermissions} />
                    </td>
                  </tr>
                ))}
                {users.length === 0 && <tr><td className="px-4 py-6 text-center text-slate-500" colSpan={5}>Sin usuarios para mostrar.</td></tr>}
              </tbody>
            </table>
          </div>
        </PdfReport>
      </section>
      {editing && canEdit(editing) && (
        <UserAccessEditor key={editing.id} user={editing} roles={roles} permissions={permissions} actorPermissions={actorPermissions}
          onCancel={() => setEditing(null)} onSave={async (input) => {
            await onSaveAccess(input)
            setEditing(null)
            setMessage(`Se actualizaron los accesos de @${editing.username}.`)
          }} />
      )}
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

function visibleModulesFor(user: UserListItem, modules: ModuleDescriptor[]) {
  return modules.filter((module) => module.permissions?.some((permission) => user.effectivePermissions.includes(permission)))
}
