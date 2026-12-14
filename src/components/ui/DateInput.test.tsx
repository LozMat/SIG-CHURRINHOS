import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { Field } from '../contabilidad/AccountingControls'
import { AccountField } from '../seguridad/AccountFields'
import DateInput from './DateInput'

afterEach(() => vi.useRealTimers())

it('usa el día operativo de Córdoba como referencia para fechas que permanecen vacías', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-15T02:30:00.000Z'))
  const controls = [
    <DateInput name="fecha" value="" onChange={() => {}} />,
    <Field label="Desde" name="from" type="date" />,
    <AccountField label="Hasta" name="until" type="date" />,
  ]

  for (const control of controls) {
    const markup = renderToStaticMarkup(control)
    expect(markup).toContain('type="date"')
    expect(markup).toContain('data-empty="true"')
    expect(markup).toContain('placeholder="14/12/2026"')
    expect(markup).toContain('Fecha de hoy 14/12/2026')
    expect(markup).not.toContain('value="2026-12-14"')
  }
})

it('conserva el valor, el límite y la validación de un campo con fecha inicial', () => {
  const markup = renderToStaticMarkup(<DateInput name="fecha" defaultValue="2024-12-01" max="2024-12-31" required />)

  expect(markup).toContain('value="2024-12-01"')
  expect(markup).toContain('max="2024-12-31"')
  expect(markup).toContain('required=""')
  expect(markup).not.toContain('date-field-placeholder')
})
