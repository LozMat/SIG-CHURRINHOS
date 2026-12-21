import { Prisma, type PrismaClient } from '@prisma/client'
import { Router, type Request } from 'express'
import { z } from 'zod'
import { DomainError } from '../../domain/errors'
import { operatingDate } from '../../domain/operatingCalendar'
import type { PermissionCode } from '../../domain/security'
import { today } from '../http'
import { transact } from '../prisma'
import { readAudit, writeAudit } from '../security/audit'
import type { Actor, PrismaSecurityService } from '../security/auth'
import {readPolicy} from '../policy'
import { approveBatch, adjustBatch, cancelBatch, finishBatch, getRecipe, preview, reportWaste, saveBatch, startBatch, validateBatch } from './production'
import { getItem, itemInclude, postStock, stockStatus } from './repository'
import { adjustmentInput, batchInput, editItem, finishInput, id, newItem, optionalText, quantity, recipeInput, requiredText, stockMovement } from './validation'

const catalogPermissions: PermissionCode[] = ['STK_ITEMS_VER', 'STK_ITEMS_GESTIONAR', 'STK_MOVIMIENTOS_REGISTRAR',
  'STK_AJUSTES_REGISTRAR', 'STK_TRAZABILIDAD_VER', 'PRD_RECETAS_GESTIONAR', 'PRD_LOTES_GESTIONAR', 'CON_COMPRAS_REGISTRAR', 'CON_VENTAS_REGISTRAR']
const inventoryPermissions: PermissionCode[] = [...catalogPermissions, 'PRD_LOTES_VER','PRD_APROBAR']
const recipePermissions: PermissionCode[] = ['PRD_RECETAS_GESTIONAR', 'PRD_LOTES_GESTIONAR', 'STK_TRAZABILIDAD_VER']
const batchPermissions: PermissionCode[] = [...recipePermissions, 'PRD_LOTES_VER','PRD_APROBAR']
const movementPermissions: PermissionCode[] = ['STK_TRAZABILIDAD_VER', 'STK_MOVIMIENTOS_REGISTRAR', 'STK_AJUSTES_REGISTRAR']
const permits = (actor: Actor, codes: PermissionCode[]) => codes.some((code) => actor.user.effectivePermissions.includes(code))

function lossCost(row:{politica:Prisma.JsonValue;costoBase:Prisma.Decimal|null;mermaProducto:Prisma.Decimal|null;consumos:{itemId:bigint;merma:Prisma.Decimal|null}[]}){
  if(row.mermaProducto&&row.costoBase)return row.costoBase.times(row.mermaProducto).toDecimalPlaces(2).toNumber()
  const loss=row.consumos.find(line=>line.merma?.gt(0))
  const snapshot=row.politica as {costs?:Record<string,string|null>}|null
  const cost=loss&&snapshot?.costs?.[String(loss.itemId)]
  return cost&&loss?.merma?loss.merma.times(cost).toDecimalPlaces(2).toNumber():undefined
}

