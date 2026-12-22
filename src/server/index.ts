import 'dotenv/config'
import express from 'express'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { customerRouter } from './customers'
import { policyRouter } from './policy'
import { createAccountingRouter } from './accounting/routes'
import { createDashboardRouter } from './dashboard/routes'
import { apiError, HttpError } from './http'
import { createPrisma } from './prisma'
import { PrismaSecurityService } from './security/auth'
import { createAccountMailer } from './security/mail'
import { correlate } from './security/auditContext'
import { createSecurityRouter } from './security/router'
import { createStockRouter } from './stock/routes'

const serveFrontend = process.argv.includes('--serve')
const webPort = Number(process.env.PORT ?? 8443)
const serverPort = serveFrontend ? webPort : Number(process.env.API_PORT ?? 3001)
const host = process.env.API_HOST ?? (serveFrontend ? '0.0.0.0' : '127.0.0.1')
const appUrl = process.env.APP_URL ?? `http://localhost:${webPort}`
// Solo el proceso de desarrollo con servicios locales puede revelar que falta una cuenta.
const local = (host: string) => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)
const recoveryHints = !serveFrontend && process.env.npm_lifecycle_event === 'dev:api' &&
  process.env.NODE_ENV !== 'production' && process.env.SIG_RECOVERY_HINTS !== '0' &&
  local(host) && [process.env.DATABASE_URL, process.env.SMTP_URL].every(url => url && local(new URL(url).hostname))
const db = createPrisma()
const mailer = createAccountMailer({ appUrl, smtpUrl: process.env.SMTP_URL, from: process.env.MAIL_FROM })
const security = new PrismaSecurityService(db, mailer)
const app = express()

app.disable('x-powered-by')
app.use((_req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' })
  next()
})
app.use('/api', correlate(db), express.json({ limit: '128kb' }), (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  const origin = req.get('origin')
  const write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
  if (write && origin && origin !== new URL(appUrl).origin && origin !== `${req.protocol}://${req.get('host')}`) {
    throw new HttpError(403, 'Origen de solicitud no autorizado.')
  }
  next()
})
app.get('/api/health', async (_req, res) => {
  await db.$queryRaw`SELECT 1`
  res.json({ status: 'ok' })
})
app.use('/api', createSecurityRouter(security, appUrl, { recoveryHints }))
app.use('/api', customerRouter(db, security))
app.use('/api/policy', policyRouter(db, security))
app.use('/api/stock', createStockRouter(db, security))
app.use('/api/accounting', createAccountingRouter(db, security))
app.use('/api/dashboard', createDashboardRouter(db, security))
app.use('/api', (_req, res) => res.status(404).json({ message: 'La ruta solicitada no existe.' }))

if (serveFrontend) {
  const directory = resolve('dist')
  if (!existsSync(resolve(directory, 'index.html'))) throw new Error('Generá dist con npm run build antes de iniciar el servidor.')
  app.use(express.static(directory))
  app.get('/{*path}', (_req, res) => res.sendFile(resolve(directory, 'index.html')))
}
app.use(apiError)

const server = app.listen(serverPort, host, () => console.log(`SIG-Churrinhos en http://${host}:${serverPort}`))
const expirationTimer = setInterval(() => {
  void security.closeExpiredSessions().catch(() => console.error('No se pudo auditar el vencimiento de sesiones.'))
}, 60_000)
expirationTimer.unref()
server.once('close', () => clearInterval(expirationTimer))
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => { void db.$disconnect() }))
}
