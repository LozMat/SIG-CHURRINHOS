import { useId } from 'react'
import { Field } from './AccountingControls'

const thousandthsPerKilogram = 1_000
const minimum = 1 / thousandthsPerKilogram
const arrowClass = 'w-8 text-xs text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-600 disabled:opacity-40'

export function stepKilogramQuantity(value: string, direction: 1 | -1) {
  const current = Number(value)
  const thousandths = Math.round(current * thousandthsPerKilogram)
  if (thousandths / thousandthsPerKilogram !== current) return value

  const next = thousandths + direction * thousandthsPerKilogram
  return Number.isSafeInteger(next) && next > 0 ? String(next / thousandthsPerKilogram) : value
}

export default function OperationQuantityField({ unit, value, fractional=true, onChange }: {
  unit?: string
  fractional?:boolean
  value: string
  onChange: (value: string) => void
}) {
  const id = useId()
  const label = unit ? `Cantidad (${unit})` : 'Cantidad'
  if (unit !== 'kg') {
    return <Field label={label} type="number" min={fractional?minimum:1} step={fractional?minimum:1} required value={value}
      onChange={(event) => onChange(event.target.value)} />
  }

  const increased = stepKilogramQuantity(value, 1)
  const decreased = stepKilogramQuantity(value, -1)

  return (
    <div className="text-sm font-semibold text-slate-700">
      <label htmlFor={id}>{label}</label>
      <div className="mt-1 flex rounded-md border border-slate-300 bg-white focus-within:border-cyan-600 focus-within:ring-2 focus-within:ring-cyan-100">
        <input id={id} type="number" inputMode="decimal" min={minimum} step={minimum} required value={value}
          className="min-w-0 flex-1 rounded-l-md bg-transparent px-3 py-2 text-sm font-normal outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
            event.preventDefault()
            onChange(event.key === 'ArrowUp' ? increased : decreased)
          }} />
        <div className="grid shrink-0 grid-rows-2 border-l border-slate-300">
          <button className={`${arrowClass} rounded-tr-md`} type="button" aria-label="Aumentar cantidad en 1 kg"
            title="Aumentar 1 kg" onClick={() => onChange(increased)}>▴</button>
          <button className={`${arrowClass} rounded-br-md border-t border-slate-300`} type="button" aria-label="Disminuir cantidad en 1 kg"
            title="Disminuir 1 kg" disabled={decreased === value} onClick={() => onChange(decreased)}>▾</button>
        </div>
      </div>
    </div>
  )
}
