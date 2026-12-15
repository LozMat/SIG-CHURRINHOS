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

const batchStateLabels: Record<string, string> = {
  BORRADOR: 'Borrador',
  VALIDANDO_STOCK: 'Validando stock',
  RECHAZADO: 'Rechazado',
  CONFIRMADO: 'Confirmado',
  EN_PRODUCCION: 'En producción',
  CON_MERMA: 'Con merma',
  FINALIZADO: 'Finalizado',
  AJUSTADO: 'Ajustado',
  ANULADO: 'Anulado',
}

type BatchAction = 'edit' | 'finish' | 'waste' | 'adjust' | 'cancel' | null

interface Props {
  batches: BatchDetail[]
  recipes: RecipeVersionRow[]
  inventory: InventoryItem[]
  movements: InventoryMovement[]
  editable: boolean
  mayAdjust: boolean
  mayPreview: boolean
  onDataChange: () => void
  preview: (recipeId: number, targetUnits: number) => Promise<ProductionRequirementRow[]>
  create: (input: BatchInput) => Promise<{ id: number; code: string }>
  update: (id: number, input: BatchInput) => Promise<unknown>
  validate: (id: number) => Promise<{ stateName: string; missing?: unknown[] }>
  start: (id: number) => Promise<unknown>
  finish: (id: number, input: FinishInput) => Promise<unknown>
  reportWaste: (id: number, observations?: string) => Promise<unknown>
  adjust: (id: number, input: BatchAdjustment) => Promise<unknown>
  cancel: (id: number, reason: string) => Promise<unknown>
}

