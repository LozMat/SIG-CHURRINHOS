import { usePanelNavigation } from '../ui/usePanelNavigation'
import { PdfReport } from '../ui/PdfReport'
import { useCallback, useState, type FormEvent } from 'react'
import { accountingApi, accountingMoney, currentAccountingDate, type AccountingPeriod, type Balance } from '../../application/accountingApi'
import { exportCsv } from '../../lib/csv'
import { formatDate } from '../../lib/format'
import { FormNotice } from '../seguridad/AccountFields'
import { useActionFeedback } from '../seguridad/useActionFeedback'
import Badge from '../ui/Badge'
import { EmptyRow, Field, LedgerTable, LedgerTotals, card, cell, operationLabels, optionalString, primary, secondary, textLink } from './AccountingControls'
import { MovementTable } from './MovementsPanel'
import { useAccountingQuery } from './useAccountingQuery'

interface BalancesPanelProps {
  revision: number
  canGenerate: boolean
  canSetEquity: boolean
  onChange: () => void
  onOpenOperation?: (id: number) => void
}

export default function BalancesPanel({ revision, canGenerate, canSetEquity, onChange, onOpenOperation }: BalancesPanelProps) {
  const month = currentAccountingDate().slice(0, 7)
  const [filters, setFilters] = useState<AccountingPeriod>({})
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [view, setView] = useState<'history' | 'general'>('history')
  const loadHistory = useCallback((signal: AbortSignal) => accountingApi.balances(filters, signal), [filters])
  const loadGeneral = useCallback((signal: AbortSignal) => accountingApi.general(filters, signal), [filters])
  const loadDetails = useCallback((signal: AbortSignal) => accountingApi.balance(selectedId!, signal), [selectedId])
  const history = useAccountingQuery(view === 'history' ? loadHistory : null, revision)
  const general = useAccountingQuery(view === 'general' ? loadGeneral : null, revision)
  const details = useAccountingQuery(selectedId ? loadDetails : null, revision)
  const { busy, message, error, perform } = useActionFeedback()
  const activeQuery = view === 'history' ? history : general

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setFilters({ from: optionalString(form, 'from'), to: optionalString(form, 'to') })
    setSelectedId(null)
  }

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const period = String(new FormData(event.currentTarget).get('period'))
    void perform(async () => {
      const balance = await accountingApi.closePeriod(period)
      setSelectedId(balance.id)
      onChange()
    }, 'Balance mensual generado.')
  }

  function saveEquity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const amount = Number(new FormData(event.currentTarget).get('equity'))
    void perform(async () => {
      await accountingApi.setEquity(amount)
      onChange()
    }, 'Patrimonio inicial guardado.')
  }

  const snapshot = details.data?.id === selectedId ? details.data : null
  const panel = usePanelNavigation<HTMLElement>(snapshot?.id)
  function selectBalance(id: number, button: HTMLButtonElement) {
    panel.open(button)
    setSelectedId(id)
  }
  const currentGeneral = general.data
  const periodFilters = [
    filters.from && `Desde ${filters.from.split('-').reverse().join('/')}`,
    filters.to && `Hasta ${filters.to.split('-').reverse().join('/')}`,
  ]

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap gap-2" aria-label="Vistas de balances">
        <button className={view === 'history' ? primary : secondary} type="button" onClick={() => { setView('history'); setSelectedId(null) }}>Balances mensuales</button>
        <button className={view === 'general' ? primary : secondary} type="button" onClick={() => { setView('general'); setSelectedId(null) }}>Balance general</button>
      </div>
      <FormNotice message={message} error={error} />
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <form className={`${card} flex flex-wrap items-end gap-3`} onSubmit={filter}>
          <Field label="Desde" type="month" name="from" />
          <Field label="Hasta" type="month" name="to" />
          <button className={primary} type="submit">Consultar</button>
          <button className={secondary} type="reset" onClick={() => { setFilters({}); setSelectedId(null) }}>Todos los períodos</button>
        </form>
        {view === 'history' && canGenerate && (
          <form className={`${card} flex flex-wrap items-end gap-3`} onSubmit={generate}>
            <Field label="Mes a calcular" type="month" name="period" required defaultValue={month} />
            <button className={primary} type="submit" disabled={busy}>Generar o actualizar balance</button>
          </form>
        )}
        {view === 'general' && canSetEquity && currentGeneral && (
          <form className={`${card} flex flex-wrap items-end gap-3`} onSubmit={saveEquity} key={currentGeneral.initialEquity}>
            <Field label="Patrimonio inicial" name="equity" type="number" step="0.01" required defaultValue={currentGeneral.initialEquity ?? ''} />
            <button className={primary} type="submit" disabled={busy}>Guardar patrimonio</button>
          </form>
        )}
      </div>
      <FormNotice message={activeQuery.error || (selectedId ? details.error : '')} error />
      {activeQuery.loading && <p className="text-sm text-slate-500" role="status">Cargando balances…</p>}
      {view === 'general' && currentGeneral && (
        <>
          <h2 className="text-lg font-bold text-slate-950">Balance general simplificado</h2>
          <PdfReport kind="Balances" title="Balance general simplificado" metadata={periodFilters} disabled={activeQuery.loading}>
            <div className="space-y-4">
              {currentGeneral.initialEquity === null && <p className="text-sm text-slate-600">Patrimonio inicial sin definir. El resumen utiliza un valor de {accountingMoney.format(0)}.</p>}
              {!currentGeneral.periodCount && <p className="text-sm text-slate-600">No existen balances mensuales generados para consultar.</p>}
              {currentGeneral.periodCount > 0 && (
                <LedgerTotals totals={currentGeneral} extra={[
                  { label: 'Patrimonio inicial', value: accountingMoney.format(currentGeneral.initialEquity ?? 0) },
                  { label: 'Saldo general', value: accountingMoney.format(currentGeneral.balance ?? 0) },
                  { label: 'Períodos incluidos', value: String(currentGeneral.periodCount) },
                ]} />
              )}
              <BalanceTable balances={currentGeneral.balances} onSelect={selectBalance} />
            </div>
          </PdfReport>
        </>
      )}
      {view === 'history' && history.data && <PdfReport kind="Balances" title="Balances mensuales"
        metadata={[...periodFilters, `${history.data.length} versiones`]} disabled={activeQuery.loading}>
        <BalanceTable balances={history.data} onSelect={selectBalance} />
      </PdfReport>}
      {selectedId && !snapshot && details.loading && <p className="text-sm text-slate-500" role="status">Cargando versión del balance…</p>}
      {snapshot && (
        <section {...panel.target} className="space-y-4" aria-label="Detalle de balance">
          <div className={`${card} flex flex-wrap items-center justify-between gap-2`}>
            <div><h2 className="text-lg font-bold text-slate-950">{snapshot.period.split('-').reverse().join('/')} · Versión {snapshot.version}</h2><p className="text-sm text-slate-600">Generado {formatDate(new Date(snapshot.generatedAt))} · {snapshot.generatedBy}</p></div>
            <div className="flex flex-wrap gap-2">
              <button className={secondary} type="button" onClick={() => exportCsv('Balances', `balance-${snapshot.period}-v${snapshot.version}.csv`, [
                ['Período', snapshot.period, 'Versión', snapshot.version, 'Generado el', snapshot.generatedAt, 'Generado por', snapshot.generatedBy],
                ['Ingresos', snapshot.income, 'Egresos', snapshot.expenses, 'Resultado', snapshot.result],
                ['Fecha', 'Operación', 'Tipo', 'Categoría', 'Concepto', 'Importe ARS', 'Estado', 'Saldo ARS'],
                ...snapshot.rows.map((row) => [row.date, row.operationId ?? '', row.type, row.category, row.concept, row.amount, row.status, row.runningBalance]),
              ])}>Exportar versión CSV</button>
              <button className={secondary} onClick={() => { panel.back(); setSelectedId(null) }} type="button">Cerrar detalle</button>
            </div>
          </div>
          <PdfReport kind="Balances" title={`Balance mensual · ${snapshot.period.split('-').reverse().join('/')} · Versión ${snapshot.version}`}
            metadata={[`Balance generado el ${formatDate(new Date(snapshot.generatedAt))} por ${snapshot.generatedBy}`,
              `Estado: ${snapshot.status} · ${snapshot.rows.length} movimientos`]} disabled={details.loading}>
            <LedgerTotals totals={snapshot} />
            <div className={card}>
              <h3 className="mb-3 text-sm font-bold text-slate-950">Desglose por categoría</h3>
              {snapshot.totalsByCategory.length > 0 ? (
                <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{snapshot.totalsByCategory.map(({ name, type, amount }) => (
                  <div className="rounded-md border border-slate-200 p-3" key={`${type}-${name}`}><dt className="text-sm text-slate-600">{name} <Badge tone={type === 'INGRESO' ? 'success' : 'warning'}>{type}</Badge></dt><dd className="mt-1 font-bold text-slate-950">{accountingMoney.format(amount)}</dd></div>
                ))}</dl>
              ) : <p className="text-sm text-slate-500">El período no registra movimientos.</p>}
            </div>
            {snapshot.totalsByOrigin.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-slate-950">Desglose por origen</h3>
                <LedgerTable headings={['Origen', 'Ingresos', 'Egresos', 'Resultado']}>
                  {snapshot.totalsByOrigin.map(({ origin, income, expenses, result }) => <tr key={origin}><td className={cell}>{operationLabels[origin]}</td><td className={cell}>{accountingMoney.format(income)}</td><td className={cell}>{accountingMoney.format(expenses)}</td><td className={cell}>{accountingMoney.format(result)}</td></tr>)}
                </LedgerTable>
              </div>
            )}
            <MovementTable rows={snapshot.rows} onOpenOperation={onOpenOperation} />
          </PdfReport>
        </section>
      )}
    </section>
  )
}

