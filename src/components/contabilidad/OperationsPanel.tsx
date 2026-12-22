import { auditActivity, useListActivity } from '../../application/activity'
import { usePanelNavigation } from '../ui/usePanelNavigation'
import { PdfReport } from '../ui/PdfReport'
import { useState, type FormEvent } from 'react'
import {
  accountingApi, accountingMoney, currentAccountingDate, displayAccountingDate, type AccountingCatalog,
  type Operation, type OperationInput, type OperationType, type PaymentMethod,
} from '../../application/accountingApi'
import { numberFormatter } from '../../lib/format'
import { FormNotice } from '../seguridad/AccountFields'
import { useActionFeedback } from '../seguridad/useActionFeedback'
import Badge from '../ui/Badge'
import { EmptyRow, Field, LedgerTable, PaymentSelect, Select, card, cell, inputClass, operationLabels, primary, secondary, textLink } from './AccountingControls'
import SaleCorrection from './SaleCorrection'
import OperationForm from './OperationForm'

interface OperationsPanelProps {
  operations: Operation[]
  catalog: AccountingCatalog | null
  writableTypes: OperationType[]
  selectedOperation: number | null
  createType: OperationType | null
  onSelectOperation: (id: number | null) => void
  onCreateType: (type: OperationType | null) => void
  onChange: () => void
  onShowMovements?: (operation: Operation) => void
}

export default function OperationsPanel({ operations, catalog, writableTypes, selectedOperation, createType, onSelectOperation, onCreateType, onChange, onShowMovements }: OperationsPanelProps) {
  const [operationId,setOperationId]=useState('')
  const [type, setType] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const listActivity = useListActivity('Operaciones', '', { operacion: type, numero: operationId, desde: startDate, hasta: endDate })
  const [notice, setNotice] = useState('')
  const today = currentAccountingDate()
  const selected = operations.find(({ id }) => id === selectedOperation)
  const panel = usePanelNavigation(createType ?? selected?.id)
  const visible = operations.filter((operation) => (
    (!operationId||operation.id===Number(operationId)) && (!type || operation.type === type) && (!startDate || operation.date.slice(0, 10) >= startDate) && (!endDate || operation.date.slice(0, 10) <= endDate)
  ))

  async function saveOperation(data: OperationInput) {
    const operation = await accountingApi.create(data)
    onCreateType(null)
    onSelectOperation(operation.id)
    setNotice(`${operationLabels[data.type]} registrada (#${operation.id}).`)
    onChange()
  }

  return (
    <div className="space-y-4">
      <FormNotice message={notice} />
      {writableTypes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {writableTypes.map((item) => <button className={createType === item ? primary : secondary} key={item} disabled={!catalog} onClick={event => { panel.open(event.currentTarget); onCreateType(item); onSelectOperation(null); setNotice('') }} type="button">{item === 'COMPRA' || item === 'VENTA' ? 'Nueva' : 'Nuevo'} {operationLabels[item].toLocaleLowerCase('es-AR')}</button>)}
        </div>
      )}
      {createType && catalog && writableTypes.includes(createType) && <div {...panel.target} role="region" aria-label="Nueva operación"><OperationForm key={createType} type={createType} catalog={catalog} operations={operations} onSave={saveOperation} onClose={() => { panel.back(); onCreateType(null) }} /></div>}
      {selected && !createType && (
        <div {...panel.target}><OperationDetails
          key={selected.id}
          operation={selected}
          catalog={catalog}
          canWrite={writableTypes.includes(selected.type)}
          onClose={() => { panel.back(); onSelectOperation(null) }}
          onChange={onChange}
          onShowMovements={onShowMovements}
          onRenewed={(operation) => { setNotice(`Egreso recurrente registrado (#${operation.id}).`); onSelectOperation(operation.id) }}
        /></div>
      )}
      <section className="space-y-3" aria-labelledby="operation-history">
        <h2 id="operation-history" className="text-lg font-bold text-slate-950">Historial de operaciones</h2>
        <div {...listActivity} className={`${card} grid gap-3 sm:grid-cols-3`}>
          <Field label="N.º de operación" type="number" min="1" value={operationId} onChange={e=>setOperationId(e.target.value)} />
          <Select label="Operación" value={type} onChange={(event) => setType(event.target.value)}><option value="">Todas</option>{Object.entries(operationLabels).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</Select>
          <Field label="Desde" type="date" value={startDate} max={endDate || undefined} onChange={(event) => setStartDate(event.target.value)} />
          <Field label="Hasta" type="date" value={endDate} min={startDate || undefined} onChange={(event) => setEndDate(event.target.value)} />
        </div>
        <PdfReport kind="Operaciones" title="Historial de operaciones"
          metadata={[`${visible.length} operaciones`, !!type && `Operación: ${operationLabels[type as OperationType]}`,
            !!startDate && `Desde ${displayAccountingDate(startDate)}`, !!endDate && `Hasta ${displayAccountingDate(endDate)}`]}>
          <LedgerTable headings={['Fecha', 'Operación', 'Concepto / contraparte', 'Total', 'Pagado o cobrado', 'Pendiente', 'Estado']}>
            {visible.map((operation) => (
              <tr className="hover:bg-slate-50" key={operation.id}>
                <td className={cell}>{displayAccountingDate(operation.date)}</td>
                <td className={cell}><button className={textLink} type="button" onClick={event => { panel.open(event.currentTarget); onCreateType(null); onSelectOperation(operation.id); void auditActivity({ action: 'detail', entity: 'OperacionContable', id: operation.id }) }}>{operationLabels[operation.type]} #{operation.id}</button></td>
                <td className={cell}>{operation.party ?? operation.concept ?? operation.reference ?? '—'}</td>
                <td className={`${cell} whitespace-nowrap font-semibold`}>{accountingMoney.format(operation.total)}</td>
                <td className={`${cell} whitespace-nowrap`}>{accountingMoney.format(operation.paid)}</td>
                <td className={`${cell} whitespace-nowrap`}>{accountingMoney.format(operation.pending)}</td>
                <td className={cell}>
                  <Badge tone={operation.cancelledAt ? 'danger' : operation.pending > 0 ? 'warning' : 'success'}>{operation.cancelledAt ? 'Anulada' : operation.pending > 0 ? 'Pendiente' : 'Saldada'}</Badge>
                  {operation.nextDueAt && !operation.cancelledAt && <div className="mt-1"><Badge tone={operation.nextDueAt <= today ? 'warning' : 'info'}>{operation.nextDueAt < today ? 'Vencido' : 'Próximo'} {displayAccountingDate(operation.nextDueAt)}</Badge></div>}
                </td>
              </tr>
            ))}
            {visible.length === 0 && <EmptyRow columns={7}>No hay operaciones para los filtros seleccionados.</EmptyRow>}
          </LedgerTable>
        </PdfReport>
      </section>
    </div>
  )
}

