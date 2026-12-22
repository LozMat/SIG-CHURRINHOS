import { z } from 'zod'

const text = z.string()
const amount = z.number()
const count = z.int().nonnegative()
const series = z.array(z.object({ name: text, value: amount }))
const totals = z.object({ count, total: amount, pending: amount })
const cash = z.object({ income: amount, expenses: amount, result: amount, accumulated: amount })
const limit = z.int().positive()

export const dashboardResponse = z.object({
  stock: z
    .object({
      limit,
      items: z
        .array(
          z.object({
            kind: z.enum(['MATERIA_PRIMA', 'PRODUCTO_TERMINADO']),
            code: text,
            name: text,
            unit: text,
            current: amount,
            minimum: amount,
            coverage: amount.nullable(),
            status: text,
          }),
        )
        .nullable(),
      movementKinds: series.nullable(),
    })
    .nullable(),
  production: z
    .object({
      limit,
      count,
      completedCount: count,
      monthlyCounts: series,
      states: series,
      recent: z.array(
        z.object({
          target: amount,
          obtained: amount.nullable(),
          unit: text,
          code: text,
          product: text,
          date: z.iso.date(),
          state: text,
        }),
      ),
      output: z.array(
        z.object({
          unit: text,
          obtained: amount,
          products: series,
          waste: series,
          monthly: z.array(z.object({ month: text, target: amount, obtained: amount })),
        }),
      ),
    })
    .nullable(),
  accounting: z
    .object({
      cash,
      monthlyCash: z.array(cash.extend({ month: text })),
      expensesByCategory: series,
      hasMovements: z.boolean(),
      hasBalanceHistory: z.boolean(),
      cancelled: z.object({ count, total: amount }).nullable(),
      trade: z
        .object({
          sales: totals,
          purchases: totals,
          receiptsByMethod: series,
          purchasesByMaterial: z.boolean(),
          distribution: z.array(z.object({ unit: text, slices: series, top: series, total: amount })).min(1),
          monthly: z.array(z.object({ month: text, sales: amount, purchases: amount })),
        })
        .nullable(),
    })
    .nullable(),
})
