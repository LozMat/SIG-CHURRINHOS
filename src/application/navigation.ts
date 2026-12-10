import type { AppModule, ModuleDescriptor } from '../config/modules'
import type { User } from '../domain/security'

export function getVisibleModulesForUser(user: User, modules: ModuleDescriptor[]) {
  return modules.filter((module) => (
    canAccessModule(user, module)
  ))
}

export function resolveDefaultModuleForUser(user: User): AppModule {
  if (user.hasPermission('SEG_USUARIOS_GESTIONAR')) return 'seguridad'
  if (user.hasPermission('PRD_LOTES_GESTIONAR') || user.hasPermission('PRD_RECETAS_GESTIONAR')) return 'produccion'
  if (user.hasPermission('SEG_AUDITORIA_VER')) return 'seguridad'
  if (user.hasPermission('CON_VENTAS_REGISTRAR')) return 'contabilidad'
  if (user.hasPermission('STK_MOVIMIENTOS_REGISTRAR') || user.hasPermission('STK_ITEMS_VER')) return 'stock'
  if (user.hasPermission('CON_BALANCES_VER')) return 'contabilidad'
  return 'dashboard'
}

function canAccessModule(user: User, module: ModuleDescriptor) {
  const acceptedPermissions = module.permissions ?? []
  return acceptedPermissions.length === 0 || acceptedPermissions.some((permission) => user.hasPermission(permission))
}
