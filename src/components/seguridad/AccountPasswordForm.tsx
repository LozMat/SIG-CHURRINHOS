import { type FormEvent } from 'react'
import { securityApi } from '../../application/securityApi'
import { AccountField, FormNotice, PasswordFields, accountButton, fieldValue, panelStyle, readPassword, secondaryButton } from './AccountFields'
import { useActionFeedback } from './useActionFeedback'

export default function AccountPasswordForm({ onChange }: { onChange?: () => void }) {
  const { busy, message, error, perform } = useActionFeedback()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form, (event.nativeEvent as SubmitEvent).submitter)
    const current = fieldValue(fields, 'currentPassword')
    if (fields.get('intent') === 'check') {
      void perform(async () => {
        if (!current) throw new Error('Ingresá tu contraseña actual.')
        await securityApi.checkPassword(current)
      }, 'La contraseña actual es correcta.')
      return
    }
    void perform(async () => {
      await securityApi.changePassword(current, readPassword(fields))
      form.reset()
      onChange?.()
    }, 'Contraseña actualizada.')
  }

  return (
    <form className={`${panelStyle} max-w-md`} onSubmit={submit}>
      <h2 className="mb-4 text-lg font-bold text-slate-950">Cambiar mi contraseña</h2>
      <fieldset className="space-y-4" disabled={busy}>
        <AccountField label="Contraseña actual" name="currentPassword" type="password" autoComplete="current-password" required />
        <PasswordFields />
        <FormNotice message={message} error={error} />
        <div className="flex flex-wrap gap-2">
          <button className={accountButton} type="submit">{busy ? 'Procesando…' : 'Cambiar contraseña'}</button>
          <button className={secondaryButton} name="intent" value="check" formNoValidate type="submit">Comprobar contraseña actual</button>
        </div>
      </fieldset>
    </form>
  )
}
