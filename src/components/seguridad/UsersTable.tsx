import { useListActivity } from '../../application/activity'
import Search from '../ui/Search'
import { PdfReport } from '../ui/PdfReport'
import {matches} from '../../lib/search'
import { useState, type FormEvent } from 'react'
import type { AccountIdentity, SecurityUser, PasswordInput } from '../../application/securityApi'
import type { UserStatus } from '../../domain/security'
import { formatDate } from '../../lib/format'
import Badge from '../ui/Badge'
import AccountDialog from './AccountDialog'
import { PasswordFields, readPassword, AccountField, AccountIdentityFields, FormNotice, accountButton, readIdentity, secondaryButton } from './AccountFields'
import { useActionFeedback } from './useActionFeedback'

interface UsersTableProps {
  users: SecurityUser[]
  currentUserId: number
  canManage: boolean
  onInviteUser: (identity: AccountIdentity) => Promise<void>
  onEditUser: (userId: number, identity: AccountIdentity) => Promise<string | undefined>
  onToggleUser: (userId: number, active: boolean, reason?: string) => Promise<void>
  onSetTemporaryPassword?: (userId:number, input:PasswordInput)=>Promise<void>
  onResetPassword: (userId: number) => Promise<void>
}

type UserAction = { kind: 'invite' } | { kind: 'password'; userId?: number } | { kind: 'edit' | 'deactivate' | 'activate' | 'unlock'; userId: number }

const actionText = {
  password: { title: 'Cambiar contraseña manualmente', submit: 'Confirmar restablecimiento', success: 'Contraseña temporal asignada. Se cerraron las sesiones anteriores.' },
  invite: { title: 'Invitar usuario', submit: 'Enviar invitación', success: 'Invitación enviada. La persona podrá configurar su contraseña desde el correo.' },
  edit: { title: 'Editar a', submit: 'Guardar cambios', success: 'Usuario actualizado.' },
  deactivate: { title: 'Inactivar a', submit: 'Inactivar cuenta', success: 'Cuenta inactivada y sesiones cerradas.' },
  activate: { title: 'Reactivar a', submit: 'Reactivar cuenta', success: 'Cuenta reactivada.' },
  unlock: { title: 'Desbloquear a', submit: 'Desbloquear cuenta', success: 'Cuenta desbloqueada.' },
}

