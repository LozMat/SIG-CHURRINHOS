import { useState, type FormEvent } from 'react'
import type { AccountIdentity, SecurityUser } from '../../application/securityApi'
import { formatDate } from '../../lib/format'
import Badge from '../ui/Badge'
import { AccountField, AccountIdentityFields, FormNotice, accountButton, panelStyle, readIdentity, secondaryButton } from './AccountFields'
import { useActionFeedback } from './useActionFeedback'

interface UsersTableProps {
  users: SecurityUser[]
  currentUserId: number
  canManage: boolean
  onInviteUser: (identity: AccountIdentity) => Promise<void>
  onEditUser: (userId: number, identity: AccountIdentity) => Promise<void>
  onToggleUser: (userId: number, active: boolean, reason?: string) => Promise<void>
  onResetPassword: (userId: number) => Promise<void>
}

export default function UsersTable({ users, currentUserId, canManage, onInviteUser, onEditUser, onToggleUser, onResetPassword }: UsersTableProps) {
  const [editing, setEditing] = useState<number | 'invite' | null>(null)
  const [disabling, setDisabling] = useState<SecurityUser | null>(null)
  const { busy, message, error, perform } = useActionFeedback()
  const account = users.find((user) => user.id === editing)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const identity = readIdentity(new FormData(event.currentTarget))
    void perform(async () => {
      if (account) await onEditUser(account.id, identity)
      else await onInviteUser(identity)
      setEditing(null)
    }, account ? 'Usuario actualizado.' : 'Invitación enviada. La persona podrá configurar su contraseña desde el correo.')
  }

  function disable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!disabling) return
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim()
    void perform(async () => {
      if (!reason) throw new Error('Ingresá el motivo de la baja.')
      await onToggleUser(disabling.id, false, reason)
      setDisabling(null)
    }, 'Cuenta desactivada y sesiones cerradas.')
  }

  return (
    <div className="space-y-4">
      <FormNotice message={message} error={error} />
      {canManage && disabling && (
        <form className={`${panelStyle} space-y-3`} onSubmit={disable} key={disabling.id}>
          <h2 className="text-lg font-bold text-slate-950">Desactivar a {disabling.name}</h2>
          <AccountField label="Motivo de la baja" name="reason" required maxLength={250} />
          <div className="flex gap-2"><button className={accountButton} type="submit" disabled={busy}>Desactivar cuenta</button><button className={secondaryButton} type="button" disabled={busy} onClick={() => setDisabling(null)}>Cancelar</button></div>
        </form>
      )}
      {canManage && editing !== null && (
        <form className={panelStyle} key={editing} onSubmit={submit}>
          <h2 className="mb-4 text-lg font-bold text-slate-950">{account ? `Editar a ${account.name}` : 'Invitar usuario'}</h2>
          <fieldset className="space-y-4" disabled={busy}>
            <div className="grid gap-4 lg:grid-cols-3"><AccountIdentityFields account={account} /></div>
            <div className="flex gap-3">
              <button className={accountButton} type="submit">{account ? 'Guardar cambios' : 'Enviar invitación'}</button>
              <button className={secondaryButton} onClick={() => setEditing(null)} type="button">Cancelar</button>
            </div>
          </fieldset>
        </form>
      )}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wide text-slate-900">Usuarios</h2>
            <p className="mt-1 text-xs text-slate-500">{users.length} cuentas registradas</p>
          </div>
          {canManage && <button className={accountButton} onClick={() => { setEditing('invite'); setDisabling(null) }} disabled={busy} type="button">Invitar usuario</button>}
        </div>

        <div className="overflow-auto">
          <table className="w-full min-w-[880px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Usuario</th>
                <th className="px-4 py-3">Correo</th>
                <th className="px-4 py-3">Roles</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Último acceso</th>
                {canManage && <th className="px-4 py-3 text-right">Acciones</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((user) => (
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
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <button className={secondaryButton} disabled={busy} onClick={() => { setEditing(user.id); setDisabling(null) }} type="button">Editar</button>
                        {user.id !== currentUserId && (
                          <button
                            className={secondaryButton}
                            disabled={busy}
                            onClick={() => {
                              setEditing(null)
                              if (user.status === 'ACTIVO') setDisabling(user)
                              else void perform(() => onToggleUser(user.id, true), 'Estado de la cuenta actualizado.')
                            }}
                            type="button"
                          >
                            {user.status === 'BLOQUEADO' ? 'Desbloquear' : user.status === 'INACTIVO' ? 'Activar' : 'Desactivar'}
                          </button>
                        )}
                        {user.id !== currentUserId && user.status !== 'INACTIVO' && (
                          <button className={secondaryButton} disabled={busy} type="button" onClick={() => {
                            if (!window.confirm(`¿Cerrar las sesiones de ${user.name} y enviarle un enlace para restablecer su contraseña?`)) return
                            void perform(() => onResetPassword(user.id), 'Enlace de restablecimiento enviado.')
                          }}>Restablecer contraseña</button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {users.length === 0 && <tr><td colSpan={canManage ? 6 : 5} className="px-4 py-6 text-center text-slate-500">Sin usuarios para mostrar.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
