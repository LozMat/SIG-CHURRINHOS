import { Prisma, type FrecuenciaEgreso, type TipoOperacionContable } from '@prisma/client'
import { z } from 'zod'
import { CommercialTotal, Discount, EconomicLine, money } from '../../domain/accounting'
import { DomainError } from '../../domain/errors'
import type { PermissionCode } from '../../domain/security'
import { activeCustomer } from '../customers'
import { defaults, type Policy } from '../../domain/policy'
import { readPolicy } from '../policy'
import { isoDate, today } from '../http'
import type { Actor } from '../security/auth'
import { getItem, postStock } from '../stock/repository'
import type { correctionInput, operationInput, paymentInput, reversalInput } from './validation'

type Tx = Prisma.TransactionClient
type OperationInput = z.infer<typeof operationInput>
type PaymentInput = z.infer<typeof paymentInput>

export const operationPermissions = {
  COMPRA: 'CON_COMPRAS_REGISTRAR', VENTA: 'CON_VENTAS_REGISTRAR',
  INGRESO: 'CON_MOVIMIENTOS_REGISTRAR', EGRESO: 'CON_MOVIMIENTOS_REGISTRAR',
} satisfies Record<TipoOperacionContable, PermissionCode>

export const operationInclude = {
  detalles: { orderBy: { id: 'asc' } }, descuento: true, envio: true,
  movimientos: { include: { categoria: true }, orderBy: { id: 'asc' } },
  stock: { orderBy: { idMovimientoStock: 'asc' } },
} as const
type StoredOperation = Prisma.OperacionContableGetPayload<{ include: typeof operationInclude }>
const extraCategories = { COMPRA: 'COMPRA', VENTA: 'VENTA', ENVIO: 'ENVIO' } as const

export const hasPermission = (actor: Actor, permission: PermissionCode) => actor.user.effectivePermissions.includes(permission)
export const discountLimit = (actor: Actor, policy: Policy = defaults) => hasPermission(actor, 'CON_DESCUENTOS_AUTORIZAR') ? policy.authorized
  : hasPermission(actor, 'CON_MOVIMIENTOS_REGISTRAR') ? policy.manager : policy.seller

function ensureDate(value: string, notBefore?: Date) {
  if (value > today() || (notBefore && value < isoDate(notBefore))) {
    throw new DomainError('FECHA_INVALIDA', notBefore ? 'La fecha debe estar entre la fecha de origen y hoy.' : 'La fecha no puede estar en el futuro.')
  }
  return new Date(`${value}T00:00:00Z`)
}

function requireWrite(actor: Actor, type: TipoOperacionContable, owner?: bigint) {
  if (!hasPermission(actor, operationPermissions[type]) ||
      (owner !== undefined && owner !== actor.id && !hasPermission(actor, 'CON_MOVIMIENTOS_VER'))) {
    throw new DomainError('PERMISO_DENEGADO', 'No tenés permiso para modificar esta operación.')
  }
}

function dueDate(date: Date, frequency: FrecuenciaEgreso, anchorDay = date.getUTCDate()) {
  const next = new Date(date)
  if (frequency === 'SEMANAL') {
    next.setUTCDate(next.getUTCDate() + 7)
    return next
  }
  next.setUTCDate(1)
  next.setUTCMonth(next.getUTCMonth() + (frequency === 'ANUAL' ? 12 : 1))
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate()
  next.setUTCDate(Math.min(anchorDay, last))
  return next
}

async function category(tx: Tx, type: 'INGRESO' | 'EGRESO', data: { id: number } | { codigo: string }) {
  const row = await tx.categoriaMovimiento.findUnique({ where: data })
  if (!row?.activa || row.tipo !== type) throw new DomainError('CATEGORIA_INVALIDA', 'La categoría debe estar activa y corresponder al tipo de movimiento.')
  return row.id
}