// Las vistas usan una lectura consistente de los catálogos, saldos e historial autorizado.
async function readStock(db: PrismaClient, actor: Actor) {
  const seeCatalog = permits(actor, catalogPermissions)
  const seeRecipes = permits(actor, recipePermissions)
  const seeHistory = permits(actor, movementPermissions)
  const seeBatches = permits(actor, batchPermissions)
  const {policy}=await readPolicy(db)
  const [items, movements, recipes, batches, units] = await db.$transaction([
    db.itemInventariable.findMany({ where: seeCatalog ? {} : { idItem: { in: [] } }, include: itemInclude, orderBy: { codigo: 'asc' } }),
    db.movimientoStock.findMany({
      where: seeHistory ? {} : seeRecipes ? { idProduccion: { not: null } } : { idMovimientoStock: { in: [] } },
      include: { item: { include: { unidadBase: true } }, usuario: true },
      orderBy: [{ fechaHora: 'desc' }, { idMovimientoStock: 'desc' }],
    }),
    db.receta.findMany({
      where: seeRecipes ? {} : { idReceta: { in: [] } },
      include: { producto: { include: { item: { include: { unidadBase: true } } } }, detalles: { include: { materiaPrima: { include: { unidadBase: true } } } } },
      orderBy: [{ idProducto: 'asc' }, { version: 'desc' }],
    }),
    db.produccion.findMany({
      where: seeBatches ? {} : { idProduccion: { in: [] } },
      include: { producto: { include: { item: {include:{unidadBase:true}} } }, receta: { select: { version: true } }, responsable: true,
        consumos: { include: { item: { select: { nombre: true, unidadBase: { select: { codigo: true } } } } } },
        _count: { select: { movimientos: true } } },
      orderBy: { fechaCreacion: 'desc' },
    }),
    db.unidadMedida.findMany({ where: seeCatalog ? { activa: true } : { idUnidadMedida: { in: [] } }, orderBy: { codigo: 'asc' } }),
  ], { isolationLevel: 'RepeatableRead' })
  return {
    negative:seeCatalog&&policy.negative,approval:seeBatches&&policy.approval,
    inventory: items.map((item) => {
      const currentStock = Number(item.existencia?.stockActual ?? 0)
      const minimumStock = Number(item.stockMinimo)
      return {
        id: Number(item.idItem), code: item.codigo, name: item.nombre, kind: item.tipoItem, unit: item.unidadBase.codigo,
        currentStock, minimumStock, referenceCost: item.costoReferencia?.toNumber() ?? null, salePrice: item.precioVenta?.toNumber() ?? null, active: item.activo,
        status: stockStatus(currentStock, minimumStock), updatedAt: item.existencia?.fechaActualizacion ?? null,
        description: item.descripcion ?? '', habitualSupplier: item.materiaPrima?.proveedorHabitual ?? '',
        perishable: item.materiaPrima?.perecedero ?? false,
        flavor: item.producto?.sabor ?? '', presentation: item.producto?.presentacion ?? '',
        unitWeight: item.producto ? Number(item.producto.pesoUnitario) : null,
      }
    }),
    movements: movements.map((row) => ({
      id: Number(row.idMovimientoStock), itemId: Number(row.idItem), itemCode: row.item.codigo, itemName: row.item.nombre,
      kind: row.tipoMovimiento, direction: row.direccion, quantity: Number(row.cantidad), unitCode: row.item.unidadBase.codigo,
      reason: row.motivo, occurredAt: row.fechaHora, recordedAt: row.registradoEn, userName: row.usuario.nombre, previousBalance: Number(row.saldoAnterior),
      nextBalance: Number(row.saldoPosterior), originType: row.origenTipo, originId: row.origenId === null ? null : Number(row.origenId),
      relatedMovementId: row.idMovimientoRelacionado === null ? null : Number(row.idMovimientoRelacionado), reference: row.referencia,
    })),
    recipes: recipes.map((row) => ({
      id: Number(row.idReceta), productCode:row.producto.item.codigo,productId: Number(row.idProducto), productName: row.producto.item.nombre, version: row.version,
      expectedYield: Number(row.rendimientoEsperado), unitCode: row.producto.item.unidadBase.codigo, active: row.activa,
      validFrom: row.fechaVigenciaDesde, validTo: row.fechaVigenciaHasta,
      details: row.detalles.map((line) => ({ itemId: Number(line.idMateriaPrima), quantity: Number(line.cantidadRequerida), unitCode: line.materiaPrima.unidadBase.codigo })),
    })),
    batches: batches.map((row) => ({
      id: Number(row.idProduccion), code: row.codigoLote, productId: Number(row.idProducto), productName: row.producto.item.nombre,
      recipeId: Number(row.idReceta), recipeVersion: row.receta.version, targetUnits: Number(row.cantidadObjetivo), obtainedUnits: Number(row.cantidadObtenida),
      reasons:permits(actor,['PRD_LOTES_GESTIONAR','STK_AJUSTES_REGISTRAR'])?policy.reasons:undefined,
      lossCost:seeCatalog?lossCost(row):undefined,
      unit:row.producto.item.unidadBase.codigo,approved:!!row.aprobadoPor, revision:row.revision,
      estimate:row.estimacion?.toNumber(),extraordinary:row.extraordinaria,deviation:row.desvio,
      cost:seeCatalog?row.costoBase?.toNumber():undefined,
      productionDate: operatingDate(row.fechaProduccion),
      productWaste: row.mermaProducto === null ? null : { quantity: Number(row.mermaProducto), reason: row.motivoMermaProducto },
      stateName: row.estado, responsible: row.responsable.nombre, createdAt: row.fechaCreacion, finishedAt: row.fechaFinalizacion,
      movementCount: row._count.movimientos, observations: row.observaciones ?? '', rejectionReason: row.razonRechazo,
      consumptions: row.consumos.map((line) => ({ itemId: Number(line.itemId), itemName: line.item.nombre,
        unitCode: line.item.unidadBase.codigo, estimated: Number(line.estimado),
        actual: line.real === null ? null : Number(line.real), waste: line.merma === null ? null : Number(line.merma), reason: line.motivo })),
    })),
    units: units.map((unit) => ({ id: unit.idUnidadMedida, code: unit.codigo, name: unit.nombre, allowsDecimals: unit.permiteDecimal })),
  }
}

