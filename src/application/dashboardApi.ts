import type { DashboardArea, DashboardCriteria } from '../domain/dashboard'
import type { DateRange } from '../domain/operatingCalendar'
import { api } from '../lib/api'
import type { DashboardData } from '../server/dashboard/routes'

export type { DashboardData }

export function loadDashboard(
  area: DashboardArea,
  range: DateRange,
  criteria: DashboardCriteria,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ area, ...range, ...criteria })
  return api<DashboardData>(`/api/dashboard?${params}`, { signal })
}