export default function UsersTable({ users, currentUserId, canManage, onInviteUser, onEditUser, onToggleUser, onSetTemporaryPassword, onResetPassword }: UsersTableProps) {
  const [action, setAction] = useState<UserAction | null>(null)
  const [status, setStatus] = useState<UserStatus | ''>('')
  const { busy, message, error, perform, clear } = useActionFeedback()
  const account = action && action.kind !== 'invite' ? users.find((user) => user.id === action.userId) : undefined
  const [query,setQuery]=useState('')
  const listActivity = useListActivity('Usuarios', query, { estado: status })
  const visibleUsers=users.filter(u=>(!status||u.status===status)&&matches(query,u.name,u.email,u.username))
  const canChangePassword = (user: SecurityUser) =>
    Boolean(onSetTemporaryPassword && user.id !== currentUserId && user.status !== 'INACTIVO' && user.emailVerifiedAt)
  const targets = action?.kind === 'password'
    ? users.filter(canChangePassword).map(user => ({
        id: user.id, name: user.name, code: '@' + user.username, description: user.email,
      }))
    : []
  const dialogOpen = canManage && action && (action.kind === 'password' ? !!onSetTemporaryPassword : action.kind === 'invite' || account)

  function openAction(nextAction: UserAction | null) {
    clear()
    setAction(nextAction)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!action || busy) return
    const form = new FormData(event.currentTarget)
    const { success } = actionText[action.kind]
    function submitAction(work: () => Promise<void | string>) {
      void perform(async () => {
        const outcome = await work()
        setAction(null)
        return outcome
      }, success)
    }
    if (action.kind === 'invite') {
      submitAction(() => onInviteUser(readIdentity(form)))
    } else if (action.kind === 'password') {
      if (onSetTemporaryPassword && account && canChangePassword(account))
        submitAction(() => onSetTemporaryPassword(account.id, readPassword(form)))
    } else if (account) {
      if (action.kind === 'edit') submitAction(() => onEditUser(account.id, readIdentity(form)))
      else if (action.kind === 'deactivate') {
        submitAction(() => {
          const reason = String(form.get('reason') ?? '').trim()
          if (!reason) throw new Error('Ingresá el motivo de la inactivación.')
          return onToggleUser(account.id, false, reason)
        })
      } else submitAction(() => onToggleUser(account.id, true))
    }
  }

  return (
    <div className="space-y-4">
      {!dialogOpen && message && <div className="sticky top-0 z-10"><FormNotice message={message} error={error} /></div>}
      {dialogOpen && (
        <AccountDialog title={[actionText[action.kind].title, action.kind !== 'password' && account?.name].filter(Boolean).join(' ')} busy={busy} onCancel={() => openAction(null)}>
          <form className="space-y-4" onSubmit={submit} aria-busy={busy}>
            <FormNotice message={message} error={error} />
            <fieldset className="space-y-4" disabled={busy}>
              {(action.kind === 'invite' || action.kind === 'edit') && <AccountIdentityFields account={account} />}
              {action.kind === 'password' && <>
                <Search
                  entity="local"
                  label="Usuario"
                  placeholder="Buscar por nombre, usuario o correo"
                  options={targets}
                  value={targets.find(user => user.id === account?.id)}
                  onChange={user => openAction({ kind: 'password', userId: user?.id })}
                  inline
                  clearOnTyping
                  required
                />
                {account && canChangePassword(account) ? (
                  <div key={account.id} className="space-y-4">
                    <p className="text-sm text-slate-600">Asigná una contraseña temporal a <strong>@{account.username}</strong> sin enviar un correo. Se cerrarán sus sesiones y se invalidarán los enlaces anteriores. Deberá cambiarla al ingresar.</p>
                    <PasswordFields />
                  </div>
                ) : (
                  <p className="text-sm text-slate-600">{!targets.length && 'No hay cuentas disponibles. '}Solo podés cambiar la contraseña de otras cuentas verificadas que no estén inactivas.</p>
                )}
              </>}
              {action.kind === 'deactivate' && <>
                <p className="text-sm text-slate-600">Las sesiones abiertas de esta cuenta se cerrarán cuando confirmes.</p>
                <AccountField label="Motivo de la inactivación" name="reason" required maxLength={250} />
              </>}
              {action.kind === 'activate' && <p className="text-sm text-slate-600">La cuenta podrá iniciar sesión de nuevo una vez que tenga su correo verificado.</p>}
              {action.kind === 'unlock' && <p className="text-sm text-slate-600">Se restablecerán los intentos fallidos de inicio de sesión.</p>}
              <div className="flex flex-wrap gap-3">
                <button className={accountButton} disabled={action.kind === 'password' && (!account || !canChangePassword(account))} type="submit">{busy ? 'Guardando…' : actionText[action.kind].submit}</button>
                <button className={secondaryButton} onClick={() => openAction(null)} type="button">Cancelar</button>
              </div>
            </fieldset>
          </form>
        </AccountDialog>
      )}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wide text-slate-900">Usuarios</h2>
            <p className="mt-1 text-xs text-slate-500">{visibleUsers.length} de {users.length} cuentas</p>
          </div>
          <div {...listActivity} className="flex flex-wrap items-end gap-3">
            <input type="search" className="rounded border p-2" placeholder="Buscar usuario" aria-label="Buscar usuario" value={query} onChange={e=>setQuery(e.target.value)}/>
            <label className="block space-y-1 text-xs font-semibold text-slate-700">
              Estado
              <select className="block rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" value={status}
                onChange={(event) => setStatus(event.target.value as UserStatus | '')}>
                <option value="">Todos</option>
                <option value="ACTIVO">Activos</option>
                <option value="INACTIVO">Inactivos</option>
                <option value="BLOQUEADO">Bloqueados</option>
              </select>
            </label>
            {onSetTemporaryPassword && (
              <button className={secondaryButton} onClick={() => openAction({ kind: 'password' })} disabled={busy} type="button">
                Cambiar contraseña manualmente
              </button>
            )}
            {canManage && <button className={accountButton} onClick={() => openAction({ kind: 'invite' })} disabled={busy} type="button">Invitar usuario</button>}
          </div>
        </div>

        <PdfReport kind="Usuarios" className="px-4 py-2" title="Usuarios" metadata={[`${visibleUsers.length} de ${users.length} cuentas · Estado ${status || 'cualquiera'}`]}>
          <div className="overflow-auto">
            <table className="w-full min-w-[880px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Usuario</th>
                  <th className="px-4 py-3">Correo</th>
                  <th className="px-4 py-3">Roles</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3">Último acceso</th>
                  {canManage && <th data-pdf-omit className="px-4 py-3 text-right">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{user.name}</div>
                      <div className="text-xs text-slate-500">@{user.username}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {user.email}
                      {user.emailVerifiedAt !== undefined && <div className="mt-1 text-xs text-slate-500">{user.emailVerifiedAt ? 'Verificado' : 'Pendiente de verificación'}</div>}
                    </td>
                    <td className="px-4 py-3"><div className="flex flex-wrap gap-1">{user.roles.map((role) => <Badge key={role}>{role}</Badge>)}</div></td>
                    <td className="px-4 py-3"><Badge tone={user.status === 'ACTIVO' ? 'success' : user.status === 'BLOQUEADO' ? 'danger' : 'warning'}>{user.status}</Badge></td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(user.lastAccessAt)}</td>
                    {canManage && (
                      <td data-pdf-omit className="px-4 py-3">
                        <div className="flex flex-wrap justify-end gap-2">
                          <button className={secondaryButton} disabled={busy} onClick={() => openAction({ kind: 'edit', userId: user.id })}
                            aria-label={`Editar a @${user.username}`} type="button">Editar</button>
                          {user.id !== currentUserId && (
                            <button
                              className={secondaryButton}
                              disabled={busy}
                              onClick={() => openAction({ kind: user.status === 'BLOQUEADO' ? 'unlock' : user.status === 'INACTIVO' ? 'activate' : 'deactivate', userId: user.id })}
                              type="button"
                            >
                              {user.status === 'BLOQUEADO' ? 'Desbloquear' : user.status === 'INACTIVO' ? 'Reactivar' : 'Inactivar'}
                            </button>
                          )}
                          {canChangePassword(user) && (
                            <button className={secondaryButton} disabled={busy} type="button"
                              onClick={() => openAction({ kind: 'password', userId: user.id })}>Cambiar contraseña</button>
                          )}
                          {(onSetTemporaryPassword || !user.emailVerifiedAt) && user.id !== currentUserId && user.status !== 'INACTIVO' && (
                            <button className={secondaryButton} disabled={busy} type="button" onClick={() => {
                              const question = user.emailVerifiedAt
                                ? `¿Cerrar las sesiones de ${user.name} y enviarle un enlace para restablecer su contraseña?`
                                : `¿Reenviar el enlace para activar la cuenta de ${user.name}?`
                              if (!window.confirm(question)) return
                              void perform(() => onResetPassword(user.id), 'Enlace enviado.')
                            }}>{user.emailVerifiedAt ? 'Enviar enlace por correo' : 'Reenviar activación'}</button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
                {visibleUsers.length === 0 && <tr><td colSpan={canManage ? 6 : 5} className="px-4 py-6 text-center text-slate-500">Sin usuarios para el estado seleccionado.</td></tr>}
              </tbody>
            </table>
          </div>
        </PdfReport>
      </section>
    </div>
  )
}
