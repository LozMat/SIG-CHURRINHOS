import { operatingTimeZone, operatingDateRange } from '../../domain/operatingCalendar'
import Search,{type Option} from '../ui/Search'
import { PdfButton } from '../ui/PdfReport'
import { loadReportPages } from './loadReportPages'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { securityApi, type AuditIdentity, type AuditQuery, type SecurityAuditEvent } from '../../application/securityApi'
import { formatDate } from '../../lib/format'
import Badge from '../ui/Badge'
import { AccountField, FormNotice, accountButton, secondaryButton } from './AccountFields'

interface AccessLogProps {
  suggestions: SecurityAuditEvent[]
  users: AuditIdentity[]
  revision: number
}

const pageSize = 50
const operatingDay = new Intl.DateTimeFormat('es-AR', { timeZone: operatingTimeZone, dateStyle: 'short' })

export default function AccessLog({ suggestions, users, revision }: AccessLogProps) {
  const filterId = useId()
  const reportSource = useRef<HTMLDivElement>(null)
  const [actor,setActor]=useState<Option>()
  const upper = useRef<number | undefined>(undefined)
  const [filters, setFilters] = useState<AuditQuery>({})
  const [page, setPage] = useState(1)
  const [events, setEvents] = useState<SecurityAuditEvent[]>([])
  const [error, setError] = useState('')
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const userNames = new Map(users.map((user) => [user.id, user.name]))

  useEffect(() => {
    const request = new AbortController()
    setLoading(true)
    setError('')
    // Comprueba si hay más resultados cuando la página está completa.
    void (async () => {
      try {
        const result = await securityApi.audit({...filters,upperId:upper.current?.toString()}, page, pageSize, request.signal)
        if (request.signal.aborted) return
        upper.current = result.upperId
        setEvents(result.events)
        setHasMore(result.more)
      } catch (caught) {
        if (!request.signal.aborted) {
          setEvents([])
          setError(caught instanceof Error ? caught.message : 'No se pudo consultar la auditoría.')
        }
      } finally {
        if (!request.signal.aborted) setLoading(false)
      }
    })()
    return () => request.abort()
  }, [filters, page, revision])

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const value = (key: string) => String(data.get(key) ?? '').trim() || undefined
    upper.current=undefined
    setPage(1)
    setFilters({
      eventId:value('eventId'),correlationId:value('correlationId'),text:value('text'),
      userId: value('userId'), module: value('module'), action: value('action'), result: value('result'),
      entity: value('entity'), entityId: value('entityId'),
      from: dateBoundary(value('from'), false), until: dateBoundary(value('until'), true),
    })
  }


  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-black uppercase tracking-wide text-slate-900">Registro de auditoría</h2>
        <div className="flex flex-wrap items-start gap-2">
          <a className={secondaryButton} href={securityApi.exportAudit({...filters,upperId:upper.current?.toString()})} download>Exportar CSV</a>
          <PdfButton kind="Auditoria" title="Registro de auditoría" source={reportSource} metadata={[
            filters.userId && `Usuario: ${filters.userId === '0' ? 'No identificado' : userNames.get(Number(filters.userId)) ?? '#' + filters.userId}`,
            filters.correlationId && 'Correlación '+filters.correlationId, filters.eventId && 'Evento #'+filters.eventId,
            filters.text && 'Detalle '+filters.text,
            filters.module && `Módulo: ${filters.module}`, filters.action && `Acción: ${eventLabel(filters.action)}`,
            filters.result && `Resultado: ${filters.result}`, filters.entity && `Entidad: ${filters.entity}`,
            filters.entityId && `Registro afectado: #${filters.entityId}`,
            filters.from && `Desde ${operatingDay.format(new Date(filters.from))}`,
            filters.until && `Hasta ${operatingDay.format(new Date(Date.parse(filters.until) - 1))}`,
          ]} loadRows={async (signal) => {
            const rows = await loadReportPages(async (page, size, request) => (await securityApi.audit({...filters,upperId:upper.current?.toString()}, page, size, request)).events, signal)
            return rows.map((event) => [event.id,event.correlationId,formatDate(event.occurredAt), actorName(event, userNames), event.module,
              eventLabel(event.action), entityName(event, userNames), event.result, event.detail, event.ipAddress])
          }} empty="No hay eventos para los filtros aplicados." />
        </div>
      </div>
      <form onReset={()=>setActor(undefined)} className="space-y-3 border-b border-slate-200 px-4 py-3" onSubmit={apply}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <input type="hidden" name="userId" value={actor?.id??''}/>
          <Search entity="local" label="Usuario que realizó la acción" placeholder="Todos" value={actor} onChange={setActor}
            options={[{id:0,name:'No identificado',code:'0'},...users.map(u=>({id:u.id,name:u.name,code:'@'+u.username}))]}/>
          <FilterSelect label="Módulo" name="module">
            <option value="">Todos</option>
            {['CLIENTES', 'VARIABLES', 'SEGURIDAD', 'STOCK', 'PRODUCCION', 'CONTABILIDAD','PANEL','SISTEMA'].map((item) => <option key={item} value={item}>{item}</option>)}
          </FilterSelect>
          <AccountField label="Acción" name="action" list={`${filterId}-actions`} maxLength={100} />
          <datalist id={`${filterId}-actions`}>{unique(suggestions.map((item) => item.action)).map((item) => <option key={item} value={item}>{eventLabel(item)}</option>)}</datalist>
          <FilterSelect label="Resultado" name="result">
            <option value="">Todos</option>
            {['OK', 'RECHAZADO', 'ERROR'].map((item) => <option key={item} value={item}>{item}</option>)}
          </FilterSelect>
          <AccountField label="Entidad afectada" name="entity" list={`${filterId}-entity`} maxLength={80} />
          <datalist id={`${filterId}-entity`}>{unique(suggestions.map((item) => item.affectedEntity)).map((item) => <option key={item} value={item} />)}</datalist>
          <AccountField label="ID del registro afectado" name="entityId" type="number" min={1} step={1} />
          <AccountField label="ID del evento" name="eventId" type="number" min={1} />
          <AccountField label="Correlación" name="correlationId" maxLength={36} />
          <AccountField label="Texto del detalle" name="text" maxLength={150} />
          <AccountField label="Desde" name="from" type="date" />
          <AccountField label="Hasta" name="until" type="date" />
        </div>
        <div className="flex gap-2">
          <button className={accountButton} type="submit">Aplicar filtros</button>
          <button className={secondaryButton} onClick={() => { upper.current=undefined;setFilters({}); setPage(1) }} type="reset">Limpiar filtros</button>
        </div>
      </form>
      <div className="space-y-2 px-4 py-2">
        <FormNotice message={error} error />
        {loading && <p className="text-xs text-slate-500" role="status">Cargando registros…</p>}
      </div>
      <div ref={reportSource} className="overflow-auto">
        <table className="w-full min-w-[1000px] text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>{['ID','Correlación','Fecha · Rosario', 'Usuario', 'Módulo', 'Acción', 'Entidad afectada', 'Resultado', 'Detalle', 'IP'].map((item) => <th key={item} className="px-4 py-3">{item}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {events.map((event) => (
              <tr className="hover:bg-slate-50" key={event.id}>
                <td className="px-4 py-3">#{event.id}</td>
                <td className="px-4 py-3"><code className="block w-36 break-all text-xs">{event.correlationId}</code>
                  <EventChanges id={event.id}/></td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDate(event.occurredAt)}</td>
                <td className="px-4 py-3 font-semibold text-slate-900">{actorName(event, userNames)}</td>
                <td className="px-4 py-3 text-slate-600">{event.module}</td>
                <td className="px-4 py-3 text-slate-600">{eventLabel(event.action)}</td>
                <td className="px-4 py-3 text-slate-600">
                  {entityName(event, userNames)}
                </td>
                <td className="px-4 py-3"><Badge tone={event.result === 'OK' ? 'success' : event.result === 'RECHAZADO' ? 'warning' : 'danger'}>{event.result}</Badge></td>
                <td className="px-4 py-3 text-slate-600">{event.detail}</td>
                <td className="px-4 py-3 text-slate-500">{event.ipAddress}</td>
              </tr>
            ))}
            {!loading && !error && events.length === 0 && <tr><td className="px-4 py-6 text-center text-slate-500" colSpan={10}>No hay eventos para los filtros aplicados.</td></tr>}
          </tbody>
        </table>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
        <span className="text-sm text-slate-600">Página {page}</span>
        <div className="flex gap-2">
          <button className={secondaryButton} disabled={page === 1 || loading} onClick={() => setPage((current) => current - 1)} type="button">Anterior</button>
          <button className={secondaryButton} disabled={!hasMore || loading} onClick={() => setPage((current) => current + 1)} type="button">Siguiente</button>
        </div>
      </footer>
    </section>
  )
}