function BalanceTable({ balances, onSelect }: { balances: Balance[]; onSelect: (id: number, button: HTMLButtonElement) => void }) {
  return (
    <LedgerTable headings={['Período', 'Versión', 'Ingresos', 'Egresos', 'Resultado', 'Generación', 'Estado']}>
      {balances.map((balance) => (
        <tr className="hover:bg-slate-50" key={balance.id}>
          <td className={cell}><button className={textLink} onClick={event => onSelect(balance.id, event.currentTarget)} type="button">{balance.period.split('-').reverse().join('/')}</button></td>
          <td className={cell}>{balance.version}</td>
          <td className={`${cell} whitespace-nowrap`}>{accountingMoney.format(balance.income)}</td>
          <td className={`${cell} whitespace-nowrap`}>{accountingMoney.format(balance.expenses)}</td>
          <td className={`${cell} whitespace-nowrap font-semibold`}>{accountingMoney.format(balance.result)}</td>
          <td className={`${cell} whitespace-nowrap`}>{formatDate(new Date(balance.generatedAt))}</td>
          <td className={cell}><Badge>{balance.status}</Badge></td>
        </tr>
      ))}
      {balances.length === 0 && <EmptyRow columns={7}>No existen balances mensuales generados para consultar.</EmptyRow>}
    </LedgerTable>
  )
}
