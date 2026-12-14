import type { Prisma } from '@prisma/client'
import type { z } from 'zod'
import { EconomicBalance, money } from '../../domain/accounting'
import { DomainError } from '../../domain/errors'
import { isoDate, today } from '../http'
import type { movementFilters } from './validation'

type Tx = Prisma.TransactionClient
type MovementFilters = z.infer<typeof movementFilters>
const ledgerInclude = {
  categoria: true, operacion: { select: { tipo: true, comprobante: true, anuladaEn: true } },
  actor: { select: { nombre: true } },
} as const
type StoredLedgerEntry = Prisma.MovimientoEconomicoGetPayload<{ include: typeof ledgerInclude }>
const balanceInclude = { actor: { select: { nombre: true } } } as const
type StoredBalance = Prisma.BalanceMensualGetPayload<{ include: typeof balanceInclude }>

export function dateFilter(from?: string, to?: string) {
  if (from && to && from > to) throw new DomainError('PERIODO_INVALIDO', 'La fecha inicial debe ser anterior o igual a la final.')
  return { gte: from ? new Date(from) : undefined, lte: to ? new Date(to) : undefined }
}

function periodRange(period: string) {
  const from = new Date(`${period}-01T00:00:00Z`)
  const to = new Date(from)
  to.setUTCMonth(to.getUTCMonth() + 1)
  return { gte: from, lt: to }
}

function ledgerRows(entries: StoredLedgerEntry[], asOf?: Date) {
  const balance = new EconomicBalance()
  return entries.map((row) => {
    balance.add(row.tipo, row.importe.toFixed(2))
    const cancelled = row.operacion.anuladaEn && (!asOf || row.operacion.anuladaEn <= asOf)
    return {
      id: Number(row.id), operationId: Number(row.operacionId), date: isoDate(row.fecha), type: row.tipo, category: row.categoria.nombre,
      concept: row.concepto, amount: Number(row.importe), paymentMethod: row.medio,
      status: row.compensacionDeId !== null ? 'COMPENSACION' : cancelled ? 'ANULADO' : 'CONFIRMADO',
      reference: row.operacion.comprobante, runningBalance: balance.result.toNumber(),
      reversalOf: row.compensacionDeId === null ? null : Number(row.compensacionDeId), actor: row.actor.nombre, origin: row.operacion.tipo,
    }
  })
}

function metrics(entries: StoredLedgerEntry[]) {
  const balance = new EconomicBalance()
  const categories = new Map<number, { name: string; type: 'INGRESO' | 'EGRESO'; amount: ReturnType<typeof money> }>()
  const origins = new Map<string, EconomicBalance>()
  for (const row of entries) {
    const amount = row.importe.toFixed(2)
    balance.add(row.tipo, amount)
    const category = categories.get(row.categoriaId) ?? { name: row.categoria.nombre, type: row.tipo, amount: money() }
    category.amount = category.amount.plus(amount)
    categories.set(row.categoriaId, category)
    const origin = origins.get(row.operacion.tipo) ?? new EconomicBalance()
    origins.set(row.operacion.tipo, origin.add(row.tipo, amount))
  }
  return {
    ...balance.toJSON(),
    totalsByCategory: [...categories.values()].map((entry) => ({ ...entry, amount: entry.amount.toNumber() })),
    totalsByOrigin: [...origins.entries()].map(([origin, total]) => ({ origin, ...total.toJSON() })),
  }
}

const ledgerOrder = [{ fecha: 'asc' }, { id: 'asc' }] as const

export async function queryMovements(db: Tx, filters: MovementFilters) {
  const entries = await db.movimientoEconomico.findMany({
    where: {
      fecha: dateFilter(filters.from, filters.to), tipo: filters.type, categoriaId: filters.categoryId, medio: filters.paymentMethod,
      operacionId: filters.operationId === undefined ? undefined : BigInt(filters.operationId),
      compensacionDeId: filters.status === 'COMPENSACION' ? { not: null } : filters.status ? null : undefined,
      operacion: {
        anuladaEn: filters.status === 'ANULADO' ? { not: null } : filters.status === 'CONFIRMADO' ? null : undefined,
        comprobante: filters.reference ? { contains: filters.reference, mode: 'insensitive' } : undefined,
      },
    },
    include: ledgerInclude, orderBy: [...ledgerOrder],
  })
  return { rows: ledgerRows(entries), ...metrics(entries) }
}

export async function generateBalance(tx: Tx, selectedPeriod: string, actorId: bigint) {
  if (selectedPeriod > today().slice(0, 7)) throw new DomainError('PERIODO_INVALIDO', 'No se puede generar un balance para un período futuro.')
  const entries = await tx.movimientoEconomico.findMany({
    where: { fecha: periodRange(selectedPeriod) }, include: ledgerInclude, orderBy: [...ledgerOrder],
  })
  const previous = await tx.balanceMensual.findFirst({ where: { periodo: selectedPeriod }, orderBy: { version: 'desc' } })
  const total = new EconomicBalance()
  for (const entry of entries) total.add(entry.tipo, entry.importe.toFixed(2))
  return tx.balanceMensual.create({ data: {
    periodo: selectedPeriod, version: (previous?.version ?? 0) + 1, ingresos: total.income.toFixed(2), egresos: total.expenses.toFixed(2),
    resultado: total.result.toFixed(2), actorId, detalles: { createMany: { data: entries.map((entry) => ({ movimientoId: entry.id })) } },
  }, include: balanceInclude })
}

