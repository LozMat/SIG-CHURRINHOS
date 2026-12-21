import type { Prisma, PrismaClient } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { defaults, differences, policySchema } from '../domain/policy'
import { DomainError } from '../domain/errors'
import { transact } from './prisma'
import { readAudit, writeAudit } from './security/audit'
import type { PrismaSecurityService } from './security/auth'

export async function readPolicy(tx: Prisma.TransactionClient) {
  const row = await tx.politicaComercial.findUnique({ where: { id: 1 } })
  return {
    revision: row?.version ?? 0,
    policy: row ? policySchema.parse(row.datos) : defaults,
  }
}
const actions = {
  edit: 'VAR_EDITAR',
  import: 'VAR_IMPORTAR',
  reset: 'VAR_RESTAURAR',
} as const
const update = z.strictObject({
  action: z.enum(['edit', 'import', 'reset']),
  revision: z.number().int().nonnegative(),
  policy: policySchema,
  confirmed: z.boolean(),
})
export function policyRouter(db: PrismaClient, security: PrismaSecurityService) {
  const router = Router()
  router.get('/', async (req, res) => {
    const actor = await security.requireActor(req, 'VAR_VER')
    const recipes = await db.receta.findMany({
      select: {
        idReceta: true,
        version: true,
        producto: {
          select: { item: { select: { nombre: true, codigo: true } } },
        },
      },
      orderBy: { idReceta: 'asc' },
    })
    const current=await readPolicy(db)
    await readAudit(db,actor,'VARIABLES','PoliticaComercial','CONSULTAR_VARIABLES',current.revision)
    res.json({
      ...current,
      recipes: recipes.map((r) => ({
        id: Number(r.idReceta),
        name: r.producto.item.nombre + ' · ' + r.producto.item.codigo + ' v' + r.version,
      })),
    })
  })
  router.get('/export', async (req, res) => {
    await security.requireActor(req, 'VAR_VER')
    const actor = await security.requireActor(req, 'VAR_EXPORTAR')
    const { policy, revision } = await readPolicy(db)
    await writeAudit(db, {
      actorId: actor.id,
      ip: actor.ip,
      module: 'VARIABLES',
      action: 'EXPORTAR',
      entity: 'PoliticaComercial',
      entityId: revision,
    })
    res.json(policy)
  })
  router.put('/', async (req, res) => {
    await security.requireActor(req, 'VAR_VER')
    const input = update.parse(req.body)
    const actor = await security.requireActor(req, actions[input.action])
    res.json(
      await transact(db, async (tx) => {
        const { revision, policy } = await readPolicy(tx)
        if (revision !== input.revision)
          throw new DomainError('CONFLICTO', 'Cambió la configuración. Volvé a abrir Variables internas.')
        const next = input.action === 'reset' ? defaults : input.policy
        const ids = Object.keys(next.recipes).map(BigInt)
        if (ids.length && (await tx.receta.count({ where: { idReceta: { in: ids } } })) !== ids.length)
          throw new DomainError('RECETA_INVALIDA', 'Hay excepciones de recetas inexistentes.')
        const changes = differences(policy, next)
        if (!input.confirmed && changes.some((c) => c.critical))
          throw new DomainError('CONFIRMAR', 'Confirmá los cambios críticos.')
        const data = { version: revision + 1, datos: next }
        await tx.politicaComercial.upsert({
          where: { id: 1 },
          create: { id: 1, ...data },
          update: data,
        })
        if (!changes.length) await writeAudit(tx, {actorId:actor.id,ip:actor.ip,module:'VARIABLES',
          action:actions[input.action],entity:'PoliticaComercial',entityId:data.version,detail:'Sin diferencias.'})
        for (const change of changes)
          await writeAudit(tx, {
            actorId: actor.id,
            ip: actor.ip,
            module: 'VARIABLES',
            action: actions[input.action],
            entity: 'PoliticaComercial',
            entityId: data.version,
            detail: JSON.stringify(change),
          })
        return { revision: data.version, policy: next }
      }),
    )
  })
  return router
}
