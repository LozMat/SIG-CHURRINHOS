import { it, expect } from 'vitest'
import { defaults } from '../domain/policy'
import { securityTestDatabaseUrl, startSecurityIntegration } from './security/integration-fixture'

it.skipIf(!securityTestDatabaseUrl)(
  'I/J · restaura excepciones y separa variables de Seguridad',
  async () => {
    const { request, login, db, finish } = await startSecurityIntegration()
    const cookie = await login('admin')
    const account = await db.usuario.findUniqueOrThrow({
      where: { nombreUsuario: 'stock' },
    })
    const grants = await db.permiso.findMany({
      where: { codigo: { in: ['VAR_VER', 'VAR_EDITAR'] } },
    })
    const actor = { idUsuario: account.idUsuario }
    const get = async () => (await request('/policy', { cookie })).json()
    const base = await get()
    const save = async (policy: unknown, action = 'edit', session = cookie, confirmed = true) =>
      request('/policy', {
        cookie: session,
        method: 'PUT',
        body: { action, revision: (await get()).revision, policy, confirmed },
      })
    try {
      await db.usuarioPermiso.createMany({
        data: grants.map((p) => ({ ...actor, idPermiso: p.idPermiso })),
      })
      const stock = await login('stock')
      const a = {
        ...defaults,
        waste: 10,
        recipes: { [base.recipes[0].id]: 15 },
      }
      expect((await save(a, 'edit', stock)).ok).toBe(true)
      const exported = await (await request('/policy/export', { cookie })).json()
      expect(exported).toEqual(a)
      expect((await save({ ...defaults, waste: 20, approval: true }, 'edit', stock, false)).status).toBe(409)
      expect((await save({ ...defaults, waste: 20, approval: true }, 'edit', stock)).ok).toBe(true)
      expect((await request('/security', { cookie: stock })).status).toBe(403)
      expect((await save(a, 'import', stock)).status).toBe(403)
      expect((await save(exported, 'import')).ok).toBe(true)
      for (const bad of [
        { ...a, role: 'admin' },
        { ...a, reasons: undefined },
        { ...a, limit: 0 },
        { ...a, recipes: { 999999999: 1 } },
        { ...a, version: 2 },
      ]) {
        expect((await save(bad, 'import')).ok).toBe(false)
      }
      expect((await get()).policy).toEqual(a)
      expect(await db.eventoAuditoria.count({ where: { accion: 'VAR_IMPORTAR' } })).toBeGreaterThan(0)
      const stale = await get()
      expect((await save(defaults, 'reset')).ok).toBe(true)
      expect((await get()).policy).toEqual(defaults)
      const conflict = await request('/policy', {
        cookie,
        method: 'PUT',
        body: { action: 'edit', revision: stale.revision, policy: a, confirmed: true },
      })
      expect(conflict.status).toBe(409)
      expect((await get()).policy).toEqual(defaults)
      await db.usuarioPermiso.deleteMany({
        where: { ...actor, permiso: { codigo: 'VAR_EDITAR' } },
      })
      expect((await save(defaults, 'edit', stock)).status).toBe(403)
    } finally {
      await save(base.policy)
      await db.usuarioPermiso.deleteMany({
        where: { ...actor, idPermiso: { in: grants.map((p) => p.idPermiso) } },
      })
      await finish()
    }
  },
  20000,
)
