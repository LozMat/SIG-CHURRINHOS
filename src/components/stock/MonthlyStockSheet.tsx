import type { CSSProperties, ReactNode } from 'react'
import type { MonthlyStockCategory, MonthlyStockRow, MonthlyStockSheet as MonthlyStockSheetData } from '../../application/services'
import { numberFormatter } from '../../lib/format'

interface MonthlyStockSheetProps {
  sheets: MonthlyStockSheetData[]
}

export default function MonthlyStockSheet({ sheets }: MonthlyStockSheetProps) {
  return (
    <div className="space-y-6">
      {sheets.map((sheet) => (
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm shadow-slate-200/60 dark:border-slate-700/70 dark:bg-slate-950 dark:shadow-slate-950/20" key={`${sheet.category}-${sheet.month}`}>
          <div className="overflow-auto">
            <table className="w-full min-w-[1120px] border-collapse text-sm">
              <thead>
                <tr>
                  <th className="stock-sheet-month-header w-40 px-4 py-3 text-left text-sm font-black uppercase tracking-wide">
                    {sheet.month}
                  </th>
                  {columnsFor(sheet.category).map((column) => (
                    <HeaderCell key={column.key}>{column.label}</HeaderCell>
                  ))}
                  <HeaderCell wide>Observaciones</HeaderCell>
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((row) => {
                  const style = rowStyle(row.color, row.darkColor ?? row.color)
                  return (
                    <tr key={row.name}>
                      <td className="stock-sheet-row-cell px-4 py-2 font-semibold" style={style}>
                        {row.name}
                      </td>
                      {columnsFor(sheet.category).map((column) => (
                        <SheetCell key={column.key} style={style}>{numberFormatter.format(row[column.key])}</SheetCell>
                      ))}
                      <td className="stock-sheet-row-cell px-4 py-2" style={style}>
                        {row.observations}
                      </td>
                    </tr>
                  )
                })}
                <tr className="font-black">
                  <td className="stock-sheet-total-cell px-4 py-2 uppercase">Totales</td>
                  {columnsFor(sheet.category).map((column) => (
                    <td className="stock-sheet-total-cell px-4 py-2 text-center" key={column.key}>
                      {numberFormatter.format(sheet.totals[column.key])}
                    </td>
                  ))}
                  <td className="stock-sheet-total-cell px-4 py-2" />
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  )
}

function HeaderCell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <th className={`stock-sheet-header-cell px-4 py-3 text-center text-sm font-black ${wide ? 'min-w-80' : 'min-w-32'}`}>
      {children}
    </th>
  )
}

function SheetCell({ children, style }: { children: ReactNode; style: CSSProperties }) {
  return (
    <td className="stock-sheet-row-cell px-4 py-2 text-center font-medium" style={style}>
      {children}
    </td>
  )
}

function rowStyle(color: string, darkColor: string): CSSProperties {
  return {
    '--stock-row-bg': color,
    '--stock-row-bg-dark': darkColor,
  } as CSSProperties
}

type NumericColumn = keyof Pick<MonthlyStockRow, 'initialStockKg' | 'producedKg' | 'giftedKg' | 'soldKg' | 'stockKg'>

const churrinhosColumns: { key: NumericColumn; label: string }[] = [
  { key: 'initialStockKg', label: 'Stock inicial KG' },
  { key: 'producedKg', label: 'KG producidos' },
  { key: 'giftedKg', label: 'Regalado' },
  { key: 'soldKg', label: 'Vendido' },
  { key: 'stockKg', label: 'Stock Kilos' },
]

const rawMaterialColumns: { key: NumericColumn; label: string }[] = [
  { key: 'initialStockKg', label: 'Stock inicial KG' },
  { key: 'producedKg', label: 'Ingreso' },
  { key: 'soldKg', label: 'Pérdida' },
  { key: 'stockKg', label: 'Stock Kilos' },
]

function columnsFor(category: MonthlyStockCategory) {
  return category === 'MATERIAS_PRIMAS' ? rawMaterialColumns : churrinhosColumns
}
