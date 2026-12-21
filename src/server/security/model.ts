import type { Permiso, Prisma, PrismaClient } from '@prisma/client'
import type { RoleSummary, UserListItem } from '../../application/services'
import { Permission, RoleComposite, User, type PermissionCode } from '../../domain/security'

export const roleRelations = { rolPermisos: { include: { permiso: true } }, hijoRoles: true } as const
export const userRelations = { usuarioRoles: true, usuarioPermisos: { include: { permiso: true } } } as const

type StoredUser = Prisma.UsuarioGetPayload<{ include: typeof userRelations }>
export type StoredRole = Prisma.RolGetPayload<{ include: typeof roleRelations }>
export type PublicUser = UserListItem & { mustChangePassword: boolean; emailVerifiedAt: Date | null }
export type PublicRole = RoleSummary & { childRoleIds: number[]; directPermissionCodes: PermissionCode[] }

export function toPermission(row: Permiso) {
  return new Permission(row.idPermiso, row.codigo as PermissionCode, row.nombre ?? row.codigo, row.modulo, row.descripcion ?? '')
}

// Reconstruye el Composite del dominio a partir de las relaciones de roles y permisos de Prisma.
export async function loadRoles(db: Pick<PrismaClient, 'rol'>) {
  const records = await db.rol.findMany({ include: roleRelations, where: { activo: true }, orderBy: { nombre: 'asc' } })
  const roles = new Map(records.map((role) => [role.idRol, new RoleComposite(role.idRol, role.nombre, role.descripcion ?? '')]))

  for (const role of records) {
    const node = roles.get(role.idRol)!
    for (const link of role.rolPermisos) node.add(toPermission(link.permiso))
    for (const link of role.hijoRoles) {
      const child = roles.get(link.idRolHijo)
      if (child && child.id !== node.id && !child.containsRole(node.id)) node.add(child)
    }
  }
  return { roles, records }
}

export function toDomainUser(row: StoredUser, roles: Map<number, RoleComposite>) {
  return new User(
    Number(row.idUsuario), row.nombre, row.email, row.nombreUsuario, row.passwordHash, row.estado,
    row.usuarioRoles.flatMap(({ idRol }) => {
      const role = roles.get(idRol)
      return role ? [role] : []
    }),
    row.usuarioPermisos.map(({ permiso }) => toPermission(permiso)),
    row.intentosFallidos, row.bloqueadoHasta, row.ultimoAcceso,
  )
}

export function toPublicUser(row: StoredUser, user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    username: user.username,
    status: user.status,
    roles: user.roles.map(({ name }) => name),
    roleAssignments: user.roles.map(({ id, name }) => ({ id, name })),
    directPermissions: user.directPermissions.map(({ code }) => code),
    effectivePermissions: user.accessTree().collectPermissions().map(({ code }) => code),
    failedAttempts: user.failedAttempts,
    lockedUntil: user.lockedUntil,
    lastAccessAt: user.lastAccessAt,
    mustChangePassword: row.claveTemporal,
    emailVerifiedAt: row.emailVerificadoEn,
  }
}

export function toPublicRole(row: StoredRole, role: RoleComposite): PublicRole {
  return {
    id: role.id,
    name: role.name,
    description: role.description,
    childRoles: role.childRoleNames(),
    childRoleIds: role.getChildren().filter((child) => child instanceof RoleComposite).map(({ id }) => id),
    directPermissionCodes: row.rolPermisos.map(({ permiso }) => permiso.codigo as PermissionCode),
    permissionCodes: role.collectPermissions().map(({ code }) => code),
    tree: role.describe(),
  }
}
