import 'dotenv/config'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { DEMO_PASSWORD } from '../src/server/security/seed.ts'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const portable = process.env.SIG_PORTABLE_CHROMIUM
  ? (await import(require.resolve('@sparticuz/chromium'))).default
  : null
const url = new URL(process.env.SIG_BROWSER_URL ?? 'http://127.0.0.1:8443')
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname))
const browser = await chromium.launch(
  portable ? { args: portable.args, executablePath: await portable.executablePath() } : {},
)
const page = await browser.newPage({ viewport: { width: 1440, height: 940 }, locale: 'es-AR' })
page.setDefaultTimeout(15000)
const errors = []
page.on('pageerror', e => errors.push(e.message))
const button = name => page.getByRole('button', { name, exact: typeof name === 'string' })
const main = page.locator('main')
const focused = main.locator(':focus')
async function visibleFocus() {
  await focused.waitFor()
  const bounds = await main.boundingBox()
  const box = await focused.boundingBox()
  assert.ok(box.y >= bounds.y - 1 && box.y < bounds.y + bounds.height - 20, 'Foco fuera de pantalla')
}
async function check(trigger, close, label) {
  await trigger.click()
  await main.locator('[tabindex="-1"]:focus').waitFor()
  await visibleFocus()
  assert.equal(await focused.getAttribute('tabindex'), '-1', label)
  await button(close).first().click()
  await visibleFocus()
  assert.ok(await trigger.evaluate(el => el === document.activeElement), label)
  console.log(label, 'OK')
}
try {
  await page.goto(url.origin)
  await page.locator('[name=identifier]').fill('admin')
  await page.locator('[name=password]').fill(DEMO_PASSWORD)
  await button('Ingresar').click()
  await button(/^Producción/).first().click()
  const lots = button('Ver lote')
  await lots.first().waitFor()
  for (const width of [1440, 390]) {
    await page.setViewportSize({width, height: 800})
    for (const trigger of [lots.last(), lots.first(), lots.last(), lots.last()]) {
      const code = await trigger.locator('xpath=ancestor::tr/td[1]').innerText()
      await trigger.click()
      await visibleFocus()
      assert.equal(await focused.getAttribute('aria-label'), 'Detalle del lote ' + code)
      assert.ok(await button('Cerrar detalle').evaluate(el => el.getBoundingClientRect().top < innerHeight))
    }
    if (process.env.SIG_SCREEN_DIR) await page.screenshot({path: process.env.SIG_SCREEN_DIR + '/lote-' + width + '.png'})
    const title = await focused.locator('h2').first().boundingBox()
    assert.ok(title.x >= 0 && title.x + title.width <= width, 'Título del lote fuera de pantalla')
    assert.ok(await main.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Desborde del panel')
    await button('Cerrar detalle').click()
    await visibleFocus()
    assert.ok(await lots.last().evaluate(el => el === document.activeElement))
    console.log(width, 'lotes OK')
  }
  await page.setViewportSize({width:1440, height:800})
  await check(button('Nuevo lote'), 'Volver', 'Nuevo lote')
  await button('Recetas').click()
  await check(button('Crear nueva versión').last(), 'Cancelar', 'Recetas')
  await button(/^Stock/).first().click()
  await button('Productos').click()
  await check(button('Editar').last(), 'Cancelar', 'Productos')
  await button('Materias primas').click()
  await check(button('Editar').last(), 'Cancelar', 'Materias primas')
  await button('Historial').last().click()
  await main.getByRole('region', {name:'Historial de stock'}).and(focused).waitFor()
  await visibleFocus()
  await check(button('Nuevo movimiento'), 'Volver', 'Stock')
  await button(/^Contabilidad/).first().click()
  await button('Operaciones').click()
  await check(button(/^(Venta|Compra) #/).last(), 'Cerrar detalle', 'Operaciones')
  await button('Movimientos').click()
  await check(main.locator('tbody tr td:nth-child(2) button').last(), 'Cerrar detalle', 'Movimientos')
  await button('Balances').click()
  await check(main.locator('tbody tr td:first-child button').last(), 'Cerrar detalle', 'Balances')
  await button(/^Clientes/).first().click()
  const search = page.getByRole('combobox', {name:'Buscar cliente'})
  await search.click()
  await page.getByRole('option').first().click()
  await button('Reasignar').last().click()
  await visibleFocus()
  assert.ok(await focused.getByRole('heading', { name: 'Reasignar una venta finalizada' }).isVisible())
  assert.ok(await page.getByLabel('Venta n.º').inputValue())
  console.log('Reasignación OK')
  await button(/^Seguridad/).first().click()
  await button('Roles y permisos').click()
  await check(button('Editar').last(), 'Cancelar', 'Roles')
  await button('Acceso por usuario').click()
  await button(/^Editar accesos de/).last().click()
  await page.getByRole('dialog').waitFor()
  await button('Cancelar').click()
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
