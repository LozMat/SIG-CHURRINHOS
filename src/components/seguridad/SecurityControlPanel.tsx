import { PdfButton } from '../ui/PdfReport'
import { loadReportPages } from './loadReportPages'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { SecurityPolicy } from '../../application/securityPolicy'
import { securityApi, type SecuritySession } from '../../application/securityApi'
import { formatDate } from '../../lib/format'
import Badge from '../ui/Badge'
import { AccountField, FormNotice, accountButton, panelStyle, secondaryButton } from './AccountFields'
import { useActionFeedback } from './useActionFeedback'

interface SecurityControlPanelProps {
  canManage: boolean
  policy: SecurityPolicy | null
  sessions: SecuritySession[]
  revision: number
  onUpdatePolicy: (policy: SecurityPolicy) => Promise<void>
  onRevokeSession: (sessionId: number) => Promise<void>
}

const policyFields: Record<keyof SecurityPolicy, { label: string; minimum: number; maximum: number }> = {
  minPasswordLength: { label: 'Longitud mínima de contraseña', minimum: 12, maximum: 128 },
  maxFailedAttempts: { label: 'Intentos fallidos permitidos', minimum: 1, maximum: 20 },
  lockMinutes: { label: 'Bloqueo (minutos)', minimum: 1, maximum: 1440 },
  sessionHours: { label: 'Duración de sesión (horas)', minimum: 1, maximum: 72 },
}

const pageSize = 50

export default function SecurityControlPanel({ canManage, policy, sessions, revision, onUpdatePolicy, onRevokeSession }: SecurityControlPanelProps) {
  const reportSource = useRef<HTMLDivElement>(null)
  const { busy, message, error, perform } = useActionFeedback()
  const [page, setPage] = useState(1)
  const [olderSessions, setOlderSessions] = useState<SecuritySession[]>([])
  const [sessionError, setSessionError] = useState('')
  const [loading, setLoading] = useState(false)
  const [nextPage, setNextPage] = useState(false)
  const rows = page === 1 ? sessions.slice(0, pageSize) : olderSessions
  const activeSessions = rows.filter((session) => session.valid).length
  const hasMore = page === 1 ? sessions.length > pageSize : nextPage

  useEffect(() => {
    if (page === 1) return
    const request = new AbortController()
    setLoading(true)
    setSessionError('')
    void securityApi.sessions(page, pageSize, request.signal).then((data) => {
      if (request.signal.aborted) return
      setOlderSessions(data)
      setNextPage(data.length === pageSize)
    }).catch((caught: unknown) => {
      if (!request.signal.aborted) setSessionError(caught instanceof Error ? caught.message : 'No se pudieron consultar las sesiones.')
    }).finally(() => {
      if (!request.signal.aborted) setLoading(false)
    })
    return () => request.abort()
  }, [page, revision])

  function submitPolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const draft = Object.fromEntries(Object.keys(policyFields).map((field) => [field, Number(form.get(field))])) as SecurityPolicy
    void perform(() => onUpdatePolicy(draft), 'Política de seguridad actualizada.')
  }

  return (
    <div className="space-y-5">
      <FormNotice message={message} error={error} />
      {canManage && policy && (
        <form className={panelStyle} onSubmit={submitPolicy} key={JSON.stringify(policy)}>
          <h2 className="mb-4 text-sm font-black uppercase tracking-wide text-slate-900">Política de seguridad</h2>
          <fieldset className="space-y-4" disabled={busy}>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {(Object.keys(policyFields) as (keyof SecurityPolicy)[]).map((field) => (
                <AccountField key={field} label={policyFields[field].label} name={field} type="number" defaultValue={policy[field]} min={policyFields[field].minimum} max={policyFields[field].maximum} step={1} required />
              ))}
            </div>
            <button className={accountButton} type="submit">Guardar política</button>
          </fieldset>
        </form>
      )}

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wide text-slate-900">Sesiones</h2>
            <p className="mt-1 text-xs text-slate-500">Página {page} · {rows.length} sesiones</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={activeSessions > 0 ? 'success' : 'neutral'}>{activeSessions} activas en esta página</Badge>
            <PdfButton kind="Sesiones" title="Sesiones" source={reportSource} loadRows={async (signal) => {
              const all = await loadReportPages(securityApi.sessions, signal)
              return all.map((session) => [`${session.userName} (@${session.username})`, formatDate(session.startedAt),
                formatDate(session.expiresAt), session.closedAt ? formatDate(session.closedAt) : '—', sessionStatus(session), session.ipAddress])
            }} empty="Sin sesiones registradas." />
          </div>
        </div>
        {page > 1 && sessionError && <div className="p-3"><FormNotice message={sessionError} error /></div>}
        {page > 1 && loading && <p className="p-3 text-sm text-slate-500" role="status">Cargando sesiones…</p>}
        <div ref={reportSource} className="overflow-auto">
          <table className="w-full min-w-[730px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Usuario</th>
                <th className="px-4 py-3">Inicio</th>
                <th className="px-4 py-3">Vencimiento</th>
                <th className="px-4 py-3">Cierre</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">IP</th>
                {canManage && <th data-pdf-omit className="px-4 py-3">Acción</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((session) => (
                <tr className="hover:bg-slate-50" key={session.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{session.userName}</div>
                    <div className="text-xs text-slate-500">@{session.username}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{formatDate(session.startedAt)}</td>
                  <td className="px-4 py-3 text-slate-600">{formatDate(session.expiresAt)}</td>
                  <td className="px-4 py-3 text-slate-600">{session.closedAt ? formatDate(session.closedAt) : '—'}</td>
                  <td className="px-4 py-3"><Badge tone={session.valid ? 'success' : session.active ? 'warning' : 'neutral'}>{sessionStatus(session)}</Badge></td>
                  <td className="px-4 py-3 text-slate-500">{session.ipAddress}</td>
                  {canManage && <td data-pdf-omit className="px-4 py-3">{session.valid && (
                    <button className={secondaryButton} disabled={busy} onClick={() => void perform(() => onRevokeSession(session.id), 'Sesión cerrada.')} type="button">Cerrar sesión</button>
                  )}</td>}
                </tr>
              ))}
              {rows.length === 0 && <tr><td className="px-4 py-6 text-center text-slate-500" colSpan={canManage ? 7 : 6}>Sin sesiones registradas.</td></tr>}
            </tbody>
          </table>
        </div>
        <footer className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">
          <button className={secondaryButton} onClick={() => setPage((current) => current - 1)} type="button" disabled={page === 1 || loading}>Anterior</button>
          <button className={secondaryButton} onClick={() => setPage((current) => current + 1)} type="button" disabled={!hasMore || loading}>Siguiente</button>
        </footer>
      </section>
    </div>
  )
}

function sessionStatus(session: SecuritySession) {
  return session.valid ? 'Activa' : session.active ? 'Vencida' : 'Cerrada'
}
