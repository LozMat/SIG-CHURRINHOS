import type { PermissionCode } from './security'

export const reportPermissions = {
  Panel: [],
  Usuarios: ['SEG_USUARIOS_VER', 'SEG_USUARIOS_GESTIONAR'],
  Roles: ['SEG_ROLES_GESTIONAR'],
  Sesiones: ['SEG_USUARIOS_GESTIONAR', 'SEG_AUDITORIA_VER'],
  Auditoria: ['SEG_AUDITORIA_VER'],
  Existencias: ['STK_ITEMS_VER', 'STK_ITEMS_GESTIONAR', 'STK_TRAZABILIDAD_VER'],
  MovimientosStock: ['STK_TRAZABILIDAD_VER'],
  Lotes: ['PRD_APROBAR', 'PRD_LOTES_VER', 'PRD_LOTES_GESTIONAR', 'STK_AJUSTES_REGISTRAR', 'STK_TRAZABILIDAD_VER'],
  Recetas: ['PRD_RECETAS_GESTIONAR', 'PRD_LOTES_GESTIONAR'],
  Operaciones: [
    'CON_MOVIMIENTOS_VER',
    'CON_COMPRAS_REGISTRAR',
    'CON_VENTAS_REGISTRAR',
    'CON_MOVIMIENTOS_REGISTRAR',
  ],
  Caja: ['CON_MOVIMIENTOS_VER'],
  Balances: ['CON_BALANCES_VER', 'CON_BALANCES_GENERAR', 'CON_MOVIMIENTOS_VER'],
} satisfies Record<string, PermissionCode[]>

export type ReportKind = keyof typeof reportPermissions
