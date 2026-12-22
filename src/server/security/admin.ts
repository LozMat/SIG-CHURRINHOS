import { historicalItemDetails } from './auditItems'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import type { PermissionCode, RoleComposite } from '../../domain/security'
import { HttpError } from '../http'
import { transact } from '../prisma'
import { writeAudit } from './audit'
import { validatePassword, closeUserSessions, createEmailToken, ensureUniqueIdentity, hasInvitation, readSecurityPolicy, requireCurrentActor, type Actor, type PrismaSecurityService } from './auth'
import { generateToken, hashPassword } from './credentials'
import { loadRoles, roleRelations, toDomainUser, toPermission, toPublicRole, toPublicUser, userRelations } from './model'

export const emailSchema = z.string().trim().toLowerCase().max(150).pipe(z.email())
export const identitySchema = z.object({
  name: z.string().trim().min(2).max(100),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,39}$/, 'El usuario debe tener entre 3 y 40 caracteres alfanuméricos, puntos, guiones o guiones bajos.'),
  email: emailSchema,
})
const id = z.number().int().positive()
const permission = z.string().regex(/^[A-Z][A-Z0-9_]{2,79}$/)
const role = z.object({ name: z.string().trim().min(2).max(60), description: z.string().trim().max(250).default(''), permissionCodes: z.array(permission).max(100), childRoleIds: z.array(id).max(100).default([]) })
const policy = z.object({
  minPasswordLength: z.number().int().min(12).max(128),
  maxFailedAttempts: z.number().int().min(1).max(20),
  lockMinutes: z.number().int().min(1).max(1_440),
  sessionHours: z.number().int().min(1).max(72),
}).partial()

export const securityActionSchema = z.discriminatedUnion('action', [
  identitySchema.extend({ action: z.literal('createUser') }),
  identitySchema.extend({ action: z.literal('updateUser'), userId: id }),
  z.object({ action: z.literal('setUserActive'), userId: id, active: z.boolean(), reason: z.string().trim().max(250).optional() }),
  z.strictObject({ action: z.literal('resetUserPassword'), userId: id }),
  z.strictObject({ action: z.literal('setTemporaryPassword'), userId: id, confirmed: z.literal(true),
    password: z.string().min(1).max(128), passwordConfirmation: z.string().min(1).max(128) }),
  role.extend({ action: z.literal('createRole') }),
  role.extend({ action: z.literal('updateRole'), roleId: id }),
  z.object({ action: z.literal('deleteRole'), roleId: id }),
  z.object({ action: z.literal('assignRoleToUser'), userId: id, roleId: id }),
  z.object({ action: z.literal('revokeRoleFromUser'), userId: id, roleId: id }),
  z.object({ action: z.literal('grantUserPermission'), userId: id, permissionCode: permission }),
  z.object({ action: z.literal('revokeUserPermission'), userId: id, permissionCode: permission }),
  z.object({ action: z.literal('updateUserAccess'), userId: id, roleIds: z.array(id), permissionCodes: z.array(permission),
    expectedRoleIds: z.array(id), expectedPermissionCodes: z.array(permission) }),
  z.object({ action: z.literal('updateSecurityPolicy'), policy }),
  z.object({ action: z.literal('revokeSession'), sessionId: id }),
])

export const securityActionPermission = {
  createUser: 'SEG_USUARIOS_GESTIONAR',
  updateUser: 'SEG_USUARIOS_GESTIONAR',
  setUserActive: 'SEG_USUARIOS_GESTIONAR',
  resetUserPassword: 'SEG_USUARIOS_GESTIONAR',
  setTemporaryPassword: 'SEG_USUARIOS_GESTIONAR',
  createRole: 'SEG_ROLES_GESTIONAR',
  updateRole: 'SEG_ROLES_GESTIONAR',
  deleteRole: 'SEG_ROLES_GESTIONAR',
  assignRoleToUser: 'SEG_USUARIOS_GESTIONAR',
  revokeRoleFromUser: 'SEG_USUARIOS_GESTIONAR',
  grantUserPermission: 'SEG_USUARIOS_GESTIONAR',
  revokeUserPermission: 'SEG_USUARIOS_GESTIONAR',
  updateUserAccess: 'SEG_USUARIOS_GESTIONAR',
  updateSecurityPolicy: 'SEG_USUARIOS_GESTIONAR',
  revokeSession: 'SEG_USUARIOS_GESTIONAR',
} satisfies Record<z.infer<typeof securityActionSchema>['action'], PermissionCode>

