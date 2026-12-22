import { Prisma, type PrismaClient } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { dashboardAccess } from '../domain/dashboard'
import { HttpError } from './http'
import { DomainError } from '../domain/errors'
import { readPolicy } from './policy'
import { transact } from './prisma'
import { readAudit, writeAudit } from './security/audit'
import type { Actor, PrismaSecurityService } from './security/auth'
import { id, numericId, requiredText } from './stock/validation'

const optional = z
  .string()
  .trim()
  .max(150)
  .nullish()
  .transform((value) => value || null)
const customer = z.strictObject({
  nombre: requiredText(150),
  email: optional.pipe(z.email().nullable()),
  telefono: optional,
  domicilio: optional,
  documento: optional
    .transform((value) => value?.replace(/[.\s-]/g, '') || null)
    .pipe(z.string().regex(/^\d+$/, 'Ingresá DNI o CUIT numérico.').nullable()),
  observaciones: z.string().trim().max(500).optional(),
  revendedor: z.boolean().default(false),
  puntoVenta: z.boolean().default(false),
  final: z.boolean().default(false),
})
const query = z.object({
  entity: z.enum([
    'products',
    'materials',
    'clients',
    'panelItems',
    'panelProducts',
    'panelMaterials',
    'panelCustomers',
    'panelPresentations',
  ]),
  q: z.string().trim().max(150).default(''),
  page: z.coerce.number().int().min(0).max(100000).default(0),
  inactive: z.literal('1').optional(),
})
function audit(
  tx: Prisma.TransactionClient,
  actor: Actor,
  action: string,
  entityId: number,
  detail: string,
  entity = 'Cliente',
) {
  return writeAudit(tx, { actorId: actor.id, ip: actor.ip, module: 'CLIENTES', action, entity, entityId, detail })
}
export async function activeCustomer(
  tx: Prisma.TransactionClient,
  customerId: number | null | undefined,
  anonymous: boolean,
) {
  if (!customerId) {
    if (!anonymous) throw new DomainError('CLIENTE_REQUERIDO', 'Seleccioná un cliente registrado.')
    return null
  }
  const row = await tx.cliente.findUnique({ where: { id: customerId } })
  if (!row?.activo) throw new DomainError('CLIENTE_INVALIDO', 'Elegí un cliente activo.')
  return row
}
export function customerRouter(db: PrismaClient, security: PrismaSecurityService) {
  const router = Router()
  router.get('/search', async (req, res) => {
    const { entity, q, page, inactive } = query.parse(req.query)
    if (entity !== 'products' && entity !== 'materials' && entity !== 'clients') {
      const actor = await security.requireActor(req)
      const access = dashboardAccess((code) => actor.user.effectivePermissions.includes(code))
      const broad = access.inventory || access.trade
      const permitted =
        entity === 'panelCustomers'
          ? access.customers
          : broad || (access.production && ['panelProducts', 'panelPresentations'].includes(entity))
      if (!permitted) throw new HttpError(403, 'Filtro no disponible para este perfil.', 'PERMISO_DENEGADO')
      // Incluye registros históricos. Nunca devuelve contactos, existencias, proveedores ni precios.
      const source =
        entity === 'panelCustomers'
          ? Prisma.sql`SELECT id, nombre name, 'C-'||id code FROM cliente`
          : entity === 'panelPresentations'
            ? Prisma.sql`SELECT min(id_item)::int id, presentacion name, 'Formato' code FROM producto GROUP BY presentacion`
            : Prisma.sql`SELECT id_item::int id, nombre name, codigo code, tipo_item::text kind FROM item_inventariable
              WHERE ${entity === 'panelItems' ? Prisma.sql`TRUE` : Prisma.sql`tipo_item::text=${entity === 'panelProducts' ? 'PRODUCTO_TERMINADO' : 'MATERIA_PRIMA'}`}`
      const rows = await db.$queryRaw<unknown[]>(Prisma.sql`WITH options AS (${source})
        SELECT * FROM options WHERE strpos(lower(unaccent(name||' '||code)), lower(unaccent(${q}::text)))>0
        ORDER BY lower(unaccent(name)),id LIMIT 21 OFFSET ${page * 20}`)
      res.json({ columns: ['name', 'code'], more: rows.length > 20, rows: rows.slice(0, 20) })
      return
    }
    await security.requireActor(
      req,
      ({ clients: 'CLI_VER', products: 'CON_VENTAS_REGISTRAR', materials: 'CON_COMPRAS_REGISTRAR' } as const)[
        entity
      ],
    )
    const { policy } = await readPolicy(db)
    const sale = entity === 'products'
    // Un DNI o CUIT puede escribirse con los separadores del documento.
    const documentTerm = entity === 'clients' && /^[0-9.\s-]+$/.test(q) ? q.replace(/\D/g, '') : ''
    const documentMatch = documentTerm ? Prisma.sql`strpos(document, ${documentTerm}) > 0` : Prisma.sql`FALSE`
    const exactDocument = documentTerm
      ? Prisma.sql`coalesce(document = ${documentTerm}, false)`
      : Prisma.sql`FALSE`
    const source =
      entity === 'clients'
        ? Prisma.sql`SELECT id, 'C-'||id code,nombre name,email,telefono phone,documento document,activo active,
   ARRAY[nombre,'C-'||id,email,telefono,documento] terms FROM cliente WHERE activo=${!inactive}`
        : Prisma.sql`SELECT i.id_item::int id, i.nombre name,i.codigo code,u.codigo unit, u.permite_decimal fractional,
    coalesce(e.stock_actual,0)::float8 stock,i.stock_minimo::float8 minimum,
    ${sale ? Prisma.sql`i.precio_venta` : Prisma.sql`i.costo_referencia`}::float8 price,
    ${sale ? Prisma.sql`NULL::text` : Prisma.sql`mp.proveedor_habitual`} supplier,
    ARRAY[i.nombre,i.codigo,i.descripcion,u.codigo,coalesce(e.stock_actual,0)::text,
     ${sale ? Prisma.sql`i.precio_venta` : Prisma.sql`i.costo_referencia`}::text] terms
    FROM item_inventariable i JOIN unidad_medida u ON u.id_unidad_medida=i.id_unidad_base
    LEFT JOIN existencia_stock e USING(id_item) LEFT JOIN materia_prima mp USING(id_item)
    WHERE i.activo AND i.tipo_item::text=${sale ? 'PRODUCTO_TERMINADO' : 'MATERIA_PRIMA'}`
    const rows = await db.$queryRaw<{ terms: string[]; id: number }[]>(Prisma.sql`
   WITH options AS (${source}), search AS (SELECT lower(unaccent(${q}::text)) term)
   SELECT options.* FROM options, search
   WHERE term='' OR ${documentMatch} OR EXISTS (SELECT FROM unnest(terms) f WHERE strpos(lower(unaccent(f)),term)>0)
   ORDER BY ${sale ? Prisma.sql`(stock <= 0) ASC,` : Prisma.empty} (${exactDocument} OR EXISTS (SELECT FROM unnest(terms) f WHERE lower(unaccent(f))=term)) DESC,
    lower(unaccent(name)),id LIMIT 21 OFFSET ${page * 20}`)
    res.json({
      columns: policy[entity],
      more: rows.length > 20,
      rows: rows.slice(0, 20).map(({ terms, ...row }) => row),
    })
  })
  router.get('/customers/:id', async (req, res) => {
    const actor = await security.requireActor(req, 'CLI_VER')
    const row = await db.cliente.findUniqueOrThrow({
      where: { id: numericId.parse(req.params.id) },
      include: {
        operaciones: {
          orderBy: { fecha: 'desc' },
          select: {
            id: true,
            fecha: true,
            total: true,
            anuladaEn: true,
            detalles: { select: { concepto: true, cantidad: true } },
          },
        },
      },
    })
    await readAudit(db, actor, 'CLIENTES', 'Cliente', 'CONSULTAR_CLIENTE', row.id)
    res.json({ ...row, operaciones: row.operaciones.map((o) => ({ ...o, id: Number(o.id) })) })
  })
  for (const method of ['post', 'put'] as const)
    router[method](method === 'post' ? '/customers' : '/customers/:id', async (req, res) => {
      const actor = await security.requireActor(req, method === 'post' ? 'CLI_CREAR' : 'CLI_EDITAR')
      const data = customer.parse(req.body)
      const key = 'id' in req.params ? numericId.parse(req.params.id) : undefined
      res.json(
        await transact(db, async (tx) => {
          const duplicates = await tx.cliente.count({
            where: {
              id: key ? { not: key } : undefined,
              OR: [
                { nombre: { equals: data.nombre, mode: 'insensitive' } },
                ...(data.telefono ? [{ telefono: data.telefono }] : []),
                ...(data.email ? [{ email: { equals: data.email, mode: 'insensitive' as const } }] : []),
              ],
            },
          })
          if (duplicates && req.query.accept !== '1')
            return { warning: 'Ya existe un cliente con el mismo nombre, teléfono o correo. ¿Guardar igualmente?' }
          if (
            data.documento &&
            (await tx.cliente.findFirst({
              where: { documento: data.documento, id: key ? { not: key } : undefined },
            }))
          )
            throw new DomainError('DUPLICADO', 'El DNI/CUIT ya está registrado.')
          const row = key
            ? await tx.cliente.update({ where: { id: key }, data })
            : await tx.cliente.create({ data })
          await audit(tx, actor, key ? 'EDITAR_CLIENTE' : 'ALTA_CLIENTE', row.id, row.nombre)
          return { id: row.id, name: row.nombre, code: 'C-' + row.id, email: row.email }
        }),
      )
    })
  router.post('/customers/:id/inactive', async (req, res) => {
    const actor = await security.requireActor(req, 'CLI_INACTIVAR')
    await transact(db, async (tx) => {
      const row = await tx.cliente.update({
        where: { id: numericId.parse(req.params.id), activo: true },
        data: { activo: false },
      })
      await audit(tx, actor, 'INACTIVAR_CLIENTE', row.id, row.nombre)
    })
    res.sendStatus(204)
  })
  router.get('/assignments', async (req, res) => {
    const actor = await security.requireActor(req, 'CLI_VER')
    const rows = await db.reasignacion.findMany({
      where: { aprobada: null },
      include: { cliente: true, operacion: { select: { contraparte: true } } },
    })
    await readAudit(db, actor, 'CLIENTES', 'Reasignacion', 'CONSULTAR_REASIGNACIONES', undefined, rows.length+' pendientes')
    res.json(
      rows.map((r) => ({
        id: r.id,
        sale: Number(r.operacionId),
        before: r.operacion.contraparte,
        after: r.cliente?.nombre,
        customerId: r.clienteId,
      })),
    )
  })
  router.post('/assignments', async (req, res) => {
    const actor = await security.requireActor(req, 'CLI_VER')
    const { sale, customerId } = z
      .strictObject({ sale: numericId, customerId: numericId.nullable() })
      .parse(req.body)
    await transact(db, async (tx) => {
      const row = await tx.operacionContable.findUniqueOrThrow({
        where: { id: BigInt(sale), tipo: 'VENTA', anuladaEn: null },
      })
      await activeCustomer(tx, customerId, (await readPolicy(tx)).policy.anonymous)
      if (row.clienteId === customerId) throw new DomainError('SIN_CAMBIO', 'El cliente ya está asignado.')
      const change = await tx.reasignacion.create({
        data: { operacionId: row.id, anterior: row.clienteId, clienteId: customerId, solicitante: actor.id },
      })
      await audit(
        tx,
        actor,
        'SOLICITAR_REASIGNACION',
        change.id,
        `Venta #${sale} · ${row.clienteId} → ${customerId}`,
        'Reasignacion',
      )
    })
    res.sendStatus(204)
  })
  router.post('/assignments/:id', async (req, res) => {
    await security.requireActor(req, 'CLI_VER')
    const actor = await security.requireActor(req, 'CLI_APROBAR')
    if (!actor.user.roles.some((name) => ['Auditor', 'Administrador'].includes(name)))
      throw new DomainError('PERMISO_DENEGADO', 'Requiere Auditor o Administrador.')
    const { approve } = z.strictObject({ approve: z.boolean() }).parse(req.body)
    await transact(db, async (tx) => {
      const row = await tx.reasignacion.update({
        where: { id: Number(id(req.params.id)), aprobada: null },
        data: { aprobada: approve, decididaPor: actor.id },
      })
      const detail = `Venta #${row.operacionId} · ${row.anterior} → ${row.clienteId}`
      await audit(
        tx,
        actor,
        approve ? 'APROBAR_REASIGNACION' : 'RECHAZAR_REASIGNACION',
        row.id,
        detail,
        'Reasignacion',
      )
      if (approve) {
        const target = await activeCustomer(tx, row.clienteId, (await readPolicy(tx)).policy.anonymous)
        await tx.operacionContable.update({
          where: { id: row.operacionId, tipo: 'VENTA', clienteId: row.anterior, anuladaEn: null },
          data: { clienteId: row.clienteId, contraparte: target?.nombre ?? null },
        })
        await audit(tx, actor, 'REASIGNAR_CLIENTE', Number(row.operacionId), detail, 'OperacionContable')
      }
    })
    res.sendStatus(204)
  })
  return router
}
