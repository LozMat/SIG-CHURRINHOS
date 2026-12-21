import { expect, it } from 'vitest'
import { operatingTime, operatingTimeZone, operatingDate, operatingDateRange, presetDateRange, rangeMonths } from './operatingCalendar'

it('usa el día civil de Rosario y límites de inicio y fin excluyente', () => {
  expect(operatingDate(new Date('2026-12-01T02:59:59.999Z'))).toBe('2026-11-30')
  expect(operatingDate(new Date('2026-12-01T03:00:00.000Z'))).toBe('2026-12-01')
  const bounds = operatingDateRange({ from: '2026-11-30', to: '2026-12-01' })
  expect(bounds.gte.toISOString()).toBe('2026-11-30T03:00:00.000Z')
  expect(bounds.lt.toISOString()).toBe('2026-12-02T03:00:00.000Z')
})

it('calcula períodos completos al cruzar el año y considera el año bisiesto', () => {
  expect(presetDateRange('year', '2027-01-03')).toEqual({ from: '2027-01-01', to: '2027-01-03' })
  expect(presetDateRange('current', '2027-01-03')).toEqual({ from: '2027-01-01', to: '2027-01-03' })
  expect(presetDateRange('previous', '2028-03-01')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
  const range = presetDateRange('complete', '2027-01-03')
  expect(range).toEqual({ from: '2026-10-01', to: '2026-12-31' })
  expect(rangeMonths(range)).toEqual(['2026-10', '2026-11', '2026-12'])
})

it('mantiene el día de Rosario y la hora local aunque cambie la zona del proceso', () => {
  expect(operatingTime.resolvedOptions().timeZone).toMatch(/Buenos_Aires/)
  expect(operatingTimeZone).toBe('America/Argentina/Buenos_Aires')
  const midnight = new Date('2027-01-01T03:00:00Z')
  expect(operatingTime.format(midnight)).toContain('00:00:00')
  expect(operatingDate(new Date(midnight.valueOf()-1))).toBe('2026-12-31')
  expect(operatingDate(midnight)).toBe('2027-01-01')
})