function OperationDetails({ operation, catalog, canWrite, onClose, onChange, onRenewed, onShowMovements }: {
  operation: Operation
  catalog: AccountingCatalog | null
  canWrite: boolean
  onClose: () => void
  onChange: () => void
  onRenewed: (operation: Operation) => void
  onShowMovements?: (operation: Operation) => void
}) {
  const [action, setAction] = useState<'payment' | 'cancel' | 'renew' | null>(null)
  const { busy, message, error, perform } = useActionFeedback()
  const today = currentAccountingDate()
  const due = operation.nextDueAt !== null && operation.nextDueAt <= today

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const date = String(fields.get('date'))
    const paymentMethod = fields.get('paymentMethod') as PaymentMethod
    void perform(async () => {
      if (action === 'payment') {
        await accountingApi.pay(operation.id, { date, amount: Number(fields.get('amount')), paymentMethod })
      } else if (action === 'renew') {
        onRenewed(await accountingApi.renew(operation.id, { date, paymentMethod }))
      } else {
        await accountingApi.cancel(operation.id, { date, reason: String(fields.get('reason')), returnStock: fields.get('returnStock') === 'on' })
      }
      setAction(null)
      onChange()
    }, action === 'payment' ? (operation.type === 'VENTA' ? 'Cobro registrado en caja.' : 'Pago registrado en caja.')
      : action === 'renew' ? 'Egreso recurrente registrado.' : 'Operación anulada. Las compensaciones pueden consultarse en Movimientos.')
  }

  return (
    <section className={`${card} space-y-4`} aria-label="Detalle de operación">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-950">{operationLabels[operation.type]} #{operation.id}</h2>
          <p className="text-sm text-slate-600">{displayAccountingDate(operation.date)}{operation.party && ` · ${operation.party}`}{operation.concept && ` · ${operation.concept}`}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {onShowMovements && <button className={secondary} onClick={() => onShowMovements(operation)} type="button">Ver movimientos de esta operación</button>}
          <button className={secondary} onClick={onClose} type="button">Cerrar detalle</button>
        </div>
      </div>
      <FormNotice message={message} error={error} />
      <PdfReport kind="Operaciones" title={`${operationLabels[operation.type]} #${operation.id}`}
        metadata={[displayAccountingDate(operation.date), operation.party ?? undefined, operation.concept ?? undefined]}>
        <dl className="grid gap-3 text-sm text-slate-700 sm:grid-cols-2 xl:grid-cols-4">
          <Detail label="Total" value={accountingMoney.format(operation.total)} />
          <Detail label="Pagado o cobrado" value={accountingMoney.format(operation.paid)} />
          <Detail label="Pendiente" value={accountingMoney.format(operation.pending)} />
          {operation.reference && <Detail label="Comprobante" value={operation.reference} />}
          {operation.condition && <Detail label="Condición" value={operation.condition === 'CREDITO' ? 'Crédito' : 'Contado'} />}
          {operation.cancelledAt && <Detail label="Anulada el" value={displayAccountingDate(operation.cancelledAt)} />}
          {operation.cancellationReason && <Detail label="Motivo de anulación" value={operation.cancellationReason} />}
          {operation.linkedOperationId && <Detail label="Operación vinculada" value={`#${operation.linkedOperationId}`} />}
          {operation.notes && <Detail label="Observaciones" value={operation.notes} />}
          {operation.frequency && <Detail label="Frecuencia" value={operation.frequency.toLocaleLowerCase('es-AR')} />}
          {operation.firstDueAt && <Detail label="Primer vencimiento" value={displayAccountingDate(operation.firstDueAt)} />}
          {operation.nextDueAt && <Detail label="Próximo vencimiento" value={displayAccountingDate(operation.nextDueAt)} />}
          {operation.discount && <Detail label={operation.discount.type === 'PORCENTAJE' ? `Descuento (${operation.discount.value}%)` : 'Descuento'} value={accountingMoney.format(operation.discount.amount)} />}
          {operation.shipping && <Detail label="Envío cobrado / costo" value={`${accountingMoney.format(operation.shipping.charged)} / ${accountingMoney.format(operation.shipping.cost)}`} />}
          {operation.shipping?.address && <Detail label="Dirección de envío" value={operation.shipping.address} />}
        </dl>
        {operation.details.length > 0 && (
          <LedgerTable headings={['Ítem', 'Cantidad', 'Precio', 'Impuestos / extras', 'Subtotal']}>
            {operation.details.map((line, index) => (
              <tr key={index}>
                <td className={cell}>{line.concept ?? catalog?.items.find(({ id }) => id === line.itemId)?.name ?? `Artículo #${line.itemId}`}</td>
                <td className={cell}>{numberFormatter.format(line.quantity)}</td>
                <td className={cell}>{accountingMoney.format(line.price)}</td>
                <td className={cell}>{accountingMoney.format(line.extras ?? 0)}</td>
                <td className={cell}>{accountingMoney.format(line.subtotal)}</td>
              </tr>
            ))}
          </LedgerTable>
        )}
      </PdfReport>
      {catalog?.canCorrect && operation.type==='VENTA' && !operation.cancelledAt &&
        <SaleCorrection key={operation.revision} operation={operation} onChange={onChange}/>}
      {canWrite && !operation.cancelledAt && (
        <div className="flex flex-wrap gap-2">
          {operation.pending > 0 && <button type="button" className={action === 'payment' ? primary : secondary} disabled={busy} onClick={() => setAction('payment')}>{operation.type === 'VENTA' ? 'Registrar cobro' : 'Registrar pago'}</button>}
          {operation.frequency && operation.nextDueAt && <button type="button" className={action === 'renew' ? primary : secondary} disabled={busy || !due} onClick={() => setAction('renew')}>Registrar vencimiento</button>}
          <button type="button" className={action === 'cancel' ? primary : secondary} disabled={busy} onClick={() => setAction('cancel')}>Anular operación</button>
        </div>
      )}
      {action && !operation.cancelledAt && (
        <form className="rounded-md border border-slate-200 p-3" key={action} onSubmit={submit}>
          <fieldset className="space-y-3" disabled={busy}>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <Field label={action === 'payment' ? (operation.type === 'VENTA' ? 'Fecha efectiva del cobro' : 'Fecha efectiva del pago') : 'Fecha'}
                name="date" type="date" required min={action === 'renew' ? operation.nextDueAt ?? undefined : operation.date.slice(0, 10)} defaultValue={today} />
              {action === 'payment' ? <><Field label="Monto" name="amount" type="number" min="0.01" max={operation.pending} step="0.01" required defaultValue={operation.pending} /><PaymentSelect name="paymentMethod" required defaultValue="" /></> : action === 'renew' ? <PaymentSelect name="paymentMethod" required /> : (
                <label className="block text-sm font-semibold text-slate-700">Motivo<textarea className={inputClass} name="reason" maxLength={300} required /></label>
              )}
            </div>
            {action === 'cancel' && operation.type === 'VENTA' && <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="returnStock" /> Los productos volvieron al inventario</label>}
            <div className="flex gap-2"><button className={primary} type="submit">{action === 'payment' ? (operation.type === 'VENTA' ? 'Confirmar cobro' : 'Confirmar pago') : action === 'renew' ? 'Confirmar egreso' : 'Confirmar anulación'}</button><button className={secondary} type="button" onClick={() => setAction(null)}>Volver</button></div>
          </fieldset>
        </form>
      )}
    </section>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs font-semibold uppercase text-slate-500">{label}</dt><dd className="mt-1 font-semibold">{value}</dd></div>
}
