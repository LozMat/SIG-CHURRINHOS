import { movementNames } from '../../domain/dashboard'
import { auditActivity } from '../../application/activity'
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { accountingMoney, displayAccountingDate } from '../../application/accountingApi'
import type { DashboardData } from '../../application/dashboardApi'
import type { DashboardArea, DashboardCriteria } from '../../domain/dashboard'
import { numberFormatter } from '../../lib/format'
import Badge from '../ui/Badge'
import { Bars, Doughnut, Empty, Panel, tones } from './Charts'

type AccountingData = NonNullable<DashboardData['accounting']>
type ProductionData = NonNullable<DashboardData['production']>
type StockData = NonNullable<DashboardData['stock']>

const currency = (value: number) => accountingMoney.format(value)
const quantity = (value: number, unit: string) => `${numberFormatter.format(value)} ${unit}`
const monthLabel = (month: string) => month.split('-').reverse().join('/')
const words = (value: string) => value.toLowerCase().replace(/_/g, ' ').replace(/^./, (initial) => initial.toUpperCase())
const paymentNames: Record<string, string> = { TRANSFERENCIA: 'Transferencia', TARJETA: 'Tarjeta', EFECTIVO: 'Efectivo', OTRO: 'Otro medio' }
const stockStates = [
  { code: 'SIN_STOCK', name: 'Agotado', color: tones.rose }, { code: 'BAJO_MINIMO', name: 'Bajo mínimo', color: tones.amber },
  { code: 'ALERTA', name: 'En el mínimo', color: tones.purple }, { code: 'NORMAL', name: 'Normal', color: tones.emerald },
] as const

export type Disclosure = {
  expanded: string[]
  setExpanded: (next: string[]) => void
  reveal: RefObject<boolean>
}

const categories = [
  { key: 'accounting', title: 'Contabilidad', module: 'contabilidad' },
  { key: 'stock', title: 'Inventario', module: 'stock' },
  { key: 'production', title: 'Producción', module: 'produccion' },
] as const

export default function DashboardSections({ data, area, onNavigate, criteria, disclosure }: {
  data: DashboardData
  area: DashboardArea
  criteria: DashboardCriteria
  disclosure: Disclosure
  onNavigate?: (module: 'stock' | 'produccion' | 'contabilidad') => void
}) {
  const general = area === 'general'
  const { expanded, setExpanded, reveal } = disclosure
  const container = useRef<HTMLDivElement>(null)
  const available = categories.filter(({ key }) => data[key])

  function open(key: string, source: 'manual' | 'filters') {
    void auditActivity({ action: 'indicator', section: key, source })
  }

  useLayoutEffect(() => {
    if (!reveal.current || !available.length) return
    reveal.current = false
    const specific = {
      accounting: criteria.operation || criteria.status || criteria.customerId,
      stock: criteria.movement,
      production: criteria.batchState,
    }
    const matching = available.filter(({ key }) => specific[key])
    const targets = (matching.length ? matching : available).map(({ key }) => key)
    for (const key of targets) if (!expanded.includes(key)) open(key, 'filters')
    setExpanded([...new Set([...expanded, ...targets])])
    const target = container.current?.querySelector<HTMLButtonElement>('[data-indicator="' + targets[0] + '"]')
    target?.focus({ preventScroll: true })
    // Esperar el alto definitivo de los paneles abiertos antes de desplazar.
    requestAnimationFrame(() => {
      if (target?.isConnected && document.activeElement === target) target.scrollIntoView({ block: 'start' })
    })
  }, [available, criteria, expanded, reveal, setExpanded])

  if (!available.length) return <Empty>Tu cuenta todavía no tiene permisos para consultar estos indicadores.</Empty>
  return <div ref={container} className="grid min-w-0 gap-4">
    {available.map(({ key, title, module }) => {
      const visible = expanded.includes(key)
      function toggle() {
        if (!visible) open(key, 'manual')
        setExpanded(visible ? expanded.filter(item => item !== key) : [...expanded, key])
      }
      return <section key={key} className="min-w-0">
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4">
          <h2 className="min-w-0 flex-1 text-lg font-bold text-slate-950">
            <button type="button" aria-expanded={visible} aria-controls={'indicators-' + key}
              data-pdf-omit data-indicator={key} onClick={toggle}
              className="flex w-full scroll-mt-6 items-center gap-3 py-4 text-left">
              <span aria-hidden data-pdf-omit className="text-cyan-700">{visible ? '▾' : '▸'}</span>
              {title}
            </button>
            <span hidden data-pdf-only>{title}</span>
          </h2>
          {general && onNavigate && <button data-pdf-omit className="rounded px-2 py-2 text-sm font-semibold text-cyan-700 hover:underline"
            onClick={() => onNavigate(module)} type="button">Abrir {title.toLowerCase()}</button>}
        </div>
        {/* Mantener el ancho permite capturar los gráficos cerrados en el PDF. */}
        <div id={'indicators-' + key} inert={!visible} data-indicator-content
          className={visible ? 'pt-4' : 'invisible h-0 overflow-hidden'}>
          <div className="grid min-w-0 gap-4">
            {key === 'accounting' && data.accounting && <AccountingPanel data={data.accounting} detailed={!general} />}
            {key === 'stock' && data.stock && <StockPanel data={data.stock} detailed={!general} />}
            {key === 'production' && data.production && <ProductionPanel data={data.production} detailed={!general} />}
          </div>
        </div>
      </section>
    })}
  </div>
}

