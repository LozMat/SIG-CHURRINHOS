import { useAuditView } from '../../application/activity'
import { useState } from 'react'
import { stockApi, type StockSnapshot } from '../../application/stockApi'
import type { User } from '../../domain/security'
import { dashboardAccess } from '../../domain/dashboard'
import Dashboard from '../Dashboard'
import { Tabs } from '../stock/StockControls'
import ProductionBatches from './ProductionBatches'
import RecipeCatalog from './RecipeCatalog'

type View = 'lotes' | 'recetas' | 'dashboard'

interface ProduccionModuleProps {
  currentUser: User
  snapshot: StockSnapshot
  revision?: number
  onDataChange: () => void
}

export default function ProduccionModule({ currentUser, snapshot, revision, onDataChange }: ProduccionModuleProps) {
  const mayManageBatches = currentUser.hasPermission('PRD_LOTES_GESTIONAR')
  const mayManageRecipes = currentUser.hasPermission('PRD_RECETAS_GESTIONAR')
  const mayAdjust = currentUser.hasPermission('STK_AJUSTES_REGISTRAR')
  const mayTrace = currentUser.hasPermission('STK_TRAZABILIDAD_VER')
  const maySeeBatches = currentUser.hasPermission('PRD_APROBAR') || currentUser.hasPermission('PRD_LOTES_VER') || mayManageBatches || mayAdjust || mayTrace
  const [view, setView] = useState<View>(maySeeBatches ? 'lotes' : 'recetas')
  const tabs: { id: View; label: string }[] = []
  if (maySeeBatches) tabs.push({ id: 'lotes', label: 'Lotes' })
  if (mayManageRecipes || mayManageBatches) tabs.push({ id: 'recetas', label: 'Recetas' })
  if (dashboardAccess((code) => currentUser.hasPermission(code)).production) tabs.push({ id: 'dashboard', label: 'Indicadores' })
  const active = tabs.some((tab) => tab.id === view) ? view : tabs[0]?.id
  useAuditView('produccion', active)

  return (
    <div className="grid grid-cols-1 gap-5">
      <h1 className="text-2xl font-black text-slate-950">Producción</h1>
      <Tabs active={active ?? 'lotes'} onSelect={setView} options={tabs} />
      {active === 'dashboard' && <Dashboard area="production" revision={revision} />}
      {active === 'lotes' && <ProductionBatches
        approval={snapshot.approval}
        mayApprove={currentUser.hasPermission('PRD_APROBAR')}
        mayConsume={currentUser.hasPermission('PRD_CONSUMOS')}
        adjust={stockApi.adjustBatch}
        batches={snapshot.batches}
        cancel={stockApi.cancelBatch}
        create={stockApi.createBatch}
        editable={mayManageBatches}
        finish={stockApi.finishBatch}
        inventory={snapshot.inventory}
        mayAdjust={mayAdjust}
        mayPreview={mayManageBatches || mayManageRecipes || mayTrace}
        movements={snapshot.movements}
        onDataChange={onDataChange}
        preview={stockApi.preview}
        recipes={snapshot.recipes}
        start={stockApi.startBatch}
        update={stockApi.updateBatch}
        validate={stockApi.validateBatch}
      />}
      {active === 'recetas' && <RecipeCatalog
        editable={mayManageRecipes}
        inventory={snapshot.inventory}
        onDataChange={onDataChange}
        onSave={stockApi.createRecipe}
        recipes={snapshot.recipes}
        units={snapshot.units}
      />}
    </div>
  )
}