async function postEconomic(tx: Tx, data: Prisma.MovimientoEconomicoUncheckedCreateInput) {
  if (new Prisma.Decimal(data.importe as string).isZero()) return
  return tx.movimientoEconomico.create({ data })
}

async function getOperation(tx: Tx, id: bigint) {
  const row = await tx.operacionContable.findUnique({ where: { id }, include: operationInclude })
  if (!row) throw new DomainError('OPERACION_INEXISTENTE', 'La operación no existe.')
  return row
}

function isTrade(type: TipoOperacionContable): type is 'COMPRA' | 'VENTA' {
  return type === 'COMPRA' || type === 'VENTA'
}

export function settlement(row: Pick<StoredOperation, 'tipo' | 'anuladaEn' | 'total'> & {
  movimientos: Pick<StoredOperation['movimientos'][number], 'importe' | 'categoria'>[]
}) {
  if (!isTrade(row.tipo)) return money(row.anuladaEn ? 0 : row.total.toFixed(2))
  return row.movimientos.filter((entry) => entry.categoria.codigo === extraCategories[row.tipo as 'COMPRA' | 'VENTA']
    || (row.tipo === 'VENTA' && entry.categoria.codigo === 'ENVIO_COBRADO'))
    .reduce((sum, entry) => sum.plus(entry.importe.toFixed(2)), money())
}

export function operationRow(row: StoredOperation) {
  const settled = settlement(row)
  const methods = new Set(
    row.movimientos.filter((entry) => entry.tipo === 'INGRESO' && entry.importe.gt(0)).map((entry) => entry.medio),
  )
  return {
    settlementMethod: row.tipo === 'VENTA' && methods.size === 1 ? [...methods][0] : undefined,
    id: Number(row.id), revision:row.revision, customerId:row.clienteId, type: row.tipo, date: isoDate(row.fecha), party: row.contraparte, concept: row.concepto,
    reference: row.comprobante, notes: row.observacion, condition: row.condicion, subtotal: Number(row.subtotal),
    total: Number(row.total), paid: settled.toNumber(), pending: row.anuladaEn ? 0 : money(row.total.toFixed(2)).minus(settled).toNumber(),
    cancelledAt: row.anuladaEn, cancellationReason: row.motivoAnulacion, linkedOperationId: row.vinculadaId === null ? null : Number(row.vinculadaId),
    details: row.detalles.map((entry) => ({ itemId: entry.itemId === null ? null : Number(entry.itemId), concept: entry.concepto,
      quantity: Number(entry.cantidad), price: Number(entry.precio), extras: Number(entry.adicionales), subtotal: Number(entry.subtotal) })),
    shipping: row.envio ? { address: row.envio.direccion, charged: Number(row.envio.cobrado), cost: Number(row.envio.costo) } : null,
    discount: row.descuento ? { type: row.descuento.tipo, value: Number(row.descuento.valor), amount: Number(row.descuento.importe) } : null,
    frequency: row.frecuencia, firstDueAt: row.primerVencimiento ? isoDate(row.primerVencimiento) : null, nextDueAt: row.proximoVencimiento ? isoDate(row.proximoVencimiento) : null,
  }
}

