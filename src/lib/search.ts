export const normalizeSearch = (value: string) =>
  value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-AR')
export function matches(query: string, ...parts: (string | number | null | undefined)[]) {
  return normalizeSearch(parts.join(' ')).includes(normalizeSearch(query))
}
