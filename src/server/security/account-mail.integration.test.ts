import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { securityTestDatabaseUrl, startSecurityIntegration } from './integration-fixture'
import { createAccountMailer, renderAccountMail, tokenValidityMinutes, type AccountMailer } from './mail'
import { hashToken } from './credentials'

const appUrl = 'http://localhost:18443'
const password = { password: 'CuentaPrueba!2026', passwordConfirmation: 'CuentaPrueba!2026' }

it('genera dos formatos de correo, escapa el nombre y usa el enlace de cada propósito', () => {
  const message = { name: '<Luz & Juan>', email: 'luz@example.test', token: 'token-sintetico' }
  const invite = renderAccountMail(appUrl, { ...message, kind: 'INVITAR_USUARIO' })
  expect(invite.subject).toBe('Te invitaron a formar parte de SIG-Churrinhos')
  expect(invite.text).toContain('Hola, <Luz & Juan>.')
  expect(invite.html).toContain('Hola, &lt;Luz &amp; Juan&gt;.')
  expect(invite.html).not.toContain('<Luz & Juan>')
  expect(invite.text).toContain('vence en 24 horas')
  expect(invite.html).toContain('accept-invitation=token-sintetico')
  const reset = renderAccountMail(appUrl, { ...message, kind: 'RESTABLECER_PASSWORD' })
  expect(reset.subject).toContain('Recuperá tu contraseña')
  expect(reset.text).toContain('vence en 30 minutos')
  expect(reset.html).toContain('reset-password=token-sintetico')
})

it.skipIf(!securityTestDatabaseUrl)('activa, recupera, restablece, verifica y cambia contraseñas con propósitos separados', async () => {
  const messages: Parameters<AccountMailer>[0][] = []
  const smtp = process.env.SIG_TEST_SMTP_URL
  const mailpit = process.env.SIG_TEST_MAILPIT_URL
  const deliver = smtp ? createAccountMailer({ appUrl, smtpUrl: smtp, from: 'SIG-Churrinhos <cuentas@example.test>' }) : undefined
  const api = await startSecurityIntegration(async (message) => {
    messages.push(message)
    await deliver?.(message)
  })
  const identity = () => {
    const username = `qa-mail-${randomUUID().slice(0, 10)}`
    return { name: '<Luz & Juan>', username, email: `${username}@example.test` }
  }

  async function verifyMailpit(email: string, subject: string, action: string) {
    if (!mailpit) return
    type Summary = { ID: string; Subject: string; To: { Address: string }[] }
    const list = await fetch(new URL('/api/v1/messages', mailpit))
    expect(list.status).toBe(200)
    const { messages: actual } = await list.json() as { messages: Summary[] }
    const entry = actual.find((row) => row.Subject === subject && row.To.some((to) => to.Address === email))
    expect(entry).toBeDefined()
    const response = await fetch(new URL(`/api/v1/message/${entry!.ID}`, mailpit))
    expect(response.status).toBe(200)
    const received = await response.json() as { Text: string; HTML: string }
    expect(received.Text).toContain('Hola, <Luz & Juan>.')
    expect(received.HTML).toContain('Hola, &lt;Luz &amp; Juan&gt;.')
    expect(received.HTML).toContain(action)
    expect(received.HTML).not.toContain(password.password)
  }

  async function post(path: string, body: object, code = 200, cookie?: string) {
    const response = await api.request(path, { cookie, body })
    expect(response.status, await response.clone().text()).toBe(code)
    return response
  }

  try {
    const admin = await api.login('admin')
    const pending = identity()
    await post('/auth/register', { ...pending, ...password }, 201)
    const account = await api.db.usuario.findUniqueOrThrow({ where: { email: pending.email } })
    await post('/security/actions', { action: 'resetUserPassword', userId: Number(account.idUsuario) }, 204, admin)
    expect(messages.at(-1)?.kind).toBe('VERIFICAR_EMAIL')
    expect((await api.db.usuario.findUniqueOrThrow({ where: { email: pending.email } })).passwordHash).toBe(account.passwordHash)
    await post('/auth/verify-email', {token:messages[0].token},400)
    await post('/auth/verify-email', {token:messages.at(-1)!.token})
    messages.length = 0
    const invited = identity()
    await post('/security/actions', { action: 'createUser', ...invited }, 204, admin)
    const invitation = messages.at(-1)!
    expect(invitation).toMatchObject({ email: invited.email, kind: 'INVITAR_USUARIO' })
    await verifyMailpit(invited.email, 'Te invitaron a formar parte de SIG-Churrinhos', 'Aceptar invitación')
    const original = await api.db.tokenUsuario.findUniqueOrThrow({ where: { tokenHash: hashToken(invitation.token) } })
    expect(original.expiraEn.getTime() - original.creadoEn.getTime()).toBeCloseTo(tokenValidityMinutes.INVITAR_USUARIO * 60_000, -3)
    await post('/auth/forgot-password', { email: invited.email })
    expect(messages).toHaveLength(1)
    await post('/auth/reset-password', { ...password, token: invitation.token }, 400)
    await api.db.tokenUsuario.update({ where: { idToken: original.idToken }, data: { expiraEn: new Date(0) } })
    const expired = await post('/auth/accept-invitation', { ...password, token: invitation.token }, 400)
    expect(await expired.json()).toMatchObject({ code: 'TOKEN_INVALIDO', message: expect.stringContaining('invitación venció') })
    await post('/security/actions', { action: 'resetUserPassword', userId: Number(original.idUsuario) }, 204, admin)
    const renewed = messages.at(-1)!
    expect(renewed).toMatchObject({ email: invited.email, kind: 'INVITAR_USUARIO' })
    const acceptance = { ...password, token: renewed.token }
    const simultaneous = await Promise.all([api.request('/auth/accept-invitation', { body: acceptance }), api.request('/auth/accept-invitation', { body: acceptance })])
    expect(simultaneous.map(({ status }) => status).sort()).toEqual([200, 400])
    const session = await api.login(invited.username, password.password)

    await post('/auth/forgot-password', { email: invited.email })
    const recovery = messages.at(-1)!
    expect(recovery.kind).toBe('RESTABLECER_PASSWORD')
    await verifyMailpit(invited.email, 'Recuperá tu contraseña en SIG-Churrinhos', 'Recuperar contraseña')
    await post('/auth/accept-invitation', { ...password, token: recovery.token }, 400)
    await post('/auth/reset-password', { ...password, token: recovery.token })
    await post('/auth/reset-password', { ...password, token: recovery.token }, 400)
    expect(await (await api.request('/auth/session', { cookie: session })).json()).toEqual({ user: null })

    await post('/security/actions', { action: 'resetUserPassword', userId: Number(original.idUsuario) }, 204, admin)
    const administrative = messages.at(-1)!
    expect(administrative.kind).toBe('RESTABLECER_PASSWORD_ADMIN')
    await post('/auth/reset-password', { ...password, token: administrative.token }, 400)
    await post('/auth/reset-admin-password', { ...password, token: administrative.token })
    const renewedSession = await api.login(invited.username, password.password)
    await post('/auth/change-password', { ...password, currentPassword: password.password }, 200, renewedSession)
    expect(messages).toHaveLength(4)

    await post('/auth/register', { ...identity(), ...password }, 201)
    const verification = messages.at(-1)!
    expect(verification.kind).toBe('VERIFICAR_EMAIL')
    await post('/auth/verify-email', { token: verification.token })
    await post('/auth/verify-email', { token: verification.token }, 400)
  } finally {
    await api.finish()
  }
}, 25_000)
