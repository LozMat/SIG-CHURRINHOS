import { reportAdminerTunnel } from './adminer-tunnel.mjs'
import 'dotenv/config'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { createConnection } from 'node:net'
import pg from 'pg'
import nodemailer from 'nodemailer'

const defaults = parseEnv(readFileSync(new URL('../.env.example', import.meta.url), 'utf8'))
const local = (host) => ['localhost', '127.0.0.1'].includes(host)
function port(value) {
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535)
    throw new Error('Puerto de desarrollo inválido.')
  return Number(value)
}
function address(key) {
  try {
    return new URL(process.env[key] ?? defaults[key])
  } catch {
    throw new Error('Revisá ' + key + ' en .env.')
  }
}
export const database = address('DATABASE_URL')
const smtp = address('SMTP_URL')
const apiHost = process.env.API_HOST ?? '127.0.0.1'
if (!/^[a-z0-9.:-]+$/i.test(apiHost)) throw new Error('API_HOST debe contener solo el nombre o IP del servidor.')
const apiAddress = ['0.0.0.0', '::'].includes(apiHost) ? '127.0.0.1' : apiHost
const apiUrl = 'http://' + (apiAddress.includes(':') ? '[' + apiAddress + ']' : apiAddress) + ':'
export const ports = {
  web: port(process.env.PORT ?? 8443),
  api: port(process.env.API_PORT ?? 3001),
  postgres: port(database.port || 5432),
  adminer: port(process.env.ADMINER_PORT ?? 58080),
  smtp: port(smtp.port || 25),
  mailpit: port(process.env.MAILPIT_WEB_PORT ?? 58025),
}
export const managed =
  process.env.NODE_ENV !== 'production' &&
  process.env.SIG_EXTERNAL_SERVICES !== '1' &&
  local(database.hostname) &&
  local(smtp.hostname)
const url = (n) => 'http://127.0.0.1:' + n
export function listening(host, port) {
  return new Promise(resolve => {
    const socket = createConnection({ host, port, timeout: 1200 })
    const done = result => {
      socket.destroy()
      resolve(result)
    }
    socket.once('connect', () => done(true))
    socket.once('timeout', () => done(false))
    socket.once('error', () => done(false))
  })
}

export async function checkAppPorts() {
  for (const [name, host, port] of [['Frontend', '127.0.0.1', ports.web], ['API', apiAddress, ports.api]]) {
    if (await listening(host, port)) {
      throw new Error(name + ' ya tiene el puerto ' + port + ' ocupado. Consultá npm run dev:ports antes de iniciar otra instancia.')
    }
  }
}

const web = (endpoint, check) => async () => {
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(1500), redirect: 'error' })
  return response.ok && check(await response.text(), response.headers)
}
const checks = [
  ['Frontend', url(ports.web), web(url(ports.web), (body) => body.includes('id="root"') && body.includes('/src/main.tsx'))],
  [
    'API',
    apiUrl + ports.api + '/api/health',
    web(apiUrl + ports.api + '/api/health', (body) => JSON.parse(body).status === 'ok'),
  ],
  [
    'PostgreSQL',
    database.hostname + ':' + ports.postgres,
    async () => {
      const client = new pg.Client({
        connectionString: database.href,
        connectionTimeoutMillis: 1800,
        query_timeout: 1800,
      })
      try {
        await client.connect()
        await client.query('SELECT 1')
        return true
      } finally {
        await client.end()
      }
    },
  ],
  ['Adminer', url(ports.adminer), web(url(ports.adminer), (body, headers) =>
    body.includes('auth[driver]') && body.includes('pgsql') && !headers.has('content-encoding') &&
    Number(headers.get('content-length')) === Buffer.byteLength(body))],
  ['Mailpit Web', url(ports.mailpit), web(url(ports.mailpit) + '/api/v1/info', (body) => !!JSON.parse(body))],
  [
    'SMTP',
    smtp.hostname + ':' + ports.smtp,
    async () => {
      const transport = nodemailer.createTransport({
        url: smtp.href,
        connectionTimeout: 1700,
        greetingTimeout: 1700,
        socketTimeout: 2000,
      })
      try {
        return await transport.verify()
      } finally {
        transport.close()
      }
    },
  ],
]
async function probe([name, endpoint, check], deadline) {
  if (!managed && ['Adminer', 'Mailpit Web'].includes(name)) return [name, 'no verificable', 'gestión externa']
  let status
  do {
    try {
      if (await check()) return [name, 'disponible', endpoint]
      status = 'respuesta inesperada'
    } catch (err) {
      status = [err.code, err.cause?.code, err.errno].includes('ECONNREFUSED') ? 'detenido' : 'no verificable'
    }
    if (Date.now() >= deadline) break
    await delay(350)
  } while (true)
  return [name, status, endpoint]
}
export async function report(includeApp, waitMs = 0) {
  if (!process.env.SMTP_URL || !process.env.MAIL_FROM)
    console.warn('Correo de la aplicación sin configurar. Revisá SMTP_URL y MAIL_FROM en .env.')
  const deadline = Date.now() + waitMs
  const rows = await Promise.all(checks.slice(includeApp ? 0 : 2).map((row) => probe(row, deadline)))

  console.log('\nSIG-Churrinhos · Servicios de desarrollo')
  for (const [name, status, endpoint] of rows) {
    if (endpoint === 'gestión externa') {
      console.log(name, '· gestión externa, inicio, TCP y salud sin verificar')
      continue
    }
    const http = endpoint.startsWith('http://')
    const target = http ? new URL(endpoint) : name === 'SMTP' ? smtp : database
    const number = http ? Number(target.port || 80) : name === 'SMTP' ? ports.smtp : ports.postgres
    const healthy = status === 'disponible'
    const reachable = healthy || await listening(target.hostname.replace(/^\[|\]$/g, ''), number)
    const address = http && healthy ? endpoint : target.hostname + ' · puerto ' + number
    const state = healthy ? 'iniciado' : 'inicio sin confirmar'
    console.log(name.padEnd(13), state, '| TCP', reachable ? 'accesible' : 'sin verificar', '| salud', healthy ? 'correcta' : status, '|', address)
  }
  if (managed) await reportAdminerTunnel(ports.adminer)
  console.log('VS Code · Reenvío y acceso remoto sin verificar desde el servidor.')
  if (includeApp) {
    const proxy = await web(url(ports.web) + '/api/health', body => JSON.parse(body).status === 'ok')().catch(() => false)
    console.log('Proxy web /api/health ·', proxy ? 'salud correcta' : 'sin respuesta válida')
    if (!proxy) return false
  }
  return rows.every((row) => row[1] === 'disponible')
}