function balanceRow(balance: StoredBalance, status = 'VIGENTE') {
  return {
    id: Number(balance.id), period: balance.periodo, version: balance.version, income: Number(balance.ingresos),
    expenses: Number(balance.egresos), result: Number(balance.resultado), generatedAt: balance.generadoEn, generatedBy: balance.actor.nombre, status,
  }
}

async function hasNewMovements(db: Tx, balance: StoredBalance) {
  const newEntry = await db.movimientoEconomico.findFirst({
    where: { fecha: periodRange(balance.periodo), balances: { none: { balanceId: balance.id } } },
    select: { id: true },
  })
  return Boolean(newEntry)
}

async function status(db: Tx, balance: StoredBalance, latestVersion: number) {
  if (balance.version !== latestVersion) return 'HISTORICO'
  return await hasNewMovements(db, balance) ? 'DESACTUALIZADO' : 'VIGENTE'
}

async function selectedBalances(db: Tx, filters: { from?: string; to?: string }) {
  if (filters.from && filters.to && filters.from > filters.to) throw new DomainError('PERIODO_INVALIDO', 'El período inicial debe ser anterior o igual al final.')
  return db.balanceMensual.findMany({ where: { periodo: { gte: filters.from, lte: filters.to } }, include: balanceInclude,
    orderBy: [{ periodo: 'desc' }, { version: 'desc' }] })
}

export async function listBalances(db: Tx, filters: { from?: string; to?: string }) {
  const balances = await selectedBalances(db, filters)
  const latest = new Map<string, number>()
  for (const row of balances) if (!latest.has(row.periodo)) latest.set(row.periodo, row.version)
  return Promise.all(balances.map(async (balance) => balanceRow(balance, await status(db, balance, latest.get(balance.periodo)!))))
}

export async function detailBalance(db: Tx, id: bigint) {
  const balance = await db.balanceMensual.findUnique({
    where: { id },
    include: { ...balanceInclude, detalles: { include: { movimiento: { include: ledgerInclude } } } },
  })
  if (!balance) throw new DomainError('BALANCE_INEXISTENTE', 'El balance no existe.')
  const latest = await db.balanceMensual.findFirst({ where: { periodo: balance.periodo }, orderBy: { version: 'desc' }, select: { version: true } })
  const entries = balance.detalles.map((row) => row.movimiento).sort((a, b) => a.fecha.getTime() - b.fecha.getTime() || Number(a.id - b.id))
  return { ...metrics(entries), ...balanceRow(balance, await status(db, balance, latest?.version ?? balance.version)), rows: ledgerRows(entries, balance.generadoEn) }
}

export async function generalBalance(db: Tx, filters: { from?: string; to?: string }) {
  const [balances, configuration] = await Promise.all([selectedBalances(db, filters), db.configuracionContable.findUnique({ where: { id: 1 } })])
  const latest = new Map<string, StoredBalance>()
  for (const balance of balances) if (!latest.has(balance.periodo)) latest.set(balance.periodo, balance)
  const aggregate = new EconomicBalance()
  for (const balance of latest.values()) aggregate.add('INGRESO', balance.ingresos.toFixed(2)).add('EGRESO', balance.egresos.toFixed(2))
  const initialEquity = configuration ? Number(configuration.patrimonio) : null
  return { initialEquity, balance: latest.size ? aggregate.result.plus(configuration?.patrimonio.toFixed(2) ?? 0).toNumber() : null,
    ...aggregate.toJSON(), periodCount: latest.size, balances: await Promise.all([...latest.values()].map(async (row) => balanceRow(row, await status(db, row, row.version)))),
    from: filters.from ?? null, to: filters.to ?? null }
}

export async function accountingSummary(db: Tx, month: string, readTrade: boolean) {
  const { gte, lt } = periodRange(month)
  const first = new Date(gte)
  first.setUTCMonth(first.getUTCMonth() - 5)
  const [ledger, operations] = await Promise.all([
    db.movimientoEconomico.findMany({ where: { fecha: { gte: first, lt } }, include: ledgerInclude, orderBy: [...ledgerOrder] }),
    readTrade ? db.operacionContable.findMany({ where: { fecha: { gte, lt }, tipo: { in: ['COMPRA', 'VENTA'] }, anuladaEn: null }, select: { tipo: true, total: true } }) : null,
  ])
  const selected = ledger.filter((row) => row.fecha >= gte)
  const purchases = operations?.filter((row) => row.tipo === 'COMPRA')
  const sales = operations?.filter((row) => row.tipo === 'VENTA')
  const trend = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(first)
    date.setUTCMonth(date.getUTCMonth() + index)
    const period = isoDate(date).slice(0, 7)
    const { gte, lt } = periodRange(period)
    const result = metrics(ledger.filter((row) => row.fecha >= gte && row.fecha < lt))
    return { period, income: result.income, expenses: result.expenses, result: result.result }
  })
  const trade = purchases && sales ? {
    purchases: purchases.reduce((sum, row) => sum.plus(row.total.toFixed(2)), money()).toNumber(),
    sales: sales.reduce((sum, row) => sum.plus(row.total.toFixed(2)), money()).toNumber(),
    purchaseCount: purchases.length, saleCount: sales.length,
  } : {}
  return { period: month, ...metrics(selected), ...trade, trend }
}
