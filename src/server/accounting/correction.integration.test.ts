import { randomUUID } from 'node:crypto'
import { it, expect } from 'vitest'
import { securityTestDatabaseUrl, startSecurityIntegration } from '../security/integration-fixture'
import { today } from '../http'

it.skipIf(!securityTestDatabaseUrl)(
  'H · corrección concurrente, reversión y fallo después de stock',
  async () => {
    const { db, login, request, finish } = await startSecurityIntegration()
    try {
      const admin = await login('admin'),
        seller = await login('vendedor')
      const code = randomUUID().slice(0, 10)
      const post = async (path: string, body: unknown) => {
        const r = await request(path, { body, cookie: admin })
        expect(r.ok, await r.clone().text()).toBe(true)
        return r.json()
      }
      const { id: itemId } = await post('/stock/items', {
        name: code,
        code,
        kind: 'PRODUCTO_TERMINADO',
        unit: 'kg',
        flavor: 'Chocolate',
        presentation: 'Caja',
        minimumStock: 0,
        unitWeight: 1,
      })
      await post('/stock/movements', {
        itemId,
        quantity: 10,
        kind: 'STOCK_INICIAL',
        direction: 'ENTRADA',
        reason: code,
      })
      const date = today()
      const sale = await post('/accounting/operations', {
        type: 'VENTA',
        paymentMethod: 'EFECTIVO',
        date,
        lines: [{ quantity: 5, total: 50, itemId }],
      })
      const effective = async () => {
        const response = await request('/dashboard?area=accounting&from=' + date + '&to=' + date, {
          cookie: admin,
        })
        const trade = (await response.json()).accounting.trade
        return trade.distribution[0].total as number
      }
      const gross = async () => {
        const response = await request('/dashboard?area=accounting&from=' + date + '&to=' + date, {
          cookie: admin,
        })
        const trade = (await response.json()).accounting.trade
        return trade.receiptsByMethod.find((row: { name: string }) => row.name === 'EFECTIVO').value as number
      }
      const originalGross = await gross()
      const before = await effective()
      const path = '/accounting/operations/' + sale.id
      const body = { revision: 0, reason: code, paymentMethod: 'EFECTIVO', lines: [{ quantity: 3, total: 30 }] }
      const correct = (data: unknown = body, cookie = admin) => request(path + '/correct', { cookie, body: data })
      const state = async () => ({
        stock: Number((await db.existenciaStock.findUniqueOrThrow({ where: { idItem: itemId } })).stockActual),
        total: Number((await db.operacionContable.findUniqueOrThrow({ where: { id: sale.id } })).total),
        cash: Number(
          (await db.movimientoEconomico.aggregate({ where: { operacionId: sale.id }, _sum: { importe: true } }))
            ._sum.importe,
        ),
        count: await db.movimientoStock.count({ where: { operacionId: sale.id } }),
        versions: await db.correccionVenta.count({ where: { operacionId: sale.id } }),
      })
      expect(sale.settlementMethod).toBe('EFECTIVO')
      expect((await correct({ ...body, paymentMethod: undefined })).ok).toBe(false)
      expect((await correct(body, seller)).status).toBe(403)
      expect((await correct({ ...body, customerId: 1 })).status).toBe(400)
      // Inyectar el fallo en el servicio con una transacción exterior que se revierte al terminar.
      const { correctSale } = await import('./operations')
      const { PrismaSecurityService } = await import('../security/auth')
      const service = new PrismaSecurityService(db, async () => {})
      const actor = await service.getActor({ ip: '127.0.0.1', headers: { cookie: admin } } as never)
      await expect(
        db.$transaction(async (tx) => {
          await tx.categoriaMovimiento.update({ where: { codigo: 'VENTA' }, data: { activa: false } })
          await correctSale(tx, actor!, BigInt(sale.id), { ...body, paymentMethod: 'EFECTIVO' })
        }),
      ).rejects.toMatchObject({ code: 'CATEGORIA_INVALIDA' })
      expect(await state()).toEqual({ stock: 5, total: 50, cash: 50, count: 1, versions: 0 })
      expect((await Promise.all([correct(), correct()])).map((r) => r.status).sort()).toEqual([200, 409])
      expect((await correct()).status).toBe(409)
      expect(await state()).toEqual({ stock: 7, total: 30, cash: 30, count: 2, versions: 1 })
      expect(await effective()).toBeCloseTo(before - 20, 2)
      await post(path + '/cancel', { date, reason: code, returnStock: true })
      expect(await effective()).toBeCloseTo(before - 50, 2)
      expect(await gross()).toBe(originalGross)
      expect(await state()).toEqual({ stock: 10, total: 30, cash: 0, count: 4, versions: 1 })
      // Un crédito conserva lo cobrado. Solo el exceso se devuelve al corregir.
      const credit = await post('/accounting/operations', {
        type: 'VENTA',
        condition: 'CREDITO',
        paid: 25,
        date,
        paymentMethod: 'EFECTIVO',
        lines: [{ quantity: 5, total: 50, itemId }],
      })
      const creditPath = '/accounting/operations/' + credit.id
      expect(await post(creditPath + '/correct', { ...body, paymentMethod: undefined })).toMatchObject({ total: 30, paid: 25, pending: 5 })
      expect(
        await post(creditPath + '/correct', {
          ...body,
          revision: 1,
          lines: [{ quantity: 2, total: 20 }],
        }),
      ).toMatchObject({ total: 20, paid: 20, pending: 0 })
      expect(await post(creditPath + '/cancel', { date, reason: code, returnStock: true })).toMatchObject({
        paid: 0,
        pending: 0,
      })
      expect((await state()).stock).toBe(10)
    } finally {
      await finish()
    }
  },
  20000,
)
