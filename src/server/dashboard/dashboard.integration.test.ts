import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { operatingDate, operatingDateRange } from '../../domain/operatingCalendar'
import { hashPassword } from '../security/credentials'
import { securityTestDatabaseUrl, startSecurityIntegration } from '../security/integration-fixture'
import { DEMO_PASSWORD } from '../security/seed'
import type { DashboardData } from './routes'

it.skipIf(!securityTestDatabaseUrl)('agrega los movimientos completos por su fecha y aplica los permisos en la respuesta HTTP', async () => {
  const api = await startSecurityIntegration()
  try {
    const admin = await api.login('admin')
    const vendor = await api.login('vendedor')
    const tester = `qa-panel-${randomUUID().slice(0, 8)}`
    const range = { from: '2007-06-10', to: '2007-06-10' }
    const path = (area: string, selected = range) => `/dashboard?${new URLSearchParams({ area, ...selected })}`
    const get = async (area: string, cookie: string, selected = range) => {
      const response = await api.request(path(area, selected), { cookie })
      expect(response.status, await response.clone().text()).toBe(200)
      return await response.json() as DashboardData
    }
    const record = async (endpoint: string, body: unknown) => {
      const response = await api.request(endpoint, { cookie: admin, body })
      expect(response.ok, await response.clone().text()).toBe(true)
      return await response.json() as { id: number }
    }

    const noSession = await api.request(path('general'))
    expect(noSession.status).toBe(401)
    expect(await noSession.json()).toMatchObject({ code: 'SESION_REQUERIDA' })
    const denied = await api.request(path('accounting'), { cookie: vendor })
    expect(denied.status).toBe(403)
    expect(await denied.json()).toMatchObject({ code: 'PERMISO_DENEGADO' })
    const restricted = await get('general', vendor)
    expect(restricted).toMatchObject({ accounting: null, production: null, stock: { movementKinds: null, items: expect.any(Array) } })
    expect(restricted.stock?.items?.every((item) => !('referenceCost' in item))).toBe(true)
    expect((await api.request(path('general', { from: range.from, to: '2007-06-09' }), { cookie: admin })).status).toBe(400)

    const before = (await get('accounting', admin)).accounting!
    const product = await record('/stock/items', { code: tester, name: tester, kind: 'PRODUCTO_TERMINADO', unit: 'kg',
      minimumStock: 1, referenceCost: 10, flavor: 'Vainilla', presentation: 'Bolsa', unitWeight: 0.1 })
    await record('/stock/movements', { itemId: product.id, kind: 'STOCK_INICIAL', direction: 'ENTRADA', quantity: 2, reason: tester })
    const date = range.from
    await record('/accounting/operations', { type: 'COMPRA', condition: 'CREDITO', date, paymentMethod: 'TRANSFERENCIA', reference: tester,
      paid: 17.25, lines: [{ quantity: 1, price: 39.75, concept: tester }] })
    const cancelled = await record('/accounting/operations', { type: 'COMPRA', date, paymentMethod: 'EFECTIVO', reference: tester,
      lines: [{ quantity: 1, price: 10, concept: tester }] })
    await record(`/accounting/operations/${cancelled.id}/cancel`, { date, reason: tester })
    const customer = await record('/customers', { nombre: tester })
    const sale = await record('/accounting/operations', { type: 'VENTA', customerId:customer.id, condition: 'CREDITO', date, paymentMethod: 'TRANSFERENCIA', reference: tester,
      paid: 19.20, shipping: { charged: 6.50, cost: 3.75 }, lines: [{ itemId: product.id, quantity: 1, price: 50 }] })
    await record(`/accounting/operations/${sale.id}/payment`, { date: '2007-06-11', amount: 5.50, paymentMethod: 'TARJETA' })

    const current = (await get('general', admin)).accounting!
    expect(current.cash.income - before.cash.income).toBeCloseTo(19.20, 2)
    expect(current.cash.expenses - before.cash.expenses).toBeCloseTo(21, 2)
    expect(current.cash.result - before.cash.result).toBeCloseTo(-1.80, 2)
    expect(current.cash.accumulated - before.cash.accumulated).toBeCloseTo(-1.80, 2)
    expect(current.trade?.sales.count).toBe(before.trade!.sales.count + 1)
    expect(current.trade?.purchases.count).toBe(before.trade!.purchases.count + 1)
    expect(current.trade!.sales.total - before.trade!.sales.total).toBeCloseTo(56.50, 2)
    expect(current.trade!.sales.pending - before.trade!.sales.pending).toBeCloseTo(31.80, 2)
    expect(current.expensesByCategory.reduce((sum, row) => sum + row.value, 0)
      - before.expensesByCategory.reduce((sum, row) => sum + row.value, 0)).toBeCloseTo(31, 2)

    const combined = { ...range, itemId:String(product.id), customerId:String(customer.id), kind:'PRODUCTO_TERMINADO',
      presentation:'kg', status:'VIGENTE', operation:'VENTA' }
    const scoped = (await get('accounting',admin,combined)).accounting!
    expect(scoped.cash).toMatchObject({income:19.20,expenses:3.75,accumulated:15.45})
    expect(scoped.trade).toMatchObject({sales:{count:1,total:56.50,pending:31.80},purchases:{count:0},monthly:[{sales:56.5,purchases:0}]})
    expect(scoped.trade?.distribution[0].total).toBe(50)
    const nextDay = { ...combined, from:'2007-06-11',to:'2007-06-11' }
    const later = (await get('accounting',admin,nextDay)).accounting!
    expect(later.cash).toMatchObject({income:5.5,expenses:0,accumulated:20.95})
    expect(later.trade?.sales.count).toBe(0)
    const noMatch = { ...combined, presentation:'Otro formato' }
    expect((await get('accounting',admin,noMatch)).accounting).toMatchObject({hasMovements:false, trade:{sales:{count:0}},cash:{accumulated:0}})
    const cancelledOnly = { ...range, status:'ANULADA', operation:'COMPRA' }
    const reversals = (await get('accounting',admin,cancelledOnly)).accounting!
    expect(reversals.cancelled!.count).toBeGreaterThan(0)
    expect(reversals.trade?.purchases.count).toBe(0)
    expect(reversals.cash.result).toBe(0)
    const options = await api.request('/search?entity=panelItems&q='+tester,{cookie:vendor})
    expect((await options.json()).rows).toEqual([{name:tester,id:product.id,code:tester.toUpperCase(),kind:'PRODUCTO_TERMINADO'}])
    expect((await api.request(path('general', combined), {cookie:vendor})).status).toBe(403)
    expect((await api.request(path('stock', combined), {cookie:admin})).status).toBe(403)
    expect((await api.request(path('general')+'&operation=INVALIDA', {cookie:admin})).status).toBe(400)

    const june = { from: '2007-06-01', to: '2007-06-30' }
    const monthly = (await get('accounting', admin, june)).accounting!
    const movements = await (await api.request(`/accounting/movements?${new URLSearchParams(june)}`, { cookie: admin })).json()
    expect(monthly.monthlyCash).toEqual([{ month: '2007-06', income: movements.income, expenses: movements.expenses,
      result: movements.result, accumulated: monthly.cash.accumulated }])
    expect(monthly.trade?.receiptsByMethod).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'TARJETA' })]))
    const balance = await record('/accounting/balances', { period: '2007-06' })
    const balanceDetail = await (await api.request(`/accounting/balances/${balance.id}`, { cookie: admin })).json()
    expect(balanceDetail).toMatchObject({ income: monthly.cash.income, expenses: monthly.cash.expenses, result: monthly.cash.result })
    const general = await (await api.request('/accounting/general?from=2007-06&to=2007-06', { cookie: admin })).json()
    expect(general.balance).toBeCloseTo(general.initialEquity + monthly.cash.result, 2)

    await api.db.usuario.create({ data: { nombre: 'Consulta de balances QA', nombreUsuario: tester, email: `${tester}@example.test`,
      passwordHash: await hashPassword(DEMO_PASSWORD), estado: 'ACTIVO', emailVerificadoEn: new Date(),
      usuarioPermisos: { create: { permiso: { connect: { codigo: 'CON_BALANCES_VER' } } } } } })
    const balanceReader = await api.login(tester)
    expect((await api.request('/search?entity=panelCustomers',{cookie:balanceReader})).status).toBe(403)
    expect((await api.request(path('accounting',combined),{cookie:balanceReader})).status).toBe(403)
    const readerData = await get('general', balanceReader)
    expect(readerData).toMatchObject({ stock: null, production: null, accounting: { cash: current.cash, trade: null } })
    const legacy = await api.request('/accounting/summary?month=2007-06', { cookie: balanceReader })
    expect(legacy.status).toBe(200)
    expect(await legacy.json()).not.toHaveProperty('purchases')

    const today = operatingDate()
    const selected = { from: today, to: today }
    const filtered = operatingDateRange(selected)
    const focus = { ...selected, itemId:String(product.id), movement:'VENTA_SALIDA' }
    const stock = (await get('stock',admin,focus)).stock!
    expect(stock.items).toHaveLength(1)
    expect(stock.movementKinds).toEqual([{name:'VENTA_SALIDA',value:1}])
    const lotFilter = { ...selected, batchState:'FINALIZADO' }
    const lots = (await get('production',admin,lotFilter)).production!
    expect(lots.count).toBe(await api.db.produccion.count({where:{fechaProduccion:filtered, estado:'FINALIZADO'}}))
    expect(lots.recent.every(row=>row.state==='FINALIZADO')).toBe(true)
    const demo = await api.db.produccion.findUniqueOrThrow({ where:{codigoLote:'LOT-DEMO-094'} })
    const planned = demo.fechaProduccion
    const day = operatingDate(planned)
    const byLot = (await get('production',admin,{from:day,to:day})).production!
    expect(byLot.recent).toContainEqual(expect.objectContaining({code:'LOT-DEMO-094',unit:'kg',target:10,obtained:9.4}))
    const material = await api.db.itemInventariable.findUniqueOrThrow({where:{codigo:'MP-DEMO'}})
    const byIngredient = (await get('general',admin,{from:day,to:day,kind:'MATERIA_PRIMA',itemId:String(material.idItem)} as typeof range)).production!
    expect(byIngredient.count).toBeGreaterThan(0)
    const inventory = (await get('stock', admin, selected)).stock!
    expect(inventory.items).toContainEqual(expect.objectContaining({ code: tester.toUpperCase(), current: 1, minimum: 1 }))
    expect(inventory.movementKinds?.reduce((sum, row) => sum + row.value, 0))
      .toBe(await api.db.movimientoStock.count({ where: { fechaHora: filtered } }))
    const production = (await get('production', admin, selected)).production!
    expect(production.count).toBe(await api.db.produccion.count({ where: { fechaProduccion: filtered } }))
  } finally {
    await api.finish()
  }
}, 15_000)
