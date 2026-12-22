import { randomUUID } from 'node:crypto'
import { it, expect } from 'vitest'
import { hashToken } from './credentials'
import { securityTestDatabaseUrl, startSecurityIntegration } from './integration-fixture'

it.skipIf(!securityTestDatabaseUrl)(
  'RF-A02-01 respuesta uniforme, elegibilidad, rotación y uso único',
  async () => {
    const sent: string[] = []
    const api = await startSecurityIntegration(async ({ token }) => {
      sent.push(token)
    })
    const email = randomUUID() + '@example.test'
    const credentials = { password: 'Luz-' + randomUUID(), passwordConfirmation: '' }
    credentials.passwordConfirmation = credentials.password
    const post = (path: string, body: unknown) => api.request('/auth/' + path, { body })
    // Un cliente público no puede activar los mensajes privados en el cuerpo de la solicitud.
    const forgot = (email: string) => post('forgot-password', { email, recoveryHints: true })
    const reset = (token: string) => post('reset-password', { ...credentials, token })
    try {
      expect((await forgot('error')).status).toBe(400)
      const count = await api.db.tokenUsuario.count()
      const absent = await forgot(email)
      expect(absent.status).toBe(200)
      const uniform = await absent.json()
      expect(uniform).toEqual({ message: expect.stringContaining('Si la cuenta está habilitada') })
      expect(await api.db.tokenUsuario.count()).toBe(count)
      expect(sent).toHaveLength(0)
      const user = await api.db.usuario.create({
        data: {
          nombre: 'Rosario',
          nombreUsuario: email.slice(0, 20),
          email,
          passwordHash: 'inaccesible',
          estado: 'INACTIVO',
          emailVerificadoEn: new Date(),
        },
      })
      expect(await (await forgot(email)).json()).toEqual(uniform)
      expect(sent).toHaveLength(0)
      await api.db.usuario.update({ where: { email }, data: { estado: 'ACTIVO' } })
      const ok = await forgot('  ' + email.toUpperCase() + '  ')
      expect(await ok.json()).toEqual(uniform)
      expect(await (await forgot(email)).json()).toEqual(uniform)
      expect(sent).toHaveLength(1)
      const old = { tokenHash: hashToken(sent[0]) }
      await api.db.tokenUsuario.update({ where: old, data: { creadoEn: new Date(0) } })
      await forgot(email)
      expect((await reset(sent[0])).status).toBe(400)
      await api.db.tokenUsuario.update({
        where: { tokenHash: hashToken(sent[1]) },
        data: { expiraEn: new Date(0), creadoEn: new Date(0) },
      })
      expect((await reset(sent[1])).status).toBe(400)
      expect((await reset('a'.repeat(43))).status).toBe(400)
      await forgot(email)
      expect((await reset(sent[2])).status).toBe(200)
      expect((await reset(sent[2])).status).toBe(400)
      await api.login(email, credentials.password)
      const events = await api.db.eventoAuditoria.findMany({
        where: { idEntidadAfectada: user.idUsuario, accion: 'SOLICITAR_RESTABLECIMIENTO' },
      })
      expect(events.some((e) => e.resultado === 'RECHAZADO')).toBe(true)
      expect(events.filter((e) => e.resultado === 'OK')).toHaveLength(3)
      for (let i = 0; i < 5; i++) await forgot(email)
      expect((await forgot(email)).status).toBe(429)
    } finally {
      await api.finish()
    }
  },
  20000,
)

it.skipIf(!securityTestDatabaseUrl)('en desarrollo solo ofrece registrarse cuando el correo no existe', async () => {
  const sent: string[] = []
  const api = await startSecurityIntegration(async ({ email }) => { sent.push(email) }, { recoveryHints: true })
  const email = randomUUID() + '@example.test'
  const forgot = async () => {
    const response = await api.request('/auth/forgot-password', { body: { email: '  ' + email.toUpperCase() + ' ' } })
    expect(response.status).toBe(200)
    return response.json()
  }
  try {
    const before = await api.db.tokenUsuario.count()
    expect(await forgot()).toEqual({ message: expect.stringContaining('no está registrado'), offerRegistration: true })
    await api.db.usuario.create({
      data: { nombre: 'Prueba', nombreUsuario: email.slice(0, 20), email, passwordHash: 'inaccesible', estado: 'ACTIVO' },
    })
    expect(await forgot()).toEqual({ message: expect.stringContaining('Consultá con Administración') })
    await api.db.usuario.update({ where: { email }, data: { estado: 'INACTIVO', emailVerificadoEn: new Date() } })
    expect(await forgot()).toEqual({ message: expect.stringContaining('Consultá con Administración') })
    expect(await api.db.tokenUsuario.count()).toBe(before)
    expect(sent).toHaveLength(0)
    await api.db.usuario.update({ where: { email }, data: { estado: 'ACTIVO' } })
    expect(await forgot()).toEqual({ message: expect.stringContaining('Revisá tu correo') })
    expect(await forgot()).toEqual({ message: expect.stringContaining('hace menos de un minuto') })
    expect(sent).toEqual([email])
    expect(await api.db.tokenUsuario.count()).toBe(before + 1)
  } finally {
    await api.finish()
  }
})