// Compra y venta comparten cabecera y detalle. Solo el importe saldado se vuelca a caja.
async function trade(tx: Tx, actor: Actor, input: Extract<OperationInput, { type: 'COMPRA' | 'VENTA' }>, date: Date, historicalStockAt?: Date) {
  const {policy}=await readPolicy(tx)
  if(input.type==='VENTA' && input.customerId && !hasPermission(actor,'CLI_VER'))throw new DomainError('PERMISO_DENEGADO','Necesitás consultar clientes.')
  const customer=input.type==='VENTA'?await activeCustomer(tx,input.customerId,policy.anonymous):null
  const purchase = input.type === 'COMPRA'
  const lines = []
  for (const entry of input.lines) {
    const item = entry.itemId === undefined ? null : await getItem(tx, BigInt(entry.itemId))
    if (!purchase && !item?.producto) throw new DomainError('PRODUCTO_INVALIDO', 'Las ventas requieren productos terminados activos.')
    if (purchase && item && !item.materiaPrima) throw new DomainError('INSUMO_INVALIDO', 'Los ítems inventariables de una compra deben ser materias primas.')
    const concept = entry.concept || item?.nombre
    if (!concept) throw new DomainError('CONCEPTO_REQUERIDO', 'Ingresá un concepto para los servicios y otros gastos de compra.')
    if (!purchase && entry.extras > 0) throw new DomainError('ADICIONAL_INVALIDO', 'Registrá el envío de venta como concepto separado.')
    lines.push({ item, line: entry.total!==undefined?EconomicLine.fromTotal(concept,entry.quantity,entry.total,entry.extras)
      :new EconomicLine(concept, entry.quantity, entry.price!, entry.extras) })
  }
  const shipping = input.type === 'VENTA' ? input.shipping : undefined
  const discount = input.type === 'VENTA' ? input.discount : undefined
  const pricing = new CommercialTotal(lines.map((entry) => entry.line), shipping?.charged,
    discount ? Discount.create(discount.type, discount.value) : undefined, discountLimit(actor,policy))
  if (pricing.subtotal.gte('10000000000000000') || pricing.total.gte('10000000000000000')) {
    throw new DomainError('IMPORTE_INVALIDO', 'El total supera el importe máximo admitido.')
  }
  const paid = input.paid === undefined ? (input.condition === 'CONTADO' ? pricing.total : money()) : money(input.paid)
  if (paid.gt(pricing.total) || (input.condition === 'CONTADO' && !paid.eq(pricing.total))) {
    throw new DomainError('PAGO_INVALIDO', 'El importe aplicado no puede superar el total. Las operaciones de contado deben saldarse por completo.')
  }

  const row = await tx.operacionContable.create({ data: {
    tipo: input.type, fecha: date, actorId: actor.id, clienteId:customer?.id, contraparte: customer?.nombre ?? input.party, concepto: input.concept || (purchase ? 'Compra' : 'Venta'),
    comprobante: input.reference, observacion: input.notes, condicion: input.condition,
    subtotal: pricing.subtotal.toFixed(2), total: pricing.total.toFixed(2),
    detalles: { create: lines.map(({ item, line }) => ({ itemId: item?.idItem, concepto: line.concept,
      cantidad: line.quantity, precio: line.unitPrice, adicionales: line.extras, subtotal: line.subtotal.toFixed(2) })) },
    envio: shipping && { create: { direccion: shipping.address, cobrado: shipping.charged, costo: shipping.cost } },
    descuento: discount && { create: { tipo: discount.type, valor: discount.value, importe: pricing.discountAmount.toFixed(2) } },
  } })

  for (const { item, line } of lines) {
    if (item) await postStock(tx, { actorId: actor.id, itemId: item.idItem, kind: purchase ? 'COMPRA_INGRESO' : 'VENTA_SALIDA',
      quantity: line.quantity, reason: `${row.concepto} #${row.id}`, operationId: row.id, reference: input.reference, at: historicalStockAt })
  }

  if (!paid.isZero()) await addSettlement(tx, row, actor.id, { date: isoDate(date), amount: paid.toNumber(), paymentMethod: input.paymentMethod }, money(shipping?.charged))
  if (shipping?.cost) {
    await postEconomic(tx, { operacionId: row.id, actorId: actor.id, fecha: date, tipo: 'EGRESO', categoriaId: await category(tx, 'EGRESO', { codigo: 'ENVIO' }),
      concepto: `Costo de envío de venta #${row.id}`, importe: shipping.cost, medio: input.paymentMethod })
  }
  return getOperation(tx, row.id)
}

