import { describe, expect, it } from 'vitest'
import type { RoleSummary, UserListItem } from '../../application/services'
import { describeUserAccessChange } from './userAccessDraft'

const roles: RoleSummary[] = [
  { id: 1, name: 'Auditoría', description: '', childRoles: [], permissionCodes: ['PRD_LOTES_VER', 'SEG_AUDITORIA_VER'], tree: [] },
  { id: 2, name: 'Lectura de lotes', description: '', childRoles: [], permissionCodes: ['PRD_LOTES_VER'], tree: [] },
  { id: 3, name: 'Usuarios', description: '', childRoles: [], permissionCodes: ['SEG_USUARIOS_VER'], tree: [] },
]

const user: UserListItem = {
  id: 3, name: 'Usuario QA', email: 'acceso@example.test', username: 'acceso-qa', status: 'ACTIVO',
  roles: ['Auditoría', 'Lectura de lotes'], roleAssignments: roles.slice(0, 2).map(({ id, name }) => ({ id, name })),
  directPermissions: ['PRD_LOTES_VER'], effectivePermissions: ['PRD_LOTES_VER', 'SEG_AUDITORIA_VER'],
  failedAttempts: 0, lockedUntil: null, lastAccessAt: null,
}

describe('Vista previa de accesos de una cuenta', () => {
  it('quita una asignación directa y un rol y conserva permisos con otra fuente', () => {
    const change = describeUserAccessChange(user, { roleIds: [2], permissionCodes: [] }, roles)
    expect(change.roleChanges).toEqual({ added: [], removed: [1] })
    expect(change.directChanges).toEqual({ added: [], removed: ['PRD_LOTES_VER'] })
    expect(change.effectiveChanges).toEqual({ added: [], removed: ['SEG_AUDITORIA_VER'] })
    expect(change.inherited.get('PRD_LOTES_VER')).toEqual(['Lectura de lotes'])
  })

  it('anticipa altas y bajas conjuntas de roles y permisos directos', () => {
    const change = describeUserAccessChange(user, { roleIds: [3], permissionCodes: ['STK_ITEMS_VER'] }, roles)
    expect(change.roleChanges).toEqual({ added: [3], removed: [1, 2] })
    expect(change.directChanges).toEqual({ added: ['STK_ITEMS_VER'], removed: ['PRD_LOTES_VER'] })
    expect(change.effectiveChanges).toEqual({ added: ['SEG_USUARIOS_VER', 'STK_ITEMS_VER'], removed: ['PRD_LOTES_VER', 'SEG_AUDITORIA_VER'] })
    expect(change.hasChanges).toBe(true)
  })

  it('conserva las fuentes de herencia y detecta una selección equivalente', () => {
    const change = describeUserAccessChange(user, { roleIds: [2, 1], permissionCodes: ['PRD_LOTES_VER'] }, roles)
    expect(change.inherited.get('PRD_LOTES_VER')).toEqual(['Auditoría', 'Lectura de lotes'])
    expect(change.effectiveChanges).toEqual({ added: [], removed: [] })
    expect(change.hasChanges).toBe(false)
  })
})
