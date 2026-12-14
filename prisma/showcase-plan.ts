import { createHash } from 'node:crypto'
import { isoDate, today } from '../src/server/http'

export const monthlyLotCounts = [34, 36, 38] as const

export function showcaseTarget(nodeEnv: string | undefined, databaseUrl: string | undefined) {
  if (nodeEnv !== undefined && !['development', 'test'].includes(nodeEnv)) {
    throw new Error('La carga histórica está habilitada únicamente en desarrollo y pruebas.')
  }
  const url = URL.parse(databaseUrl ?? '')
  if (!url || !['postgresql:', 'postgres:'].includes(url.protocol) || !url.hostname || url.pathname.length <= 1) {
    throw new Error('Configurá DATABASE_URL con una base PostgreSQL de desarrollo o pruebas.')
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  const database = url.pathname.slice(1)
  if (!nodeEnv && !local) {
    throw new Error('Para una base remota de demostración, configurá NODE_ENV=development o NODE_ENV=test.')
  }
  const demoName = /(?:^|[_-])(?:dev|test|testing|qa|demo|showcase|demostracion)(?:$|[_-])/i
  if ((!demoName.test(database) && !(local && database === 'sig_churrinhos'))
      || [...url.searchParams.keys()].some((key) => ['host', 'hostaddr', 'dbname', 'port', 'service'].includes(key.toLowerCase()))) {
    throw new Error('Elegí una base identificada como desarrollo, prueba o demostración en DATABASE_URL.')
  }
  return databaseUrl!
}

export function addDays(date: string, count: number) {
  const result = new Date(`${date}T00:00:00Z`)
  result.setUTCDate(result.getUTCDate() + count)
  return isoDate(result)
}

export function showcasePlan(reference: string, seed: string, currentDay = today()) {
  const anchor = new Date(`${reference}T00:00:00Z`)
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(reference) || !Number.isFinite(anchor.getTime()) || isoDate(anchor) !== reference || reference > currentDay) {
    throw new Error('Usá una fecha de referencia válida con formato AAAA-MM-DD que no supere el día operativo actual.')
  }
  if (!/^[\w-]{1,40}$/.test(seed)) throw new Error('Usá una semilla de 1 a 40 caracteres, con letras, números, guiones o guiones bajos.')
  anchor.setUTCDate(1)
  anchor.setUTCMonth(anchor.getUTCMonth() - 3)
  const months = monthlyLotCounts.map((lots, index) => {
    const period = isoDate(anchor).slice(0, 7)
    anchor.setUTCMonth(anchor.getUTCMonth() + 1)
    const lastDay = addDays(isoDate(anchor), -1)
    return { period, firstDay: `${period}-01`, lastDay, lots, index }
  })
  const hash = createHash('sha256').update(`1:${months[0].period}:${seed}`).digest()
  const prefix = `HIST-${months[0].period.replace('-', '')}-${hash.toString('hex').slice(0, 8).toUpperCase()}`
  return { months, prefix, randomSeed: hash.readUInt32BE(0) }
}

export type ShowcasePlan = ReturnType<typeof showcasePlan>
export type ShowcaseMonth = ShowcasePlan['months'][number]

export function randomInt(seed: number) {
  let state = seed
  return (min: number, max: number) => {
    // En cada paso se avanza sobre un espacio de 32 bits para reproducir la misma secuencia.
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return min + Math.floor((state / 2 ** 32) * (max - min + 1))
  }
}

export function productionDays(month: ShowcaseMonth, draw: ReturnType<typeof randomInt>) {
  const options = []
  for (let date = addDays(month.firstDay, 1); date < month.lastDay; date = addDays(date, 1)) {
    if (new Date(date).getUTCDay() !== 0) options.push({ date, rank: draw(0, 1_000_000) })
  }
  const activeDays = options.sort((a, b) => a.rank - b.rank).slice(0, draw(Math.max(19, Math.floor(month.lots / 2) + 1), 22))
  const secondShifts = new Set(activeDays.slice(0, month.lots - activeDays.length).map(({ date }) => date))
  return activeDays.sort((a, b) => a.date.localeCompare(b.date))
    .map(({ date }) => ({ date, shifts: secondShifts.has(date) ? 2 : 1 }))
}
