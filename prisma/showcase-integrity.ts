import { Prisma } from '@prisma/client'
import { operationInclude } from '../src/server/accounting/operations'
import { isoDate, today } from '../src/server/http'
import type { ShowcasePlan } from './showcase-plan'

type Tx = Prisma.TransactionClient

function requireIntegrity(condition: unknown, explanation: string): asserts condition {
  if (!condition) throw new Error(`Inconsistencia de demostración: ${explanation}`)
}

export async function verifyShowcase(tx: Tx, plan: ShowcasePlan) {
  const { prefix, months } = plan
  const references = { startsWith: prefix + '-' }
  const operations = await tx.operacionContable.findMany({ where: { comprobante: references }, include: operationInclude })
  const lots = await tx.produccion.findMany({ where: { codigoLote: references }, include: {
    consumos: true, movimientos: true, receta: { include: { detalles: true } },
  } })
  const movements = await tx.movimientoStock.findMany({
    where: { OR: [{ referencia: references }, { produccion: { codigoLote: references } }, { operacion: { comprobante: references } }] },
    orderBy: [{ fechaHora: 'asc' }, { idMovimientoStock: 'asc' }],
  })
  const events = await tx.eventoAuditoria.findMany({ where: { detalle: { startsWith: prefix }, accion: { startsWith: 'SHOWCASE_' } } })
  const configuration = await tx.configuracionContable.findUnique({ where: { id: 1 } })
  const auditCount = (action: string, entityId: bigint) =>
    events.filter((row) => row.accion === action && row.idEntidadAfectada === entityId).length
  const balanceIds = events.flatMap((event) => event.accion === 'SHOWCASE_GENERAR_BALANCE' && event.idEntidadAfectada ? [event.idEntidadAfectada] : [])
  const balances = await tx.balanceMensual.findMany({
    where: { id: { in: balanceIds } }, orderBy: { periodo: 'asc' },
    include: { detalles: { include: { movimiento: true } } },
  })
  requireIntegrity(balances.length === months.length && balanceIds.length === balances.length, 'faltan balances o hay registros repetidos.')
  requireIntegrity(new Set(operations.map(({ comprobante }) => comprobante)).size === operations.length, 'se repiten comprobantes.')
  const entries = operations.flatMap((row) => row.movimientos)
  const purchases = operations.filter((row) => row.tipo === 'COMPRA' && !row.anuladaEn)
  const sales = operations.filter((row) => row.tipo === 'VENTA' && !row.anuladaEn)
  const finished = lots.filter((row) => row.estado === 'FINALIZADO')
  const balancePeriods = new Map(balances.map((row) => [row.periodo, row]))
  let accumulated = configuration?.patrimonio ?? new Prisma.Decimal(0)
  const periods = months.map((month) => {
    const count = (dates: string[]) => dates.filter((date) => date.startsWith(month.period)).length
    const bought = count(purchases.map((row) => isoDate(row.fecha)))
    const sold = count(sales.map((row) => isoDate(row.fecha)))
    const produced = count(finished.map((row) => today(row.fechaProduccion)))
    requireIntegrity(bought >= month.lots && sold === month.lots && produced === month.lots, `volumen de ${month.period} incorrecto.`)
    const balance = balancePeriods.get(month.period)
    requireIntegrity(balance, `falta el balance de ${month.period}.`)
    const included = new Set(balance.detalles.map((detail) => detail.movimientoId))
    requireIntegrity(entries.every((row) => !isoDate(row.fecha).startsWith(month.period) || included.has(row.id)),
      `el balance de ${month.period} omite movimientos del conjunto.`)
    const totals = { INGRESO: new Prisma.Decimal(0), EGRESO: new Prisma.Decimal(0) }
    for (const { movimiento } of balance.detalles) {
      requireIntegrity(isoDate(movimiento.fecha).startsWith(month.period), `el balance de ${month.period} incluye movimientos de otro período.`)
      totals[movimiento.tipo] = totals[movimiento.tipo].plus(movimiento.importe)
    }
    requireIntegrity(balance.ingresos.eq(totals.INGRESO) && balance.egresos.eq(totals.EGRESO)
      && balance.resultado.eq(totals.INGRESO.minus(totals.EGRESO)), `el balance de ${month.period} no concilia con su detalle.`)
    accumulated = accumulated.plus(balance.resultado)
    return { período: month.period, compras: bought, ventas: sold, lotes: produced, balance: `v${balance.version}`,
      ingresos: balance.ingresos.toFixed(2), egresos: balance.egresos.toFixed(2), resultado: balance.resultado.toFixed(2),
      saldo: accumulated.toFixed(2) }
  })

  let partialPurchases = 0
  let partialSales = 0
  for (const operation of operations) {
    const { comprobante, tipo, fecha, stock, detalles, movimientos: cash, anuladaEn, id } = operation
    const cancellationCount = cash.filter((row) => row.compensacionDeId !== null).length
    const originals = cash.filter((row) => row.compensacionDeId === null)
    const auditedCreation = auditCount(`SHOWCASE_REGISTRAR_${tipo}`, id) + auditCount('SHOWCASE_RENOVAR_EGRESO', id)
    requireIntegrity(auditedCreation === 1, `alta sin auditoría unívoca en ${comprobante}.`)
    requireIntegrity(cash.every((row) => row.fecha >= fecha) && cancellationCount === (anuladaEn ? originals.length : 0),
      `compensaciones o fechas de caja incorrectas en ${comprobante}.`)
    if (anuladaEn) {
      requireIntegrity(auditCount('SHOWCASE_ANULAR_OPERACION', id) === 1, `falta auditoría de anulación de ${comprobante}.`)
      requireIntegrity(originals.every((entry) => cash.some((other) => other.compensacionDeId === entry.id
        && other.fecha >= entry.fecha && other.tipo === entry.tipo && other.categoriaId === entry.categoriaId
        && other.importe.eq(entry.importe.negated()))), `la compensación de ${comprobante} no concilia.`)
    }
    if (tipo !== 'COMPRA' && tipo !== 'VENTA') {
      requireIntegrity(originals.length === 1 && originals[0].importe.eq(operation.total) && originals[0].tipo === tipo
        && stock.length === 0, `el movimiento de caja de ${comprobante} no concilia.`)
      continue
    }
    const settled = originals.filter((row) => row.categoria.codigo === tipo || (tipo === 'VENTA' && row.categoria.codigo === 'ENVIO_COBRADO'))
    const initialSettlements = settled.length - auditCount('SHOWCASE_PAGO_COBRO', id)
    const paid = settled.reduce((total, row) => total.plus(row.importe), new Prisma.Decimal(0))
    const shippingReceipts = settled.filter((row) => row.categoria.codigo === 'ENVIO_COBRADO')
    // Un cobro puede producir dos asientos cuando termina de cubrir el envío y empieza a cubrir los productos.
    const split = settled.some((shipping, index) => {
      const sale = settled[index - 1]
      return shipping.categoria.codigo === 'ENVIO_COBRADO' && sale?.categoria.codigo === 'VENTA'
        && sale.fecha.getTime() === shipping.fecha.getTime() && sale.medio === shipping.medio
    })
    requireIntegrity(paid.lte(operation.total) && initialSettlements >= 0 && initialSettlements <= (split ? 2 : 1)
      && shippingReceipts.reduce((sum, row) => sum.plus(row.importe), new Prisma.Decimal(0)).lte(operation.envio?.cobrado ?? 0)
      && (operation.condicion !== 'CONTADO' || (initialSettlements === (split ? 2 : 1) && paid.eq(operation.total))),
    `pago o cobro duplicado, excedido o faltante en ${comprobante}.`)
    if (!anuladaEn && paid.gt(0) && paid.lt(operation.total)) {
      if (tipo === 'COMPRA') partialPurchases += 1
      else partialSales += 1
    }
    const shipping = originals.filter((row) => row.categoria.codigo === 'ENVIO')
    if (operation.envio?.costo.gt(0)) {
      requireIntegrity(shipping.length === 1 && shipping[0].importe.eq(operation.envio.costo), `costo de envío incorrecto en ${comprobante}.`)
    } else requireIntegrity(shipping.length === 0, `hay un costo de envío sin respaldo en ${comprobante}.`)
    requireIntegrity(settled.length + shipping.length === originals.length, `caja sin categoría de origen en ${comprobante}.`)
    const originalStock = stock.filter((row) => row.tipoMovimiento !== 'ANULACION')
    const stockLines = detalles.filter((row) => row.itemId !== null)
    requireIntegrity(stockLines.length === originalStock.length
      && stockLines.every((line) => originalStock.some((row) => line.itemId === row.idItem && line.cantidad.eq(row.cantidad)
        && row.tipoMovimiento === (tipo === 'COMPRA' ? 'COMPRA_INGRESO' : 'VENTA_SALIDA') && today(row.fechaHora) === isoDate(fecha))),
    `los movimientos de stock de ${comprobante} no concilian con sus ítems.`)
    requireIntegrity(stock.length === originalStock.length * (anuladaEn ? 2 : 1)
      && (!anuladaEn || originalStock.every((row) => stock.some((other) => other.idMovimientoRelacionado === row.idMovimientoStock
        && other.direccion !== row.direccion && other.cantidad.eq(row.cantidad) && other.fechaHora >= row.fechaHora))),
    `la reversa de stock de ${comprobante} no concilia.`)
  }
  requireIntegrity(partialPurchases > 0 && partialSales > 0, 'faltan compras o ventas con pagos parciales.')

  for (const lot of finished) {
    const { receta, codigoLote, fechaProduccion, fechaCreacion, fechaFinalizacion, consumos, movimientos } = lot
    requireIntegrity(auditCount('SHOWCASE_FINALIZAR_LOTE', lot.idProduccion) === 1 && fechaFinalizacion
      && fechaProduccion <= fechaFinalizacion && fechaFinalizacion <= fechaCreacion && fechaProduccion >= receta.fechaVigenciaDesde
      && (!receta.fechaVigenciaHasta || fechaProduccion <= receta.fechaVigenciaHasta) && lot.idProducto === receta.idProducto,
    `fechas, receta o auditoría inválidas en ${codigoLote}.`)
    requireIntegrity(consumos.length === receta.detalles.length && receta.detalles.every((line) => consumos.some((row) => row.itemId === line.idMateriaPrima)),
      `faltan consumos de la versión ${receta.version} de ${codigoLote}.`)
    for (const line of consumos) {
      const consumed = movimientos.filter((row) => row.idItem === line.itemId && row.tipoMovimiento === 'PRODUCCION_CONSUMO')
      const waste = movimientos.filter((row) => row.idItem === line.itemId && row.tipoMovimiento === 'MERMA')
      const useful = consumed.reduce((sum, row) => sum.plus(row.cantidad), new Prisma.Decimal(0))
      requireIntegrity(line.real && line.estimado.eq(line.real) && line.merma
        && waste.reduce((sum, row) => sum.plus(row.cantidad), useful).eq(line.real)
        && waste.reduce((sum, row) => sum.plus(row.cantidad), new Prisma.Decimal(0)).eq(line.merma)
        && (line.merma.isZero() || line.motivo), `el consumo y la merma de insumos no concilian en ${codigoLote}.`)
    }
    const output = movimientos.filter((row) => row.tipoMovimiento === 'PRODUCCION_INGRESO')
    requireIntegrity(output.length === 1 && output[0].idItem === lot.idProducto && output[0].cantidad.eq(lot.cantidadObtenida)
      && movimientos.every((row) => row.fechaHora.getTime() === fechaFinalizacion.getTime())
      && lot.cantidadObtenida.plus(lot.mermaProducto ?? 0).eq(lot.cantidadObjetivo)
      && (!lot.mermaProducto || lot.motivoMermaProducto), `el producto obtenido o su merma no concilian en ${codigoLote}.`)
  }

  const stocks = new Map<bigint, Prisma.Decimal>()
  for (const row of movements) {
    const previous = stocks.get(row.idItem) ?? new Prisma.Decimal(0)
    const next = row.direccion === 'ENTRADA' ? previous.plus(row.cantidad) : previous.minus(row.cantidad)
    requireIntegrity(row.saldoAnterior.eq(previous) && row.saldoPosterior.eq(next) && next.gte(0) && row.fechaHora <= row.registradoEn,
      `saldo histórico inválido en el movimiento de inventario ${row.idMovimientoStock}.`)
    stocks.set(row.idItem, next)
  }
  const items = await tx.itemInventariable.findMany({
    where: { codigo: references },
    select: { codigo: true, existencia: { select: { stockActual: true } },
      movimientos: { take: 1, orderBy: { idMovimientoStock: 'desc' }, select: { saldoPosterior: true } } },
  })
  for (const item of items) {
    const latest = item.movimientos[0]?.saldoPosterior ?? new Prisma.Decimal(0)
    requireIntegrity(latest.eq(item.existencia?.stockActual ?? 0), `la existencia de ${item.codigo} difiere del último movimiento registrado.`)
  }
  return { periods, purchases: purchases.length, sales: sales.length, finished: finished.length, balances: balances.length,
    stockMovements: movements.length, stockItems: stocks.size, partialPurchases, partialSales,
    incomes: entries.filter((row) => row.tipo === 'INGRESO').length, expenses: entries.filter((row) => row.tipo === 'EGRESO').length,
    initialEquity: configuration?.patrimonio.toFixed(2) ?? null, accumulated: accumulated.toFixed(2) }
}
