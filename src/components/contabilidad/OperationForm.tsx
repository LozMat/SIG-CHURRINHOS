import { useRef, useState, type FormEvent } from 'react'
import {
  accountingMoney, currentAccountingDate, type AccountingCatalog, type Discount, type Frequency,
  type Operation, type OperationInput, type OperationLine, type OperationType, type PaymentMethod,
} from '../../application/accountingApi'
import { shiftDays } from '../../domain/operatingCalendar'
import { numberFormatter } from '../../lib/format'
import { FormNotice } from '../seguridad/AccountFields'
import { useActionFeedback } from '../seguridad/useActionFeedback'
import { Field, PaymentSelect, Select, card, inputClass, operationLabels, optionalNumber, optionalString, primary, secondary } from './AccountingControls'
import OperationQuantityField from './OperationQuantityField'

type DraftLine = { key: number; itemId: string; concept: string; quantity: string; price: string; extras: string }

function newLine(key: number): DraftLine {
  return { key, itemId: '', concept: '', quantity: '1', price: '', extras: '' }
}

interface OperationFormProps {
  type: OperationType
  catalog: AccountingCatalog
  operations: Operation[]
  onSave: (operation: OperationInput) => Promise<void>
  onClose: () => void
}

export default function OperationForm({ type, catalog, operations, onSave, onClose }: OperationFormProps) {
  const lineSequence = useRef(1)
  const [lines, setLines] = useState(() => [newLine(0)])
  const [condition, setCondition] = useState('CONTADO')
  const [discountType, setDiscountType] = useState<Discount['type'] | ''>('')
  const [discountValue, setDiscountValue] = useState('')
  const [shipping, setShipping] = useState(false)
  const [shippingCharge, setShippingCharge] = useState('')
  const [amount, setAmount] = useState('')
  const [expenseDate, setExpenseDate] = useState(currentAccountingDate)
  const [frequency, setFrequency] = useState('')
  const { busy, message, error, perform } = useActionFeedback()
  const isTrade = type === 'COMPRA' || type === 'VENTA'
  const isSale = type === 'VENTA'
  const items = catalog.items.filter((item) => item.kind === (isSale ? 'PRODUCTO_TERMINADO' : 'MATERIA_PRIMA'))
  const eligibleCategories = catalog.categories.filter((category) => category.type === type)
  const subtotalCents = lines.reduce((total, line) => total + Math.round(Number(line.quantity) * Number(line.price) * 100 + Number(line.extras) * 100), 0)
  const discountCents = discountType === 'PORCENTAJE' ? Math.round(subtotalCents * Number(discountValue) / 100) : Math.round(Number(discountValue) * 100)
  const finalCents = isTrade ? subtotalCents - (discountType ? discountCents : 0) + (shipping ? Math.round(Number(shippingCharge) * 100) : 0) : Math.round(Number(amount) * 100)

  function patchLine(key: number, patch: Partial<DraftLine>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line))
  }

  function lineValues(): OperationLine[] {
    return lines.map((line) => ({
      itemId: line.itemId ? Number(line.itemId) : undefined,
      concept: line.concept.trim() || undefined,
      quantity: Number(line.quantity),
      price: Number(line.price),
      extras: Number(line.extras),
    }))
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void perform(async () => {
      const data: OperationInput = {
        type,
        date: String(form.get('date')),
        paymentMethod: form.get('paymentMethod') as PaymentMethod,
        reference: optionalString(form, 'reference'),
        notes: optionalString(form, 'notes'),
      }
      if (isTrade) {
        data.party = optionalString(form, 'party')
        data.condition = condition
        data.paid = optionalNumber(form, 'paid')
        data.lines = lineValues()
        if (isSale && discountType) data.discount = { type: discountType, value: Number(discountValue) }
        if (isSale && shipping) data.shipping = { address: optionalString(form, 'address'), charged: Number(shippingCharge), cost: optionalNumber(form, 'shippingCost') ?? 0 }
      } else {
        data.concept = optionalString(form, 'concept')
        data.categoryId = optionalNumber(form, 'categoryId')
        data.amount = Number(amount)
        data.linkedOperationId = optionalNumber(form, 'linkedOperationId')
        data.frequency = optionalString(form, 'frequency') as Frequency | undefined
        data.firstDueDate = optionalString(form, 'firstDueDate')
      }
      await onSave(data)
    }, 'Operación registrada.')
  }

  return (
    <form className={card} onSubmit={submit}>
      <h2 className="mb-4 text-lg font-bold text-slate-950">Registrar {operationLabels[type].toLocaleLowerCase('es-AR')}</h2>
      <fieldset disabled={busy} className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {type === 'EGRESO' ? <Field label="Fecha" name="date" type="date" value={expenseDate} onChange={(event) => setExpenseDate(event.target.value)} required />
            : <Field label="Fecha" name="date" type="date" defaultValue={currentAccountingDate()} required />}
          {isTrade && <Field label={isSale ? 'Cliente (opcional)' : 'Proveedor'} name="party" required={!isSale} maxLength={150} />}
          {!isTrade && <Select label="Categoría" name="categoryId" required defaultValue=""><option value="" disabled>Elegí una categoría</option>{eligibleCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</Select>}
          {!isTrade && <Field label="Concepto" name="concept" required maxLength={200} />}
          <Field label="Comprobante o referencia" name="reference" maxLength={100} />
          <PaymentSelect name="paymentMethod" required />
        </div>
        {isTrade && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-950">{isSale ? 'Productos vendidos' : 'Ítems de la compra'}</h3>
            {lines.map((line, index) => {
              const item = items.find(({ id }) => id === Number(line.itemId))
              return (
                <fieldset className="space-y-2 rounded-md border border-slate-200 p-3" key={line.key}>
                  <legend className="px-1 text-xs font-semibold text-slate-500">Ítem {index + 1}</legend>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                    <Select label={isSale ? 'Producto' : 'Artículo inventariable'} required={isSale} value={line.itemId} onChange={(event) => {
                      const selected = items.find(({ id }) => id === Number(event.target.value))
                      patchLine(line.key, { itemId: event.target.value, price: selected && !isSale && selected.referenceCost ? String(selected.referenceCost) : line.price })
                    }}>
                      <option value="">{isSale ? 'Elegí un producto' : 'Servicio o compra sin inventario'}</option>
                      {items.map(({ id, name, code }) => <option key={id} value={id}>{name} · {code}</option>)}
                    </Select>
                    {!isSale && <Field label="Concepto" required={!line.itemId} value={line.concept} maxLength={200} onChange={(event) => patchLine(line.key, { concept: event.target.value })} />}
                    <OperationQuantityField unit={item?.unit} value={line.quantity} onChange={(quantity) => patchLine(line.key, { quantity })} />
                    <Field label="Precio unitario" type="number" min="0" step="0.01" required value={line.price} onChange={(event) => patchLine(line.key, { price: event.target.value })} />
                    {!isSale && <Field label="Impuestos y gastos asociados" type="number" min="0" step="0.01" value={line.extras} onChange={(event) => patchLine(line.key, { extras: event.target.value })} />}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                    <span>{item && isSale ? `Disponible: ${numberFormatter.format(item.currentStock)} ${item.unit}` : `Subtotal: ${accountingMoney.format(Number(line.quantity) * Number(line.price) + Number(line.extras))}`}</span>
                    {lines.length > 1 && <button className={secondary} type="button" onClick={() => setLines((current) => current.filter(({ key }) => key !== line.key))}>Quitar ítem</button>}
                  </div>
                </fieldset>
              )
            })}
            <button className={secondary} type="button" onClick={() => { const next = newLine(lineSequence.current++); setLines((current) => [...current, next]) }}>Agregar ítem</button>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {isTrade && <Select label="Condición de pago" name="condition" value={condition} onChange={(event) => setCondition(event.target.value)}><option value="CONTADO">Contado</option><option value="CREDITO">Crédito</option></Select>}
          {isTrade && condition === 'CREDITO' && <Field label={isSale ? 'Cobrado al confirmar' : 'Pagado al confirmar'} name="paid" type="number" min="0" max={Math.max(0, finalCents) / 100} step="0.01" placeholder="0,00" />}
          {!isTrade && <Field label="Monto" name="amount" type="number" min="0.01" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} />}
          {type === 'EGRESO' && <Select label="Recurrencia" name="frequency" value={frequency} onChange={(event) => setFrequency(event.target.value)}><option value="">Único</option><option value="SEMANAL">Semanal</option><option value="MENSUAL">Mensual</option><option value="ANUAL">Anual</option></Select>}
          {type === 'EGRESO' && frequency && <Field label="Primer vencimiento" name="firstDueDate" type="date" min={expenseDate ? shiftDays(expenseDate, 1) : undefined} required />}
          {type === 'INGRESO' && <Select label="Operación vinculada" name="linkedOperationId"><option value="">Ninguna</option>{operations.filter((operation) => !operation.cancelledAt).map((operation) => <option key={operation.id} value={operation.id}>#{operation.id} · {operationLabels[operation.type]} · {operation.party ?? operation.concept ?? operation.reference ?? ''}</option>)}</Select>}
          {isSale && <Select label="Descuento" value={discountType} onChange={(event) => setDiscountType(event.target.value as Discount['type'] | '')}><option value="">Sin descuento</option><option value="PORCENTAJE">Porcentaje</option><option value="FIJO">Monto fijo</option></Select>}
          {isSale && discountType && <Field label={discountType === 'PORCENTAJE' ? `Porcentaje (máximo ${catalog.discountLimit}%)` : 'Monto del descuento'} type="number" min="0.01" step="0.01" max={discountType === 'PORCENTAJE' ? catalog.discountLimit : Math.floor(subtotalCents * catalog.discountLimit / 100) / 100} required value={discountValue} onChange={(event) => setDiscountValue(event.target.value)} />}
        </div>
        {isSale && (
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={shipping} onChange={(event) => setShipping(event.target.checked)} /> Agregar envío</label>
            {shipping && <div className="grid gap-3 sm:grid-cols-3"><Field label="Dirección de envío" name="address" maxLength={220} /><Field label="Ingreso por envío cobrado" type="number" min="0" step="0.01" value={shippingCharge} onChange={(event) => setShippingCharge(event.target.value)} placeholder="0,00" /><Field label="Costo interno de envío" name="shippingCost" type="number" min="0" step="0.01" placeholder="0,00" /></div>}
          </div>
        )}
        <label className="block text-sm font-semibold text-slate-700">Observaciones<textarea className={inputClass} name="notes" rows={2} maxLength={500} /></label>
        <FormNotice message={message} error={error} />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
          <span className="text-sm font-bold text-slate-950">Total {accountingMoney.format(finalCents / 100)}</span>
          <div className="flex gap-2"><button className={secondary} type="button" onClick={onClose}>Cancelar</button><button className={primary} type="submit">{busy ? 'Registrando…' : 'Confirmar operación'}</button></div>
        </div>
      </fieldset>
    </form>
  )
}
