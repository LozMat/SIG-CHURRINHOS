import { usePanelNavigation } from '../ui/usePanelNavigation'
import { PdfReport } from '../ui/PdfReport'
import { useCallback, useState, type FormEvent } from 'react'
import { accountingApi, accountingMoney, displayAccountingDate, type Category, type Movement, type MovementQuery, type Operation } from '../../application/accountingApi'
import { FormNotice } from '../seguridad/AccountFields'
import Badge from '../ui/Badge'
import { EmptyRow, Field, LedgerTable, LedgerTotals, PaymentSelect, Select, card, cell, operationLabels, optionalString, paymentLabels, primary, secondary, textLink } from './AccountingControls'
import { useAccountingQuery } from './useAccountingQuery'

const statuses = { CONFIRMADO: 'Confirmado', ANULADO: 'Anulado', COMPENSACION: 'Compensación' }

export default function MovementsPanel({ categories, revision, onOpenOperation, operation, onClearOperation }: {
  categories: Category[]
  revision: number
  onOpenOperation: (id: number) => void
  operation: Pick<Operation, 'id' | 'type'> | null
  onClearOperation: () => void
}) {
  const history = usePanelNavigation<HTMLElement>(operation?.id)
  const [filters, setFilters] = useState<MovementQuery>({})
  const operationId = operation ? String(operation.id) : filters.operationId
  const load = useCallback((signal: AbortSignal) => accountingApi.movements({ ...filters, operationId }, signal), [filters, operationId])
  const { data, error, loading } = useAccountingQuery(load, revision)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setFilters({operationId:optionalString(form,'operationId'), from: optionalString(form, 'from'), to: optionalString(form, 'to'), type: optionalString(form, 'type'), categoryId: optionalString(form, 'categoryId'), status: optionalString(form, 'status'), paymentMethod: optionalString(form, 'paymentMethod'), reference: optionalString(form, 'reference') })
  }

  return (
    <section {...history.target} aria-label="Movimientos económicos" className="space-y-4">
      <form className={card} onSubmit={submit}>
        <h2 className="mb-3 text-lg font-bold text-slate-950">Movimientos económicos</h2>
        {operation && <div className="mb-3 flex flex-wrap items-center gap-3 rounded-md bg-cyan-50 px-3 py-2 text-sm text-cyan-950">
          <p><strong>{operationLabels[operation.type]} #{operation.id}</strong> · Caja de esta operación</p>
          <button className={textLink} type="button" onClick={onClearOperation}>Ver todos los movimientos</button>
        </div>}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {!operation&&<Field label="N.º de operación" name="operationId" type="number" min="1"/>}
          <Field label="Desde" name="from" type="date" />
          <Field label="Hasta" name="to" type="date" />
          <Select label="Tipo" name="type"><option value="">Todos</option><option value="INGRESO">Ingreso</option><option value="EGRESO">Egreso</option></Select>
          <Select label="Categoría" name="categoryId"><option value="">Todas</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</Select>
          <Select label="Estado" name="status"><option value="">Todos</option>{Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>
          <PaymentSelect name="paymentMethod" />
          <Field label="Referencia" name="reference" />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className={primary} type="submit">Aplicar filtros</button>
          <button className={secondary} type="reset" onClick={() => setFilters({})}>Limpiar</button>
          <a className={secondary} href={accountingApi.exportMovements({ ...filters, operationId })} download>Exportar CSV</a>
        </div>
      </form>
      <FormNotice message={error} error />
      {loading && <p className="text-sm text-slate-500" role="status">Cargando movimientos…</p>}
      {data && <PdfReport kind="Caja" title="Movimientos económicos" disabled={loading} metadata={[
        `${data.rows.length} movimientos`, !!operation && `${operationLabels[operation.type]} #${operation.id}`,
        !!filters.from && `Desde ${displayAccountingDate(filters.from)}`, !!filters.to && `Hasta ${displayAccountingDate(filters.to)}`,
        filters.type && `Tipo: ${filters.type === 'INGRESO' ? 'Ingreso' : 'Egreso'}`,
        filters.categoryId && `Categoría: ${categories.find(({ id }) => String(id) === filters.categoryId)?.name ?? filters.categoryId}`,
        filters.status && `Estado: ${statuses[filters.status as keyof typeof statuses] ?? filters.status}`,
        filters.paymentMethod && `Medio de pago: ${paymentLabels[filters.paymentMethod as keyof typeof paymentLabels] ?? filters.paymentMethod}`,
        filters.reference && `Referencia: ${filters.reference}`,
      ]}>
        <LedgerTotals totals={data} />
        <MovementTable rows={[...data.rows].reverse()} onOpenOperation={onOpenOperation} />
      </PdfReport>}
    </section>
  )
}

