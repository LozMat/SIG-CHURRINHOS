import { Prisma } from '@prisma/client'
import { readPolicy } from '../policy'
import { DomainError } from '../../domain/errors'
import { StockMovementFactory, type MovementDirection, type MovementKind, type MovementParams } from '../../domain/stock'

type Tx = Prisma.TransactionClient
const factory = new StockMovementFactory()
export const itemInclude = { unidadBase: true, existencia: true, materiaPrima: true, producto: true } as const
export type StoredItem = Prisma.ItemInventariableGetPayload<{ include: typeof itemInclude }>

export async function getItem(tx: Tx, id: bigint, active = true) {
  const item = await tx.itemInventariable.findUnique({ where: { idItem: id }, include: itemInclude })
  if (!item) throw new DomainError('ITEM_INEXISTENTE', 'El artículo no existe.')
  if (active && !item.activo) throw new DomainError('ITEM_INACTIVO', `El artículo ${item.nombre} está inactivo.`)
  return item
}

export interface StockPosting {
  actorId: bigint
  itemId: bigint
  kind: MovementKind
  quantity: number | Prisma.Decimal
  reason: string
  direction?: MovementDirection
  productionId?: bigint
  operationId?: bigint
  relatedId?: bigint
  originType?: string
  at?: Date
  reference?: string
  permitInactive?: boolean
  allowNegative?:boolean
}

function makeMovement(input: StockPosting, params: MovementParams) {
  switch (input.kind) {
    case 'STOCK_INICIAL': return factory.createInitial(params)
    case 'ENTRADA_MANUAL': return factory.createManualEntry(params)
    case 'SALIDA_MANUAL': return factory.createManualExit(params)
    case 'MERMA': return factory.createWaste(params)
    case 'PRODUCCION_CONSUMO': return factory.createProductionConsumption(params)
    case 'PRODUCCION_INGRESO': return factory.createProductionOutput(params)
    case 'COMPRA_INGRESO': return factory.createPurchase(params)
    case 'VENTA_SALIDA': return factory.createSale(params)
    case 'AJUSTE': return factory.createAdjustment(params, input.direction ?? 'ENTRADA')
    case 'ANULACION': return factory.createReversal(params, input.direction ?? 'ENTRADA')
  }
}

/** Las compras, ventas, lotes y movimientos manuales comparten esta única escritura del saldo. */
export async function postStock(tx: Tx, input: StockPosting) {
  const item = await getItem(tx, input.itemId, !input.permitInactive)
  const current = item.existencia?.stockActual ?? new Prisma.Decimal(0)
  const quantity = new Prisma.Decimal(input.quantity)
  if (!quantity.isFinite() || !quantity.gt(0) || quantity.decimalPlaces() > 3 || (!item.unidadBase.permiteDecimal && !quantity.isInteger())) {
    throw new DomainError('CANTIDAD_INVALIDA', `Ingresá una cantidad válida en ${item.unidadBase.codigo} para ${item.nombre}.`)
  }

  const originId = input.productionId ?? input.operationId
  const movement = makeMovement(input, {
    id: 0, itemId: Number(input.itemId), userId: Number(input.actorId), occurredAt: input.at ?? new Date(),
    quantity: quantity.toNumber(), unitCode: item.unidadBase.codigo, reason: input.reason,
    originId: originId === undefined ? null : Number(originId),
    originType: input.originType ?? (input.productionId ? 'Produccion' : undefined),
    relatedMovementId: input.relatedId === undefined ? null : Number(input.relatedId),
  })
  const next = movement.direction === 'ENTRADA' ? current.plus(quantity) : current.minus(quantity)
  if (next.isNegative() && movement.direction === 'SALIDA' && !(input.allowNegative ?? (await readPolicy(tx)).policy.negative)) {
    throw new DomainError('STOCK_INSUFICIENTE', `Faltan ${next.abs()} ${item.unidadBase.codigo} de ${item.nombre} (disponible: ${current}).`)
  }

  await tx.existenciaStock.upsert({
    where: { idItem: input.itemId },
    create: { idItem: input.itemId, stockActual: next, stockMinimo: item.stockMinimo, fechaActualizacion: new Date() },
    update: { stockActual: next, fechaActualizacion: new Date() },
  })
  return tx.movimientoStock.create({
    data: {
      idItem: input.itemId, idUsuario: input.actorId, idProduccion: input.productionId, operacionId: input.operationId,
      fechaHora: movement.occurredAt, tipoMovimiento: movement.kind, direccion: movement.direction, cantidad: quantity,
      saldoAnterior: current, saldoPosterior: next, motivo: movement.reason, referencia: input.reference,
      origenTipo: movement.originType, origenId: originId, idMovimientoRelacionado: input.relatedId,
    },
  })
}

export function stockStatus(current: number, minimum: number) {
  if (current <= 0) return 'SIN_STOCK' as const
  if (current < minimum) return 'BAJO_MINIMO' as const
  return current <= minimum ? 'ALERTA' as const : 'NORMAL' as const
}
