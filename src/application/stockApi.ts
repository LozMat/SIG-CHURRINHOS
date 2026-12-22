import { operatingTimeZone } from '../domain/operatingCalendar'
import type { InventoryRow, MonthlyStockCategory, MonthlyStockRow, MonthlyStockSheet, MovementRow, ProductionBatchRow, ProductionRequirementRow, RecipeRow } from './services'
import type { ItemKind, MovementDirection, ProductionStateName } from '../domain/stock'
import { api, sendJson } from '../lib/api'

export type StockInventoryRow = Omit<InventoryRow, 'kind' | 'updatedAt' | 'referenceCost'> & {
  referenceCost: number | null
  salePrice?: number | null
  kind: ItemKind
  updatedAt: Date | null
  description: string
  habitualSupplier: string
  perishable: boolean
  flavor: string
  presentation: string
  unitWeight: number | null
}

export type StockMovementRow = MovementRow & { itemId: number; recordedAt: Date; relatedMovementId: number | null; reference: string | null }
export type StockRecipe = RecipeRow & { unitWeight: number; productCode?:string; validFrom: Date; validTo: Date | null; details: { itemId: number; quantity: number; unitCode: string }[] }
export type StockBatch = Omit<ProductionBatchRow, 'stateName'> & {
  reasons?:string[];lossCost?:number
  unit:string; approved:boolean; revision:number;estimate?:number;extraordinary:boolean;deviation:boolean;cost?:number
  stateName: ProductionStateName
  productId: number
  recipeId: number
  recipeVersion: number
  productionDate: string
  observations: string
  rejectionReason: string | null
  consumptions: { itemId: number; itemName: string; unitCode: string; estimated: number; actual: number | null; waste: number | null; reason: string | null }[]
  productWaste?: { quantity: number; reason: string } | null
}

export interface StockSnapshot {
  negative?:boolean
  approval?:boolean
  inventory: StockInventoryRow[]
  movements: StockMovementRow[]
  recipes: StockRecipe[]
  batches: StockBatch[]
  units: { id: number; code: string; name: string; allowsDecimals: boolean }[]
}

type WireRow<T, K extends keyof T> = Omit<T, K> & { [P in K]: string | null }
type WireSnapshot = Omit<StockSnapshot, 'inventory' | 'movements' | 'recipes' | 'batches'> & {
  inventory: WireRow<StockInventoryRow, 'updatedAt'>[]
  movements: WireRow<StockMovementRow, 'occurredAt' | 'recordedAt'>[]
  recipes: WireRow<StockRecipe, 'validFrom' | 'validTo'>[]
  batches: WireRow<StockBatch, 'createdAt' | 'finishedAt'>[]
}

export const emptyStock: StockSnapshot = { inventory: [], movements: [], recipes: [], batches: [], units: [] }

export interface ItemForm {
  code: string
  name: string
  kind: ItemKind
  unit: string
  minimumStock: number
  referenceCost: number | null
  salePrice?: number | null
  description?: string
  habitualSupplier?: string
  perishable?: boolean
  flavor?: string
  presentation?: string
  unitWeight?: number
  active?: boolean
}
export interface BatchForm { direct?:boolean; recipeId: number; targetUnits: number; targetPieces?: number; observations?: string; productionDate?: string }
export interface FinishBatchForm {
  abort?:boolean;revision?:number;reason?:string
  obtainedUnits: number
  totalLossReason?: string
  observations?: string
  consumptions?: { itemId: number; actual: number; waste?: number; reason?: string }[]
  productWaste?: { quantity: number; reason: string }
}
export interface ManualMovementForm {
  itemId: number
  kind: 'STOCK_INICIAL' | 'ENTRADA_MANUAL' | 'SALIDA_MANUAL' | 'MERMA' | 'AJUSTE'
  direction: MovementDirection
  quantity: number
  reason: string
  relatedMovementId?: number
  countedStock?: number
  occurredAt?: string
  reference?: string
}

