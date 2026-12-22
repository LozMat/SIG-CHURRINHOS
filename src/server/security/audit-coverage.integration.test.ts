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
          unit: 'kg',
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

it.skipIf(!securityTestDatabaseUrl)(
  'RF-A02-03 · controles administrativos, cliente, compra, ajustes y caja',
  async () => {
    const { db, login, request, finish } = await startSecurityIntegration()
    try {
      const cookie = await login('admin')
      const code = randomUUID().slice(0, 10)
      const call = async (path: string, body: unknown, action: string, table?: string, method?: string) => {
        const res = await request(path, { cookie, body, method })
        expect(res.ok, await res.clone().text()).toBe(true)
        const where = { correlacion: res.headers.get('x-correlation-id')! }
        const entries = await db.eventoAuditoria.findMany({ where })
        expect(entries).toEqual([
          expect.objectContaining({ accion: action, resultado: 'OK', idUsuario: expect.any(BigInt) }),
        ])
        const changes = await db.cambioAuditoria.findMany({ where })
        if (table) expect(changes.map((c) => c.tabla)).toContain(table)
        return { changes, id: Number(entries[0].idEntidadAfectada) }
      }
      const security = (body: object, action: string, table: string) =>
        call('/security/actions', body, action, table)
      const role = { name: code, permissionCodes: ['STK_ITEMS_VER'] }
      const { id: roleId } = await security({ ...role, action: 'createRole' }, 'CREAR_ROL', 'rol')
      await security(
        { ...role, action: 'updateRole', roleId, description: 'QA', permissionCodes: ['CLI_VER'] },
        'ACTUALIZAR_ROL',
        'rol_permiso',
      )
      await security({ action: 'deleteRole', roleId }, 'ELIMINAR_ROL', 'rol')
      const { horasSesion } = await db.politicaSeguridad.findUniqueOrThrow({ where: { id: 1 } })
      const policy = (sessionHours: number) =>
        security(
          { action: 'updateSecurityPolicy', policy: { sessionHours } },
          'ACTUALIZAR_POLITICA',
          'politica_seguridad',
        )
      try {
        await policy(horasSesion === 8 ? 7 : 8)
      } finally {
        await policy(horasSesion)
      }
      const session = await login('auditor')
      const { hashToken } = await import('./credentials')
      const { idSesion } = await db.sesion.findUniqueOrThrow({
        where: { tokenHash: hashToken(session.split('=')[1]) },
      })
      await call('/security/sessions', undefined, 'CONSULTAR_SESIONES')
      await security({ action: 'revokeSession', sessionId: Number(idSesion) }, 'REVOCAR_SESION', 'sesion')
      expect((await request('/security/audit', { cookie: session })).status).toBe(401)
      const { id: client } = await call('/customers', { nombre: code }, 'ALTA_CLIENTE', 'cliente')
      const email = code + '@example.test'
      const edit = await call('/customers/' + client, { nombre: code, email }, 'EDITAR_CLIENTE', 'cliente', 'PUT')
      expect(edit.changes[0].despues).toMatchObject({ campos_privados_modificados: ['email'] })
      expect(JSON.stringify(edit.changes[0].despues)).not.toContain(email)
      const { id: itemId } = await call(
        '/stock/items',
        { code, name: code, kind: 'MATERIA_PRIMA', unit: 'kg', minimumStock: 0 },
        'ALTA_ARTICULO',
        'materia_prima',
      )
      const move = { itemId, quantity: 5, reason: code, direction: 'ENTRADA' }
      const { id: relatedMovementId } = await call(
        '/stock/movements',
        { ...move, kind: 'ENTRADA_MANUAL' },
        'REGISTRAR_MOVIMIENTO',
        'movimiento_stock',
      )
      const { id: adjust } = await call(
        '/stock/movements',
        { ...move, kind: 'AJUSTE', quantity: 1, relatedMovementId },
        'AJUSTAR_MOVIMIENTO',
        'existencia_stock',
      )
      await call(
        '/stock/movements/' + adjust + '/cancel',
        { reason: code },
        'ANULAR_MOVIMIENTO',
        'movimiento_stock',
      )
      const date = today(),
        paymentMethod = 'EFECTIVO'
      const { id: purchase } = await call(
        '/accounting/operations',
        { type: 'COMPRA', date, paymentMethod, lines: [{ itemId, price: 12, quantity: 1 }] },
        'REGISTRAR_COMPRA',
        'detalle_operacion',
      )
      await call(
        '/accounting/operations/' + purchase + '/cancel',
        { date, reason: code, returnStock: true },
        'ANULAR_OPERACION',
        'movimiento_economico',
      )
      const { id: categoryId } = await db.categoriaMovimiento.findUniqueOrThrow({
        where: { codigo: 'OTRO_INGRESO' },
      })
      await call(
        '/accounting/operations',
        { type: 'INGRESO', concept: code, categoryId, date, paymentMethod, amount: 25 },
        'REGISTRAR_INGRESO',
        'movimiento_economico',
      )
      const { patrimonio } = await db.configuracionContable.findUniqueOrThrow({ where: { id: 1 } })
      const equity = (amount: number) =>
        call('/accounting/settings/equity', { amount }, 'CONFIGURAR_PATRIMONIO', 'configuracion_contable', 'PUT')
      try {
        await equity(Number(patrimonio) + 1)
      } finally {
        await equity(Number(patrimonio))
      }
    } finally {
      await finish()
    }
  },
  20000,
)

