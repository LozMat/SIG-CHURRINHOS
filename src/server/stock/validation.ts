import { z } from 'zod'

export const numericId = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER)
export const id = (value: unknown) => BigInt(numericId.parse(value))
export const amount = (scale: number, minimum = 0) => z.number().finite().min(minimum).max(1e9)
  .refine((value) => Math.abs(value * 10 ** scale - Math.round(value * 10 ** scale)) <= 0.001, `Usá hasta ${scale} decimales.`)
export const quantity = amount(3, 0.001)
export const optionalText = (limit: number) => z.string().trim().max(limit).optional()
export const requiredText = (limit: number) => z.string().trim().min(1).max(limit)

const editableItem = {
  name: requiredText(120),
  description: optionalText(300),
  minimumStock: amount(3),
  referenceCost: amount(2).nullable().default(null),
  salePrice: amount(2).nullable().optional(),
  habitualSupplier: optionalText(120),
  perishable: z.boolean().optional(),
  flavor: optionalText(80),
  presentation: optionalText(120),
  unitWeight: quantity.optional(),
}

export const newItem = z.object({
  ...editableItem,
  code: requiredText(30).transform((code) => code.toUpperCase()),
  kind: z.enum(['MATERIA_PRIMA', 'PRODUCTO_TERMINADO']),
  unit: requiredText(20),
})
export const editItem = z.object({ ...editableItem, active: z.boolean() }).partial()
export const stockMovement = z.object({
  itemId: numericId,
  kind: z.enum(['STOCK_INICIAL', 'ENTRADA_MANUAL', 'SALIDA_MANUAL', 'MERMA', 'AJUSTE']),
  direction: z.enum(['ENTRADA', 'SALIDA']),
  quantity,
  reason: requiredText(300),
  relatedMovementId: numericId.optional(),
  countedStock: amount(3).optional(),
  occurredAt: z.iso.date().optional(),
  reference: optionalText(100),
})
export const recipeInput = z.object({
  productId: numericId,
  expectedYield: quantity,
  details: z.array(z.object({ itemId: numericId, quantity })).min(1).max(100),
})
export const batchInput = z.object({ direct:z.boolean().optional(), recipeId: numericId, targetUnits: quantity, targetPieces: z.number().int().positive().safe().optional(), productionDate: z.iso.date().optional(), observations: optionalText(500) })
export const finishInput = z.object({
  obtainedUnits: amount(3), abort:z.boolean().optional(),
  totalLossReason: optionalText(300),
  observations: optionalText(500),
  productWaste: z.object({ quantity, reason: optionalText(300) }).optional(),
  consumptions: z.array(z.object({
    itemId: numericId, actual: amount(3), waste: amount(3).default(0), reason: optionalText(300),
  })).max(100).optional(),
})
export const adjustmentInput = z.object({
  movementId: numericId, quantity, direction: z.enum(['ENTRADA', 'SALIDA']), reason: requiredText(300),
})
