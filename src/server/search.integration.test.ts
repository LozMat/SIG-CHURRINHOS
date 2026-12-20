import { randomUUID } from 'node:crypto'
import { it, expect } from 'vitest'
import { securityTestDatabaseUrl, startSecurityIntegration } from './security/integration-fixture'

it.skipIf(!securityTestDatabaseUrl)(
  'D · exactos primero, homónimos, acentos y páginas estables',
  async () => {
    const { request, db, login, finish } = await startSecurityIntegration()
    const term = 'azucar-' + randomUUID().slice(0, 8)
    const nombre = term.replace('azucar', 'Azúcar')
    try {
      const seller = await login('vendedor')
      const stock = await login('stock')
      await db.cliente.createMany({
        data: Array.from({ length: 1002 }, (_, index) => ({
          nombre: index === 1000 ? nombre : 'A ' + nombre,
          activo: index !== 1001,
        })),
      })
      const path = '/search?entity=clients&q=' + term
      expect((await request(path, { cookie: stock })).status).toBe(403)
      const page = async (n: number) => (await request(path + '&page=' + n, { cookie: seller })).json()
      const first = await page(0)
      expect(first.rows[0].name).toBe(nombre)
      expect(first.rows).toHaveLength(20)
      expect(first).toEqual(await page(0))
      const second = await page(1)
      expect(new Set([...first.rows, ...second.rows].map((r) => r.id)).size).toBe(40)
      expect((await page(50)).rows).toHaveLength(1)
      expect((await page(50)).more).toBe(false)
    } finally {
      await db.cliente.deleteMany({ where: { nombre: { endsWith: nombre } } })
      await finish()
    }
  },
  15000,
)
