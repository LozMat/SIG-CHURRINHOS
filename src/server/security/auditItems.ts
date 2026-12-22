import type { EventoAuditoria, Prisma, PrismaClient } from '@prisma/client'
import { itemKindLabels } from '../../domain/dashboard'

export const itemSelection = { idItem: true, tipoItem: true, nombre: true, codigo: true } as const
type Item = Prisma.ItemInventariableGetPayload<{ select: typeof itemSelection }>
const itemSearches = new Set(['panelProducts', 'panelItems', 'panelMaterials', 'products', 'materials'])

export function itemDescription(item: Item) {
  return itemKindLabels[item.tipoItem] + ' · ' + item.nombre + ' · ' + item.codigo
}

export function panelDetail(filters: object, item?: Item | null) {
  if (!item) return JSON.stringify(filters)
  const detail = JSON.stringify({ ...filters, itemLabel: item.nombre + ' · ' + item.codigo })
  // La columna histórica admite 500 caracteres. Mantener un JSON válido incluso con nombres extensos.
  return detail.length <= 500 ? detail : JSON.stringify(filters)
}

export async function selectionDetail(db: PrismaClient, entity: string, id?: number) {
  if (!id || !itemSearches.has(entity)) return
  const item = await db.itemInventariable.findUnique({ where: { idItem: id }, select: itemSelection })
  if (item) return itemDescription(item)
}

// Los eventos anteriores guardaban únicamente la clave. Resolver juntos los artículos de la página.
export async function historicalItemDetails(db: PrismaClient, rows: EventoAuditoria[]) {
  const pending = new Map<bigint, { id: bigint; filters?: object }>()
  for (const row of rows) {
    if (row.accion === 'SELECCIONAR_RESULTADO' && itemSearches.has(row.entidadAfectada)
        && row.idEntidadAfectada && !row.detalle) {
      pending.set(row.idEvento, { id: row.idEntidadAfectada })
    } else if (row.entidadAfectada === 'Panel' && row.detalle?.startsWith('{')) {
      try {
        const filters = JSON.parse(row.detalle)
        if (Number.isSafeInteger(filters.itemId) && !filters.itemLabel)
          pending.set(row.idEvento, { id: BigInt(filters.itemId), filters })
      } catch {
        // Conservar literalmente los detalles históricos incompletos.
      }
    }
  }
  const details = new Map<bigint, string>()
  if (!pending.size) return details
  const ids = [...new Set(Array.from(pending.values(), entry => entry.id))]
  const items = await db.itemInventariable.findMany({ where: { idItem: { in: ids } }, select: itemSelection })
  const catalog = new Map(items.map(item => [item.idItem, item]))
  for (const [eventId, { id, filters }] of pending) {
    const item = catalog.get(id)
    if (item) details.set(eventId, filters ? panelDetail(filters, item) : itemDescription(item))
  }
  return details
}
