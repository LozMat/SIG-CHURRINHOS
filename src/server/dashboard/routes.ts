import { itemSelection, panelDetail } from '../security/auditItems'
import { EstadoProduccion, TipoItem, TipoMovimientoStock, TipoOperacionContable, type Prisma, type PrismaClient } from '@prisma/client'
import Decimal from 'decimal.js'
import { Router } from 'express'
import { z } from 'zod'
import { EconomicBalance, money } from '../../domain/accounting'
import {participation,coverage} from '../../domain/participation'
import { readPolicy } from '../policy'
import type { Policy } from '../../domain/policy'
import { readAudit } from '../security/audit'
import { dashboardAccess, dashboardScope } from '../../domain/dashboard'
import { operatingDate, operatingDateRange, rangeMonths } from '../../domain/operatingCalendar'
import { dateFilter } from '../accounting/reports'
import { settlement } from '../accounting/operations'
import { HttpError, isoDate } from '../http'
import type { PrismaSecurityService } from '../security/auth'
import { stockStatus } from '../stock/repository'

type Tx = Prisma.TransactionClient
type Access = ReturnType<typeof dashboardAccess>

const dashboardDay = z.iso.date().refine((day) => day >= '1900-01-01' && day <= '2099-12-31', 'Ingresá una fecha entre 1900 y 2099.')
const positiveId = z.coerce.number().int().positive().safe().optional()
const filters = z.strictObject({
  area: z.enum(['general', 'stock', 'production', 'accounting']), history: z.literal('1').optional(), from: dashboardDay.optional(), to: dashboardDay.optional(),
  itemId: positiveId, kind: z.enum(TipoItem).optional(), presentation: z.string().trim().min(1).max(120).optional(),
  movement: z.enum(TipoMovimientoStock).optional(), batchState: z.enum(EstadoProduccion).optional(),
  operation: z.enum(TipoOperacionContable).optional(), customerId: positiveId,
  status: z.enum(['VIGENTE','ANULADA']).optional(),
})
  .refine(({ history, from, to }) => history ? from === undefined && to === undefined : !!from && !!to && from <= to, { path: ['to'], message: 'Elegí Histórico sin fechas o indicá un rango de fechas válido.' })

type Filters = z.infer<typeof filters>

function bounds(range: Filters) {
  return range.from && range.to ? { from: range.from, to: range.to } : undefined
}

function businessDates(range: Filters) {
  const dates = bounds(range)
  return dates && operatingDateRange(dates)
}

function chartMonths(range: Filters, months: () => string[]) {
  const dates = bounds(range)
  return dates ? rangeMonths(dates) : [...new Set(months())].sort()
}

function itemFilter(input: Filters): Prisma.ItemInventariableWhereInput | undefined {
  const {itemId, kind, presentation} = input
  if (!itemId && !kind && !presentation) return
  return { idItem: itemId, tipoItem: kind, producto: presentation ? { presentacion: presentation } : undefined }
}

function incrementAmount(totals: Map<string, Decimal>, name: string, value: string) {
  totals.set(name, (totals.get(name) ?? new Decimal(0)).plus(value))
}

function amountRows(totals: Map<string, Decimal>) {
  return [...totals].map(([name, value]) => ({ name, value: value.toNumber() }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'es-AR'))
}

function incrementCount(totals: Map<string, number>, name: string) {
  totals.set(name, (totals.get(name) ?? 0) + 1)
}

async function stockDashboard(tx: Tx, range: Filters, access: Access, policy: Policy) {
  const items = access.inventory ? await tx.itemInventariable.findMany({
    where: { ...itemFilter(range), activo: true }, orderBy: [{ nombre: 'asc' }, { codigo: 'asc' }],
    select: { tipoItem:true,codigo: true, nombre: true, stockMinimo: true, unidadBase: { select: { codigo: true } }, existencia: { select: { stockActual: true } } },
  }) : null
  const movements = access.stockMovements ? await tx.movimientoStock.groupBy({ by: ['tipoMovimiento'], _count: true,
    where: { fechaHora: businessDates(range), item: itemFilter(range), tipoMovimiento:range.movement } }) : null
  return {
    limit:policy.limit,
    items: items?.map((item) => {
      const current = Number(item.existencia?.stockActual ?? 0)
      const minimum = Number(item.stockMinimo)
      return { kind:item.tipoItem,coverage:coverage(current,minimum),code: item.codigo, name: item.nombre, unit: item.unidadBase.codigo, current, minimum, status: stockStatus(current, minimum) }
    }) ?? null,
    movementKinds: movements?.map((row) => ({ name: row.tipoMovimiento, value: row._count }))
      .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name)) ?? null,
  }
}

