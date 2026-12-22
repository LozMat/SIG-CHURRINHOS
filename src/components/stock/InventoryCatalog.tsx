import { auditActivity, useListActivity } from '../../application/activity'
import { usePanelNavigation } from '../ui/usePanelNavigation'
import { matches } from '../../lib/search'
import { PdfReport } from '../ui/PdfReport'
import { useState, type FormEvent } from 'react'
import type { ItemForm, StockInventoryRow, StockSnapshot } from '../../application/stockApi'
import Badge from '../ui/Badge'
import {
  cellClass, dateLabel, exportCsv, Field, fieldClass, Notice, primaryClass, quantityLabel,
  secondaryClass, Section, Table, useOperation,
} from './StockControls'

export type CatalogKind = 'MATERIA_PRIMA' | 'PRODUCTO_TERMINADO'

export type InventoryItem = StockInventoryRow
export type InventoryUnit = StockSnapshot['units'][number]
export type CatalogInput = ItemForm

const statuses: Record<string, { label: string; tone: 'danger' | 'warning' | 'success' }> = {
  SIN_STOCK: { label: 'Sin stock', tone: 'danger' },
  BAJO_MINIMO: { label: 'Bajo mínimo', tone: 'warning' },
  ALERTA: { label: 'En el mínimo', tone: 'warning' },
  NORMAL: { label: 'Disponible', tone: 'success' },
}
const cost = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })

interface Props {
  kind: CatalogKind
  items: InventoryItem[]
  units: InventoryUnit[]
  editable: boolean
  onSave: (id: number | undefined, input: CatalogInput) => Promise<unknown>
  onDataChange: () => void
  onHistory?: (itemCode: string) => void
}