export default function ProductionBatches({
  batches, recipes, inventory, movements, editable, mayAdjust, mayPreview, onDataChange, preview, create, update, validate, start, finish, reportWaste, adjust, cancel,
}: Props) {
  const [search, setSearch] = useState('')
  const [state, setState] = useState('')
  const [creating, setCreating] = useState(false)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [action, setAction] = useState<BatchAction>(null)
  const operation = useOperation(onDataChange)
  const selected = batches.find((batch) => batch.id === selectedId)
  const selectedRecipe = recipes.find((recipe) => recipe.id === selected?.recipeId)
  const filtered = batches.filter((batch) => (
    (!state || batch.stateName === state)
    && `${batch.code} ${batch.productName} ${batch.responsible}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
  ))
  const selectedMovements = movements.filter((movement) => selected && movement.originId === selected.id && movement.originType === 'Produccion')
  const activeProducts = new Set(inventory.filter((item) => item.active).map((item) => item.id))
  const currentRecipes = recipes.filter((recipe) => recipe.active && activeProducts.has(recipe.productId))

  function chooseBatch(id: number) {
    setSelectedId(id)
    setAction(null)
    setCreating(false)
  }

  return (
    <div className="grid gap-4">
      <Notice notice={operation.notice} />
      {creating && <PlanForm
        onClose={() => setCreating(false)}
        onSave={async (input) => {
          await operation.run(
            async () => {
              const created = await create(input)
              chooseBatch(created.id)
              return created
            },
            (created) => `Lote ${created.code} guardado como borrador.`,
          )
        }}
        pending={operation.pending}
        preview={preview}
        recipes={currentRecipes}
      />}
      {selected && <Section
        actions={<button className={secondaryClass} onClick={() => { setSelectedId(null); setAction(null) }} type="button">Cerrar detalle</button>}
        title={`${selected.code} · ${selected.productName}`}
      >
        <div className="grid gap-4 px-4 py-4">
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 xl:grid-cols-6">
            <SummaryDatum label="Estado"><StateBadge value={selected.stateName} /></SummaryDatum>
            <SummaryDatum label="Receta">v{selected.recipeVersion}</SummaryDatum>
            <SummaryDatum label="Objetivo">{quantityLabel(selected.targetUnits, selectedRecipe?.unitCode ?? 'kg')}</SummaryDatum>
            <SummaryDatum label="Obtenido">{quantityLabel(selected.obtainedUnits, selectedRecipe?.unitCode ?? 'kg')}</SummaryDatum>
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
            {editable && selected.stateName === 'CONFIRMADO' && (
              <button
                className={primaryClass}
                disabled={operation.pending}
                onClick={() => void operation.run(() => start(selected.id), 'Producción iniciada.')}
                type="button"
              >Iniciar producción</button>
            )}
            {editable && ['EN_PRODUCCION', 'CON_MERMA'].includes(selected.stateName) && <>
              {selected.stateName === 'EN_PRODUCCION' && <button className={secondaryClass} onClick={() => setAction('waste')} type="button">Informar merma</button>}
              <button className={primaryClass} onClick={() => setAction('finish')} type="button">Cargar consumos y finalizar</button>
            </>}
            {mayAdjust && ['FINALIZADO', 'AJUSTADO'].includes(selected.stateName) && <>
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
        {action === 'finish' && (
          <FinishForm
            batch={selected}
            key={selected.id}
            onClose={() => setAction(null)}
            onSave={async (input) => {
              if (await operation.run(() => finish(selected.id, input), `Lote ${selected.code} finalizado. Los movimientos ya se reflejan en stock.`)) {
                setAction(null)
              }
            }}
            pending={operation.pending}
            preview={preview}
            recipe={selectedRecipe}
          />
        )}
        {action === 'waste' && (
          <ReasonForm
            button="Registrar merma para el cierre"
            label="Observaciones"
            onClose={() => setAction(null)}
            onSave={async (observations) => {
              if (await operation.run(() => reportWaste(selected.id, observations), 'El lote quedó con merma. Cargá las cantidades y causas al finalizarlo.')) setAction(null)
            }}
            pending={operation.pending}
          />
        )}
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
      </Section>}
      <Section
        actions={editable && <button className={primaryClass} onClick={() => { setCreating(true); setSelectedId(null); setAction(null) }} type="button">Nuevo lote</button>}
        title="Lotes de producción"
      >
        <div className="grid gap-3 px-4 py-3 sm:grid-cols-[minmax(12rem,22rem)_minmax(8rem,12rem)]">
          <Field label="Buscar lote o producto"><input className={fieldClass} onChange={(event) => setSearch(event.target.value)} type="search" value={search} /></Field>
          <Field label="Estado">
            <select className={fieldClass} onChange={(event) => setState(event.target.value)} value={state}>
              <option value="">Todos</option>
              {Object.entries(batchStateLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
        </div>
        <PdfReport className="px-4 pb-3" title="Lotes de producción"
          metadata={[`${filtered.length} lotes`, !!search.trim() && `Búsqueda: ${search.trim()}`,
            !!state && `Estado: ${batchStateLabels[state] ?? state}`]}>
          <Table
            empty={filtered.length ? undefined : 'No hay lotes para estos filtros.'}
            headings={['Lote', 'Producto', 'Fecha prevista', 'Estado', 'Objetivo', 'Obtenido', 'Responsable', 'Cierre', 'Acciones']}
          >
            {filtered.map((batch) => (
              <tr className="hover:bg-slate-50" key={batch.id}>
                <td className={`${cellClass} whitespace-nowrap font-mono text-xs`}>{batch.code}</td>
                <td className={`${cellClass} font-semibold text-slate-900`}>{batch.productName}</td>
                <td className={`${cellClass} whitespace-nowrap`}>{dateLabel(batch.productionDate)}</td>
                <td className={cellClass}><StateBadge value={batch.stateName} /></td>
                <td className={cellClass}>{numberFormatter.format(batch.targetUnits)}</td>
                <td className={cellClass}>{numberFormatter.format(batch.obtainedUnits)}</td>
                <td className={cellClass}>{batch.responsible}</td>
                <td className={`${cellClass} whitespace-nowrap`}>{dateLabel(batch.finishedAt)}</td>
                <td data-pdf-omit className={cellClass}><button className={secondaryClass} onClick={() => chooseBatch(batch.id)} type="button">Ver lote</button></td>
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
  batch, recipes, preview, pending, onClose, onSave,
}: {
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
  const requirements = useRequirements(preview, recipeId, Number(quantity))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void onSave({
      recipeId,
      targetUnits: Number(quantity),
      observations: String(data.get('observations') ?? '').trim(),
      productionDate: String(data.get('productionDate') ?? '') || undefined,
    })
  }

  const form = <>
    <form className="grid gap-3 p-4" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Producto y receta">
          <select className={fieldClass} onChange={(event) => setRecipeId(Number(event.target.value))} required value={recipeId || ''}>
            <option value="">Seleccioná una receta vigente</option>
            {recipes.map((entry) => <option key={entry.id} value={entry.id}>{entry.productName} · v{entry.version}</option>)}
          </select>
        </Field>
        <Field label={`Cantidad objetivo (${recipe?.unitCode ?? 'kg'})`}>
          <input className={fieldClass} min="0.001" onChange={(event) => setQuantity(event.target.value)} required step="0.001" type="number" value={quantity} />
        </Field>
        <Field label="Fecha prevista">
          <DateInput className={fieldClass} defaultValue={dateInputValue(batch?.productionDate)} name="productionDate" required />
        </Field>
      </div>
      <Field label="Observaciones"><textarea className={fieldClass} defaultValue={batch?.observations ?? ''} maxLength={500} name="observations" rows={2} /></Field>
      <div className="flex gap-2">
        <button className={primaryClass} disabled={pending || !recipeId} type="submit">Guardar borrador</button>
        <button className={secondaryClass} onClick={onClose} type="button">Volver</button>
      </div>
    </form>
    <Requirements {...requirements} />
  </>
  return batch ? <div className="border-t border-slate-200 bg-slate-50">{form}</div> : <Section title="Planificar lote">{form}</Section>
}

// Raw waste is part of total actual consumption. Discarded finished product never enters stock.
function FinishForm({
  batch, recipe, preview, pending, onClose, onSave,
}: {
  batch: BatchDetail
  recipe?: RecipeVersionRow
  preview: Props['preview']
  pending: boolean
  onClose: () => void
  onSave: (input: FinishInput) => Promise<void>
}) {
  const requirements = useRequirements(preview, batch.recipeId, batch.targetUnits)
  const [inputs, setInputs] = useState<Record<number, { actual?: string; waste?: string }>>({})
  const [obtained, setObtained] = useState(String(batch.targetUnits))
  const [productWaste, setProductWaste] = useState('')
  const productUnit = recipe?.unitCode ?? 'kg'
  const needsTotalLossReason = obtained !== '' && Number(obtained) === 0 && !(Number(productWaste) > 0)
  const hasConsumption = requirements.rows.some((row) => Number(inputs[row.itemId]?.actual ?? row.requiredQuantity) > 0)
  const hasMissingStock = requirements.rows.some((row) => Number(inputs[row.itemId]?.actual ?? row.requiredQuantity) > row.currentStock)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const discarded = Number(productWaste)
    void onSave({
      obtainedUnits: Number(obtained),
      totalLossReason: String(data.get('totalLossReason') ?? '').trim() || undefined,
      observations: String(data.get('observations') ?? '').trim(),
      consumptions: requirements.rows.map((row) => ({
        itemId: row.itemId,
        actual: Number(inputs[row.itemId]?.actual ?? row.requiredQuantity),
        waste: Number(inputs[row.itemId]?.waste ?? 0),
        reason: String(data.get(`reason-${row.itemId}`) ?? '').trim(),
      })),
      productWaste: discarded > 0 ? { quantity: discarded, reason: String(data.get('productWasteReason') ?? '').trim() } : undefined,
    })
  }

  return (
    <form className="grid gap-4 border-t border-slate-200 bg-slate-50 p-4" onSubmit={submit}>
      <h3 className="font-semibold text-slate-900">Cierre de producción</h3>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Field label={`Producto apto obtenido (${productUnit})`}>
          <input className={fieldClass} value={obtained} onChange={(event) => setObtained(event.target.value)} min="0" name="obtainedUnits" required step="0.001" type="number" />
        </Field>
        <Field label={`Producto descartado (${productUnit})`}>
          <input className={fieldClass} min="0" onChange={(event) => setProductWaste(event.target.value)} step="0.001" type="number" value={productWaste} />
        </Field>
        {needsTotalLossReason && <Field label="Motivo de la pérdida total">
          <input className={fieldClass} maxLength={300} name="totalLossReason" required />
        </Field>}
        {Number(productWaste) > 0 && <Field label="Causa del descarte">
          <input className={fieldClass} maxLength={300} name="productWasteReason" required />
        </Field>}
      </div>
      {requirements.loading && <p className="text-sm text-slate-500" role="status">Cargando insumos de la receta…</p>}
      {requirements.error && <p className="text-sm text-slate-700" role="alert">{requirements.error}</p>}
      {requirements.rows.map((row) => {
        const actual = inputs[row.itemId]?.actual ?? String(row.requiredQuantity)
        const waste = inputs[row.itemId]?.waste ?? ''
        const insufficient = Number(actual) > row.currentStock
        const reasonRequired = Number(actual) !== row.requiredQuantity || Number(waste) > 0
        const quantityStep = row.unitCode === 'u' ? '1' : '0.001'
        return (
          <fieldset className="grid gap-3 rounded-md border border-slate-200 bg-white p-3 sm:grid-cols-2 xl:grid-cols-3" key={row.itemId}>
            <legend className="px-1 text-sm font-bold text-slate-900">{row.itemName}</legend>
            <p className="text-sm text-slate-600 sm:col-span-2 xl:col-span-3">
              Estimado {quantityLabel(row.requiredQuantity, row.unitCode)} · Disponible {quantityLabel(row.currentStock, row.unitCode)}
              {insufficient && <span className="ml-2 font-semibold">Stock insuficiente</span>}
            </p>
            <Field label={`Consumo real total (${row.unitCode})`}>
              <input
                className={fieldClass}
                min="0"
                onChange={(event) => setInputs((current) => ({ ...current, [row.itemId]: { ...current[row.itemId], actual: event.target.value } }))}
                required step={quantityStep} type="number" value={actual}
              />
            </Field>
            <Field label={`Merma incluida en el consumo (${row.unitCode})`}>
              <input
                className={fieldClass}
                max={actual || '0'} min="0"
                onChange={(event) => setInputs((current) => ({ ...current, [row.itemId]: { ...current[row.itemId], waste: event.target.value } }))}
                step={quantityStep} type="number" value={waste}
              />
            </Field>
            <Field label={reasonRequired ? 'Motivo de diferencia o merma' : 'Motivo (opcional)'}>
              <input className={fieldClass} maxLength={300} name={`reason-${row.itemId}`} required={reasonRequired} />
            </Field>
          </fieldset>
        )
      })}
      <Field label="Observaciones"><textarea className={fieldClass} defaultValue={batch.observations ?? ''} maxLength={500} name="observations" rows={2} /></Field>
      {requirements.rows.length > 0 && !hasConsumption && <p className="text-sm text-slate-600">Ingresá un consumo positivo en al menos un insumo.</p>}
      <div className="flex gap-2">
        <button className={primaryClass} disabled={pending || hasMissingStock || !hasConsumption} type="submit">Confirmar cierre</button>
        <button className={secondaryClass} onClick={onClose} type="button">Volver</button>
      </div>
    </form>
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
    <PdfReport className="px-4 py-2" title={`Trazabilidad del lote ${batch.code}`}
      metadata={[batch.productName, `Receta v${batch.recipeVersion}`, `Fecha prevista ${dateLabel(batch.productionDate ?? batch.createdAt)}`]}>
      <div className="grid gap-3 border-t border-slate-200">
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
        {batch.productWaste && <p className="px-4 text-sm text-slate-700">Producto descartado · {quantityLabel(batch.productWaste.quantity, 'kg')} · {batch.productWaste.reason}</p>}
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
