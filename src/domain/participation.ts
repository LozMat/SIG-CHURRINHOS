import Decimal from 'decimal.js'

export function participation(values: Map<string, Decimal>, limit: number, threshold: number) {
  const rows = [...values]
    .filter(([, value]) => value.gt(0))
    .sort(([a, x], [b, y]) => y.cmp(x) || a.localeCompare(b, 'es-AR') || (a < b ? -1 : 1))
  const total = rows.reduce((sum, [, value]) => sum.plus(value), new Decimal(0))
  const significant = rows.filter(([, value]) => value.times(100).gte(total.times(threshold)))
  const count =
    significant.length === rows.length && rows.length <= limit
      ? rows.length
      : Math.min(significant.length, limit - 1)
  const asSlice = ([name, value]: [string, Decimal]) => ({ name, value: value.toNumber() })
  const slices = rows.slice(0, count).map(asSlice)
  const other = rows.slice(count).reduce((sum, [, value]) => sum.plus(value), new Decimal(0))
  if (other.gt(0)) slices.push({ name: 'Otros', value: other.toNumber() })
  return { slices, top: rows.slice(0, 4).map(asSlice), total: total.toNumber() }
}
export function coverage(current: number, minimum: number) {
  return minimum > 0 ? new Decimal(current).times(100).div(minimum).toNumber() : null
}
