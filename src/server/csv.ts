type Cell = string | number | null | undefined

// Escapa el contenido ingresado para que una planilla lo interprete como texto.
export function csvRow(values: readonly Cell[]) {
  return values.map((value) => {
    const text = String(value ?? '')
    const safe = typeof value === 'string' && /^[\u0000-\u0020]*[=+@\-]/.test(text) ? "'" + text : text
    return '"' + safe.replace(/"/g, '""') + '"'
  }).join(',')
}
