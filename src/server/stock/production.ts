import { operatingDate } from '../../domain/operatingCalendar'
import { Prisma } from '@prisma/client'
import {readPolicy} from '../policy'
import {yieldEstimate,exceeds} from '../../domain/yield'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { ProductionBatch, RecipeDetail, RecipeVersion, type ProductionStateName } from '../../domain/stock'
import { DomainError } from '../../domain/errors'
import { getItem, postStock } from './repository'
import type { adjustmentInput, batchInput, finishInput } from './validation'

type Tx = Prisma.TransactionClient
const recipeInclude = { detalles: { include: { materiaPrima: { include: { unidadBase: true, existencia: true } } } }, producto: { include: { item: { include: { unidadBase: true } } } } } as const
const batchInclude = { receta: { include: recipeInclude }, movimientos: { orderBy: { idMovimientoStock: 'desc' } }, consumos: true } as const
type StoredRecipe = Prisma.RecetaGetPayload<{ include: typeof recipeInclude }>
type StoredBatch = Prisma.ProduccionGetPayload<{ include: typeof batchInclude }>

export async function getRecipe(tx: Tx, idReceta: bigint, current = false) {
  const recipe = await tx.receta.findUnique({ where: { idReceta }, include: recipeInclude })
  if (!recipe) throw new DomainError('RECETA_INEXISTENTE', 'La receta no existe.')
  if (current && (!recipe.activa || !recipe.producto.item.activo)) {
    throw new DomainError('RECETA_INACTIVA', 'Seleccioná una receta vigente para un producto activo.')
  }
  return recipe
}

export function preview(recipe: StoredRecipe, target: number) {
  const model = new RecipeVersion(Number(recipe.idReceta), Number(recipe.idProducto), recipe.version,
    Number(recipe.rendimientoEsperado), recipe.producto.item.unidadBase.codigo, recipe.fechaVigenciaDesde, recipe.fechaVigenciaHasta, recipe.activa,
    recipe.detalles.map((line) => new RecipeDetail(Number(line.idMateriaPrima), Number(line.cantidadRequerida), line.materiaPrima.unidadBase.codigo)))
  const requirements = model.calculateFor(target)
  return requirements.map((requirement, index) => {
    const item = recipe.detalles[index].materiaPrima
    const requiredQuantity = item.unidadBase.permiteDecimal ? requirement.quantity : recipe.detalles[index].cantidadRequerida.times(target).div(recipe.rendimientoEsperado).ceil().toNumber()
    const currentStock = Number(item.existencia?.stockActual ?? 0)
    return {
      itemId: requirement.itemId, itemCode: item.codigo, itemName: item.nombre,
      requiredQuantity, currentStock, unitCode: requirement.unitCode, available: item.activo && currentStock >= requiredQuantity,
    }
  })
}

async function getBatch(tx: Tx, idProduccion: bigint) {
  const row = await tx.produccion.findUnique({ where: { idProduccion }, include: batchInclude })
  if (!row) throw new DomainError('LOTE_INEXISTENTE', 'El lote no existe.')
  const model = new ProductionBatch(Number(row.idProduccion), row.codigoLote, Number(row.idProducto), Number(row.idReceta),
    Number(row.cantidadObjetivo), Number(row.cantidadObtenida), Number(row.idUsuarioResponsable),
    row.fechaCreacion, row.fechaFinalizacion, row.estado, row.movimientos.map((movement) => Number(movement.idMovimientoStock)), row.observaciones ?? '')
  return { row, model }
}

function requireState(batch: StoredBatch, ...allowed: ProductionStateName[]) {
  if (!allowed.includes(batch.estado)) throw new DomainError('ESTADO_INVALIDO', `El lote está en estado ${batch.estado}.`)
}

