import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { hashPassword } from './credentials'
import { securityTestDatabaseUrl, startSecurityIntegration } from './integration-fixture'

it.skipIf(!securityTestDatabaseUrl)(
  'RF-A02-04 clave temporal solo para administración, revoca e impone renovación',
  async () => {
    const api = await startSecurityIntegration()
    const generate = () => 'Ra9-' + randomUUID()
    const email = randomUUID() + '@example.test'
    const initial = generate(),
      password = generate(),
      final = generate()
    try {
      const user = await api.db.usuario.create({
        data: {
          nombre: 'Temporal',
          nombreUsuario: email.slice(0, 20),
          email,
          passwordHash: await hashPassword(initial),
          estado: 'ACTIVO',
          emailVerificadoEn: new Date(),
        },
      })
      const admin = await api.login('admin'),
        before = await api.login(email, initial)
      const body = {
        action: 'setTemporaryPassword',
        userId: Number(user.idUsuario),
        password,
        passwordConfirmation: password,
        confirmed: true,
      }
      const change = (cookie: string, params: object = {}) =>
        api.request('/security/actions', { cookie, body: { ...body, ...params } })
      expect((await change(await api.login('vendedor'))).status).toBe(403)
      expect((await change(admin, { confirmed: false })).status).toBe(400)
      expect((await change(admin, { password: 'abc', passwordConfirmation: 'abc' })).status).toBe(400)
      await api.request('/auth/forgot-password', { body: { email } })
      const tokens = () => api.db.tokenUsuario.count({ where: { idUsuario: user.idUsuario, usadoEn: null } })
      expect(await tokens()).toBe(1)
      expect((await change(admin)).status).toBe(204)
      expect(await tokens()).toBe(0)
      const session = async (cookie: string) =>
        (await (await api.request('/auth/session', { cookie })).json()).user
      expect(await session(before)).toBeNull()
      const limited = await api.login(email, password)
      expect(await session(limited)).toMatchObject({ mustChangePassword: true })
      expect(await session(limited)).not.toHaveProperty('passwordHash')
      expect(
        (await api.request('/dashboard?area=general&from=2026-01-01&to=2026-02-01', { cookie: limited })).status,
      ).toBe(403)
      const replace = (value: string) =>
        api.request('/auth/change-password', {
          cookie: limited,
          body: { currentPassword: password, password: value, passwordConfirmation: value },
        })
      expect((await replace(password)).status).toBe(400)
      expect((await replace(final)).status).toBe(200)
      expect(await session(limited)).toBeNull()
      expect(await session(await api.login(email, final))).toMatchObject({ mustChangePassword: false })
      const rows = await api.db.eventoAuditoria.findMany({
        where: { idEntidadAfectada: user.idUsuario, entidadAfectada: 'Usuario' },
      })
      expect(rows.filter((e) => e.accion === 'ASIGNAR_CLAVE_TEMPORAL')).toHaveLength(1)
      for (const secret of [initial, password, final, user.passwordHash])
        expect(JSON.stringify(rows, (_, v) => (typeof v === 'bigint' ? String(v) : v))).not.toContain(secret)
    } finally {
      await api.finish()
    }
  },
  20000,
)
