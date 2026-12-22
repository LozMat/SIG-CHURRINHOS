import { useListActivity } from '../../application/activity'
import { usePanelNavigation } from '../ui/usePanelNavigation'
import Search from '../ui/Search'
import {matches} from '../../lib/search'
import { PdfReport } from '../ui/PdfReport'
import { useState, type FormEvent } from 'react'
import type { ManualMovementForm, StockMovementRow } from '../../application/stockApi'
import DateInput from '../ui/DateInput'
import type { InventoryItem, InventoryUnit } from './InventoryCatalog'
import {
  cellClass, dateInputValue, dateLabel, exportCsv, Field, fieldClass, Notice, primaryClass, quantityLabel,
  secondaryClass, Section, Table, useOperation,
} from './StockControls'

type ManualKind = ManualMovementForm['kind']
type OperationKind = ManualKind | 'ANULACION'

export type InventoryMovement = StockMovementRow & { lotCode?: string }
export type MovementInput = ManualMovementForm

const movementLabels: Record<string, string> = {
  STOCK_INICIAL: 'Stock inicial',
  ENTRADA_MANUAL: 'Entrada manual',
  SALIDA_MANUAL: 'Salida manual',
  MERMA: 'Merma',
  AJUSTE: 'Ajuste',
  ANULACION: 'Anulación',
  PRODUCCION_CONSUMO: 'Consumo de producción',
  PRODUCCION_INGRESO: 'Ingreso de producción',
  COMPRA: 'Compra',
  VENTA: 'Venta',
  COMPRA_INGRESO: 'Compra',
  VENTA_SALIDA: 'Venta',
  COMPRA_ANULACION: 'Compra anulada',
  VENTA_ANULACION: 'Venta anulada',
}
const manualKinds: ManualKind[] = ['STOCK_INICIAL', 'ENTRADA_MANUAL', 'SALIDA_MANUAL', 'MERMA']

export function movementKindLabel(kind: string) {
  return movementLabels[kind] ?? kind
}

interface Props {
  negative?:boolean
  items: InventoryItem[]
  units: InventoryUnit[]
  movements: InventoryMovement[]
  initialSearch: string
  mayRegister: boolean
  mayAdjust: boolean
  mayViewHistory: boolean
  onSave: (input: MovementInput) => Promise<unknown>
  onCancelMovement?: (id: number, reason: string) => Promise<unknown>
  onDataChange: () => void
}

