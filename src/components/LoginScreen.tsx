import { useState, type FormEvent } from 'react'
import { clearAuthLink, securityApi, type AuthLink, type SecurityUser } from '../application/securityApi'
import {
  AccountField,
  AccountIdentityFields,
  FormNotice,
  PasswordFields,
  accountButton,
  fieldValue,
  panelStyle,
  readIdentity,
  readPassword,
  secondaryButton,
} from './seguridad/AccountFields'

type Mode = 'login' | 'register' | 'forgot' | 'resend' | AuthLink['mode']

interface LoginScreenProps {
  onLogin: (account: SecurityUser) => void
  authLink?: AuthLink | null
  onReturn?: () => void
}

const copy: Record<Mode, { title: string; action: string }> = {
  login: { title: 'Iniciar sesión', action: 'Ingresar' },
  register: { title: 'Crear cuenta', action: 'Registrarme' },
  forgot: { title: 'Recuperar contraseña', action: 'Enviar enlace' },
  resend: { title: 'Verificar mi correo', action: 'Reenviar enlace' },
  'verify-email': { title: 'Confirmá tu correo', action: 'Verificar correo' },
  'accept-invitation': { title: 'Aceptá tu invitación', action: 'Aceptar invitación' },
  'reset-password': { title: 'Recuperá tu contraseña', action: 'Guardar contraseña' },
  'reset-admin-password': { title: 'Restablecimiento administrativo', action: 'Guardar contraseña' },
}

export default function LoginScreen({ onLogin, authLink, onReturn }: LoginScreenProps) {
  const [mode, setMode] = useState<Mode>(authLink?.mode ?? 'login')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const setsPassword = mode === 'accept-invitation' || mode === 'reset-password' || mode === 'reset-admin-password'

  function selectMode(next: Mode) {
    setMode(next)
    setError('')
    setConfirmation('')
  }

  function returnToLogin() {
    if (authLink) {
      clearAuthLink()
      onReturn?.()
    }
    selectMode('login')
  }

  // La confirmación explícita evita que una vista previa de correo consuma el enlace de un solo uso.
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      switch (mode) {
        case 'login':
          onLogin(await securityApi.login(fieldValue(form, 'identifier'), fieldValue(form, 'password')))
          break
        case 'register':
          await securityApi.register({ ...readIdentity(form), ...readPassword(form) })
          setConfirmation('Revisá tu correo y abrí el enlace para activar la cuenta.')
          break
        case 'forgot':
          await securityApi.forgotPassword(fieldValue(form, 'email'))
          setConfirmation('Si la cuenta está habilitada, vas a recibir un enlace para restablecer tu contraseña.')
          break
        case 'resend':
          await securityApi.resendVerification(fieldValue(form, 'email'))
          setConfirmation('Si hay una cuenta pendiente de verificación, vas a recibir un nuevo enlace.')
          break
        case 'verify-email':
          if (!authLink) return
          await securityApi.verifyEmail(authLink.token)
          clearAuthLink()
          setConfirmation('Correo verificado. Ya podés iniciar sesión cuando tu cuenta tenga acceso asignado.')
          break
        case 'accept-invitation':
        case 'reset-admin-password':
        case 'reset-password': {
          if (!authLink) return
          const result = await securityApi.setPasswordFromLink(mode, authLink.token, readPassword(form))
          clearAuthLink()
          setConfirmation(result.message)
          break
        }
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo completar la operación.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-slate-100 px-4 py-8">
      <section className={`${panelStyle} w-full max-w-md p-7 shadow-sm`}>
        <header className="mb-5 border-b border-slate-200 pb-5">
          <div className="text-xs font-black uppercase tracking-[0.22em] text-cyan-700">SIG-Churrinhos</div>
          <h1 className="mt-3 text-2xl font-black text-slate-950">{copy[mode].title}</h1>
        </header>

        {confirmation ? (
          <div className="space-y-4">
            <FormNotice message={confirmation} />
            <button className={accountButton} onClick={returnToLogin} type="button">Continuar</button>
          </div>
        ) : (
          <form key={mode} onSubmit={submit}>
            <fieldset className="space-y-4" disabled={busy}>
              {mode === 'login' && (
                <>
                  <AccountField label="Usuario o correo" name="identifier" autoComplete="username" required autoFocus />
                  <AccountField label="Contraseña" name="password" type="password" autoComplete="current-password" required />
                </>
              )}
              {mode === 'register' && <AccountIdentityFields />}
              {mode === 'accept-invitation' && <p className="text-sm leading-6 text-slate-600">Elegí una contraseña para completar la configuración de tu cuenta.</p>}
              {(mode === 'register' || setsPassword) && <PasswordFields />}
              {(mode === 'forgot' || mode === 'resend') && (
                <AccountField label="Correo electrónico" name="email" type="email" autoComplete="email" required />
              )}
              {mode === 'verify-email' && (
                <p className="text-sm leading-6 text-slate-600">Confirmá el enlace que recibiste para validar tu dirección de correo electrónico.</p>
              )}
              <FormNotice message={error} error />
              <button className={`${accountButton} w-full`} type="submit">{busy ? 'Procesando…' : copy[mode].action}</button>
            </fieldset>
          </form>
        )}

        {!confirmation && (mode === 'login' ? (
          <nav className="mt-5 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-200 pt-4" aria-label="Opciones de cuenta">
            <AccountLink onClick={() => selectMode('register')}>Crear cuenta</AccountLink>
            <AccountLink onClick={() => selectMode('forgot')}>Olvidé mi contraseña</AccountLink>
            <AccountLink onClick={() => selectMode('resend')}>Reenviar verificación</AccountLink>
          </nav>
        ) : (
          <button className={`${secondaryButton} mt-4`} onClick={returnToLogin} type="button" disabled={busy}>Volver al inicio</button>
        ))}
      </section>
    </main>
  )
}

function AccountLink({ children, onClick }: { children: string; onClick: () => void }) {
  return <button className="text-sm font-semibold text-cyan-800 underline-offset-4 hover:underline" type="button" onClick={onClick}>{children}</button>
}
