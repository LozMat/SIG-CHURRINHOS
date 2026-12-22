import type { ComponentPropsWithoutRef } from 'react'
import type { AccountIdentity, PasswordInput } from '../../application/securityApi'
import DateInput from '../ui/DateInput'

export const accountButton = 'rounded-md bg-cyan-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-50'
export const secondaryButton = 'rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50'
export const panelStyle = 'rounded-lg border border-slate-200 bg-white p-5'

export function AccountField({ label, type, className, ...input }: ComponentPropsWithoutRef<'input'> & { label: string }) {
  const fieldClass = 'w-full rounded-md border border-slate-300 px-3 py-2 font-normal outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100'
  return (
    <label className="block text-sm font-semibold text-slate-700">
      {label}
      {type === 'date' ? <DateInput className={className ?? fieldClass} wrapperClassName={className ? undefined : 'mt-1.5'} {...input} />
        : <input className={className ?? `mt-1.5 ${fieldClass}`} type={type} {...input} />}
    </label>
  )
}

export function AccountIdentityFields({ account }: { account?: Partial<AccountIdentity> }) {
  return (
    <>
      <AccountField label="Nombre completo" name="name" autoComplete="name" defaultValue={account?.name} required minLength={2} maxLength={100} />
      <AccountField label="Nombre de usuario" name="username" autoComplete="username" defaultValue={account?.username} required minLength={3} maxLength={40} />
      <AccountField label="Correo electrónico" name="email" type="email" autoComplete="email" defaultValue={account?.email} required maxLength={150} />
    </>
  )
}

export function PasswordFields() {
  return (
    <>
      <AccountField label="Nueva contraseña" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />
      <p className="text-xs text-slate-500">Usá al menos 12 caracteres, con letras y números.</p>
      <AccountField label="Repetí la contraseña" name="passwordConfirmation" type="password" autoComplete="new-password" required maxLength={128} />
    </>
  )
}

export function fieldValue(form: FormData, field: string) {
  return String(form.get(field) ?? '')
}

export function readIdentity(form: FormData): AccountIdentity {
  return { name: fieldValue(form, 'name'), email: fieldValue(form, 'email'), username: fieldValue(form, 'username') }
}

export function readPassword(form: FormData): PasswordInput {
  const password = fieldValue(form, 'password')
  const passwordConfirmation = fieldValue(form, 'passwordConfirmation')
  if (password !== passwordConfirmation) throw new Error('Las contraseñas deben coincidir.')
  return { password, passwordConfirmation }
}

export function FormNotice({ message, error = false }: { message: string; error?: boolean }) {
  if (!message) return null
  return (
    <div
      className={`rounded-md border px-3 py-2 text-sm ${error ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-cyan-300 bg-cyan-50 text-cyan-950'}`}
      role={error ? 'alert' : 'status'}
    >
      {message}
    </div>
  )
}