async function productionDashboard(tx: Tx, range: Filters, policy: Policy) {
  // Para insumos, buscar lotes cuya versión de receta incluye la materia prima.
  const productFilter: Prisma.ProduccionWhereInput = range.kind === 'MATERIA_PRIMA'
    ? { receta: { detalles: { some: { idMateriaPrima: range.itemId } } } }
    : { producto: itemFilter(range) ? { item: itemFilter(range) } : undefined }
  const batches = await tx.produccion.findMany({
    where: { fechaProduccion: businessDates(range), estado:range.batchState, ...productFilter }, orderBy: [{ fechaProduccion: 'desc' }, { idProduccion: 'desc' }],
    select: { estado: true, fechaProduccion: true, codigoLote: true, cantidadObjetivo: true, cantidadObtenida: true,
      mermaProducto: true, motivoMermaProducto: true, producto: { select: { item: { select: { codigo: true, nombre: true, unidadBase: { select: { codigo: true } } } } } } },
  })
  const months = chartMonths(range, () => batches.map(batch => operatingDate(batch.fechaProduccion).slice(0, 7)))
  const monthlyCounts = new Map<string, number>(months.map((month) => [month, 0]))
  const countsByState = new Map<string, number>()
  const output = new Map<string, {
    monthly: Map<string, { target: Decimal; obtained: Decimal }>; products: Map<string, Decimal>; waste: Map<string, Decimal>
  }>()
  let completedCount = 0
  for (const batch of batches) {
    const month = operatingDate(batch.fechaProduccion).slice(0, 7)
    incrementCount(monthlyCounts, month)
    incrementCount(countsByState, batch.estado)
    if (batch.estado !== 'FINALIZADO' && batch.estado !== 'AJUSTADO') continue
    completedCount++
    const item = batch.producto.item
    const unit = item.unidadBase.codigo
    const unitOutput = output.get(unit) ?? { monthly: new Map(), products: new Map(), waste: new Map() }
    const monthOutput = unitOutput.monthly.get(month) ?? { target: new Decimal(0), obtained: new Decimal(0) }
    monthOutput.target = monthOutput.target.plus(batch.cantidadObjetivo.toFixed(3))
    monthOutput.obtained = monthOutput.obtained.plus(batch.cantidadObtenida.toFixed(3))
    unitOutput.monthly.set(month, monthOutput)
    incrementAmount(unitOutput.products, `${item.nombre} · ${item.codigo}`, batch.cantidadObtenida.toFixed(3))
    if (batch.mermaProducto?.gt(0)) incrementAmount(unitOutput.waste, batch.motivoMermaProducto?.trim() || 'Sin causa consignada', batch.mermaProducto.toFixed(3))
    output.set(unit, unitOutput)
  }
  return {
    limit: policy.limit, count: batches.length, completedCount,
    monthlyCounts: [...monthlyCounts].map(([name, value]) => ({ name, value })),
    states: [...countsByState].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
    output: [...output].map(([unit, data]) => ({ unit,
      monthly: months.map((month) => ({ month, target: data.monthly.get(month)?.target.toNumber() ?? 0, obtained: data.monthly.get(month)?.obtained.toNumber() ?? 0 })),
      products: amountRows(data.products), waste: amountRows(data.waste),
      obtained: [...data.monthly.values()].reduce((total, row) => total.plus(row.obtained), new Decimal(0)).toNumber(),
    })).sort((a, b) => a.unit.localeCompare(b.unit)),
    recent: (range.area === 'production' ? batches : batches.slice(0, 5)).map((batch) => ({
      target: Number(batch.cantidadObjetivo), unit: batch.producto.item.unidadBase.codigo,
      obtained: ['FINALIZADO', 'AJUSTADO'].includes(batch.estado) ? Number(batch.cantidadObtenida) : null,
      code: batch.codigoLote, product: batch.producto.item.nombre,
      date: operatingDate(batch.fechaProduccion), state: batch.estado })),
  }
}

