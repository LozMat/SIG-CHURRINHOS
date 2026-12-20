import type { Prisma } from '@prisma/client'
import { createSeedDatabase } from '../../data/seed'
import { Permission, RoleComposite, type PermissionCode } from '../../domain/security'
import { identitySchema } from './admin'
import { DEFAULT_DATABASE_SECURITY_POLICY, containsLettersAndNumbers, hashPassword } from './credentials'

export const DEMO_PASSWORD = 'SigDemo!2026'
type Accounts = { admin: bigint; stock?: bigint; produccion?: bigint; auditor?: bigint; contable?: bigint; vendedor?: bigint }
type SeedOptions = { demo: true } | { demo: false; adminEmail: string; adminUsername?: string; adminPassword: string; adminName?: string }

const accountingPermissions: [PermissionCode, string, string][] = [
  ['CON_MOVIMIENTOS_VER', 'Consultar movimientos contables', 'Revisar compras, ventas y movimientos de caja.'],
  ['CON_COMPRAS_REGISTRAR', 'Registrar compras', 'Confirmar compras con ingreso de materias primas.'],
  ['CON_VENTAS_REGISTRAR', 'Registrar ventas', 'Confirmar ventas con salida de productos.'],
  ['CON_MOVIMIENTOS_REGISTRAR', 'Registrar movimientos de caja', 'Cargar ingresos y egresos fuera de ventas o compras.'],
  ['CON_DESCUENTOS_AUTORIZAR', 'Autorizar descuentos', 'Decidir sobre los descuentos de una venta.'],
  ['CON_BALANCES_GENERAR', 'Generar balances', 'Consolidar ingresos y egresos por período.'],
  ['CON_BALANCES_VER', 'Consultar balances', 'Consultar balances contables y sus movimientos.'],
]

