import type { PermissionCode } from './security'

export type DashboardArea = 'general' | 'stock' | 'production' | 'accounting'

export function dashboardAccess(has: (code: PermissionCode) => boolean) {
  const stockMovements = has('STK_TRAZABILIDAD_VER')
  const trade = has('CON_MOVIMIENTOS_VER')
  return {
    inventory: stockMovements || has('STK_ITEMS_VER') || has('STK_ITEMS_GESTIONAR'),
    stockMovements,
    production: has('PRD_LOTES_VER') || has('PRD_LOTES_GESTIONAR'),
    accounting: trade || has('CON_BALANCES_VER') || has('CON_BALANCES_GENERAR'),
    trade,
  }
}
