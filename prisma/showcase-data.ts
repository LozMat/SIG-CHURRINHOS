import type { MedioPago, Prisma } from '@prisma/client'
import { recordOperation, recordPayment, renewExpense, reverseOperation } from '../src/server/accounting/operations'
import { operationInput, paymentInput, reversalInput } from '../src/server/accounting/validation'
import { writeAudit } from '../src/server/security/audit'
import type { Actor } from '../src/server/security/auth'
import { finishBatch, getRecipe, preview, saveBatch, startBatch, validateBatch } from '../src/server/stock/production'
import { postStock } from '../src/server/stock/repository'
import { batchInput, finishInput } from '../src/server/stock/validation'
import { addDays, productionDays, randomInt, type ShowcasePlan } from './showcase-plan'
import type { z } from 'zod'

type Tx = Prisma.TransactionClient
type Operation = Awaited<ReturnType<typeof recordOperation>>
type DraftOperation = z.input<typeof operationInput>
type LotDraft = z.input<typeof finishInput>

const materials = [
  { code: 'HAR', name: 'Harina 000', unit: 'kg', minimum: 18, price: 2270, opening: 465 },
  { code: 'AZU', name: 'Azúcar', unit: 'kg', minimum: 9, price: 1810, opening: 87 },
  { code: 'ACE', name: 'Aceite girasol', unit: 'l', minimum: 13, price: 3640, opening: 100 },
  { code: 'DUL', name: 'Dulce de leche', unit: 'kg', minimum: 10, price: 4820, opening: 58 },
  { code: 'CAC', name: 'Cacao en polvo', unit: 'kg', minimum: 4, price: 7600, opening: 25 },
  { code: 'BOL', name: 'Bolsas de papel', unit: 'u', minimum: 20, price: 145, opening: 340 },
] as const
const products = [
  { code: 'CLA', name: 'Churrinhos clásicos', flavor: 'Clásico', price: 9200, formula: { HAR: 18, AZU: 3, ACE: 2.5, BOL: 24 } },
  { code: 'DDL', name: 'Churrinhos rellenos', flavor: 'Dulce de leche', price: 11200, formula: { HAR: 16, AZU: 2.5, ACE: 2.5, DUL: 5, BOL: 24 } },
  { code: 'CHO', name: 'Churrinhos de cacao', flavor: 'Cacao', price: 10300, formula: { HAR: 17, AZU: 3, ACE: 2.5, CAC: 2, BOL: 24 } },
] as const
const suppliers = ['Molino Los Aromitos', 'Distribuidora Sierra Chica', 'Almacén Mayorista La Posta', 'Insumos El Algarrobo']
const customers = ['Cafetería Las Tipas', 'Despensa La Estación', 'Kiosco Plaza del Sol', 'Pedidos de feria', 'Merendero El Hornero']
const methods: MedioPago[] = ['TRANSFERENCIA', 'EFECTIVO', 'TARJETA', 'OTRO']
const sourceNote = 'Actividad histórica ficticia para demostración.'
const reason = { product: ['Piezas quebradas al escurrir', 'Cocción irregular', 'Pérdida durante el envasado'], input: 'Descarte durante el tamizado' }

function at(date: string, hour: number) {
  return new Date(`${date}T${String(hour).padStart(2, '0')}:00:00Z`)
}

