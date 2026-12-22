// Solo contra una instancia local de prueba, con seed demo y Mailpit aislado.
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { DEMO_PASSWORD } from '../src/server/security/seed.ts'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const url = new URL(process.env.SIG_BROWSER_URL)
const mail = new URL(process.env.SIG_TEST_MAILPIT_URL)
for (const target of [url, mail])
  assert.ok(target.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(target.hostname))
const chrome = process.env.SIG_PORTABLE_CHROMIUM
  ? (await import(require.resolve('@sparticuz/chromium'))).default
  : null
const browser = await chromium.launch(
  chrome ? { args: chrome.args, executablePath: await chrome.executablePath() } : {},
)
const page = await browser.newPage({
  viewport: { width: 1440, height: 950 },
  locale: 'es-AR',
  timezoneId: 'Asia/Tokyo',
})
page.setDefaultTimeout(9000)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
const field = (name) => page.locator('[name=' + name + ']')
const username = 'qa-' + randomUUID().slice(0, 9)
const email = username + '@example.test'
const password = () => 'Tmp9!' + randomUUID()
async function start() {
  await page.context().clearCookies()
  await page.goto(url.origin)
  await field('identifier').waitFor()
  assert.equal(await page.getByText('Reenviar verificación').count(), 0)
}
async function login(user = 'admin', pwd = DEMO_PASSWORD, temporary = false) {
  await start()
  await field('identifier').fill(user)
  await field('password').fill(pwd)
  await field('password').press('Enter')
  await (temporary ? field('currentPassword') : page.locator('aside')).waitFor()
}
async function choosePassword(value, action) {
  await field('password').fill(value)
  await field('passwordConfirmation').fill(value)
  await button(action).click()
}
async function openMail(key) {
  for (let i = 0; i < 30; i++) {
    const { messages } = await (await fetch(new URL('/api/v1/messages', mail))).json()
    for (const m of messages.filter((m) => m.To.some((t) => t.Address === email))) {
      const { Text } = await (await fetch(new URL('/api/v1/message/' + m.ID, mail))).json()
      const link = Text.split(/\s+/).find((s) => s.startsWith(url.origin + '/?' + key + '='))
      if (link) {
        await page.context().clearCookies()
        await page.goto(link)
        return
      }
    }
    await delay(150)
  }
  throw new Error('Falta correo de ' + key)
}
const shot = async (name) => {
  if (process.env.SIG_SCREEN_DIR) await page.screenshot({ path: process.env.SIG_SCREEN_DIR + '/' + name + '.png' })
}
try {
  await start()
  await button('Olvidé mi contraseña').click()
  await field('email').fill(email)
  await button('Enviar enlace').click()
  const privateHints = process.env.SIG_TEST_RECOVERY_HINTS === '1'
  const uniform = /Si la cuenta está habilitada/
  await page.getByRole('status').filter({ hasText: privateHints ? /no está registrado/ : uniform }).waitFor()
  if (privateHints) {
    await shot('correo-no-registrado')
    await button('Corregir correo').click()
    assert.equal(await field('email').inputValue(), email)
    await button('Enviar enlace').click()
    await button('Registrarme').click()
    await page.getByRole('heading', { name: 'Crear cuenta' }).waitFor()
    assert.equal(await field('email').inputValue(), email)
  }
  const inbox = await (await fetch(new URL('/api/v1/messages', mail))).json()
  assert.ok(!inbox.messages.some((m) => m.To.some((t) => t.Address === email)))
  console.log('Recuperación sin cuenta y sin envío OK')
  await login()
  await button(/^Panel de gestión/)
    .first()
    .click()
  await page.getByRole('combobox', { name: 'Período', exact: true }).selectOption('year')
  await page.getByLabel('Tipo de artículo').selectOption('PRODUCTO_TERMINADO')
  await page.getByLabel('Operación contable').selectOption('VENTA')
  await page.getByLabel('Estado de la operación').selectOption('VIGENTE')
  const product = page.getByRole('combobox', { name: 'Producto', exact: true })
  await product.fill('chocol')
  await page
    .getByRole('option', { name: /chocolate/i })
    .first()
    .click()
  await button('Aplicar filtros').click()
  await page.getByText('Participación por producto').waitFor()
  await shot('indicadores')
  await button(/^Stock/)
    .first()
    .click()
  await button('Indicadores').click()
  await page.locator('[data-indicator=stock]').click()
  await page.getByText('Artículos activos', { exact: true }).waitFor()
  assert.match(await product.inputValue(), /chocolate/i)
  assert.equal(await page.getByRole('combobox', { name: 'Período', exact: true }).inputValue(), 'year')
  assert.equal(await page.getByLabel('Operación contable').count(), 0)
  await button('Limpiar filtros').click()
  assert.equal(await page.getByLabel('Tipo de artículo').inputValue(), '')
  await button(/^Panel de gestión/)
    .first()
    .click()
  assert.equal(await page.getByLabel('Operación contable').inputValue(), '')
  await page.setViewportSize({ width: 390, height: 844 })
  await button('Aplicar filtros').click()
  await page.getByText('Participación por producto').waitFor()
  assert.ok(await page.locator('main').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await page.setViewportSize({ width: 1440, height: 950 })
  console.log('Paneles, filtros compatibles y limpieza OK')
  await button(/^Seguridad/)
    .first()
    .click()
  assert.equal(await button('Mi contraseña').count(), 0)
  await button('Invitar usuario').click()
  await field('name').fill('Prueba Rosario')
  await field('username').fill(username)
  await field('email').fill(email)
  await button('Enviar invitación').click()
  await page.getByText(/Invitación enviada/).waitFor()
  await openMail('accept-invitation')
  await choosePassword(password(), 'Aceptar invitación')
  await button('Continuar').click()
  await button('Olvidé mi contraseña').click()
  await field('email').fill(email.toUpperCase())
  await button('Enviar enlace').click()
  await page.getByRole('status').filter({ hasText: privateHints ? /Revisá tu correo/ : uniform }).waitFor()
  assert.equal(await button('Registrarme').count(), 0)
  await openMail('reset-password')
  const recovered = password()
  await choosePassword(recovered, 'Guardar contraseña')
  await button('Continuar').click()
  await login(username, recovered)
  console.log('Invitación, recuperación, Mailpit y acceso OK')
  await login()
  await button(/^Seguridad/)
    .first()
    .click()
  await page.getByLabel('Buscar usuario').fill(username)
  await button('Cambiar contraseña').click()
  const target = page.getByRole('dialog').getByRole('combobox')
  await page.getByRole('dialog').getByText('@' + username, { exact: true }).waitFor()
  await button('Cancelar').click()
  await button('Cambiar contraseña manualmente').click()
  assert.equal(await target.inputValue(), '')
  await target.fill(email)
  const option = page.getByRole('option', { name: new RegExp(username) })
  await option.waitFor()
  if (process.env.SIG_SCREEN_DIR) await page.getByRole('dialog').screenshot({ path: process.env.SIG_SCREEN_DIR + '/buscar-cuenta.png' })
  await option.click()
  await field('password').fill(password())
  await target.fill(username)
  assert.equal(await field('password').count(), 0)
  await target.press('ArrowDown')
  await target.press('Enter')
  assert.equal(await field('password').inputValue(), '')
  await field('password').focus()
  if (process.env.SIG_SCREEN_DIR) await page.getByRole('dialog').screenshot({ path: process.env.SIG_SCREEN_DIR + '/clave-manual.png' })
  const temp = password()
  const submitted = page.waitForResponse('**/api/security/actions')
  await choosePassword(temp, 'Confirmar restablecimiento')
  const response = await submitted
  assert.equal(response.status(), 204)
  const correlation = response.headers()['x-correlation-id']
  assert.ok(correlation)
  await button('Auditoría').click()
  const detail = page.getByRole('cell').filter({ hasText: 'Panel general' }).first()
  await detail.waitFor()
  assert.match(await detail.innerText(), /\d{2}\/\d{2}\/\d{4}/)
  assert.doesNotMatch(await detail.innerText(), /[{}]/)
  await field('correlationId').fill(correlation)
  await button('Aplicar filtros').click()
  await page.getByText(correlation, { exact: true }).waitFor()
  await page.getByText('Cambios vinculados', { exact: true }).first().click()
  await page.getByRole('row', { name: 'clave temporal No Sí', exact: true }).waitFor()
  assert.ok(!(await page.locator('main').innerText()).includes(temp))
  assert.doesNotMatch(await page.locator('main').innerText(), /\d{4}-\d{2}-\d{2}T\d{2}:/)
  await shot('auditoria')
  await login(username, temp, true)
  assert.equal(await page.locator('aside').count(), 0)
  await field('currentPassword').fill(temp)
  const final = password()
  await choosePassword(final, 'Cambiar contraseña')
  await field('identifier').waitFor()
  await login(username, final)
  assert.deepEqual(errors, [])
  console.log('Clave temporal, auditoría por correlación, renovación y acceso OK')
} finally {
  await browser.close()
}