function FilterSelect({ children, label, name }: { children: ReactNode; label: string; name: string }) {
  const id = useId()
  return (
    <div className="text-sm font-semibold text-slate-700">
      <label htmlFor={id}>{label}</label>
      <select id={id} name={name} className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-normal">{children}</select>
    </div>
  )
}

function actorName(event: SecurityAuditEvent, userNames: Map<number, string>) {
  return event.userName ?? (event.userId ? userNames.get(event.userId) ?? `Usuario #${event.userId}` : 'No identificado')
}

function entityName(event: SecurityAuditEvent, userNames: Map<number, string>) {
  if (event.affectedEntityId === null) return event.affectedEntity
  if (event.affectedEntity === 'Usuario') return userNames.get(event.affectedEntityId) ?? `Usuario #${event.affectedEntityId}`
  return `${event.affectedEntity} #${event.affectedEntityId}`
}

function eventLabel(action: string) {
  if (action === 'LOGIN') return 'Inicio de sesión'
  if (action === 'LOGOUT') return 'Cierre de sesión'
  return action.replace(/_/g, ' ').toLocaleLowerCase('es-AR').replace(/^./, (initial) => initial.toUpperCase())
}

function dateBoundary(date: string | undefined, end: boolean) {
  if (!date) return undefined
  // El rango usa el calendario argentino y un límite superior exclusivo.
  const range = operatingDateRange({ from: date, to: date })
  return (end ? range.lt : range.gte).toISOString()
}

