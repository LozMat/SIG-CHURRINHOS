import { describe, expect, it } from 'vitest'
import { today } from '../src/server/http'
import { productionDays, randomInt, showcasePlan, showcaseTarget } from './showcase-plan'

describe('calendario de la demostración histórica', () => {
  it('usa el día operativo de Rosario y tres meses completos anteriores, incluido febrero bisiesto', () => {
    const beforeMidnight = today(new Date('2028-04-01T02:59:59Z'))
    const afterMidnight = today(new Date('2028-04-01T03:00:00Z'))
    expect(beforeMidnight).toBe('2028-03-31')
    const plan = showcasePlan(afterMidnight, 'prueba', afterMidnight)
    expect(plan.months.map(({ firstDay, lastDay }) => [firstDay, lastDay])).toEqual([
      ['2028-01-01', '2028-01-31'], ['2028-02-01', '2028-02-29'], ['2028-03-01', '2028-03-31'],
    ])
    expect(showcasePlan('2027-02-12', 'prueba', '2027-02-12').months.map(({ period }) => period))
      .toEqual(['2026-11', '2026-12', '2027-01'])
  })

  it('repite la identidad y el cronograma con la semilla y el período, y reparte 108 lotes', () => {
    const first = showcasePlan('2028-04-01', 'prueba', '2028-05-01')
    const repeat = showcasePlan('2028-04-20', 'prueba', '2028-05-01')
    expect(repeat).toEqual(first)
    expect(showcasePlan('2028-04-20', 'otra', '2028-05-01').prefix).not.toBe(first.prefix)
    const draw = randomInt(first.randomSeed)
    for (const month of first.months) {
      const days = productionDays(month, draw)
      expect(new Set(days.map(({ date }) => date)).size).toBeGreaterThan(17)
      expect(days.some(({ shifts }) => shifts === 1)).toBe(true)
      expect(days.some(({ shifts }) => shifts === 2)).toBe(true)
      expect(days.every(({ date }) => date > month.firstDay && date < month.lastDay && new Date(date).getUTCDay() !== 0)).toBe(true)
      expect(days.reduce((sum, { shifts }) => sum + shifts, 0)).toBe(month.lots)
    }
    expect(first.months.reduce((sum, month) => sum + month.lots, 0)).toBe(108)
  })

  it('rechaza fechas inválidas, referencias futuras y semillas ambiguas', () => {
    for (const day of ['2028-02-30', '2028-2-01', '2028-06-01']) {
      expect(() => showcasePlan(day, 'prueba', '2028-05-01')).toThrow()
    }
    expect(() => showcasePlan('2028-02-01', 'dos palabras', '2028-05-01')).toThrow()
  })

  it('rechaza producción y destinos ambiguos, y requiere entorno explícito para una base remota', () => {
    const local = 'postgresql://localhost/demostracion'
    expect(showcaseTarget(undefined, local)).toBe(local)
    expect(() => showcaseTarget('production', local)).toThrow()
    expect(() => showcaseTarget(undefined, 'postgresql://remoto/demostracion')).toThrow()
    expect(() => showcaseTarget('test', 'postgresql://localhost')).toThrow()
    expect(() => showcaseTarget('test', 'postgresql://localhost/contabilidad')).toThrow()
    expect(() => showcaseTarget('test', 'postgresql://localhost/demostracion?host=destino-remoto')).toThrow()
    expect(showcaseTarget('test', local)).toBe(local)
  })
})
