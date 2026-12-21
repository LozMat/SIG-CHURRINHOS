export const operatingTimeZone = 'America/Argentina/Buenos_Aires'
const operatingCalendar = new Intl.DateTimeFormat('sv-SE', { timeZone: operatingTimeZone })
export const operatingTime = new Intl.DateTimeFormat('es-AR', {
  timeZone: operatingTimeZone, hourCycle: 'h23', dateStyle: 'short', timeStyle: 'medium',
})

export function operatingDate(date = new Date()) {
  return operatingCalendar.format(date)
}

export type DateRange = { from: string; to: string }
export type RangePreset = 'today' | 'week' | 'current' | 'previous' | 'complete' | 'year'

export function presetDateRange(preset: RangePreset, reference = operatingDate()): DateRange {
  const month = `${reference.slice(0, 7)}-01`
  if (preset === 'today') return {from:reference,to:reference}
  if (preset === 'week') return {from:shiftDays(reference,-((new Date(reference).getUTCDay()+6)%7)),to:reference}
  if (preset === 'current') return { from: month, to: reference }
  if (preset === 'year') return { from: `${reference.slice(0, 4)}-01-01`, to: reference }
  return { from: shiftMonths(month, preset === 'previous' ? -1 : -3), to: shiftDays(month, -1) }
}

function shiftMonths(firstOfMonth: string, delta: number) {
  const date = new Date(firstOfMonth)
  date.setUTCMonth(date.getUTCMonth() + delta)
  return date.toISOString().slice(0, 10)
}

export function shiftDays(day: string, delta: number) {
  const date = new Date(day)
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}

export function rangeMonths({ from, to }: DateRange) {
  const months: string[] = []
  for (let day = `${from.slice(0, 7)}-01`; day <= to; day = shiftMonths(day, 1)) months.push(day.slice(0, 7))
  return months
}

// Busca el inicio civil en el huso del negocio, incluso con los cambios históricos de huso.
export function startOfOperatingDay(day: string) {
  const nominal = new Date(day).getTime()
  let lower = nominal - 86_400_000
  let upper = nominal + 86_400_000
  while (upper - lower > 1) {
    const middle = Math.floor((lower + upper) / 2)
    if (operatingDate(new Date(middle)) < day) lower = middle
    else upper = middle
  }
  return new Date(upper)
}

export function operatingDateRange({ from, to }: DateRange) {
  return { gte: startOfOperatingDay(from), lt: startOfOperatingDay(shiftDays(to, 1)) }
}