export async function saveBatch(tx: Tx, actorId: bigint, input: z.infer<typeof batchInput>, batchId?: bigint,
  historical?: { code: string; productionAt: Date }) {
  const recipe = await getRecipe(tx, BigInt(input.recipeId), true)
  if (input.targetPieces !== undefined && (recipe.producto.item.unidadBase.codigo !== 'kg' ||
    !recipe.producto.pesoUnitario.times(input.targetPieces).eq(input.targetUnits))) {
    throw new DomainError('OBJETIVO_INVALIDO', 'El peso unitario no coincide con el objetivo. Actualizá los datos del producto.')
  }
  if(!recipe.producto.item.unidadBase.permiteDecimal&&!Number.isInteger(input.targetUnits)) throw new DomainError('OBJETIVO_INVALIDO','Ingresá una cantidad entera de unidades.')
  const data = { fechaProduccion: input.productionDate ? new Date(`${input.productionDate}T12:00:00Z`) : undefined, idReceta: recipe.idReceta, idProducto: recipe.idProducto, cantidadObjetivo: input.targetUnits, observaciones: input.observations ?? '' }
  if (batchId !== undefined) {
    const { row, model } = await getBatch(tx, batchId)
    requireState(row, 'BORRADOR', 'RECHAZADO')
    if (row.estado === 'RECHAZADO') model.transitionTo('BORRADOR')
    return tx.produccion.update({ where: { idProduccion: batchId }, data: { ...data, estado: model.stateName, razonRechazo: null } })
  }
  const now = new Date()
  return tx.produccion.create({ data: {
    ...data, codigoLote: historical?.code ?? `LOT-${operatingDate(now).slice(0, 4)}-${randomUUID().slice(0, 8).toUpperCase()}`,
    idUsuarioResponsable: actorId, cantidadObtenida: 0,
    fechaProduccion: historical?.productionAt ?? data.fechaProduccion ?? now, estado: 'BORRADOR',
  } })
}

export async function validateBatch(tx: Tx, batchId: bigint) {
  const { row, model } = await getBatch(tx, batchId)
  requireState(row, 'BORRADOR')
  model.transitionTo('VALIDANDO_STOCK')
  if (!row.receta.activa || !row.receta.producto.item.activo) {
    model.transitionTo('RECHAZADO')
    const rejectionReason = 'Corregí el borrador con una receta vigente y un producto activo antes de validar.'
    await tx.produccion.update({ where: { idProduccion: batchId }, data: { estado: model.stateName, razonRechazo: rejectionReason } })
    return { stateName: model.stateName, missing: [], rejectionReason }
  }
  const requirements = preview(row.receta, model.targetUnits)
  const {policy}=await readPolicy(tx)
  const missing = requirements.filter((line,i) => !row.receta.detalles[i].materiaPrima.activo||(!line.available&&!policy.negative))
  model.transitionTo(missing.length > 0 ? 'RECHAZADO' : 'CONFIRMADO')
  const razonRechazo = missing.length > 0 ? missing.map((line) => line.itemName).join(', ').slice(0, 500) : null
  await tx.produccion.update({ where: { idProduccion: batchId }, data: { estado: model.stateName, razonRechazo } })
  if (!missing.length) {
    await tx.consumoProduccion.createMany({ data: requirements.map((line) => ({
      produccionId: batchId, itemId: BigInt(line.itemId), estimado: line.requiredQuantity,
    })) })
  }
  return { stateName: model.stateName, missing, rejectionReason: razonRechazo }
}

export async function startBatch(tx: Tx, batchId: bigint) {
  const { row, model } = await getBatch(tx, batchId)
  const { policy } = await readPolicy(tx)
  if (policy.approval && !row.aprobadoPor)
    throw new DomainError('APROBACION_PENDIENTE', 'La producción requiere aprobación previa.')
  await getRecipe(tx, row.idReceta, true)
  model.transitionTo('EN_PRODUCCION')
  const missing = preview(row.receta, model.targetUnits).filter(
    (line, i) => !row.receta.detalles[i].materiaPrima.activo || (!line.available && !policy.negative),
  )
  if (missing.length)
    throw new DomainError(
      'STOCK_INSUFICIENTE',
      `Volvió a faltar stock de ${missing.map((line) => line.itemName).join(', ')}.`,
    )
  await tx.produccion.update({
    where: { idProduccion: batchId },
    data: {
      estado: model.stateName,
      politica: {
        negative: policy.negative,
        costs: Object.fromEntries(
          row.receta.detalles.map((d) => [
            String(d.idMateriaPrima),
            d.materiaPrima.costoReferencia?.toString() ?? null,
          ]),
        ),
        waste: policy.recipes[String(row.idReceta)] ?? policy.waste,
        deviation: policy.deviation,
      },
      costoBase: row.receta.producto.item.costoReferencia,
    },
  })
  return { stateName: model.stateName }
}

