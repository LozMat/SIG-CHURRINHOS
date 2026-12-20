import { useRef, useState, type FormEvent } from 'react'
import {
  accountingMoney,
  currentAccountingDate,
  type AccountingCatalog,
  type Discount,
  type Frequency,
  type Operation,
  type OperationInput,
  type OperationLine,
  type OperationType,
  type PaymentMethod,
} from '../../application/accountingApi'
import { shiftDays } from '../../domain/operatingCalendar'
import { numberFormatter } from '../../lib/format'
import { FormNotice } from '../seguridad/AccountFields'
import { useActionFeedback } from '../seguridad/useActionFeedback'
import {
  Field,
  PaymentSelect,
  Select,
  card,
  inputClass,
  operationLabels,
  optionalNumber,
  optionalString,
  primary,
  secondary,
} from './AccountingControls'
import { CustomerForm } from '../Customers'
import Search, { type Option } from '../ui/Search'
import { EconomicLine, money, Discount as DiscountRule } from '../../domain/accounting'
import OperationQuantityField from './OperationQuantityField'

type DraftLine = { key: number; item?: Option; concept: string; quantity: string; edited?: string; extras: string }
function newLine(key: number): DraftLine {
  return { key, concept: '', quantity: '1', extras: '' }
}
export function suggested(line: DraftLine) {
  if (line.item?.price == null || !line.quantity) return ''
  return new EconomicLine('', Number(line.quantity), line.item.price, Number(line.extras)).subtotal.toFixed(2)
}
const totalOf = (line: DraftLine) => line.edited ?? suggested(line)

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
  const [customer, setCustomer] = useState<Option>()
  const [creating, setCreating] = useState(false)
  const [supplier, setSupplier] = useState<string>()
  const eligibleCategories = catalog.categories.filter((category) => category.type === type)
  const subtotal = lines.reduce((sum, line) => sum.plus(totalOf(line) || 0), money())
  const discount = discountType ? DiscountRule.create(discountType, Number(discountValue)).on(subtotal) : money()
  const finalTotal = isTrade
    ? subtotal
        .minus(discount)
        .plus(shipping ? Number(shippingCharge) : 0)
        .toNumber()
    : Number(amount)
  const firstSupplier = lines.find((line) => line.item?.supplier)?.item?.supplier

  function patchLine(key: number, patch: Partial<DraftLine>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)))
  }

  function lineValues(): OperationLine[] {
    return lines.map((line) => ({
      itemId: line.item?.id,
      concept: line.concept.trim() || undefined,
      quantity: Number(line.quantity),
      total: Number(totalOf(line)),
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
        if (isSale) data.customerId = customer?.id
        else data.party = optionalString(form, 'party')
        data.condition = condition
        data.paid = optionalNumber(form, 'paid')
        data.lines = lineValues()
        if (isSale && discountType) data.discount = { type: discountType, value: Number(discountValue) }
        if (isSale && shipping)
          data.shipping = {
            address: optionalString(form, 'address'),
            charged: Number(shippingCharge),
            cost: optionalNumber(form, 'shippingCost') ?? 0,
          }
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
    <>
      {creating && (
        <CustomerForm
          onClose={() => setCreating(false)}
          onSave={(value) => {
            setCustomer(value)
            setCreating(false)
          }}
        />
      )}
      <form hidden={creating} className={card} onSubmit={submit}>
        <h2 className="mb-4 text-lg font-bold text-slate-950">
          Registrar {operationLabels[type].toLocaleLowerCase('es-AR')}
        </h2>
        <fieldset disabled={busy} className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {type === 'EGRESO' ? (
              <Field
                label="Fecha"
                name="date"
                type="date"
                value={expenseDate}
                onChange={(event) => setExpenseDate(event.target.value)}
                required
              />
            ) : (
              <Field label="Fecha" name="date" type="date" defaultValue={currentAccountingDate()} required />
            )}
            {isSale && catalog.canViewCustomers && (
              <div>
                <Search
                  entity="clients"
                  label="Cliente"
                  value={customer}
                  onChange={setCustomer}
                  required={!catalog.anonymous}
                  placeholder={catalog.anonymous ? 'Cliente no registrado' : 'Elegí un cliente'}
                />
                {catalog.canCreateCustomers && (
                  <button
                    type="button"
                    className="text-cyan-700 text-sm font-bold mt-1"
                    onClick={() => setCreating(true)}
                  >
                    + Nuevo cliente
                  </button>
                )}
              </div>
            )}
            {isSale && !catalog.canViewCustomers && (
              <p>{catalog.anonymous ? 'Cliente no registrado' : 'Se necesita permiso para consultar clientes.'}</p>
            )}
            {type === 'COMPRA' && (
              <Field
                label="Proveedor"
                name="party"
                value={supplier ?? firstSupplier ?? ''}
                onChange={(e) => setSupplier(e.target.value)}
                required
                maxLength={150}
              />
            )}
            {!isTrade && (
              <Select label="Categoría" name="categoryId" required defaultValue="">
                <option value="" disabled>
                  Elegí una categoría
                </option>
                {eligibleCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            )}
            {!isTrade && <Field label="Concepto" name="concept" required maxLength={200} />}
            <Field label="Comprobante o referencia" name="reference" maxLength={100} />
            <PaymentSelect name="paymentMethod" required />
          </div>
          {isTrade && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-950">
                {isSale ? 'Productos vendidos' : 'Ítems de la compra'}
              </h3>
              {lines.map((line, index) => {
                const item = line.item
                const projected =
                  (item?.stock ?? 0) -
                  lines.filter((l) => l.item?.id === item?.id).reduce((sum, l) => sum + Number(l.quantity), 0)
                return (
                  <fieldset className="space-y-2 rounded-md border border-slate-200 p-3" key={line.key}>
                    <legend className="px-1 text-xs font-semibold text-slate-500">Ítem {index + 1}</legend>
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                      <div className="sm:col-span-2">
                        <Search
                          entity={isSale ? 'products' : 'materials'}
                          label={isSale ? 'Producto' : 'Artículo inventariable'}
                          placeholder={isSale ? 'Buscar producto' : 'Servicio o buscar insumo'}
                          value={item}
                          required={isSale}
                          allowNegative={catalog.negative}
                          onChange={(value) =>
                            patchLine(line.key, { item: value, edited: undefined, concept: '', extras: '' })
                          }
                        />
                      </div>
                      {!isSale && !item && (
                        <Field
                          label="Concepto"
                          required
                          value={line.concept}
                          maxLength={200}
                          onChange={(event) => patchLine(line.key, { concept: event.target.value })}
                        />
                      )}
                      <OperationQuantityField
                        unit={item?.unit}
                        fractional={item?.fractional}
                        value={line.quantity}
                        onChange={(quantity) => patchLine(line.key, { quantity })}
                      />
                      <Field
                        label="Importe total (ARS)"
                        type="number"
                        min={Number(line.extras)}
                        step="0.01"
                        required
                        value={totalOf(line)}
                        onChange={(event) => patchLine(line.key, { edited: event.target.value })}
                      />
                      {!isSale && (
                        <Field
                          label="Gastos incluidos en el total"
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.extras}
                          onChange={(event) => patchLine(line.key, { extras: event.target.value })}
                        />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span>
                        {line.edited !== undefined
                          ? 'Editado'
                          : item?.price == null
                            ? 'Sin precio registrado · ingresá el importe'
                            : 'Sugerido'}{' '}
                        {totalOf(line) &&
                          Number(line.quantity) > 0 &&
                          ' · ' +
                            accountingMoney.format(
                              (Number(totalOf(line)) - Number(line.extras)) / Number(line.quantity),
                            ) +
                            ' por ' +
                            (item?.unit ?? 'unidad')}
                      </span>
                      {line.edited !== undefined && item?.price != null && (
                        <button
                          className={secondary}
                          type="button"
                          onClick={() => patchLine(line.key, { edited: undefined })}
                        >
                          Volver al sugerido · {accountingMoney.format(Number(suggested(line)))}
                        </button>
                      )}
                      {item && (
                        <span>
                          Disponible · {numberFormatter.format(item.stock ?? 0)} {item.unit}
                        </span>
                      )}
                      {isSale && item && projected < 0 && (
                        <strong className="text-red-700">
                          Saldo proyectado {numberFormatter.format(projected)} {item.unit} ·{' '}
                          {catalog.negative ? 'Excepción de stock' : 'Falta stock'}
                        </strong>
                      )}
                      {lines.length > 1 && (
                        <button
                          className={secondary}
                          type="button"
                          onClick={() => setLines((current) => current.filter(({ key }) => key !== line.key))}
                        >
                          Quitar ítem
                        </button>
                      )}
                    </div>
                  </fieldset>
                )
              })}
              <button
                className={secondary}
                type="button"
                onClick={() => {
                  const next = newLine(lineSequence.current++)
                  setLines((current) => [...current, next])
                }}
              >
                Agregar ítem
              </button>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {isTrade && (
              <Select
                label="Condición de pago"
                name="condition"
                value={condition}
                onChange={(event) => setCondition(event.target.value)}
              >
                <option value="CONTADO">Contado</option>
                <option value="CREDITO">Crédito</option>
              </Select>
            )}
            {isTrade && condition === 'CREDITO' && (
              <Field
                label={isSale ? 'Cobrado al confirmar' : 'Pagado al confirmar'}
                name="paid"
                type="number"
                min="0"
                max={Math.max(0, finalTotal)}
                step="0.01"
                placeholder="0,00"
              />
            )}
            {!isTrade && (
              <Field
                label="Monto"
                name="amount"
                type="number"
                min="0.01"
                step="0.01"
                required
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            )}
            {type === 'EGRESO' && (
              <Select
                label="Recurrencia"
                name="frequency"
                value={frequency}
                onChange={(event) => setFrequency(event.target.value)}
              >
                <option value="">Único</option>
                <option value="SEMANAL">Semanal</option>
                <option value="MENSUAL">Mensual</option>
                <option value="ANUAL">Anual</option>
              </Select>
            )}
            {type === 'EGRESO' && frequency && (
              <Field
                label="Primer vencimiento (automático si se omite)"
                name="firstDueDate"
                type="date"
                min={expenseDate ? shiftDays(expenseDate, 1) : undefined}
              />
            )}
            {type === 'INGRESO' && (
              <Select label="Operación vinculada" name="linkedOperationId">
                <option value="">Ninguna</option>
                {operations
                  .filter((operation) => !operation.cancelledAt)
                  .map((operation) => (
                    <option key={operation.id} value={operation.id}>
                      #{operation.id} · {operationLabels[operation.type]} ·{' '}
                      {operation.party ?? operation.concept ?? operation.reference ?? ''}
                    </option>
                  ))}
              </Select>
            )}
            {isSale && (
              <Select
                label="Descuento"
                value={discountType}
                onChange={(event) => setDiscountType(event.target.value as Discount['type'] | '')}
              >
                <option value="">Sin descuento</option>
                <option value="PORCENTAJE">Porcentaje</option>
                <option value="FIJO">Monto fijo</option>
              </Select>
            )}
            {isSale && discountType && (
              <Field
                label={
                  discountType === 'PORCENTAJE'
                    ? `Porcentaje (máximo ${catalog.discountLimit}%)`
                    : 'Monto del descuento'
                }
                type="number"
                min="0.01"
                step="0.01"
                max={
                  discountType === 'PORCENTAJE'
                    ? catalog.discountLimit
                    : subtotal.times(catalog.discountLimit).floor().div(100).toNumber()
                }
                required
                value={discountValue}
                onChange={(event) => setDiscountValue(event.target.value)}
              />
            )}
          </div>
          {isSale && (
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={shipping}
                  onChange={(event) => setShipping(event.target.checked)}
                />{' '}
                Agregar envío
              </label>
              {shipping && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Dirección de envío" name="address" maxLength={220} />
                  <Field
                    label="Ingreso por envío cobrado"
                    type="number"
                    min="0"
                    step="0.01"
                    value={shippingCharge}
                    onChange={(event) => setShippingCharge(event.target.value)}
                    placeholder="0,00"
                  />
                  <Field
                    label="Costo interno de envío"
                    name="shippingCost"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0,00"
                  />
                </div>
              )}
            </div>
          )}
          <label className="block text-sm font-semibold text-slate-700">
            Observaciones
            <textarea className={inputClass} name="notes" rows={2} maxLength={500} />
          </label>
          <FormNotice message={message} error={error} />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
            <span className="text-sm font-bold text-slate-950">Total {accountingMoney.format(finalTotal)}</span>
            <div className="flex gap-2">
              <button className={secondary} type="button" onClick={onClose}>
                Cancelar
              </button>
              <button className={primary} type="submit">
                {busy ? 'Registrando…' : 'Confirmar operación'}
              </button>
            </div>
          </div>
        </fieldset>
      </form>
    </>
  )
}