export default function InventoryCatalog({ kind, items, units, editable, onSave, onDataChange, onHistory }: Props) {
  const [filter, setFilter] = useState('')
  const [state, setState] = useState('active')
  const [alertsOnly, setAlertsOnly] = useState(false)
  const listActivity = useListActivity('Catalogo', filter, { estado: state, alertas: alertsOnly })
  const [editing, setEditing] = useState<InventoryItem | 'new' | null>(null)
  const panel = usePanelNavigation(editing === 'new' ? editing : editing?.id)
  const operation = useOperation(onDataChange)
  const rawMaterial = kind === 'MATERIA_PRIMA'
  const filtered = items.filter((item) => {
    const text = [item.name, item.code, item.habitualSupplier, item.flavor].join(' ').toLocaleLowerCase()
    return item.kind === kind
      && matches(filter,text,item.description)
      && (state === 'all' || item.active === (state === 'active'))
      && (!alertsOnly || (item.active && item.status !== 'NORMAL'))
  })

  function download() {
    exportCsv('Existencias', 'existencias.csv', [
      ['Código', 'Artículo', 'Unidad', 'Existencia', 'Mínimo', 'Estado', 'Actualizado'],
      ...filtered.map((item) => [
        item.code, item.name, item.unit, item.currentStock, item.minimumStock,
        item.active ? statuses[item.status]?.label ?? item.status : 'Inactivo', dateLabel(item.updatedAt),
      ]),
    ])
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <Notice notice={operation.notice} />
      {editing && (
        <div {...panel.target} role="region" aria-label="Ficha de artículo"><CatalogForm
          item={editing === 'new' ? undefined : editing}
          key={editing === 'new' ? 'new' : editing.id}
          kind={kind}
          onCancel={() => { panel.back(); setEditing(null) }}
          onSubmit={async (id, input) => {
            if (await operation.run(() => onSave(id, input), id ? 'Artículo actualizado.' : 'Artículo registrado. Podés cargar su existencia inicial desde Movimientos.')) {
              setEditing(null)
            }
          }}
          pending={operation.pending}
          units={units}
        /></div>
      )}
      <Section
        title={rawMaterial ? 'Materias primas' : 'Productos terminados'}
        actions={<div className="flex flex-wrap gap-2">
          <button className={secondaryClass} disabled={!filtered.length} onClick={download} type="button">Exportar CSV</button>
          {editable && <button className={primaryClass} onClick={event => { panel.open(event.currentTarget); setEditing('new') }} type="button">Nuevo artículo</button>}
        </div>}
      >
        <div {...listActivity} className="grid items-end gap-3 px-4 py-3 sm:grid-cols-[minmax(12rem,1fr)_minmax(8rem,12rem)_auto]">
          <Field label="Buscar artículo">
            <input className={fieldClass} onChange={(event) => setFilter(event.target.value)} placeholder="Nombre, código o proveedor" type="search" value={filter} />
          </Field>
          <Field label="Estado">
            <select className={fieldClass} onChange={(event) => setState(event.target.value)} value={state}>
              <option value="active">Activos</option>
              <option value="inactive">Inactivos</option>
              <option value="all">Todos</option>
            </select>
          </Field>
          <label className="flex items-center gap-2 py-2 text-sm text-slate-700">
            <input checked={alertsOnly} onChange={(event) => setAlertsOnly(event.target.checked)} type="checkbox" />
            Solo alertas de stock
          </label>
        </div>
        <PdfReport kind="Existencias" className="px-4 pb-3" title={rawMaterial ? 'Materias primas' : 'Productos terminados'}
          metadata={[`${filtered.length} artículos · Estado ${state === 'active' ? 'activo' : state === 'inactive' ? 'inactivo' : 'cualquiera'}`,
            !!filter.trim() && `Búsqueda: ${filter.trim()}`, alertsOnly && 'Solo alertas de stock']}>
          <Table
            empty={filtered.length ? undefined : 'No hay artículos para estos filtros.'}
            headings={['Artículo', rawMaterial ? 'Proveedor' : 'Sabor', 'Existencia', 'Mínimo', 'Costo de referencia', ...(!rawMaterial ? ['Precio de venta'] : []), 'Estado', ...(onHistory || editable ? ['Acciones'] : [])]}
          >
            {filtered.map((item) => {
              const status = statuses[item.status]
              return (
                <tr className="hover:bg-slate-50" key={item.id}>
                  <td className={cellClass}>
                    <span className="block font-semibold text-slate-900">{item.name}</span>
                    <span className="font-mono text-xs text-slate-500">{item.code}</span>
                  </td>
                  <td className={cellClass}>
                    {rawMaterial ? item.habitualSupplier || '—' : item.flavor || '—'}
                  </td>
                  <td className={`${cellClass} whitespace-nowrap font-semibold`}>{quantityLabel(item.currentStock, item.unit)}</td>
                  <td className={`${cellClass} whitespace-nowrap`}>{quantityLabel(item.minimumStock, item.unit)}</td>
                  <td className={`${cellClass} whitespace-nowrap`}>{item.referenceCost===null ? 'Sin costo' : cost.format(item.referenceCost)}</td>
                  {!rawMaterial && <td className={cellClass}>{item.salePrice==null?'Sin precio':cost.format(item.salePrice)}</td>}
                  <td className={cellClass}>
                    {item.active ? <Badge tone={status?.tone}>{status?.label ?? item.status}</Badge> : <Badge>Inactivo</Badge>}
                  </td>
                  {(onHistory || editable) && <td data-pdf-omit className={cellClass}>
                    <div className="flex gap-2">
                      {onHistory && <button className={secondaryClass} onClick={() => {
                        void auditActivity({ action: 'detail', entity: 'Inventario', id: item.id })
                        onHistory(item.code)
                      }} type="button">Historial</button>}
                      {editable && <button className={secondaryClass} onClick={event => { panel.open(event.currentTarget); setEditing(item) }} type="button">Editar</button>}
                    </div>
                  </td>}
                </tr>
              )
            })}
          </Table>
        </PdfReport>
      </Section>
    </div>
  )
}