/** Las mutaciones y el evento exitoso comparten la transacción. Los rechazos quedan visibles al auditor. */
export function createStockRouter(db: PrismaClient, security: PrismaSecurityService) {
  const router = Router()
  async function change<T>(req: Request, permission: PermissionCode, module: string, action: string, entity: string,
    work: (tx: Prisma.TransactionClient, actor: Actor) => Promise<{ entityId: bigint; data: T; detail?: string; rejected?: boolean }>) {
    const actor = await security.requireActor(req, permission)
    try {
      return await transact(db, async (tx) => {
        const result = await work(tx, actor)
        await writeAudit(tx, { actorId: actor.id, ip: actor.ip, module, action, entity, entityId: result.entityId,
          detail: result.detail, result: result.rejected ? 'RECHAZADO' : 'OK' })
        return result.data
      })
    } catch (error) {
      if (error instanceof DomainError || error instanceof z.ZodError) {
        await writeAudit(db, { actorId: actor.id, ip: actor.ip, module, action, entity, result: 'RECHAZADO',
          detail: error instanceof DomainError ? error.message : 'Datos inválidos.' })
      }
      throw error
    }
  }

  router.get('/', async (req, res) => {
    const actor = await security.requireActor(req, ...inventoryPermissions)
    const data = await readStock(db, actor)
    await readAudit(db, actor, 'STOCK', 'Inventario', 'CONSULTAR_INVENTARIO')
    res.json(data)
  })

  router.post('/items', async (req, res) => res.status(201).json(await change(req, 'STK_ITEMS_GESTIONAR', 'STOCK', 'ALTA_ARTICULO', 'ItemInventariable', async (tx) => {
    const input = newItem.parse(req.body)
    const unit = await tx.unidadMedida.findUnique({ where: { codigo: input.unit } })
    if (!unit?.activa) throw new DomainError('UNIDAD_INVALIDA', 'Seleccioná una unidad activa.')
    if (input.kind === 'PRODUCTO_TERMINADO' && (!['kg','u'].includes(unit.codigo) || !input.unitWeight || !input.flavor || !input.presentation)) {
      throw new DomainError('PRODUCTO_INVALIDO', 'Completá sabor, presentación y peso unitario. Los productos se gestionan en kg o unidades.')
    }
    if (!unit.permiteDecimal && !Number.isInteger(input.minimumStock)) throw new DomainError('MINIMO_INVALIDO', 'El stock mínimo debe ser entero para esta unidad.')
    const row = await tx.itemInventariable.create({ data: {
      codigo: input.code, nombre: input.name, descripcion: input.description, tipoItem: input.kind, idUnidadBase: unit.idUnidadMedida,
      stockMinimo: input.minimumStock, costoReferencia: input.referenceCost, precioVenta: input.salePrice,
      existencia: { create: { stockActual: 0, stockMinimo: input.minimumStock } },
      materiaPrima: input.kind === 'MATERIA_PRIMA' ? { create: { proveedorHabitual: input.habitualSupplier, perecedero: input.perishable } } : undefined,
      producto: input.kind === 'PRODUCTO_TERMINADO' ? { create: { sabor: input.flavor!, presentacion: input.presentation!, pesoUnitario: input.unitWeight! } } : undefined,
    } })
    return { entityId: row.idItem, data: { id: Number(row.idItem) }, detail: row.nombre }
  })))

  router.patch('/items/:id', async (req, res) => res.json(await change(req, 'STK_ITEMS_GESTIONAR', 'STOCK', 'MODIFICAR_ARTICULO', 'ItemInventariable', async (tx) => {
    const itemId = id(req.params.id)
    const previous = await getItem(tx, itemId, false)
    const input = editItem.parse(req.body)
    if (input.minimumStock !== undefined && !previous.unidadBase.permiteDecimal && !Number.isInteger(input.minimumStock)) {
      throw new DomainError('MINIMO_INVALIDO', 'El stock mínimo debe ser entero para esta unidad.')
    }
    if (previous.producto && (input.flavor === '' || input.presentation === '')) {
      throw new DomainError('PRODUCTO_INVALIDO', 'Sabor y presentación son obligatorios.')
    }
    const row = await tx.itemInventariable.update({ where: { idItem: itemId }, data: {
      nombre: input.name, descripcion: input.description, stockMinimo: input.minimumStock, costoReferencia: input.referenceCost, precioVenta: input.salePrice, activo: input.active,
      existencia: input.minimumStock === undefined ? undefined : { upsert: { create: { stockActual: 0, stockMinimo: input.minimumStock }, update: { stockMinimo: input.minimumStock } } },
      materiaPrima: previous.materiaPrima ? { update: { proveedorHabitual: input.habitualSupplier, perecedero: input.perishable } } : undefined,
      producto: previous.producto ? { update: { sabor: input.flavor, presentacion: input.presentation, pesoUnitario: input.unitWeight } } : undefined,
    } })
    return { entityId: itemId, data: { id: Number(itemId) }, detail: `${row.nombre} · ${Object.keys(input).join(', ')}${input.active === undefined ? '' : input.active ? ' · alta lógica' : ' · baja lógica'}` }
  })))

  router.post('/movements', async (req, res) => {
    const isAdjustment = req.body?.kind === 'AJUSTE'
    res.status(201).json(await change(req, isAdjustment ? 'STK_AJUSTES_REGISTRAR' : 'STK_MOVIMIENTOS_REGISTRAR',
      'STOCK', isAdjustment ? 'AJUSTAR_MOVIMIENTO' : 'REGISTRAR_MOVIMIENTO', 'MovimientoStock', async (tx, actor) => {
        const input = stockMovement.parse(req.body)
        const itemId = BigInt(input.itemId)
        if (input.kind === 'STOCK_INICIAL' && await tx.movimientoStock.count({ where: { idItem: itemId } })) {
          throw new DomainError('STOCK_INICIAL_EXISTENTE', 'La carga inicial solo se permite antes del primer movimiento.')
        }
        const relatedId = input.relatedMovementId ? BigInt(input.relatedMovementId) : undefined
        if (isAdjustment) {
          const related = relatedId === undefined ? null : await tx.movimientoStock.findUnique({ where: { idMovimientoStock: relatedId } })
          if (related?.idItem !== itemId || related.tipoMovimiento === 'ANULACION' || related.idProduccion || related.operacionId) {
            throw new DomainError('REFERENCIA_INVALIDA', 'Indicá un movimiento manual del mismo artículo. Corregí lotes, compras y ventas desde su módulo.')
          }
        }
        if (input.occurredAt && input.occurredAt > today()) throw new DomainError('FECHA_INVALIDA', 'La fecha no puede estar en el futuro.')
        let delta: number | Prisma.Decimal = input.quantity
        let direction = input.direction
        if (isAdjustment && input.countedStock !== undefined) {
          const item = await getItem(tx, itemId)
          const counted = new Prisma.Decimal(input.countedStock)
          const difference = counted.minus(item.existencia?.stockActual ?? 0)
          if (difference.isZero()) throw new DomainError('AJUSTE_INNECESARIO', 'El conteo coincide con el saldo actual.')
          delta = difference.abs()
          direction = difference.isPositive() ? 'ENTRADA' : 'SALIDA'
        }
        const row = await postStock(tx, { actorId: actor.id, itemId, kind: input.kind, quantity: delta, reason: input.reason,
          direction, relatedId: isAdjustment ? relatedId : undefined, reference: input.reference,
          at: input.occurredAt && input.occurredAt !== today() ? new Date(`${input.occurredAt}T12:00:00Z`) : undefined })
        return { entityId: row.idMovimientoStock, data: { id: Number(row.idMovimientoStock) }, detail: row.motivo }
      }))
  })

  router.post('/movements/:id/cancel', async (req, res) => res.json(await change(req, 'STK_AJUSTES_REGISTRAR', 'STOCK', 'ANULAR_MOVIMIENTO', 'MovimientoStock', async (tx, actor) => {
    const movementId = id(req.params.id)
    const reason = requiredText(300).parse(req.body?.reason)
    const row = await tx.movimientoStock.findUnique({ where: { idMovimientoStock: movementId }, include: { correcciones: { where: { tipoMovimiento: 'ANULACION' } } } })
    if (!row) throw new DomainError('MOVIMIENTO_INEXISTENTE', 'El movimiento no existe.')
    if (row.correcciones.length || row.tipoMovimiento === 'ANULACION' || row.idProduccion || row.operacionId) {
      throw new DomainError('MOVIMIENTO_NO_ANULABLE', 'El movimiento ya fue anulado o debe revertirse desde su operación de origen.')
    }
    const reverse = await postStock(tx, { actorId: actor.id, itemId: row.idItem, kind: 'ANULACION', direction: row.direccion === 'ENTRADA' ? 'SALIDA' : 'ENTRADA',
      quantity: row.cantidad, reason, relatedId: movementId, permitInactive: true })
    return { entityId: movementId, data: { id: Number(reverse.idMovimientoStock) }, detail: reason }
  })))

  router.post('/recipes', async (req, res) => res.status(201).json(await change(req, 'PRD_RECETAS_GESTIONAR', 'PRODUCCION', 'VERSIONAR_RECETA', 'Receta', async (tx) => {
    const input = recipeInput.parse(req.body)
    const product = await getItem(tx, BigInt(input.productId))
    if (!product.producto) throw new DomainError('PRODUCTO_INVALIDO', 'Seleccioná un producto terminado.')
    if(!product.unidadBase.permiteDecimal&&!Number.isInteger(input.expectedYield))throw new DomainError('RENDIMIENTO_INVALIDO','El rendimiento debe ser entero.')
    if (new Set(input.details.map((line) => line.itemId)).size !== input.details.length) throw new DomainError('INSUMOS_DUPLICADOS', 'Cada materia prima se incluye una sola vez.')
    const details = []
    for (const line of input.details) {
      const item = await getItem(tx, BigInt(line.itemId))
      if (!item.materiaPrima || (!item.unidadBase.permiteDecimal && !Number.isInteger(line.quantity))) {
        throw new DomainError('INSUMO_INVALIDO', `Ingresá una cantidad válida para ${item.nombre}.`)
      }
      details.push({ idMateriaPrima: item.idItem, cantidadRequerida: line.quantity, idUnidadMedida: item.idUnidadBase })
    }
    const now = new Date()
    const previous = await tx.receta.findFirst({ where: { idProducto: product.idItem }, orderBy: { version: 'desc' } })
    await tx.receta.updateMany({ where: { idProducto: product.idItem, activa: true }, data: { activa: false, fechaVigenciaHasta: now } })
    const row = await tx.receta.create({ data: {
      idProducto: product.idItem, version: (previous?.version ?? 0) + 1, rendimientoEsperado: input.expectedYield,
      idUnidadRendimiento: product.idUnidadBase, fechaVigenciaDesde: now, detalles: { createMany: { data: details } },
    } })
    return { entityId: row.idReceta, data: { id: Number(row.idReceta), version: row.version }, detail: `${product.nombre} · v${row.version}` }
  })))

  router.get('/recipes/:id/preview', async (req, res) => {
    await security.requireActor(req, ...recipePermissions)
    const recipe = await getRecipe(db, id(req.params.id))
    res.json(preview(recipe, quantity.parse(Number(req.query.target))))
  })

  router.post('/batches', async (req, res) =>
    res.status(201).json(
      await change(req, 'PRD_LOTES_GESTIONAR', 'PRODUCCION', 'ALTA_LOTE', 'Produccion', async (tx, actor) => {
        const input = batchInput.parse(req.body)
        const row = await saveBatch(tx, actor.id, input)
        let stateName: string = row.estado
        if (input.direct) {
          const result = await validateBatch(tx, row.idProduccion)
          if (result.stateName !== 'CONFIRMADO')
            throw new DomainError('STOCK_INSUFICIENTE', 'Revisá disponibilidad de ' + result.rejectionReason)
          stateName = (await readPolicy(tx)).policy.approval
            ? 'CONFIRMADO'
            : (await startBatch(tx, row.idProduccion)).stateName
        }
        return {
          entityId: row.idProduccion,
          data: { id: Number(row.idProduccion), code: row.codigoLote, stateName },
          detail: row.codigoLote + ' · ' + stateName,
        }
      }),
    ),
  )
  router.patch('/batches/:id', async (req, res) => res.json(await change(req, 'PRD_LOTES_GESTIONAR', 'PRODUCCION', 'MODIFICAR_LOTE', 'Produccion', async (tx, actor) => {
    const row = await saveBatch(tx, actor.id, batchInput.parse(req.body), id(req.params.id))
    return { entityId: row.idProduccion, data: { id: Number(row.idProduccion) }, detail: row.codigoLote }
  })))

  const transitions = {
    approve:{action:'APROBAR_LOTE',permission:'PRD_APROBAR',run:(tx:Prisma.TransactionClient,actor:Actor,batchId:bigint)=>approveBatch(tx,actor.id,batchId)},
    rectify:{action:'RECTIFICAR_LOTE',permission:'STK_AJUSTES_REGISTRAR',run:(tx:Prisma.TransactionClient,actor:Actor,batchId:bigint,body:unknown)=>
      finishBatch(tx,actor.id,batchId,finishInput.parse(body),undefined,true,z.object({revision:z.number().int(),reason:requiredText(300)}).parse(body))},
    validate: { action: 'VALIDAR_LOTE', permission: 'PRD_LOTES_GESTIONAR', run: (tx: Prisma.TransactionClient, _actor: Actor, batchId: bigint) => validateBatch(tx, batchId) },
    start: { action: 'INICIAR_LOTE', permission: 'PRD_LOTES_GESTIONAR', run: (tx: Prisma.TransactionClient, _actor: Actor, batchId: bigint) => startBatch(tx, batchId) },
    waste: { action: 'INFORMAR_MERMA', permission: 'PRD_LOTES_GESTIONAR', run: (tx: Prisma.TransactionClient, _actor: Actor, batchId: bigint, body: unknown) => reportWaste(tx, batchId, z.object({ observations: optionalText(500) }).parse(body).observations) },
    finish: { action: 'FINALIZAR_LOTE', permission: 'PRD_LOTES_GESTIONAR', run: (tx: Prisma.TransactionClient, actor: Actor, batchId: bigint, body: unknown) => finishBatch(tx, actor.id, batchId, finishInput.parse(body),undefined,permits(actor,['PRD_CONSUMOS'])) },
    adjust: { action: 'AJUSTAR_LOTE', permission: 'STK_AJUSTES_REGISTRAR', run: (tx: Prisma.TransactionClient, actor: Actor, batchId: bigint, body: unknown) => adjustBatch(tx, actor.id, batchId, adjustmentInput.parse(body)) },
    cancel: { action: 'ANULAR_LOTE', permission: 'STK_AJUSTES_REGISTRAR', run: (tx: Prisma.TransactionClient, actor: Actor, batchId: bigint, body: unknown) => cancelBatch(tx, actor.id, batchId, z.object({ reason: requiredText(300) }).parse(body).reason) },
  } as const

  for (const [path, transition] of Object.entries(transitions)) {
    router.post(`/batches/:id/${path}`, async (req, res) => res.json(await change(req, transition.permission, 'PRODUCCION', transition.action, 'Produccion', async (tx, actor) => {
      const batchId = id(req.params.id)
      const data = await transition.run(tx, actor, batchId, req.body)
      return { entityId: batchId, data, detail: path === 'validate' ? `BORRADOR → VALIDANDO_STOCK → ${data.stateName}` : data.stateName, rejected: data.stateName === 'RECHAZADO' }
    })))
  }

  return router
}
