import { useLayoutEffect, useRef } from 'react'
import { sendJson } from '../lib/api'
import type { ActivityModule } from '../domain/activity'

export function auditActivity(body: object) {
  return sendJson<void>('/api/activity', body).catch(() => {
    window.dispatchEvent(new Event('sig:audit-error'))
  })
}

export function useAuditView(module: ActivityModule, view?: string) {
  const lastView = useRef<string | undefined>(undefined)
  useLayoutEffect(() => {
    if (!view) { lastView.current = undefined; return }
    const key = module + '/' + view
    document.documentElement.dataset.auditView = key
    let mounted = true
    queueMicrotask(() => {
      if (!mounted || lastView.current === key) return
      lastView.current = key
      void auditActivity({ action: 'view', module, view })
    })
    return () => {
      mounted = false
      if (document.documentElement.dataset.auditView === key) delete document.documentElement.dataset.auditView
    }
  }, [module, view])
}

// Los listados locales ya tienen los datos. Confirma el texto al salir del campo
// y los controles discretos al elegir. El texto libre puede contener datos personales.
export function useListActivity(entity: string, search: string, filters: Record<string, string | boolean> = {}) {
  const previous = useRef({ search, filters: JSON.stringify(filters) })
  const current = useRef(previous.current)
  useLayoutEffect(() => { current.current = { search, filters: JSON.stringify(filters) } })
  function commit() {
    const next = current.current
    const last = previous.current
    if (last.search === next.search && last.filters === next.filters) return
    previous.current = next
    void auditActivity({ action: 'list', entity, searched: !!next.search.trim(), filters: JSON.parse(next.filters) })
  }
  return {
    onBlur: commit,
    onKeyUp: (event: React.KeyboardEvent<HTMLElement>) => { if (event.key === 'Enter') commit() },
    onChangeCapture: (event: React.FormEvent<HTMLElement>) => {
      const input = event.target
      if (input instanceof HTMLSelectElement || (input instanceof HTMLInputElement && input.type === 'checkbox'))
        queueMicrotask(commit)
    },
  }
}