async function catalog(tx: Tx, prefix: string) {
  const units = new Map((await tx.unidadMedida.findMany({ where: { activa: true } })).map((unit) => [unit.codigo, unit.idUnidadMedida]))
  const categories = new Map((await tx.categoriaMovimiento.findMany({ where: { activa: true } })).map((row) => [row.codigo, row.id]))
  if (!['kg', 'l', 'u'].every((key) => units.has(key)) || !['SERVICIOS', 'ALQUILER', 'OTRO_INGRESO', 'OTRO_EGRESO'].every((key) => categories.has(key))) {
    throw new Error('Faltan las unidades o categorías iniciales. Ejecutá npm run db:seed:demo.')
  }
  const description = `${sourceNote} Conjunto ${prefix}.`
  const inputs: ((typeof materials)[number] & { id: bigint; unitId: number })[] = []
  for (const material of materials) {
    const item = await tx.itemInventariable.create({ data: {
      codigo: `${prefix}-${material.code}`, nombre: material.name + ' [Histórico]', descripcion: description,
      tipoItem: 'MATERIA_PRIMA', idUnidadBase: units.get(material.unit)!, stockMinimo: material.minimum,
      costoReferencia: material.price, materiaPrima: { create: { proveedorHabitual: suppliers[inputs.length % suppliers.length] } },
    } })
    inputs.push({ ...material, id: item.idItem, unitId: item.idUnidadBase })
  }
  const outputs = []
  for (const product of products) {
    const item = await tx.itemInventariable.create({ data: {
      codigo: `${prefix}-${product.code}`, nombre: product.name + ' [Histórico]', descripcion: description,
      tipoItem: 'PRODUCTO_TERMINADO', idUnidadBase: units.get('kg')!, stockMinimo: 8,
      costoReferencia: Math.round(product.price * 0.48),
      producto: { create: { sabor: product.flavor, presentacion: 'Venta a granel', pesoUnitario: 1 } },
    } })
    outputs.push({ ...product, id: item.idItem, unitId: item.idUnidadBase })
  }
  const auxiliary = []
  for (const [code, name, active, opening] of [
    ['ETI', 'Etiquetas de temporada', true, 5], ['BAN', 'Bandeja promocional', false, 4], ['CIN', 'Cinta de papel', true, 0],
  ] as const) {
    const item = await tx.itemInventariable.create({ data: {
      codigo: `${prefix}-${code}`, nombre: name + ' [Histórico]', descripcion: description,
      tipoItem: 'MATERIA_PRIMA', idUnidadBase: units.get('u')!, stockMinimo: 12, costoReferencia: 160,
      materiaPrima: { create: {} },
    } })
    auxiliary.push({ id: item.idItem, code, active, opening })
  }
  return { inputs, outputs, auxiliary, categories }
}

