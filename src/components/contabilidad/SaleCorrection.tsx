import { useState } from 'react'
import { accountingMoney, type Operation } from '../../application/accountingApi'
import { money, Discount } from '../../domain/accounting'
import { sendJson } from '../../lib/api'
import { Field, PaymentSelect, primary, secondary } from './AccountingControls'

export default function SaleCorrection({ operation, onChange }: { operation: Operation; onChange: () => void }) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(
    operation.details.map((d) => ({ quantity: String(d.quantity), edited: undefined as string | undefined })),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lines = editing.map((draft, i) => {
    const original = operation.details[i]
    return {
      quantity: Number(draft.quantity),
      total: Number(
        draft.edited ?? money(original.subtotal).times(Number(draft.quantity)).div(original.quantity).toFixed(2),
      ),
    }
  })
  const subtotal = lines.reduce((sum, l) => sum.plus(l.total), money())
  const discount = operation.discount
    ? Discount.create(operation.discount.type, operation.discount.value).on(subtotal)
    : money()
  const total = subtotal.minus(discount).plus(operation.shipping?.charged ?? 0)
  const cash = total.minus(operation.paid)
  if (!open)
    return (
      <button type="button" className={secondary} onClick={() => setOpen(true)}>
        Corregir venta
      </button>
    )
  return (
    <form
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        try {
          const values = Object.fromEntries(new FormData(e.currentTarget))
          await sendJson('/api/accounting/operations/' + operation.id + '/correct', {
            ...values,
            revision: operation.revision,
            lines,
          })
          setOpen(false)
          onChange()
        } catch (error) {
          setError((error as Error).message)
        } finally {
          setBusy(false)
        }
      }}
    >
      {editing.map((draft, i) => (
        <div className="grid gap-2 sm:grid-cols-3 items-end" key={i}>
          <strong>{operation.details[i].concept}</strong>
          <Field
            label="Cantidad corregida"
            required
            type="number"
            min="0.001"
            step="0.001"
            value={draft.quantity}
            onChange={(e) => setEditing(editing.map((d, j) => (i === j ? { ...d, quantity: e.target.value } : d)))}
          />
          <Field
            label="Importe total (ARS)"
            required
            type="number"
            min="0"
            step="0.01"
            value={draft.edited ?? lines[i].total}
            onChange={(e) => setEditing(editing.map((d, j) => (i === j ? { ...d, edited: e.target.value } : d)))}
          />
        </div>
      ))}
      <p>
        Total corregido · {accountingMoney.format(total.toNumber())} ·{' '}
        {cash.lt(0) ? 'Devolver' : operation.condition === 'CREDITO' ? 'Pendiente' : 'Cobrar'}{' '}
        {accountingMoney.format(cash.abs().toNumber())}
      </p>
      <Field label="Motivo de corrección" name="reason" required maxLength={300} />
      {(cash.lt(0) || (operation.condition === 'CONTADO' && cash.gt(0))) && (
        <PaymentSelect
          label={cash.lt(0) ? 'Medio de devolución' : 'Medio de cobro'}
          name="paymentMethod"
          defaultValue={operation.settlementMethod ?? ''}
          required
        />
      )}
      {error && <p role="alert">{error}</p>}
      <div>
        <button type="button" className={secondary} onClick={() => setOpen(false)}>
          Cancelar
        </button>{' '}
        <button className={primary} disabled={busy}>
          Confirmar corrección
        </button>
      </div>
    </form>
  )
}