function Metrics({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))]">{children}</dl>
}

function Metric({ label, value, detail, tone }: { label: string; value: ReactNode; detail?: string; tone?: 'positive' | 'negative' }) {
  return <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-4">
    <dt className="text-xs font-semibold text-slate-600">{label}</dt>
    <dd className={`mt-1.5 break-words text-base font-extrabold tracking-tight tabular-nums sm:text-xl ${tone === 'positive' ? 'text-emerald-700' : tone === 'negative' ? 'text-rose-700' : 'text-slate-950'}`}>{value}</dd>
    {detail && <dd className="mt-1 text-xs text-slate-500">{detail}</dd>}
  </div>
}

function AccountingPanel({ data, detailed }: { data: AccountingData; detailed: boolean }) {
  const { cash, monthlyCash, trade, hasMovements, hasBalanceHistory } = data
  const labels = monthlyCash.map(({ month }) => monthLabel(month))
  const movementCaption = 'Cobros y pagos efectivos por fecha contable, con sus compensaciones.'
  return <>
    {!hasMovements && !trade?.sales.count && !trade?.purchases.count && !data.cancelled?.count &&
      <Empty>Sin operaciones ni movimientos para los filtros seleccionados.</Empty>}
    <Metrics>
      <Metric label="Ingresos de caja" value={currency(cash.income)} tone="positive" />
      <Metric label="Egresos de caja" value={currency(cash.expenses)} />
      <Metric label="Resultado de caja" value={currency(cash.result)} detail="Ingresos menos egresos del período" tone={cash.result < 0 ? 'negative' : 'positive'} />
      {data.cancelled && <Metric label="Comprobantes anulados" value={data.cancelled.count}
        detail={`Importe original · ${currency(data.cancelled.total)}. Excluido de las ventas y compras vigentes.`} />}
      {trade && !data.cancelled && <>
        <Metric label="Ventas confirmadas" value={currency(trade.sales.total)} detail={`${numberFormatter.format(trade.sales.count)} ${trade.sales.count === 1 ? 'operación' : 'operaciones'}`} />
        <Metric label="Compras confirmadas" value={currency(trade.purchases.total)} detail={`${numberFormatter.format(trade.purchases.count)} ${trade.purchases.count === 1 ? 'operación' : 'operaciones'}`} />
      </>}
    </Metrics>
    {trade&&!data.cancelled&&<Distribution groups={trade.distribution} purchases={trade.purchasesByMaterial}/>}
    {detailed && <Metrics>
      <Metric label="Saldo de caja acumulado" value={currency(cash.accumulated)} detail="Desde el primer movimiento hasta el fin del período" />
      {trade && !data.cancelled && <>
        <Metric label="Pendiente de cobro" value={currency(trade.sales.pending)} detail="Saldo vigente de las ventas del período" />
        <Metric label="Pendiente de pago" value={currency(trade.purchases.pending)} detail="Saldo vigente de las compras del período" />
      </>}
    </Metrics>}
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <Bars title="Ingresos y egresos por mes" caption={movementCaption} labels={labels} format={currency} empty={!hasMovements} series={[
        { name: 'Ingresos', color: tones.emerald, values: monthlyCash.map(({ income }) => income) },
        { name: 'Egresos', color: tones.amber, values: monthlyCash.map(({ expenses }) => expenses) },
      ]} />
      <Doughnut title="Composición de egresos" caption="Pagos brutos del período por categoría, antes de compensaciones." slices={data.expensesByCategory} format={currency} />
      {detailed && <>
        <Bars title="Resultado por mes" caption={movementCaption} labels={labels} format={currency} empty={!hasMovements} series={[
          { name: 'Resultado de caja', color: tones.cyan, values: monthlyCash.map(({ result }) => result) },
        ]} />
        <Bars line title="Evolución del saldo de caja" caption="Saldo acumulado al cierre de cada tramo. Excluye el patrimonio inicial." labels={labels}
          format={currency} empty={!hasMovements && !hasBalanceHistory} series={[
            { name: 'Saldo acumulado', color: tones.purple, values: monthlyCash.map(({ accumulated }) => accumulated) },
          ]} />
        {trade && !data.cancelled && <>
          <Bars title="Compras y ventas por mes" caption="Importes comerciales confirmados de operaciones vigentes por fecha contable." labels={labels} format={currency}
            empty={trade.purchases.count + trade.sales.count === 0} series={[
              { name: 'Compras', color: tones.amber, values: trade.monthly.map(({ purchases }) => purchases) },
              { name: 'Ventas', color: tones.aqua, values: trade.monthly.map(({ sales }) => sales) },
            ]} />
          <Doughnut title="Cobros de ventas por medio" caption="Cobros efectivos brutos del período, antes de compensaciones." format={currency}
            slices={trade.receiptsByMethod.map((row) => ({ ...row, name: paymentNames[row.name] ?? words(row.name) }))} />
        </>}
      </>}
    </div>
  </>
}

