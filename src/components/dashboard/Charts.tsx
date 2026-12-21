import ViewBoundary from '../ViewBoundary'
import { useEffect, useRef, type ReactNode } from 'react'
import { LineController,LineElement,PointElement, ArcElement, BarController, BarElement, CategoryScale, Chart, DoughnutController, LinearScale, Tooltip, type ChartConfiguration } from 'chart.js'
import { numberFormatter } from '../../lib/format'

Chart.register(LineController,LineElement,PointElement,ArcElement, BarController, BarElement, CategoryScale, DoughnutController, LinearScale, Tooltip)

export const tones = { cyan: '#0e7490', aqua: '#0891b2', emerald: '#059669', amber: '#d97706', purple: '#7c3aed', rose: '#be123c', slate: '#64748b' }
const palette = [tones.cyan, tones.emerald, tones.amber, tones.purple, tones.rose, tones.slate, '#0f766e']
const compactNumber = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 })
const percent = new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 1 })
const defaultFormat = (value: number) => numberFormatter.format(value)
type Format = (value: number) => string
export type Slice = { name: string; value: number; color?: string }
type Series = { name: string; color: string; values: number[] }

export function Panel({ title, caption, children, controls }: { title: string; caption?: string; children: ReactNode; controls?: ReactNode }) {
  return <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
    <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="font-bold text-slate-950">{title}</h2>{caption && <p className="mt-1 text-xs leading-relaxed text-slate-500">{caption}</p>}</div>
      {controls && <div data-pdf-omit>{controls}</div>}
    </header>
    {children}
  </section>
}

export function Empty({ children = 'No hay datos para esta selección.' }: { children?: ReactNode }) {
  return <p className="rounded-md bg-slate-50 px-3 py-4 text-sm text-slate-600">{children}</p>
}

function Canvas({ config, title, height }: { config: ChartConfiguration<'line'> | ChartConfiguration<'bar'> | ChartConfiguration<'doughnut'>; title: string; height: number }) {
  return <ViewBoundary label={`el gráfico «${title}»`}><ChartCanvas config={config} title={title} height={height} /></ViewBoundary>
}

function ChartCanvas({ config, title, height }: Parameters<typeof Canvas>[0]) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!canvas.current) return
    const element = canvas.current
    try {
      const chart = new Chart<'bar'|'line'|'doughnut'>(element, config)
      if (!chart.ctx) throw new Error('Canvas no disponible')
      return () => chart.destroy()
    } catch (error) {
      Chart.getChart(element)?.destroy()
      throw error
    }
  }, [config])
  return <div className="relative w-full" style={{ height }}><canvas aria-label={title} ref={canvas} role="img" /></div>
}