export async function approveBatch(tx: Tx, actorId: bigint, batchId: bigint) {
  const { row } = await getBatch(tx, batchId)
  requireState(row, 'CONFIRMADO')
  if (!(await readPolicy(tx)).policy.approval || row.aprobadoPor)
    throw new DomainError('ESTADO_INVALIDO', 'El lote no requiere aprobación.')
  await tx.produccion.update({ where: { idProduccion: batchId }, data: { aprobadoPor: actorId } })
  return { stateName: row.estado }
}

// Durante el cierre la merma de insumos se resta del consumo útil y se registra como salida separada.
export async function finishBatch(
  tx: Tx,
  actorId: bigint,
  batchId: bigint,
  input: z.infer<typeof finishInput>,
  historicalAt?: Date,
  mayAdjust = true,
  correction?: { revision: number; reason: string },
) {
  const { row, model } = await getBatch(tx, batchId)
  if (correction) {
    requireState(row, 'FINALIZADO', 'AJUSTADO')
    if (row.revision !== correction.revision || input.abort)
      throw new DomainError('REVISION_INVALIDA', 'Actualizá el lote antes de rectificar.')
    await tx.revisionProduccion.create({
      data: {
        loteId: batchId,
        revision: row.revision,
        actorId,
        motivo: correction.reason,
        antes: JSON.parse(JSON.stringify(row, (_, v) => (typeof v === 'bigint' ? String(v) : v))),
      },
    })
  } else requireState(row, 'EN_PRODUCCION', 'CON_MERMA')
  const policy = z
    .object({ negative: z.boolean(), waste: z.number().nullable(), deviation: z.number().nullable() })
    .parse(row.politica ?? { negative: false, waste: null, deviation: null })
  if (input.abort && !mayAdjust)
    throw new DomainError('PERMISO_DENEGADO', 'Necesitás permiso de consumos para cancelar un lote iniciado.')
  if (
    input.productWaste &&
    !row.receta.producto.item.unidadBase.permiteDecimal &&
    !Number.isInteger(input.productWaste.quantity)
  )
    throw new DomainError('MERMA_INVALIDA', 'La merma de producto debe ser entera.')
  if (
    input.abort &&
    (input.obtainedUnits !== 0 || !input.consumptions || input.consumptions.length !== row.consumos.length)
  )
    throw new DomainError('CANCELACION_INVALIDA', 'Indicá lo consumido y no recuperado por cada insumo.')
  const at = historicalAt ?? new Date()
  const provided = new Map(input.consumptions?.map((line) => [BigInt(line.itemId), line]))
  if (
    provided.size !== (input.consumptions?.length ?? 0) ||
    [...provided.keys()].some((key) => !row.consumos.some((line) => line.itemId === key))
  ) {
    throw new DomainError('CONSUMOS_INVALIDOS', 'Solo ingresá una línea por cada insumo de la receta.')
  }
  if (row.consumos.length === 0)
    throw new DomainError('CONSUMOS_INVALIDOS', 'El lote no tiene consumos validados.')
  let hasWaste = Boolean(input.productWaste)
  const ids: number[] = []
  const consumptions = row.consumos.map((line) => {
    const values = provided.get(line.itemId)
    return {
      line,
      actual: new Prisma.Decimal(values?.actual ?? line.estimado),
      waste: new Prisma.Decimal(values?.waste ?? 0),
      reason: values?.reason,
    }
  })
  if (!mayAdjust && consumptions.some((c) => !c.actual.eq(c.line.estimado)))
    throw new DomainError('PERMISO_DENEGADO', 'Necesitás permiso para ajustar consumos.')
  if (consumptions.filter((c) => c.waste.gt(0)).length + Number(!!input.productWaste) > 1)
    throw new DomainError('MERMA_INVALIDA', 'Declará únicamente una merma por lote.')
  const outcome = yieldEstimate(
    Number(row.cantidadObjetivo),
    input.productWaste?.quantity ?? 0,
    consumptions.map((c) => ({
      estimated: Number(c.line.estimado),
      actual: Number(c.actual),
      waste: Number(c.waste),
      fractional: row.receta.detalles.find((d) => d.idMateriaPrima === c.line.itemId)!.materiaPrima.unidadBase
        .permiteDecimal,
    })),
    row.receta.producto.item.unidadBase.permiteDecimal,
  )
  if (!input.abort && !consumptions.some(({ actual }) => actual.gt(0))) {
    throw new DomainError('CONSUMO_REQUERIDO', 'Registrá al menos un insumo con consumo real positivo.')
  }
  for (const { line, actual, waste, reason } of consumptions) {
    const material = row.receta.detalles.find((d) => d.idMateriaPrima === line.itemId)!.materiaPrima
    if (!material.unidadBase.permiteDecimal && (!actual.isInteger() || !waste.isInteger()))
      throw new DomainError('CONSUMO_INVALIDO', 'Usá cantidades enteras para ' + material.nombre)
    if (waste.gt(actual)) {
      throw new DomainError('CONSUMO_INVALIDO', 'La merma no puede superar el consumo total.')
    }
    const context = {
      // El lote conserva sus tolerancias. postStock controla la política vigente en cada salida.
      itemId: line.itemId,
      actorId,
      productionId: batchId,
      at,
      permitInactive: true,
    }
    if (correction) {
      const history = row.movimientos.filter((m) => m.idItem === line.itemId)
      const net = history.reduce(
        (sum, m) => (m.direccion === 'SALIDA' ? sum.plus(m.cantidad) : sum.minus(m.cantidad)),
        new Prisma.Decimal(0),
      )
      const delta = actual.minus(net)
      if (!delta.isZero())
        await postStock(tx, {
          ...context,
          kind: 'AJUSTE',
          direction: delta.gt(0) ? 'SALIDA' : 'ENTRADA',
          quantity: delta.abs(),
          relatedId: history[0]?.idMovimientoStock,
          reason: correction.reason,
        })
    }
    const useful = actual.minus(waste)
    if (!correction && useful.gt(0)) {
      const movement = await postStock(tx, {
        ...context,
        kind: 'PRODUCCION_CONSUMO',
        quantity: useful,
        reason: `Consumo ${row.codigoLote}${reason ? ` · ${reason.slice(0, 230)}` : ''}`,
      })
      ids.push(Number(movement.idMovimientoStock))
    }
    if (!correction && waste.gt(0)) {
      hasWaste = true
      const movement = await postStock(tx, {
        ...context,
        kind: 'MERMA',
        quantity: waste,
        reason: reason || `Merma ${row.codigoLote}`,
      })
      ids.push(Number(movement.idMovimientoStock))
    }
    await tx.consumoProduccion.update({
      where: { produccionId_itemId: { produccionId: batchId, itemId: line.itemId } },
      data: { real: actual, merma: waste, motivo: reason || null },
    })
  }
  if (hasWaste && model.stateName === 'EN_PRODUCCION') model.transitionTo('CON_MERMA')
  if (correction) {
    const delta = new Prisma.Decimal(input.obtainedUnits).minus(row.cantidadObtenida)
    if (!delta.isZero())
      await postStock(tx, {
        actorId,
        productionId: batchId,
        itemId: row.idProducto,
        kind: 'AJUSTE',
        direction: delta.gt(0) ? 'ENTRADA' : 'SALIDA',
        quantity: delta.abs(),
        reason: correction.reason,
        permitInactive: true,
        relatedId: row.movimientos.find((m) => m.idItem === row.idProducto)?.idMovimientoStock,
      })
    model.transitionTo('AJUSTADO')
  } else if (input.obtainedUnits > 0) {
    const output = await postStock(tx, {
      actorId,
      itemId: row.idProducto,
      kind: 'PRODUCCION_INGRESO',
      quantity: input.obtainedUnits,
      reason: `Ingreso producto terminado ${row.codigoLote}`,
      productionId: batchId,
      at,
      permitInactive: true,
    })
    ids.push(Number(output.idMovimientoStock))
  }
  if (!correction) model.finish(input.obtainedUnits, ids, at)
  const notes = input.observations ?? row.observaciones ?? ''
  const observations = input.totalLossReason
    ? `Pérdida total: ${input.totalLossReason}${notes ? ` · ${notes}` : ''}`.slice(0, 500)
    : notes
  await tx.produccion.update({
    where: { idProduccion: batchId },
    data: {
      estado: input.abort ? 'ANULADO' : model.stateName,
      cantidadObtenida: input.obtainedUnits,
      fechaFinalizacion: correction ? row.fechaFinalizacion : at,
      revision: { increment: 1 },
      estimacion: outcome.estimate,
      extraordinaria: exceeds(outcome.loss, outcome.base, policy.waste),
      desvio:
        !input.abort &&
        exceeds(
          new Prisma.Decimal(input.obtainedUnits).minus(outcome.estimate).toNumber(),
          outcome.estimate,
          policy.deviation,
        ),
      observaciones: observations,
      mermaProducto: input.productWaste?.quantity ?? null,
      motivoMermaProducto: input.productWaste?.reason ?? null,
    },
  })
  return { stateName: input.abort ? 'ANULADO' : model.stateName, code: row.codigoLote, movementIds: ids }
}