function StockPanel({ data, detailed }: { data: StockData; detailed: boolean }) {
  const { items, movementKinds } = data
  const ordered = [...(items ?? [])].sort((left, right) => stockStates.findIndex(({ code }) => code === left.status) - stockStates.findIndex(({ code }) => code === right.status)
    || left.name.localeCompare(right.name, 'es-AR') || left.code.localeCompare(right.code))
  const states = stockStates.map((status) => ({ ...status, value: ordered.filter((item) => item.status === status.code).length }))
  const critical = ordered.filter(({ status }) => status === 'SIN_STOCK' || status === 'BAJO_MINIMO')
  return <>
    {items && <Metrics>
      <Metric label="Artículos activos" value={items.length} detail="Existencias al momento de la consulta" />
      <Metric label="Artículos críticos" value={critical.length} detail="Agotados o por debajo del mínimo" tone={critical.length ? 'negative' : 'positive'} />
      {detailed && <Metric label="Artículos en el mínimo" value={states[2].value} />}
    </Metrics>}
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      {items && <>
        <Panel title="Artículos críticos" caption="Saldo actual de los artículos activos, agrupados por prioridad.">
          {critical.length === 0 ? <Empty>No hay artículos críticos.</Empty> : <ul className="max-h-72 divide-y divide-slate-100 overflow-auto text-sm">
            {critical.map((item) => <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={item.code}>
              <span className="text-slate-900"><strong>{item.name}</strong><span className="ml-2 text-xs text-slate-500">{item.code}</span></span>
              <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-slate-600">Mín. {quantity(item.minimum, item.unit)}</span>
                <Badge tone={item.status === 'SIN_STOCK' ? 'danger' : 'warning'}>{quantity(item.current, item.unit)}</Badge></div>
            </li>)}
          </ul>}
        </Panel>
        <Doughnut title="Estado de las existencias" caption="Cantidad de artículos activos por estado al momento de la consulta." slices={states} />
        <InventoryComparison items={ordered} limit={data.limit} />
      </>}
      {movementKinds && <Bars title="Movimientos por tipo" caption="Cantidad de movimientos por fecha operativa en el período."
        labels={movementKinds.map(({ name }) => movementNames[name] ?? words(name))} horizontal series={[
          { name: 'Movimientos', color: tones.cyan, values: movementKinds.map(({ value }) => value) },
        ]} />}
    </div>
  </>
}