async function accountingDashboard(tx: Tx, range: Filters, access: Access, policy: Policy) {
  const fecha = range.history ? undefined : dateFilter(range.from, range.to)
  // Se seleccionan comprobantes completos. El filtro de fecha corresponde a cada hecho
  // (comprobante o movimiento), incluso cuando el cobro es de otro mes.
  const item = access.trade ? itemFilter(range) : undefined
  const matching: Prisma.OperacionContableWhereInput = {
    tipo: range.operation, clienteId: range.customerId,
    anuladaEn: range.status === 'ANULADA' ? {not:null} : range.status === 'VIGENTE' ? null : undefined,
    detalles: item ? {some:{item}} : undefined,
  }
  const operacion = item || range.operation || range.status || range.customerId ? matching : undefined
  const ledger = await tx.movimientoEconomico.findMany({ where: { fecha, operacion }, select: {
    fecha: true, tipo: true, importe: true, medio: true, compensacionDeId: true, categoria: { select: { nombre: true, codigo: true } },
    operacion: { select: { tipo: true } },
  } })
  const earlier = range.from ? await tx.movimientoEconomico.groupBy({ by: ['tipo'], where: { operacion, fecha: { lt: new Date(range.from) } }, _sum: { importe: true } }) : []
  const cancelled = range.status === 'ANULADA' ? await tx.operacionContable.aggregate({
    where: { ...matching, fecha }, _count: true, _sum: { total:true },
  }) : null
  const trades = !access.trade ? null : cancelled ? [] : await tx.operacionContable.findMany({
    where: { AND:[matching, {tipo:{in:['COMPRA','VENTA']}, fecha, anuladaEn:null}] },
    select: { fecha: true, tipo: true, total: true, anuladaEn: true,
      subtotal:true, descuento:{select:{importe:true}},
      detalles:{orderBy:{id:'asc'},select:{cantidad:true,subtotal:true,item:{select:{nombre:true,codigo:true,unidadBase:{select:{codigo:true}}}}}},
      movimientos: { select: { importe: true, categoria: true } } },
  })
  const months = chartMonths(range, () => [
    ...ledger.map(row => isoDate(row.fecha).slice(0, 7)),
    ...(trades ?? []).map(row => isoDate(row.fecha).slice(0, 7)),
  ])
  const balances = new Map(months.map((month) => [month, new EconomicBalance()]))
  const balance = new EconomicBalance()
  const opening = new EconomicBalance()
  const expensesByCategory = new Map<string, Decimal>()
  const receiptsByMethod = new Map<string, Decimal>()

  for (const row of earlier) opening.add(row.tipo, row._sum.importe?.toFixed(2) ?? '0')
  for (const row of ledger) {
    const value = row.importe.toFixed(2)
    balance.add(row.tipo, value)
    balances.get(isoDate(row.fecha).slice(0, 7))?.add(row.tipo, value)
    // Al anular un reintegro puede haber una compensación positiva. No es un nuevo cobro.
    if (row.compensacionDeId !== null || !row.importe.gt(0)) continue
    if (row.tipo === 'EGRESO') incrementAmount(expensesByCategory, row.categoria.nombre, value)
    if (access.trade && row.tipo === 'INGRESO' && row.operacion.tipo === 'VENTA' && ['VENTA', 'ENVIO_COBRADO'].includes(row.categoria.codigo)) {
      incrementAmount(receiptsByMethod, row.medio, value)
    }
  }
  let accumulated = opening.result
  const monthlyCash = [...balances].map(([month, monthBalance]) => {
    accumulated = accumulated.plus(monthBalance.result)
    return { month, ...monthBalance.toJSON(), accumulated: accumulated.toNumber() }
  })

  const monthlyTrade = new Map(months.map((month) => [month, { purchases: money(), sales: money() }]))
  const purchases = { count: 0, total: money(), pending: money() }
  const sales = { count: 0, total: money(), pending: money() }
  const purchasesByMaterial = range.kind === 'MATERIA_PRIMA' || range.operation === 'COMPRA'
  const revenue = new Map<string, Decimal>()
  const units = new Map<string, Map<string, Decimal>>()
  for (const row of trades ?? []) {
    if (row.tipo === (purchasesByMaterial ? 'COMPRA' : 'VENTA')) {
      const gross = money(row.subtotal.toString())
      const net = gross.minus(row.descuento?.importe.toString() ?? 0)
      let cumulative = money(),
        allocated = money()
      for (const line of row.detalles) {
        // Los servicios sin artículo también forman parte del comprobante de compra.
        if (!line.item) {
          if (purchasesByMaterial) incrementAmount(revenue, 'Otros conceptos', line.subtotal.toString())
          continue
        }
        const name = line.item.nombre + ' · ' + line.item.codigo
        const unit = line.item.unidadBase.codigo
        const amounts = units.get(unit) ?? new Map<string, Decimal>()
        incrementAmount(amounts, name, line.cantidad.toString())
        units.set(unit, amounts)
        if (purchasesByMaterial) {
          incrementAmount(revenue, name, line.subtotal.toString())
          continue
        }
        // Asignar la diferencia entre acumulados para conservar el centavo residual.
        cumulative = cumulative.plus(line.subtotal.toString())
        const next = gross.isZero() ? money() : money(cumulative.times(net).div(gross))
        incrementAmount(revenue, name, next.minus(allocated).toString())
        allocated = next
      }
    }
    const purchase = row.tipo === 'COMPRA'
    const summary = purchase ? purchases : sales
    const value = row.total.toFixed(2)
    summary.count++
    summary.total = summary.total.plus(value)
    summary.pending = summary.pending.plus(money(value).minus(settlement(row)))
    const month = monthlyTrade.get(isoDate(row.fecha).slice(0, 7))!
    const type = purchase ? 'purchases' : 'sales'
    month[type] = month[type].plus(value)
  }
  const trade = trades && {
    purchasesByMaterial,
    distribution: [
      { unit: 'ARS', ...participation(revenue, policy.limit, policy.share) },
      ...[...units]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([unit, amounts]) => ({ unit, ...participation(amounts, policy.limit, policy.share) })),
    ],
    purchases: {
      count: purchases.count,
      total: purchases.total.toNumber(),
      pending: purchases.pending.toNumber(),
    },
    sales: { count: sales.count, total: sales.total.toNumber(), pending: sales.pending.toNumber() },
    monthly: [...monthlyTrade].map(([month, total]) => ({
      month,
      purchases: total.purchases.toNumber(),
      sales: total.sales.toNumber(),
    })),
    receiptsByMethod: amountRows(receiptsByMethod),
  }
  return { cancelled:cancelled ? { count:cancelled._count, total:Number(cancelled._sum.total ?? 0) } : null, cash: { ...balance.toJSON(), accumulated: accumulated.toNumber() }, monthlyCash, expensesByCategory: amountRows(expensesByCategory), trade,
    hasMovements: ledger.length > 0, hasBalanceHistory: earlier.length > 0 }
}

