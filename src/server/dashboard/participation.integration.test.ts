import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { securityTestDatabaseUrl, startSecurityIntegration } from '../security/integration-fixture'
import { defaults } from '../../domain/policy'

it.skipIf(!securityTestDatabaseUrl)(
  'A/B · ventas vigentes, agotados, negativos y reposición con bloqueo vigente',
  async () => {
    const { db, login, request, finish } = await startSecurityIntegration()
    const cookie = await login('admin')
    const code = randomUUID().slice(0, 8)
    const date = '2001-03-09'
    async function call(path: string, body?: unknown, method?: string) {
      const response = await request(path, { body, method, cookie })
      expect(response.ok, await response.clone().text()).toBe(true)
      return response.json()
    }
    const config = await call('/policy')
    const save = async (policy: object) =>
      call(
        '/policy',
        { action: 'edit', revision: (await call('/policy')).revision, confirmed: true, policy },
        'PUT',
      )
    const panel = async () => await call('/dashboard?area=general&from=' + date + '&to=' + date)
    const products: number[] = []
    const sell = (itemId: number, total: number) => ({
      type: 'VENTA',
      date,
      paymentMethod: 'EFECTIVO',
      lines: [{ itemId, total, quantity: 1 }],
    })
    const balances = [0, 5, 6, 8, 9]
    try {
      await save(defaults)
      for (const [i, total] of [60, 20, 10, 6, 4].entries()) {
        const product = await call('/stock/items', {
          code: code + i,
          name: code + i,
          kind: 'PRODUCTO_TERMINADO',
          unit: 'kg',
          unitWeight: 1,
          minimumStock: 5,
          flavor: 'Cacao',
          presentation: 'Caja',
        })
        products.push(product.id)
        await call('/stock/movements', {
          itemId: product.id,
          kind: 'STOCK_INICIAL',
          quantity: balances[i] + 1,
          direction: 'ENTRADA',
          reason: code,
        })
        await call('/accounting/operations', sell(product.id, total))
      }
      const cancelled = await call('/accounting/operations', sell(products[1], 500))
      await call('/accounting/operations/' + cancelled.id + '/cancel', { date, reason: code, returnStock: true })
      const report = await panel()
      const group = report.accounting.trade.distribution[0]
      expect(group.total).toBe(100)
      expect(group.slices.map((s: { value: number }) => s.value)).toEqual([60, 20, 10, 10])
      const rows = report.stock.items.filter((i: { name: string }) => i.name.startsWith(code))
      expect(rows.slice(0, 3).map((r: { coverage: number }) => r.coverage)).toEqual([0, 100, 120])
      expect(rows.slice(0, 3).map((r: { status: string }) => r.status)).toEqual(['SIN_STOCK', 'ALERTA', 'NORMAL'])
      await save({ ...defaults, limit: 3, anonymous: false })
      const limited = await panel()
      expect(limited.production.limit).toBe(3)
      expect(limited.stock.limit).toBe(3)
      const reduced = limited.accounting.trade.distribution[0]
      expect(reduced.total).toBe(100)
      expect(reduced.slices.map((s: { value: number }) => s.value)).toEqual([60, 20, 20])
      const sale = sell(products[0], 1)
      const denied = () => request('/accounting/operations', { cookie, body: sale })
      expect((await (await denied()).json()).code).toBe('CLIENTE_REQUERIDO')
      await save(defaults)
      expect((await (await denied()).json()).code).toBe('STOCK_INSUFICIENTE')
      await save({ ...defaults, negative: true })
      await call('/accounting/operations', sale)
      await call('/accounting/operations', sale)
      await save(defaults)
      await call('/stock/movements', {
        itemId: products[0],
        kind: 'ENTRADA_MANUAL',
        direction: 'ENTRADA',
        reason: code,
        quantity: 1,
      })
      expect(
        Number((await db.existenciaStock.findUniqueOrThrow({ where: { idItem: products[0] } })).stockActual),
      ).toBe(-1)
    } finally {
      for (const row of await db.operacionContable.findMany({
        where: {
          tipo: 'VENTA',
          fecha: new Date(date),
          anuladaEn: null,
          detalles: { some: { itemId: { in: products } } },
        },
      })) {
        await call('/accounting/operations/' + row.id + '/cancel', { date, reason: code, returnStock: true })
      }
      await save(config.policy)
      await finish()
    }
  },
  30000,
)
