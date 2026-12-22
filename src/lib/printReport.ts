import { operatingDate, operatingTimeZone } from '../domain/operatingCalendar'
import styles from './printReport.css?inline'

const generatedAt = new Intl.DateTimeFormat('es-AR', {
  timeZone: operatingTimeZone, hourCycle: 'h23', dateStyle: 'short', timeStyle: 'short',
})

type Report = {
  title: string
  metadata?: (string | undefined | false)[]
  dashboard?: boolean
}

export function snapshotReport(source: HTMLElement) {
  const content = source.cloneNode(true) as HTMLElement
  for (const table of content.querySelectorAll('table')) {
    const headers = table.tHead?.rows[0]?.cells
    const removed = headers ? [...headers].filter((cell) => cell.hasAttribute('data-pdf-omit')).length : 0
    if (headers && removed) {
      for (const body of table.tBodies) {
        for (const row of body.rows) {
          if (row.cells.length === 1 && row.cells[0].colSpan === headers.length) row.cells[0].colSpan -= removed
        }
      }
    }
  }
  for (const section of content.querySelectorAll('[data-indicator-content]')) {
    section.removeAttribute('inert')
    section.removeAttribute('class')
  }
  const originals = source.querySelectorAll('canvas')
  content.querySelectorAll('canvas').forEach((canvas, index) => {
    const label = canvas.getAttribute('aria-label')
    const original = originals[index]
    if (!original?.width || !original.height) {
      canvas.remove()
      return
    }
    const image = document.createElement('img')
    image.src = original.toDataURL()
    image.alt = label ?? ''
    image.width = original.width
    image.height = original.height
    canvas.replaceWith(image)
    image.parentElement?.removeAttribute('style')
  })
  content.querySelectorAll('[data-pdf-omit]').forEach((element) => element.remove())
  content.querySelectorAll('details').forEach((details) => { details.open = true })
  content.querySelectorAll('[data-pdf-only]').forEach((element) => element.removeAttribute('hidden'))
  return content
}

export function replaceReportRows(content: HTMLElement, rows: (string | number | null)[][], empty: string) {
  const table = content.querySelector('table')
  const body = table?.tBodies[0]
  if (!table || !body) throw new Error('No se encontró la tabla del reporte.')

  body.replaceChildren()
  for (const values of rows) {
    const row = body.insertRow()
    for (const value of values) row.insertCell().textContent = value == null ? '—' : String(value)
  }
  if (rows.length === 0) {
    const cell = body.insertRow().insertCell()
    cell.colSpan = table.tHead?.rows[0].cells.length ?? 1
    cell.textContent = empty
  }
}

export async function printReport(content: HTMLElement, { title, metadata = [], dashboard }: Report) {
  const frame = document.createElement('iframe')
  frame.title = `Reporte de ${title}`
  frame.style.cssText = 'position:fixed;left:-1200px;top:0;width:1000px;height:750px;border:0'
  document.body.append(frame)
  const page = frame.contentDocument
  const view = frame.contentWindow
  if (!page || !view) {
    frame.remove()
    throw new Error('No se pudo abrir la vista de impresión.')
  }

  try {
    const now = new Date()
    page.documentElement.lang = 'es-AR'
    page.title = `SIG Churrinhos - ${title} - ${operatingDate(now)}`
    const style = page.createElement('style')
    style.textContent = `@page { size: A4 ${dashboard ? 'portrait' : 'landscape'}; margin: 12mm; }\n${styles}`
    page.head.append(style)

    const header = page.createElement('header')
    header.className = 'report-header'
    const brand = page.createElement('p')
    brand.className = 'report-brand'
    brand.textContent = 'SIG Churrinhos'
    const heading = page.createElement('h1')
    heading.textContent = title
    header.append(brand, heading)
    for (const line of [`Generado el ${generatedAt.format(now)} · Hora de Rosario`, ...metadata]) {
      if (!line) continue
      const paragraph = page.createElement('p')
      paragraph.textContent = line
      header.append(paragraph)
    }

    const main = page.createElement('main')
    if (dashboard) main.className = 'report-dashboard'
    main.append(content)
    page.body.append(header, main)
    await Promise.all([...page.images].map((image) => image.decode()))
    view.addEventListener('afterprint', () => frame.remove(), { once: true })
    view.focus()
    view.print()
  } catch (error) {
    frame.remove()
    throw error
  }
}
