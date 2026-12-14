import 'dotenv/config'
import { parseArgs } from 'node:util'
import { generalBalance } from '../src/server/accounting/reports'
import { today } from '../src/server/http'
import { createPrisma } from '../src/server/prisma'
import { showcasePlan, showcaseTarget } from './showcase-plan'
import { runShowcase } from './showcase-runner'

async function main() {
  const { values } = parseArgs({ options: { 'reference-date': { type: 'string' }, seed: { type: 'string' } } })
  const target = showcaseTarget(process.env.NODE_ENV, process.env.DATABASE_URL)
  const plan = showcasePlan(values['reference-date'] ?? today(), values.seed ?? 'churrinhos')
  const db = createPrisma(target)
  try {
    const { repeated, summary } = await runShowcase(db, plan)
    const general = await generalBalance(db, { from: plan.months[0].period, to: plan.months[2].period })
    console.log(`${plan.prefix} · ${repeated ? 'carga existente verificada' : 'carga histórica confirmada'}`)
    console.table(summary.periods)
    console.log(`Compras confirmadas ${summary.purchases} (${summary.partialPurchases} con pagos parciales), ventas confirmadas ${summary.sales} (${summary.partialSales} con cobros parciales), lotes finalizados ${summary.finished}.`)
    console.log(`Movimientos de stock ${summary.stockMovements} en ${summary.stockItems} artículos, asientos de ingresos ${summary.incomes}, asientos de egresos ${summary.expenses}.`)
    console.log(`Balances generados ${summary.balances}. Patrimonio inicial ARS ${summary.initialEquity ?? 'sin configurar'}. Saldo acumulado de los balances generados ARS ${summary.accumulated}.`)
    console.log(`Saldo del balance general vigente para el rango ARS ${general.balance?.toFixed(2) ?? 'sin balances'}.`)
    console.log('Validación completa. Las existencias y los balances conciliaron con los movimientos de origen.')
  } finally {
    await db.$disconnect()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
