import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { generalBalance } from '../src/server/accounting/reports'
import { today } from '../src/server/http'
import { createPrisma } from '../src/server/prisma'
import { showcasePlan, showcaseTarget } from './showcase-plan'
import { runShowcase } from './showcase-runner'

const target = process.env.SIG_TEST_SHOWCASE_URL
if (target && !new URL(target).pathname.endsWith('_showcase_test')) {
  throw new Error('SIG_TEST_SHOWCASE_URL debe apuntar a una base aislada cuyo nombre termine en _showcase_test.')
}
const db = target ? createPrisma(showcaseTarget('test', target)) : undefined

describe.skipIf(!db)('carga histórica en PostgreSQL', () => {
  afterAll(() => db?.$disconnect())

  it('reconcilia stock y balances y evita duplicaciones en el segundo uso', async () => {
    const plan = showcasePlan(today(), 'carga-' + randomUUID().slice(0, 8))
    const saved = await runShowcase(db!, plan)
    expect(saved.repeated).toBe(false)
    expect(await db!.movimientoEconomico.count({ where: {
      categoria: { codigo: 'ENVIO_COBRADO' }, operacion: { comprobante: { startsWith: plan.prefix } },
    } })).toBeGreaterThan(0)
    const counts = () => Promise.all([
      db!.operacionContable.count(), db!.movimientoStock.count(), db!.movimientoEconomico.count(),
      db!.balanceMensual.count(), db!.produccion.count(), db!.eventoAuditoria.count(),
    ])
    const firstCounts = await counts()
    const repeat = await runShowcase(db!, plan)
    expect(repeat.repeated).toBe(true)
    expect(repeat.summary).toEqual(saved.summary)
    expect(await counts()).toEqual(firstCounts)
    expect(repeat.summary).toMatchObject({ purchases: 112, sales: 108, finished: 108, balances: 3 })
    const general = await generalBalance(db!, { from: plan.months[0].period, to: plan.months[2].period })
    expect(general.balances.map(({ status }) => status)).toEqual(['VIGENTE', 'VIGENTE', 'VIGENTE'])
    expect(general.balance).toBe(Number(repeat.summary.accumulated))
  }, 120_000)

  it('revierte el catálogo parcial cuando falla un alta y deja intacta la fila previa', async () => {
    const plan = showcasePlan(today(), 'rollback-' + randomUUID().slice(0, 8))
    const kg = await db!.unidadMedida.findUniqueOrThrow({ where: { codigo: 'kg' } })
    const collision = await db!.itemInventariable.create({ data: {
      codigo: `${plan.prefix}-ACE`, nombre: 'Fila previa para comprobar la atomicidad',
      tipoItem: 'MATERIA_PRIMA', costoReferencia: 1, stockMinimo: 1, idUnidadBase: kg.idUnidadMedida,
      materiaPrima: { create: {} },
    } })
    try {
      await expect(runShowcase(db!, plan)).rejects.toMatchObject({ code: 'P2002' })
      const remaining = await db!.itemInventariable.findMany({ where: { codigo: { startsWith: plan.prefix } } })
      expect(remaining.map(({ idItem }) => idItem)).toEqual([collision.idItem])
      expect(await db!.eventoAuditoria.count({ where: { detalle: plan.prefix } })).toBe(0)
    } finally {
      await db!.materiaPrima.delete({ where: { idItem: collision.idItem } })
      await db!.itemInventariable.delete({ where: { idItem: collision.idItem } })
    }
  }, 15_000)
})