async function addSettlement(tx: Tx, row: { id: bigint; tipo: TipoOperacionContable; concepto: string }, actorId: bigint, input: PaymentInput, shippingRemaining = money()) {
  if (!isTrade(row.tipo)) throw new DomainError('PAGO_INVALIDO', 'Solo las compras y ventas pueden recibir pagos o cobros.')
  const type = row.tipo === 'COMPRA' ? 'EGRESO' : 'INGRESO'
  const payment = money(input.amount)
  const shipping = payment.lt(shippingRemaining) ? payment : shippingRemaining
  const goods = payment.minus(shipping)
  const entry = { operacionId: row.id, actorId, tipo: type, fecha: new Date(input.date), medio: input.paymentMethod } as const
  if (goods.gt(0)) await postEconomic(tx, { ...entry, categoriaId: await category(tx, type, { codigo: extraCategories[row.tipo] }),
    concepto: row.concepto, importe: goods.toFixed(2) })
  if (shipping.gt(0)) await postEconomic(tx, { ...entry, categoriaId: await category(tx, 'INGRESO', { codigo: 'ENVIO_COBRADO' }),
    concepto: `Envío cobrado de venta #${row.id}`, importe: shipping.toFixed(2) })
}

export async function recordPayment(tx: Tx, actor: Actor, id: bigint, input: PaymentInput, fromIncome = false) {
  const row = await getOperation(tx, id)
  if (!fromIncome) requireWrite(actor, row.tipo, row.actorId)
  if (!isTrade(row.tipo) || row.anuladaEn) throw new DomainError('PAGO_INVALIDO', 'La operación no admite nuevos pagos o cobros.')
  ensureDate(input.date, row.fecha)
  const settled = settlement(row)
  const outstanding = money(row.total.toFixed(2)).minus(settled)
  if (outstanding.lt(input.amount)) throw new DomainError('PAGO_INVALIDO', `El saldo pendiente es ${outstanding.toFixed(2)}.`)
  const shipping = money(row.envio?.cobrado.toFixed(2)).minus(settled)
  await addSettlement(tx, row, actor.id, input, shipping.gt(0) ? shipping : money())
  return getOperation(tx, id)
}

// La fecha histórica se recibe del seed interno. Las rutas HTTP usan la hora habitual de confirmación.
export async function recordOperation(tx: Tx, actor: Actor, input: OperationInput, historicalStockAt?: Date) {
  requireWrite(actor, input.type)
  const date = ensureDate(input.date)
  if (input.type === 'COMPRA' || input.type === 'VENTA') return trade(tx, actor, input, date, historicalStockAt)

  const linked = input.linkedOperationId ? await getOperation(tx, BigInt(input.linkedOperationId)) : null
  if (linked?.anuladaEn) throw new DomainError('VINCULO_INVALIDO', 'La operación vinculada está anulada.')
  if (input.type === 'INGRESO' && linked?.tipo === 'VENTA') {
    return recordPayment(tx, actor, linked.id, input, true)
  }
  const frequency = input.type === 'EGRESO' ? input.frequency : undefined
  const firstDue = input.type === 'EGRESO' ? input.firstDueDate : undefined
  if (firstDue && (!frequency || firstDue <= input.date)) {
    throw new DomainError('RECURRENCIA_INVALIDA', 'El primer vencimiento debe ser posterior al egreso y tener una frecuencia.')
  }
  const firstDueAt = firstDue ? new Date(firstDue) : undefined
  const categoryId = await category(tx, input.type, { id: input.categoryId })
  const row = await tx.operacionContable.create({ data: {
    tipo: input.type, actorId: actor.id, fecha: date, concepto: input.concept, comprobante: input.reference,
    observacion: input.notes, subtotal: input.amount, total: input.amount, vinculadaId: linked?.id, frecuencia: frequency,
    primerVencimiento: firstDueAt, proximoVencimiento: firstDueAt ?? (frequency ? dueDate(date, frequency) : undefined),
  } })
  await postEconomic(tx, { operacionId: row.id, actorId: actor.id, fecha: date, tipo: input.type,
    categoriaId: categoryId, concepto: input.concept, importe: input.amount, medio: input.paymentMethod })
  return getOperation(tx, row.id)
}