const base = '/api/stock'
const batchRoute = (id: number, action: string) => `${base}/batches/${id}/${action}`
const asDate = (value: string | null) => value ? new Date(value) : null
export const stockApi = {
  async snapshot(signal?: AbortSignal): Promise<StockSnapshot> {
    const wire = await api<WireSnapshot>(base, { signal })
    return {
      approval:wire.approval,negative:wire.negative,
      inventory: wire.inventory.map((row) => ({ ...row, updatedAt: asDate(row.updatedAt) })),
      movements: wire.movements.map((row) => ({ ...row, occurredAt: new Date(row.occurredAt!), recordedAt: new Date(row.recordedAt!) })),
      recipes: wire.recipes.map((row) => ({ ...row, validFrom: new Date(row.validFrom!), validTo: asDate(row.validTo) })),
      batches: wire.batches.map((row) => ({ ...row, createdAt: new Date(row.createdAt!), finishedAt: asDate(row.finishedAt) })),
      units: wire.units,
    }
  },
  createItem: (input: ItemForm) => sendJson<{ id: number }>(`${base}/items`, input),
  updateItem: (id: number, input: Partial<ItemForm>) => sendJson<{ id: number }>(`${base}/items/${id}`, input, 'PATCH'),
  movement: (input: ManualMovementForm) => sendJson<{ id: number }>(`${base}/movements`, input),
  cancelMovement: (id: number, reason: string) => sendJson<{ id: number }>(`${base}/movements/${id}/cancel`, { reason }),
  createRecipe: (input: { productId: number; expectedYield: number; details: { itemId: number; quantity: number }[] }) =>
    sendJson<{ id: number; version: number }>(`${base}/recipes`, input),
  preview: (id: number, target: number) => api<ProductionRequirementRow[]>(`${base}/recipes/${id}/preview?target=${target}`),
  approveBatch:(id:number)=>sendJson(batchRoute(id,'approve'),{}),
  rectifyBatch:(id:number,input:FinishBatchForm)=>sendJson(batchRoute(id,'rectify'),input),
  createBatch: (input: BatchForm) => sendJson<{ id: number; code: string;stateName:string }>(`${base}/batches`, input),
  updateBatch: (id: number, input: BatchForm) => sendJson<{ id: number }>(`${base}/batches/${id}`, input, 'PATCH'),
  validateBatch: (id: number) => sendJson<{ stateName: ProductionStateName; missing: ProductionRequirementRow[]; rejectionReason?: string | null }>(batchRoute(id, 'validate'), {}),
  startBatch: (id: number) => sendJson<{ stateName: ProductionStateName }>(batchRoute(id, 'start'), {}),
  reportWaste: (id: number, observations?: string) => sendJson<{ stateName: ProductionStateName }>(batchRoute(id, 'waste'), { observations }),
  finishBatch: (id: number, input: FinishBatchForm) => sendJson<{ stateName: ProductionStateName; code: string; movementIds: number[] }>(batchRoute(id, 'finish'), input),
  adjustBatch: (id: number, input: { movementId: number; direction: MovementDirection; quantity: number; reason: string }) => sendJson<{ stateName: ProductionStateName }>(batchRoute(id, 'adjust'), input),
  cancelBatch: (id: number, reason: string) => sendJson<{ stateName: ProductionStateName }>(batchRoute(id, 'cancel'), { reason }),
}

const periodFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: operatingTimeZone, year: 'numeric', month: '2-digit' })
const monthFormat = new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', month: 'long', year: 'numeric' })
const colors = [
  ['#f1f5f9', '#243144'], ['#e0f2fe', '#17354d'], ['#dcfce7', '#1d3931'],
  ['#fef3c7', '#423322'], ['#fae8ff', '#3c2b48'],
]

/** La planilla usa el mayor de stock y calcula el arrastre de cada mes por artículo. */
export function listMonthlyStockSheets(snapshot: StockSnapshot, category: MonthlyStockCategory): MonthlyStockSheet[] {
  const isProduct = category === 'CHURRINHOS'
  const items = snapshot.inventory.filter((item) => item.unit === 'kg' && item.kind === (isProduct ? 'PRODUCTO_TERMINADO' : 'MATERIA_PRIMA'))
  const eligible = new Set(items.map((item) => item.id))
  const movesById = new Map(snapshot.movements.map((move) => [move.id, move]))
  const moves = snapshot.movements.filter((move) => eligible.has(move.itemId))
    .map((move) => ({ ...move, period: periodFormat.format(move.occurredAt) }))
  const periods = new Set([periodFormat.format(new Date()), ...moves.map((move) => move.period)])
  return [...periods].sort().reverse().map((period) => {
    const rows = items.map((item, index): MonthlyStockRow => {
      const [color, darkColor] = colors[index % colors.length]
      const row = { itemCode: item.code, name: item.name, color, darkColor, initialStockKg: 0, producedKg: 0, giftedKg: 0, soldKg: 0, stockKg: 0, observations: '' }
      const comments: string[] = []
      for (const move of moves) {
        if (move.itemId !== item.id || move.period > period) continue
        const signed = move.direction === 'ENTRADA' ? move.quantity : -move.quantity
        row.stockKg += signed
        const original = move.relatedMovementId === null ? undefined : movesById.get(move.relatedMovementId)
        const kind = move.kind === 'ANULACION' && original ? original.kind : move.kind
        if (move.period < period || move.kind === 'STOCK_INICIAL') row.initialStockKg += signed
        else if (!isProduct && signed > 0 || isProduct && kind === 'PRODUCCION_INGRESO') row.producedKg += signed
        else if (!isProduct && signed < 0 || isProduct && kind === 'VENTA_SALIDA') row.soldKg -= signed
        else if (isProduct && move.kind === 'SALIDA_MANUAL' && /regal|donaci/i.test(move.reason)) row.giftedKg -= signed
        if (move.period === period) comments.push(move.reason)
      }
      row.observations = [...new Set(comments)].slice(0, 3).join(' · ')
      return row
    })
    const totals = { initialStockKg: 0, producedKg: 0, giftedKg: 0, soldKg: 0, stockKg: 0 }
    for (const row of rows) {
      for (const key of Object.keys(totals) as (keyof typeof totals)[]) totals[key] += row[key]
    }
    return { month: monthFormat.format(new Date(`${period}-01T12:00:00Z`)), category, rows, totals }
  })
}
