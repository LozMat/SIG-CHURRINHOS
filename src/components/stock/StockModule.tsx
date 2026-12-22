import { useAuditView } from '../../application/activity'
import { PdfReport } from '../ui/PdfReport'
import { useState } from 'react'
import type { MonthlyStockCategory } from '../../application/services'
import { listMonthlyStockSheets, stockApi, type StockSnapshot } from '../../application/stockApi'
import { dashboardAccess } from '../../domain/dashboard'
import type { User } from '../../domain/security'
import Dashboard from '../Dashboard'
import InventoryCatalog, { type CatalogInput } from './InventoryCatalog'
import InventoryMovements from './InventoryMovements'
import MonthlyStockSheet from './MonthlyStockSheet'
import { primaryClass, Tabs } from './StockControls'

type View = 'planilla' | 'productos' | 'materias-primas' | 'movimientos' | 'dashboard'

interface StockModuleProps {
  currentUser: User
  snapshot: StockSnapshot
  revision?: number
  onDataChange: () => void
  onPurchase?: () => void
}

const sheetOptions = [
  { id: 'CHURRINHOS', label: 'Churrinhos' },
  { id: 'MATERIAS_PRIMAS', label: 'Materias primas' },
] as const

export default function StockModule({ currentUser, snapshot, revision, onDataChange, onPurchase }: StockModuleProps) {
  const canEditCatalog = currentUser.hasPermission('STK_ITEMS_GESTIONAR')
  const canSeeHistory = currentUser.hasPermission('STK_TRAZABILIDAD_VER')
  const canRegister = currentUser.hasPermission('STK_MOVIMIENTOS_REGISTRAR')
  const canAdjust = currentUser.hasPermission('STK_AJUSTES_REGISTRAR')
  const canSeeCatalog = currentUser.hasPermission('STK_ITEMS_VER') || canEditCatalog || canSeeHistory
  const tabs: { id: View; label: string }[] = []
  if (canSeeHistory) tabs.push({ id: 'planilla', label: 'Planillas mensuales' })
  if (canSeeCatalog) tabs.push({ id: 'productos', label: 'Productos' }, { id: 'materias-primas', label: 'Materias primas' })
  if (canSeeHistory || canRegister || canAdjust) tabs.push({ id: 'movimientos', label: 'Movimientos' })
  const dashboard = dashboardAccess((code) => currentUser.hasPermission(code))
  if (dashboard.inventory || dashboard.stockMovements) tabs.push({ id: 'dashboard', label: 'Indicadores' })
  const [chosenView, setView] = useState<View>(tabs[0]?.id ?? 'productos')
  const [sheet, setSheet] = useState<MonthlyStockCategory>('CHURRINHOS')
  const [historyQuery, setHistoryQuery] = useState('')
  const view = tabs.some((tab) => tab.id === chosenView) ? chosenView : tabs[0]?.id
  const sheetView = sheet === 'CHURRINHOS' ? 'planilla-churrinhos' : 'planilla-materias-primas'
  useAuditView('stock', view === 'planilla' ? sheetView : view)
  const batchCodes = new Map(snapshot.batches.map((batch) => [batch.id, batch.code]))
  const movements = snapshot.movements.map((movement) => ({
    ...movement,
    lotCode: movement.originId && movement.originType === 'Produccion'
      ? batchCodes.get(movement.originId)
      : undefined,
  }))

  function saveArticle(id: number | undefined, input: CatalogInput) {
    const { code, kind, unit, ...editableFields } = input
    return id === undefined ? stockApi.createItem(input) : stockApi.updateItem(id, editableFields)
  }

  return (
    <div className="grid grid-cols-1 gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-black text-slate-950">Gestión de stock</h1>
        {onPurchase && currentUser.hasPermission('CON_COMPRAS_REGISTRAR') && (
          <button className={primaryClass} onClick={onPurchase} type="button">Registrar compra</button>
        )}
      </header>
      <Tabs active={view ?? 'productos'} onSelect={(next) => {
        if (next === 'movimientos') setHistoryQuery('')
        setView(next)
      }} options={tabs} />

      {view === 'planilla' && <>
        <Tabs active={sheet} onSelect={setSheet} options={sheetOptions} />
        <PdfReport kind="Existencias" title="Planillas mensuales de stock" metadata={[sheetOptions.find(({ id }) => id === sheet)?.label]}>
          <MonthlyStockSheet sheets={listMonthlyStockSheets(snapshot, sheet)} />
        </PdfReport>
      </>}
      {view === 'dashboard' && <Dashboard area="stock" revision={revision} />}
      {(view === 'productos' || view === 'materias-primas') && (
        <InventoryCatalog
          editable={canEditCatalog}
          items={snapshot.inventory}
          key={view}
          kind={view === 'productos' ? 'PRODUCTO_TERMINADO' : 'MATERIA_PRIMA'}
          onDataChange={onDataChange}
          onHistory={canSeeHistory ? (code) => {
            setHistoryQuery(code)
            setView('movimientos')
          } : undefined}
          onSave={saveArticle}
          units={snapshot.units}
        />
      )}
      {view === 'movimientos' && (
        <InventoryMovements negative={snapshot.negative}
          initialSearch={historyQuery}
          items={snapshot.inventory}
          key={historyQuery}
          mayAdjust={canAdjust}
          mayRegister={canRegister}
          mayViewHistory={canSeeHistory}
          movements={movements}
          onCancelMovement={stockApi.cancelMovement}
          onDataChange={onDataChange}
          onSave={stockApi.movement}
          units={snapshot.units}
        />
      )}
    </div>
  )
}
