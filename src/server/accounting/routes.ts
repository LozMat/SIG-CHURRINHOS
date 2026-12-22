import { operatingTime } from '../../domain/operatingCalendar'
import type { Prisma, PrismaClient } from '@prisma/client'
import { Router, type Request } from 'express'
import { z } from 'zod'
import { DomainError } from '../../domain/errors'
import type { PermissionCode } from '../../domain/security'
import { csvRow } from '../csv'
import { readPolicy } from '../policy'
import { today } from '../http'
import { transact } from '../prisma'
import { readAudit, writeAudit } from '../security/audit'
import type { Actor, PrismaSecurityService } from '../security/auth'
import { itemInclude } from '../stock/repository'
import { id } from '../stock/validation'
import { correctSale, discountLimit, hasPermission, operationInclude, operationPermissions, operationRow, recordOperation, recordPayment, renewExpense, reverseOperation } from './operations'
import { accountingSummary, dateFilter, detailBalance, generateBalance, generalBalance, listBalances, queryMovements } from './reports'
import { correctionInput, date, equityInput, movementFilters, operationFilters, operationInput, paymentInput, paymentMethod, period, periodFilters, reversalInput } from './validation'

const changePermissions = Object.values(operationPermissions)
const access: PermissionCode[] = ['CON_MOVIMIENTOS_VER', 'CON_BALANCES_VER', 'CON_BALANCES_GENERAR', ...changePermissions]
const readBalance: PermissionCode[] = ['CON_BALANCES_VER', 'CON_BALANCES_GENERAR']

