import { describe, expect, it } from 'vitest'
import { CommercialTotal, Discount, EconomicBalance, EconomicLine } from './accounting'

describe('contabilidad de gestión', () => {
  it('redondea cada detalle a centavos antes de sumar y aplicar el descuento', () => {
    const lines = [new EconomicLine('Producto', 0.125, 10.04, 0), new EconomicLine('Producto', 2, 5.11, 0.13)]
    const total = new CommercialTotal(lines, 2.05, Discount.create('PORCENTAJE', 10), 15)

    expect(total.subtotal.toFixed(2)).toBe('11.61')
    expect(total.discountAmount.toFixed(2)).toBe('1.16')
    expect(total.total.toFixed(2)).toBe('12.50')
  })

  it('aplica el límite de descuento sobre productos y mantiene separado el envío', () => {
    const lines = [new EconomicLine('Producto', 1, 0.10, 0)]
    expect(() => new CommercialTotal(lines, 100, Discount.create('FIJO', 0.01), 5)).toThrow(/hasta 5%/)
    expect(new CommercialTotal(lines, 0, Discount.create('PORCENTAJE', 5), 5).total.toFixed(2)).toBe('0.09')
  })

  it('compensa asientos en la columna original sin duplicar el tipo contrario', () => {
    const balance = new EconomicBalance().add('INGRESO', '100.00').add('EGRESO', '60.00')
    expect(balance.toJSON()).toEqual({ income: 100, expenses: 60, result: 40 })

    balance.add('EGRESO', '-60.00')
    expect(balance.toJSON()).toEqual({ income: 100, expenses: 0, result: 100 })
  })
})
