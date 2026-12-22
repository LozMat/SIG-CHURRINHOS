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

type Mode = 'login' | 'register' | 'forgot' | AuthLink['mode']

interface LoginScreenProps {
  onLogin: (account: SecurityUser) => void
  authLink?: AuthLink | null
  onReturn?: () => void
}

const copy: Record<Mode, { title: string; action: string }> = {
  login: { title: 'Iniciar sesión', action: 'Ingresar' },
  register: { title: 'Crear cuenta', action: 'Registrarme' },
  forgot: { title: 'Recuperar contraseña', action: 'Enviar enlace' },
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
  const [recoveryEmail, setRecoveryEmail] = useState('')
  const [offerRegistration, setOfferRegistration] = useState(false)
  const setsPassword = mode === 'accept-invitation' || mode === 'reset-password' || mode === 'reset-admin-password'

  function selectMode(next: Mode) {
    setMode(next)
    setError('')
    setConfirmation('')
    setOfferRegistration(false)
    if (next === 'login') setRecoveryEmail('')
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
        case 'forgot': {
          const email = fieldValue(form, 'email').trim()
          const result = await securityApi.forgotPassword(email)
          setRecoveryEmail(email)
          setOfferRegistration(result.offerRegistration === true)
          setConfirmation(result.message)
          break
        }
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
            {offerRegistration ? (
              <div className="flex flex-wrap gap-2">
                <button className={accountButton} onClick={() => selectMode('register')} type="button">Registrarme</button>
                <button className={secondaryButton} onClick={() => selectMode('forgot')} type="button">Corregir correo</button>
              </div>
            ) : (
              <button className={accountButton} onClick={returnToLogin} type="button">Continuar</button>
            )}
          </div>
        ) : (
          <form key={mode} onSubmit={submit}>
            <fieldset className="space-y-4" disabled={busy}>
              {mode === 'login' && (
                <>
                  <AccountField label="Usuario o correo" name="identifier" autoComplete="username" required autoFocus />
                  <LoginPassword />
                </>
              )}
              {mode === 'register' && <AccountIdentityFields account={{ email: recoveryEmail }} />}
              {mode === 'accept-invitation' && <p className="text-sm leading-6 text-slate-600">Elegí una contraseña para completar la configuración de tu cuenta.</p>}
              {(mode === 'register' || setsPassword) && <PasswordFields />}
              {(mode === 'forgot') && (
                <AccountField label="Correo electrónico" name="email" type="email" autoComplete="email" defaultValue={recoveryEmail} maxLength={150} required />
              )}
              {mode === 'verify-email' && (
                <p className="text-sm leading-6 text-slate-600">Confirmá el enlace que recibiste para validar tu dirección de correo electrónico.</p>
              )}
              <FormNotice message={error} error />
              <button className={`${accountButton} w-full`} type="submit">{busy ? 'Procesando…' : copy[mode].action}</button>
            </fieldset>
          </form>
        )}

        {(!confirmation || offerRegistration) && (mode === 'login' ? (
          <nav className="mt-5 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-200 pt-4" aria-label="Opciones de cuenta">
            <AccountLink onClick={() => selectMode('register')}>Crear cuenta</AccountLink>
            <AccountLink onClick={() => selectMode('forgot')}>Olvidé mi contraseña</AccountLink>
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

function LoginPassword() {
  const [visible, setVisible] = useState(false)
  const action = visible ? 'Ocultar contraseña' : 'Mostrar contraseña'

  return (
    <div className="relative [&_input]:pr-12">
      <AccountField label="Contraseña" name="password" type={visible ? 'text' : 'password'} autoComplete="current-password" required />
      <button
        type="button"
        aria-label={action}
        title={action}
        aria-pressed={visible}
        onClick={() => setVisible(current => !current)}
        className="absolute bottom-0 right-0 grid h-[2.375rem] w-11 place-items-center rounded-md text-slate-500 hover:text-cyan-700 focus-visible:outline-2 focus-visible:outline-cyan-700"
      >
        <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {visible && <path d="M3 3l18 18" />}
        </svg>
      </button>
    </div>
  )
}