export function createAccountingRouter(db: PrismaClient, security: PrismaSecurityService) {
  const router = Router()
  async function change<T>(actor: Actor, action: string, entity: string,
    work: (tx: Prisma.TransactionClient) => Promise<{ id: bigint | number; data: T; detail?: string }>) {
    try {
      return await transact(db, async (tx) => {
        const result = await work(tx)
        await writeAudit(tx, { actorId: actor.id, ip: actor.ip, module: 'CONTABILIDAD', action, entity, entityId: result.id, detail: result.detail })
        return result.data
      })
    } catch (error) {
      if (error instanceof DomainError || error instanceof z.ZodError) {
        await writeAudit(db, { actorId: actor.id, ip: actor.ip, module: 'CONTABILIDAD', action, entity,
          result: 'RECHAZADO', detail: error instanceof DomainError ? error.message : 'Datos inválidos.' })
      }
      throw error
    }
  }

  router.get('/catalog', async (req, res) => {
    const actor = await security.requireActor(req, ...access)
    const {policy}=await readPolicy(db)
    const canPurchase = hasPermission(actor, 'CON_COMPRAS_REGISTRAR')
    const canSell = hasPermission(actor, 'CON_VENTAS_REGISTRAR')
    const kinds = [...(canPurchase ? ['MATERIA_PRIMA' as const] : []), ...(canSell ? ['PRODUCTO_TERMINADO' as const] : [])]
    const [categories, items] = await Promise.all([
      db.categoriaMovimiento.findMany({ where: { activa: true }, orderBy: { nombre: 'asc' } }),
      req.query.compact==='1'?[]:db.itemInventariable.findMany({ where: { tipoItem: { in: kinds }, activo: true }, include: itemInclude, orderBy: { nombre: 'asc' } }),
    ])
    res.json({ categories: categories.map(({ id, nombre, tipo }) => ({ id, name: nombre, type: tipo })),
      items: items.map((item) => ({ id: Number(item.idItem), name: item.nombre, code: item.codigo, kind: item.tipoItem, unit: item.unidadBase.codigo,
        currentStock: Number(item.existencia?.stockActual ?? 0), salePrice:item.precioVenta?.toNumber()??null, referenceCost:item.costoReferencia?.toNumber()??null })), discountLimit: discountLimit(actor,policy), canCorrect:hasPermission(actor,'CON_CORREGIR'), canViewCustomers:hasPermission(actor,'CLI_VER'),canCreateCustomers:hasPermission(actor,'CLI_CREAR'),anonymous:policy.anonymous, negative:policy.negative })
  })

  router.get('/operations', async (req, res) => {
    const actor = await security.requireActor(req, 'CON_MOVIMIENTOS_VER', ...changePermissions)
    const filters = operationFilters.parse(req.query)
    const visible = Object.entries(operationPermissions).filter(([, permission]) => hasPermission(actor, permission)).map(([type]) => type) as (keyof typeof operationPermissions)[]
    const full = hasPermission(actor, 'CON_MOVIMIENTOS_VER')
    const operations=await db.operacionContable.findMany({
      where: { id:filters.operationId, fecha: dateFilter(filters.from, filters.to), AND: [
        { tipo: filters.type }, full ? {} : { actorId: actor.id, tipo: { in: visible } },
      ] },
      include: operationInclude, orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    })
    await readAudit(db,actor,'CONTABILIDAD','OperacionContable','CONSULTAR_OPERACIONES',filters.operationId,JSON.stringify({ ...filters, registros: operations.length }))
    res.json(operations.map(operationRow))
  })

  router.post('/operations', async (req, res) => {
    const input = operationInput.parse(req.body)
    const actor = await security.requireActor(req, operationPermissions[input.type])
    res.status(201).json(await change(actor, `REGISTRAR_${input.type}`, 'OperacionContable', async (tx) => {
      const row = await recordOperation(tx, actor, input)
      return { id: row.id, data: operationRow(row), detail: row.tipo !== input.type ? `Cobro vinculado a ${row.concepto}` : row.concepto }
    }))
  })

  router.post('/operations/:id/correct', async (req, res) => {
    const actor = await security.requireActor(req, 'CON_CORREGIR')
    const operationId = id(req.params.id)
    res.json(await change(actor, 'CORREGIR_VENTA', 'OperacionContable', async tx => {
      const input=correctionInput.parse(req.body)
      const row=await correctSale(tx,actor,operationId,input)
      return {id:operationId,data:operationRow(row),detail:'v'+row.revision+' · '+input.reason}
    }))
  })

  router.post('/operations/:id/payment', async (req, res) => {
    const actor = await security.requireActor(req, 'CON_COMPRAS_REGISTRAR', 'CON_VENTAS_REGISTRAR')
    const operationId = id(req.params.id)
    res.json(await change(actor, 'REGISTRAR_PAGO_COBRO', 'OperacionContable', async (tx) => {
      const row = await recordPayment(tx, actor, operationId, paymentInput.parse(req.body))
      return { id: row.id, data: operationRow(row), detail: row.concepto }
    }))
  })

  router.post('/operations/:id/renew', async (req, res) => {
    const actor = await security.requireActor(req, 'CON_MOVIMIENTOS_REGISTRAR')
    const operationId = id(req.params.id)
    const input = z.object({ date, paymentMethod }).parse(req.body)
    res.status(201).json(await change(actor, 'CONFIRMAR_EGRESO_RECURRENTE', 'OperacionContable', async (tx) => {
      const row = await renewExpense(tx, actor, operationId, input)
      return { id: row.id, data: operationRow(row), detail: `Recordatorio #${operationId}` }
    }))
  })

  router.post('/operations/:id/cancel', async (req, res) => {
    const actor = await security.requireActor(req, ...changePermissions)
    const operationId = id(req.params.id)
    res.json(await change(actor, 'ANULAR_OPERACION', 'OperacionContable', async (tx) => {
      const input = reversalInput.parse(req.body)
      const row = await reverseOperation(tx, actor, operationId, input)
      return { id: row.id, data: operationRow(row), detail: input.reason }
    }))
  })

  async function movements(req: Request) {
    const actor=await security.requireActor(req, 'CON_MOVIMIENTOS_VER')
    const { reference, ...filters } = movementFilters.parse(req.query)
    const data = await queryMovements(db, { ...filters, reference })
    await readAudit(db,actor,'CONTABILIDAD','MovimientoEconomico',req.path.endsWith('/export')?'EXPORTAR_CAJA':'CONSULTAR_CAJA',undefined,JSON.stringify({ ...filters, referenciaFiltrada: Boolean(reference), registros: data.rows.length }))
    return data
  }

  router.get('/movements', async (req, res) => res.json(await movements(req)))
  router.get('/movements/export', async (req, res) => {
    const data = await movements(req)
    const info = movementFilters.parse(req.query)
    const rows: (string | number | null)[][] = [
      ['Exportado · Hora de Rosario', operatingTime.format(new Date())],
      ['Desde', info.from ?? 'Todo el histórico', 'Hasta', info.to ?? 'Hoy', 'Tipo', info.type ?? 'Todos', 'Estado', info.status ?? 'Todos',
        'Categoría', info.categoryId ?? 'Todas', 'Medio', info.paymentMethod ?? 'Todos', 'Referencia', info.reference ?? 'Todas',
        'Operación', info.operationId ?? 'Todas'],
      ['Fecha', 'Operación', 'Tipo', 'Categoría', 'Concepto', 'Importe ARS', 'Medio', 'Estado', 'Referencia', 'Saldo ARS', 'Actor'],
      ...data.rows.map((row) => [row.date, row.operationId, row.type, row.category, row.concept, row.amount, row.paymentMethod,
        row.status, row.reference, row.runningBalance, row.actor]),
    ]
    res.type('text/csv').attachment(`movimientos-${today()}.csv`).send('\uFEFF' + rows.map(csvRow).join('\r\n'))
  })

  router.get('/balances', async (req, res) => {
    const actor = await security.requireActor(req, ...readBalance)
    const filters = periodFilters.parse(req.query)
    const data = await listBalances(db, filters)
    await readAudit(db,actor,'CONTABILIDAD','BalanceMensual','CONSULTAR_BALANCES', undefined, JSON.stringify(filters))
    res.json(data)
  })
  router.post('/balances', async (req, res) => {
    const actor = await security.requireActor(req, 'CON_BALANCES_GENERAR')
    const selected = z.object({ period }).parse(req.body).period
    res.status(201).json(await change(actor, 'GENERAR_BALANCE', 'BalanceMensual', async (tx) => {
      const row = await generateBalance(tx, selected, actor.id)
      return { id: row.id, data: await detailBalance(tx, row.id), detail: `${row.periodo} · v${row.version}` }
    }))
  })
  router.get('/balances/:id', async (req, res) => {
    const actor = await security.requireActor(req, ...readBalance)
    const data=await detailBalance(db,id(req.params.id))
    await readAudit(db,actor,'CONTABILIDAD','BalanceMensual','CONSULTAR_BALANCE',id(req.params.id))
    res.json(data)
  })
  router.get('/general', async (req, res) => {
    const actor = await security.requireActor(req, ...readBalance)
    const filters = periodFilters.parse(req.query)
    const data = await generalBalance(db, filters)
    await readAudit(db,actor,'CONTABILIDAD','BalanceMensual','CONSULTAR_BALANCE_GENERAL', undefined, JSON.stringify(filters))
    res.json(data)
  })
  router.get('/summary', async (req, res) => {
    const actor = await security.requireActor(req, 'CON_BALANCES_VER', 'CON_BALANCES_GENERAR', 'CON_MOVIMIENTOS_VER')
    const filters = z.object({ month: period.default(today().slice(0, 7)) }).parse(req.query)
    const data=await accountingSummary(db, filters.month, hasPermission(actor, 'CON_MOVIMIENTOS_VER'))
    await readAudit(db,actor,'CONTABILIDAD','BalanceMensual','CONSULTAR_RESUMEN',undefined,filters.month)
    res.json(data)
  })
  router.put('/settings/equity', async (req, res) => {
    const actor = await security.requireActor(req, 'CON_BALANCES_GENERAR')
    const input = equityInput.parse(req.body)
    res.json(await change(actor, 'CONFIGURAR_PATRIMONIO', 'ConfiguracionContable', async (tx) => {
      const previous = await tx.configuracionContable.findUnique({ where: { id: 1 } })
      const row = await tx.configuracionContable.upsert({ where: { id: 1 }, create: { id: 1, patrimonio: input.amount }, update: { patrimonio: input.amount } })
      return { id: row.id, data: { amount: Number(row.patrimonio) }, detail: `${previous?.patrimonio.toFixed(2) ?? 'Sin definir'} → ${row.patrimonio.toFixed(2)} ARS` }
    }))
  })
  return router
}