function Distribution({ groups, purchases }: { purchases: boolean; groups: NonNullable<AccountingData['trade']>['distribution'] }) {
  const [unit, setUnit] = useState('ARS')
  const selected = groups.find((g) => g.unit === unit) ?? groups[0]
  const format = (v: number) => (selected.unit === 'ARS' ? currency(v) : quantity(v, selected.unit))
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-3 items-center">
        <label className="font-semibold">
          {purchases ? 'Compras por materia prima' : 'Ventas por producto'}{' '}
          <select
            className="ml-2 rounded border bg-white p-2 text-sm"
            value={selected.unit}
            onChange={(e) => setUnit(e.target.value)}
          >
            {groups.map((g) => (
              <option key={g.unit} value={g.unit}>
                {g.unit === 'ARS' ? (purchases ? 'Importe (ARS)' : 'Ingresos (ARS)') : 'Cantidad (' + g.unit + ')'}
              </option>
            ))}
          </select>
        </label>
        <strong>Total · {format(selected.total)}</strong>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Doughnut
          pie
          title={purchases ? 'Participación por materia prima' : 'Participación por producto'}
          caption={purchases ? 'Compras vigentes por comprobante completo, incluidos adicionales.' : 'Ventas vigentes, netas de descuentos y sin envío.'}
          slices={selected.slices}
          format={format}
        />
        <Bars
          horizontal
          title={purchases ? 'Materias primas principales' : 'Productos principales'}
          labels={selected.top.map((t) => t.name)}
          format={format}
          series={[{ name: selected.unit, color: tones.cyan, values: selected.top.map((t) => t.value) }]}
        />
      </div>
    </div>
  )
}

