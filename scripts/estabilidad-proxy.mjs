import 'dotenv/config'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { DEMO_PASSWORD } from '../src/server/security/seed.ts'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const portable = process.env.SIG_PORTABLE_CHROMIUM
  ? (await import(require.resolve('@sparticuz/chromium'))).default
  : null
import https from 'node:https'
import http from 'node:http'
import fs from 'node:fs'
const tls = {
  key: fs.readFileSync(join(process.env.SIG_TLS_DIR, 'qa-key.pem')),
  cert: fs.readFileSync(join(process.env.SIG_TLS_DIR, 'qa-cert.pem')),
}
const proxies = []
for (const [port, target] of [
  [58998, 58996],
  [58999, 58080],
  [58995, 58025],
]) {
  const proxy = https.createServer(tls, (req, res) => {
    const headers = { ...req.headers, 'x-forwarded-proto': 'https' }
    const dest = http.request(
      { hostname: '127.0.0.1', port: target, method: req.method, path: req.url, headers },
      (r) => {
        res.writeHead(r.statusCode, r.headers)
        r.pipe(res)
      },
    )
    dest.on('error', () => {
      res.writeHead(502)
      res.end()
    })
    req.pipe(dest)
  })
  proxy.listen(port, '127.0.0.1')
  proxies.push(proxy)
}
const db = new URL(process.env.DATABASE_URL)
assert.ok(['127.0.0.1', 'localhost'].includes(db.hostname))
const b = await chromium.launch(
  portable ? { args: portable.args, executablePath: await portable.executablePath() } : {},
)
const p = await b.newPage({ ignoreHTTPSErrors: true })
p.setDefaultTimeout(6000)
const exceptions = []
p.on('pageerror', (e) => exceptions.push(e.name))
p.on('response', (r) => {
  if (r.status() >= 300) console.log('STATUS', r.status(), new URL(r.url()).pathname)
})
try {
  await p.goto('https://localhost:58998')
  await p.fill('[name=identifier]', 'admin')
  await p.fill('[name=password]', DEMO_PASSWORD)
  await p.locator('[name=password]').press('Enter')
  await p
    .locator('aside')
    .getByRole('button', { name: /^Panel de gestión/ })
    .first()
    .click()
  await p.locator('canvas').first().waitFor()
  assert.ok((await p.context().cookies()).some((c) => c.name === 'sig_session' && c.secure && c.httpOnly))
  console.log('HTTPS Login + cookie secure + dashboard', await p.locator('canvas').count())
  await p.request.post('https://localhost:58998/api/auth/logout')
  await p.goto('https://localhost:58995')
  assert.match(await p.title(), /Mailpit/)
  console.log('Mailpit OK')
  for (const endpoint of ['http://127.0.0.1:58080/', 'https://localhost:58999/']) {
    await p.goto(endpoint)
    assert.equal(new URL(p.url()).origin, new URL(endpoint).origin)
    console.log('Adminer', endpoint)
    await p.selectOption('[name="auth[driver]"]', 'pgsql')
    await p.fill('[name="auth[username]"]', decodeURIComponent(db.username))
    await p.fill('[name="auth[password]"]', decodeURIComponent(db.password))
    await p.fill('[name="auth[db]"]', db.pathname.slice(1))
    await p.locator('[name="auth[db]"]').press('Enter')
    await p.locator('a[href*="&sql="]').first().waitFor()
    await p.locator('a[href*="select=unidad_medida"]').first().click()
    await p.getByText('kg', { exact: true }).first().waitFor()
    console.log('Adminer login and unidad_medida OK')
    await p.locator('a[href*="&sql="]').first().click()
    await p
      .locator('textarea')
      .first()
      .evaluate((el) => {
        el.value = 'SELECT 123456789 AS sig_check'
        el.form.requestSubmit()
      })
    await p
      .locator('td')
      .filter({ hasText: /^123456789$/ })
      .first()
      .waitFor()
    assert.deepEqual(exceptions, [])
    assert.equal(new URL(p.url()).origin, new URL(endpoint).origin)
    console.log('SELECT OK')
    await p
      .locator('td')
      .filter({ hasText: /^123456789$/ })
      .first()
      .locator('xpath=ancestor::table[1]')
      .screenshot({ path: 'docs/evidencia-incidentes/adminer-select.png' })
  }
} finally {
  await b.close()
  for (const proxy of proxies) proxy.close()
}
