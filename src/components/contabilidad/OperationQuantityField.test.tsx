import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import OperationQuantityField, { stepKilogramQuantity } from './OperationQuantityField'

it('ajusta exactamente un kg y conserva la fracción ingresada', () => {
  expect(stepKilogramQuantity('1', 1)).toBe('2')
  expect(stepKilogramQuantity('1.125', 1)).toBe('2.125')
  expect(stepKilogramQuantity('1.125', -1)).toBe('0.125')
  expect(stepKilogramQuantity('1.001', -1)).toBe('0.001')
  expect(stepKilogramQuantity('0.125', -1)).toBe('0.125')
  expect(stepKilogramQuantity('1.1254', 1)).toBe('1.1254')
  expect(stepKilogramQuantity('', 1)).toBe('1')
})

it('mantiene el paso de validación decimal y reserva las flechas de 1 kg a esa unidad', () => {
  const render = (unit?: string) => renderToStaticMarkup(<OperationQuantityField unit={unit} value="1.125" onChange={() => {}} />)
  expect(render('kg')).toContain('aria-label="Aumentar cantidad en 1 kg"')
  expect(render('kg')).toContain('min="0.001" step="0.001"')
  expect(render('u')).toContain('min="0.001" step="0.001"')
  expect(render('u')).not.toContain('1 kg')
  expect(render()).not.toContain('1 kg')
})