function InventoryComparison({ items, limit }: { limit: number; items: NonNullable<StockData['items']> }) {
  const kinds = new Set(items.map(item => item.kind))
  const [kind, setKind] = useState(kinds.has('MATERIA_PRIMA') ? 'MATERIA_PRIMA' : 'PRODUCTO_TERMINADO')
  const [order, setOrder] = useState('critical')
  const subset = items.filter((i) => i.kind === kind)
  const units = [...new Set(subset.map(({ unit }) => unit))].sort((a, b) => a.localeCompare(b))
  const [selectedUnit, setUnit] = useState(units[0])
  const [page, setPage] = useState(1)
  const unit = units.includes(selectedUnit) ? selectedUnit : units[0]
  const matching = subset
    .filter((item) => order === 'critical' || item.unit === unit)
    .sort((a, b) => {
      if (order !== 'critical')
        return (a.current - b.current) * (order === 'high' ? -1 : 1) || a.code.localeCompare(b.code)
      return (
        Number(b.current <= 0) - Number(a.current <= 0) ||
        (a.coverage ?? Infinity) - (b.coverage ?? Infinity) ||
        a.code.localeCompare(b.code)
      )
    })
  const perPage = limit
  const pages = Math.max(1, Math.ceil(matching.length / perPage))
  const current = Math.min(page, pages)
  const slice = matching.slice((current - 1) * perPage, current * perPage)
  const maxCoverage = slice.reduce((max, item) => Math.max(max, item.coverage ?? 0), 100)
  const controls = (
    <div className="flex flex-wrap gap-2 text-sm">
      {kinds.size > 1 && <select
        aria-label="Tipo de existencia"
        className="border p-1 rounded"
        value={kind}
        onChange={(e) => {
          setKind(e.target.value)
          setPage(1)
        }}
      >
        <option value="MATERIA_PRIMA">Materias primas</option>
        <option value="PRODUCTO_TERMINADO">Productos terminados</option>
      </select>}
      <select
        aria-label="Orden de existencias"
        className="border p-1 rounded"
        value={order}
        onChange={(e) => {
          setOrder(e.target.value)
          setPage(1)
        }}
      >
        <option value="critical">Stock crítico</option>
        <option value="high">Mayor existencia</option>
        <option value="low">Menor existencia</option>
      </select>
    </div>
  )
  if (order === 'critical')
    return (
      <Panel title="Cobertura del mínimo" controls={controls}>
        {matching.length === 0 && <Empty />}
        {slice.map((i) => (
          <div key={i.code} tabIndex={0} className="py-2 text-sm">
            <div className="flex justify-between gap-2">
              <span>
                {i.name} · {i.code}
              </span>
              <strong>
                {quantity(i.current, i.unit)} ·{' '}
                {i.coverage === null ? 'Sin mínimo' : numberFormatter.format(i.coverage) + '%'}
              </strong>
            </div>
            <div className="mt-1 h-2 rounded bg-slate-100">
              <div
                className={
                  'h-full rounded ' +
                  (i.current <= 0 ? 'bg-red-600' : i.current <= i.minimum ? 'bg-amber-500' : 'bg-cyan-600')
                }
                style={{ width: (Math.max(0, i.coverage ?? 0) / maxCoverage) * 100 + '%' }}
              />
            </div>
          </div>
        ))}
      </Panel>
    )
  return (
    <>
      <Bars
        title="Stock actual frente al mínimo"
        caption={unit ? `Artículos activos en ${unit}.` : undefined}
        labels={slice.map(({ name, code }) => `${name} · ${code}`)}
        horizontal
        format={(value) => quantity(value, unit)}
        series={[
          { name: 'Stock actual', color: tones.cyan, values: slice.map(({ current }) => current) },
          { name: 'Stock mínimo', color: tones.amber, values: slice.map(({ minimum }) => minimum) },
        ]}
        controls={
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
            {controls}
            {units.length > 1 && (
              <label className="font-semibold">
                Unidad{' '}
                <select
                  className="ml-1 rounded border border-slate-300 bg-white p-1"
                  value={unit}
                  onChange={(event) => {
                    setUnit(event.target.value)
                    setPage(1)
                  }}
                >
                  {units.map((unit) => (
                    <option key={unit}>{unit}</option>
                  ))}
                </select>
              </label>
            )}
            {pages > 1 && (
              <>
                <button
                  aria-label="Artículos anteriores"
                  className="rounded border border-slate-300 px-2 py-1 disabled:opacity-40"
                  type="button"
                  disabled={current === 1}
                  onClick={() => setPage(current - 1)}
                >
                  ‹
                </button>
                <span>
                  {current} / {pages}
                </span>
                <button
                  aria-label="Artículos siguientes"
                  className="rounded border border-slate-300 px-2 py-1 disabled:opacity-40"
                  type="button"
                  disabled={current === pages}
                  onClick={() => setPage(current + 1)}
                >
                  ›
                </button>
              </>
            )}
          </div>
        }
      />
      {pages > 1 && (
        <section hidden data-pdf-only>
          <h2>Comparación completa de existencias en {unit}</h2>
          <table>
            <thead>
              <tr>
                <th>Artículo</th>
                <th>Código</th>
                <th>Stock actual</th>
                <th>Stock mínimo</th>
              </tr>
            </thead>
            <tbody>
              {matching.map((item) => (
                <tr key={item.code}>
                  <td>{item.name}</td>
                  <td>{item.code}</td>
                  <td>{quantity(item.current, unit)}</td>
                  <td>{quantity(item.minimum, unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  )
}

function ProductionPanel({ data, detailed }: { data: ProductionData; detailed: boolean }) {
  const [unit, setUnit] = useState(data.output[0]?.unit)
  const output = data.output.find((row) => row.unit === unit) ?? data.output[0]
  const lots = data.recent.flatMap((batch) => batch.obtained !== null && batch.unit === output?.unit
    ? [{ code: batch.code, target: batch.target, obtained: batch.obtained }] : []).slice(0, data.limit)
  const completed = 'Lotes finalizados o ajustados por fecha prevista.'
  return <>
    <Metrics>
      <Metric label="Lotes previstos" value={data.count} detail="Todos los estados dentro del período" />
      <Metric label="Lotes cerrados vigentes" value={data.completedCount} detail="Finalizados y ajustados" />
      {data.output.map((row) => <Metric key={row.unit} label="Producción obtenida" value={quantity(row.obtained, row.unit)} detail="Cantidad registrada en el cierre" />)}
    </Metrics>
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      {detailed && <>
        {output && <Bars title="Cantidad obtenida por lote"
          caption={`Cierres vigentes más recientes por fecha prevista · ${output.unit}`}
          labels={lots.map((batch) => batch.code)}
          horizontal format={(value) => quantity(value, output.unit)}
          series={[
            {name:'Objetivo', color:tones.slate, values:lots.map((batch) => batch.target)},
            {name:'Obtenida', color:tones.emerald, values:lots.map((batch) => batch.obtained)},
          ]} />}
        <Bars title="Lotes por mes" caption="Cantidad de lotes por fecha prevista." labels={data.monthlyCounts.map(({ name }) => monthLabel(name))} empty={!data.count}
          series={[{ name: 'Lotes', color: tones.cyan, values: data.monthlyCounts.map(({ value }) => value) }]} />
        <Doughnut title="Lotes por estado" caption="Cada lote se cuenta según su estado actual." slices={data.states.map((row) => ({ ...row, name: words(row.name) }))} />
        <Bars title="Producción estimada y obtenida" caption={output ? `${completed} Cantidades en ${output.unit}.` : completed}
          labels={output?.monthly.map(({ month }) => monthLabel(month)) ?? []} format={(value) => quantity(value, output?.unit ?? '')}
          controls={data.output.length > 1 && <label className="text-xs font-semibold text-slate-700">Unidad <select className="ml-1 rounded border border-slate-300 bg-white p-1"
            value={output?.unit} onChange={(event) => setUnit(event.target.value)}>{data.output.map((row) => <option key={row.unit}>{row.unit}</option>)}</select></label>}
          series={[
            { name: 'Objetivo', color: tones.slate, values: output?.monthly.map(({ target }) => target) ?? [] },
            { name: 'Obtenida', color: tones.emerald, values: output?.monthly.map(({ obtained }) => obtained) ?? [] },
          ]} />
        <Doughnut title="Merma de producto por causa" caption={output ? `${completed} Cantidades en ${output.unit}.` : completed}
          slices={output?.waste ?? []} format={(value) => quantity(value, output?.unit ?? '')} />
        <Bars title="Producción obtenida por producto" caption={output ? `${completed} Hasta ${data.limit} productos en ${output.unit}.` : completed}
          labels={output?.products.slice(0, data.limit).map(({ name }) => name) ?? []} horizontal format={(value) => quantity(value, output?.unit ?? '')}
          series={[{ name: 'Obtenida', color: tones.emerald, values: output?.products.slice(0, data.limit).map(({ value }) => value) ?? [] }]} />
      </>}
      <Panel title={detailed ? 'Producción por lote' : 'Últimos lotes del período'} caption="Por fecha prevista. Solo se computan cierres vigentes.">
        {data.recent.length === 0 ? <Empty>No hay lotes para el período.</Empty> : <ul className="max-h-96 overflow-auto divide-y divide-slate-100 text-sm">
          {data.recent.map((batch) => <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={batch.code}>
            <div className="text-slate-900"><strong>{batch.product}</strong><p className="text-xs text-slate-500">{batch.code} · {displayAccountingDate(batch.date)}</p></div>
            <div className="text-right tabular-nums">
              <strong>{batch.obtained === null ? 'Sin cierre vigente' : 'Obtenida · ' + quantity(batch.obtained, batch.unit)}</strong>
              <p className="text-xs text-slate-500">Objetivo · {quantity(batch.target, batch.unit)}</p>
            </div>
            <Badge>{words(batch.state)}</Badge>
          </li>)}
        </ul>}
      </Panel>
    </div>
  </>
}
