import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import type { MovementResults, Operation } from '../../application/accountingApi'
import { securityTestDatabaseUrl, startSecurityIntegration } from '../security/integration-fixture'

it.skipIf(!securityTestDatabaseUrl)('consulta por compra el anticipo y el pago de saldo aunque tengan distintos medios', async () => {
  const api = await startSecurityIntegration()
  try {
    const admin = await api.login('admin')
    const reference = `QA-PAGOS-${randomUUID().slice(0, 8)}`
    const date = '2026-11-29'
    const paymentDate = '2026-12-02'

    async function post<T>(path: string, body: object, status: number) {
      const response = await api.request(path, { cookie: admin, body })
      expect(response.status, await response.clone().text()).toBe(status)
      return await response.json() as T
    }

    const item = await post<{ id: number }>('/stock/items', {
      code: reference, name: 'Harina QA', kind: 'MATERIA_PRIMA', unit: 'kg', minimumStock: 0, referenceCost: 20,
    }, 201)
    const purchase = await post<Operation>('/accounting/operations', {
      type: 'COMPRA', condition: 'CREDITO', reference, date, paid: 20, paymentMethod: 'TARJETA',
      lines: [{ itemId: item.id, quantity: 2, price: 20, extras: 5 }, { concept: 'Servicio QA', quantity: 1, price: 15 }],
    }, 201)
    expect(purchase).toMatchObject({ total: 60, paid: 20, pending: 40 })

    await post<Operation>('/accounting/operations', {
      type: 'COMPRA', reference, date, paymentMethod: 'TRANSFERENCIA',
      lines: [{ concept: 'Otra operación con la misma referencia', quantity: 1, price: 10 }],
    }, 201)
    const path = `/accounting/movements?operationId=${purchase.id}`
    const movements = async (extra = '') => {
      const response = await api.request(path + extra, { cookie: admin })
      expect(response.status, await response.clone().text()).toBe(200)
      return await response.json() as MovementResults
    }
    expect(await movements()).toMatchObject({ expenses: 20, result: -20, rows: [
      { operationId: purchase.id, type: 'EGRESO', amount: 20, paymentMethod: 'TARJETA', date, reference },
    ] })

    const paid = await post<Operation>(`/accounting/operations/${purchase.id}/payment`, {
      date: paymentDate, amount: 40, paymentMethod: 'EFECTIVO',
    }, 200)
    expect(paid).toMatchObject({ total: 60, paid: 60, pending: 0 })
    expect(await movements()).toMatchObject({ expenses: 60, result: -60, rows: [
      { operationId: purchase.id, type: 'EGRESO', amount: 20, paymentMethod: 'TARJETA', date, runningBalance: -20 },
      { operationId: purchase.id, type: 'EGRESO', amount: 40, paymentMethod: 'EFECTIVO', date: paymentDate, runningBalance: -60 },
    ] })
    expect((await movements('&paymentMethod=EFECTIVO')).rows.map(({ amount }) => amount)).toEqual([40])
    expect((await movements(`&to=${date}`)).rows.map(({ amount }) => amount)).toEqual([20])
    expect((await movements('&paymentMethod=TRANSFERENCIA')).rows).toEqual([])
    const stock = await api.db.movimientoStock.findMany({ where: { operacionId: BigInt(purchase.id) } })
    expect(stock.map((entry) => [entry.tipoMovimiento, entry.cantidad.toNumber()])).toEqual([['COMPRA_INGRESO', 2]])

    const csv = await api.request(`/accounting/movements/export?operationId=${purchase.id}`, { cookie: admin })
    expect(csv.status).toBe(200)
    const csvLines = (await csv.text()).split(/\r?\n/)
    expect(csvLines[1]).toContain(`"Operación","${purchase.id}"`)
    expect(csvLines.slice(3).map((row) => row.split(',')[1])).toEqual([`"${purchase.id}"`, `"${purchase.id}"`])

    const vendor = await api.login('vendedor')
    expect((await api.request(path, { cookie: vendor })).status).toBe(403)
    expect((await api.request('/accounting/movements?operationId=0', { cookie: admin })).status).toBe(400)
  } finally {
    await api.finish()
  }
}, 15_000)