export async function seedSecurity(tx: Prisma.TransactionClient, options: { demo: true }): Promise<Required<Accounts>>
export async function seedSecurity(tx: Prisma.TransactionClient, options: SeedOptions): Promise<Accounts>
export async function seedSecurity(tx: Prisma.TransactionClient, options: SeedOptions): Promise<Accounts> {
  const baseline = createSeedDatabase()
  const permissions = new Map(baseline.permissions.map((permission) => [permission.code, permission]))
  accountingPermissions.forEach(([code, name, description], index) => {
    permissions.set(code, new Permission(100 + index, code, name, 'CONTABILIDAD', description))
  })

  const productionRead = new Permission(120, 'PRD_LOTES_VER', 'Consultar producción', 'PRODUCCION', 'Revisar lotes y recetas para auditoría.')
  permissions.set(productionRead.code, productionRead)

  const roles = new Map(baseline.roles.map((role) => [role.name, role]))
  const accounting = roles.get('Contable')!
  const auditor = roles.get('Auditor')!
  const administrator = roles.get('Administrador')!
  const sales = new RoleComposite(6, 'Vendedor', 'Registra ventas y consulta el stock disponible.')
    .add(permissions.get('CON_VENTAS_REGISTRAR')!).add(permissions.get('STK_ITEMS_VER')!)
  roles.set(sales.name, sales)
  roles.set(accounting.name, new RoleComposite(accounting.id, accounting.name, 'Administra compras, ventas, movimientos y balances.'))
  const accountingRole = roles.get(accounting.name)!
  for (const [code] of accountingPermissions) {
    if (code === 'CON_DESCUENTOS_AUTORIZAR') administrator.add(permissions.get(code)!)
    else accountingRole.add(permissions.get(code)!)
  }
  auditor.add(productionRead).add(permissions.get('CON_MOVIMIENTOS_VER')!).add(permissions.get('CON_BALANCES_VER')!)

  const additional: Permission[] = [
    new Permission(130, 'CLI_VER', 'Consultar clientes y solicitar reasignaciones', 'CLIENTES', 'Consultar clientes y solicitar reasignaciones'),
    new Permission(131, 'CLI_CREAR', 'Crear clientes', 'CLIENTES', 'Crear clientes'),
    new Permission(132, 'CLI_EDITAR', 'Editar clientes', 'CLIENTES', 'Editar clientes'),
    new Permission(133, 'CLI_INACTIVAR', 'Inactivar clientes', 'CLIENTES', 'Inactivar clientes'),
    new Permission(134, 'CLI_APROBAR', 'Decidir reasignaciones como Auditor o Administrador', 'CLIENTES', 'Decidir reasignaciones como Auditor o Administrador'),
    new Permission(135, 'VAR_VER', 'Consultar variables', 'VARIABLES', 'Consultar variables'),
    new Permission(136, 'VAR_EDITAR', 'Modificar parámetros', 'VARIABLES', 'Modificar parámetros'),
    new Permission(137, 'VAR_IMPORTAR', 'Importar parámetros', 'VARIABLES', 'Importar parámetros'),
    new Permission(138, 'VAR_EXPORTAR', 'Exportar parámetros', 'VARIABLES', 'Exportar parámetros'),
    new Permission(139, 'VAR_RESTAURAR', 'Restaurar parámetros', 'VARIABLES', 'Restaurar parámetros'),
    new Permission(140, 'PRD_APROBAR', 'Aprobar inicio de producción', 'PRODUCCION', 'Aprobar inicio de producción'),
    new Permission(141, 'PRD_CONSUMOS', 'Ajustar consumos reales', 'PRODUCCION', 'Ajustar consumos reales'),
    new Permission(142, 'CON_CORREGIR', 'Corregir ventas finalizadas', 'CONTABILIDAD', 'Corregir ventas finalizadas'),
  ]
  for (const permission of additional) {
    permissions.set(permission.code, permission)
    administrator.add(permission)
  }
  sales.add(permissions.get('CLI_VER')!).add(permissions.get('CLI_CREAR')!)
  accountingRole.add(permissions.get('CLI_VER')!)
  auditor.add(permissions.get('CLI_VER')!).add(permissions.get('CLI_APROBAR')!)
  roles.get('Responsable de Producción')!.add(permissions.get('PRD_CONSUMOS')!)

  const adminAccount = options.demo ? { name: 'Administración SIG', email: 'admin@sig.local', username: 'admin' } : identitySchema.parse({
    name: options.adminName ?? 'Administración SIG', email: options.adminEmail, username: options.adminUsername ?? 'admin',
  })
  const password = options.demo ? DEMO_PASSWORD : options.adminPassword
  if (password.length < DEFAULT_DATABASE_SECURITY_POLICY.minPasswordLength || password.length > 128 ||
      !containsLettersAndNumbers(password) || (!options.demo && password === DEMO_PASSWORD)) {
    throw new Error('La contraseña inicial debe ser propia de la instalación, tener entre 12 y 128 caracteres y combinar letras y números.')
  }
  const accounts = [{ ...adminAccount, role: administrator.name, alias: 'admin' as const, passwordHash: await hashPassword(password) }]
  const demoAccounts = options.demo ? await Promise.all([
    { name: 'Micaela Stock', alias: 'stock', role: 'Responsable de Stock' },
    { name: 'Bruno Producción', alias: 'produccion', role: 'Responsable de Producción' },
    { name: 'Rocío Auditoría', alias: 'auditor', role: 'Auditor' },
    { name: 'Contabilidad SIG', alias: 'contable', role: 'Contable' },
    { name: 'Ventas SIG', alias: 'vendedor', role: 'Vendedor' },
  ].map(async ({ name, alias, role }) => ({ name, alias, role, email: `${alias}@sig.local`, username: alias, passwordHash: await hashPassword(password) }))) : []

  // Las claves naturales conservan las credenciales y evitan duplicados en cargas sucesivas.
  const permissionIds = new Map<PermissionCode, number>()
  for (const permission of permissions.values()) {
    const data = { codigo: permission.code, nombre: permission.name, modulo: permission.module, descripcion: permission.description }
    const row = await tx.permiso.upsert({ where: { codigo: permission.code }, create: data, update: data })
    permissionIds.set(permission.code, row.idPermiso)
  }
  const roleIds = new Map<string, number>()
  const newRoles = new Set<string>()
  for (const role of roles.values()) {
    const existing = await tx.rol.findUnique({ where: { nombre: role.name } })
    const row = existing ?? await tx.rol.create({ data: { nombre: role.name, descripcion: role.description } })
    if (!existing) newRoles.add(role.name)
    roleIds.set(role.name, row.idRol)
  }
  for (const role of roles.values()) {
    if (!newRoles.has(role.name)) continue
    const idRol = roleIds.get(role.name)!
    const rolPermisos = role.getChildren().flatMap((node) => node instanceof Permission ? [{ idRol, idPermiso: permissionIds.get(node.code)! }] : [])
    const rolHijos = role.getChildren().flatMap((node) => node instanceof RoleComposite ? [{ idRolPadre: idRol, idRolHijo: roleIds.get(node.name)! }] : [])
    await tx.rolPermiso.createMany({ data: rolPermisos, skipDuplicates: true })
    await tx.rolJerarquia.createMany({ data: rolHijos, skipDuplicates: true })
  }

  const ids: Partial<Accounts> = {}
  for (const account of [...accounts, ...demoAccounts]) {
    const person = await tx.usuario.upsert({ where: { email: account.email }, update: {}, create: {
      nombre: account.name, nombreUsuario: account.username, email: account.email,
      passwordHash: account.passwordHash, estado: 'ACTIVO', emailVerificadoEn: new Date(),
    } })
    if (!person.emailVerificadoEn || person.nombreUsuario !== account.username) throw new Error(`La cuenta ${account.email} ya existe y sus datos no coinciden con la configuración inicial.`)
    const join = { idUsuario: person.idUsuario, idRol: roleIds.get(account.role)! }
    await tx.usuarioRol.upsert({ where: { idUsuario_idRol: join }, create: join, update: {} })
    ids[account.alias as keyof Accounts] = person.idUsuario
  }
  await tx.politicaSeguridad.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} })
  return { ...ids, admin: ids.admin! }
}