export default function InventoryMovements({
  negative,items, units, movements, initialSearch, mayRegister, mayAdjust, mayViewHistory, onSave, onCancelMovement, onDataChange,
}: Props) {
  const history = usePanelNavigation(initialSearch || null)
  const [search, setSearch] = useState(initialSearch)
  const [kind, setKind] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const listActivity = useListActivity('MovimientosStock', search, { movimiento: kind, desde: from, hasta: to })
  const [showForm, setShowForm] = useState(false)
  const [selected, setSelected] = useState<InventoryMovement | null>(null)
  const panel = usePanelNavigation(showForm ? selected?.id ?? 'new' : null)
  const operation = useOperation(onDataChange)
  const availableKinds = [
    ...(mayRegister ? manualKinds : []),
    ...(mayAdjust ? ['AJUSTE' as const] : []),
    ...(mayAdjust && onCancelMovement ? ['ANULACION' as const] : []),
  ]
  const kindOptions = [...new Set(movements.map((movement) => movement.kind))]

  // Saldo anterior y posterior corresponden al orden registrado, incluso al informar una fecha anterior.
  const sorted = [...movements].sort((left, right) => right.id - left.id)
  const filtered = sorted.filter((movement) => {
    const reference = movementReference(movement)
    const text = [movement.itemCode, movement.itemName, movement.reason, movement.id, reference].join(' ').toLocaleLowerCase()
    const date = dateInputValue(movement.occurredAt)
    return (!kind || movement.kind === kind) && (!from || date >= from) && (!to || date <= to) && matches(search,text,movement.userName)
  })

  function download() {
    exportCsv('MovimientosStock', 'movimientos-stock.csv', [
      ['Fecha del movimiento', 'Fecha de registro', 'Artículo', 'Tipo', 'Dirección', 'Cantidad', 'Unidad', 'Saldo anterior', 'Saldo posterior', 'Referencia', 'Usuario', 'Motivo'],
      ...filtered.map((movement) => [
        dateLabel(movement.occurredAt), dateLabel(movement.recordedAt), movement.itemName, movementKindLabel(movement.kind),
        movement.direction, movement.quantity, movement.unitCode, movement.previousBalance ?? '', movement.nextBalance ?? '',
        movementReference(movement), movement.userName, movement.reason,
      ]),
    ])
  }

  return (
    <div {...listActivity} {...history.target} role="region" aria-label="Historial de stock" className="grid grid-cols-1 gap-4">
      <Notice notice={operation.notice} />
      {showForm && availableKinds.length > 0 && (
        <div {...panel.target} role="region" aria-label="Movimiento de stock"><MovementForm
          items={items}
          negative={negative}
          kinds={availableKinds}
          movements={sorted}
          onClose={() => { panel.back(); setShowForm(false); setSelected(null) }}
          onSave={async (input, cancellation) => {
            const relatedId = input.relatedMovementId
            const save = cancellation && onCancelMovement && relatedId
              ? () => onCancelMovement(relatedId, input.reason)
              : () => onSave(input)
            if (await operation.run(save, cancellation ? 'Anulación registrada con un contramovimiento.' : 'Movimiento de stock registrado.')) {
              setShowForm(false)
              setSelected(null)
            }
          }}
          pending={operation.pending}
          selected={selected}
          units={units}
          key={selected?.id ?? 'new'}
        /></div>
      )}
      <Section
        title={mayViewHistory ? 'Trazabilidad de stock' : 'Movimientos de stock'}
        actions={<div className="flex flex-wrap gap-2">
          {mayViewHistory && <button className={secondaryClass} disabled={!filtered.length} onClick={download} type="button">Exportar CSV</button>}
          {availableKinds.length > 0 && <button className={primaryClass} onClick={event => { panel.open(event.currentTarget); setSelected(null); setShowForm(true) }} type="button">Nuevo movimiento</button>}
        </div>}
      >
        {mayViewHistory && <>
          <div className="grid gap-3 px-4 py-3 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr]">
            <Field label="Artículo, lote o referencia">
              <input className={fieldClass} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre, código o número" type="search" value={search} />
            </Field>
            <Field label="Tipo de movimiento">
              <select className={fieldClass} onChange={(event) => setKind(event.target.value)} value={kind}>
                <option value="">Todos</option>
                {kindOptions.map((value) => <option key={value} value={value}>{movementKindLabel(value)}</option>)}
              </select>
            </Field>
            <Field label="Desde"><DateInput className={fieldClass} max={to || undefined} onChange={(event) => setFrom(event.target.value)} value={from} /></Field>
            <Field label="Hasta"><DateInput className={fieldClass} min={from || undefined} onChange={(event) => setTo(event.target.value)} value={to} /></Field>
          </div>
          <PdfReport kind="MovimientosStock" className="px-4 pb-3" title="Trazabilidad de stock"
            metadata={[`${filtered.length} movimientos`, !!search.trim() && `Búsqueda: ${search.trim()}`,
              !!kind && `Tipo: ${movementKindLabel(kind)}`, !!from && `Desde ${dateLabel(from)}`, !!to && `Hasta ${dateLabel(to)}`]}>
            <Table
              empty={filtered.length ? undefined : 'No se encontraron movimientos para estos filtros.'}
              headings={['Fecha del movimiento', 'Artículo', 'Tipo', 'Cantidad', 'Saldo anterior', 'Saldo posterior', 'Origen', 'Usuario y motivo', ...(mayAdjust ? ['Acciones'] : [])]}
            >
              {filtered.map((movement) => (
                <tr className="hover:bg-slate-50" key={movement.id}>
                  <td className={`${cellClass} whitespace-nowrap`}>
                    {dateLabel(movement.occurredAt)}
                    {dateInputValue(movement.occurredAt) !== dateInputValue(movement.recordedAt) && (
                      <span className="mt-1 block text-xs text-slate-500">Registrado {dateLabel(movement.recordedAt)}</span>
                    )}
                  </td>
                  <td className={cellClass}>
                    <span className="block font-semibold text-slate-900">{movement.itemName}</span>
                    <span className="font-mono text-xs text-slate-500">{movement.itemCode}</span>
                  </td>
                  <td className={cellClass}>{movementKindLabel(movement.kind)}</td>
                  <td className={`${cellClass} whitespace-nowrap font-semibold`}>
                    {movement.direction === 'ENTRADA' ? '+' : '−'}{quantityLabel(movement.quantity, movement.unitCode)}
                  </td>
                  <td className={`${cellClass} whitespace-nowrap`}>{movement.previousBalance == null ? '—' : quantityLabel(movement.previousBalance, movement.unitCode)}</td>
                  <td className={`${cellClass} whitespace-nowrap`}>{movement.nextBalance == null ? '—' : quantityLabel(movement.nextBalance, movement.unitCode)}</td>
                  <td className={cellClass}>
                    {movementReference(movement)}
                    <span className="block font-mono text-xs text-slate-500">Mov. #{movement.id}</span>
                  </td>
                  <td className={cellClass}>
                    <span className="block font-semibold">{movement.userName}</span>
                    <span className="text-xs text-slate-500">{movement.reason}</span>
                  </td>
                  {mayAdjust && <td data-pdf-omit className={cellClass}>
                    {canCorrectManually(movement) && <button className={secondaryClass} onClick={event => { panel.open(event.currentTarget); setSelected(movement); setShowForm(true) }} type="button">Corregir</button>}
                  </td>}
                </tr>
              ))}
            </Table>
          </PdfReport>
        </>}
      </Section>
    </div>
  )
}

