import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { createPrisma } from '../src/server/prisma'
import { resolveResetTarget } from './reset-safety'

describe('Destino autorizado para db:reset', () => {
  const env = {
    NODE_ENV: 'development', DB_RESET_TARGET: '127.0.0.1:55432/sig_churrinhos',
    DATABASE_URL: 'postgresql://sig:password@127.0.0.1:55432/sig_churrinhos?schema=public',
  }

  it('valida y muestra el destino sin la contraseña', () => {
    expect(resolveResetTarget(env).destination).toBe(env.DB_RESET_TARGET)
  })

  it.each([
    { NODE_ENV: 'production' }, { NODE_ENV: undefined }, { DB_RESET_TARGET: undefined },
    { DATABASE_URL: 'postgresql://sig:password@db.example.test/sig_churrinhos' },
    { DATABASE_URL: 'postgresql://sig:password@localhost/postgres', DB_RESET_TARGET: 'localhost:5432/postgres' },
    { DATABASE_URL: `${env.DATABASE_URL}&schema=privado` }, { DATABASE_URL: `${env.DATABASE_URL}&host=otro-destino` },
    { DATABASE_URL: 'invalida' },
  ])('rechaza una configuración insegura %#', (overrides) => {
    expect(() => resolveResetTarget({ ...env, ...overrides })).toThrow()
  })
})

const database = process.env.SIG_RESET_TEST_DATABASE_URL

it.skipIf(!database)('restaura el mismo estado inicial dos veces y revierte una carga fallida', async () => {
  const url = new URL(database!)
  if (!url.pathname.endsWith('_reset_test')) throw new Error('Usá una base descartable cuyo nombre termine en _reset_test.')
  const destination = `${url.hostname}:${url.port || '5432'}${url.pathname}`
  const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: database, DB_RESET_TARGET: destination }
  function reset(input: string) {
    return spawnSync('npm', ['run', 'db:reset'], { env, encoding: 'utf8', input, timeout: 30_000 })
  }

  const rejected = reset('cancelar\n')
  expect(rejected.status).toBe(1)
  expect(rejected.stderr).toContain('Reinicialización cancelada')
  const first = reset(`${destination}\n`)
  expect(first.status, first.stdout + first.stderr).toBe(0)

  const db = createPrisma(database)
  async function snapshot() {
    const tables = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`
    const rows: Record<string, unknown[]> = {}
    for (const { tablename } of tables) {
      // Son tablas de la base exclusiva de reset. Las correlaciones, fechas de registro y hashes con salt se generan en cada corrida.
      const name = `"${tablename.replace(/"/g, '""')}"`
      const data = await db.$queryRawUnsafe<{ value: Record<string, unknown> }[]>(`SELECT to_jsonb(t) AS value FROM ${name} AS t`)
      if (tablename === 'evento_auditoria') {
        for (const { value } of data) expect(value.correlacion).toMatch(/^[a-f0-9-]{36}$/)
      }
      rows[tablename] = data.map(({ value }) => Object.fromEntries(Object.entries(value).filter(([key, field]) =>
        key !== 'password_hash' && key !== 'correlacion' && !(typeof field === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(field)),
      ))).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
    }
    return rows
  }

  try {
    const initial = await snapshot()
    expect(initial.usuario).toHaveLength(6)
    expect(initial.operacion_contable).toHaveLength(32)
    expect(initial.cliente).toHaveLength(5)
    expect(initial.balance_mensual).toHaveLength(1)
    await db.usuario.update({ where: { nombreUsuario: 'vendedor' }, data: { nombre: 'Edición QA antes del reset' } })
    await db.$executeRawUnsafe(`CREATE FUNCTION qa_fail_reset() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Falla sintética de carga inicial'; END; $$`)
    try {
      await db.$executeRawUnsafe(`CREATE TRIGGER qa_fail_reset BEFORE INSERT ON balance_mensual FOR EACH ROW EXECUTE FUNCTION qa_fail_reset()`)
      const failed = reset(`${destination}\n`)
      expect(failed.status).toBe(1)
      expect(failed.stderr).toContain('La reinicialización no se completó')
      expect((await db.usuario.findUniqueOrThrow({ where: { nombreUsuario: 'vendedor' } })).nombre).toBe('Edición QA antes del reset')
      expect(await db.balanceMensual.count()).toBe(1)
    } finally {
      await db.$executeRawUnsafe('DROP TRIGGER IF EXISTS qa_fail_reset ON balance_mensual')
      await db.$executeRawUnsafe('DROP FUNCTION IF EXISTS qa_fail_reset()')
    }
    const second = reset(`${destination}\n`)
    expect(second.status, second.stdout + second.stderr).toBe(0)
    expect(await snapshot()).toEqual(initial)
  } finally {
    await db.$disconnect()
  }
}, 90_000)
