import { createContext, useContext, useRef, useState, type ReactNode, type Dispatch, type SetStateAction } from 'react'
import type { PermissionCode } from '../../domain/security'
import {
  dashboardAccess,
  dashboardScope,
  movementNames,
  itemKindLabels as kinds,
  operationLabels as operations,
  operationStateLabels as states,
  batchStateLabels,
  type DashboardArea,
  type DashboardCriteria,
} from '../../domain/dashboard'
import { presetDateRange, type RangePreset, type DateRange } from '../../domain/operatingCalendar'
import Search, { type Option } from '../ui/Search'

type Selection = {
  preset: RangePreset | 'custom' | 'history'
  range: DateRange
  item?: Option
  customer?: Option
  kind?: string
  movement?: string
  batchState?: string
  status?: string
  operation?: string
}
function initialSelection(): Selection {
  return { preset: 'current', range: presetDateRange('current') }
}
const Filters = createContext<{
  selection: Selection
  set: Dispatch<SetStateAction<Selection>>
  access: ReturnType<typeof dashboardAccess>
} | null>(null)

export function DashboardProvider({
  children,
  permissions,
}: {
  children: ReactNode
  permissions: PermissionCode[]
}) {
  const [selection, set] = useState(initialSelection)
  const access = dashboardAccess((code) => permissions.includes(code))
  return <Filters.Provider value={{ selection, set, access }}>{children}</Filters.Provider>
}