type SecurityAction = z.infer<typeof securityActionSchema>
const can = (actor: Actor, code: PermissionCode) => actor.user.effectivePermissions.includes(code)
const denied = (message = 'No tenés permiso para administrar este acceso.') => new HttpError(403, message, 'PERMISO_DENEGADO')

export async function getSecurityView(service: PrismaSecurityService, actor: Actor) {
  const db = service.db
  const manageUsers = can(actor, 'SEG_USUARIOS_GESTIONAR')
  const readUsers = can(actor, 'SEG_USUARIOS_VER') || manageUsers
  const readRoles = readUsers || can(actor, 'SEG_ROLES_GESTIONAR')
  const audit = can(actor, 'SEG_AUDITORIA_VER')
  const [catalog, users, permissions, sessions, auditEvents, auditUsers, policy] = await Promise.all([
    readRoles ? loadRoles(db) : { roles: new Map(), records: [] },
    readUsers ? db.usuario.findMany({ include: userRelations, orderBy: { nombreUsuario: 'asc' } }) : [],
    readRoles ? db.permiso.findMany({ orderBy: { idPermiso: 'asc' } }) : [],
    audit || manageUsers ? listSessions(service) : [],
    audit ? listAuditEvents(service) : [],
    audit ? db.usuario.findMany({ select: { idUsuario: true, nombre: true, nombreUsuario: true }, orderBy: { nombre: 'asc' } }) : [],
    readSecurityPolicy(db),
  ])

  return {
    users: users.map((row) => toPublicUser(row, toDomainUser(row, catalog.roles))),
    roles: catalog.records.map((record) => toPublicRole(record, catalog.roles.get(record.idRol)!)),
    permissions: permissions.map(toPermission),
    sessions, auditEvents, policy,
    auditUsers: auditUsers.map((row) => ({ id: Number(row.idUsuario), name: row.nombre, username: row.nombreUsuario })),
  }
}

export async function listSessions(service: PrismaSecurityService, skip = 0, take = 250) {
  const rows = await service.db.sesion.findMany({
    include: { usuario: { select: { nombre: true, nombreUsuario: true, estado: true, emailVerificadoEn: true, bloqueadoHasta: true } } },
    orderBy: [{ fechaInicio: 'desc' }, { idSesion: 'desc' }], skip, take,
  })
  const now = new Date()
  return rows.map((row) => ({
    id: Number(row.idSesion), userId: Number(row.idUsuario), userName: row.usuario.nombre, username: row.usuario.nombreUsuario,
    startedAt: row.fechaInicio, expiresAt: row.fechaExpiracion, active: row.activa, closedAt: row.fechaCierre,
    valid: row.activa && row.fechaExpiracion > now && row.usuario.estado !== 'INACTIVO' && Boolean(row.usuario.emailVerificadoEn) && (!row.usuario.bloqueadoHasta || row.usuario.bloqueadoHasta <= now),
    ipAddress: row.ipOrigen,
  }))
}

export async function listAuditEvents(service: PrismaSecurityService, skip = 0, take: number | null = 250, where: Prisma.EventoAuditoriaWhereInput = {}) {
  const rows = await service.db.eventoAuditoria.findMany({
    where, include: { usuario: { select: { nombre: true, nombreUsuario: true } } },
    orderBy: [{ fechaHora: 'desc' }, { idEvento: 'desc' }], skip, take: take ?? undefined,
  })
  const details = await historicalItemDetails(service.db, rows)
  return rows.map((row) => ({
    view: row.vista, sessionId: row.idSesion?.toString() ?? null, correlationId: row.correlacion, id: Number(row.idEvento), userId: row.idUsuario == null ? null : Number(row.idUsuario), occurredAt: row.fechaHora,
    userName: row.usuario?.nombre, userUsername: row.usuario?.nombreUsuario,
    action: row.accion, module: row.modulo, affectedEntity: row.entidadAfectada,
    affectedEntityId: row.idEntidadAfectada == null ? null : Number(row.idEntidadAfectada),
    result: row.resultado, detail: details.get(row.idEvento) ?? row.detalle ?? '', ipAddress: row.ipOrigen,
  }))
}

