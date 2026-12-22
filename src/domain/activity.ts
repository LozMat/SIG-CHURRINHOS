// Identificadores admitidos desde la interfaz. La API obtiene el usuario y la sesión de la cookie.
export const activityViews = {
  dashboard: ['general'],
  stock: ['planilla', 'planilla-churrinhos', 'planilla-materias-primas', 'productos', 'materias-primas', 'movimientos', 'dashboard'],
  produccion: ['lotes', 'recetas', 'dashboard'],
  contabilidad: ['operations', 'movements', 'balances', 'dashboard'],
  seguridad: ['usuarios', 'roles', 'permisos', 'sesiones', 'auditoria'],
  clientes: ['principal'], variables: ['principal'], arquitectura: ['principal'], cuenta: ['principal'],
} as const
export type ActivityModule = keyof typeof activityViews
