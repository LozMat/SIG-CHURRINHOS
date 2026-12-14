import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

const database = process.env.SIG_TEST_DATABASE_URL
const children: ChildProcess[] = []
let api: string
let proxy: string

async function availablePort() {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No se pudo reservar un puerto local.')
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  return address.port
}

function launch(args: string[], env: NodeJS.ProcessEnv) {
  const processHandle = spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio: 'ignore' })
  children.push(processHandle)
}

async function waitForHealth(base: string) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await fetch(`${base}/api/health`).catch(() => undefined)
    if (response?.ok) return
    await delay(100)
  }
  throw new Error(`El servicio de prueba no respondió en ${base}. Verificá que la base esté migrada y tenga el seed demo.`)
}

describe.skipIf(!database)('Contrato HTTP de auditoría por API y proxy Vite', () => {
  beforeAll(async () => {
    const target = new URL(database!)
    if (!['_test', '_testing'].some((suffix) => target.pathname.endsWith(suffix))) {
      throw new Error('SIG_TEST_DATABASE_URL debe apuntar a una base exclusiva de pruebas.')
    }
    const apiPort = await availablePort()
    const webPort = await availablePort()
    api = `http://127.0.0.1:${apiPort}`
    proxy = `http://127.0.0.1:${webPort}`
    const env = { DATABASE_URL: database, APP_URL: proxy, API_HOST: '127.0.0.1', API_PORT: String(apiPort), PORT: String(webPort) }
    launch(['--import', 'tsx', 'src/server/index.ts'], env)
    launch(['node_modules/vite/bin/vite.js', '--host', '127.0.0.1'], env)
    await Promise.all([waitForHealth(api), waitForHealth(proxy)])
  }, 20_000)

  afterAll(async () => {
    await Promise.all(children.filter((child) => child.exitCode === null && child.signalCode === null).map(async (child) => {
      const closed = once(child, 'exit')
      child.kill()
      await closed
    }))
  })

  test.each([
    { username: null, status: 401, code: 'SESION_REQUERIDA', message: 'Iniciá sesión para continuar.' },
    { username: 'vendedor', status: 403, code: 'PERMISO_DENEGADO', message: 'No tenés permiso para realizar esta operación.' },
    { username: 'auditor', status: 200 },
    { username: 'admin', status: 200 },
  ])('devuelve $status para $username', async ({ username, status, code, message }) => {
    const headers = new Headers()
    if (username) {
      const login = await fetch(`${proxy}/api/auth/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: username, password: 'SigDemo!2026' }),
      })
      expect(login.status).toBe(200)
      const cookie = login.headers.get('set-cookie')?.split(';')[0]
      expect(cookie).toMatch(/^sig_session=/)
      headers.set('Cookie', cookie!)
    }
    try {
      for (const base of [api, proxy]) {
        const response = await fetch(`${base}/api/security/audit?page=1&size=2`, { headers })
        expect(response.status).toBe(status)
        const body = await response.json()
        if (status === 200) {
          expect(body).toMatchObject({ page: 1, size: 2, auditEvents: expect.any(Array) })
          expect(body.auditEvents).toHaveLength(2)
        } else {
          expect(body).toEqual({ code, message })
        }
      }
    } finally {
      if (username) await fetch(`${api}/api/auth/logout`, { method: 'POST', headers })
    }
  })
})
