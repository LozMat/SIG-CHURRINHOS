// Solo contra una instancia local de prueba, con seed demo y Mailpit aislado.
import { writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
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
  viewport: { width: 2100, height: 2350 },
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
const dbUrl = new URL(process.env.SIG_TEST_DATABASE_URL)
assert.ok(dbUrl.pathname.endsWith('_test') && ['localhost','127.0.0.1'].includes(dbUrl.hostname))
const db = new pg.Client({connectionString: dbUrl.href})
try {
  await db.connect()
  const since = (await db.query('select coalesce(max(id_evento),0) as id from evento_auditoria')).rows[0].id
  await login()
  await button(/^Panel de gestión/).first().click()
  const period = page.getByRole('combobox', {name:'Período',exact:true})
  await page.setViewportSize({width: 1280, height: 720})
  const sections = page.locator('[data-indicator]')
  await sections.first().waitFor()
  assert.equal(await page.locator('[data-indicator][aria-expanded=false]').count(), 3)
  const inventory = page.locator('[data-indicator=stock]')
  await inventory.click()
  await inventory.click()
  const dashboardRequests = []
  page.on('request', r => {
    if (new URL(r.url()).pathname === '/api/dashboard') dashboardRequests.push(r.url())
  })
  await period.selectOption('year')
  await page.getByLabel('Tipo de artículo').selectOption('PRODUCTO_TERMINADO')
  await page.getByLabel('Operación contable').selectOption('VENTA')
  const product = page.getByRole('combobox',{name:'Producto',exact:true})
  await product.fill('chocol')
  await page.getByRole('option',{name:/chocolate/i}).first().click()
  assert.equal(dashboardRequests.length, 0)
  await button('Aplicar filtros').click()
  await page.getByText('Participación por producto',{exact:true}).waitFor()
  assert.equal(dashboardRequests.length, 1)
  assert.equal(await page.locator('[data-indicator][aria-expanded=true]').count(), 1)
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.indicator), 'accounting')
  await page.waitForFunction(() => {
    const top = document.querySelector('[data-indicator=accounting]').getBoundingClientRect().top
    return top >= 60 && top < 160
  })
  await page.setViewportSize({width: 2100, height: 2350})
  const printed = page.waitForResponse(r => r.url().endsWith('/reports/result'))
  await button('Exportar PDF').first().click()
  assert.equal((await printed).status(),204)
  await button('Limpiar filtros').click()
  await page.getByText('Participación por producto',{exact:true}).waitFor()
  await button(/^Seguridad/).first().click()
  const search = page.getByPlaceholder('Buscar usuario', {exact:true})
  await search.pressSequentially('admin')
  await search.press('Enter')
  await search.blur()
  await button('Invitar usuario').click()
  await field('name').fill('Prueba de actividad')
  await field('username').fill(username)
  await field('email').fill(email)
  await button('Enviar invitación').click()
  await page.getByText(/Invitación enviada/).waitFor()
  await button('Acceso por usuario').click()
  await button('Editar accesos de @'+username).click()
  await page.locator('[name=permissionCodes][value=CLI_VER]').check()
  await button('Revisar cambios').click()
  await button('Confirmar y guardar').click()
  await page.getByText('Se actualizaron los accesos de @'+username+'.').waitFor()
  await button('Salir').click()
  await field('identifier').fill('admin')
  await field('password').fill(password())
  await button('Ingresar').click()
  await page.getByRole('alert').waitFor()
  await login()
  await button(/^Seguridad/).first().click()
  await button('Auditoría').click()
  const {rows} = await db.query(`select id_evento, to_char(fecha_hora AT TIME ZONE 'UTC' AT TIME ZONE 'America/Argentina/Buenos_Aires', 'YYYY-MM-DD HH24:MI:SS.MS') as rosario, accion, modulo, id_usuario, id_sesion, vista,
    detalle, resultado, correlacion, id_entidad_afectada from evento_auditoria where id_evento > $1 order by fecha_hora, id_evento`,[since])
  const session = rows.find(e=>e.accion==='LOGIN' && e.resultado==='OK').id_sesion
  assert.ok(session)
  assert.equal(rows.filter(r=>r.id_sesion===session && r.accion==='ABRIR_VISTA' && r.vista==='dashboard/general').length, 1)
  const openings = rows.filter(r=>r.id_sesion===session && r.accion==='DESPLEGAR_INDICADORES')
  assert.deepEqual(openings.map(r=>r.modulo), ['STOCK','CONTABILIDAD'])
  const searches = rows.filter(r=>r.id_sesion===session && r.accion==='FILTRAR_LISTADO' && JSON.parse(r.detalle).busqueda)
  assert.equal(searches.length,1)
  assert.ok(!searches[0].detalle.includes('admin'))
  const preparation = rows.find(r=>r.id_sesion===session && r.accion==='PREPARAR_PDF')
  assert.ok(rows.some(r=>r.id_sesion===session && r.accion==='EXPORTAR_PDF' && r.id_entidad_afectada===preparation.id_evento))
  for(const action of ['ABRIR_VISTA','APLICAR_FILTROS','SELECCIONAR_RESULTADO','PREPARAR_PDF','EXPORTAR_PDF','LIMPIAR_FILTROS','INVITAR_USUARIO','ASIGNAR_PERMISO_DIRECTO','LOGOUT']){
    const e=rows.find(r=>r.id_sesion===session && r.accion===action && r.resultado==='OK')
    assert.ok(e && e.id_usuario && e.correlacion, action)
    await page.getByRole('cell',{name:'#'+e.id_evento,exact:true}).waitFor()
  }
  const filter=rows.find(r=>r.id_sesion===session && r.accion==='APLICAR_FILTROS' && JSON.parse(r.detalle).itemId)
  assert.ok(filter && JSON.parse(filter.detalle).from && JSON.parse(filter.detalle).operation==='VENTA')
  const applied = JSON.parse(filter.detalle)
  assert.equal(applied.kind, 'PRODUCTO_TERMINADO')
  assert.match(applied.itemLabel, /chocolate/i)
  const rejected=rows.find(r=>r.accion==='LOGIN' && r.resultado==='RECHAZADO')
  assert.ok(rejected?.id_usuario && rejected.id_sesion===null)
  await page.getByRole('cell',{name:'#'+rejected.id_evento,exact:true}).waitFor()
  if(process.env.SIG_SCREEN_DIR) {
    const deniedRow = page.getByRole('row').filter({has:page.getByRole('cell',{name:'#'+rejected.id_evento,exact:true})})
    await deniedRow.screenshot({path:process.env.SIG_SCREEN_DIR+'/ingreso-rechazado.png'})
    const records = rows.filter(r=>r.id_sesion===session || r===rejected).map(r=>({
      id:r.id_evento, rosario:r.rosario, usuario:r.id_usuario, sesion:r.id_sesion, vista:r.vista,
      accion:r.accion, resultado:r.resultado, entidadId:r.id_entidad_afectada,
      filtros:r.accion==='APLICAR_FILTROS'?JSON.parse(r.detalle):undefined,
    }))
    await writeFile(process.env.SIG_SCREEN_DIR+'/eventos.json', JSON.stringify(records,null,2)+'\n')
  }
  const row=page.getByRole('row').filter({has:page.getByRole('cell',{name:'#'+filter.id_evento,exact:true})})
  await row.getByText(applied.itemLabel + ' · #' + applied.itemId, { exact: true }).waitFor()
  await row.getByRole('button',{name:'Cambios vinculados'}).click()
  await page.getByText('Sin cambios de datos vinculados.').waitFor()
  await page.getByText(new RegExp('Evento #'+filter.id_evento+' .*Sesión #'+session)).waitFor()
  if(process.env.SIG_SCREEN_DIR) {
    await row.scrollIntoViewIfNeeded()
    const bounds = await row.boundingBox()
    const expanded = await row.locator('xpath=following-sibling::tr[1]').boundingBox()
    await page.screenshot({path:process.env.SIG_SCREEN_DIR+'/filtro-auditado.png',
      clip:{...bounds, height:bounds.height+expanded.height}})
  }
  await page.getByLabel('ID de sesión', {exact:true}).fill(session)
  const filtered = page.waitForResponse(r=>r.url().includes('/security/audit?') && new URL(r.url()).searchParams.get('sessionId')===session)
  await button('Aplicar filtros').click()
  assert.equal((await filtered).status(),200)
  await page.getByRole('cell',{name:'#'+rejected.id_evento,exact:true}).waitFor({state:'detached'})
  await page.getByRole('cell',{name:'#'+preparation.id_evento,exact:true}).waitFor()
  if(process.env.SIG_SCREEN_DIR) await page.locator('table').last().screenshot({path:process.env.SIG_SCREEN_DIR+'/sesion-auditada.png'})
  console.table(rows.filter(r=>r.id_sesion===session || r===rejected).map(r=>({evento:r.id_evento,sesion:r.id_sesion,vista:r.vista,accion:r.accion,resultado:r.resultado})))
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
  await db.end()
}
