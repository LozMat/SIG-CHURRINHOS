import { auditActivity, useListActivity } from '../../application/activity'
import { usePanelNavigation } from '../ui/usePanelNavigation'
import { batchStateLabels } from '../../domain/dashboard'
import Search from '../ui/Search'
import {matches} from '../../lib/search'
import FinishForm from './FinishForm'
import { PdfReport } from '../ui/PdfReport'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { ProductionRequirementRow } from '../../application/services'
import { stockApi, type BatchForm, type FinishBatchForm, type StockBatch } from '../../application/stockApi'
import { numberFormatter } from '../../lib/format'
import Badge from '../ui/Badge'
import DateInput from '../ui/DateInput'
import type { InventoryItem } from '../stock/InventoryCatalog'
import { movementKindLabel, type InventoryMovement } from '../stock/InventoryMovements'
import {
  cellClass, dateInputValue, dateLabel, Field, fieldClass, Notice, primaryClass, quantityLabel, secondaryClass,
  Section, Table, useOperation,
} from '../stock/StockControls'
import type { RecipeVersionRow } from './RecipeCatalog'

type BatchInput = BatchForm
type FinishInput = FinishBatchForm
type BatchAdjustment = Parameters<typeof stockApi.adjustBatch>[1]
type BatchDetail = StockBatch


type BatchAction = 'edit' | 'rectify' | 'adjust' | 'cancel' | null

interface Props {
  approval?:boolean;mayApprove:boolean;mayConsume:boolean
  batches: BatchDetail[]
  recipes: RecipeVersionRow[]
  inventory: InventoryItem[]
  movements: InventoryMovement[]
  editable: boolean
  mayAdjust: boolean
  mayPreview: boolean
  onDataChange: () => void
  preview: (recipeId: number, targetUnits: number) => Promise<ProductionRequirementRow[]>
  create: (input: BatchInput) => Promise<{ id: number; code: string;stateName:string }>
  update: (id: number, input: BatchInput) => Promise<unknown>
  validate: (id: number) => Promise<{ stateName: string; missing?: unknown[] }>
  start: (id: number) => Promise<unknown>
  finish: (id: number, input: FinishInput) => Promise<unknown>
  adjust: (id: number, input: BatchAdjustment) => Promise<unknown>
  cancel: (id: number, reason: string) => Promise<unknown>
}

// Los lotes históricos pueden tener pérdidas en más de un material.
function losses(batch: BatchDetail) {
  const entries = batch.consumptions.flatMap((line) =>
    line.waste
      ? [
          {
            item: line.itemName,
            unit: line.unitCode,
            quantity: line.waste,
            reason: line.reason,
          },
        ]
      : [],
  )
  if (batch.productWaste)
    entries.push({
      item: batch.productName,
      unit: batch.unit,
      quantity: batch.productWaste.quantity,
      reason: batch.productWaste.reason,
    })
  return entries
}

