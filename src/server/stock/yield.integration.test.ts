import { randomUUID } from 'node:crypto'
import { it, expect } from 'vitest'
import { securityTestDatabaseUrl, startSecurityIntegration } from '../security/integration-fixture'
import { yieldEstimate, exceeds } from '../../domain/yield'

it('E/F · sugerencia comparable y umbral estricto', () => {
  const material = { actual: 10, estimated: 10, waste: 2, fractional: true }
  expect(yieldEstimate(100, 0, [material], false).estimate).toBe(80)
  expect(yieldEstimate(100, 0, [{ ...material, actual: 12 }], false).estimate).toBe(100)
  expect(yieldEstimate(100, 0, [{ ...material, fractional: false }], false).comparable).toBe(false)
  expect(exceeds(5, 100, 5)).toBe(false)
  expect(exceeds(6, 100, 5)).toBe(true)
})
it.skipIf(!securityTestDatabaseUrl)(
  'E–G · revalidar, consumir, cerrar una vez, rectificar, cancelar y aprobar',
  async () => {
    const { db, login, request, finish } = await startSecurityIntegration()
    const admin = await login('admin'),
      operator = await login('produccion')
    const code = randomUUID().slice(0, 8)
    async function call(path: string, body?: unknown, cookie = admin, method?: string) {
      const response = await request(path, { body, cookie, method })
      expect(response.ok, await response.clone().text()).toBe(true)
      return response.json()
    }
    const base = await call('/policy')
    const save = async (changes: object) =>
      call(
        '/policy',
        {
          revision: (await call('/policy')).revision,
          policy: { ...base.policy, ...changes },
          action: 'edit',
          confirmed: true,
        },
        admin,
        'PUT',
      )
    try {
      await save({ waste: 5 })
      const item = async (product: boolean) =>
        (
          await call('/stock/items', {
            name: code,
            code: code + (product ? 'PT' : 'MP'),
            unit: 'kg',
            kind: product ? 'PRODUCTO_TERMINADO' : 'MATERIA_PRIMA',
            flavor: 'Cacao',
            presentation: 'Caja',
            unitWeight: 1,
            minimumStock: 5,
            referenceCost: 200,
          })
        ).id
      const product = await item(true),
        material = await item(false)
      const stock = async (id: number) =>
        Number((await db.existenciaStock.findUniqueOrThrow({ where: { idItem: id } })).stockActual)
      const move = (quantity: number) =>
        call('/stock/movements', {
          itemId: material,
          kind: 'ENTRADA_MANUAL',
          quantity,
          direction: 'ENTRADA',
          reason: code,
        })
      const recipe = await call('/stock/recipes', {
        productId: product,
        expectedYield: 10,
        details: [{ itemId: material, quantity: 1 }],
      })
      const packaging = await call('/stock/items', {
        code: code + 'ENV',
        name: 'Envase ' + code,
        unit: 'u',
        kind: 'MATERIA_PRIMA',
        minimumStock: 0,
      })
      const packaged = (
        await call('/stock/items', {
          code: code + 'B',
          name: 'Caja ' + code,
          unit: 'kg',
          kind: 'PRODUCTO_TERMINADO',
          minimumStock: 0,
          flavor: 'Cacao',
          presentation: 'Caja',
          unitWeight: 1,
        })
      ).id
      const formula = await call('/stock/recipes', {
        productId: packaged,
        expectedYield: 1000,
        details: [{ itemId: packaging.id, quantity: 1 }],
      })
      for (const [target, requiredQuantity] of [
        [999.999, 1],
        [1000, 1],
        [1000.001, 2],
      ]) {
        const preview = await call('/stock/recipes/' + formula.id + '/preview?target=' + target)
        expect(preview[0]).toMatchObject({ requiredQuantity })
      }
      const plan = { recipeId: recipe.id, targetUnits: 100, targetPieces: 100, direct: true }
      const mismatch = await request('/stock/batches', { cookie: operator, body: {...plan, targetPieces: 99} })
      expect((await mismatch.json()).code).toBe('OBJETIVO_INVALIDO')
      const fractional = await request('/stock/batches', { cookie: operator, body: {...plan, targetPieces: 1.5} })
      expect(fractional.ok).toBe(false)
      const start = async () => '/stock/batches/' + (await call('/stock/batches', plan, operator)).id
      expect((await request('/stock/batches', { cookie: operator, body: plan })).status).toBe(409)
      await move(100)
      const original = await start()
      const close = (actual: number, obtainedUnits: number) => ({
        obtainedUnits,
        consumptions: [{ itemId: material, actual, waste: 2 }],
      })
      const submit = () => request(original + '/finish', { cookie: operator, body: close(10, 80) })
      const attempts = await Promise.all([submit(), submit()])
      expect(attempts.map((r) => r.status).sort()).toEqual([200, 409])
      for (const attempt of attempts) {
        const where = { correlacion: attempt.headers.get('x-correlation-id')! }
        const changes = await db.cambioAuditoria.findMany({ where })
        const events = await db.eventoAuditoria.findMany({ where })
        expect(events).toEqual([
          expect.objectContaining({ accion: 'FINALIZAR_LOTE', resultado: attempt.ok ? 'OK' : 'RECHAZADO' }),
        ])
        if (attempt.ok) {
          expect(changes).toContainEqual(
            expect.objectContaining({
              tabla: 'consumo_produccion',
              despues: expect.objectContaining({ real: 10, merma: 2 }),
            }),
          )
          expect(changes).toContainEqual(
            expect.objectContaining({
              tabla: 'produccion',
              despues: expect.objectContaining({ estado: 'FINALIZADO' }),
            }),
          )
        } else expect(changes).toHaveLength(0)
      }
      expect(await stock(material)).toBe(90)
      expect(await stock(product)).toBe(80)
      const second = await start()
      await call(second + '/finish', close(12, 100))
      expect(await stock(material)).toBe(78)
      const batch = (path: string) =>
        db.produccion.findUniqueOrThrow({ where: { idProduccion: BigInt(path.split('/').at(-1)!) } })
      expect(Number((await batch(original)).estimacion)).toBe(80)
      const report = await call('/stock')
      expect(report.batches.find((row: { id: number }) => original.endsWith('/' + row.id))).toMatchObject({
        lossCost: 400,
        estimate: 80,
        extraordinary: true,
      })
      expect(Number((await batch(second)).estimacion)).toBe(100)
      await call(second + '/rectify', { ...close(11, 90), revision: 1, reason: code })
      expect(await stock(material)).toBe(79)
      expect(await stock(product)).toBe(170)
      await call(second + '/cancel', { reason: code })
      expect(await stock(material)).toBe(90)
      expect(await stock(product)).toBe(80)
      for (const loss of [5, 6]) {
        const path = await start()
        await call(path + '/finish', { obtainedUnits: loss === 5 ? 103 : 94, productWaste: { quantity: loss } })
        expect((await batch(path)).extraordinaria).toBe(loss === 6)
      }
      await call((await start()) + '/finish', { obtainedUnits: 0 })
      expect(await stock(product)).toBe(277)
      await call((await start()) + '/finish', {
        abort: true,
        obtainedUnits: 0,
        consumptions: [{ itemId: material, actual: 1, waste: 1 }],
      })
      expect(await stock(material)).toBe(59)
      expect(
        Number((await db.itemInventariable.findUniqueOrThrow({ where: { idItem: product } })).costoReferencia),
      ).toBe(200)
      // Un consumo concurrente posterior al inicio no deja un cierre parcial.
      await save({ negative: true, waste: 5 })
      const interrupted = await start()
      await save({ negative: false, waste: 50 })
      await call('/stock/movements', {
        itemId: material,
        kind: 'SALIDA_MANUAL',
        quantity: 59,
        direction: 'SALIDA',
        reason: code,
      })
      const failed = await request(interrupted + '/finish', { cookie: operator, body: close(10, 80) })
      expect(failed.status).toBe(409)
      const unchanged = await batch(interrupted)
      expect(unchanged.estado).toBe('EN_PRODUCCION')
      expect(await db.movimientoStock.count({ where: { idProduccion: unchanged.idProduccion } })).toBe(0)
      expect(await stock(product)).toBe(277)
      await move(59)
      await call(interrupted + '/finish', close(10, 80), operator)
      expect(await stock(material)).toBe(49)
      expect(await stock(product)).toBe(357)
      expect((await batch(interrupted)).extraordinaria).toBe(true)
      await save({ approval: true })
      const pending = await start()
      expect((await request(pending + '/start', { cookie: operator, body: {} })).status).toBe(409)
      expect((await request(pending + '/approve', { cookie: operator, body: {} })).status).toBe(403)
      await call(pending + '/approve', {})
      await call(pending + '/start', {}, operator)
      await call(pending + '/waste', { observations: code }, operator)
      await call(pending + '/finish', close(10, 80), operator)
      const idProduccion = (await batch(pending)).idProduccion
      const output = await db.movimientoStock.findFirstOrThrow({
        where: { idProduccion, tipoMovimiento: 'PRODUCCION_INGRESO' },
      })
      await call(pending + '/adjust', {
        movementId: Number(output.idMovimientoStock),
        quantity: 1,
        direction: 'SALIDA',
        reason: code,
      })
      const draft = await call('/stock/batches', { ...plan, direct: false })
      const endpoint = '/stock/batches/' + draft.id
      await call(endpoint, { ...plan, direct: false, targetUnits: 95, targetPieces: 95 }, admin, 'PATCH')
      await call(endpoint + '/validate', {})
      for (const [entity, actions] of [
        [idProduccion, ['APROBAR_LOTE', 'INICIAR_LOTE', 'INFORMAR_MERMA', 'FINALIZAR_LOTE', 'AJUSTAR_LOTE']],
        [BigInt(draft.id), ['MODIFICAR_LOTE', 'VALIDAR_LOTE']],
      ] as const) {
        const entries = await db.eventoAuditoria.findMany({
          where: {
            modulo: 'PRODUCCION',
            entidadAfectada: 'Produccion',
            idEntidadAfectada: entity,
            resultado: 'OK',
          },
        })
        expect(entries.map((e) => e.accion)).toEqual(expect.arrayContaining([...actions]))
      }
    } finally {
      await save({})
      await finish()
    }
  },
  30000,
)