export async function adjustBatch(tx: Tx, actorId: bigint, batchId: bigint, input: z.infer<typeof adjustmentInput>) {
  const { row, model } = await getBatch(tx, batchId)
  model.transitionTo('AJUSTADO')
  const original = row.movimientos.find((movement) => movement.idMovimientoStock === BigInt(input.movementId))
  if (!original) throw new DomainError('MOVIMIENTO_INEXISTENTE', 'El movimiento indicado no pertenece al lote.')
  await postStock(tx, {
    actorId, productionId: batchId, itemId: original.idItem, kind: 'AJUSTE', quantity: input.quantity,
    direction: input.direction, reason: input.reason, relatedId: original.idMovimientoStock, originType: 'Produccion', permitInactive: true,
  })
  const delta = input.direction === 'ENTRADA' ? input.quantity : -input.quantity
  const adjustedOutput = original.idItem === row.idProducto ? row.cantidadObtenida.plus(delta) : row.cantidadObtenida
  if (adjustedOutput.isNegative()) throw new DomainError('AJUSTE_INVALIDO', 'La corrección dejaría una producción neta negativa.')
  await tx.produccion.update({ where: { idProduccion: batchId }, data: { estado: model.stateName, revision:{increment:1}, cantidadObtenida: adjustedOutput } })
  return { stateName: model.stateName }
}