export default function ProductionBatches({
  approval,mayApprove,mayConsume,batches, recipes, inventory, movements, editable, mayAdjust, mayPreview, onDataChange, preview, create, update, validate, start, finish, adjust, cancel,
}: Props) {
  const [search, setSearch] = useState('')
  const [from,setFrom]=useState('')
  const [to,setTo]=useState('')
  const [lossOnly, setLossOnly] = useState(false)
  const [lossQuantity, setLossQuantity] = useState('')
  const [lossUnit, setLossUnit] = useState('')
  const [lossAmount, setLossAmount] = useState('')
  const hasLossCost = batches.some((batch) => batch.lossCost != null)
  const [state, setState] = useState('')
  const listActivity = useListActivity('Lotes', search, { estado: state, desde: from, hasta: to, merma: lossOnly, cantidad: lossQuantity, unidad: lossUnit, importe: lossAmount })
  const [creating, setCreating] = useState(false)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [action, setAction] = useState<BatchAction>(null)
  const operation = useOperation(onDataChange)
  const selected = batches.find((batch) => batch.id === selectedId)
  const panel = usePanelNavigation(creating ? 'new' : selected?.id)
  const selectedRecipe = recipes.find((recipe) => recipe.id === selected?.recipeId)
  const filtered = batches.filter(
    (batch) =>
      (!from || batch.productionDate >= from) &&
      (!to || batch.productionDate <= to) &&
      (!lossOnly ||
        ((!hasLossCost || !lossAmount || batch.lossCost === Number(lossAmount)) &&
          losses(batch).some(
            (entry) =>
              (!lossUnit || entry.unit === lossUnit) && (!lossQuantity || entry.quantity === Number(lossQuantity)),
          ))) &&
      (!state || batch.stateName === state) &&
      matches(
        search,
        `${batch.code} ${batch.productName} ${batch.responsible} ${batch.productWaste?.reason ?? ''} ${batch.consumptions.map((c) => c.itemName + ' ' + (c.reason ?? '')).join(' ')}`,
      ),
  )
  const selectedMovements = movements.filter((movement) => selected && movement.originId === selected.id && movement.originType === 'Produccion')
  const activeProducts = new Set(inventory.filter((item) => item.active).map((item) => item.id))
  const currentRecipes = recipes.filter((recipe) => recipe.active && activeProducts.has(recipe.productId))

  function chooseBatch(id: number) {
    setSelectedId(id)
    setAction(null)
    setCreating(false)
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <Notice notice={operation.notice} />
      {creating && <div {...panel.target} role="region" aria-label="Nuevo lote"><PlanForm batches={batches} approval={approval}
        onClose={() => { panel.back(); setCreating(false) }}
        onSave={async (input) => {
          await operation.run(
            async () => {
              const created = await create(input)
              chooseBatch(created.id)
              return created
            },
            (created) => `Lote ${created.code} · ${created.stateName==='CONFIRMADO'?'Pendiente de aprobación':batchStateLabels[created.stateName]}`,
          )
        }}
        pending={operation.pending}
        preview={preview}
        recipes={currentRecipes}
      /></div>}
      {selected && <div {...panel.target} role="region" aria-label={`Detalle del lote ${selected.code}`}><Section
        actions={<button className={secondaryClass} onClick={() => { panel.back(); setSelectedId(null); setAction(null) }} type="button">Cerrar detalle</button>}
        title={`${selected.code} · ${selected.productName}`}
      >
        <div className="grid gap-4 px-4 py-4">
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 xl:grid-cols-6">
            <SummaryDatum label="Estado"><StateBadge value={selected.stateName} /></SummaryDatum>
            <SummaryDatum label="Receta">v{selected.recipeVersion}</SummaryDatum>
            <SummaryDatum label="Objetivo">{quantityLabel(selected.targetUnits, selectedRecipe?.unitCode ?? selected.unit)}</SummaryDatum>
            <SummaryDatum label="Obtenido">{quantityLabel(selected.obtainedUnits, selectedRecipe?.unitCode ?? selected.unit)}</SummaryDatum>
            <SummaryDatum label="Responsable">{selected.responsible}</SummaryDatum>
            <SummaryDatum label="Fecha prevista">{dateLabel(selected.productionDate ?? selected.createdAt)}</SummaryDatum>
          </dl>
          {selected.observations && <p className="text-sm text-slate-700">{selected.observations}</p>}
          {selected.rejectionReason && selected.stateName === 'RECHAZADO' && <p className="text-sm font-medium text-slate-900" role="status">{selected.rejectionReason}</p>}
          {!action && <div className="flex flex-wrap gap-2">
            {editable && ['BORRADOR', 'RECHAZADO'].includes(selected.stateName) && (
              <button className={secondaryClass} onClick={() => setAction('edit')} type="button">{selected.stateName === 'RECHAZADO' ? 'Corregir borrador' : 'Editar borrador'}</button>
            )}
            {editable && selected.stateName === 'BORRADOR' && (
              <button
                className={primaryClass}
                disabled={operation.pending}
                onClick={() => void operation.run(
                  () => validate(selected.id),
                  (result) => result.stateName === 'RECHAZADO' ? 'Hay faltantes. Corregí el borrador para validar nuevamente.' : 'Stock validado. El lote quedó confirmado.',
                )}
                type="button"
              >Validar y confirmar</button>
            )}
            {approval && selected.stateName==='CONFIRMADO'&&!selected.approved&& (mayApprove?
             <button className={primaryClass} disabled={operation.pending} onClick={()=>operation.run(()=>stockApi.approveBatch(selected.id),'Inicio aprobado.')}>Aprobar inicio</button>:<p>Pendiente de aprobación</p>)}
            {editable && (!approval||selected.approved)&&selected.stateName === 'CONFIRMADO' && (
              <button
                className={primaryClass}
                disabled={operation.pending}
                onClick={() => void operation.run(() => start(selected.id), 'Producción iniciada.')}
                type="button"
              >Iniciar producción</button>
            )}
            {mayAdjust && ['FINALIZADO', 'AJUSTADO'].includes(selected.stateName) && <>
              <button className={secondaryClass} onClick={()=>setAction('rectify')} type="button">Rectificar cierre</button>
              <button className={secondaryClass} disabled={!selectedMovements.length} onClick={() => setAction('adjust')} type="button">Ajustar movimiento</button>
              <button className={secondaryClass} onClick={() => setAction('cancel')} type="button">Anular lote</button>
            </>}
          </div>}
        </div>
        {action === 'edit' && (
          <PlanForm
            batch={selected}
            key={selected.id}
            onClose={() => setAction(null)}
            onSave={async (input) => {
              if (await operation.run(() => update(selected.id, input), 'Borrador actualizado.')) setAction(null)
            }}
            pending={operation.pending}
            preview={preview}
            recipes={currentRecipes}
          />
        )}
        {((editable&&['EN_PRODUCCION','CON_MERMA'].includes(selected.stateName))||(action==='rectify'&&mayAdjust))&&
          <FinishForm key={selected.id} batch={selected} inventory={inventory} pending={operation.pending}
           mayConsume={mayConsume||action==='rectify'} rectify={action==='rectify'} onClose={()=>setAction(null)}
           onSave={async input=>{
             if(await operation.run(()=>action==='rectify'?stockApi.rectifyBatch(selected.id,input):finish(selected.id,input),
              input.abort?'Producción cancelada.':'Cierre registrado.'))setAction(null)
           }}/>}
        {action === 'adjust' && (
          <AdjustmentForm
            movements={selectedMovements}
            onClose={() => setAction(null)}
            onSave={async (input) => {
              if (await operation.run(() => adjust(selected.id, input), 'Ajuste registrado y vinculado al movimiento anterior.')) setAction(null)
            }}
            pending={operation.pending}
          />
        )}
        {action === 'cancel' && (
          <ReasonForm
            button="Confirmar anulación"
            label="Motivo de la anulación"
            onClose={() => setAction(null)}
            onSave={async (reason) => {
              if (await operation.run(() => cancel(selected.id, reason), 'Lote anulado. Se conservaron los movimientos originales y sus compensaciones.')) setAction(null)
            }}
            pending={operation.pending}
            required
          />
        )}
        {!action && mayPreview && ['BORRADOR', 'RECHAZADO', 'CONFIRMADO'].includes(selected.stateName) && (
          <PlanningEstimate batch={selected} preview={preview} />
        )}
        <BatchTrace batch={selected} movements={selectedMovements} />
      </Section></div>}
      <Section
        actions={editable && <button className={primaryClass} onClick={event => { panel.open(event.currentTarget); setCreating(true); setSelectedId(null); setAction(null) }} type="button">Nuevo lote</button>}
        title="Lotes de producción"
      >
        <div {...listActivity} className="grid gap-3 px-4 py-3 sm:grid-cols-[minmax(12rem,22rem)_minmax(8rem,12rem)]">
          <Field label="Buscar lote o producto, responsable, insumo o motivo"><input className={fieldClass} onChange={(event) => setSearch(event.target.value)} type="search" value={search} /></Field>
          <Field label="Desde"><input className={fieldClass} type="date" value={from} onChange={e=>setFrom(e.target.value)}/></Field>
          <Field label="Hasta"><input className={fieldClass} type="date" value={to} onChange={e=>setTo(e.target.value)}/></Field>
          <label><input type="checkbox" checked={lossOnly} onChange={()=>setLossOnly(!lossOnly)}/> Solo con merma</label>
          <Field label="Estado">
            <select className={fieldClass} onChange={(event) => setState(event.target.value)} value={state}>
              <option value="">Todos</option>
              {Object.entries(batchStateLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          {lossOnly && <>
            <Field label="Cantidad perdida">
              <input type="number" min="0" step="0.001" className={fieldClass} value={lossQuantity}
                onChange={(e) => setLossQuantity(e.target.value)} />
            </Field>
            <Field label="Unidad de merma">
              <select className={fieldClass} value={lossUnit} onChange={(e) => setLossUnit(e.target.value)}>
                <option value="">Todas</option>
                {[...new Set(batches.flatMap(losses).map((entry) => entry.unit))].sort().map((unit) => <option key={unit}>{unit}</option>)}
              </select>
            </Field>
            {hasLossCost && <Field label="Costo de la merma (ARS)">
              <input type="number" min="0" step="0.01" className={fieldClass} value={lossAmount}
                onChange={(e) => setLossAmount(e.target.value)} />
            </Field>}
          </>}
        </div>
        <PdfReport kind="Lotes" className="px-4 pb-3" title="Lotes de producción"
          metadata={[`${filtered.length} lotes`, !!search.trim() && `Búsqueda: ${search.trim()}`,
            !!from && `Desde ` + from, !!to && `Hasta ` + to,
            lossOnly && 'Solo con merma', lossOnly && !!lossQuantity && 'Cantidad perdida ' + lossQuantity,
            lossOnly && !!lossUnit && 'Unidad ' + lossUnit, lossOnly && hasLossCost && !!lossAmount && 'Costo ARS ' + lossAmount,
            !!state && `Estado: ${batchStateLabels[state] ?? state}`]}>
          <Table
            empty={filtered.length ? undefined : 'No hay lotes para estos filtros.'}
            headings={['Lote', 'Producto', 'Fecha prevista', 'Estado', 'Objetivo', 'Obtenido', ...(lossOnly ? ['Merma'] : []), 'Responsable', 'Cierre', 'Acciones']}
          >
            {filtered.map((batch) => (
              <tr className={selectedId === batch.id ? 'bg-cyan-50' : 'hover:bg-slate-50'} key={batch.id}>
                <td className={`${cellClass} whitespace-nowrap font-mono text-xs`}>{batch.code}</td>
                <td className={`${cellClass} font-semibold text-slate-900`}>{batch.productName}</td>
                <td className={`${cellClass} whitespace-nowrap`}>{dateLabel(batch.productionDate)}</td>
                <td className={cellClass}><StateBadge value={batch.stateName} />{batch.extraordinary&&<p>Merma extraordinaria</p>}{batch.deviation&&<p>Desvío de rendimiento</p>}</td>
                <td className={cellClass}>{quantityLabel(batch.targetUnits, batch.unit)}</td>
                <td className={cellClass}>{quantityLabel(batch.obtainedUnits, batch.unit)}</td>
                {lossOnly && <td className={cellClass}>
                  {losses(batch).map((entry, index) => <div key={index}>
                    {entry.item} · {quantityLabel(entry.quantity, entry.unit)} {entry.reason}
                  </div>)}
                  {batch.lossCost != null && <div>ARS {numberFormatter.format(batch.lossCost)}</div>}
                </td>}
                <td className={cellClass}>{batch.responsible}</td>
                <td className={`${cellClass} whitespace-nowrap`}>{dateLabel(batch.finishedAt)}</td>
                <td data-pdf-omit className={cellClass}><button aria-expanded={selectedId === batch.id} className={secondaryClass} onClick={event => { panel.open(event.currentTarget); chooseBatch(batch.id); void auditActivity({ action: 'detail', entity: 'Produccion', id: batch.id }) }} type="button">Ver lote</button></td>
              </tr>
            ))}
          </Table>
        </PdfReport>
      </Section>
    </div>
  )
}

function StateBadge({ value }: { value: string }) {
  const tone = value === 'FINALIZADO' ? 'success' : value === 'RECHAZADO' ? 'danger' : value === 'CON_MERMA' ? 'warning' : 'neutral'
  return <Badge tone={tone}>{batchStateLabels[value] ?? value}</Badge>
}

function SummaryDatum({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 font-semibold">{children}</dd></div>
}

// Debounce planning changes and discard stale responses when the recipe or quantity changes.
function useRequirements(preview: Props['preview'], recipeId: number, target: number) {
  const [result, setResult] = useState<{ key: string; rows: ProductionRequirementRow[]; error: string }>({ key: '', rows: [], error: '' })
  const valid = recipeId > 0 && Number.isFinite(target) && target > 0
  const key = valid ? `${recipeId}:${target}` : ''

  useEffect(() => {
    if (!valid) return
    let active = true
    const timer = window.setTimeout(() => {
      void preview(recipeId, target).then(
        (rows) => { if (active) setResult({ key, rows, error: '' }) },
        (error: unknown) => {
          if (active) setResult({ key, rows: [], error: error instanceof Error ? error.message : 'No se pudieron calcular los insumos.' })
        },
      )
    }, 250)
    return () => { active = false; window.clearTimeout(timer) }
  }, [key, preview, recipeId, target, valid])

  return {
    rows: result.key === key ? result.rows : [],
    error: result.key === key ? result.error : '',
    loading: valid && result.key !== key,
  }
}

function PlanningEstimate({ batch, preview }: { batch: BatchDetail; preview: Props['preview'] }) {
  return <Requirements {...useRequirements(preview, batch.recipeId, batch.targetUnits)} />
}

function Requirements({ rows, error, loading }: ReturnType<typeof useRequirements>) {
  if (error) return <p className="px-4 py-2 text-sm text-slate-700" role="alert">{error}</p>
  if (loading) return <p className="px-4 py-2 text-sm text-slate-500" role="status">Calculando insumos…</p>
  if (!rows.length) return null
  return (
    <Table headings={['Insumo', 'Requerido', 'Disponible', 'Estado']}>
      {rows.map((row) => (
        <tr key={row.itemId}>
          <td className={`${cellClass} font-semibold text-slate-900`}>{row.itemName}</td>
          <td className={cellClass}>{quantityLabel(row.requiredQuantity, row.unitCode)}</td>
          <td className={cellClass}>{quantityLabel(row.currentStock, row.unitCode)}</td>
          <td className={cellClass}>
            <Badge tone={row.available ? 'success' : 'danger'}>{row.available ? 'Disponible'
              : row.requiredQuantity > row.currentStock ? `Faltan ${quantityLabel(row.requiredQuantity - row.currentStock, row.unitCode)}` : 'Insumo inactivo'}</Badge>
          </td>
        </tr>
      ))}
    </Table>
  )
}

function PlanForm({
  batch,
  recipes,
  preview,
  pending,
  onClose,
  onSave,
  batches = [],
  approval,
}: {
  batches?: BatchDetail[]
  approval?: boolean
  batch?: BatchDetail
  recipes: RecipeVersionRow[]
  preview: Props['preview']
  pending: boolean
  onClose: () => void
  onSave: (input: BatchInput) => Promise<void>
}) {
  const [recipeId, setRecipeId] = useState(recipes.find((recipe) => recipe.id === batch?.recipeId)?.id ?? 0)
  const [quantity, setQuantity] = useState(batch ? String(batch.targetUnits) : '')
  const recipe = recipes.find((candidate) => candidate.id === recipeId)
  const [byPiece, setByPiece] = useState(false)
  const weight = recipe?.unitWeight ?? 0
  const whole = byPiece || recipe?.unitCode === 'u'
  const grams = Math.round(weight * 1000)
  const amount = Number(quantity)
  const target = !byPiece ? amount : Number.isSafeInteger(amount) ? amount * grams / 1000 : 0
  const previous = batches
    .filter((b) => b.recipeId === recipeId && ['FINALIZADO', 'AJUSTADO'].includes(b.stateName))
    .sort((a, b) => Number(b.finishedAt) - Number(a.finishedAt))[0]
  const requirements = useRequirements(preview, recipeId, target)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void onSave({
      recipeId,
      direct: !batch && (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') !== 'draft',
      targetUnits: target,
      targetPieces: byPiece ? Number(quantity) : undefined,
      observations: String(data.get('observations') ?? '').trim(),
      productionDate: String(data.get('productionDate') ?? '') || undefined,
    })
  }

  const form = (
    <>
      <form className="grid gap-3 p-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Search
            entity="local"
            label="Producto y receta"
            required
            options={recipes.map((r) => ({
              id: r.id,
              name: r.productName,
              code: 'v' + r.version,
              description: r.productCode,
            }))}
            value={recipe && { id: recipe.id, name: recipe.productName, code: 'v' + recipe.version }}
            onChange={(entry) => {
              setByPiece(false)
              setRecipeId(entry?.id ?? 0)
              setQuantity(String(recipes.find((r) => r.id === entry?.id)?.expectedYield ?? ''))
            }}
          />
          {recipe?.unitCode === 'kg' && weight > 0 && (
            <Field label="Unidad del objetivo">
              <select className={fieldClass} value={byPiece ? 'u' : 'kg'} onChange={(event) => {
                const units = event.target.value === 'u'
                const pieces = Math.round(target * 1000) / grams
                setQuantity(!quantity ? '' : units ? (Number.isInteger(pieces) ? String(pieces) : '') : String(target))
                setByPiece(units)
              }}>
                <option value="kg">Kilogramos (kg)</option>
                <option value="u">Unidades · {numberFormatter.format(weight)} kg por unidad</option>
              </select>
            </Field>
          )}
          <Field label={`Cantidad objetivo (${whole ? 'u' : 'kg'})`}>
            <input
              className={fieldClass}
              min={whole ? 1 : 0.001}
              onChange={(event) => setQuantity(event.target.value)}
              required
              step={whole ? 1 : 0.001}
              type="number"
              value={quantity}
            />
          </Field>
          {byPiece && target > 0 && <p className="self-end py-2 text-sm" role="status">
            Objetivo en kg · {quantityLabel(target, 'kg')}
          </p>}
          {previous && (
            <button
              className={secondaryClass}
              type="button"
              onClick={() => { setByPiece(false); setQuantity(String(previous.targetUnits)) }}
            >
              Repetir última producción · {previous.targetUnits} {recipe?.unitCode}
            </button>
          )}
          {batch && (
            <Field label="Fecha prevista">
              <DateInput
                className={fieldClass}
                defaultValue={dateInputValue(batch?.productionDate)}
                name="productionDate"
                required
              />
            </Field>
          )}
        </div>
        <details>
          <summary>Observaciones</summary>
          <textarea
            className={fieldClass}
            defaultValue={batch?.observations ?? ''}
            maxLength={500}
            name="observations"
            rows={2}
          />
        </details>
        <div className="flex gap-2">
          {!batch && (
            <button className={primaryClass} disabled={pending || !recipeId} type="submit">
              {approval ? 'Solicitar aprobación' : 'Iniciar producción'}
            </button>
          )}
          <button className={secondaryClass} disabled={pending || !recipeId} type="submit" value="draft">
            Guardar borrador
          </button>
          <button className={secondaryClass} onClick={onClose} type="button">
            Volver
          </button>
        </div>
      </form>
      <Requirements {...requirements} />
    </>
  )
  return batch ? (
    <div className="border-t border-slate-200 bg-slate-50">{form}</div>
  ) : (
    <Section title="Iniciar producción">{form}</Section>
  )
}

function AdjustmentForm({
  movements, pending, onClose, onSave,
}: {
  movements: InventoryMovement[]
  pending: boolean
  onClose: () => void
  onSave: (input: BatchAdjustment) => Promise<void>
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void onSave({
      movementId: Number(data.get('movementId')),
      quantity: Number(data.get('quantity')),
      direction: data.get('direction') === 'SALIDA' ? 'SALIDA' : 'ENTRADA',
      reason: String(data.get('reason') ?? '').trim(),
    })
  }
  return (
    <form className="grid gap-3 border-t border-slate-200 bg-slate-50 p-4" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Movimiento original"><select className={fieldClass} name="movementId" required>
          <option value="">Seleccioná el movimiento</option>
          {movements.map((movement) => <option key={movement.id} value={movement.id}>#{movement.id} · {movement.itemName} · {movement.direction === 'ENTRADA' ? '+' : '−'}{quantityLabel(movement.quantity, movement.unitCode)}</option>)}
        </select></Field>
        <Field label="Dirección del ajuste"><select className={fieldClass} name="direction"><option value="ENTRADA">Entrada</option><option value="SALIDA">Salida</option></select></Field>
        <Field label="Cantidad"><input className={fieldClass} min="0.001" name="quantity" required step="0.001" type="number" /></Field>
      </div>
      <Field label="Motivo"><textarea className={fieldClass} maxLength={300} name="reason" required rows={2} /></Field>
      <div className="flex gap-2">
        <button className={primaryClass} disabled={pending} type="submit">Confirmar ajuste</button>
        <button className={secondaryClass} onClick={onClose} type="button">Volver</button>
      </div>
    </form>
  )
}

function ReasonForm({
  button, label, required, pending, onClose, onSave,
}: {
  button: string
  label: string
  required?: boolean
  pending: boolean
  onClose: () => void
  onSave: (value: string) => Promise<void>
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void onSave(String(new FormData(event.currentTarget).get('reason') ?? '').trim())
  }
  return (
    <form className="grid gap-3 border-t border-slate-200 bg-slate-50 p-4" onSubmit={submit}>
      <Field label={label}><textarea className={fieldClass} maxLength={300} name="reason" required={required} rows={2} /></Field>
      <div className="flex gap-2">
        <button className={primaryClass} disabled={pending} type="submit">{button}</button>
        <button className={secondaryClass} onClick={onClose} type="button">Volver</button>
      </div>
    </form>
  )
}

function BatchTrace({ batch, movements }: { batch: BatchDetail; movements: InventoryMovement[] }) {
  const consumptions = batch.consumptions.filter((line) => line.actual !== null)
  if (!movements.length && !consumptions.length && !batch.productWaste) return null
  return (
    <PdfReport kind="Lotes" className="px-4 py-2" title={`Trazabilidad del lote ${batch.code}`}
      metadata={[batch.productName, `Receta v${batch.recipeVersion}`, `Fecha prevista ${dateLabel(batch.productionDate ?? batch.createdAt)}`]}>
      <div className="grid grid-cols-1 gap-3 border-t border-slate-200">
        {batch.lossCost!==undefined&&<p className="px-3 pt-3">Costo de la merma · ARS {numberFormatter.format(batch.lossCost)}</p>}
        {batch.estimate!==undefined&&<p className="p-3">Estimación · {batch.estimate} {batch.unit} · Real {batch.obtainedUnits} {batch.unit} · Desvío {numberFormatter.format(batch.obtainedUnits-batch.estimate)} {batch.unit} {batch.cost!==undefined&&' · Costo de referencia $'+batch.cost+'/'+batch.unit} {batch.extraordinary&&' · Merma extraordinaria'}</p>}
        {consumptions.length > 0 && <>
          <h3 className="px-4 pt-3 text-sm font-bold text-slate-900">Consumos registrados</h3>
          <Table headings={['Insumo', 'Estimado', 'Real', 'Merma incluida', 'Motivo']}>
            {consumptions.map((consumption) => {
              const unit = consumption.unitCode
              return <tr key={consumption.itemId}>
                <td className={cellClass}>{consumption.itemName}</td>
                <td className={cellClass}>{quantityLabel(consumption.estimated, unit)}</td>
                <td className={cellClass}>{consumption.actual == null ? '—' : quantityLabel(consumption.actual, unit)}</td>
                <td className={cellClass}>{consumption.waste == null ? '—' : quantityLabel(consumption.waste, unit)}</td>
                <td className={cellClass}>{consumption.reason || '—'}</td>
              </tr>
            })}
          </Table>
        </>}
        {batch.productWaste && <p className="px-4 text-sm text-slate-700">Producto descartado · {quantityLabel(batch.productWaste.quantity, batch.unit)} · {batch.productWaste.reason}</p>}
        {movements.length > 0 && <>
          <h3 className="px-4 pt-3 text-sm font-bold text-slate-900">Movimientos del lote</h3>
          <Table headings={['Fecha', 'Artículo', 'Movimiento', 'Cantidad', 'Saldo posterior', 'Motivo']}>
            {movements.map((movement) => (
              <tr key={movement.id}>
                <td className={`${cellClass} whitespace-nowrap`}>{dateLabel(movement.occurredAt)}</td>
                <td className={cellClass}>{movement.itemName}</td>
                <td className={cellClass}>
                  {movementKindLabel(movement.kind)}
                  <span className="block text-xs text-slate-500">#{movement.id}{movement.relatedMovementId ? ` · Origen #${movement.relatedMovementId}` : ''}</span>
                </td>
                <td className={cellClass}>{movement.direction === 'ENTRADA' ? '+' : '−'}{quantityLabel(movement.quantity, movement.unitCode)}</td>
                <td className={cellClass}>{movement.nextBalance == null ? '—' : quantityLabel(movement.nextBalance, movement.unitCode)}</td>
                <td className={cellClass}>{movement.reason}</td>
              </tr>
            ))}
          </Table>
        </>}
      </div>
    </PdfReport>
  )
}
