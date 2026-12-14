import { useId, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { accountingMoney, type AccountingTotals, type OperationType, type PaymentMethod } from '../../application/accountingApi'
import DateInput from '../ui/DateInput'

export const operationLabels: Record<OperationType, string> = { COMPRA: 'Compra', VENTA: 'Venta', INGRESO: 'Ingreso', EGRESO: 'Egreso' }
export const paymentLabels: Record<PaymentMethod, string> = { EFECTIVO: 'Efectivo', TRANSFERENCIA: 'Transferencia', TARJETA: 'Tarjeta', OTRO: 'Otro' }

export const card = 'rounded-lg border border-slate-200 bg-white p-4'
const fieldClass = 'block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100'
export const inputClass = `mt-1 ${fieldClass}`
export const primary = 'inline-flex items-center justify-center rounded-md bg-cyan-700 px-4 py-2 text-sm font-bold text-white hover:bg-cyan-800 disabled:opacity-40'
export const secondary = 'inline-flex items-center justify-center rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40'
export const textLink = 'text-sm font-semibold text-cyan-700 underline-offset-4 hover:underline'
export const cell = 'px-3 py-2.5 text-sm text-slate-700'

export function Field({ label, type, className, ...props }: ComponentPropsWithoutRef<'input'> & { label: string }) {
  return <label className="block text-sm font-semibold text-slate-700">{label}
    {type === 'date' ? <DateInput className={className ?? fieldClass} wrapperClassName={className ? undefined : 'mt-1'} {...props} />
      : <input className={className ?? inputClass} type={type} {...props} />}
  </label>
}

export function Select({ label, children, ...props }: ComponentPropsWithoutRef<'select'> & { label: string }) {
  const generatedId = useId()
  const id = props.id ?? generatedId
  return (
    <div className="text-sm font-semibold text-slate-700">
      <label htmlFor={id}>{label}</label>
      <select className={inputClass} {...props} id={id}>{children}</select>
    </div>
  )
}

export function PaymentSelect(props: Omit<ComponentPropsWithoutRef<'select'>, 'children'> & { label?: string }) {
  return (
    <Select label="Medio de pago" {...props}>
      {!props.required && <option value="">Todos</option>}
      {props.required && props.defaultValue === '' && <option value="" disabled>Elegí un medio de pago</option>}
      {(Object.entries(paymentLabels) as [PaymentMethod, string][]).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </Select>
  )
}

export function LedgerTable({ headings, children }: { headings: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full text-left">
        <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500"><tr>{headings.map((heading) => <th key={heading} scope="col" className="whitespace-nowrap px-3 py-2.5">{heading}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  )
}

export function EmptyRow({ columns, children }: { columns: number; children: ReactNode }) {
  return <tr><td colSpan={columns} className="px-3 py-5 text-center text-sm text-slate-500">{children}</td></tr>
}

export function LedgerTotals({ totals, extra = [] }: { totals: AccountingTotals; extra?: { label: string; value: string }[] }) {
  const metrics = [
    { label: 'Ingresos', value: accountingMoney.format(totals.income) },
    { label: 'Egresos', value: accountingMoney.format(totals.expenses) },
    { label: 'Resultado', value: accountingMoney.format(totals.result) },
    ...extra,
  ]
  return <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{metrics.map(({ label, value }) => (
    <div className={card} key={label}><dt className="text-sm font-semibold text-slate-500">{label}</dt><dd className="mt-1 text-xl font-black tabular-nums text-slate-950">{value}</dd></div>
  ))}</dl>
}

export function optionalString(form: FormData, field: string) {
  return String(form.get(field) ?? '').trim() || undefined
}

export function optionalNumber(form: FormData, field: string) {
  const value = optionalString(form, field)
  return value === undefined ? undefined : Number(value)
}