function movementReference(movement: InventoryMovement) {
  const source = [movement.originType, movement.originId ? `#${movement.originId}` : null].filter(Boolean).join(' ')
  return [source, movement.lotCode, movement.reference, movement.relatedMovementId ? `Mov. #${movement.relatedMovementId}` : null].filter(Boolean).join(' · ') || '—'
}

function canCorrectManually(movement: InventoryMovement) {
  return !movement.originId && movement.kind !== 'ANULACION'
}

// Corrections always preserve a source movement and show direction before the user confirms.
function MovementForm({
  items, units, movements, kinds, selected, onSave, onClose, pending, negative,
}: {
  items: InventoryItem[]
  units: InventoryUnit[]
  movements: InventoryMovement[]
  kinds: OperationKind[]
  negative?:boolean
  selected: InventoryMovement | null
  onSave: (input: MovementInput, cancellation: boolean) => Promise<void>
  onClose: () => void
  pending: boolean
}) {
  const [kind, setKind] = useState<OperationKind>(selected && kinds.includes('AJUSTE') ? 'AJUSTE' : kinds[0])
  const [itemId, setItemId] = useState(String(selected?.itemId ?? items.find((item) => item.code === selected?.itemCode)?.id ?? ''))
  const [relatedId, setRelatedId] = useState(String(selected?.id ?? ''))
  const [direction, setDirection] = useState<MovementInput['direction']>('ENTRADA')
  const [quantity, setQuantity] = useState('')
  const [countByPhysicalStock, setCountByPhysicalStock] = useState(false)
  const correction = kind === 'AJUSTE' || kind === 'ANULACION'
  const cancellation = kind === 'ANULACION'
  const item = items.find((candidate) => candidate.id === Number(itemId))
  const eligibleItems = items.filter((candidate) => (candidate.active || cancellation)
    && (kind !== 'STOCK_INICIAL' || !movements.some((movement) => movement.itemId === candidate.id)))
  const cancelled = new Set(movements.filter((movement) => movement.kind === 'ANULACION').map((movement) => movement.relatedMovementId))
  const itemMovements = movements.filter((movement) => movement.itemId === item?.id && canCorrectManually(movement)
    && (!cancellation || !cancelled.has(movement.id)))
  const related = itemMovements.find((movement) => movement.id === Number(relatedId))
  const quantityStep = units.find((unit) => unit.code === item?.unit)?.allowsDecimals === false ? '1' : '0.001'
  const delta = Math.round((Number(quantity) - Number(item?.currentStock ?? 0)) * 1000) / 1000
  const resolvedDirection = kind === 'SALIDA_MANUAL' || kind === 'MERMA'
    || (cancellation && related?.direction === 'ENTRADA') || (kind === 'AJUSTE' && (countByPhysicalStock ? delta < 0 : direction === 'SALIDA'))
    ? 'SALIDA'
    : 'ENTRADA'

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const reason = String(values.get('reason') ?? '').trim()
    const occurredAt = String(values.get('occurredAt') ?? '')
    const reference = String(values.get('reference') ?? '').trim()
    void onSave({
      itemId: Number(itemId),
      kind: cancellation ? 'AJUSTE' : kind,
      direction: resolvedDirection,
      quantity: cancellation ? related?.quantity ?? 0 : countByPhysicalStock && kind === 'AJUSTE' ? Math.abs(delta) : Number(quantity),
      countedStock: countByPhysicalStock && kind === 'AJUSTE' ? Number(quantity) : undefined,
      reason,
      relatedMovementId: correction ? related?.id : undefined,
      occurredAt: occurredAt || undefined,
      reference: reference || undefined,
    }, cancellation)
  }

  return (
    <Section title="Registrar movimiento de stock">
      <form className="grid gap-3 p-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Tipo">
            <select className={fieldClass} onChange={(event) => setKind(event.target.value as OperationKind)} value={kind}>
              {kinds.map((value) => <option key={value} value={value}>{value === 'ANULACION' ? 'Anular movimiento' : movementLabels[value]}</option>)}
            </select>
          </Field>
          <Search label="Artículo" required entity="local" value={item} consume={kind==='SALIDA_MANUAL'||kind==='MERMA'}
            options={eligibleItems.map(i=>({...i,stock:i.currentStock,minimum:i.minimumStock}))} allowNegative={negative}
            onChange={entry=>{setItemId(String(entry?.id??''));setRelatedId('')}}/>
          {correction && <Field label="Movimiento original">
            <select className={fieldClass} onChange={(event) => setRelatedId(event.target.value)} required value={relatedId}>
              <option value="">Seleccioná el movimiento</option>
              {itemMovements.map((movement) => (
                <option key={movement.id} value={movement.id}>#{movement.id} · {movementKindLabel(movement.kind)} · {quantityLabel(movement.quantity, movement.unitCode)}</option>
              ))}
            </select>
          </Field>}
          {kind === 'AJUSTE' && !countByPhysicalStock && <Field label="Dirección">
            <select className={fieldClass} onChange={(event) => setDirection(event.target.value as MovementInput['direction'])} value={direction}>
              <option value="ENTRADA">Entrada</option>
              <option value="SALIDA">Salida</option>
            </select>
          </Field>}
          {!cancellation && <Field label={`${kind === 'AJUSTE' && countByPhysicalStock ? 'Existencia física' : 'Cantidad'}${item ? ` (${item.unit})` : ''}`}>
            <input className={fieldClass} min={kind === 'AJUSTE' && countByPhysicalStock ? '0' : quantityStep} onChange={(event) => setQuantity(event.target.value)} required step={quantityStep} type="number" value={quantity} />
          </Field>}
          {!cancellation && <Field label="Fecha (opcional)">
            <DateInput className={fieldClass} max={dateInputValue()} name="occurredAt" />
          </Field>}
          {!correction && <Field label="Referencia (opcional)"><input className={fieldClass} maxLength={100} name="reference" /></Field>}
        </div>
        {kind === 'AJUSTE' && <label className="flex items-center gap-2 text-sm text-slate-700">
          <input checked={countByPhysicalStock} onChange={(event) => setCountByPhysicalStock(event.target.checked)} type="checkbox" />
          Calcular diferencia desde un conteo físico
        </label>}
        {item && <p className="text-sm text-slate-600">
          Saldo actual {quantityLabel(item.currentStock, item.unit)}
          {resolvedDirection==='SALIDA'&&!correction&&Number(quantity)>item.currentStock&&<strong className="ml-2 text-red-700">
            Saldo proyectado {quantityLabel(item.currentStock-Number(quantity),item.unit)} · {negative?'Excepción de stock':'Stock insuficiente'}
          </strong>}
          {kind === 'AJUSTE' && countByPhysicalStock && quantity !== '' && <> · {delta === 0 ? 'Sin diferencia' : `${resolvedDirection === 'ENTRADA' ? 'Entrada' : 'Salida'} de ${quantityLabel(Math.abs(delta), item.unit)}`}</>}
          {cancellation && related && <> · Se registrará {resolvedDirection === 'ENTRADA' ? 'una entrada' : 'una salida'} de {quantityLabel(related.quantity, item.unit)}</>}
        </p>}
        <Field label="Motivo"><textarea className={fieldClass} maxLength={300} name="reason" required rows={2} /></Field>
        <div className="flex gap-2">
          <button className={primaryClass} disabled={pending || !eligibleItems.some((candidate) => candidate.id === item?.id)
            || (correction && !related) || (kind === 'AJUSTE' && countByPhysicalStock && !delta)} type="submit">
            {cancellation ? 'Confirmar anulación' : 'Confirmar movimiento'}
          </button>
          <button className={secondaryClass} onClick={onClose} type="button">Volver</button>
        </div>
      </form>
    </Section>
  )
}
