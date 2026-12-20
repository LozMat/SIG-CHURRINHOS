import type { PermissionCode } from '../domain/security'

export type AppModule = 'clientes' | 'variables' | 'dashboard' | 'seguridad' | 'stock' | 'produccion' | 'arquitectura' | 'contabilidad'
export type ModuleStatus = 'pmv' | 'soporte' | 'planificado'

export type ModuleDescriptor = {
  id: AppModule
  label: string
  description: string
  status: ModuleStatus
  placement: 'principal' | 'info'
  permissions?: PermissionCode[]
}

export const moduleCatalog: ModuleDescriptor[] = [
  {
    id: 'dashboard',
    label: 'Panel de gestión',
    description: 'Inventario, producción y resultados',
    status: 'pmv',
    placement: 'principal',
  },
  {
    id: 'seguridad',
    label: 'Seguridad',
    description: 'Usuarios, roles y auditoría',
    status: 'pmv',
    placement: 'principal',
    permissions: ['SEG_USUARIOS_VER', 'SEG_USUARIOS_GESTIONAR', 'SEG_ROLES_GESTIONAR', 'SEG_AUDITORIA_VER'],
  },
  {
    id: 'stock',
    label: 'Stock',
    description: 'Inventario y movimientos',
    status: 'pmv',
    placement: 'principal',
    permissions: ['STK_ITEMS_VER', 'STK_ITEMS_GESTIONAR', 'STK_MOVIMIENTOS_REGISTRAR', 'STK_AJUSTES_REGISTRAR', 'STK_TRAZABILIDAD_VER'],
  },
  {
    id: 'produccion',
    label: 'Producción',
    description: 'Lotes y receta vigente',
    status: 'pmv',
    placement: 'principal',
    permissions: ['PRD_RECETAS_GESTIONAR', 'PRD_LOTES_GESTIONAR', 'PRD_LOTES_VER','PRD_APROBAR'],
  },
  {
    id:'clientes', label:'Clientes', description:'Contactos e historial de ventas', status:'pmv', placement:'principal', permissions:['CLI_VER'],
  },
  {
    id:'variables', label:'Variables internas', description:'Reglas del negocio', status:'pmv', placement:'principal', permissions:['VAR_VER'],
  },
  {
    id: 'arquitectura',
    label: 'Arquitectura',
    description: 'Capas, patrones y ORM',
    status: 'soporte',
    placement: 'info',
  },
  {
    id: 'contabilidad',
    label: 'Contabilidad',
    description: 'Compras, ventas, movimientos y balances',
    status: 'pmv',
    placement: 'principal',
    permissions: ['CON_MOVIMIENTOS_VER', 'CON_COMPRAS_REGISTRAR', 'CON_VENTAS_REGISTRAR',
      'CON_MOVIMIENTOS_REGISTRAR', 'CON_BALANCES_GENERAR', 'CON_BALANCES_VER'],
  },
]