export async function runSecurityAction(service: PrismaSecurityService, actor: Actor, input: SecurityAction) {
  if (!can(actor, securityActionPermission[input.action])) throw denied()
  if (input.action === 'createUser') {
    await service.invite(input, actor)
    return
  }

  if (input.action === 'setTemporaryPassword') {
    if (!can(actor, 'SEG_ROLES_GESTIONAR')) throw denied()
    validatePassword(input, await readSecurityPolicy(service.db))
  }
  const replacementHash = input.action === 'setTemporaryPassword' ? await hashPassword(input.password)
    : input.action === 'resetUserPassword' ? await hashPassword(generateToken()) : undefined
  const emailToSend = await transact(service.db, async (tx) => {
    const audit = (action: string, entity: string, entityId: bigint | number | null, detail?: string) =>
      writeAudit(tx, { action, entity, entityId, detail, ip: actor.ip, actorId: actor.id, module: 'SEGURIDAD' })
    switch (input.action) {
      case 'updateUser': {
        const person = await getUser(tx, input.userId)
        await assertCanAdministerUser(tx, person, actor)
        await ensureUniqueIdentity(tx, input, person.idUsuario)
        const emailChanged = person.email !== input.email
        const updated = await tx.usuario.update({ where: { idUsuario: person.idUsuario }, data: {
          nombre: input.name, nombreUsuario: input.username, email: input.email, ...(emailChanged && { emailVerificadoEn: null }),
        } })
        if (emailChanged) {
          const now = new Date()
          await closeUserSessions(tx, person.idUsuario, now)
          await tx.tokenUsuario.updateMany({ where: { idUsuario: person.idUsuario, usadoEn: null }, data: { usadoEn: now } })
          await assertAdministratorExists(tx)
        }
        const changes = [
          person.nombre !== updated.nombre && `Nombre: ${person.nombre} → ${updated.nombre}`,
          person.nombreUsuario !== updated.nombreUsuario && `Usuario: ${person.nombreUsuario} → ${updated.nombreUsuario}`,
          emailChanged && 'Correo modificado y pendiente de verificación.',
        ].filter(Boolean).join(' · ')
        await audit('ACTUALIZAR_USUARIO', 'Usuario', person.idUsuario, changes || 'Datos de perfil sin diferencias.')
        if (!emailChanged || updated.estado === 'INACTIVO') return null
        const kind = !person.emailVerificadoEn && await hasInvitation(tx, person.idUsuario) ? 'INVITAR_USUARIO' : 'VERIFICAR_EMAIL'
        return { user: updated, kind, token: await createEmailToken(tx, updated.idUsuario, kind) } as const
      }
      case 'setUserActive': {
        if (!input.active && !input.reason) throw new HttpError(400, 'Ingresá el motivo de la desactivación.', 'MOTIVO_REQUERIDO')
        const person = await getUser(tx, input.userId)
        await assertCanAdministerUser(tx, person, actor)
        const estado = input.active ? 'ACTIVO' : 'INACTIVO'
        await tx.usuario.update({ where: { idUsuario: person.idUsuario }, data: { estado, intentosFallidos: 0, bloqueadoHasta: null } })
        if (!input.active) {
          const now = new Date()
          await closeUserSessions(tx, person.idUsuario, now)
          await tx.tokenUsuario.updateMany({ where: { idUsuario: person.idUsuario, usadoEn: null }, data: { usadoEn: now } })
          await assertAdministratorExists(tx)
        }
        const action = !input.active ? 'DESACTIVAR_USUARIO' : person.estado === 'BLOQUEADO' ? 'DESBLOQUEAR_USUARIO' : 'ACTIVAR_USUARIO'
        const reason = input.reason || (person.estado === 'BLOQUEADO' ? 'Reinicio administrativo de intentos.' : 'Activación administrativa.')
        await audit(action, 'Usuario', person.idUsuario, `${person.nombreUsuario}: ${person.estado} → ${estado}. Motivo: ${reason}`)
        return null
      }
      case 'setTemporaryPassword':
      case 'resetUserPassword': {
        const person = await getUser(tx, input.userId)
        if (person.idUsuario === actor.id) throw new HttpError(400, 'Usá Cambiar contraseña para actualizar tu propia cuenta.')
        if (person.estado === 'INACTIVO') throw new HttpError(409, 'Activá la cuenta antes de restablecer sus credenciales.')
        const { roles } = await loadRoles(tx)
        const current = await requireCurrentActor(tx, actor, roles)
        if (!can(current, 'SEG_USUARIOS_GESTIONAR')) throw denied()
        await assertCanAdministerUser(tx, person, current, roles)
        const temporary = input.action === 'setTemporaryPassword'
        if ((temporary || person.emailVerificadoEn) && !can(current, 'SEG_ROLES_GESTIONAR')) throw denied()
        if (!temporary && !person.emailVerificadoEn && !await hasInvitation(tx, person.idUsuario)) {
          // Una cuenta de autorregistro pendiente solo necesita un nuevo enlace de verificación.
          await tx.tokenUsuario.updateMany({ where: { idUsuario: person.idUsuario, tipo: 'VERIFICAR_EMAIL', usadoEn: null }, data: { usadoEn: new Date() } })
          const token = await createEmailToken(tx, person.idUsuario, 'VERIFICAR_EMAIL')
          await audit('REENVIAR_VERIFICACION', 'Usuario', person.idUsuario)
          return { user: person, kind: 'VERIFICAR_EMAIL', token } as const
        }
        if (temporary) {
          if (!person.emailVerificadoEn) throw new HttpError(409, 'Completá la verificación de correo primero.')
          validatePassword(input, await readSecurityPolicy(tx))
        }
        const now = new Date()
        const user = await tx.usuario.update({ where: { idUsuario: person.idUsuario }, data: {
          passwordHash: replacementHash, claveTemporal: temporary,
          ...(temporary && {estado:'ACTIVO', intentosFallidos:0, bloqueadoHasta:null}),
        } })
        await closeUserSessions(tx, person.idUsuario, now)
        await tx.tokenUsuario.updateMany({ where: { idUsuario: person.idUsuario, usadoEn: null }, data: { usadoEn: now } })
        if (temporary) {
          await audit('ASIGNAR_CLAVE_TEMPORAL', 'Usuario', person.idUsuario, 'Sesiones y enlaces revocados. Cambio obligatorio al ingresar.')
          return null
        }
        const pendingInvitation = !person.emailVerificadoEn
        const kind = pendingInvitation ? 'INVITAR_USUARIO' : 'RESTABLECER_PASSWORD_ADMIN'
        const token = await createEmailToken(tx, person.idUsuario, kind)
        await audit(pendingInvitation ? 'REENVIAR_INVITACION' : 'RESTABLECER_PASSWORD_ADMIN', 'Usuario', person.idUsuario, `${person.nombreUsuario}. Credenciales y sesiones anteriores revocadas.`)
        return { user, kind, token } as const
      }
      case 'createRole':
      case 'updateRole': {
        const roleId = input.action === 'updateRole' ? input.roleId : undefined
        const updated = await saveRole(tx, actor, input, roleId)
        if (roleId) await assertAdministratorExists(tx)
        await audit(roleId ? 'ACTUALIZAR_ROL' : 'CREAR_ROL', 'Rol', updated.idRol, updated.nombre)
        return null
      }
      case 'deleteRole': {
        const current = await getRole(tx, input.roleId)
        await assertCanAdministerRole(tx, input.roleId, actor)
        const attached = await tx.rol.findUniqueOrThrow({ where: { idRol: input.roleId }, include: { _count: { select: { usuarioRoles: true, padreRoles: true } } } })
        if (attached._count.usuarioRoles || attached._count.padreRoles) throw new HttpError(409, 'El rol está asignado a un usuario o es parte de otro rol.', 'ROL_EN_USO')
        await tx.rolJerarquia.deleteMany({ where: { idRolPadre: input.roleId } })
        await tx.rolPermiso.deleteMany({ where: { idRol: input.roleId } })
        await tx.rol.delete({ where: { idRol: input.roleId } })
        await audit('ELIMINAR_ROL', 'Rol', current.idRol, current.nombre)
        return null
      }
      case 'grantUserPermission':
      case 'revokeUserPermission': {
        const person = await getUser(tx, input.userId)
        await assertCanAdministerUser(tx, person, actor)
        const perm = await tx.permiso.findUnique({ where: { codigo: input.permissionCode } })
        if (!perm) throw new HttpError(404, 'No encontramos el permiso.', 'PERMISO_INEXISTENTE')
        assertAssignable(actor, [perm.codigo], `Para administrar ${perm.codigo}, tu cuenta también debe tener ese permiso.`)
        const key = { idUsuario: person.idUsuario, idPermiso: perm.idPermiso }
        const grant = input.action === 'grantUserPermission'
        if (grant) await tx.usuarioPermiso.upsert({ where: { idUsuario_idPermiso: key }, create: key, update: {} })
        else {
          if (!person.usuarioPermisos.some(({ idPermiso }) => idPermiso === key.idPermiso)) {
            throw new HttpError(404, 'El usuario ya no tiene ese permiso directo. Actualizá el listado.', 'ASIGNACION_INEXISTENTE')
          }
          await tx.usuarioPermiso.delete({ where: { idUsuario_idPermiso: key } })
          await assertAdministratorExists(tx)
        }
        await audit(grant ? 'ASIGNAR_PERMISO_DIRECTO' : 'QUITAR_PERMISO_DIRECTO', 'Usuario', person.idUsuario, `${person.nombreUsuario}: ${perm.codigo}`)
        return null
      }
      case 'updateUserAccess': {
        await updateUserAccess(tx, actor, input, (action, detail) => audit(action, 'Usuario', input.userId, detail))
        return null
      }
      case 'assignRoleToUser':
      case 'revokeRoleFromUser': {
        const person = await getUser(tx, input.userId)
        await assertCanAdministerUser(tx, person, actor)
        await assertCanAdministerRole(tx, input.roleId, actor)
        const current = await getRole(tx, input.roleId)
        const key = { idUsuario: person.idUsuario, idRol: current.idRol }
        const assign = input.action === 'assignRoleToUser'
        if (assign) await tx.usuarioRol.upsert({ where: { idUsuario_idRol: key }, create: key, update: {} })
        else {
          if (!person.usuarioRoles.some(({ idRol }) => idRol === key.idRol)) {
            throw new HttpError(404, 'El usuario ya no tiene ese rol asignado. Actualizá el listado.', 'ASIGNACION_INEXISTENTE')
          }
          await tx.usuarioRol.delete({ where: { idUsuario_idRol: key } })
          await assertAdministratorExists(tx)
        }
        await audit(assign ? 'ASIGNAR_ROL_USUARIO' : 'QUITAR_ROL_USUARIO', 'Usuario', person.idUsuario, `${person.nombreUsuario}: ${current.nombre}`)
        return null
      }
      case 'updateSecurityPolicy': {
        const merged = { ...await readSecurityPolicy(tx), ...input.policy }
        const data = { longitudMinima: merged.minPasswordLength, intentosPermitidos: merged.maxFailedAttempts, minutosBloqueo: merged.lockMinutes, horasSesion: merged.sessionHours }
        await tx.politicaSeguridad.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } })
        await audit('ACTUALIZAR_POLITICA', 'PoliticaSeguridad', 1, 'Política de seguridad actualizada.')
        return null
      }
      case 'revokeSession': {
        const session = await tx.sesion.findUnique({ where: { idSesion: BigInt(input.sessionId) } })
        if (!session) throw new HttpError(404, 'No encontramos la sesión.', 'SESION_INEXISTENTE')
        await assertCanAdministerUser(tx, await getUser(tx, Number(session.idUsuario)), actor)
        if (!session.activa) return null
        await tx.sesion.update({ where: { idSesion: session.idSesion }, data: { activa: false, fechaCierre: new Date() } })
        await audit('REVOCAR_SESION', 'Sesion', session.idSesion, `Sesión del usuario ${session.idUsuario} cerrada por administración.`)
        return null
      }
    }
  })
  if (emailToSend) {
    try {
      await service.sendToken(emailToSend.user, emailToSend.kind, emailToSend.token, actor.ip)
    } catch (error) {
      if (input.action === 'updateUser' && error instanceof HttpError && error.code === 'CORREO_NO_ENVIADO') {
        return { warning: 'Cambios guardados. Falló el envío de la verificación. La persona puede pedir otro correo desde el inicio de sesión.' }
      }
      throw error
    }
  }
}

