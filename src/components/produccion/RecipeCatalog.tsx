import { auditActivity, useListActivity } from '../../application/activity'
import { usePanelNavigation } from '../ui/usePanelNavigation'
import Search from '../ui/Search'
import {matches} from '../../lib/search'
import { PdfReport } from '../ui/PdfReport'
import { useState, type FormEvent } from 'react'
import { stockApi, type StockRecipe } from '../../application/stockApi'
import Badge from '../ui/Badge'
import type { InventoryItem, InventoryUnit } from '../stock/InventoryCatalog'
import {
  cellClass, dateLabel, Field, fieldClass, Notice, primaryClass, quantityLabel, secondaryClass,
  Section, Table, useOperation,
} from '../stock/StockControls'

export type RecipeVersionRow = StockRecipe
type RecipeInput = Parameters<typeof stockApi.createRecipe>[0]

interface Props {
  inventory: InventoryItem[]
  units: InventoryUnit[]
  recipes: RecipeVersionRow[]
  editable: boolean
  onSave: (input: RecipeInput) => Promise<unknown>
  onDataChange: () => void
}

export default function RecipeCatalog({ inventory, units, recipes, editable, onSave, onDataChange }: Props) {
  const [search, setSearch] = useState('')
  const [showHistory, setShowHistory] = useState(false)
  const listActivity = useListActivity('Recetas', search, { versionesAnteriores: showHistory })
  const [form, setForm] = useState<RecipeVersionRow | 'new' | null>(null)
  const [openRecipe, setOpenRecipe] = useState<number | null>(null)
  const panel = usePanelNavigation(form === 'new' ? form : form?.id)
  const operation = useOperation(onDataChange)
  const filtered = recipes
    .filter((recipe) => (showHistory || recipe.active) && matches(search,recipe.productName,recipe.productCode,recipe.version))
    .sort((a, b) => a.productName.localeCompare(b.productName) || b.version - a.version)
  const itemById = new Map(inventory.map((item) => [item.id, item]))

  return (
    <div className="grid grid-cols-1 gap-4">
      <Notice notice={operation.notice} />
      {form && <div {...panel.target} role="region" aria-label="Formulario de receta"><RecipeForm
        base={form === 'new' ? undefined : form}
        inventory={inventory}
        key={form === 'new' ? 'new' : form.id}
        onClose={() => { panel.back(); setForm(null) }}
        onSave={async (input) => {
          if (await operation.run(() => onSave(input), 'La nueva versión quedó vigente. Las versiones anteriores conservan su fórmula.')) {
            setForm(null)
          }
        }}
        pending={operation.pending}
        units={units}
      /></div>}
      <Section
        actions={editable && <button className={primaryClass} onClick={event => { panel.open(event.currentTarget); setForm('new') }} type="button">Nueva receta</button>}
        title="Recetas versionadas"
      >
        <div {...listActivity} className="grid items-end gap-3 px-4 py-3 sm:grid-cols-[minmax(14rem,22rem)_auto]">
          <Field label="Buscar producto">
            <input className={fieldClass} onChange={(event) => setSearch(event.target.value)} type="search" value={search} />
          </Field>
          <label className="flex items-center gap-2 py-2 text-sm text-slate-700">
            <input checked={showHistory} onChange={(event) => setShowHistory(event.target.checked)} type="checkbox" />
            Incluir versiones anteriores
          </label>
        </div>
        <PdfReport kind="Recetas" className="px-4 pb-3" title="Recetas versionadas"
          metadata={[`${filtered.length} recetas · ${showHistory ? 'Incluye versiones anteriores' : 'Solo versiones vigentes'}`,
            !!search.trim() && `Producto: ${search.trim()}`]}>
          <Table
            empty={filtered.length ? undefined : 'No hay recetas para estos filtros.'}
            headings={['Producto', 'Versión', 'Rendimiento', 'Vigencia', 'Acciones']}
          >
            {filtered.map((recipe) => (
              <RecipeTableRows
                editable={editable && itemById.get(recipe.productId)?.active === true}
                expanded={openRecipe === recipe.id}
                itemById={itemById}
                key={recipe.id}
                onNewVersion={button => { panel.open(button); setForm(recipe) }}
                onToggle={() => {
                  if (openRecipe !== recipe.id) void auditActivity({ action: 'detail', entity: 'Receta', id: recipe.id })
                  setOpenRecipe(openRecipe === recipe.id ? null : recipe.id)
                }}
                recipe={recipe}
              />
            ))}
          </Table>
        </PdfReport>
      </Section>
    </div>
  )
}

