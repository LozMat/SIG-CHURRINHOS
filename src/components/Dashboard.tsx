import { useEffect, useState, type ReactNode } from 'react'
import { accountingApi, accountingMoney, currentAccountingDate, type DashboardSummary } from '../application/accountingApi'
import type { StockSnapshot } from '../application/stockApi'
import type { AppModule } from '../config/modules'
import type { User } from '../domain/security'
import { formatDate, numberFormatter } from '../lib/format'
import Badge from './ui/Badge'

interface DashboardProps {
  stock: StockSnapshot
  currentUser: User
  revision?: number
  onNavigate?: (module: AppModule) => void
}

export default function Dashboard({ stock, currentUser, revision = 0, onNavigate }: DashboardProps) {
  const [month, setMonth] = useState(() => currentAccountingDate().slice(0, 7))
  const [finance, setFinance] = useState<{ month: string; summary?: DashboardSummary; error?: string } | null>(null)
  const canSeeFinance = currentUser.hasPermission('CON_BALANCES_VER') || currentUser.hasPermission('CON_BALANCES_GENERAR') || currentUser.hasPermission('CON_MOVIMIENTOS_VER')
  const canSeeStock = currentUser.hasPermission('STK_ITEMS_VER') || currentUser.hasPermission('STK_TRAZABILIDAD_VER') || currentUser.hasPermission('STK_ITEMS_GESTIONAR') || currentUser.hasPermission('STK_MOVIMIENTOS_REGISTRAR') || currentUser.hasPermission('STK_AJUSTES_REGISTRAR')
  const canSeeProduction = currentUser.hasPermission('PRD_LOTES_VER') || currentUser.hasPermission('PRD_LOTES_GESTIONAR') || currentUser.hasPermission('PRD_RECETAS_GESTIONAR')
  const canSeeMovements = currentUser.hasPermission('STK_TRAZABILIDAD_VER')

  useEffect(() => {
    if (!canSeeFinance || !month) return
    const request = new AbortController()
    void accountingApi.summary(month, request.signal).then((summary) => setFinance({ month, summary })).catch((caught: unknown) => {
      if (!request.signal.aborted) setFinance({ month, error: caught instanceof Error ? caught.message : 'No se pudo cargar la actividad contable.' })
    })
    return () => request.abort()
  }, [canSeeFinance, month, revision])

  const inventory = canSeeStock ? stock.inventory.filter(({ active }) => active) : []
  const materials = inventory.filter(({ kind }) => kind === 'MATERIA_PRIMA')
  const products = inventory.filter(({ kind }) => kind === 'PRODUCTO_TERMINADO')
  const warehouseAlerts = inventory.filter(({ currentStock, minimumStock }) => currentStock <= minimumStock)
  const movements = canSeeMovements ? stock.movements.slice(0, 6) : []
  const batches = canSeeProduction ? stock.batches.slice(0, 6) : []
  const summary = finance?.month === month ? finance.summary : undefined
  const financeError = finance?.month === month ? finance.error : undefined
  const trendMaximum = Math.max(1, ...(summary?.trend.flatMap(({ income, expenses }) => [Math.abs(income), Math.abs(expenses)]) ?? []))

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-black text-slate-950">Panel de gestión</h1>
        {canSeeFinance && (
          <label className="text-sm font-semibold text-slate-700">
            Período contable
            <input className="ml-3 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" type="month" value={month} onChange={(event) => event.target.value && setMonth(event.target.value)} />
          </label>
        )}
      </header>

      {canSeeFinance && (
        <section className="space-y-4" aria-labelledby="finance-heading">
          <SectionHeading id="finance-heading" title="Contabilidad" onOpen={onNavigate && (() => onNavigate('contabilidad'))} />
          {financeError && <p className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700" role="alert">{financeError}</p>}
          {!summary && !financeError && <p className="text-sm text-slate-500" role="status">Cargando resumen contable…</p>}
          {summary && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                <Metric label="Ingresos" value={accountingMoney.format(summary.income)} tone="success" />
                <Metric label="Egresos" value={accountingMoney.format(summary.expenses)} />
                <Metric label="Resultado" value={accountingMoney.format(summary.result)} tone={summary.result < 0 ? 'danger' : 'success'} />
                <Metric label="Ventas confirmadas" value={accountingMoney.format(summary.sales)} />
                <Metric label="Compras confirmadas" value={accountingMoney.format(summary.purchases)} />
              </div>
              <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
                <Panel title="Ingresos y egresos por mes">
                  {summary.trend.length ? (
                    <div className="space-y-3">
                      {summary.trend.map((item) => (
                        <div className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-3" key={item.period}>
                          <span className="text-sm font-semibold text-slate-700">{item.period.split('-').reverse().join('/')}</span>
                          <div className="space-y-1.5">
                            <TrendBar label="Ingresos" amount={item.income} maximum={trendMaximum} tone="bg-emerald-600" />
                            <TrendBar label="Egresos" amount={item.expenses} maximum={trendMaximum} tone="bg-amber-600" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : <Empty>No hay movimientos para el período.</Empty>}
                </Panel>
                <Panel title="Movimientos por categoría">
                  {summary.totalsByCategory.length ? (
                    <ul className="divide-y divide-slate-100">
                      {summary.totalsByCategory.map((category) => (
                        <li className="flex items-center justify-between gap-2 py-2 text-sm" key={`${category.type}-${category.name}`}>
                          <span className="text-slate-700">{category.name} <Badge tone={category.type === 'INGRESO' ? 'success' : 'warning'}>{category.type}</Badge></span>
                          <span className="whitespace-nowrap font-semibold text-slate-950">{accountingMoney.format(category.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : <Empty>No hay movimientos clasificados.</Empty>}
                </Panel>
              </div>
            </>
          )}
        </section>
      )}

      {canSeeStock && (
        <section className="space-y-4" aria-labelledby="stock-heading">
          <SectionHeading id="stock-heading" title="Inventario" onOpen={onNavigate && (() => onNavigate('stock'))} />
          <div className="grid gap-3 sm:grid-cols-3">
            <Metric label="Productos terminados" value={String(products.length)} />
            <Metric label="Materias primas" value={String(materials.length)} />
            <Metric label="Alertas de stock" value={String(warehouseAlerts.length)} tone={warehouseAlerts.length ? 'danger' : 'success'} />
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <InventoryTable title="Productos terminados" rows={products} />
            <InventoryTable title="Materias primas" rows={materials} />
          </div>
        </section>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        {canSeeProduction && (
          <Panel title="Últimos lotes de producción" onOpen={onNavigate && (() => onNavigate('produccion'))}>
            {batches.length ? (
              <ul className="divide-y divide-slate-100">
                {batches.map((batch) => (
                  <li className="flex items-center justify-between gap-3 py-2 text-sm" key={batch.id}>
                    <div className="text-slate-900"><strong>{batch.code}</strong> · {batch.productName}<p className="text-xs text-slate-500">{formatDate(batch.createdAt)}</p></div>
                    <Badge>{batch.stateName}</Badge>
                  </li>
                ))}
              </ul>
            ) : <Empty>Sin lotes registrados.</Empty>}
          </Panel>
        )}
        {canSeeMovements && (
          <Panel title="Últimos movimientos de stock">
            {movements.length ? (
              <ul className="divide-y divide-slate-100">
                {movements.map((movement) => (
                  <li className="flex items-center justify-between gap-3 py-2 text-sm" key={movement.id}>
                    <div className="text-slate-900"><strong>{movement.itemName}</strong><p className="text-xs text-slate-500">{formatDate(movement.occurredAt)} · {movement.reason}</p></div>
                    <Badge tone={movement.direction === 'ENTRADA' ? 'success' : 'neutral'}>{numberFormatter.format(movement.quantity)} {movement.unitCode}</Badge>
                  </li>
                ))}
              </ul>
            ) : <Empty>Sin movimientos registrados.</Empty>}
          </Panel>
        )}
      </div>
      {!canSeeFinance && !canSeeStock && !canSeeProduction && <Panel title="Acceso a módulos"><Empty>Tu cuenta todavía no tiene permisos para consultar datos de gestión.</Empty></Panel>}
    </div>
  )
}

function InventoryTable({ title, rows }: { title: string; rows: StockSnapshot['inventory'] }) {
  return (
    <Panel title={title}>
      {rows.length ? (
        <div className="overflow-auto">
          <table className="w-full min-w-[400px] text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-2">Artículo</th><th className="p-2 text-right">En stock</th><th className="p-2 text-right">Mínimo</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((item) => (
                <tr key={item.id}>
                  <td className="p-2 font-semibold text-slate-900">{item.name}</td>
                  <td className="p-2 text-right"><Badge tone={item.currentStock === 0 ? 'danger' : item.currentStock <= item.minimumStock ? 'warning' : 'neutral'}>{numberFormatter.format(item.currentStock)} {item.unit}</Badge></td>
                  <td className="whitespace-nowrap p-2 text-right text-slate-600">{numberFormatter.format(item.minimumStock)} {item.unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty>Sin artículos activos.</Empty>}
    </Panel>
  )
}

function TrendBar({ label, amount, maximum, tone }: { label: string; amount: number; maximum: number; tone: string }) {
  return (
    <div className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-2 text-xs text-slate-600">
      <span>{label}</span>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true"><div className={`h-full rounded-full ${amount < 0 ? "bg-rose-600" : tone}`} style={{ width: `${Math.abs(amount) / maximum * 100}%` }} /></div>
      <span className="whitespace-nowrap">{accountingMoney.format(amount)}</span>
    </div>
  )
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: 'success' | 'danger' }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-2 text-xl font-black tabular-nums ${tone === 'success' ? 'text-emerald-700' : tone === 'danger' ? 'text-rose-700' : 'text-slate-950'}`}>{value}</div>
    </div>
  )
}

function Panel({ title, children, onOpen }: { title: string; children: ReactNode; onOpen?: () => void }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-950">{title}</h2>
        {onOpen && <button className="text-sm font-semibold text-cyan-700 hover:underline" onClick={onOpen} type="button">Abrir</button>}
      </div>
      {children}
    </section>
  )
}

function SectionHeading({ id, title, onOpen }: { id: string; title: string; onOpen?: () => void }) {
  return <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-bold text-slate-950" id={id}>{title}</h2>{onOpen && <button className="text-sm font-semibold text-cyan-700 hover:underline" onClick={onOpen} type="button">Abrir {title.toLocaleLowerCase('es-AR')}</button>}</div>
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-2 text-sm text-slate-500">{children}</p>
}
