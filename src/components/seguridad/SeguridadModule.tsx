import { useCallback, useEffect, useState } from 'react'
import { securityApi, type SecurityAction, type SecurityOverview } from '../../application/securityApi'
import { moduleCatalog } from '../../config/modules'
import type { User } from '../../domain/security'
import AccountPasswordForm from './AccountPasswordForm'
import { FormNotice, secondaryButton } from './AccountFields'
import AccessLog from './AccessLog'
import RolesView from './RolesView'
import SecurityControlPanel from './SecurityControlPanel'
import UserPermissionsView from './UserPermissionsView'
import UsersTable from './UsersTable'

type Tab = 'usuarios' | 'roles' | 'permisos' | 'sesiones' | 'auditoria' | 'cuenta'

interface SeguridadModuleProps {
  currentUser: User
  onDataChange: () => void
  revision?: number
}

export default function SeguridadModule({ currentUser, onDataChange, revision = 0 }: SeguridadModuleProps) {
  const canManageUsers = currentUser.hasPermission('SEG_USUARIOS_GESTIONAR')
  const canManageRoles = currentUser.hasPermission('SEG_ROLES_GESTIONAR')
  const canAudit = currentUser.hasPermission('SEG_AUDITORIA_VER')
  const canSeeUsers = canManageUsers || currentUser.hasPermission('SEG_USUARIOS_VER')
  const tabs: { id: Tab; label: string; visible: boolean }[] = [
    { id: 'usuarios', label: 'Usuarios', visible: canSeeUsers },
    { id: 'roles', label: 'Roles y permisos', visible: canManageRoles },
    { id: 'permisos', label: 'Acceso por usuario', visible: canSeeUsers },
    { id: 'sesiones', label: 'Sesiones y política', visible: canManageUsers || canAudit },
    { id: 'auditoria', label: 'Auditoría', visible: canAudit },
    { id: 'cuenta', label: 'Mi contraseña', visible: true },
  ]
  const visibleTabs = tabs.filter((tab) => tab.visible)
  const [selected, setSelected] = useState<Tab>(canAudit && !canManageUsers ? 'auditoria' : visibleTabs[0].id)
  const [data, setData] = useState<SecurityOverview | null>(null)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const tab = visibleTabs.some(({ id }) => id === selected) ? selected : visibleTabs[0].id
  const canReadSecurity = visibleTabs.some(({ id }) => id !== 'cuenta')

  useEffect(() => {
    if (!canReadSecurity) return
    let current = true
    void securityApi.overview().then((overview) => {
      if (!current) return
      setData(overview)
      setError('')
    }).catch((caught: unknown) => {
      if (current) setError(caught instanceof Error ? caught.message : 'No se pudo cargar Seguridad.')
    })
    return () => { current = false }
  }, [currentUser.id, canReadSecurity, refresh, revision])

  // Actualiza la vista y los permisos de la sesión después de un cambio confirmado por el servidor.
  const mutateWithResult = useCallback(async (action: SecurityAction) => {
    const result = await securityApi.action(action)
    setRefresh((current) => current + 1)
    onDataChange()
    return result
  }, [onDataChange])
  const mutate = useCallback(async (action: SecurityAction) => { await mutateWithResult(action) }, [mutateWithResult])

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-black text-slate-950">Seguridad</h1>
        {canReadSecurity && <button className={secondaryButton} onClick={() => setRefresh((current) => current + 1)} type="button">Actualizar</button>}
      </section>
      <nav className="flex flex-wrap gap-1 rounded-md border border-slate-200 bg-white p-1" aria-label="Secciones de seguridad">
        {visibleTabs.map((item) => (
          <button
            className={`rounded px-3 py-2 text-sm font-bold ${tab === item.id ? 'bg-cyan-700 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
            key={item.id}
            onClick={() => setSelected(item.id)}
            aria-current={tab === item.id ? 'page' : undefined}
            type="button"
          >{item.label}</button>
        ))}
      </nav>
      <FormNotice message={error} error />
      {!data && !error && tab !== 'cuenta' && <p className="text-sm text-slate-500" role="status">Cargando seguridad…</p>}
      {tab === 'cuenta' && <AccountPasswordForm onChange={onDataChange} />}
      {tab === 'usuarios' && data && (
        <UsersTable
          canManage={canManageUsers}
          currentUserId={currentUser.id}
          onInviteUser={(identity) => mutate({ action: 'createUser', ...identity })}
          onEditUser={async (userId, identity) => (await mutateWithResult({ action: 'updateUser', userId, ...identity }))?.warning}
          onToggleUser={(userId, active, reason) => mutate({ action: 'setUserActive', userId, active, reason })}
          onResetPassword={(userId) => mutate({ action: 'resetUserPassword', userId })}
          users={data.users}
        />
      )}
      {tab === 'roles' && data && (
        <RolesView
          canManage={canManageRoles}
          onSaveRole={(roleId, input) => mutate(roleId === null ? { action: 'createRole', ...input } : { action: 'updateRole', roleId, ...input })}
          onDeleteRole={(roleId) => mutate({ action: 'deleteRole', roleId })}
          permissions={data.permissions}
          roles={data.roles}
        />
      )}
      {tab === 'permisos' && data && (
        <UserPermissionsView
          canManage={canManageUsers}
          currentUser={currentUser}
          modules={moduleCatalog}
          onGrantRole={(userId, roleId) => mutate({ action: 'assignRoleToUser', userId, roleId })}
          onGrantPermission={(userId, permissionCode) => mutate({ action: 'grantUserPermission', userId, permissionCode })}
          onRevokeRole={(userId, roleId) => mutate({ action: 'revokeRoleFromUser', userId, roleId })}
          onRevokePermission={(userId, permissionCode) => mutate({ action: 'revokeUserPermission', userId, permissionCode })}
          permissions={data.permissions}
          roles={data.roles}
          users={data.users}
        />
      )}
      {tab === 'sesiones' && data && (
        <SecurityControlPanel
          canManage={canManageUsers}
          onUpdatePolicy={(policy) => mutate({ action: 'updateSecurityPolicy', policy })}
          onRevokeSession={(sessionId) => mutate({ action: 'revokeSession', sessionId })}
          policy={data.policy}
          sessions={data.sessions}
          revision={refresh + revision}
        />
      )}
      {tab === 'auditoria' && data && <AccessLog suggestions={data.auditEvents} users={data.auditUsers} revision={refresh + revision} />}
    </div>
  )
}
