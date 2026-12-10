import { api } from '../lib/api'

export type OperationType = 'COMPRA' | 'VENTA' | 'INGRESO' | 'EGRESO'
export type MovementType = 'INGRESO' | 'EGRESO'
export type PaymentMethod = 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA' | 'OTRO'
export type Frequency = 'SEMANAL' | 'MENSUAL' | 'ANUAL'
export type Discount = { type: 'FIJO' | 'PORCENTAJE'; value: number }
export type Shipping = { address?: string; charged: number; cost: number }
export type OperationLine = { itemId?: number; concept?: string; quantity: number; price: number; extras?: number }
export type Category = { id: number; name: string; type: MovementType }
export type AccountingItem = { id: number; name: string; code: string; kind: string; unit: string; currentStock: number; referenceCost: number }
export type CategoryTotal = { name: string; type: MovementType; amount: number }
export type AccountingTotals = { income: number; expenses: number; result: number }
export type AccountingCatalog = { categories: Category[]; items: AccountingItem[]; discountLimit: number }
export type Operation = {
  id: number
  type: OperationType
  date: string
  party: string | null
  concept: string | null
  reference: string | null
  notes: string | null
  condition: string | null
  subtotal: number
  total: number
  paid: number
  pending: number
  cancelledAt: string | null
  cancellationReason: string | null
  linkedOperationId: number | null
  details: { itemId: number | null; concept: string; quantity: number; price: number; extras: number; subtotal: number }[]
  shipping: (Omit<Shipping, 'address'> & { address: string | null }) | null
  discount: (Discount & { amount: number }) | null
  frequency: Frequency | null
  nextDueAt: string | null
}
export type OperationInput = {
  type: OperationType
  date: string
  party?: string
  concept?: string
  reference?: string
  notes?: string
  condition?: string
  paymentMethod: PaymentMethod
  paid?: number
  lines?: OperationLine[]
  shipping?: Shipping
  discount?: Discount
  amount?: number
  categoryId?: number
  linkedOperationId?: number
  frequency?: Frequency
}
export type Movement = {
  id: number
  operationId: number | null
  date: string
  type: MovementType
  category: string
  concept: string
  amount: number
  paymentMethod: PaymentMethod
  status: string
  reference: string | null
  runningBalance: number
  reversalOf: number | null
  actor: string | null
  origin: OperationType
}
export type MovementQuery = Partial<Record<'from' | 'to' | 'type' | 'categoryId' | 'status' | 'paymentMethod' | 'reference', string>>
export type AccountingPeriod = { from?: string; to?: string }
export type MovementResults = { rows: Movement[] } & AccountingTotals
export type Balance = { id: number; period: string; version: number; generatedAt: string; generatedBy: string; status: string } & AccountingTotals
export type BalanceDetails = Balance & { rows: Movement[]; totalsByCategory: CategoryTotal[]; totalsByOrigin: ({ origin: OperationType } & AccountingTotals)[] }
export type GeneralBalance = { initialEquity: number | null; balance: number | null; periodCount: number; balances: Balance[] } & AccountingTotals
export type DashboardSummary = { period: string; purchases: number; sales: number; totalsByCategory: CategoryTotal[]; trend: ({ period: string } & AccountingTotals)[] } & AccountingTotals

function endpoint(path: string, filters?: Record<string, string | undefined>) {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(filters ?? {})) {
    if (value) params.set(name, value)
  }
  return `/api/accounting${path}${params.size ? `?${params}` : ''}`
}

function request<T>(path: string, options: { filters?: Record<string, string | undefined>; body?: unknown; method?: string; signal?: AbortSignal } = {}) {
  return api<T>(endpoint(path, options.filters), {
    method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
    signal: options.signal,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
}

export const accountingApi = {
  catalog: (signal?: AbortSignal) => request<AccountingCatalog>('/catalog', { signal }),
  operations: (filters: AccountingPeriod & { type?: OperationType }, signal?: AbortSignal) => request<Operation[]>('/operations', { filters, signal }),
  create: (body: OperationInput) => request<Operation>('/operations', { body }),
  pay: (id: number, body: { date: string; amount: number; paymentMethod: PaymentMethod }) => request<void>(`/operations/${id}/payment`, { body }),
  renew: (id: number, body: { date: string; paymentMethod: PaymentMethod }) => request<Operation>(`/operations/${id}/renew`, { body }),
  cancel: (id: number, body: { date: string; reason: string; returnStock?: boolean }) => request<void>(`/operations/${id}/cancel`, { body }),
  movements: (filters: MovementQuery, signal?: AbortSignal) => request<MovementResults>('/movements', { filters, signal }),
  exportMovements: (filters: MovementQuery) => endpoint('/movements/export', filters),
  balances: (filters: AccountingPeriod, signal?: AbortSignal) => request<Balance[]>('/balances', { filters, signal }),
  balance: (id: number, signal?: AbortSignal) => request<BalanceDetails>(`/balances/${id}`, { signal }),
  closePeriod: (period: string) => request<BalanceDetails>('/balances', { body: { period } }),
  general: (filters: AccountingPeriod, signal?: AbortSignal) => request<GeneralBalance>('/general', { filters, signal }),
  setEquity: (amount: number) => request<void>('/settings/equity', { method: 'PUT', body: { amount } }),
  summary: (month: string, signal?: AbortSignal) => request<DashboardSummary>('/summary', { filters: { month }, signal }),
}

export const accountingMoney = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })

export function currentAccountingDate() {
  // El período se determina con la fecha argentina, incluso si el navegador utiliza otro huso horario.
  const parts = new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Cordoba', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const fields = new Map(parts.map(({ type, value }) => [type, value]))
  return `${fields.get('year')}-${fields.get('month')}-${fields.get('day')}`
}

export function displayAccountingDate(date: string | null | undefined) {
  if (!date) return '—'
  return date.slice(0, 10).split('-').reverse().join('/')
}