export function useDashboardFilters(area: DashboardArea, onCommit: (apply: boolean) => void) {
  const context = useContext(Filters)
  if (!context) throw new Error('Falta el contexto de filtros del panel.')
  const { selection: applied, set, access } = context
  const general = area === 'general'
  const [pending, setPending] = useState(applied)
  const selection = general ? pending : applied
  const scope = dashboardScope(area, access)
  const allowed = scope.filters
  const { item, customer, operation, batchState, movement, kind, status } = selection
  const intent = useRef<'apply' | 'clear' | undefined>(undefined)
  const patch = (partial: Partial<Selection>) => {
    if (!general) intent.current = 'apply'
    const update = general ? setPending : set
    update(current => ({ ...current, ...partial }))
  }
  function consumeIntent() {
    const next = intent.current
    intent.current = undefined
    return next
  }
  const result = describe(applied, scope)
  const { productOnly, selectedItem, material, compatibleOperation, active, note, productionNote } =
    selection === applied ? result : describe(selection, scope)
  function apply() {
    intent.current = 'apply'
    set(selection)
    onCommit(true)
  }
  function clear() {
    intent.current = 'clear'
    const next = initialSelection()
    setPending(next)
    set(next)
    onCommit(false)
  }
  const choice = (
    label: string,
    options: Record<string, string>,
    value: string | undefined,
    change: (next?: string) => void,
  ) => (
    <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
      {label}
      <select
        className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950"
        value={value ?? ''}
        onChange={(e) => change(e.target.value || undefined)}
      >
        <option value="">Todas las opciones</option>
        {Object.entries(options).map(([code, text]) => (
          <option key={code} value={code}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
  const controls = (
    <>
      <div className="grid w-full gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {allowed.kind &&
          choice('Tipo de artículo', kinds, kind, (next) =>
            patch({
              kind: next,
              item: next && next !== item?.kind ? undefined : item,
              ...(next === 'MATERIA_PRIMA' && {
                customer: undefined,
                operation: compatibleOperation === 'COMPRA' ? 'COMPRA' : undefined,
              }),
            }),
          )}
        {allowed.itemId && (
          <Search
            label={productOnly ? 'Producto' : 'Artículo'}
            placeholder="Nombre o código"
            value={selectedItem}
            entity={productOnly ? 'panelProducts' : kind === 'MATERIA_PRIMA' ? 'panelMaterials' : 'panelItems'}
            onChange={(item) =>
              patch({
                item,
                ...(item?.kind === 'MATERIA_PRIMA' && {
                  customer: undefined,
                  operation: operation === 'COMPRA' ? 'COMPRA' : undefined,
                }),
              })
            }
          />
        )}
        {allowed.movement &&
          choice('Movimiento de stock', movementNames, movement, (movement) => patch({ movement }))}
        {allowed.batchState &&
          choice('Estado del lote', batchStateLabels, batchState, (batchState) => patch({ batchState }))}
        {allowed.operation &&
          choice(
            'Operación contable',
            material ? { COMPRA: 'Compras' } : operations,
            compatibleOperation,
            (next) => patch({ operation: next, customer: next && next !== 'VENTA' ? undefined : customer }),
          )}
        {allowed.status && choice('Estado de la operación', states, status, (status) => patch({ status }))}
        {allowed.customerId && !material && (!operation || operation === 'VENTA') && (
          <Search
            entity="panelCustomers"
            label="Cliente de la venta"
            placeholder="Todos los clientes"
            value={customer}
            onChange={(customer) => patch({ customer })}
          />
        )}
      </div>
      <div className="flex w-full flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs">
        <span className="font-semibold text-slate-600">
          {selection !== applied ? 'Cambios pendientes' : active.length ? 'Filtros activos' : 'Sin filtros adicionales'}
        </span>
        {active.map((label, i) => (
          <span key={i} className="rounded-full bg-cyan-50 px-3 py-1 font-medium text-cyan-800">
            {label}
          </span>
        ))}
        <button
          type="button"
          className="ml-auto rounded-md border border-slate-300 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50"
          onClick={clear}
        >
          Limpiar filtros
        </button>
        {general && <button type="submit" form="apply-dashboard"
          className="rounded-md bg-cyan-700 px-4 py-2 font-semibold text-white hover:bg-cyan-800">
          Aplicar filtros
        </button>}
      </div>
      {(note || productionNote) && (
        <p className="text-xs text-slate-600">
          {note} {productionNote}
        </p>
      )}
    </>
  )
  return {
    selection,
    criteria: result.criteria,
    applied,
    apply,
    consumeIntent,
    patch,
    scope,
    metadata: [...result.active, result.note, result.productionNote].filter(Boolean),
    controls,
  }
}

function describe(selection: Selection, scope: ReturnType<typeof dashboardScope>) {
  const allowed = scope.filters
  const { item, customer, operation, batchState, movement, kind, status } = selection
  const productOnly = !allowed.kind || kind === 'PRODUCTO_TERMINADO'
  const selectedItem = productOnly && item?.kind === 'MATERIA_PRIMA' ? undefined : item
  const criteria: DashboardCriteria = {}
  const active: string[] = []
  function add(key: keyof DashboardCriteria, value: string | undefined, label: string) {
    if (allowed[key] && value) {
      criteria[key] = value
      active.push(label)
    }
  }
  add('kind', kind, kinds[kind ?? ''])
  const material = allowed.kind && (kind === 'MATERIA_PRIMA' || selectedItem?.kind === 'MATERIA_PRIMA')
  const compatibleOperation = material && operation !== 'COMPRA' ? undefined : operation
  add('itemId', selectedItem?.id.toString(), selectedItem?.name + ' · ' + selectedItem?.code)
  add('batchState', batchState, 'Lotes · ' + batchStateLabels[batchState ?? ''])
  add('movement', movement, 'Stock · ' + movementNames[movement ?? ''])
  add('operation', compatibleOperation, operations[compatibleOperation ?? ''])
  add('status', status, 'Operaciones · ' + states[status ?? ''])
  if (!material) add('customerId', customer?.id.toString(), 'Cliente · ' + customer?.name)
  const wholeTicket = scope.trade && (criteria.itemId || criteria.kind)
  const note = wholeTicket
    ? 'Contabilidad incluye los comprobantes completos que contienen los artículos seleccionados.'
    : ''
  const productionNote =
    material && scope.production ? 'Producción incluye lotes cuya receta contiene la materia prima.' : ''
  return { criteria, active, productOnly, selectedItem, material, compatibleOperation, note, productionNote }
}