async function getUser(tx: Prisma.TransactionClient, userId: number) {
  const row = await tx.usuario.findUnique({ where: { idUsuario: BigInt(userId) }, include: userRelations })
  if (!row) throw new HttpError(404, 'No encontramos el usuario.', 'USUARIO_INEXISTENTE')
  return row
}

async function getRole(tx: Prisma.TransactionClient, roleId: number) {
  const row = await tx.rol.findUnique({ where: { idRol: roleId, activo: true }, include: roleRelations })
  if (!row) throw new HttpError(404, 'No encontramos el rol.', 'ROL_INEXISTENTE')
  return row
}

function assertAssignable(actor: Actor, codes: string[], message?: string) {
  if (codes.some((code) => !actor.user.effectivePermissions.includes(code as PermissionCode))) throw denied(message)
}

async function assertCanAdministerUser(tx: Prisma.TransactionClient, user: Awaited<ReturnType<typeof getUser>>, actor: Actor,
  catalog?: Map<number, RoleComposite>) {
  if (user.idUsuario === actor.id) return
  const roles = catalog ?? (await loadRoles(tx)).roles
  assertAssignable(actor, toDomainUser(user, roles).accessTree().collectPermissions().map(({ code }) => code),
    'Para administrar esta cuenta, la tuya debe abarcar todos sus permisos efectivos.')
}

