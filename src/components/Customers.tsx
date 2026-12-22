import { usePanelNavigation } from './ui/usePanelNavigation'
import { useEffect, useState, type FormEvent } from 'react'
import type { User } from '../domain/security'
import { api, sendJson } from '../lib/api'
import { accountingMoney, displayAccountingDate } from '../application/accountingApi'
import Search, { type Option } from './ui/Search'
import { Field, primary, secondary, card } from './contabilidad/AccountingControls'

const labels = {
  nombre: 'Nombre',
  telefono: 'Teléfono',
  email: 'Correo',
  documento: 'DNI/CUIT',
  domicilio: 'Domicilio',
  observaciones: 'Observaciones',
}
const flags = { revendedor: 'Revendedor', puntoVenta: 'Punto de venta', final: 'Consumidor final' }
type Customer = Record<keyof typeof labels, string | null> &
  Record<keyof typeof flags, boolean> & {
    id: number
    activo: boolean
    alta: string
    operaciones: {
      id: number
      fecha: string
      total: string
      anuladaEn: string | null
      detalles: { concepto: string; cantidad: string }[]
    }[]
  }
type RequestRow = {
  id: number
  sale: number
  before: string | null
  after: string | null
  customerId: number | null
}
export function CustomerForm({
  customer,
  onClose,
  onSave,
}: {
  customer?: Customer
  onClose: () => void
  onSave: (value: Option) => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    event.stopPropagation()
    const form = new FormData(event.currentTarget)
    const data = {
      ...Object.fromEntries(form),
      ...Object.fromEntries(Object.keys(flags).map((k) => [k, form.has(k)])),
    }
    const save = (accept: string) =>
      sendJson<Option | { warning: string }>(
        '/api/customers' + (customer ? '/' + customer.id : '') + accept,
        data,
        customer ? 'PUT' : 'POST',
      )
    setBusy(true)
    try {
      let result = await save('')
      if ('warning' in result && confirm(result.warning)) result = await save('?accept=1')
      if ('id' in result) onSave(result)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className={card + ' space-y-4'} onSubmit={submit}>
      <h2 className="font-bold">{customer ? 'Editar cliente' : 'Nuevo cliente'}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
          <Field
            key={k}
            autoFocus={k === 'nombre'}
            label={labels[k]}
            name={k}
            required={k === 'nombre'}
            type={k === 'email' ? 'email' : 'text'}
            maxLength={k === 'observaciones' ? 500 : 150}
            defaultValue={customer?.[k] ?? ''}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-4">
        {(Object.keys(flags) as (keyof typeof flags)[]).map((k) => (
          <label key={k}>
            <input name={k} type="checkbox" defaultChecked={customer?.[k]} /> {flags[k]}
          </label>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <button className={secondary} type="button" onClick={onClose}>
        Cancelar
      </button>{' '}
      <button className={primary} disabled={busy}>
        Guardar cliente
      </button>
    </form>
  )
}

export default function Customers({ user }: { user: User }) {
  const [choice, choose] = useState<Option>()
  const [customer, setCustomer] = useState<Customer>()
  const [target, setTarget] = useState<Option>()
  const [inactive, setInactive] = useState(false)
  const [form, setForm] = useState<'edit' | 'new'>()
  const [rows, setRows] = useState<RequestRow[]>([])
  const [error, setError] = useState('')
  const panel = usePanelNavigation<HTMLElement>(null)
  const [sale, setSale] = useState('')
  const [loading, setLoading] = useState(true)
  const [revision, refresh] = useState(0)
  useEffect(() => {
    let live = true
    const controller = new AbortController()
    const { signal } = controller
    setError('')
    setCustomer(undefined)
    setLoading(true)
    setRows([])
    void Promise.all([
      choice ? api<Customer>('/api/customers/' + choice.id, { signal }) : undefined,
      api<RequestRow[]>('/api/assignments', { signal }),
    ]).then(([detail, requests]) => {
      if (!live) return
      if (!Array.isArray(requests) || (choice && !Array.isArray(detail?.operaciones))) {
        throw new Error('Información de clientes incompleta.')
      }
      setCustomer(detail)
      setRows(requests)
    }).catch((e) => {
      if (live) setError(e.message)
    }).finally(() => {
      if (live) setLoading(false)
    })
    return () => {
      live = false
      controller.abort()
    }
  }, [choice, revision])
  async function change(path: string, body: unknown) {
    try {
      await sendJson('/api/' + path, body)
      setError('')
      setSale('')
      setTarget(undefined)
      refresh((v) => v + 1)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const approve =
    user.hasPermission('CLI_APROBAR') && user.roles.some((r) => ['Administrador', 'Auditor'].includes(r.name))
  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-black">Clientes</h1>
      <div className={card + ' flex flex-wrap gap-4 items-end'}>
        <Search
          key={String(inactive) + revision}
          entity="clients"
          label="Buscar cliente"
          inactive={inactive}
          value={choice}
          onChange={(v) => {
            choose(v)
            setForm(undefined)
          }}
        />
        <label>
          <input
            type="checkbox"
            checked={inactive}
            onChange={() => {
              setInactive(!inactive)
              choose(undefined)
              setForm(undefined)
            }}
          />{' '}
          Ver inactivos
        </label>
        {user.hasPermission('CLI_CREAR') && (
          <button className={primary} onClick={() => setForm('new')}>
            Nuevo cliente
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          {error} <button type="button" className="underline" onClick={() => refresh(v=>v+1)}>Reintentar</button>
        </p>
      )}
      {form ? (
        <CustomerForm
          key={form}
          customer={form === 'edit' ? customer : undefined}
          onClose={() => setForm(undefined)}
          onSave={(v) => {
            choose(v)
            setForm(undefined)
            setInactive(false)
          }}
        />
      ) : (
        customer && (
          <section className={card + ' space-y-3'}>
            <h2 className="font-bold">
              {customer.nombre} · C-{customer.id} · {customer.activo ? 'Activo' : 'Inactivo'}
            </h2>
            <p>
              Alta {displayAccountingDate(customer.alta)} ·{' '}
              {[
                customer.email,
                customer.telefono,
                customer.documento,
                customer.domicilio,
                customer.observaciones,
                ...(Object.keys(flags) as (keyof typeof flags)[]).filter((k) => customer[k]).map((k) => flags[k]),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {customer.activo && user.hasPermission('CLI_EDITAR') && (
              <button className={secondary} onClick={() => setForm('edit')}>
                Editar
              </button>
            )}
            {customer.activo && user.hasPermission('CLI_INACTIVAR') && (
              <button
                className={secondary}
                onClick={() => {
                  if (confirm('¿Inactivar a ' + customer.nombre + '?'))
                    void change('customers/' + customer.id + '/inactive', {})
                }}
              >
                Inactivar
              </button>
            )}
            <h3 className="font-bold">Historial de ventas</h3>
            {!customer.operaciones.length && <p>Sin ventas registradas.</p>}
            {customer.operaciones.map((o) => (
              <div className="border-t py-2" key={o.id}>
                #{o.id} · {displayAccountingDate(o.fecha)} · {accountingMoney.format(Number(o.total))} ·{' '}
                {o.anuladaEn ? 'Anulada' : 'Confirmada'} ·{' '}
                {o.detalles.map((d) => d.cantidad + ' × ' + d.concepto).join(', ')}{' '}
                {!o.anuladaEn && (
                  <button className={secondary} onClick={event => { panel.open(event.currentTarget); setSale(String(o.id)) }}>
                    Reasignar
                  </button>
                )}
              </div>
            ))}
          </section>
        )
      )}
      <section {...panel.target} className={card + ' space-y-3'}>
        <h2 className="font-bold">Reasignar una venta finalizada</h2>
        <form
          className="flex items-end flex-wrap gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void change('assignments', { sale: Number(sale), customerId: target?.id ?? null })
          }}
        >
          <Field
            type="number"
            min="1"
            label="Venta n.º"
            required
            value={sale}
            onChange={(e) => setSale(e.target.value)}
          />
          <Search
            entity="clients"
            label="Nuevo cliente"
            value={target}
            onChange={setTarget}
            placeholder="Cliente no registrado"
          />
          <button className={primary}>Solicitar reasignación</button>
        </form>
        {loading && <p role="status">Cargando clientes…</p>}
        {!loading && !error && !rows.length && <p>Sin solicitudes pendientes.</p>}
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2">
            Pendiente · Venta #{r.sale} · {r.before ?? 'Sin registrar'} →{' '}
            {r.after ? r.after + ' · C-' + r.customerId : 'Sin registrar'}
            {approve &&
              [true, false].map((a) => (
                <button
                  className={secondary}
                  key={String(a)}
                  onClick={() => change('assignments/' + r.id, { approve: a })}
                >
                  {a ? 'Aprobar' : 'Rechazar'}
                </button>
              ))}
          </div>
        ))}
      </section>
    </div>
  )
}
