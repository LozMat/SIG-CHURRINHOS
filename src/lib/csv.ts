import type { ReportKind } from '../domain/reports'
import { sendJson } from './api'

// El CSV neutraliza fórmulas de hoja de cálculo en los textos ingresados por usuarios.
export async function exportCsv(kind: ReportKind, filename: string, rows: ReadonlyArray<ReadonlyArray<string | number>>) {
  let preparationId: string
  try {
    const receipt = await sendJson<{ preparationId: string }>('/api/reports/prepare', { kind, format: 'CSV', receipt: true })
    preparationId = receipt.preparationId
  } catch (error) {
    window.alert(error instanceof Error ? error.message : 'No se pudo preparar el CSV.')
    return
  }
  const escape = (value: string | number) => {
    const text = String(value)
    const cell = typeof value === 'string' && /^[\s]*[=+\-@]/u.test(text) ? `'${text}` : text
    return `"${cell.replace(/"/gu, '""')}"`
  }
  let result: 'OK' | 'ERROR' = 'ERROR'
  try {
    const text = rows.map((row) => row.map(escape).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    result = 'OK'
  } catch {
    window.alert('No se pudo descargar el CSV.')
  }
  await sendJson('/api/reports/result', { kind, format: 'CSV', result, preparationId })
    .catch(() => window.dispatchEvent(new Event('sig:audit-error')))
}