// La compensación guarda asientos inversos con referencia al original y restaura inventario según la operación.
export async function reverseOperation(tx: Tx, actor: Actor, id: bigint, input: z.infer<typeof reversalInput>, historicalStockAt?: Date) {
  const row = await getOperation(tx, id)
  requireWrite(actor, row.tipo, row.actorId)
  if (row.anuladaEn) throw new DomainError('OPERACION_ANULADA', 'La operación ya está anulada.')
  const latest = row.movimientos.reduce((date, current) => current.fecha > date ? current.fecha : date, row.fecha)
  const date = ensureDate(input.date, latest)
  for (const entry of row.movimientos) {
    await postEconomic(tx, { operacionId: row.id, actorId: actor.id, fecha: date, tipo: entry.tipo, categoriaId: entry.categoriaId,
      concepto: `Anulación · ${entry.concepto}`.slice(0, 200), importe: entry.importe.negated(), medio: entry.medio, compensacionDeId: entry.id })
  }
  if (row.tipo === 'COMPRA' || (row.tipo === 'VENTA' && input.returnStock)) {
    for (const stock of [...row.stock].sort((a,b)=>Number(a.direccion==='ENTRADA')-Number(b.direccion==='ENTRADA'))) {
      await postStock(tx, { actorId: actor.id, itemId: stock.idItem, kind: 'ANULACION', direction: stock.direccion === 'ENTRADA' ? 'SALIDA' : 'ENTRADA',
        quantity: stock.cantidad, reason: input.reason, operationId: row.id, relatedId: stock.idMovimientoStock,
        originType: row.tipo === 'COMPRA' ? 'Compra' : 'Venta', permitInactive: true, at: historicalStockAt })
    }
  }
  await tx.operacionContable.update({ where: { id }, data: { anuladaEn: historicalStockAt ?? new Date(), motivoAnulacion: input.reason, proximoVencimiento: null } })
  return getOperation(tx, id)
}

/** Liquida una ocurrencia del recordatorio y conserva el vínculo con la plantilla original. */
export async function renewExpense(tx: Tx, actor: Actor, id: bigint, input: { date: string; paymentMethod: PaymentInput['paymentMethod']; reference?: string }) {
  const row = await getOperation(tx, id)
  requireWrite(actor, row.tipo, row.actorId)
  if (row.tipo !== 'EGRESO' || row.anuladaEn || !row.frecuencia || !row.proximoVencimiento || !row.movimientos[0]) {
    throw new DomainError('RECURRENCIA_INVALIDA', 'Este egreso no tiene un vencimiento activo.')
  }
  ensureDate(input.date, row.proximoVencimiento)
  const expense = await recordOperation(tx, actor, {
    type: 'EGRESO', ...input, amount: Number(row.total), concept: row.concepto, categoryId: row.movimientos[0].categoriaId,
    linkedOperationId: Number(row.id), notes: `Vencimiento recurrente ${isoDate(row.proximoVencimiento)}`,
  })
  await tx.operacionContable.update({ where: { id }, data: { proximoVencimiento: dueDate(row.proximoVencimiento, row.frecuencia, (row.primerVencimiento ?? row.fecha).getUTCDate()) } })
  return expense
}

