import { operatingTimeZone } from '../domain/operatingCalendar'
export const dateFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: operatingTimeZone, hourCycle: 'h23',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

export const shortDateFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: operatingTimeZone, hourCycle: 'h23',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

export const numberFormatter = new Intl.NumberFormat('es-AR', {
  maximumFractionDigits: 3,
})

export const moneyFormatter = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
})

export function formatDate(date: Date | null) {
  return date ? dateFormatter.format(date) : 'Sin registro'
}

export function formatShortDate(date: Date | null) {
  return date ? shortDateFormatter.format(date) : 'Sin registro'
}