export async function cancelBatch(tx: Tx, actorId: bigint, batchId: bigint, reason: string) {
  const { row, model } = await getBatch(tx, batchId)
  model.transitionTo('ANULADO')
  const net = new Map<bigint, Prisma.Decimal>()
  for (const movement of row.movimientos) {
    const signed = movement.direccion === 'ENTRADA' ? movement.cantidad : movement.cantidad.negated()
    net.set(movement.idItem, (net.get(movement.idItem) ?? new Prisma.Decimal(0)).plus(signed))
  }
  // Primero se comprueba el efecto neto. Después se compensan los movimientos originales
  // en un orden que nunca deja un saldo intermedio negativo.
  if(!(await readPolicy(tx)).policy.negative) for (const [itemId, total] of net) {
    const item = await getItem(tx, itemId, false)
    if ((item.existencia?.stockActual ?? new Prisma.Decimal(0)).lt(total)) {
      throw new DomainError('REVERSA_INVALIDA', `La anulación dejaría stock negativo de ${item.nombre}.`)
    }
  }
  const ordered = [...row.movimientos].sort((a, b) => Number(a.direccion === 'ENTRADA') - Number(b.direccion === 'ENTRADA'))
  for (const movement of ordered) {
    await postStock(tx, {
      kind: 'ANULACION', actorId, itemId: movement.idItem, productionId: batchId, relatedId: movement.idMovimientoStock,
      direction: movement.direccion === 'ENTRADA' ? 'SALIDA' : 'ENTRADA', quantity: movement.cantidad,
      reason, originType: 'Produccion', permitInactive: true,
    })
  }
  await tx.produccion.update({ where: { idProduccion: batchId }, data: { estado: model.stateName } })
  return { stateName: model.stateName }
}

export async function reportWaste(tx: Tx, batchId: bigint, observations?: string) {
  const { row, model } = await getBatch(tx, batchId)
  model.transitionTo('CON_MERMA')
  await tx.produccion.update({ where: { idProduccion: batchId }, data: { estado: model.stateName, observaciones: observations ?? row.observaciones } })
  return { stateName: model.stateName }
}
