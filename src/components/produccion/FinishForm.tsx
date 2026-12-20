import { useState } from 'react'
import type { StockBatch, FinishBatchForm, StockInventoryRow } from '../../application/stockApi'
import { yieldEstimate } from '../../domain/yield'
import { Field, fieldClass, primaryClass, secondaryClass, quantityLabel } from '../stock/StockControls'
import { accountingMoney } from '../../application/accountingApi'

interface Props {
  batch: StockBatch
  inventory: StockInventoryRow[]
  pending: boolean
  mayConsume: boolean
  rectify: boolean
  onSave: (input: FinishBatchForm) => Promise<void>
  onClose: () => void
}
export default function FinishForm({ batch, inventory, pending, mayConsume, rectify, onSave, onClose }: Props) {
  const initial = batch.consumptions.find((line) => line.waste)
  const [source, setSource] = useState(initial?.itemId ?? 0)
  const [loss, setLoss] = useState(String(initial?.waste ?? batch.productWaste?.quantity ?? 0))
  const [reason, setReason] = useState(initial?.reason ?? batch.productWaste?.reason ?? '')
  const [obtained, setObtained] = useState<string | undefined>(rectify ? String(batch.obtainedUnits) : undefined)
  const [adjustments, setAdjustments] = useState<Record<number, string>>({})
  const [unrecovered, setUnrecovered] = useState<Record<number, string>>({})
  const [abort, setAbort] = useState(false)
  const values = abort ? unrecovered : adjustments
  const unit = batch.unit
  const rows = batch.consumptions.map((c) => {
    const item = inventory.find((i) => i.id === c.itemId)
    return {
      ...c,
      actual: Number(values[c.itemId] ?? (abort ? 0 : (c.actual ?? c.estimated))),
      fractional: c.unitCode !== 'u',
      waste: source === c.itemId ? Number(loss) : 0,
      item,
    }
  })
  const outcome = yieldEstimate(batch.targetUnits, source ? 0 : Number(loss), rows, unit !== 'u')
  const affected = rows.find((c) => c.itemId === source)
  const result = abort ? '0' : (obtained ?? String(outcome.estimate))
  function adjust(id: number, value: string) {
    if (abort) setUnrecovered({ ...unrecovered, [id]: value })
    else setAdjustments({ ...adjustments, [id]: value })
  }
  return (
    <form
      className="space-y-4 border-t p-4"
      onSubmit={(event) => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        void onSave({
          obtainedUnits: Number(result),
          abort,
          observations: String(data.get('notes') ?? ''),
          productWaste: !source && Number(loss) > 0 ? { quantity: Number(loss), reason } : undefined,
          consumptions: rows.map((r) => ({
            itemId: r.itemId,
            actual: r.actual,
            waste: r.waste,
            reason: r.waste ? reason : undefined,
          })),
          revision: batch.revision,
          reason: rectify ? String(data.get('reason')) : undefined,
        })
      }}
    >
      <h3 className="font-bold">
        {abort ? 'Cancelar producción' : rectify ? 'Rectificar cierre' : 'Finalizar producción'} ·{' '}
        {batch.productName}
      </h3>
      <div className="flex flex-wrap gap-4 items-end">
        {!abort && (
          <Field label={'Resultado real (' + unit + ')'}>
            <input
              className={fieldClass}
              value={result}
              onChange={(e) => setObtained(e.target.value)}
              type="number"
              min="0"
              required
              step={unit === 'u' ? 1 : 0.001}
            />
          </Field>
        )}
        {!abort &&
          [-1, 1].map((n) => (
            <button
              key={n}
              type="button"
              className={secondaryClass}
              onClick={() => setObtained(String(Math.max(0, Number(result) + n)))}
            >
              {n < 0 ? '−1' : '+1'}
            </button>
          ))}
        <div className="text-sm">
          Plan · {quantityLabel(batch.targetUnits, unit)}
          <br />
          Estimación ·{' '}
          {outcome.comparable
            ? quantityLabel(outcome.estimate, unit)
            : 'Insumo indivisible, verificá el resultado real'}
          {batch.cost !== undefined && (
            <p>
              Costo de referencia · {accountingMoney.format(batch.cost)}/{unit}
            </p>
          )}
        </div>
        {obtained !== undefined && !abort && outcome.comparable && (
          <button className={secondaryClass} type="button" onClick={() => setObtained(undefined)}>
            Usar estimación
          </button>
        )}
      </div>
      {abort && <p>Indicá solo lo que se consumió o perdió. Lo recuperado ya está en stock.</p>}
      {!abort && Number(result) !== outcome.estimate && (
        <p className="text-amber-800" role="status">
          {Number(result) === 0
            ? 'Tanda fallida, sin ingreso de producto.'
            : 'El resultado difiere de la estimación.'}
        </p>
      )}
      <details open={rectify || undefined}>
        <summary className="cursor-pointer font-semibold">
          Merma opcional · {quantityLabel(Number(loss), affected?.unitCode ?? unit)}
        </summary>
        <div className="grid gap-3 py-2 sm:grid-cols-3">
          <Field label="Material perdido">
            <select
              className={fieldClass}
              value={source}
              onChange={(e) => {
                setSource(Number(e.target.value))
                setLoss('0')
              }}
            >
              <option value="0">Producto terminado</option>
              {rows.map((r) => (
                <option key={r.itemId} value={r.itemId}>
                  {r.itemName}
                </option>
              ))}
            </select>
          </Field>
          <Field label={'Pérdida (' + (affected?.unitCode ?? unit) + ')'}>
            <input
              type="number"
              className={fieldClass}
              min="0"
              step={(affected?.unitCode ?? unit) === 'u' ? 1 : 0.001}
              value={loss}
              onChange={(e) => setLoss(e.target.value)}
            />
          </Field>
          <datalist id="waste-reasons">
            {batch.reasons?.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
          <Field label="Motivo opcional">
            <input
              className={fieldClass}
              maxLength={300}
              list="waste-reasons"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        </div>
        {Number(loss) > 0 && (
          <p>Base de comparación · {quantityLabel(outcome.base, affected?.unitCode ?? unit)}</p>
        )}
        {!abort && affected && Number(loss) > 0 && mayConsume && (
          <button
            type="button"
            className={secondaryClass}
            onClick={() => adjust(source, String(Number((affected.estimated + Number(loss)).toFixed(3))))}
          >
            Reponer {quantityLabel(Number(loss), affected.unitCode)}
          </button>
        )}
      </details>
      <div className="rounded-md bg-slate-50 p-3 text-sm">
        <strong>Salidas de insumos · incluyen merma y reposición</strong>
        {rows.map((r) => (
          <div key={r.itemId} className="grid gap-2 border-b py-2 sm:grid-cols-3 items-center">
            <span>
              {r.itemName} · plan {quantityLabel(r.estimated, r.unitCode)}
            </span>
            <span>
              Disponible {quantityLabel(r.item?.currentStock ?? 0, r.unitCode)}{' '}
              {r.actual > (r.item?.currentStock ?? 0) && !rectify && (
                <strong className="text-red-700">
                  {' '}
                  · Faltan {quantityLabel(r.actual - (r.item?.currentStock ?? 0), r.unitCode)}
                </strong>
              )}
            </span>
            {mayConsume ? (
              <Field label={'Consumo real (' + r.unitCode + ')'}>
                <input
                  className={fieldClass}
                  type="number"
                  min={r.waste}
                  step={r.fractional ? 0.001 : 1}
                  required
                  value={values[r.itemId] ?? (abort ? '' : r.actual)}
                  onChange={(e) => adjust(r.itemId, e.target.value)}
                />
              </Field>
            ) : (
              quantityLabel(r.actual, r.unitCode)
            )}
          </div>
        ))}
        {rows.some((r) => r.actual - r.waste !== r.estimated) && (
          <p className="pt-2 text-amber-800">Revisá las proporciones. El consumo útil difiere del plan.</p>
        )}
        <p className="mt-2 font-bold">Ingreso de producto · {quantityLabel(Number(result), unit)}</p>
      </div>
      <details>
        <summary>Observaciones</summary>
        <textarea className={fieldClass} name="notes" maxLength={500} defaultValue={batch.observations} />
      </details>
      {rectify && (
        <Field label="Motivo de rectificación">
          <input className={fieldClass} name="reason" maxLength={300} required />
        </Field>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primaryClass} disabled={pending}>
          {abort ? 'Confirmar cancelación' : rectify ? 'Guardar rectificación' : 'Finalizar'}
        </button>
        {rectify ? (
          <button type="button" className={secondaryClass} onClick={onClose}>
            Volver
          </button>
        ) : (
          mayConsume && (
            <button type="button" className={secondaryClass} onClick={() => setAbort(!abort)}>
              {abort ? 'Volver al cierre' : 'Cancelar producción'}
            </button>
          )
        )}
      </div>
    </form>
  )
}