it.skipIf(!securityTestDatabaseUrl)('La sesión expirada se registra una vez incluso si el navegador descarta la cookie', async () => {
  const { db, login, request, finish } = await startSecurityIntegration()
  try {
    const cookie = await login('auditor')
    const { hashToken } = await import('./credentials')
    const session = await db.sesion.update({
      where: { tokenHash: hashToken(cookie.split('=')[1]) },
      data: { fechaInicio: new Date(Date.now() - 60000), fechaExpiracion: new Date(Date.now() - 1000) },
    })
    const { PrismaSecurityService } = await import('./auth')
    const service = new PrismaSecurityService(db, async () => {})
    await Promise.all([service.closeExpiredSessions(), service.closeExpiredSessions()])
    const attempts = await Promise.all([request('/auth/session', { cookie }), request('/auth/session', { cookie })])
    for (const res of attempts) expect(await res.json()).toEqual({ user: null })
    const events = await db.eventoAuditoria.findMany({ where: { idSesion: session.idSesion, accion: 'SESION_EXPIRADA' } })
    expect(events).toEqual([expect.objectContaining({ idUsuario: session.idUsuario, fechaHora: session.fechaExpiracion, resultado: 'OK' })])
  } finally {
    await finish()
  }
})

it.skipIf(!securityTestDatabaseUrl)('El resultado de una exportación corresponde al formato y sesión que la prepararon', async () => {
  const { db, login, request, finish } = await startSecurityIntegration()
  try {
    const cookie = await login('admin')
    const second = await login('admin')
    const report = { kind: 'Auditoria', format: 'PDF' }
    const prepared = await request('/reports/prepare', { cookie, body: { ...report, receipt: true } })
    const { preparationId } = await prepared.json()
    const body = { ...report, preparationId, result: 'ERROR' }
    expect((await request('/reports/result', { cookie: second, body })).status).toBe(409)
    expect((await request('/reports/result', { cookie, body: { ...body, format: 'CSV' } })).status).toBe(409)
    expect((await request('/reports/result', { cookie, body })).status).toBe(204)
    const results = await db.eventoAuditoria.findMany({
      where: { idEntidadAfectada: BigInt(preparationId), accion: 'EXPORTAR_PDF' },
    })
    expect(results).toEqual([expect.objectContaining({ resultado: 'ERROR', idSesion: expect.any(BigInt) })])
  } finally {
    await finish()
  }
})