export async function populateShowcase(tx: Tx, actor: Actor, plan: ShowcasePlan) {
  const { prefix, months } = plan
  const draw = randomInt(plan.randomSeed)
  const { inputs, outputs, auxiliary, categories } = await catalog(tx, prefix)
  const end = months[2].lastDay
  const deferred = new Map<string, { operation: Operation; amount: number; method: MedioPago }[]>()
  const audit = (module: string, action: string, entity: string, entityId: bigint, detail: string) =>
    writeAudit(tx, { actorId: actor.id, ip: actor.ip, module, action, entity, entityId, detail })
  const method = () => methods[draw(0, methods.length - 1)]
  const concept = (month: number, code: string, n?: number) =>
    `${prefix}-${month + 1}-${code}${n === undefined ? '' : '-' + String(n).padStart(3, '0')}`

  async function operation(input: DraftOperation, historicalStockAt?: Date) {
    const row = await recordOperation(tx, actor, operationInput.parse({ notes: sourceNote, ...input }), historicalStockAt)
    await audit('CONTABILIDAD', `SHOWCASE_REGISTRAR_${row.tipo}`, 'OperacionContable', row.id, `${row.comprobante} · ${input.date}`)
    return row
  }

  function scheduleCash(row: Operation, date: string) {
    if (row.condicion !== 'CREDITO') return
    const remaining = row.movimientos.filter((entry) => entry.categoria.codigo === row.tipo)
      .reduce((amount, entry) => amount.minus(entry.importe), row.total)
    const later = addDays(date, draw(4, 15))
    if (later > end || draw(1, 5) === 1) return
    const amount = remaining.mul(draw(1, 3) === 1 ? 1 : draw(32, 79) / 100).toDecimalPlaces(2).toNumber()
    const scheduled = deferred.get(later) ?? []
    scheduled.push({ operation: row, amount, method: method() })
    deferred.set(later, scheduled)
  }

  const recipes = new Map<string, bigint>()
  let rent: Operation | undefined
  let labelOpeningId: bigint | undefined
  for (const month of months) {
    for (const product of outputs.filter(({ code }) => month.index === 0 || (month.index === 1 && code === 'CHO'))) {
      const former = recipes.get(product.code)
      if (former !== undefined) {
        await tx.receta.update({ where: { idReceta: former }, data: {
          activa: false, fechaVigenciaHasta: new Date(at(month.firstDay, 3).getTime() - 1),
        } })
      }
      const recipe = await tx.receta.create({ data: {
        idProducto: product.id, version: former === undefined ? 1 : 2, idUnidadRendimiento: product.unitId,
        rendimientoEsperado: 24, fechaVigenciaDesde: at(month.firstDay, 3),
        detalles: { create: inputs.flatMap((input) => {
          const amount = (product.formula as Partial<Record<string, number>>)[input.code]
          if (amount === undefined) return []
          return [{ idMateriaPrima: input.id, idUnidadMedida: input.unitId, cantidadRequerida: input.code === 'CAC' && former ? 2.5 : amount }]
        }) },
      } })
      recipes.set(product.code, recipe.idReceta)
      await audit('PRODUCCION', 'SHOWCASE_VERSIONAR_RECETA', 'Receta', recipe.idReceta, `${prefix} · ${product.name} · v${recipe.version}`)
    }

    if (month.index === 0) {
      await operation({
        type: 'COMPRA', date: month.firstDay, condition: 'CONTADO', paymentMethod: 'TRANSFERENCIA',
        party: 'Proveeduría Córdoba Centro', concept: 'Abastecimiento inicial del taller',
        reference: concept(month.index, 'APERTURA'),
        lines: inputs.map((item) => ({ itemId: Number(item.id), quantity: item.opening, price: item.price, extras: 1800 })),
      }, at(month.firstDay, 8))
      for (const item of auxiliary) {
        if (item.opening) {
          const reference = `${prefix}-INICIAL-${item.code}`
          const row = await postStock(tx, { actorId: actor.id, at: at(month.firstDay, 9), reference, itemId: item.id,
            quantity: item.opening, kind: 'STOCK_INICIAL', reason: 'Inventario de envases especiales al iniciar la demostración.' })
          if (item.code === 'ETI') labelOpeningId = row.idMovimientoStock
          await audit('STOCK', 'SHOWCASE_STOCK_INICIAL', 'MovimientoStock', row.idMovimientoStock, reference)
        }
        if (!item.active) {
          await tx.itemInventariable.update({ where: { idItem: item.id }, data: { activo: false } })
          await audit('STOCK', 'SHOWCASE_INACTIVAR_ARTICULO', 'ItemInventariable', item.id, `${prefix} · envase promocional retirado`)
        }
      }
    }

    const days = new Map(productionDays(month, draw).map(({ date, shifts }) => [date, shifts]))
    let shiftNumber = 0
    for (let date = month.firstDay; date <= month.lastDay; date = addDays(date, 1)) {
      const day = Number(date.slice(-2))
      if (day === 1) {
        const reference = concept(month.index, 'ALQUILER')
        if (!rent) {
          rent = await operation({ type: 'EGRESO', date, concept: 'Alquiler mensual del taller', frequency: 'MENSUAL',
            amount: 210000, categoryId: categories.get('ALQUILER')!, paymentMethod: 'TRANSFERENCIA', reference })
        } else {
          const row = await renewExpense(tx, actor, rent.id, { date, reference, paymentMethod: 'TRANSFERENCIA' })
          await audit('CONTABILIDAD', 'SHOWCASE_RENOVAR_EGRESO', 'OperacionContable', row.id, `${reference} · ${date}`)
        }
      }
      if (day === 8) await operation({ type: 'INGRESO', date, amount: draw(28000, 48000),
        concept: 'Taller de cocina para feria barrial', categoryId: categories.get('OTRO_INGRESO')!,
        paymentMethod: method(), reference: concept(month.index, 'INGRESO') })
      if (day === 10) await operation({ type: 'COMPRA', date, condition: 'CONTADO', paymentMethod: 'TRANSFERENCIA',
        party: 'Frío Comercial del Centro', concept: 'Servicio técnico y control de equipos', reference: concept(month.index, 'SERVICIO'),
        lines: [{ concept: 'Servicio preventivo de freidora', quantity: 1, price: draw(35000, 62000) }] })
      if (day === 13) await operation({ type: 'EGRESO', date, amount: draw(33500, 78500), concept: 'Habilitación y traslado a feria',
        categoryId: categories.get('OTRO_EGRESO')!, paymentMethod: method(), reference: concept(month.index, 'OPERATIVO') })

      for (let shift = 0; shift < (days.get(date) ?? 0); shift += 1) {
        shiftNumber += 1
        const startHour = shift === 0 ? 10 : 16
        const product = outputs[shiftNumber <= outputs.length ? shiftNumber - 1 : draw(0, outputs.length - 1)]
        const recipeId = recipes.get(product.code)!
        const target = draw(82, 235) / 10
        const storage = await getRecipe(tx, recipeId, true)
        const requirements = preview(storage, target)
        const buyType = draw(1, 8)
        const buy = await operation({
          type: 'COMPRA', date, condition: buyType < 6 ? 'CONTADO' : 'CREDITO', paymentMethod: method(),
          paid: buyType === 8 ? 1200 : undefined, party: suppliers[draw(0, suppliers.length - 1)],
          concept: 'Reposición de insumos', reference: concept(month.index, 'COMPRA', shiftNumber),
          lines: requirements.map((requirement) => {
            const item = inputs.find(({ id }) => id === BigInt(requirement.itemId))!
            const reserve = month.index === 0 ? draw(14, 26) : draw(70, 94)
            return { itemId: requirement.itemId,
              quantity: Math.max(1, Math.ceil(requirement.requiredQuantity * reserve / 100), Math.ceil(requirement.requiredQuantity - requirement.currentStock)),
              price: Math.round(item.price * (100 + month.index * 3 + draw(-7, 8)) / 100),
              extras: shiftNumber % 7 === 0 ? draw(60, 280) : 0 }
          }),
        }, at(date, startHour))
        scheduleCash(buy, date)

        const code = concept(month.index, 'LOTE', shiftNumber)
        const batch = await saveBatch(tx, actor.id, batchInput.parse({ recipeId: Number(recipeId), targetUnits: target,
          productionDate: date, observations: sourceNote }), undefined, { code, productionAt: at(date, startHour + 1) })
        const validation = await validateBatch(tx, batch.idProduccion)
        if (validation.stateName !== 'CONFIRMADO') throw new Error(`No se pudo validar el lote ${code}.`)
        await startBatch(tx, batch.idProduccion)
        const waste = draw(1, 4) === 1 ? draw(3, 14) / 10 : 0
        const obtained = Math.round((target - waste) * 10) / 10
        const finish: LotDraft = { obtainedUnits: obtained, productWaste: waste ? {
          quantity: waste, reason: reason.product[draw(0, reason.product.length - 1)],
        } : undefined }
        if (shiftNumber % 5 === 0) {
          const flour = requirements.find(({ itemId }) => itemId === Number(inputs[0].id))!
          finish.consumptions = [{ itemId: flour.itemId, actual: flour.requiredQuantity, waste: 0.125, reason: reason.input }]
        }
        await finishBatch(tx, actor.id, batch.idProduccion, finishInput.parse(finish), at(date, startHour + 3))
        await audit('PRODUCCION', 'SHOWCASE_FINALIZAR_LOTE', 'Produccion', batch.idProduccion, `${code} · ${date}`)

        const saleType = draw(1, 10)
        const sale = await operation({
          type: 'VENTA', date, condition: saleType < 8 ? 'CONTADO' : 'CREDITO', paymentMethod: method(),
          paid: saleType === 9 ? 4500 : undefined, party: saleType === 1 ? undefined : customers[draw(0, customers.length - 1)],
          concept: 'Venta de churrinhos', reference: concept(month.index, 'VENTA', shiftNumber),
          lines: [{ itemId: Number(product.id), quantity: Math.floor(obtained * draw(62, shiftNumber === 1 ? 80 : 98)) / 100,
            price: Math.round(product.price * (100 + month.index * 5 + draw(-6, 8)) / 100) }],
          discount: shiftNumber % 5 === 0 ? { type: 'PORCENTAJE', value: draw(3, 10) } : undefined,
          shipping: shiftNumber % 4 === 0 ? { address: 'Circuito de reparto zonal [ficticio]', charged: draw(1700, 3600), cost: draw(1300, 2200) } : undefined,
        }, at(date, startHour + 5))
        scheduleCash(sale, date)
      }
      for (const { operation: row, amount, method } of deferred.get(date) ?? []) {
        await recordPayment(tx, actor, row.id, paymentInput.parse({ date, amount, paymentMethod: method }))
        await audit('CONTABILIDAD', 'SHOWCASE_PAGO_COBRO', 'OperacionContable', row.id, `${row.comprobante} · ${date}`)
      }
    }

    const date = month.lastDay
    const purchase = await operation({ type: 'COMPRA', date, condition: 'CONTADO', paymentMethod: 'EFECTIVO',
      party: suppliers[0], concept: 'Reposición de harina', reference: concept(month.index, 'COMPRA-ANULADA'),
      lines: [{ itemId: Number(inputs[0].id), quantity: 5, price: inputs[0].price }] }, at(date, 13))
    const sale = await operation({ type: 'VENTA', date, condition: 'CONTADO', paymentMethod: 'TRANSFERENCIA',
      party: customers[0], concept: 'Pedido clásico de feria', reference: concept(month.index, 'VENTA-ANULADA'),
      lines: [{ itemId: Number(outputs[0].id), quantity: 1, price: outputs[0].price }] }, at(date, 14))
    for (const [row, note] of [[purchase, 'Recepción rechazada por embalaje dañado.'], [sale, 'Devolución completa del pedido.']] as const) {
      await reverseOperation(tx, actor, row.id, reversalInput.parse({ date, reason: note, returnStock: true }), at(date, 18))
      await audit('CONTABILIDAD', 'SHOWCASE_ANULAR_OPERACION', 'OperacionContable', row.id, `${row.comprobante} · ${date} · ${note}`)
    }
    const adjustment = await postStock(tx, { actorId: actor.id, at: at(date, 20), reference: concept(month.index, 'AJUSTE'),
      itemId: auxiliary[0].id, quantity: 1, kind: 'AJUSTE', direction: 'SALIDA', relatedId: labelOpeningId,
      reason: 'Diferencia de conteo por etiqueta dañada durante el almacenamiento.' })
    await audit('STOCK', 'SHOWCASE_AJUSTAR_STOCK', 'MovimientoStock', adjustment.idMovimientoStock, adjustment.referencia!)
  }
  const draftCode = `${prefix}-BORRADOR`
  const draft = await saveBatch(tx, actor.id, batchInput.parse({ recipeId: Number(recipes.get('DDL')!), targetUnits: 12,
    productionDate: end, observations: 'Planificación pendiente de validación. ' + sourceNote }),
  undefined, { code: draftCode, productionAt: at(end, 21) })
  await audit('PRODUCCION', 'SHOWCASE_CREAR_BORRADOR', 'Produccion', draft.idProduccion, draftCode)
}
