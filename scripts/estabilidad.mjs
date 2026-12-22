import 'dotenv/config'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import pg from 'pg'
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
const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
const exceptions = [],
  errors = [],
  requests = []
let fault = false
page.on('pageerror', (e) => exceptions.push(e.name))
page.on('console', (m) => {
  if (!fault && m.type() === 'error') errors.push(m.type())
})
page.on('response', (r) => {
  const endpoint = new URL(r.url())
  if (endpoint.pathname.startsWith('/api/')) {
    assert.equal(endpoint.origin, url.origin)
    requests.push(r.status())
    if (!fault && r.status() >= 400) errors.push(r.status())
  }
})
const queries = []
page.on('request', (request) => {
  const path = new URL(request.url()).pathname
  if (['/api/dashboard', '/api/security', '/api/stock'].includes(path)) queries.push(path)
})
const button = (name) => page.getByRole('button', { name, exact: true })
const nav = async (name) =>
  page
    .locator('aside')
    .getByRole('button', { name: new RegExp('^' + name) })
    .first()
    .click()
const root = page.locator('main')
async function check(label) {
  await page.waitForFunction(
    () => document.querySelector('main') && !document.querySelector('main').innerText.includes('Cargando'),
  )
  await page.waitForTimeout(180)
  assert.ok((await root.innerText()).trim().length > 15, label)
  assert.equal(await root.locator('[role=alert]').count(), 0, label)
  assert.deepEqual(exceptions, [])
  assert.deepEqual(errors, [])
  console.log('OK', label, 'canvas', await root.locator('canvas').count())
}
async function capture(name) {
  if (process.env.SIG_SCREEN_DIR)
    await page.screenshot({
      path: process.env.SIG_SCREEN_DIR + '/' + name + '.png',
      ...(name === 'panel' ? { clip: { x: 0, y: 0, width: 1440, height: 710 } } : {}),
      maskColor: '#475569',
      mask: [
        page.locator('canvas'),
        page.locator('header button[aria-label="Mi cuenta"]'),
        page.locator('aside > div:last-child'),
        page.locator('dd'),
      ],
    })
}
async function login(user) {
  await page.goto(url.origin)
  await page.locator('[name=identifier]').fill(user)
  await page.locator('[name=password]').fill(DEMO_PASSWORD)
  await page.locator('[name=password]').press('Enter')
  await page.locator('aside').waitFor()
}
const dashboard = '**/api/dashboard?*'
const loaded = async () => {
  const accounting = root.locator('[data-indicator=accounting]')
  await accounting.waitFor()
  if (await accounting.getAttribute('aria-expanded') === 'false') await accounting.click()
  await page.getByText(/^Participación por (producto|materia prima)$/).waitFor()
}
async function changePeriod() {
  const period = page.getByRole('combobox', { name: 'Período', exact: true })
  await period.selectOption((await period.inputValue()) === 'year' ? 'current' : 'year')
  await button('Aplicar filtros').click()
}
async function failOnce(response, message) {
  await page.route(dashboard, (r) => r.fulfill(response))
  await changePeriod()
  await page.getByRole('alert').filter({ hasText: message }).waitFor()
  await page.unroute(dashboard)
  await button('Reintentar').click()
  await loaded()
  console.log('Recuperación', message)
}
try {
  assert.ok(['127.0.0.1', 'localhost'].includes(new URL(process.env.DATABASE_URL).hostname))
  await db.connect()
  await login('admin')
  await nav('Panel de gestión')
  await loaded()
  const period = page.getByRole('combobox', { name: 'Período', exact: true })
  const historyResponse = page.waitForResponse(response => {
    const url = new URL(response.url())
    return url.pathname === '/api/dashboard' && url.searchParams.get('history') === '1'
  })
  await period.selectOption({ label: 'Histórico' })
  await button('Aplicar filtros').click()
  const historical = await historyResponse
  assert.equal(historical.status(), 200)
  const parameters = new URL(historical.url()).searchParams
  assert.ok(!parameters.has('from') && !parameters.has('to'))
  const all = await historical.json()
  const totals = await db.query(`SELECT
    (SELECT count(*)::int FROM produccion) AS lotes,
    (SELECT count(*)::int FROM operacion_contable WHERE tipo='VENTA' AND "anuladaEn" IS NULL) AS ventas`)
  assert.equal(all.production.count, totals.rows[0].lotes)
  assert.equal(all.accounting.trade.sales.count, totals.rows[0].ventas)
  await root.getByText('Todas las fechas', { exact: false }).first().waitFor()
  await loaded()
  console.log('Histórico coincide con PostgreSQL', totals.rows[0])
  await period.selectOption('current')
  await button('Aplicar filtros').click()
  await loaded()
  await check('Panel general')
  queries.length = 0
  const ingredients = page.waitForResponse((r) => r.url().includes('kind=MATERIA_PRIMA') && r.ok())
  await page.getByLabel('Tipo de artículo').selectOption('MATERIA_PRIMA')
  await button('Aplicar filtros').click()
  const materialData = await (await ingredients).json()
  const trade = materialData.accounting.trade
  assert.equal(trade.purchasesByMaterial, true)
  assert.ok(trade.purchases.total > 0)
  assert.equal(trade.purchases.total, trade.distribution[0].total)
  await root.locator('canvas[aria-label="Participación por materia prima"]').waitFor()
  const session = page.waitForResponse((r) => r.url().endsWith('/api/auth/session'))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await session
  await check('Materias primas y foco')
  assert.deepEqual(queries, ['/api/dashboard'])
  if (process.env.SIG_SCREEN_DIR)
    await root
      .getByText('Participación por materia prima', { exact: true })
      .locator('xpath=ancestor::section[1]')
      .screenshot({
        path: process.env.SIG_SCREEN_DIR + '/materias.png',
        mask: [root.locator('ul')],
        maskColor: '#475569',
      })
  await button('Limpiar filtros').click()
  await page.getByText('Participación por producto', { exact: true }).waitFor()
  await capture('panel')
  if (process.env.SIG_SCREEN_DIR)
    await root
      .locator('canvas[aria-label="Estado de las existencias"]')
      .screenshot({ path: process.env.SIG_SCREEN_DIR + '/grafico.png' })
  // Chromium puede retirar el iframe en afterprint antes de que Playwright lo vea.
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const frame = document.querySelector('iframe[title^="Reporte de"]')
      if (!frame) return
      frame.contentWindow.addEventListener(
        'beforeprint',
        () => {
          document.body.dataset.printed = String(frame.contentDocument.querySelectorAll('main img').length)
        },
        { once: true },
      )
      observer.disconnect()
    })
    observer.observe(document.body, { childList: true })
  })
  const prepared = page.waitForResponse((r) => r.url().endsWith('/api/reports/prepare'))
  await button('Exportar PDF').first().click()
  assert.ok((await prepared).ok())
  await page.waitForFunction(() => Number(document.body.dataset.printed) > 0)
  console.log('Reporte preparado con gráfico OK')
  const metric = (label) =>
    root.locator('dt').filter({ hasText: label }).locator('..').locator('dd').first().innerText()
  const active = await db.query('SELECT count(*) FROM item_inventariable WHERE activo')
  assert.equal(Number(await metric('Artículos activos')), Number(active.rows[0].count))
  for (const [type, label] of [
    ['VENTA', 'Ventas confirmadas'],
    ['COMPRA', 'Compras confirmadas'],
  ]) {
    const req = page.waitForResponse(
      (r) => r.url().includes('/api/dashboard?') && r.url().includes('operation=' + type) && r.ok(),
    )
    await page.getByLabel('Operación contable').selectOption(type)
    await button('Aplicar filtros').click()
    const response = await req
    const query = new URL(response.url()).searchParams
    const result = await db.query(
      'SELECT coalesce(sum(total),0) AS total FROM operacion_contable WHERE tipo=$1 AND fecha BETWEEN $2 AND $3 AND "anuladaEn" IS NULL',
      [type, query.get('from'), query.get('to')],
    )
    await loaded()
    const displayed = await metric(label)
    assert.ok(
      Number(displayed.replace(/[^0-9,]/g, '').replace(',', '.')) === Number(result.rows[0].total),
      'importe visible vs SQL',
    )
    await check(type + ' y SQL')
  }
  await changePeriod()
  await loaded()

  for (const [name, tabs] of Object.entries({
    Stock: ['Planillas mensuales', 'Productos', 'Materias primas', 'Movimientos', 'Indicadores'],
    Producción: ['Lotes', 'Recetas', 'Indicadores'],
    Contabilidad: ['Operaciones', 'Movimientos', 'Balances', 'Balance general', 'Indicadores'],
    Clientes: [],
    'Variables internas': [],
    Seguridad: ['Usuarios', 'Roles y permisos', 'Acceso por usuario', 'Sesiones y política', 'Auditoría'],
  })) {
    // Al recargar, el administrador ya está en Seguridad. Probamos un ingreso real.
    if (name === 'Seguridad') {
      await nav('Panel de gestión')
      await loaded()
    }
    queries.length = 0
    await nav(name)
    await check(name)
    if (name === 'Seguridad') assert.deepEqual(queries, ['/api/security'])
    if (name === 'Stock') assert.deepEqual(queries, ['/api/stock'])
    for (const tab of tabs) {
      await button(tab).first().click()
      if (tab === 'Indicadores') {
        await root.locator('[data-indicator][aria-expanded=false]').click()
        await root.locator('canvas').first().waitFor()
      }
      await check(name + ' · ' + tab)
      if (tab === 'Indicadores') assert.ok(await root.locator('canvas').count())
      if (name === 'Producción' && tab === 'Indicadores') {
        const plot = root.locator('canvas[aria-label="Cantidad obtenida por lote"]')
        await plot.waitFor()
        await root
          .getByText(/Obtenida · .*kg/)
          .first()
          .waitFor()
        if (process.env.SIG_SCREEN_DIR)
          await plot
            .locator('xpath=ancestor::section[1]')
            .screenshot({ path: process.env.SIG_SCREEN_DIR + '/lotes.png' })
      }
      const search = root.locator('input[type=search]').first()
      if (await search.isVisible()) {
        await search.fill('zzzz-sin-coincidencia')
        await check('Filtro vacío · ' + tab)
        await search.fill('')
      }
      if (tab === 'Operaciones') {
        const type = root.getByRole('combobox', { name: 'Operación', exact: true })
        for (const operation of ['Venta', 'Compra']) {
          await type.selectOption(operation.toUpperCase())
          await root
            .getByRole('button', { name: new RegExp('^' + operation + ' #') })
            .first()
            .click()
          await root.getByRole('region', { name: 'Detalle de operación' }).waitFor()
          await check('Detalle de ' + operation)
          await root
            .locator('section[aria-label="Detalle de operación"] button')
            .filter({ hasText: 'Cerrar detalle' })
            .click({ timeout: 20000 })
        }
        await type.selectOption('')
      }
      if (tab === 'Auditoría') {
        await page.locator('[name=action]').fill('SIN_EVENTO_QA')
        await button('Aplicar filtros').click()
        await page.getByText(/No hay eventos/).waitFor()
      }
    }
    if (name === 'Clientes') {
      await page.getByLabel('Buscar cliente').click()
      await page.getByRole('option').first().click()
      await root.getByRole('heading', { name: /C-\d+/ }).waitFor()
    }
    await page.reload()
    await page.locator('aside').waitFor()
    await check('Recarga tras ' + name)
  }
  await nav('Más Info')
  await nav('Arquitectura')
  await check('Arquitectura')
  await button('Mi cuenta').click()
  await check('Mi cuenta')
  await nav('Panel de gestión')
  await loaded()
  await page.getByRole('combobox', { name: 'Período', exact: true }).selectOption('custom')
  const dates = root.locator('input[type=date]')
  await dates.nth(0).fill('1900-01-01')
  await dates.nth(1).fill('1900-01-02')
  await button('Aplicar filtros').click()
  await page.getByText(/Sin operaciones ni movimientos/).waitFor()
  await button('Limpiar filtros').click()
  await loaded()
  console.log('Consulta vacía y limpieza OK')
  fault = true
  await failOnce({ status: 503, body: 'Unavailable' }, /503/)
  await failOnce({ status: 403, json: {} }, /permiso/)
  await failOnce({ status: 200, json: { accounting: { cash: null } } }, /incompleta/)
  await failOnce({ status: 200, body: '<html>login</html>' }, /incompleta/)
  await page.route(dashboard, (r) => r.abort())
  await changePeriod()
  await page.getByText(/Se perdió la conexión/).waitFor()
  await capture('red')
  console.log('Corte de conexión comunicado')
  await page.unroute(dashboard)
  await button('Reintentar').click()
  await loaded()
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (...args) {
      if (this.getAttribute('aria-label') === 'Participación por producto')
        throw Error('Prueba de fallo de canvas')
      return original.apply(this, args)
    }
  })
  await changePeriod()
  await page
    .getByText(/No se pudo mostrar el gráfico/)
    .first()
    .waitFor()
  assert.ok(await root.locator('canvas').count())
  console.log('Fallo de gráfico aislado OK')
  const chunk = '**/dashboard/DashboardSections.tsx*'
  await page.route(chunk, (r) => r.abort())
  await page.reload()
  await nav('Panel de gestión')
  await page.getByText(/No se pudo mostrar el panel de indicadores/).waitFor()
  await capture('modulo')
  await page.locator('aside').waitFor()
  console.log('Módulo fallido aislado')
  await page.unroute(chunk)
  await button('Recargar aplicación').click()
  await nav('Panel de gestión')
  await loaded()
  await page.route(dashboard, (r) => r.fulfill({ status: 401, json: {} }))
  await changePeriod()
  await page.getByText(/sesión venció/).waitFor()
  await page.locator('[name=identifier]').waitFor()
  console.log('401 vuelve al login')
  await page.unroute(dashboard)
  await page.request.post(url.origin + '/api/auth/logout')
  fault = false
  await login('vendedor')
  await nav('Panel de gestión')
  await check('Vendedor')
  assert.equal(await page.getByLabel('Operación contable').count(), 0)
  assert.equal(await page.locator('aside').getByText('Seguridad').count(), 0)
  assert.deepEqual(exceptions, [])
  console.log('Peticiones API', requests.length, 'excepciones sin controlar', exceptions.length)
} finally {
  await page.request.post(url.origin + '/api/auth/logout').catch(() => {})
  await db.end()
  await browser.close()
}
