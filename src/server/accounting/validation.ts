import { z } from 'zod'
import { amount, numericId, optionalText, quantity, requiredText } from '../stock/validation'

export const date = z.iso.date()
export const period = z.string().regex(/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/, 'Ingresá un período en formato AAAA-MM.')
export const paymentMethod = z.enum(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA', 'OTRO'])
export const operationType = z.enum(['COMPRA', 'VENTA', 'INGRESO', 'EGRESO'])
export const ledgerType = z.enum(['INGRESO', 'EGRESO'])
const money = amount(2)
const positiveMoney = amount(2, 0.01)
const common = { date, reference: optionalText(100), notes: optionalText(500), paymentMethod }
const line = z.object({ itemId: numericId.optional(), concept: optionalText(200), quantity, price: money.optional(), total:money.optional(), extras: money.default(0) })
 .refine(l=>(l.price===undefined)!==(l.total===undefined),'Indicá un importe total o un precio unitario.')
const trade = { ...common, party: optionalText(150), concept: optionalText(200),
  condition: z.enum(['CONTADO', 'CREDITO']).default('CONTADO'), paid: money.optional(), lines: z.array(line).min(1).max(100) }
const standalone = { ...common, amount: positiveMoney, concept: requiredText(200), categoryId: numericId,
  linkedOperationId: numericId.optional() }

export const operationInput = z.discriminatedUnion('type', [
  z.object({ ...trade, type: z.literal('COMPRA') }),
  z.object({ ...trade, type: z.literal('VENTA'), customerId:numericId.optional(), shipping: z.object({ address: optionalText(240), charged: money, cost: money }).optional(),
    discount: z.object({ type: z.enum(['FIJO', 'PORCENTAJE']), value: positiveMoney }).optional() }),
  z.object({ ...standalone, type: z.literal('INGRESO') }),
  z.object({ ...standalone, type: z.literal('EGRESO'), frequency: z.enum(['SEMANAL', 'MENSUAL', 'ANUAL']).optional(), firstDueDate: date.optional() }),
])
export const paymentInput = z.object({ date, amount: positiveMoney, paymentMethod })
export const reversalInput = z.object({ date, reason: requiredText(300), returnStock: z.boolean().default(false) })
export const operationFilters = z.object({ operationId:numericId.optional(), from: date.optional(), to: date.optional(), type: operationType.optional() })
export const movementFilters = z.object({
  from: date.optional(), to: date.optional(), type: ledgerType.optional(), categoryId: numericId.optional(), operationId: numericId.optional(),
  status: z.enum(['CONFIRMADO', 'ANULADO', 'COMPENSACION']).optional(), paymentMethod: paymentMethod.optional(), reference: optionalText(100),
})
export const periodFilters = z.object({ from: period.optional(), to: period.optional() })
export const equityInput = z.object({ amount: z.number().finite().min(-1e9).max(1e9)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.001, 'Usá hasta dos decimales.') })

export const correctionInput = z.strictObject({
  revision: z.number().int().nonnegative(),
  reason: requiredText(300),
  paymentMethod: paymentMethod.optional(),
  lines: z.array(z.strictObject({ quantity, total: money })).min(1).max(100),
})
