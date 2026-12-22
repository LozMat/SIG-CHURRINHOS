import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { printReport, replaceReportRows, snapshotReport } from '../../lib/printReport'

import { sendJson } from '../../lib/api'
import type { ReportKind } from '../../domain/reports'

type Options = {
  kind: ReportKind
  title: string
  metadata?: (string | undefined | false)[]
  disabled?: boolean
  dashboard?: boolean
}

type PdfButtonProps = Options & {
  source: RefObject<HTMLElement | null>
  loadRows?: (signal: AbortSignal) => Promise<(string | number | null)[][]>
  empty?: string
}

export function PdfButton({ source, disabled, loadRows, empty = 'Sin registros para esta consulta.', ...report }: PdfButtonProps) {
  const active = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => () => active.current?.abort(), [])

  async function exportPdf() {
    if (!source.current || active.current) return
    const request = new AbortController()
    active.current = request
    setBusy(true)
    setError('')
    let preparationId: string | undefined
    try {
      const receipt = await sendJson<{ preparationId: string }>('/api/reports/prepare', { kind: report.kind, format: 'PDF', receipt: true })
      preparationId = receipt.preparationId
      const content = snapshotReport(source.current)
      if (loadRows) {
        const rows = await loadRows(request.signal)
        replaceReportRows(content, rows, empty)
      }
      if (request.signal.aborted) return
      if (!request.signal.aborted) {
        await printReport(content, report)
        preparationId = undefined
        await sendJson('/api/reports/result', { kind: report.kind, format: 'PDF', preparationId: receipt.preparationId, result: 'OK' })
      }
    } catch (caught) {
      if (preparationId) await sendJson('/api/reports/result', { kind: report.kind, format: 'PDF', preparationId, result: 'ERROR' }).catch(() => window.dispatchEvent(new Event('sig:audit-error')))
      if (!request.signal.aborted) setError(caught instanceof Error ? caught.message : 'No se pudo preparar el PDF.')
    } finally {
      active.current = null
      if (!request.signal.aborted) setBusy(false)
    }
  }

  return <div>
    <button className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
      disabled={disabled || busy} type="button" onClick={() => void exportPdf()}>
      {busy ? 'Preparando PDF…' : 'Exportar PDF'}
    </button>
    {error && <p className="mt-1 text-sm text-rose-700" role="alert">{error}</p>}
  </div>
}

export function PdfReport({ children, className, ...options }: Options & { children: ReactNode; className?: string }) {
  const source = useRef<HTMLDivElement>(null)
  return <>
    <div className={`flex flex-wrap items-start justify-end gap-2 ${className ?? ''}`}>
      <PdfButton source={source} {...options} />
    </div>
    <div ref={source}>{children}</div>
  </>
}
