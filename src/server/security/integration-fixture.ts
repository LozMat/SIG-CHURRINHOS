import { correlate } from './auditContext'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { expect } from 'vitest'
import { customerRouter } from '../customers'
import { policyRouter } from '../policy'
import { createAccountingRouter } from '../accounting/routes'
import { createDashboardRouter } from '../dashboard/routes'
import { apiError } from '../http'
import { createPrisma } from '../prisma'
import { createStockRouter } from '../stock/routes'
import { PrismaSecurityService } from './auth'
import type { AccountMailer } from './mail'
import { createSecurityRouter } from './router'
import { DEMO_PASSWORD } from './seed'

export const securityTestDatabaseUrl = process.env.SIG_TEST_DATABASE_URL

export async function startSecurityIntegration(mailer: AccountMailer = async () => {}, options?: { recoveryHints?: boolean }) {
  const url = securityTestDatabaseUrl && new URL(securityTestDatabaseUrl)
  if (!url || process.env.NODE_ENV !== 'test' || !/(?:^|[_-])(?:test|testing|qa)(?:$|[_-])/i.test(url.pathname.slice(1))) {
    throw new Error('SIG_TEST_DATABASE_URL debe apuntar a una base aislada cuyo nombre indique que es de pruebas.')
  }
  const db = createPrisma(url.toString())
  const app = express()
  const security = new PrismaSecurityService(db, mailer)
  app.use('/api', correlate(db), express.json(), createSecurityRouter(security, 'http://localhost', options))
  app.use('/api', customerRouter(db, security))
  app.use('/api/policy', policyRouter(db, security))
  app.use('/api/stock', createStockRouter(db, security))
  app.use('/api/accounting', createAccountingRouter(db, security))
  app.use('/api/dashboard', createDashboardRouter(db, security))
  app.use(apiError)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  function request(path: string, { cookie, body, method }: { cookie?: string; body?: unknown; method?: string } = {}) {
    const headers = new Headers()
    if (cookie) headers.set('Cookie', cookie)
    if (body !== undefined) headers.set('Content-Type', 'application/json')
    return fetch(`${origin}/api${path}`, { headers, method: method ?? (body === undefined ? 'GET' : 'POST'), body: JSON.stringify(body) })
  }

  async function login(identifier: string, password = DEMO_PASSWORD) {
    const response = await request('/auth/login', { body: { identifier, password } })
    const account = await response.json()
    expect(response.status, JSON.stringify(account)).toBe(200)
    const cookie = response.headers.get('set-cookie')?.split(';')[0]
    expect(cookie).toMatch(/^sig_session=/)
    return cookie!
  }

  async function finish() {
    try {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    } finally {
      await db.$disconnect()
    }
  }

  return { db, request, login, finish }
}
