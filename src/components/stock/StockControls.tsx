import { useState, type ReactNode } from 'react'
import { numberFormatter } from '../../lib/format'

export const panelClass = 'rounded-lg border border-slate-200 bg-white'
export const fieldClass = 'w-full min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm'
export const primaryClass = 'rounded-md bg-cyan-700 px-4 py-2 text-sm font-bold text-white hover:bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-40'
export const secondaryClass = 'rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40'
export const cellClass = 'px-4 py-3 align-top'
const timezone = 'America/Argentina/Cordoba'
const localDate = new Intl.DateTimeFormat('es-AR', { timeZone: timezone, dateStyle: 'short', timeStyle: 'short' })
const inputDate = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone })
const dateOnly = /^\d{4}-\d{2}-\d{2}$/u

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid content-start gap-1.5 text-sm font-medium text-slate-700">
      <span>{label}</span>
      {children}
    </label>
  )
}

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className={panelClass}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <h2 className="text-base font-bold text-slate-900">{title}</h2>
        {actions}
      </header>
      {children}
    </section>
  )
}

export function Table({ headings, children, empty }: { headings: string[]; children: ReactNode; empty?: string }) {
  return (
    <div className="overflow-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
          <tr>{headings.map((heading) => <th data-pdf-omit={heading === 'Acciones' ? true : undefined} className={cellClass} key={heading} scope="col">{heading}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100 [.dark_&]:divide-slate-700">
          {empty ? <tr><td className={`${cellClass} text-slate-500`} colSpan={headings.length}>{empty}</td></tr> : children}
        </tbody>
      </table>
    </div>
  )
}

export function Tabs<T extends string>({
  options, active, onSelect,
}: {
  options: ReadonlyArray<{ id: T; label: string }>
  active: T
  onSelect: (tab: T) => void
}) {
  return (
    <nav aria-label="Vistas del módulo" className="flex flex-wrap gap-2">
      {options.map(({ id, label }) => (
        <button
          aria-pressed={active === id}
          className={active === id ? primaryClass : secondaryClass}
          key={id}
          onClick={() => onSelect(id)}
          type="button"
        >
          {label}
        </button>
      ))}
    </nav>
  )
}

// Every mutation uses the same pending state and leaves its server error visible for correction.
export function useOperation(onDataChange: () => void) {
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)

  async function run<T>(operation: () => Promise<T>, success: string | ((result: T) => string)) {
    setPending(true)
    setNotice(null)
    try {
      const result = await operation()
      onDataChange()
      setNotice({ text: typeof success === 'function' ? success(result) : success, error: false })
      return true
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : 'No se pudo completar la operación.', error: true })
      return false
    } finally {
      setPending(false)
    }
  }

  return { pending, notice, run }
}

export function Notice({ notice }: { notice: { text: string; error: boolean } | null }) {
  if (!notice) return null
  return (
    <p
      className={`rounded-md border px-3 py-2 text-sm ${notice.error ? 'border-rose-200 bg-rose-50 text-slate-900' : 'border-cyan-300 bg-cyan-50 text-slate-900'}`}
      role={notice.error ? 'alert' : 'status'}
    >
      {notice.text}
    </p>
  )
}

export function quantityLabel(value: string | number, unit: string) {
  return [numberFormatter.format(Number(value)), unit].filter(Boolean).join(' ')
}

export function dateLabel(value: string | Date | null | undefined) {
  if (!value) return '—'
  if (typeof value === 'string' && dateOnly.test(value)) return value.split('-').reverse().join('/')
  return localDate.format(new Date(value))
}

export function dateInputValue(value: string | Date = new Date()) {
  return typeof value === 'string' && dateOnly.test(value) ? value : inputDate.format(new Date(value))
}

export { exportCsv } from '../../lib/csv'