export async function correctSale(tx: Tx, actor: Actor, id: bigint, input: z.infer<typeof correctionInput>) {
  const row = await getOperation(tx, id)
  if (
    !hasPermission(actor, 'CON_CORREGIR') ||
    (!hasPermission(actor, 'CON_MOVIMIENTOS_VER') &&
      (row.actorId !== actor.id || !hasPermission(actor, 'CON_VENTAS_REGISTRAR')))
  ) {
    throw new DomainError('PERMISO_DENEGADO', 'Necesitás acceso a la venta y permiso de corrección.')
  }
  if (
    row.tipo !== 'VENTA' ||
    row.anuladaEn ||
    row.revision !== input.revision ||
    input.lines.length !== row.detalles.length
  ) {
    throw new DomainError('REVISION_INVALIDA', 'La venta cambió o ya no se puede corregir. Actualizá el detalle.')
  }
  const lines = input.lines.map((line, index) =>
    EconomicLine.fromTotal(row.detalles[index].concepto, line.quantity, line.total),
  )
  const discount = row.descuento ? Discount.create(row.descuento.tipo, Number(row.descuento.valor)) : undefined
  const pricing = new CommercialTotal(
    lines,
    Number(row.envio?.cobrado ?? 0),
    discount,
    discountLimit(actor, (await readPolicy(tx)).policy),
  )
  const revision = row.revision + 1
  const changes = lines.map((line, index) => ({
    line,
    previous: row.detalles[index],
    delta: row.detalles[index].cantidad.minus(line.quantity),
  }))
  if (
    changes.every(({ delta, previous, line }) => delta.isZero() && previous.subtotal.eq(line.subtotal.toString()))
  )
    throw new DomainError('SIN_CAMBIOS', 'Modificá alguna cantidad o importe.')
  // Acreditar las devoluciones antes de las salidas si un artículo se repite.
  for (const { line, previous, delta } of changes.sort((a, b) => b.delta.cmp(a.delta))) {
    if (!previous.itemId) throw new DomainError('PRODUCTO_INVALIDO', 'Falta el producto de la venta original.')
    if (!delta.isZero())
      await postStock(tx, {
        actorId: actor.id,
        itemId: previous.itemId,
        operationId: id,
        originType: 'Venta',
        relatedId: row.stock.find((m) => m.idItem === previous.itemId)?.idMovimientoStock,
        kind: 'AJUSTE',
        quantity: delta.abs(),
        direction: delta.gt(0) ? 'ENTRADA' : 'SALIDA',
        permitInactive: delta.gt(0),
        reason: input.reason,
      })
    await tx.detalleOperacion.update({
      where: { id: previous.id },
      data: { cantidad: line.quantity, precio: line.unitPrice, subtotal: line.subtotal.toFixed(2) },
    })
  }
  const paid = settlement(row)
  // En crédito se conserva lo efectivamente cobrado, salvo el excedente que se devuelve.
  const target = row.condicion === 'CONTADO' || paid.gt(pricing.total) ? pricing.total : paid
  const delta = target.minus(paid)
  if (!delta.isZero()) {
    if (!input.paymentMethod) throw new DomainError('MEDIO_REQUERIDO', 'Indicá el medio del cobro o devolución.')
    await postEconomic(tx, {
      operacionId: id,
      actorId: actor.id,
      fecha: new Date(today()),
      tipo: 'INGRESO',
      categoriaId: await category(tx, 'INGRESO', { codigo: 'VENTA' }),
      importe: delta.toFixed(2),
      medio: input.paymentMethod,
      concepto: `Corrección de venta #${id} · v${revision}`,
    })
  }
  const updated = await tx.operacionContable.update({
    where: { id, revision: row.revision },
    data: {
      revision,
      subtotal: pricing.subtotal.toFixed(2),
      total: pricing.total.toFixed(2),
      descuento: discount ? { update: { importe: pricing.discountAmount.toFixed(2) } } : undefined,
    },
    include: operationInclude,
  })
  if (!settlement(updated).eq(target))
    throw new DomainError('SALDO_INVALIDO', 'El cobro no coincide con la corrección.')
  const snapshot = (value: StoredOperation) => JSON.parse(JSON.stringify(operationRow(value)))
  await tx.correccionVenta.create({
    data: {
      operacionId: id,
      revision,
      actorId: actor.id,
      motivo: input.reason,
      antes: snapshot(row),
      despues: snapshot(updated),
    },
  })
  return updated
}
