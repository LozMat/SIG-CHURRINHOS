import type { DashboardArea, DashboardCriteria } from '../domain/dashboard'
import type { DateRange } from '../domain/operatingCalendar'
import { dashboardResponse } from './dashboardResponse'
import { api, invalidResponse } from '../lib/api'
import type { DashboardData } from '../server/dashboard/routes'

export type { DashboardData }

export async function loadDashboard(
  area: DashboardArea,
  range: DateRange | null,
  criteria: DashboardCriteria,
  signal: AbortSignal,
  intent?: string,
) {
  const params = new URLSearchParams({ area, ...(range ?? { history: '1' }), ...criteria })
  const data = await api<DashboardData>(`/api/dashboard?${params}`, { signal, headers: intent ? { 'X-Dashboard-Action': intent } : undefined })
  if (!dashboardResponse.safeParse(data).success || (area !== 'general' && !data[area])) {
    throw new Error(invalidResponse)
  }
  return data
}
