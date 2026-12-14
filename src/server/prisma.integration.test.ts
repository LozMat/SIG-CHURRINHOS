import { randomInt } from 'node:crypto'
import { expect, it } from 'vitest'
import { startSecurityIntegration, securityTestDatabaseUrl } from './security/integration-fixture'
import { isTransactionConflict, transact } from './prisma'

it('distingue el conflicto del adaptador de otros errores de PostgreSQL', () => {
  const adapterError = (kind: string) => Object.assign(new Error(kind), { name: 'DriverAdapterError', cause: { kind } })
  expect(isTransactionConflict(adapterError('TransactionWriteConflict'))).toBe(true)
  expect(isTransactionConflict(adapterError('UniqueConstraintViolation'))).toBe(false)
  expect(isTransactionConflict(new Error('TransactionWriteConflict'))).toBe(false)
})

it.skipIf(!securityTestDatabaseUrl)('reintenta dos escrituras simultáneas que comparten una decisión serializable', async () => {
  const integration = await startSecurityIntegration()
  const { db } = integration
  const id = randomInt(10_000, 900_000_000)
  const ids = [id, id + 1]
  const attempts = [0, 0]
  let readers = 0
  let release!: () => void
  const initialReads = new Promise<void>((resolve) => { release = resolve })

  try {
    await db.configuracionContable.createMany({ data: ids.map((id) => ({ id, patrimonio: 0 })) })
    await Promise.all(ids.map((id, index) => transact(db, async (tx) => {
      const rows = await tx.configuracionContable.findMany({ where: { id: { in: ids } } })
      if (++attempts[index] === 1 && ++readers === ids.length) release()
      await initialReads
      const sum = rows.reduce((total, row) => total + Number(row.patrimonio), 0)
      await tx.configuracionContable.update({ where: { id }, data: { patrimonio: sum + 1 } })
    })))
    const balances = await db.configuracionContable.findMany({ where: { id: { in: ids } } })
    expect(balances.map((row) => Number(row.patrimonio)).sort()).toEqual([1, 2])
    expect(attempts[0] + attempts[1]).toBeGreaterThan(2)
  } finally {
    try {
      await db.configuracionContable.deleteMany({ where: { id: { in: ids } } })
    } finally {
      await integration.finish()
    }
  }
}, 15_000)