function RecipeTableRows({
  recipe, itemById, expanded, editable, onToggle, onNewVersion,
}: {
  recipe: RecipeVersionRow
  itemById: Map<number, InventoryItem>
  expanded: boolean
  editable: boolean
  onToggle: () => void
  onNewVersion: (button: HTMLButtonElement) => void
}) {
  return <>
    <tr className="hover:bg-slate-50">
      <td className={`${cellClass} font-semibold text-slate-900`}>{recipe.productName}</td>
      <td className={cellClass}>v{recipe.version}</td>
      <td className={`${cellClass} whitespace-nowrap`}>{quantityLabel(recipe.expectedYield, recipe.unitCode)}</td>
      <td className={cellClass}>
        <Badge tone={recipe.active ? 'success' : 'neutral'}>{recipe.active ? 'Vigente' : 'Histórica'}</Badge>
        {recipe.validFrom && <span className="mt-1 block whitespace-nowrap text-xs text-slate-500">
          {dateLabel(recipe.validFrom)}{recipe.validTo ? ` → ${dateLabel(recipe.validTo)}` : ''}
        </span>}
      </td>
      <td data-pdf-omit className={cellClass}>
        <div className="flex flex-wrap gap-2">
          <button aria-expanded={expanded} className={secondaryClass} onClick={onToggle} type="button">{expanded ? 'Ocultar insumos' : 'Ver insumos'}</button>
          {editable && <button className={secondaryClass} onClick={event => onNewVersion(event.currentTarget)} type="button">Crear nueva versión</button>}
        </div>
      </td>
    </tr>
    {expanded && <tr className="bg-slate-50">
      <td className={cellClass} colSpan={5}>
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {recipe.details.map((detail) => (
            <li className="flex justify-between gap-3 rounded-md border border-slate-200 bg-white px-3 py-2" key={detail.itemId}>
              <span>{itemById.get(detail.itemId)?.name ?? `Artículo #${detail.itemId}`}</span>
              <span className="whitespace-nowrap text-slate-600">{quantityLabel(detail.quantity, detail.unitCode)}</span>
            </li>
          ))}
        </ul>
      </td>
    </tr>}
  </>
}

function RecipeForm({
  base, inventory, units, pending, onClose, onSave,
}: {
  base?: RecipeVersionRow
  inventory: InventoryItem[]
  units: InventoryUnit[]
  pending: boolean
  onClose: () => void
  onSave: (input: RecipeInput) => Promise<void>
}) {
  const products = inventory.filter((item) => item.active && item.kind === 'PRODUCTO_TERMINADO')
  const rawMaterials = inventory.filter((item) => item.active && item.kind === 'MATERIA_PRIMA')
  const [productId, setProductId] = useState(base?.productId ?? 0)
  const [selected, setSelected] = useState<Record<number, string>>(() => Object.fromEntries(
    (base?.details ?? []).map((detail) => [detail.itemId, String(detail.quantity)]),
  ))
  const [nextIngredient, setNextIngredient] = useState(0)
  const product = products.find((item) => item.id === productId)
  const unselected = rawMaterials.filter((item) => !(item.id in selected))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void onSave({
      productId,
      expectedYield: Number(data.get('expectedYield')),
      details: Object.entries(selected).map(([id, quantity]) => ({ itemId: Number(id), quantity: Number(quantity) })),
    })
  }

  function removeIngredient(itemId: number) {
    setSelected((current) => {
      const next = { ...current }
      delete next[itemId]
      return next
    })
  }

  return (
    <Section title={base ? `Nueva versión de ${base.productName}` : 'Nueva receta de producción'}>
      <form className="grid gap-4 p-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2">
          {base?<strong>{base.productName}</strong>:<Search entity="local" label="Producto" required
            options={products} value={product} onChange={entry=>setProductId(entry?.id??0)}/>}
          <Field label={`Rendimiento base${product ? ` (${product.unit})` : ''}`}>
            <input className={fieldClass} defaultValue={base?.expectedYield} min={product?.unit==='u'?1:0.001} name="expectedYield" required step={product?.unit==='u'?1:0.001} type="number" />
          </Field>
        </div>
        <fieldset className="grid gap-2 rounded-md border border-slate-200 p-3">
          <legend className="px-1 text-sm font-semibold text-slate-700">Insumos por rendimiento base</legend>
          {Object.entries(selected).map(([id, quantity]) => {
            const itemId = Number(id)
            const item = inventory.find((candidate) => candidate.id === itemId)
            const allowsDecimals = units.find((unit) => unit.code === item?.unit)?.allowsDecimals !== false
            return (
              <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]" key={id}>
                <Field label={item ? `${item.name} (${item.unit})${item.active ? '' : ' · Inactivo'}` : `Artículo #${id}`}>
                  <input
                    className={fieldClass}
                    min={allowsDecimals ? '0.001' : '1'}
                    onChange={(event) => setSelected((current) => ({ ...current, [itemId]: event.target.value }))}
                    required step={allowsDecimals ? '0.001' : '1'} type="number" value={quantity}
                  />
                </Field>
                <button className={secondaryClass} onClick={() => removeIngredient(itemId)} type="button">Quitar {item?.name ?? 'insumo'}</button>
              </div>
            )
          })}
          <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
            <Search entity="local" label="Agregar insumo" options={unselected.map(i=>({...i,stock:i.currentStock}))}
              value={unselected.find(i=>i.id===nextIngredient)} onChange={entry=>setNextIngredient(entry?.id??0)}/>
            <button
              className={secondaryClass}
              disabled={!nextIngredient}
              onClick={() => {
                setSelected((current) => ({ ...current, [nextIngredient]: '' }))
                setNextIngredient(0)
              }}
              type="button"
            >
              Agregar
            </button>
          </div>
        </fieldset>
        <div className="flex gap-2">
          <button className={primaryClass} disabled={pending || !product || !Object.keys(selected).length} type="submit">Publicar versión</button>
          <button className={secondaryClass} onClick={onClose} type="button">Cancelar</button>
        </div>
      </form>
    </Section>
  )
}
