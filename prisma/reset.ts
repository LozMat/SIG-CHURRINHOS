import 'dotenv/config'
import { spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { Prisma } from '@prisma/client'
import { createPrisma } from '../src/server/prisma'
import { seedInitialData } from './initial-data'
import { resolveResetTarget } from './reset-safety'

async function confirmReset(destination: string) {
  console.log(`Destino autorizado: ${destination} (esquema public).`)
  console.log('La reinicialización elimina los datos y carga el seed demo inicial.')
  console.log(`Escribí ${destination} para confirmar:`)
  const input = createInterface({ input: process.stdin, terminal: false })
  try {
    for await (const answer of input) return answer.trim() === destination
    return false
  } finally {
    input.close()
  }
}

async function verifyInitialState(tx: Prisma.TransactionClient) {
  const users = await tx.usuario.findMany({
    orderBy: { nombreUsuario: 'asc' }, select: { nombreUsuario: true, estado: true, emailVerificadoEn: true, usuarioRoles: { select: { idRol: true } } },
  })
  const expectedUsers = ['admin', 'auditor', 'contable', 'produccion', 'stock', 'vendedor']
  if (users.length !== expectedUsers.length || users.some((user, index) => user.nombreUsuario !== expectedUsers[index]
    || user.estado !== 'ACTIVO' || !user.emailVerificadoEn || user.usuarioRoles.length !== 1)) {
    throw new Error('Las cuentas iniciales o sus roles no coinciden con el seed demo.')
  }
  if (!await tx.permiso.count() || !await tx.politicaSeguridad.count() || !await tx.unidadMedida.count()
    || !await tx.itemInventariable.count() || !await tx.receta.count() || !await tx.movimientoStock.count()
    || !await tx.configuracionContable.count() || await tx.categoriaMovimiento.count() !== 10
    || await tx.operacionContable.count() !== 32 || await tx.cliente.count() !== 5 || await tx.balanceMensual.count() !== 1
    || await tx.produccion.count({ where: { estado: 'FINALIZADO', codigoLote: 'LOT-DEMO-001' } }) !== 1) {
    throw new Error('La verificación de catálogos y operaciones iniciales falló.')
  }
}

async function reset() {
  const target = resolveResetTarget(process.env)
  if (!await confirmReset(target.destination)) throw new Error('Reinicialización cancelada. No se modificaron datos.')
  const migration = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: target.url }, stdio: 'inherit',
  })
  if (migration.status !== 0) throw new Error('No se pudieron aplicar las migraciones. No se inició la limpieza.')

  const db = createPrisma(target.url)
  try {
    await db.$transaction(async (tx) => {
      const [connection] = await tx.$queryRaw<{ database: string; schema: string }[]>`SELECT current_database() AS database, current_schema() AS schema`
      if (connection.database !== target.database || connection.schema !== 'public') throw new Error('El destino conectado no coincide con el destino autorizado.')

      // Los nombres provienen del esquema Prisma. RESTRICT impide truncar tablas externas relacionadas.
      const tables = Prisma.dmmf.datamodel.models.map((model) => {
        const table = (model.dbName ?? model.name).replace(/"/g, '""')
        return Prisma.raw(`"public"."${table}"`)
      })
      await tx.$executeRaw`TRUNCATE TABLE ${Prisma.join(tables)} RESTART IDENTITY RESTRICT`
      await seedInitialData(tx, true)
      await verifyInitialState(tx)
    }, { timeout: 60_000 })
  } finally {
    await db.$disconnect()
  }
  console.log(`Reinicialización verificada en ${target.destination}. Seed demo inicial cargado.`)
}

try {
  await reset()
} catch (error) {
  const detail = error instanceof Prisma.PrismaClientKnownRequestError ? `PostgreSQL rechazó la operación (${error.code}).`
    : error instanceof Prisma.PrismaClientInitializationError ? 'No se pudo iniciar la conexión con PostgreSQL.'
      : error instanceof Error ? error.message : 'Error inesperado.'
  console.error(`La reinicialización no se completó. ${detail}`)
  process.exitCode = 1
}
