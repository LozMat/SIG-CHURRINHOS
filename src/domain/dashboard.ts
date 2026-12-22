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
    customers: trade && has('CLI_VER'),
  }
}

export function dashboardScope(area: DashboardArea, access: ReturnType<typeof dashboardAccess>) {
  const stock = (area === 'general' || area === 'stock') && access.inventory
  const production = (area === 'general' || area === 'production') && access.production
  const accounting = (area === 'general' || area === 'accounting') && access.accounting
  const trade = accounting && access.trade
  return {
    stock,
    production,
    accounting,
    trade,
    dated: production || accounting || (stock && access.stockMovements),
    filters: {
      itemId: stock || production || trade,
      kind: stock || trade,
      presentation: stock || production || trade,
      movement: stock && access.stockMovements,
      batchState: production,
      operation: trade,
      status: trade,
      customerId: trade && access.customers,
    },
  }
}
export type DashboardCriteria = Partial<Record<keyof ReturnType<typeof dashboardScope>['filters'], string>>

export const movementNames: Record<string, string> = {
  STOCK_INICIAL: 'Stock inicial',
  ENTRADA_MANUAL: 'Entrada manual',
  SALIDA_MANUAL: 'Salida manual',
  MERMA: 'Merma',
  PRODUCCION_CONSUMO: 'Consumo de producción',
  PRODUCCION_INGRESO: 'Ingreso de producción',
  COMPRA_INGRESO: 'Ingreso por compra',
  VENTA_SALIDA: 'Salida por venta',
  AJUSTE: 'Ajuste',
  ANULACION: 'Anulación',
}

export const batchStateLabels: Record<string, string> = {
  BORRADOR: 'Borrador',
  VALIDANDO_STOCK: 'Validando stock',
  RECHAZADO: 'Rechazado',
  CONFIRMADO: 'Confirmado',
  EN_PRODUCCION: 'En producción',
  CON_MERMA: 'Con merma',
  FINALIZADO: 'Finalizado',
  AJUSTADO: 'Ajustado',
  ANULADO: 'Anulado',
}

export const itemKindLabels: Record<string, string> = { PRODUCTO_TERMINADO: 'Producto terminado', MATERIA_PRIMA: 'Materia prima' }
export const operationLabels: Record<string, string> = {
  VENTA: 'Ventas',
  COMPRA: 'Compras',
  INGRESO: 'Otros ingresos',
  EGRESO: 'Otros egresos',
}
export const operationStateLabels: Record<string, string> = { VIGENTE: 'Vigentes', ANULADA: 'Anuladas' }
