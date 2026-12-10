// El CSV neutraliza fórmulas de hoja de cálculo en los textos ingresados por usuarios.
export function exportCsv(filename: string, rows: ReadonlyArray<ReadonlyArray<string | number>>) {
  const escape = (value: string | number) => {
    const text = String(value)
    const cell = typeof value === 'string' && /^[\s]*[=+\-@]/u.test(text) ? `'${text}` : text
    return `"${cell.replace(/"/gu, '""')}"`
  }
  const text = rows.map((row) => row.map(escape).join(';')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
