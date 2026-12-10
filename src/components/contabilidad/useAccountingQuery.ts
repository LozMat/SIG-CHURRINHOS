import { useEffect, useState } from 'react'

// Descarta respuestas cuando cambia la consulta o se cierra el panel.
export function useAccountingQuery<T>(loader: ((signal: AbortSignal) => Promise<T>) | null, revision: number) {
  const [state, setState] = useState<{ data: T | null; error: string; loading: boolean }>({ data: null, error: '', loading: Boolean(loader) })

  useEffect(() => {
    if (!loader) return
    const request = new AbortController()
    setState((current) => ({ ...current, error: '', loading: true }))
    void loader(request.signal).then((data) => {
      if (!request.signal.aborted) setState({ data, error: '', loading: false })
    }).catch((caught: unknown) => {
      if (!request.signal.aborted) setState({ data: null, error: caught instanceof Error ? caught.message : 'No se pudo cargar la información.', loading: false })
    })
    return () => request.abort()
  }, [loader, revision])

  return state
}