export function Bars({ title, caption, labels, series, format = defaultFormat, horizontal = false, empty = false, controls,line=false }:
  { title: string; caption?: string; labels: string[]; series: Series[]; format?: Format; horizontal?: boolean; line?:boolean; empty?: boolean; controls?: ReactNode }) {
  const axis = horizontal ? 'x' : 'y'
  const categoryAxis = horizontal ? 'y' : 'x'
  const config: ChartConfiguration<'bar'> = {
    type: 'bar',
    data: { labels: labels.map((label) => horizontal && label.length > 28 ? `${label.slice(0, 27)}…` : label),
      datasets: series.map(({ name, color, values }) => ({ label: name, backgroundColor: color, data: values, borderRadius: 3, maxBarThickness: 32 })) },
    options: { responsive: true, maintainAspectRatio: false, animation: false, locale: 'es-AR',
      indexAxis: horizontal ? 'y' : 'x', interaction: { mode: 'index', intersect: false, axis: categoryAxis },
      scales: {
        [axis]: { beginAtZero: true, grid: { color: '#94a3b838' }, ticks: { color: '#718096', callback: (value) => compactNumber.format(Number(value)) } },
        [categoryAxis]: { grid: { display: false }, ticks: { color: '#718096', autoSkip: !horizontal, maxRotation: 0, minRotation: 0 } },
      },
      plugins: { tooltip: { callbacks: {
        title: (items) => labels[items[0]?.dataIndex] ?? '',
        label: (item) => `${item.dataset.label}: ${format(item.parsed[axis] ?? 0)}`,
      } } },
    },
  }
  return <Panel title={title} caption={caption} controls={controls}>
    {empty || !labels.length ? <Empty /> : <>
      <ul aria-label="Series del gráfico" className="mb-3 flex flex-wrap gap-x-4 gap-y-2 text-xs font-semibold text-slate-600">
        {series.map((item) => <li className="flex items-center gap-2" key={item.name}><Swatch color={item.color} />{item.name}</li>)}
      </ul>
      <Canvas config={line?{type:'line',data:{labels,datasets:series.map(s=>({label:s.name,data:s.values,borderColor:s.color,backgroundColor:s.color}))},
        options:{responsive:true,maintainAspectRatio:false,plugins:{tooltip:{callbacks:{label:ctx=>ctx.dataset.label+' · '+format(ctx.parsed.y??0)}}}}}:config} title={title} height={horizontal ? Math.max(140, labels.length * (series.length > 1 ? 36 : 28) + 30) : 235} />
      <details className="mt-3 text-sm text-slate-700">
        <summary className="cursor-pointer font-semibold text-cyan-700">Ver valores</summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-slate-50"><tr><th className="p-2" scope="col">Grupo</th>
              {series.map((item) => <th className="p-2 text-right" key={item.name} scope="col">{item.name}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">{labels.map((label, index) => <tr tabIndex={0} key={label}>
              <th className="p-2 font-medium" scope="row">{label}</th>{series.map((item) => <td className="whitespace-nowrap p-2 text-right tabular-nums" key={item.name}>{format(item.values[index])}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
      </details>
    </>}
  </Panel>
}

export function Doughnut({ title, caption, slices, format = defaultFormat,pie=false }: { pie?:boolean;title: string; caption?: string; slices: Slice[]; format?: Format }) {
  const values = slices.filter(({ value }) => value > 0)
  const total = values.reduce((sum, row) => sum + row.value, 0)
  const visible = !pie&&values.length > 7 ? [
    ...values.slice(0, 6), { name: 'Resto de grupos', value: values.slice(6).reduce((sum, row) => sum + row.value, 0) },
  ] : values
  const colors = visible.map((row, index) => row.color ?? palette[index % palette.length])
  const config: ChartConfiguration<'doughnut'> = {
    type: 'doughnut',
    data: { labels: visible.map(({ name }) => name), datasets: [{ data: visible.map(({ value }) => value), backgroundColor: colors, borderWidth: 0 }] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, locale: 'es-AR', cutout: pie?0:'68%',
      plugins: { tooltip: { callbacks: { label: ({ label, parsed }) => `${label}: ${format(parsed)} (${percent.format(parsed / total)})` } } } },
  }
  return <Panel title={title} caption={caption}>
    {visible.length === 0 ? <Empty /> : <div className="grid items-center gap-x-5 gap-y-3 sm:grid-cols-[minmax(96px,0.9fr)_minmax(0,1.2fr)]">
      <Canvas config={config} title={title} height={180} />
      <ul aria-label="Distribución y porcentajes" className="min-w-0 divide-y divide-slate-100 text-xs text-slate-700">
        {visible.map((row, index) => <li tabIndex={0} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 py-2" key={`${row.name}-${index}`}>
          <Swatch color={colors[index]} /><span className="break-words" title={row.name}>{row.name}</span>
          <span className="text-right tabular-nums"><strong className="block whitespace-nowrap text-slate-900">{format(row.value)}</strong>{percent.format(row.value / total)}</span>
        </li>)}
      </ul>
      {values.length > visible.length && <details className="text-xs text-slate-700 sm:col-span-2">
        <summary className="cursor-pointer font-semibold text-cyan-700">Ver grupos restantes</summary>
        <ul className="mt-2 divide-y divide-slate-100">{values.slice(6).map(({ name, value }) => <li className="flex justify-between gap-2 py-1" key={name}>
          <span>{name}</span><span className="whitespace-nowrap">{format(value)} ({percent.format(value / total)})</span>
        </li>)}</ul>
      </details>}
    </div>}
  </Panel>
}

function Swatch({ color }: { color: string }) {
  return <span aria-hidden="true" className="inline-block size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: color }} />
}