async function readDashboard(tx: Tx, range: z.infer<typeof filters>, access: Access) {
  const item = range.itemId
    ? await tx.itemInventariable.findUnique({ where: { idItem: range.itemId }, select: itemSelection })
    : null
  if (!range.kind && item?.tipoItem === 'MATERIA_PRIMA' && range.area !== 'production')
    range = { ...range, kind: item.tipoItem }
  const scope = dashboardScope(range.area, access)
  const { policy } = await readPolicy(tx)
  const stock = scope.stock ? await stockDashboard(tx, range, access, policy) : null
  const production = scope.production ? await productionDashboard(tx, range, policy) : null
  const accounting = scope.accounting ? await accountingDashboard(tx, range, access, policy) : null
  return { data: { stock, production, accounting }, detail: panelDetail(range, item) }
}

export type DashboardData = Awaited<ReturnType<typeof readDashboard>>['data']

export function createDashboardRouter(db: PrismaClient, security: PrismaSecurityService) {
  const router = Router()
  router.get('/', async (req, res) => {
    const actor = await security.requireActor(req)
    const input = filters.parse(req.query)
    const access = dashboardAccess((code) => actor.user.effectivePermissions.includes(code))
    const permitted = { general: true, stock: access.inventory || access.stockMovements, production: access.production, accounting: access.accounting }
    if (!permitted[input.area]) throw new HttpError(403, 'No tenés permiso para realizar esta operación.', 'PERMISO_DENEGADO')
    const scope = dashboardScope(input.area, access)
    for (const [key, allowed] of Object.entries(scope.filters)) {
      if (!allowed && input[key as keyof Filters] !== undefined)
        throw new HttpError(403, 'Filtro no disponible para este panel o perfil.', 'PERMISO_DENEGADO')
    }
    const { data, detail } = await db.$transaction((tx) => readDashboard(tx, input, access), { isolationLevel: 'RepeatableRead' })
    const intent = req.get('X-Dashboard-Action')
    const action = intent === 'clear' ? 'LIMPIAR_FILTROS' : intent === 'apply' ? 'APLICAR_FILTROS' : 'CONSULTAR_INDICADORES'
    await readAudit(db, actor, scope.accounting ? 'CONTABILIDAD' : scope.production ? 'PRODUCCION' : 'STOCK', 'Panel', action, undefined, detail)
    res.json(data)
  })
  return router
}
