import { PdfReport } from './ui/PdfReport'
import ViewBoundary from './ViewBoundary'
import { lazy, Suspense, useState, type FormEvent } from 'react'
import { displayAccountingDate } from '../application/accountingApi'
import { loadDashboard } from '../application/dashboardApi'
import { useDashboardFilters } from './dashboard/DashboardFilters'
import type { DashboardArea, DashboardCriteria } from '../domain/dashboard'
import { presetDateRange, type DateRange, type RangePreset } from '../domain/operatingCalendar'
import { useAccountingQuery } from './contabilidad/useAccountingQuery'
import DateInput from './ui/DateInput'

const reportTitles: Record<DashboardArea, string> = {
  general: 'Panel de gestión',
  stock: 'Indicadores de stock',
  production: 'Indicadores de producción',
  accounting: 'Indicadores de contabilidad',
}

const createSections = () => lazy(() => import('./dashboard/DashboardSections'))

type Preset = RangePreset | 'custom' | 'history'
const presets: { id: Preset; label: string }[] = [
  { id: 'today', label: 'Hoy' },
  { id: 'week', label: 'Esta semana' },
  { id: 'current', label: 'Este mes' },
  { id: 'previous', label: 'Mes anterior' },
  { id: 'complete', label: 'Últimos tres meses completos' },
  { id: 'year', label: 'Año actual' },
  { id: 'history', label: 'Histórico' },
  { id: 'custom', label: 'Rango personalizado' },
]
const field = 'rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950'

interface DashboardProps {
  area?: DashboardArea
  revision?: number
  onNavigate?: (module: 'stock' | 'produccion' | 'contabilidad') => void
}

export default function Dashboard({ area = 'general', revision = 0, onNavigate }: DashboardProps) {
  const {
    selection: { preset, range },
    patch,
    criteria,
    consumeIntent,
    scope,
    controls,
    metadata,
  } = useDashboardFilters(area)
  const [draft, setDraft] = useState(range)
  const [attempt, setAttempt] = useState(0)

  function selectPreset(next: Preset) {
    patch({ preset: next })
    if (next === 'custom') {
      setDraft(range)
    } else if (next !== 'history') {
      patch({ range: presetDateRange(next) })
    }
  }

  function applyCustomRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    patch({ range: draft })
  }

  return (
    <div className="space-y-5">
      {area === 'general' && <h1 className="text-2xl font-black text-slate-950">Panel de gestión</h1>}
      {scope.filters.itemId || scope.dated ? (
        <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4">
          {scope.dated && (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
                  Período
                  <select
                    className={field}
                    value={preset}
                    onChange={(event) => selectPreset(event.target.value as Preset)}
                  >
                    {presets.map(({ id, label }) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                {preset === 'custom' && (
                  <form className="flex flex-wrap items-end gap-3" onSubmit={applyCustomRange}>
                    <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
                      Desde
                      <DateInput
                        className={field}
                        min="1900-01-01"
                        max={draft.to || '2099-12-31'}
                        value={draft.from}
                        required
                        onChange={(event) => setDraft({ ...draft, from: event.target.value })}
                      />
                    </label>
                    <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
                      Hasta
                      <DateInput
                        className={field}
                        min={draft.from || '1900-01-01'}
                        max="2099-12-31"
                        value={draft.to}
                        required
                        onChange={(event) => setDraft({ ...draft, to: event.target.value })}
                      />
                    </label>
                    <button
                      className="rounded-md bg-cyan-700 px-3 py-2 text-sm font-semibold text-white hover:bg-cyan-800"
                      type="submit"
                    >
                      Aplicar
                    </button>
                  </form>
                )}
              </div>
              <p aria-live="polite" className="text-sm font-semibold tabular-nums text-slate-700">
                {preset === 'history' ? 'Todas las fechas' : `${displayAccountingDate(range.from)} al ${displayAccountingDate(range.to)}`}
                <span className="block text-xs font-normal text-slate-500">Hora de Rosario</span>
              </p>
            </>
          )}
          {controls}
        </div>
      ) : null}
      <DashboardResult
        consumeIntent={consumeIntent}
        criteria={criteria}
        metadata={metadata}
        area={area}
        range={preset === 'history' ? null : range}
        key={`${JSON.stringify(criteria)}-${area}-${preset === 'history'}-${range.from}-${range.to}-${revision}-${attempt}`}
        onNavigate={onNavigate}
        retry={() => setAttempt((current) => current + 1)}
      />
    </div>
  )
}

function DashboardResult({
  consumeIntent,
  area,
  range,
  criteria,
  metadata,
  onNavigate,
  retry,
}: DashboardProps & {
  consumeIntent: () => string | undefined
  criteria: DashboardCriteria
  metadata: string[]
  area: DashboardArea
  range: DateRange | null
  retry: () => void
}) {
  // La clave del componente fija una consulta completa y desmonta las solicitudes anteriores.
  const [Sections] = useState(createSections)
  const [load] = useState(() => async (signal: AbortSignal) => {
    await Promise.resolve()
    signal.throwIfAborted()
    return loadDashboard(area, range, criteria, signal, consumeIntent())
  })
  const { data, error } = useAccountingQuery(load, 0)
  const loading = (
    <p role="status" className="rounded-md bg-white p-4 text-sm text-slate-600">
      Cargando indicadores…
    </p>
  )
  if (error)
    return (
      <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        {error}{' '}
        <button className="ml-2 font-semibold underline" onClick={retry} type="button">
          Reintentar
        </button>
      </p>
    )
  return data ? (
    <ViewBoundary label="el panel de indicadores" retry={retry}>
    <Suspense fallback={loading}>
      <PdfReport
        kind="Panel"
        title={reportTitles[area]}
        dashboard
        disabled={!data.stock && !data.production && !data.accounting}
        metadata={[
          range ? `Período del ${displayAccountingDate(range.from)} al ${displayAccountingDate(range.to)}` : 'Histórico · Todas las fechas',
          ...metadata,
        ]}
      >
        <Sections area={area} data={data} onNavigate={onNavigate} />
      </PdfReport>
    </Suspense>
    </ViewBoundary>
  ) : (
    loading
  )
}
