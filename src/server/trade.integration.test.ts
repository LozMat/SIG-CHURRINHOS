import { randomUUID } from 'node:crypto'
import { it, expect } from 'vitest'
import { today } from './http'
import { securityTestDatabaseUrl, startSecurityIntegration } from './security/integration-fixture'
import { suggested } from '../components/contabilidad/OperationForm'

it('RF08 · referencia exacta, ausente o gratuita', () => {
  const line = {
    key: 0,
    quantity: '1.005',
    extras: '',
    concept: '',
    item: { id: 1, code: 'A', name: 'A', price: 1 },
  }
  expect(suggested(line)).toBe('1.01')
  expect(suggested({ ...line, item: undefined })).toBe('')
  expect(suggested({ ...line, item: { ...line.item, price: 0 } })).toBe('0.00')
})
it.skipIf(!securityTestDatabaseUrl)(
  'C/D y RF08 · búsqueda acentuada, cliente, importes y stock',
  async () => {
    const { db, login, request, finish } = await startSecurityIntegration()
    try {
      const admin = await login('admin'),
        seller = await login('vendedor'),
        auditor = await login('auditor')
      const code = randomUUID().slice(0, 8)
      async function call(path: string, body?: unknown, cookie = admin, method?: string) {
        const response = await request(path, { body, cookie, method })
        expect(response.ok, await response.clone().text()).toBe(true)
        if (response.status !== 204) return response.json()
      }
      const item = async (product: boolean) =>
        (
          await call('/stock/items', {
            name: 'Azúcar ' + code,
            code: code + (product ? 'PT' : 'MP'),
            unit: 'kg',
            kind: product ? 'PRODUCTO_TERMINADO' : 'MATERIA_PRIMA',
            flavor: 'Cacao',
            presentation: 'Caja',
            unitWeight: 1,
            minimumStock: 5,
            referenceCost: 200,
            salePrice: product ? 1000 : null,
          })
        ).id
      const product = await item(true),
        material = await item(false)
      await call('/stock/movements', {
        itemId: product,
        kind: 'STOCK_INICIAL',
        quantity: 10,
        direction: 'ENTRADA',
        reason: code,
      })
      const search = async (entity: string, q: string) =>
        (await call('/search?entity=' + entity + '&q=' + encodeURIComponent(q))).rows
      expect(await search('products', 'azucar ' + code)).toMatchObject([{ id: product, price: 1000, stock: 10 }])
      expect(await search('materials', 'azucar ' + code)).toMatchObject([{ id: material, price: 200 }])
      const data = { nombre: 'Ana ' + code, email: code + '@example.org', documento: String(Date.now()) }
      expect((await request('/customers', { cookie: auditor, body: data })).status).toBe(403)
      const customer = await call('/customers', data, seller)
      expect((await call('/customers', data)).warning).toBeTruthy()
      expect((await request('/customers?accept=1', { cookie: admin, body: data })).status).toBe(409)
      expect(await search('clients', 'C-' + customer.id)).toMatchObject([{ id: customer.id }])
      const formatted = data.documento.slice(0, 2) + '-' + data.documento.slice(2)
      expect(await search('clients', formatted)).toMatchObject([{ id: customer.id }])
      expect(await search('clients', data.email)).toMatchObject([{ id: customer.id }])
      const trade = async (type: string, itemId: number, quantity: number, total: number) =>
        call('/accounting/operations', {
          type,
          date: today(),
          paymentMethod: 'EFECTIVO',
          customerId: customer.id,
          lines: [{ itemId, quantity, total }],
        })
      const invalid = await request('/stock/items', {cookie:admin, body:{
        name:code,code,kind:'PRODUCTO_TERMINADO',unit:'u',flavor:'Cacao',unitWeight:0.1,minimumStock:0,
      }})
      expect((await invalid.json()).code).toBe('PRODUCTO_INVALIDO')
      const sale = await trade('VENTA', product, 3, 2750)
      expect(sale).toMatchObject({ paid: 2750, total: 2750, customerId: customer.id })
      expect(await trade('VENTA', product, 3, 100)).toMatchObject({
        total: 100,
        paid: 100,
        details: [{ price: 33.33, subtotal: 100 }],
      })
      expect(await trade('COMPRA', material, 2.5, 480)).toMatchObject({
        total: 480,
        paid: 480,
        details: [{ price: 192 }],
      })
      const range = new URLSearchParams({area:'general',from:today(),to:today(),itemId:String(material)})
      const report = await call('/dashboard?'+range)
      expect(report.accounting.trade).toMatchObject({
        purchasesByMaterial:true, purchases:{count:1,total:480},
        distribution:[{unit:'ARS',total:480},{unit:'kg',total:2.5}],
      })
      const stock = async (id: number) =>
        Number((await db.existenciaStock.findUniqueOrThrow({ where: { idItem: BigInt(id) } })).stockActual)
      expect(await stock(product)).toBe(4)
      expect(await stock(material)).toBe(2.5)
      await call('/stock/items/' + product, { salePrice: 99 }, admin, 'PATCH')
      expect(Number((await db.operacionContable.findUniqueOrThrow({ where: { id: sale.id } })).total)).toBe(2750)
      await call('/customers/' + customer.id + '/inactive', {})
      expect(await search('clients', data.email)).toHaveLength(0)
      expect((await call('/customers/' + customer.id)).operaciones).toHaveLength(2)
      await call('/assignments', { sale: sale.id, customerId: null }, seller)
      const row = await db.reasignacion.findFirstOrThrow({ where: { operacionId: sale.id } })
      const path = '/assignments/' + row.id
      expect((await request(path, { cookie: seller, body: { approve: true } })).status).toBe(403)
      await call(path, { approve: true }, auditor)
      expect((await call('/customers/' + customer.id)).operaciones).toHaveLength(1)
    } finally {
      await finish()
    }
  },
  30000,
)