async function assertCanAdministerRole(tx: Prisma.TransactionClient, roleId: number, actor: Actor) {
  const { roles } = await loadRoles(tx)
  assertRoleAssignable(roles, roleId, actor)
}

function assertRoleAssignable(roles: Map<number, RoleComposite>, roleId: number, actor: Actor) {
  const role = roles.get(roleId)
  if (!role) throw new HttpError(404, 'No encontramos el rol.', 'ROL_INEXISTENTE')
  assertAssignable(actor, role.collectPermissions().map(({ code }) => code),
    `Para administrar el rol ${role.name}, tu cuenta debe abarcar todos sus permisos efectivos.`)
  return role
}

function changesTo<T>(current: Iterable<T>, selected: T[]) {
  const before = new Set(current)
  const after = new Set(selected)
  return { added: [...after].filter((item) => !before.has(item)), removed: [...before].filter((item) => !after.has(item)) }
}

async function updateUserAccess(tx: Prisma.TransactionClient, actor: Actor, input: Extract<SecurityAction, { action: 'updateUserAccess' }>,
  audit: (action: string, detail: string) => Promise<unknown>) {
  const { roles } = await loadRoles(tx)
  const currentActor = await requireCurrentActor(tx, actor, roles)
  if (!can(currentActor, securityActionPermission[input.action])) throw denied()
  const person = await getUser(tx, input.userId)
  await assertCanAdministerUser(tx, person, currentActor, roles)

  // La vista enumera roles activos. Un vínculo inactivo queda fuera del editor y conserva su identidad.
  const currentRoles = person.usuarioRoles.map(({ idRol }) => idRol).filter((idRol) => roles.has(idRol))
  const currentPermissions = new Map(person.usuarioPermisos.map(({ permiso }) => [permiso.codigo, permiso.idPermiso]))
  const expectedRoles = changesTo(currentRoles, input.expectedRoleIds)
  const expectedPermissions = changesTo(currentPermissions.keys(), input.expectedPermissionCodes)
  if (expectedRoles.added.length || expectedRoles.removed.length || expectedPermissions.added.length || expectedPermissions.removed.length) {
    throw new HttpError(409, 'Las asignaciones cambiaron mientras las editabas. Actualizá el listado y volvé a abrir el editor.', 'ACCESO_DESACTUALIZADO')
  }

  const roleChanges = changesTo(currentRoles, input.roleIds)
  const permissions = changesTo(currentPermissions.keys(), input.permissionCodes)
  const addedRoles = roleChanges.added.map((idRol) => assertRoleAssignable(roles, idRol, currentActor))
  const removedRoles = roleChanges.removed.map((idRol) => assertRoleAssignable(roles, idRol, currentActor))
  const addedPermissions = permissions.added.length
    ? await tx.permiso.findMany({ where: { codigo: { in: permissions.added } }, select: { idPermiso: true, codigo: true } }) : []
  if (addedPermissions.length !== permissions.added.length) throw new HttpError(404, 'No encontramos uno de los permisos seleccionados.', 'PERMISO_INEXISTENTE')
  for (const code of [...permissions.added, ...permissions.removed]) {
    assertAssignable(currentActor, [code], `Para administrar ${code}, tu cuenta también debe tener ese permiso.`)
  }

  const idUsuario = person.idUsuario
  if (addedRoles.length) await tx.usuarioRol.createMany({ data: addedRoles.map(({ id: idRol }) => ({ idUsuario, idRol })), skipDuplicates: true })
  if (removedRoles.length) await tx.usuarioRol.deleteMany({ where: { idUsuario, idRol: { in: roleChanges.removed } } })
  if (addedPermissions.length) await tx.usuarioPermiso.createMany({ data: addedPermissions.map(({ idPermiso }) => ({ idUsuario, idPermiso })), skipDuplicates: true })
  if (permissions.removed.length) await tx.usuarioPermiso.deleteMany({ where: { idUsuario, idPermiso: { in: permissions.removed.map((code) => currentPermissions.get(code)!) } } })
  if (removedRoles.length || permissions.removed.length) await assertAdministratorExists(tx)

  for (const role of addedRoles) await audit('ASIGNAR_ROL_USUARIO', `${person.nombreUsuario}: ${role.name}`)
  for (const role of removedRoles) await audit('QUITAR_ROL_USUARIO', `${person.nombreUsuario}: ${role.name}`)
  for (const code of permissions.added) await audit('ASIGNAR_PERMISO_DIRECTO', `${person.nombreUsuario}: ${code}`)
  for (const code of permissions.removed) await audit('QUITAR_PERMISO_DIRECTO', `${person.nombreUsuario}: ${code}`)
}

