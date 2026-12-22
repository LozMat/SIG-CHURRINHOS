import { useAuditView } from '../../application/activity'
import { useCallback, useState } from 'react'
import { accountingApi, type Operation, type OperationType } from '../../application/accountingApi'
import type { User } from '../../domain/security'
import { FormNotice } from '../seguridad/AccountFields'
import { secondary } from './AccountingControls'
import BalancesPanel from './BalancesPanel'
import MovementsPanel from './MovementsPanel'
import OperationsPanel from './OperationsPanel'
import { useAccountingQuery } from './useAccountingQuery'
import Dashboard from '../Dashboard'
import { dashboardAccess } from '../../domain/dashboard'

type Tab = 'operations' | 'movements' | 'balances' | 'dashboard'

interface ContabilidadModuleProps {
  currentUser: User
  onDataChange: () => void
  revision?: number
  initialView?: 'purchase'
}

export default function ContabilidadModule({ currentUser, onDataChange, revision = 0, initialView }: ContabilidadModuleProps) {
  const isAccountant = currentUser.hasPermission('CON_MOVIMIENTOS_VER')
  const canSeeBalances = currentUser.hasPermission('CON_BALANCES_VER')
  const canGenerate = currentUser.hasPermission('CON_BALANCES_GENERAR')
  const writableTypes: OperationType[] = []
  if (currentUser.hasPermission('CON_COMPRAS_REGISTRAR')) writableTypes.push('COMPRA')
  if (currentUser.hasPermission('CON_VENTAS_REGISTRAR')) writableTypes.push('VENTA')
  if (currentUser.hasPermission('CON_MOVIMIENTOS_REGISTRAR')) writableTypes.push('INGRESO', 'EGRESO')
  const canSeeOperations = isAccountant || writableTypes.length > 0
  const tabs = [
    { id: 'operations', label: 'Operaciones', visible: canSeeOperations },
    { id: 'movements', label: 'Movimientos', visible: isAccountant },
    { id: 'balances', label: 'Balances', visible: canSeeBalances || canGenerate },
    { id: 'dashboard', label: 'Indicadores', visible: dashboardAccess((code) => currentUser.hasPermission(code)).accounting },
  ].filter(({ visible }) => visible) as { id: Tab; label: string }[]
  const [tab, setTab] = useState<Tab>(tabs[0]?.id ?? 'balances')
  const [selectedOperation, setSelectedOperation] = useState<number | null>(null)
  const [movementOperation, setMovementOperation] = useState<Pick<Operation, 'id' | 'type'> | null>(null)
  const [createType, setCreateType] = useState<OperationType | null>(initialView === 'purchase' ? 'COMPRA' : null)
  const [refresh, setRefresh] = useState(0)
  const activeTab = tabs.find(({ id }) => id === tab)?.id ?? tabs[0]?.id
  useAuditView('contabilidad', activeTab)
  const currentRevision = refresh + revision
  const loadOperations = useCallback((signal: AbortSignal) => accountingApi.operations({}, signal), [])
  const operations = useAccountingQuery(activeTab === 'operations' ? loadOperations : null, currentRevision)
  const catalog = useAccountingQuery(activeTab === 'operations' || activeTab === 'movements' ? accountingApi.catalog : null, currentRevision)

  function changed() {
    setRefresh((current) => current + 1)
    onDataChange()
  }

  function showOperation(id: number) {
    if (!canSeeOperations) return
    setCreateType(null)
    setSelectedOperation(id)
    setTab('operations')
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-black text-slate-950">Contabilidad</h1>
        <button className={secondary} onClick={() => setRefresh((current) => current + 1)} type="button">Actualizar</button>
      </header>
      <nav className="flex flex-wrap gap-1 rounded-md border border-slate-200 bg-white p-1" aria-label="Secciones de contabilidad">
        {tabs.map(({ id, label }) => <button className={`rounded px-3 py-2 text-sm font-bold ${activeTab === id ? 'bg-cyan-700 text-white' : 'text-slate-600 hover:bg-slate-50'}`} key={id} aria-current={activeTab === id ? 'page' : undefined} onClick={() => setTab(id)} type="button">{label}</button>)}
      </nav>
      {activeTab === 'operations' && <>
        <FormNotice message={operations.error || catalog.error} error />
        {operations.loading && !operations.data && <p className="text-sm text-slate-500" role="status">Cargando operaciones…</p>}
        {operations.data && <OperationsPanel
          operations={operations.data}
          catalog={catalog.data}
          writableTypes={writableTypes}
          createType={createType}
          selectedOperation={selectedOperation}
          onSelectOperation={setSelectedOperation}
          onCreateType={setCreateType}
          onChange={changed}
          onShowMovements={isAccountant ? ({ id, type }) => { setMovementOperation({ id, type }); setTab('movements') } : undefined}
        />}
      </>}
      {activeTab === 'movements' && <FormNotice message={catalog.error} error />}
      {activeTab === 'movements' && <MovementsPanel key={movementOperation?.id ?? 'all'} categories={catalog.data?.categories ?? []}
        revision={currentRevision} onOpenOperation={showOperation} operation={movementOperation} onClearOperation={() => setMovementOperation(null)} />}
      {activeTab === 'balances' && <BalancesPanel revision={currentRevision} canGenerate={canGenerate} canSetEquity={canGenerate} onChange={changed} onOpenOperation={canSeeOperations ? showOperation : undefined} />}
      {activeTab === 'dashboard' && <Dashboard area="accounting" revision={currentRevision} />}
    </div>
  )
}
