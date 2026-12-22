import { useListActivity } from '../../application/activity'
import { usePanelNavigation } from '../ui/usePanelNavigation'
import { PdfReport } from '../ui/PdfReport'
import { matches } from '../../lib/search'
import { useState, type FormEvent } from 'react'
import type { RoleInput, SecurityRole } from '../../application/securityApi'
import type { Permission, PermissionCode } from '../../domain/security'
import Badge from '../ui/Badge'
import { AccountField, FormNotice, accountButton, panelStyle, secondaryButton } from './AccountFields'
import { useActionFeedback } from './useActionFeedback'

interface RolesViewProps {
  roles: SecurityRole[]
  permissions: Permission[]
  canManage: boolean
  onSaveRole: (roleId: number | null, input: RoleInput) => Promise<void>
  onDeleteRole: (roleId: number) => Promise<void>
}

export default function RolesView({ roles, permissions, canManage, onSaveRole, onDeleteRole }: RolesViewProps) {
  const [filter,setFilter]=useState('')
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const { busy, message, error, perform } = useActionFeedback()
  const panel = usePanelNavigation<HTMLFormElement>(editing)
  const listActivity = useListActivity('Roles', filter, {})
  const activeRole = roles.find((role) => role.id === editing)
  const grouped = new Map<string, Permission[]>()
  for (const permission of permissions) {
    grouped.set(permission.module, [...(grouped.get(permission.module) ?? []), permission])
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const input = {
      name: String(form.get('name')),
      description: String(form.get('description')),
      permissionCodes: form.getAll('permission').map(String) as PermissionCode[],
      childRoleIds: form.getAll('childRole').map(Number),
    }
    void perform(async () => {
      await onSaveRole(activeRole?.id ?? null, input)
      setEditing(null)
    }, activeRole ? 'Rol actualizado.' : 'Rol creado.')
  }

  return (
    <div className="space-y-5">
      <FormNotice message={message} error={error} />
      {canManage && editing !== null && (
        <form {...panel.target} className={panelStyle} key={editing} onSubmit={submit}>
          <h2 className="mb-4 text-lg font-bold text-slate-950">{activeRole ? `Editar ${activeRole.name}` : 'Crear rol'}</h2>
          <fieldset className="space-y-4" disabled={busy}>
            <div className="grid gap-4 md:grid-cols-2">
              <AccountField label="Nombre" name="name" required maxLength={120} defaultValue={activeRole?.name} />
              <AccountField label="Descripción" name="description" maxLength={250} defaultValue={activeRole?.description} />
            </div>
            <input {...listActivity} type="search" className="w-full rounded border p-2" aria-label="Buscar rol o permiso" placeholder="Buscar rol o permiso" value={filter} onChange={e=>setFilter(e.target.value)}/>
            {roles.some((role) => role.id !== activeRole?.id) && (
              <fieldset className="rounded-md border border-slate-200 p-3">
                <legend className="px-1 text-sm font-bold text-slate-700">Roles que integra</legend>
                <div className="flex flex-wrap gap-3">
                  {roles.filter((role) => role.id !== activeRole?.id).map((role) => (
                    <label hidden={!matches(filter,role.name,role.description,role.id)} className="flex items-center gap-2 text-sm text-slate-700" key={role.id}>
                      <input type="checkbox" name="childRole" value={role.id} defaultChecked={activeRole?.childRoleIds?.includes(role.id) ?? activeRole?.childRoles.includes(role.name)} />
                      {role.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <fieldset className="rounded-md border border-slate-200 p-3">
              <legend className="px-1 text-sm font-bold text-slate-700">Permisos directos</legend>
              <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {permissions.map((permission) => (
                  <label hidden={!matches(filter,permission.name,permission.code,permission.description)} className="flex items-start gap-2 rounded-md border border-slate-200 p-2 text-sm" key={permission.code}>
                    <input className="mt-1" type="checkbox" name="permission" value={permission.code} defaultChecked={(activeRole?.directPermissionCodes ?? activeRole?.permissionCodes)?.includes(permission.code)} />
                    <span>
                      <span className="block font-semibold text-slate-900">{permission.name}</span>
                      <span className="block text-xs text-slate-500">{permission.code}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex gap-3">
              <button className={accountButton} type="submit">Guardar rol</button>
              <button className={secondaryButton} onClick={() => { panel.back(); setEditing(null) }} type="button">Cancelar</button>
            </div>
          </fieldset>
        </form>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-4 py-3">
            <div>
              <h2 className="text-sm font-black uppercase tracking-wide text-slate-900">Permisos efectivos</h2>
              <p className="mt-1 text-xs text-slate-500">Incluye permisos heredados por roles compuestos.</p>
            </div>
            {canManage && <button className={accountButton} disabled={busy} type="button" onClick={event => { panel.open(event.currentTarget); setEditing('new') }}>Crear rol</button>}
          </div>
          <PdfReport kind="Roles" className="px-4 py-2" title="Permisos efectivos por rol" metadata={[`${roles.length} roles`]}>
            <div className="overflow-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Permiso</th>
                    {roles.map((role) => <th className="px-4 py-3 text-center" key={role.id}>{role.name}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...grouped].map(([module, modulePermissions]) => (
                    <PermissionGroup key={module} module={module} permissions={modulePermissions} roles={roles} />
                  ))}
                </tbody>
              </table>
            </div>
          </PdfReport>
        </section>

        <section className={panelStyle}>
          <h2 className="text-sm font-black uppercase tracking-wide text-slate-900">Composición de roles</h2>
          <div className="mt-4 space-y-4">
            {roles.map((role) => (
              <div className="rounded-md border border-slate-200 p-3" key={role.id}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">{role.name}</div>
                    <p className="mt-1 text-xs leading-5 text-slate-500">{role.description}</p>
                  </div>
                  <Badge tone={role.childRoles.length > 0 ? 'success' : 'neutral'}>{role.permissionCodes.length} permisos</Badge>
                </div>
                <pre className="mt-3 overflow-auto rounded-md bg-slate-800 p-3 text-xs leading-5 text-white">{role.tree.join('\n')}</pre>
                {canManage && (
                  <div className="mt-3 flex gap-2">
                    <button className={secondaryButton} disabled={busy} onClick={event => { panel.open(event.currentTarget); setEditing(role.id) }} type="button">Editar</button>
                    <button
                      className={secondaryButton}
                      disabled={busy}
                      onClick={() => {
                        if (!window.confirm(`¿Eliminar el rol ${role.name}?`)) return
                        void perform(async () => {
                          await onDeleteRole(role.id)
                          if (editing === role.id) setEditing(null)
                        }, 'Rol eliminado.')
                      }}
                      type="button"
                    >Eliminar</button>
                  </div>
                )}
              </div>
            ))}
            {roles.length === 0 && <p className="text-sm text-slate-500">Sin roles configurados.</p>}
          </div>
        </section>
      </div>
    </div>
  )
}

function PermissionGroup({ module, permissions, roles }: { module: string; permissions: Permission[]; roles: SecurityRole[] }) {
  return (
    <>
      <tr className="bg-slate-100">
        <td className="px-4 py-2 text-xs font-black uppercase tracking-[0.18em] text-cyan-700" colSpan={roles.length + 1}>{module}</td>
      </tr>
      {permissions.map((permission) => (
        <tr className="hover:bg-slate-50" key={permission.code}>
          <td className="px-4 py-3">
            <div className="font-semibold text-slate-900">{permission.name}</div>
            <div className="mt-0.5 text-xs text-slate-500">{permission.code}</div>
          </td>
          {roles.map((role) => (
            <td className="px-4 py-3 text-center" key={role.id}>
              <span className={role.permissionCodes.includes(permission.code) ? 'font-black text-emerald-700' : 'text-slate-300'}>
                {role.permissionCodes.includes(permission.code) ? 'Sí' : '—'}
              </span>
            </td>
          ))}
        </tr>
      ))}
    </>
  )
}
