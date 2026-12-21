import { randomUUID } from 'node:crypto'
import { it, expect } from 'vitest'
import { today } from '../http'
import { securityTestDatabaseUrl, startSecurityIntegration } from './integration-fixture'

it.skipIf(!securityTestDatabaseUrl)(
  'RF-A02-03 · venta, stock, caja y rollback se reconstruyen por solicitud',
  async () => {
    const { db, login, request, finish } = await startSecurityIntegration()
    try {
      const cookie = await login('admin')
      const post = (path: string, body: unknown) => request(path, { body, cookie })
      const code = randomUUID().slice(0, 10)
      const { id: itemId } = await (
        await post('/stock/items', {
          code,
          name: code,
          kind: 'PRODUCTO_TERMINADO',
          unit: 'u',
          flavor: 'Cacao',
          presentation: 'Caja',
          unitWeight: 1,
          minimumStock: 0,
        })
      ).json()
      await post('/stock/movements', {
        itemId,
        quantity: 10,
        kind: 'STOCK_INICIAL',
        direction: 'ENTRADA',
        reason: code,
      })
      const sale = (quantity: number) =>
        post('/accounting/operations', {
          type: 'VENTA',
          date: today(),
          paymentMethod: 'EFECTIVO',
          lines: [{ quantity, total: quantity * 10, itemId }],
        })
      const response = await sale(5)
      expect(response.status).toBe(201)
      const { id } = await response.json()
      const correlacion = response.headers.get('x-correlation-id')!
      const auditor = await login('auditor')
      const query = '/security/audit?correlationId=' + correlacion + '&module=CONTABILIDAD&entityId=' + id
      const { auditEvents, upperId } = await (await request(query, { cookie: auditor })).json()
      expect(auditEvents).toEqual([
        expect.objectContaining({ action: 'REGISTRAR_VENTA', correlationId: correlacion, result: 'OK' }),
      ])
      const eventId = auditEvents[0].id
      const changes = await (await request('/security/audit/' + eventId + '/changes', { cookie: auditor })).json()
      expect(changes).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            tabla: 'operacion_contable',
            antes: null,
            despues: expect.objectContaining({ id, total: 50 }),
          }),
          expect.objectContaining({
            tabla: 'existencia_stock',
            antes: expect.objectContaining({ stock_actual: 10 }),
            despues: expect.objectContaining({ stock_actual: 5 }),
          }),
          expect.objectContaining({
            tabla: 'movimiento_economico',
            despues: expect.objectContaining({ importe: 50, operacionId: id }),
          }),
          expect.objectContaining({
            tabla: 'movimiento_stock',
            despues: expect.objectContaining({ saldo_posterior: 5 }),
          }),
        ]),
      )
      const csv = await request(query.replace('audit?', 'audit/export?') + '&upperId=' + upperId, {
        cookie: auditor,
      })
      expect(await csv.text()).toContain(correlacion)
      const rejected = await sale(100)
      expect(rejected.status).toBe(409)
      const where = { correlacion: rejected.headers.get('x-correlation-id')! }
      expect(await db.cambioAuditoria.count({ where })).toBe(0)
      expect(await db.eventoAuditoria.findMany({ where })).toEqual([
        expect.objectContaining({ resultado: 'RECHAZADO', accion: 'REGISTRAR_VENTA' }),
      ])
      expect(Number((await db.existenciaStock.findUniqueOrThrow({ where: { idItem: itemId } })).stockActual)).toBe(
        5,
      )
      await expect(
        db.eventoAuditoria.update({ where: { idEvento: eventId }, data: { detalle: 'alterado' } }),
      ).rejects.toThrow()
      await expect(db.cambioAuditoria.deleteMany({ where: { correlacion } })).rejects.toThrow()
    } finally {
      await finish()
    }
  },
)

it.skipIf(!securityTestDatabaseUrl)(
  'RF-A02-03 · fallos, exportaciones y permisos sin duplicar ni exponer secretos',
  async () => {
    const { db, login, request, finish } = await startSecurityIntegration()
    try {
      const seller = await login('vendedor')
      const cookie = await login('admin')
      const secret = randomUUID()
      const body = { kind: 'Auditoria', format: 'PDF' }
      for (const [res, status, action] of [
        [await request('/security/audit'), 401, 'AUTORIZACION_DENEGADA'],
        [await request('/reports/prepare', { cookie: seller, body }), 403, 'AUTORIZACION_DENEGADA'],
        [await request('/reports/prepare', { cookie, body }), 204, 'PREPARAR_PDF'],
        [
          await request('/reports/prepare', { cookie, body: { kind: 'Existencias', format: 'CSV' } }),
          204,
          'PREPARAR_CSV',
        ],
        [await request('/auth/login', { body: { identifier: 'admin', password: secret } }), 401, 'LOGIN'],
        [await request('/auth/reset-password', { body: { token: secret } }), 400, 'RESTABLECER_PASSWORD'],
      ] as const) {
        expect(res.status).toBe(status)
        const where = { correlacion: res.headers.get('x-correlation-id')! }
        const events = await db.eventoAuditoria.findMany({ where })
        expect(events).toEqual([
          expect.objectContaining({ accion: action, resultado: status >= 400 ? 'RECHAZADO' : 'OK' }),
        ])
        const changes = await db.cambioAuditoria.findMany({ where })
        const data = JSON.stringify([events, changes], (_key, value) =>
          typeof value === 'bigint' ? String(value) : value,
        )
        expect(data).not.toContain(secret)
        expect(data).not.toMatch(/password_hash|token_hash/i)
      }
    } finally {
      await finish()
    }
  },
)
