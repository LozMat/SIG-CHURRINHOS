import { useLayoutEffect, useReducer, useRef } from 'react'

// El área desplazable es el <main> de la aplicación. El panel puede aparecer
// después de la selección (por ejemplo, al terminar la consulta de un balance).
export function usePanelNavigation<T extends HTMLElement = HTMLDivElement>(key: string | number | undefined | null) {
  const panel = useRef<T>(null)
  const origin = useRef<HTMLButtonElement | null>(null)
  const returning = useRef(false)
  const [request, repeat] = useReducer((n: number) => n + 1, 0)

  function open(button: HTMLButtonElement) {
    origin.current = button
    returning.current = false
    repeat() // También permite volver a abrir el mismo registro.
  }

  function back() {
    returning.current = true
    repeat()
  }

  useLayoutEffect(() => {
    const goBack = returning.current
    const target = goBack ? origin.current : panel.current
    returning.current = false
    if (goBack) origin.current = null
    if ((!goBack && key == null && !origin.current) || !target?.isConnected) return
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: goBack ? 'center' : 'start', inline: 'nearest' })
  }, [key, request])

  return { open, back, target: { ref: panel, tabIndex: -1, style: { scrollMarginTop: '1rem' } } }
}