// Mantiene al menos un administrador verificado después de modificar los accesos.
async function assertAdministratorExists(tx: Prisma.TransactionClient) {
  const now = new Date()
  const { roles } = await loadRoles(tx)
  const users = await tx.usuario.findMany({ where: { estado: { not: 'INACTIVO' }, emailVerificadoEn: { not: null } }, include: userRelations })
  const remains = users.some((row) => {
    const user = toDomainUser(row, roles)
    return user.isActive(now) && user.hasPermission('SEG_USUARIOS_GESTIONAR') && user.hasPermission('SEG_ROLES_GESTIONAR')
  })
  if (!remains) throw new HttpError(409, 'Debe quedar al menos una cuenta administradora activa y verificada.', 'ADMIN_REQUERIDO')
}

async function saveRole(tx: Prisma.TransactionClient, actor: Actor, input: z.infer<typeof role>, roleId?: number) {
  const { roles } = await loadRoles(tx)
  const current = roleId ? roles.get(roleId) : undefined
  if (roleId && !current) throw new HttpError(404, 'No encontramos el rol.', 'ROL_INEXISTENTE')
  if (current) assertAssignable(actor, current.collectPermissions().map(({ code }) => code))

  const codes = [...new Set(input.permissionCodes)]
  const childIds = [...new Set(input.childRoleIds)]
  if (!codes.length && !childIds.length) throw new HttpError(400, 'El rol debe tener permisos o incluir otro rol.', 'ROL_SIN_PERMISOS')
  const permissions = await tx.permiso.findMany({ where: { codigo: { in: codes } } })
  if (permissions.length !== codes.length) throw new HttpError(404, 'Hay permisos desconocidos.', 'PERMISO_INEXISTENTE')
  assertAssignable(actor, codes)
  for (const id of childIds) {
    const child = roles.get(id)
    if (!child) throw new HttpError(404, 'No encontramos un rol incluido.', 'ROL_INEXISTENTE')
    if (roleId && (id === roleId || child.containsRole(roleId))) throw new HttpError(409, 'La jerarquía de roles no puede contener ciclos.', 'ROL_CICLICO')
    assertAssignable(actor, child.collectPermissions().map(({ code }) => code))
  }
  const duplicate = await tx.rol.findFirst({ where: { nombre: { equals: input.name, mode: 'insensitive' }, idRol: { not: roleId } } })
  if (duplicate) throw new HttpError(409, 'Ya existe un rol con ese nombre.', 'ROL_DUPLICADO')

  if (roleId) {
    await tx.rolJerarquia.deleteMany({ where: { idRolPadre: roleId } })
    await tx.rolPermiso.deleteMany({ where: { idRol: roleId } })
  }
  const fields = {
    nombre: input.name,
    descripcion: input.description,
    rolPermisos: { create: permissions.map(({ idPermiso }) => ({ idPermiso })) },
    hijoRoles: { create: childIds.map((idRolHijo) => ({ idRolHijo })) },
  }
  return roleId ? tx.rol.update({ where: { idRol: roleId }, data: fields }) : tx.rol.create({ data: fields })
}
