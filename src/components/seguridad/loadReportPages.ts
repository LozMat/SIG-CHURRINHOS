// Usa el máximo admitido por las consultas de Seguridad para reducir la cantidad de solicitudes.
export async function loadReportPages<T>(load: (page: number, size: number, signal: AbortSignal) => Promise<T[]>, signal: AbortSignal) {
  const size = 250
  const rows: T[] = []
  for (let page = 1; ; page++) {
    signal.throwIfAborted()
    const next = await load(page, size, signal)
    rows.push(...next)
    if (next.length < size) return rows
  }
}
