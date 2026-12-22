import 'dotenv/config'
import { createPrisma, transact } from '../src/server/prisma'
import { seedInitialData } from './initial-data'

const db = createPrisma()
const demo = process.argv.includes('--demo')

try {
  await transact(db, (tx) => seedInitialData(tx, demo), { timeout: 60000 })
  console.log(demo ? 'Datos de demostración listos.' : 'Administrador, permisos, categorías y unidades inicializados.')
} finally {
  await db.$disconnect()
}
