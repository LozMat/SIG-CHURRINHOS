import { useAuditView } from './application/activity'
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { getVisibleModulesForUser, resolveDefaultModuleForUser } from './application/navigation'
import { getAuthLink, securityApi, toDomainUser, type SecurityUser } from './application/securityApi'
import { emptyStock, stockApi, type StockSnapshot } from './application/stockApi'
import ArchitectureView from './components/ArchitectureView'
import { DashboardProvider } from './components/dashboard/DashboardFilters'
import ViewBoundary from './components/ViewBoundary'
import Dashboard from './components/Dashboard'
import Header from './components/Header'
import LoginScreen from './components/LoginScreen'
import Sidebar from './components/Sidebar'
import Customers from './components/Customers'
import ContabilidadModule from './components/contabilidad/ContabilidadModule'
import ProduccionModule from './components/produccion/ProduccionModule'
import AccountPasswordForm from './components/seguridad/AccountPasswordForm'
import SeguridadModule from './components/seguridad/SeguridadModule'
import StockModule from './components/stock/StockModule'
import { moduleCatalog, type AppModule } from './config/modules'

const Variables=lazy(()=>import('./components/Variables'))

export default function App() {
  const [authLink, setAuthLink] = useState(getAuthLink)
  const [account, setAccount] = useState<SecurityUser | null>()
  const [sessionError, setSessionError] = useState('')
  const [revision, setRevision] = useState(0)
  const [sessionCheck, setSessionCheck] = useState(0)
  const refresh = useCallback(() => setRevision((current) => current + 1), [])

  useEffect(() => {
    const expire = () => {
      setAccount(null)
      setSessionError('La sesión venció. Volvé a iniciar sesión.')
    }
    window.addEventListener('sig:session-expired', expire)
    return () => window.removeEventListener('sig:session-expired', expire)
  }, [])

  // La cookie HttpOnly se restaura desde el servidor al abrir o volver a enfocar la aplicación.
  useEffect(() => {
    let active = true
    void securityApi.session().then((user) => {
      if (active) {
        setAccount(user)
        if (user) setSessionError('')
      }
    }).catch((error: unknown) => {
      if (active) setSessionError(error instanceof Error ? error.message : 'No se pudo consultar la sesión.')
    })
    return () => { active = false }
  }, [revision, sessionCheck])

  useEffect(() => {
    // Recuperar el foco verifica la sesión sin repetir todas las lecturas sensibles.
    const check = () => setSessionCheck((value) => value + 1)
    window.addEventListener('focus', check)
    return () => window.removeEventListener('focus', check)
  }, [])

  if (authLink || account === null) {
    return <>{sessionError && <p role="alert" className="bg-amber-50 p-3 text-center">{sessionError}</p>}<LoginScreen authLink={authLink} onReturn={() => { setAuthLink(null); setAccount(undefined); refresh() }}
      onLogin={(user) => { setSessionError(''); setAccount(user) }} /></>
  }
  if (account === undefined) {
    return (
      <div className="grid min-h-screen place-items-center bg-slate-950 p-6 text-slate-100">
        {sessionError ? <div className="space-y-3 text-center"><p role="alert">{sessionError}</p>
          <button className="rounded-lg bg-cyan-700 px-4 py-2" onClick={refresh} type="button">Reintentar</button></div>
          : <p role="status">Cargando sesión…</p>}
      </div>
    )
  }
  if (account.mustChangePassword) return (
    <main className="mx-auto max-w-lg space-y-4 p-6">
      <h1 className="text-2xl font-bold">Reemplazá tu contraseña temporal</h1>
      <p>Ingresá la contraseña que recibiste y elegí una nueva para habilitar tu acceso.</p>
      <AccountPasswordForm onChange={() => setAccount(null)} />
      <button type="button" onClick={async () => { await securityApi.logout(); setAccount(null) }}>Salir</button>
    </main>
  )
  return <Workspace key={account.id + ':' + [...account.effectivePermissions].sort().join(',')} account={account} revision={revision} onRefresh={refresh}
    onLogout={() => setAccount(null)} sessionError={sessionError} />
}