export function MovementTable({ rows, onOpenOperation }: { rows: Movement[]; onOpenOperation?: (id: number) => void }) {
  const [selected, setSelected] = useState<number | null>(null)
  const panel = usePanelNavigation(selected)
  const active = rows.find(({ id }) => id === selected)
  return (
    <div className="space-y-3">
      {active && (
        <div {...panel.target} role="region" aria-label="Detalle de movimiento" data-pdf-omit className={`${card} text-sm text-slate-700`}>
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-slate-950">Movimiento #{active.id} · {active.concept}</h3><button className={secondary} type="button" onClick={() => { panel.back(); setSelected(null) }}>Cerrar detalle</button></div>
          <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div><dt className="text-xs text-slate-500">Usuario</dt><dd>{active.actor ?? '—'}</dd></div>
            <div><dt className="text-xs text-slate-500">Medio de pago</dt><dd>{paymentLabels[active.paymentMethod] ?? active.paymentMethod}</dd></div>
            <div><dt className="text-xs text-slate-500">Referencia</dt><dd>{active.reference ?? '—'}</dd></div>
            <div><dt className="text-xs text-slate-500">Origen</dt><dd>{active.operationId && onOpenOperation ? <button className={textLink} type="button" onClick={() => onOpenOperation(active.operationId!)}>Operación #{active.operationId}</button> : active.operationId ? `Operación #${active.operationId}` : '—'}</dd></div>
            {active.reversalOf && <div><dt className="text-xs text-slate-500">Compensa al movimiento</dt><dd>#{active.reversalOf}</dd></div>}
          </dl>
        </div>
      )}
      <LedgerTable headings={['Fecha', 'Concepto', 'Categoría', 'Ingreso', 'Egreso', 'Saldo acumulado', 'Estado']}>
        {rows.map((movement) => (
          <tr key={movement.id} className="hover:bg-slate-50">
            <td className={`${cell} whitespace-nowrap`}>{displayAccountingDate(movement.date)}</td>
            <td className={cell}>
              <button className={`${textLink} text-left`} type="button" onClick={event => { panel.open(event.currentTarget); setSelected(movement.id) }}>{movement.concept}</button>
              {movement.operationId !== null && <div className="mt-1 text-xs text-slate-500">
                {operationLabels[movement.origin]} #{movement.operationId}{movement.reference && ` · ${movement.reference}`}
              </div>}
            </td>
            <td className={cell}>{movement.category}</td>
            <td className={`${cell} whitespace-nowrap`}>{movement.type === 'INGRESO' ? accountingMoney.format(movement.amount) : '—'}</td>
            <td className={`${cell} whitespace-nowrap`}>{movement.type === 'EGRESO' ? accountingMoney.format(movement.amount) : '—'}</td>
            <td className={`${cell} whitespace-nowrap font-semibold`}>{accountingMoney.format(movement.runningBalance)}</td>
            <td className={cell}><Badge tone={movement.status === 'ANULADO' ? 'warning' : movement.status === 'CONFIRMADO' ? 'success' : 'info'}>{statuses[movement.status as keyof typeof statuses] ?? movement.status}</Badge></td>
          </tr>
        ))}
        {rows.length === 0 && <EmptyRow columns={7}>No hay movimientos para el período y los filtros seleccionados.</EmptyRow>}
      </LedgerTable>
    </div>
  )
}
