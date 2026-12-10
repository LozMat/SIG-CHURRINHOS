import type { ModuleDescriptor } from '../config/modules'
import type { User } from '../domain/security'
import { formatDate } from '../lib/format'
import Badge from './ui/Badge'

interface HeaderProps {
  module: ModuleDescriptor
  currentUser: User
  darkMode: boolean
  onToggleTheme: () => void
  onLogout: () => void
  onAccount: () => void
}

export default function Header({ module, currentUser, darkMode, onToggleTheme, onLogout, onAccount }: HeaderProps) {
  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:px-6">
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500 sm:tracking-[0.18em]">
          <span className="hidden shrink-0 sm:inline">SIG-Churrinhos</span>
          <span className="hidden shrink-0 text-slate-300 sm:inline">/</span>
          <span className="truncate text-slate-900" title={module.label}>{module.label}</span>
          {module.status === 'planificado' && <Badge tone="warning">segunda instancia</Badge>}
        </div>
        <div className="mt-1 hidden text-sm text-slate-500 sm:block">{module.description}</div>
      </div>

      <div className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-4">
        <button
          className="rounded-md border border-slate-300 px-2 py-2 text-xs font-bold uppercase tracking-wide text-slate-700 hover:bg-slate-50 sm:px-3"
          onClick={onToggleTheme}
          type="button"
        >
          {darkMode ? 'Claro' : 'Oscuro'}
        </button>
        <button className="min-w-0 max-w-20 text-right sm:max-w-40" type="button" onClick={onAccount} aria-label="Mi cuenta" title={currentUser.username}>
          <span className="block truncate text-sm font-semibold text-slate-900">{currentUser.username}</span>
          <span className="hidden text-xs text-slate-500 lg:block">{formatDate(currentUser.lastAccessAt)}</span>
        </button>
        <button
          className="rounded-md border border-slate-300 px-2 py-2 text-xs font-bold uppercase tracking-wide text-slate-700 hover:bg-slate-50 sm:px-3"
          onClick={onLogout}
          type="button"
        >
          Salir
        </button>
      </div>
    </header>
  )
}
