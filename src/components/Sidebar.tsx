import { useState } from 'react'
import type { AppModule, ModuleDescriptor } from '../config/modules'
import type { User } from '../domain/security'
import Badge from './ui/Badge'

interface SidebarProps {
  active: AppModule
  modules: ModuleDescriptor[]
  currentUser: User
  onNavigate: (module: AppModule) => void
}

const statusTone = {
  pmv: 'success',
  soporte: 'info',
  planificado: 'warning',
} as const

export default function Sidebar({ active, modules, currentUser, onNavigate }: SidebarProps) {
  const [moreOpen, setMoreOpen] = useState(false)
  const primaryModules = modules.filter((module) => module.placement === 'principal')
  const infoModules = modules.filter((module) => module.placement === 'info')
  const activeInfo = infoModules.some((module) => module.id === active)

  return (
    <aside className="hidden h-dvh w-56 shrink-0 flex-col md:flex xl:w-64 border-r border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-6 py-5">
        <div className="text-sm font-black uppercase tracking-[0.22em] text-slate-950">SIG</div>
        <div className="mt-1 text-xs font-semibold uppercase tracking-[0.18em] text-cyan-700">Churrinhos</div>
      </div>

      <nav className="flex-1 overflow-y-auto space-y-1 px-3 py-4">
        {primaryModules.map((module) => (
          <NavButton active={active === module.id} key={module.id} module={module} onNavigate={onNavigate} />
        ))}
      </nav>

      <div className="border-t border-slate-200 px-3 py-3">
        <button
          className={`flex w-full items-center justify-between rounded-md border px-3 py-3 text-left transition ${
            activeInfo ? 'border-cyan-300 bg-cyan-50 text-cyan-950' : 'border-transparent text-slate-600 hover:border-slate-200 hover:bg-slate-50'
          }`}
          onClick={() => setMoreOpen((open) => !open)}
          type="button"
        >
          <div>
            <div className="text-sm font-bold">Más Info</div>
            <div className="mt-0.5 text-xs text-slate-500">Arquitectura</div>
          </div>
          <span className="text-lg leading-none">{moreOpen || activeInfo ? '-' : '+'}</span>
        </button>

        {(moreOpen || activeInfo) && (
          <div className="mt-2 space-y-1 pl-3">
            {infoModules.map((module) => (
              <NavButton compact active={active === module.id} key={module.id} module={module} onNavigate={onNavigate} />
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-slate-200 px-5 py-4">
        <div className="text-sm font-bold text-slate-900">{currentUser.name}</div>
        <div className="mt-1 text-xs text-slate-500">{currentUser.roles.map((role) => role.name).join(' · ')}</div>
      </div>
    </aside>
  )
}

function NavButton({
  active,
  compact = false,
  module,
  onNavigate,
}: {
  active: boolean
  compact?: boolean
  module: ModuleDescriptor
  onNavigate: (module: AppModule) => void
}) {
  return (
    <button
      className={`w-full rounded-md border px-3 text-left transition ${compact ? 'py-2' : 'py-3'} ${
        active
          ? 'border-cyan-300 bg-cyan-50 text-cyan-950'
          : 'border-transparent text-slate-600 hover:border-slate-200 hover:bg-slate-50'
      }`}
      onClick={() => onNavigate(module.id)}
      type="button"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-bold">{module.label}</div>
          <div className="mt-0.5 text-xs text-slate-500">{module.description}</div>
        </div>
        {module.status === 'planificado' && <Badge tone={statusTone.planificado}>Planificado</Badge>}
      </div>
    </button>
  )
}
