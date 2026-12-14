import type { RoleSummary, UserListItem } from '../../application/services'
import type { PermissionCode } from '../../domain/security'

type AccessSelection = { roleIds: number[]; permissionCodes: PermissionCode[] }

function compare<T>(before: T[], after: T[]) {
  const previous = new Set(before)
  const next = new Set(after)
  return {
    added: [...next].filter((value) => !previous.has(value)),
    removed: [...previous].filter((value) => !next.has(value)),
  }
}

export function describeUserAccessChange(user: UserListItem, selection: AccessSelection, roles: RoleSummary[]) {
  const selectedRoles = new Set(selection.roleIds)
  const inherited = new Map<PermissionCode, string[]>()
  for (const role of roles) {
    if (!selectedRoles.has(role.id)) continue
    for (const permission of role.permissionCodes) {
      const sources = inherited.get(permission) ?? []
      sources.push(role.name)
      inherited.set(permission, sources)
    }
  }

  const roleChanges = compare(user.roleAssignments.map(({ id }) => id), selection.roleIds)
  const directChanges = compare(user.directPermissions, selection.permissionCodes)
  const effectiveChanges = compare(user.effectivePermissions, [...inherited.keys(), ...selection.permissionCodes])
  const hasChanges = roleChanges.added.length + roleChanges.removed.length + directChanges.added.length + directChanges.removed.length > 0
  return { inherited, roleChanges, directChanges, effectiveChanges, hasChanges }
}