// Article metadata is edited independently of stock, which always changes through movements.
function CatalogForm({
  item, kind, units, onCancel, onSubmit, pending,
}: {
  item?: InventoryItem
  kind: CatalogKind
  units: InventoryUnit[]
  onCancel: () => void
  onSubmit: (id: number | undefined, input: CatalogInput) => Promise<void>
  pending: boolean
}) {
  const rawMaterial = kind === 'MATERIA_PRIMA'
  const options = rawMaterial ? units : units.filter((unit) => unit.code === (item?.unit ?? 'kg'))
  const unitId = options.find((unit) => unit.code === (item?.unit ?? 'kg'))?.id ?? options[0]?.id ?? 0
  const [selectedUnitId, setSelectedUnitId] = useState(unitId)
  const selectedUnit = units.find((unit) => unit.id === selectedUnitId)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const value = (name: string) => String(data.get(name) ?? '').trim()
    void onSubmit(item?.id, {
      code: value('code'),
      name: value('name'),
      description: value('description'),
      kind,
      unit: selectedUnit?.code ?? '',
      minimumStock: Number(value('minimumStock')),
      referenceCost: value('referenceCost') ? Number(value('referenceCost')) : null,
      salePrice: value('salePrice') ? Number(value('salePrice')) : null,
      active: item ? value('state') === 'active' : undefined,
      habitualSupplier: value('habitualSupplier'),
      perishable: data.has('perishable'),
      flavor: value('flavor'),
      unitWeight: rawMaterial ? undefined : Number(value('unitWeight')),
    })
  }

  return (
    <Section title={item ? `Editar ${item.name}` : 'Nuevo artículo'}>
      <form className="grid gap-4 p-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Código"><input className={fieldClass} defaultValue={item?.code} maxLength={30} name="code" readOnly={!!item} required /></Field>
          <Field label="Nombre"><input className={fieldClass} defaultValue={item?.name} maxLength={120} name="name" required /></Field>
          <Field label="Unidad base">
            <select className={fieldClass} disabled={!!item} onChange={(event) => setSelectedUnitId(Number(event.target.value))} value={selectedUnitId} required>
              {options.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} ({unit.code})</option>)}
            </select>
          </Field>
          <Field label="Stock mínimo">
            <input className={fieldClass} defaultValue={item?.minimumStock ?? 0} min="0" name="minimumStock" required step={selectedUnit?.allowsDecimals === false ? '1' : '0.001'} type="number" />
          </Field>
          <Field label="Costo de referencia (ARS)">
            <input className={fieldClass} defaultValue={item?.referenceCost ?? ''} min="0" name="referenceCost" step="0.01" type="number" />
          </Field>
          {rawMaterial ? <>
            <Field label="Proveedor habitual"><input className={fieldClass} defaultValue={item?.habitualSupplier ?? ''} maxLength={120} name="habitualSupplier" /></Field>
            <label className="flex items-center gap-2 self-end py-2 text-sm text-slate-700"><input defaultChecked={item?.perishable} name="perishable" type="checkbox" /> Perecedero</label>
          </> : <>
            <Field label="Sabor"><input className={fieldClass} defaultValue={item?.flavor ?? ''} maxLength={80} name="flavor" required /></Field>
            <Field label="Precio de venta sugerido (ARS/kg)"><input className={fieldClass} defaultValue={item?.salePrice ?? ''} min="0" name="salePrice" step="0.01" type="number" /></Field>
            <Field label="Peso unitario (kg)"><input className={fieldClass} defaultValue={item?.unitWeight ?? ''} min="0.001" name="unitWeight" required step="0.001" type="number" /></Field>
          </>}
          {item && <Field label="Estado">
            <select className={fieldClass} defaultValue={item?.active === false ? 'inactive' : 'active'} name="state">
              <option value="active">Activo</option>
              <option value="inactive">Inactivo</option>
            </select>
          </Field>}
        </div>
        <Field label="Descripción"><textarea className={fieldClass} defaultValue={item?.description ?? ''} maxLength={300} name="description" rows={2} /></Field>
        <div className="flex gap-2">
          <button className={primaryClass} disabled={pending || !selectedUnitId} type="submit">Guardar artículo</button>
          <button className={secondaryClass} onClick={onCancel} type="button">Cancelar</button>
        </div>
      </form>
    </Section>
  )
}
