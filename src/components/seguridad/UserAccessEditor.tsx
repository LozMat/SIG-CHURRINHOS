import { useListActivity } from '../../application/activity'
import { matches } from '../../lib/search'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { UpdateUserAccessInput } from '../../application/securityApi'
import type { RoleSummary, UserListItem } from '../../application/services'
import type { Permission, PermissionCode } from '../../domain/security'
import Badge from '../ui/Badge'
import AccountDialog from './AccountDialog'
import { FormNotice, accountButton, secondaryButton } from './AccountFields'
import { useActionFeedback } from './useActionFeedback'
import { describeUserAccessChange } from './userAccessDraft'

interface UserAccessEditorProps {
  user: UserListItem
  roles: RoleSummary[]
  permissions: Permission[]
  actorPermissions: ReadonlySet<PermissionCode>
  onSave: (input: UpdateUserAccessInput) => Promise<void>
  onCancel: () => void
}

const moduleLabels = { CLIENTES: 'Clientes', VARIABLES: 'Variables internas', SEGURIDAD: 'Seguridad', STOCK: 'Stock', PRODUCCION: 'Producción', CONTABILIDAD: 'Contabilidad' }

export default function UserAccessEditor({ user, roles, permissions, actorPermissions, onSave, onCancel }: UserAccessEditorProps) {
  const expectedRoleIds = user.roleAssignments.map(({ id }) => id)
  const expectedPermissionCodes = user.directPermissions
  const [filter,setFilter]=useState('')
  const [roleIds, setRoleIds] = useState(expectedRoleIds)
  const [permissionCodes, setPermissionCodes] = useState(expectedPermissionCodes)
  const [review, setReview] = useState(false)
  const reviewTitle = useRef<HTMLHeadingElement>(null)
  const { busy, error, message, perform, clear } = useActionFeedback()
  const listActivity = useListActivity('Permisos', filter, {})
  const change = describeUserAccessChange(user, { roleIds, permissionCodes }, roles)
  const permissionName = (code: PermissionCode) => permissions.find((permission) => permission.code === code)?.name ?? code
  const permissionLabel = (code: PermissionCode) => `${permissionName(code)} (${code})`
  const roleName = (id: number) => roles.find((role) => role.id === id)?.name ?? user.roleAssignments.find((role) => role.id === id)?.name ?? `Rol #${id}`
  const mayDelegateRole = (role: RoleSummary) => role.permissionCodes.every((permission) => actorPermissions.has(permission))
  const availableRoles = roles.filter(r=>matches(filter,r.name,r.description,r.id)).filter((role) => mayDelegateRole(role) || expectedRoleIds.includes(role.id))
    .sort((left, right) => Number(expectedRoleIds.includes(right.id)) - Number(expectedRoleIds.includes(left.id)))
  const availablePermissions = permissions.filter(p=>matches(filter,p.code,p.name,p.description)).filter((permission) => actorPermissions.has(permission.code) || expectedPermissionCodes.includes(permission.code))

  useEffect(() => {
    if (review) reviewTitle.current?.focus()
  }, [review])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !change.hasChanges) return
    if (review) {
      void perform(() => onSave({ userId: user.id, roleIds, permissionCodes, expectedRoleIds, expectedPermissionCodes }), '')
    } else setReview(true)
  }

  return (
    <AccountDialog title={`Editar accesos de ${user.name}`} busy={busy} onCancel={onCancel} wide>
      <p className="mb-4 text-sm text-slate-600">@{user.username}</p>
      <form className="space-y-4" aria-busy={busy} onSubmit={submit}>
        <FormNotice message={message} error={error} />
        {review ? (
          <section aria-labelledby="user-access-review" className="space-y-3">
            <h3 className="font-bold" id="user-access-review" ref={reviewTitle} tabIndex={-1}>Revisá los cambios</h3>
            <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
              <AccessChangeList title="Roles que se agregan" entries={change.roleChanges.added.map(roleName)} />
              <AccessChangeList title="Roles que se quitan" entries={change.roleChanges.removed.map(roleName)} />
              <AccessChangeList title="Permisos directos que se agregan" entries={change.directChanges.added.map(permissionLabel)} />
              <AccessChangeList title="Permisos directos que se quitan" entries={change.directChanges.removed.map(permissionLabel)} />
            </div>
            <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
              <h4 className="text-sm font-bold">Acceso efectivo después de guardar</h4>
              <AccessChangeList title="Permisos efectivos que se agregan" entries={change.effectiveChanges.added.map(permissionLabel)} />
              <AccessChangeList title="Permisos efectivos que se quitan" entries={change.effectiveChanges.removed.map(permissionLabel)} />
              {!change.effectiveChanges.added.length && !change.effectiveChanges.removed.length && (
                <p className="text-sm text-slate-600">Se mantienen los permisos efectivos actuales.</p>
              )}
            </div>
          </section>
        ) : (
          <div className="grid items-start gap-4 md:grid-cols-2">
            <input {...listActivity} type="search" className="md:col-span-2 rounded border p-2" aria-label="Buscar rol o permiso" placeholder="Buscar rol o permiso" value={filter} onChange={e=>setFilter(e.target.value)}/>
            <fieldset className="min-w-0 rounded-md border border-slate-200 px-3 pb-3">
              <legend className="px-1 text-sm font-bold">Roles</legend>
              <p className="mb-2 text-xs text-slate-600">Los roles seleccionados aportan sus permisos al usuario.</p>
              <div className="max-h-[32dvh] space-y-1.5 overflow-y-auto md:max-h-[46dvh]">
                {availableRoles.map((role) => (
                  <label className="flex items-start gap-2 rounded border border-slate-200 p-2.5 text-sm" key={role.id}>
                    <input name="roleIds" value={role.id} checked={roleIds.includes(role.id)} disabled={!mayDelegateRole(role)}
                      className="mt-1 shrink-0 accent-cyan-700" type="checkbox"
                      onChange={({ target: { checked } }) => setRoleIds((current) => toggle(current, role.id, checked))} />
                    <span className="min-w-0"><strong className="block font-semibold">{role.name}</strong>
                      <span className="block text-xs text-slate-600">{role.description}</span>
                    </span>
                  </label>
                ))}
                {availableRoles.length === 0 && <p className="text-sm text-slate-600">Sin roles disponibles para asignar.</p>}
              </div>
            </fieldset>
            <fieldset className="min-w-0 rounded-md border border-slate-200 px-3 pb-3">
              <legend className="px-1 text-sm font-bold">Permisos</legend>
              <p className="mb-2 text-xs text-slate-600">La marca verde indica herencia de un rol. Marcá el casillero para sumar una asignación directa, que se muestra en azul.</p>
              <div className="max-h-[32dvh] space-y-3 overflow-y-auto md:max-h-[46dvh]">
                {Object.entries(moduleLabels).map(([module, label]) => {
                  const group = availablePermissions.filter((permission) => permission.module === module)
                  return group.length > 0 && <div className="space-y-1.5" key={module}>
                    <h3 className="text-xs font-bold text-slate-600">{label}</h3>
                    {group.map((permission) => {
                      const direct = permissionCodes.includes(permission.code)
                      const sources = change.inherited.get(permission.code)
                      const inheritedOnly = Boolean(sources && !direct)
                      return (
                        <label className="flex items-start gap-2 rounded border border-slate-200 p-2.5 text-sm" key={permission.code}>
                          <input name="permissionCodes" value={permission.code} checked={direct} disabled={!actorPermissions.has(permission.code)}
                            aria-checked={inheritedOnly ? 'mixed' : direct}
                            ref={(input) => { if (input) input.indeterminate = inheritedOnly }}
                            className={`mt-1 shrink-0 ${inheritedOnly ? 'accent-emerald-600' : 'accent-cyan-700'}`} type="checkbox"
                            onChange={({ target: { checked } }) => setPermissionCodes((current) => toggle(current, permission.code, checked))} />
                          <span className="min-w-0">
                            <strong className="block font-semibold">{permission.name}</strong>
                            <span className="block break-all text-xs text-slate-600">{permission.code}</span>
                            {(direct || sources) && <span className="mt-1 flex flex-wrap items-center gap-1.5">
                              {direct && <Badge tone="info">Directo</Badge>}
                              {sources && <><Badge tone="success">Heredado</Badge><span className="text-xs text-slate-600">{sources.join(', ')}</span></>}
                            </span>}
                          </span>
                        </label>
                      )
                    })}
                  </div>
                })}
                {availablePermissions.length === 0 && <p className="text-sm text-slate-600">Sin permisos disponibles para asignar.</p>}
              </div>
            </fieldset>
          </div>
        )}
        <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-slate-200 bg-white pt-3">
          <button className={accountButton} disabled={busy || !change.hasChanges} type="submit">
            {busy ? 'Guardando…' : review ? 'Confirmar y guardar' : 'Revisar cambios'}
          </button>
          {review && <button className={secondaryButton} disabled={busy} type="button" onClick={() => { clear(); setReview(false) }}>Volver a editar</button>}
          <button className={secondaryButton} disabled={busy} type="button" onClick={onCancel}>Cancelar</button>
        </div>
      </form>
    </AccountDialog>
  )
}

function toggle<T>(values: T[], value: T, checked: boolean) {
  return checked ? [...new Set([...values, value])] : values.filter((entry) => entry !== value)
}

function AccessChangeList({ title, entries }: { title: string; entries: string[] }) {
  if (entries.length === 0) return null
  return (
    <div className="space-y-1 text-sm">
      <h5 className="font-semibold">{title}</h5>
      <ul className="list-disc space-y-1 pl-5 text-slate-600">
        {entries.map((entry) => <li className="break-words" key={entry}>{entry}</li>)}
      </ul>
    </div>
  )
}