function Workspace({ account, revision, onRefresh, onLogout, sessionError }: {
  account: SecurityUser
  revision: number
  onRefresh: () => void
  onLogout: () => void
  sessionError: string
}) {
  const currentUser = useMemo(() => toDomainUser(account), [account])
  const [activeModule, setActiveModule] = useState<AppModule>(() => resolveDefaultModuleForUser(currentUser))
  const [darkMode, setDarkMode] = useState(true)
  const [showAccount, setShowAccount] = useState(false)
  const [openPurchase, setOpenPurchase] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [stockState, setStockState] = useState<{ permissions: string; data: StockSnapshot }>()
  const [stockError, setStockError] = useState('')
  const stockPermissions = [...account.effectivePermissions].sort().join(',')
  const stock = stockState?.permissions === stockPermissions ? stockState.data : undefined
  const visibleModules = getVisibleModulesForUser(currentUser, moduleCatalog)
  const descriptor = visibleModules.find((module) => module.id === activeModule) ?? visibleModules[0]
  const module = showAccount ? 'cuenta' : descriptor.id
  useAuditView(module, module === 'dashboard' ? 'general' :
    ['cuenta', 'clientes', 'variables', 'arquitectura'].includes(module) ? 'principal' : undefined)
  const [auditError, setAuditError] = useState(false)
  useEffect(() => {
    const failed = () => setAuditError(true)
    window.addEventListener('sig:audit-error', failed)
    return () => window.removeEventListener('sig:audit-error', failed)
  }, [])
  const needsStock = !showAccount && (descriptor.id === 'stock' || descriptor.id === 'produccion')
  const canPurchase = currentUser.hasPermission('CON_COMPRAS_REGISTRAR')

  useEffect(() => {
    if (!needsStock) return
    let active = true
    const request = new AbortController()
    void stockApi.snapshot(request.signal).then((data) => {
      if (active) { setStockState({ permissions: stockPermissions, data }); setStockError('') }
    }).catch((error: unknown) => {
      if (active) setStockError(error instanceof Error ? error.message : 'No se pudo actualizar el inventario.')
    })
    return () => { active = false; request.abort() }
  }, [needsStock, revision, stockPermissions])

  function navigate(module: AppModule) {
    setActiveModule(module)
    setShowAccount(false)
    setOpenPurchase(false)
  }

  async function logout() {
    try {
      await securityApi.logout()
      onLogout()
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : 'No se pudo cerrar la sesión.')
    }
  }

  function renderModule() {
    if (showAccount) return <section className="max-w-xl space-y-4"><h1 className="text-2xl font-black">Mi cuenta</h1>
      <AccountPasswordForm onChange={onLogout} /></section>
    if ((descriptor.id === 'stock' || descriptor.id === 'produccion') && !stock) {
      return stockError ? null : <p role="status">Cargando inventario…</p>
    }
    switch (descriptor.id) {
      case 'dashboard':
        return <Dashboard revision={revision} onNavigate={navigate} />
      case 'seguridad':
        return <SeguridadModule currentUser={currentUser} onDataChange={onRefresh} revision={revision} />
      case 'clientes': return <Customers user={currentUser} />
      case 'variables': return <Suspense fallback={<p>Cargando variables…</p>}><Variables user={currentUser} /></Suspense>
      case 'stock':
        return <StockModule currentUser={currentUser} snapshot={stock ?? emptyStock} revision={revision} onDataChange={onRefresh} onPurchase={canPurchase ? () => {
          navigate('contabilidad')
          setOpenPurchase(true)
        } : undefined} />
      case 'produccion':
        return <ProduccionModule currentUser={currentUser} snapshot={stock ?? emptyStock} revision={revision} onDataChange={onRefresh} />
      case 'arquitectura':
        return <ArchitectureView />
      case 'contabilidad':
        return <ContabilidadModule currentUser={currentUser} onDataChange={onRefresh} revision={revision} initialView={openPurchase ? 'purchase' : undefined} />
    }
  }

  return (
    <div className={`flex h-dvh overflow-hidden bg-slate-100 text-slate-950 ${darkMode ? 'dark' : ''}`}>
      <Sidebar active={descriptor.id} currentUser={currentUser} modules={visibleModules} onNavigate={navigate} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header currentUser={currentUser} darkMode={darkMode} module={descriptor}
          onToggleTheme={() => setDarkMode((enabled) => !enabled)} onLogout={logout} onAccount={() => setShowAccount(true)} />
        <nav className="border-b border-slate-200 bg-white p-2 md:hidden" aria-label="Módulos">
          <select aria-label="Ir al módulo" className="w-full rounded-md border border-slate-300 bg-white p-2 text-sm"
            value={descriptor.id} onChange={(event) => navigate(event.target.value as AppModule)}>
            {visibleModules.map((module) => <option key={module.id} value={module.id}>{module.label}</option>)}
          </select>
        </nav>
        <main className="min-h-0 flex-1 overflow-auto p-3 sm:p-6">
          {auditError && <p role="alert">Una interacción no pudo registrarse en auditoría. <button onClick={() => setAuditError(false)}>Cerrar aviso</button></p>}
          {(sessionError || logoutError || (needsStock && stockError)) &&
            <p className="mb-4 rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700" role="alert">
              {sessionError || logoutError || stockError} <button className="ml-2 underline" onClick={onRefresh} type="button">Actualizar datos</button>
            </p>}
          <DashboardProvider permissions={account.effectivePermissions}><ViewBoundary key={showAccount ? 'account' : descriptor.id} label="esta vista">{renderModule()}</ViewBoundary></DashboardProvider>
        </main>
      </div>
    </div>
  )
}