function unique<T>(items: T[]) {
  return [...new Set(items)].sort()
}

function EventChanges({id}:{id:number}) {
  const [rows,setRows]=useState<Awaited<ReturnType<typeof securityApi.auditChanges>>>()
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  return <details className="mt-2" onToggle={async e=>{
    if(!e.currentTarget.open||rows||busy) return
    setBusy(true)
    setError('')
    try{setRows(await securityApi.auditChanges(id))}
    catch(err){setError((err as Error).message)}
    finally{setBusy(false)}
  }}>
    <summary className="cursor-pointer font-semibold text-cyan-800">Cambios vinculados</summary>
    {busy&&'Consultando…'}
    {error&&<p role="alert">{error}</p>}
    {rows?.length===0&&<p>Sin cambios de datos vinculados.</p>}
    {rows&&rows.length>0&&<div className="mt-2 max-h-72 w-96 overflow-auto text-xs">
      {rows.map((row,i)=><section key={i} className="border-t py-2">
        <strong>{row.tabla}</strong>
        <div className="grid grid-cols-2 gap-2">
          {[row.antes,row.despues].map((value,j)=><div key={j}>
            <p className="font-semibold">{j===0?'Antes':'Después'}</p>
            <pre className="whitespace-pre-wrap break-all">{value===null?'—':JSON.stringify(value,null,2)}</pre>
          </div>)}
        </div>
      </section>)}
    </div>}
  </details>
}
