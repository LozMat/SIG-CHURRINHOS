import { expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { securityTestDatabaseUrl, startSecurityIntegration } from '../security/integration-fixture'

it.skipIf(!securityTestDatabaseUrl)('separa el envío cobrado, programa la recurrencia y muestra un solo balance por mes', async () => {
  const api = await startSecurityIntegration()
  try {
    const cookie = await api.login('admin')
    const reference = randomUUID()
    async function request(path: string, status: number, body?: unknown) {
      const response = await api.request(path, { cookie, body })
      expect(response.status, await response.clone().text()).toBe(status)
      return response.json()
    }
    const products = await request('/accounting/catalog', 200)
    const itemId = products.items.find((item: { kind: string; unit:string; currentStock: number }) => item.kind === 'PRODUCTO_TERMINADO' && item.unit==='kg' && item.currentStock >= 0.001).id
    const expenseCategory = products.categories.find((category: { type: string; name: string }) => category.type === 'EGRESO' && category.name === 'Servicios').id
    const sale = await request('/accounting/operations', 201, {
      type: 'VENTA', condition: 'CREDITO', reference, date: '2018-01-01', paymentMethod: 'EFECTIVO', paid: 5,
      lines: [{ itemId, quantity: 0.001, price: 10000 }], shipping: { charged: 8, cost: 2 },
    })
    expect(sale).toMatchObject({ total: 18, paid: 5, pending: 13 })
    await request(`/accounting/operations/${sale.id}/payment`, 200, { date: '2018-01-02', amount: 13, paymentMethod: 'EFECTIVO' })
    const ledger = await request(`/accounting/movements?operationId=${sale.id}`, 200)
    expect(ledger).toMatchObject({ income: 18, expenses: 2, rows: [
      { type: 'INGRESO', category: 'Envíos cobrados', amount: 5 }, { type: 'EGRESO', category: 'Costos de envío', amount: 2 },
      { type: 'INGRESO', category: 'Ventas', amount: 10 }, { type: 'INGRESO', category: 'Envíos cobrados', amount: 3 },
    ] })
    await request(`/accounting/operations/${sale.id}/cancel`, 200, { date: '2018-01-03', reason: 'Reversión de prueba', returnStock: true })
    expect(await request(`/accounting/movements?operationId=${sale.id}`, 200)).toMatchObject({ income: 0, expenses: 0 })

    const balance = await request('/accounting/balances', 201, { period: '2018-01' })
    expect(await request('/accounting/balances', 201, { period: '2018-01' })).toMatchObject({ id: balance.id, version: balance.version })
    const expense = await request('/accounting/operations', 201, {
      type: 'EGRESO', reference, date: '2018-01-01', concept: 'Alquiler de prueba', paymentMethod: 'EFECTIVO',
      amount: 10, categoryId: expenseCategory, frequency: 'MENSUAL', firstDueDate: '2018-01-31',
    })
    expect(expense).toMatchObject({ firstDueAt: '2018-01-31', nextDueAt: '2018-01-31' })
    await request(`/accounting/operations/${expense.id}/renew`, 201, { date: '2018-01-31', paymentMethod: 'EFECTIVO' })
    let operations = await request('/accounting/operations?from=2018-01-01', 200)
    expect(operations.find((row: { id: number }) => row.id === expense.id).nextDueAt).toBe('2018-02-28')
    await request(`/accounting/operations/${expense.id}/renew`, 201, { date: '2018-02-28', paymentMethod: 'EFECTIVO' })
    operations = await request('/accounting/operations?from=2018-01-01', 200)
    expect(operations.find((row: { id: number }) => row.id === expense.id).nextDueAt).toBe('2018-03-31')
    const current = await request('/accounting/balances', 201, { period: '2018-01' })
    expect(await request('/accounting/balances?from=2018-01&to=2018-01', 200)).toMatchObject([{ id: current.id }])
    expect(await request(`/accounting/balances/${balance.id}`, 200)).toMatchObject({ status: 'HISTORICO' })
  } finally {
    await api.finish()
  }
}, 15_000)
