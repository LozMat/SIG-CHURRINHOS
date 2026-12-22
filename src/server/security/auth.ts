import { setTimeout as delay } from 'node:timers/promises'
import type { Prisma, PrismaClient, TipoTokenUsuario, Usuario } from '@prisma/client'
import type { Request } from 'express'
import type { SecurityPolicy } from '../../application/securityPolicy'
import type { PermissionCode, RoleComposite } from '../../domain/security'
import { HttpError } from '../http'
import { transact } from '../prisma'
import { auditContext } from './auditContext'
import { writeAudit } from './audit'
import { DEFAULT_DATABASE_SECURITY_POLICY, containsLettersAndNumbers, generateToken, hashPassword, hashToken, verifyPassword } from './credentials'
import { tokenValidityMinutes, type AccountMailer } from './mail'
import { loadRoles, toDomainUser, toPublicUser, userRelations, type PublicUser } from './model'

export const sessionCookie = 'sig_session'
const invalidCredentials = () => new HttpError(401, 'Usuario o contraseña inválidos.', 'CREDENCIALES_INVALIDAS')
const invalidToken = (type: TipoTokenUsuario) => new HttpError(400, type === 'INVITAR_USUARIO'
  ? 'La invitación venció o ya fue utilizada. Si todavía no tenés acceso, pedile al administrador que la reenvíe.'
  : 'El enlace venció o ya fue utilizado. Solicitá un enlace nuevo.', 'TOKEN_INVALIDO')
const permissionModules: Record<string, string> = { CLI: 'CLIENTES', VAR: 'VARIABLES', SEG: 'SEGURIDAD', CON: 'CONTABILIDAD', PRD: 'PRODUCCION', STK: 'STOCK' }
type Identity = { name: string; email: string; username: string }
type PasswordInput = { password: string; passwordConfirmation: string }
type PublicTokenKind = 'VERIFICAR_EMAIL' | 'RESTABLECER_PASSWORD'
export type PasswordTokenKind = Exclude<TipoTokenUsuario, 'VERIFICAR_EMAIL'>

export type Actor = { id: bigint; user: PublicUser; sessionId: bigint; ip: string }

export function getRequestIp(req: Request) {
  return (req.ip ?? req.socket.remoteAddress ?? 'desconocida').replace(/^::ffff:/, '').slice(0, 45)
}

export async function readSecurityPolicy(db: Pick<PrismaClient, 'politicaSeguridad'>): Promise<SecurityPolicy> {
  const policy = await db.politicaSeguridad.findUnique({ where: { id: 1 } })
  return policy ? {
    minPasswordLength: policy.longitudMinima,
    maxFailedAttempts: policy.intentosPermitidos,
    lockMinutes: policy.minutosBloqueo,
    sessionHours: policy.horasSesion,
  } : { ...DEFAULT_DATABASE_SECURITY_POLICY }
}

export function validatePassword(input: PasswordInput, policy: SecurityPolicy) {
  if (input.password.length < policy.minPasswordLength) {
    throw new HttpError(400, `La contraseña debe tener al menos ${policy.minPasswordLength} caracteres.`, 'PASSWORD_CORTA')
  }
  if (!containsLettersAndNumbers(input.password)) {
    throw new HttpError(400, 'La contraseña debe combinar letras y números.', 'PASSWORD_DEBIL')
  }
  if (input.password !== input.passwordConfirmation) {
    throw new HttpError(400, 'Las contraseñas no coinciden.', 'PASSWORD_DISTINTAS')
  }
}

export async function closeUserSessions(tx: Prisma.TransactionClient, idUsuario: bigint, now: Date) {
  await tx.sesion.updateMany({ where: { idUsuario, activa: true }, data: { activa: false, fechaCierre: now } })
}

function sessionToken(req: Request) {
  const raw = req.headers.cookie?.split(';').map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(`${sessionCookie}=`))
  const token = raw?.slice(sessionCookie.length + 1)
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null
}

async function actorFromSession(db: Pick<PrismaClient, 'sesion' | 'rol'>, where: Prisma.SesionWhereUniqueInput, ip: string,
  roleCatalog?: Map<number, RoleComposite>): Promise<Actor | null> {
  const now = new Date()
  const session = await db.sesion.findUnique({ where, include: { usuario: { include: userRelations } } })
  if (!session?.activa || session.fechaExpiracion <= now || !session.usuario.emailVerificadoEn) return null
  const user = toDomainUser(session.usuario, roleCatalog ?? (await loadRoles(db)).roles)
  if (!user.isActive(now)) return null
  return { id: session.idUsuario, user: toPublicUser(session.usuario, user), sessionId: session.idSesion, ip }
}

export async function requireCurrentActor(tx: Prisma.TransactionClient, actor: Actor, roles: Map<number, RoleComposite>) {
  const current = await actorFromSession(tx, { idSesion: actor.sessionId }, actor.ip, roles)
  if (current?.id !== actor.id) throw new HttpError(401, 'Iniciá sesión para continuar.', 'SESION_REQUERIDA')
  return current
}

export class PrismaSecurityService {
  constructor(public readonly db: PrismaClient, private readonly mailer: AccountMailer) {}

  async getActor(req: Request): Promise<Actor | null> {
    const token = sessionToken(req)
    if (!token) return null
    const where = { tokenHash: hashToken(token) }
    const ip = getRequestIp(req)
    const actor = await actorFromSession(this.db, where, ip)
    if (actor) return actor
    await this.closeExpiredSessions(where.tokenHash)
    return null
  }

  // El navegador puede descartar la cookie sin volver a consultar la sesión.
  async closeExpiredSessions(tokenHash?: string) {
    const sessions = await this.db.sesion.findMany({
      where: { tokenHash, activa: true, fechaExpiracion: { lte: new Date() } },
      select: { idSesion: true, idUsuario: true, fechaExpiracion: true, ipOrigen: true },
      orderBy: { fechaExpiracion: 'asc' },
      take: 100,
    })
    for (const session of sessions) {
      await transact(this.db, async tx => {
        const closed = await tx.sesion.updateMany({
          where: { idSesion: session.idSesion, activa: true, fechaExpiracion: session.fechaExpiracion },
          data: { activa: false, fechaCierre: session.fechaExpiracion },
        })
        if (closed.count) await writeAudit(tx, {
          actorId: session.idUsuario, sessionId: session.idSesion, ip: session.ipOrigen,
          module: 'SEGURIDAD', entity: 'Sesion', entityId: session.idSesion,
          action: 'SESION_EXPIRADA', occurredAt: session.fechaExpiracion,
        })
      })
    }
  }

  async requireActor(req: Request, ...codes: PermissionCode[]): Promise<Actor> {
    const actor = await this.getActor(req)
    if (!actor) throw new HttpError(401, 'Iniciá sesión para continuar.', 'SESION_REQUERIDA')
    const context = auditContext.getStore()
    if (context) { context.actorId = actor.id; context.sessionId = actor.sessionId }
    if (actor.user.mustChangePassword && !['/auth/check-password','/auth/change-password'].includes(req.path)) {
      throw new HttpError(403, 'Reemplazá la contraseña temporal antes de continuar.', 'CAMBIO_REQUERIDO')
    }
    if (codes.length && !codes.some((code) => actor.user.effectivePermissions.includes(code))) {
      const target = Object.values(req.params).find(v => typeof v === 'string' && /^\d{1,15}$/.test(v))
      await writeAudit(this.db, {
        actorId: actor.id, module: permissionModules[codes[0].slice(0, 3)] ?? 'SEGURIDAD', action: 'AUTORIZACION_DENEGADA',
        entity: 'Permiso', entityId: target ? Number(target) : undefined, detail: `${req.method} ${req.baseUrl + (req.route?.path ?? '')} · ${codes.join(', ')}`, result: 'RECHAZADO', ip: actor.ip,
      })
      throw new HttpError(403, 'No tenés permiso para realizar esta operación.', 'PERMISO_DENEGADO')
    }
    return actor
  }

  async login(identifier: string, password: string, ip: string) {
    const candidate = await this.db.usuario.findFirst({ where: { OR: [{ email: identifier }, { nombreUsuario: identifier }] } })
    const passwordMatches = await verifyPassword(password, candidate?.passwordHash)
    const now = new Date()
    const rawToken = generateToken()
    // La transacción conserva el evento y el contador incluso cuando se rechaza la autenticación.
    const outcome = await transact(this.db, async (tx) => {
      const policy = await readSecurityPolicy(tx)
      const row = candidate && await tx.usuario.findUnique({ where: { idUsuario: candidate.idUsuario }, include: userRelations })
      const audit = (result: 'OK' | 'RECHAZADO', detail: string, idSession?: bigint) => writeAudit(tx, {
        actorId: row?.idUsuario, module: 'SEGURIDAD', action: 'LOGIN', entity: idSession ? 'Sesion' : 'Usuario',
        sessionId: idSession, entityId: idSession ?? row?.idUsuario, result, detail, ip,
      })
      if (!row || row.passwordHash !== candidate?.passwordHash || (row.email !== identifier && row.nombreUsuario !== identifier)) {
        await audit('RECHAZADO', 'Credenciales inválidas.')
        return { error: invalidCredentials() }
      }
      const { roles } = await loadRoles(tx)
      const user = toDomainUser(row, roles)
      if (!user.isActive(now)) {
        await audit('RECHAZADO', 'Cuenta bloqueada o inactiva.')
        return { error: passwordMatches ? new HttpError(403, 'La cuenta no está habilitada.', 'USUARIO_NO_HABILITADO') : invalidCredentials() }
      }
      if (!passwordMatches) {
        user.registerFailedAttempt(now, policy.maxFailedAttempts, policy.lockMinutes)
        await tx.usuario.update({ where: { idUsuario: row.idUsuario }, data: userRuntime(user) })
        await audit('RECHAZADO', user.status === 'BLOQUEADO' ? 'Cuenta bloqueada por intentos fallidos.' : 'Credenciales inválidas.')
        return { error: invalidCredentials() }
      }
      if (!row.emailVerificadoEn) {
        await audit('RECHAZADO', 'Correo pendiente de verificación.')
        return { error: new HttpError(403, 'Verificá tu correo antes de iniciar sesión.', 'EMAIL_NO_VERIFICADO') }
      }

      user.registerSuccessfulLogin(now)
      const expiresAt = new Date(now.getTime() + policy.sessionHours * 3_600_000)
      const updated = await tx.usuario.update({ where: { idUsuario: row.idUsuario }, data: userRuntime(user), include: userRelations })
      const session = await tx.sesion.create({ data: { idUsuario: row.idUsuario, tokenHash: hashToken(rawToken), fechaExpiracion: expiresAt, ipOrigen: ip } })
      await audit('OK', 'Inicio de sesión exitoso.', session.idSesion)
      return { user: toPublicUser(updated, user), expiresAt }
    })
    if (outcome.error) throw outcome.error
    return { user: outcome.user, token: rawToken, expiresAt: outcome.expiresAt }
  }

  async logout(req: Request) {
    const token = sessionToken(req)
    if (!token) return
    await transact(this.db, async (tx) => {
      const row = await tx.sesion.findUnique({ where: { tokenHash: hashToken(token) } })
      if (!row?.activa) return
      await tx.sesion.update({ where: { idSesion: row.idSesion }, data: { activa: false, fechaCierre: new Date() } })
      await writeAudit(tx, { actorId: row.idUsuario, module: 'SEGURIDAD', action: 'LOGOUT', sessionId: row.idSesion, entity: 'Sesion', entityId: row.idSesion, ip: getRequestIp(req), detail: 'Cierre de sesión.' })
    })
  }

  async register(input: Identity & PasswordInput, ip: string) {
    validatePassword(input, await readSecurityPolicy(this.db))
    await this.createAccount(input, await hashPassword(input.password), 'VERIFICAR_EMAIL', ip)
  }

  async invite(input: Identity, actor: Actor) {
    await this.createAccount(input, await hashPassword(generateToken()), 'INVITAR_USUARIO', actor.ip, actor.id)
  }

  private async createAccount(input: Identity, passwordHash: string, kind: TipoTokenUsuario, ip: string, actorId?: bigint) {
    const token = generateToken()
    const user = await transact(this.db, async (tx) => {
      await ensureUniqueIdentity(tx, input)
      const row = await tx.usuario.create({ data: { nombre: input.name, email: input.email, nombreUsuario: input.username, passwordHash, estado: 'ACTIVO' } })
      await createEmailToken(tx, row.idUsuario, kind, token)
      await writeAudit(tx, {
        actorId: actorId ?? row.idUsuario, module: 'SEGURIDAD', action: actorId ? 'INVITAR_USUARIO' : 'REGISTRAR_USUARIO',
        entity: 'Usuario', entityId: row.idUsuario, detail: `${row.nombreUsuario}. Correo pendiente de verificación.`, ip,
      })
      return row
    })
    await this.sendToken(user, kind, token, ip)
  }

  async requestEmail(email: string, kind: PublicTokenKind, ip: string) {
    const floor = delay(350)
    const action = kind === 'VERIFICAR_EMAIL' ? 'SOLICITAR_VERIFICACION' : 'SOLICITAR_RESTABLECIMIENTO'
    const delivery = await transact(this.db, async (tx) => {
      const row = await tx.usuario.findUnique({ where: { email } })
      const eligible = row && row.estado !== 'INACTIVO' && (kind === 'RESTABLECER_PASSWORD'
        ? Boolean(row.emailVerificadoEn)
        : !row.emailVerificadoEn && !await hasInvitation(tx, row.idUsuario))
      const recent = eligible && await tx.tokenUsuario.findFirst({
        where: { idUsuario: row.idUsuario, tipo: kind, creadoEn: { gt: new Date(Date.now() - 60_000) } },
        select: { idToken: true },
      })
      if (!eligible || recent) {
        await writeAudit(tx, { module:'SEGURIDAD', action, entity:'Usuario', entityId:row?.idUsuario, ip,
          result:'RECHAZADO', detail:recent?'Solicitud reciente.':'Cuenta no habilitada para este trámite.' })
        return { status: !row ? 'missing' : recent ? 'recent' : 'ineligible' } as const
      }
      await tx.tokenUsuario.updateMany({where:{idUsuario:row.idUsuario,tipo:kind,usadoEn:null},data:{usadoEn:new Date()}})
      const token = await createEmailToken(tx, row.idUsuario, kind)
      await writeAudit(tx, { module: 'SEGURIDAD', action, entity: 'Usuario', entityId: row.idUsuario, ip })
      return { status: 'requested', row, token } as const
    })
    // El tiempo de respuesta público es independiente de la latencia del servidor SMTP.
    if (delivery.status === 'requested') void this.sendToken(delivery.row, kind, delivery.token, ip, false)
      .catch(() => console.error('No se pudo registrar la incidencia de correo.'))
    await floor
    return delivery.status
  }

  async sendToken(user: Usuario, kind: TipoTokenUsuario, token: string, ip: string, reportError = true) {
    try {
      await this.mailer({ email: user.email, name: user.nombre, kind, token })
    } catch (error) {
      await transact(this.db, async tx => {
        await tx.tokenUsuario.updateMany({ where: { tokenHash: hashToken(token), usadoEn: null }, data: { usadoEn: new Date() } })
        await writeAudit(tx, {
          actorId: auditContext.getStore()?.actorId, module: 'SEGURIDAD', action: 'ENVIAR_CORREO', entity: 'Usuario',
          entityId: user.idUsuario, result: 'ERROR', detail: `Falló el envío del correo de ${kind}.`, ip,
        })
      })
      console.error('No se pudo entregar correo de cuenta.', error instanceof Error ? error.name : 'Error')
      if (reportError) throw new HttpError(503, 'El correo no pudo enviarse. Podés volver a solicitarlo.', 'CORREO_NO_ENVIADO')
    }
  }

  async verifyEmail(token: string, ip: string) {
    await transact(this.db, async (tx) => {
      const record = await consumeEmailToken(tx, token, 'VERIFICAR_EMAIL')
      await tx.usuario.update({ where: { idUsuario: record.idUsuario }, data: { emailVerificadoEn: new Date() } })
      await writeAudit(tx, { actorId: record.idUsuario, module: 'SEGURIDAD', action: 'VERIFICAR_EMAIL', entity: 'Usuario', entityId: record.idUsuario, ip })
    })
  }

  async setPasswordFromLink(token: string, input: PasswordInput, kind: PasswordTokenKind, ip: string) {
    validatePassword(input, await readSecurityPolicy(this.db))
    const passwordHash = await hashPassword(input.password)
    const now = new Date()
    await transact(this.db, async (tx) => {
      const record = await consumeEmailToken(tx, token, kind)
      await tx.usuario.update({ where: { idUsuario: record.idUsuario }, data: {
        passwordHash, claveTemporal: false, emailVerificadoEn: record.usuario.emailVerificadoEn ?? now, estado: 'ACTIVO', intentosFallidos: 0, bloqueadoHasta: null,
      } })
      await tx.tokenUsuario.updateMany({ where: { idUsuario: record.idUsuario, usadoEn: null }, data: { usadoEn: now } })
      await closeUserSessions(tx, record.idUsuario, now)
      await writeAudit(tx, { actorId: record.idUsuario, module: 'SEGURIDAD',
        action: kind === 'INVITAR_USUARIO' ? 'ACEPTAR_INVITACION' : kind === 'RESTABLECER_PASSWORD_ADMIN' ? 'CONFIRMAR_RESTABLECIMIENTO_ADMIN' : 'RESTABLECER_PASSWORD',
        entity: 'Usuario', entityId: record.idUsuario, ip })
    })
  }

  async checkPassword(actor: Actor, password: string) {
    const row = await this.db.usuario.findUniqueOrThrow({ where: { idUsuario: actor.id } })
    if (!await verifyPassword(password, row.passwordHash)) {
      await writeAudit(this.db, {
        actorId: actor.id, module: 'SEGURIDAD', action: 'COMPROBAR_PASSWORD', entity: 'Usuario', entityId: actor.id,
        result: 'RECHAZADO', detail: 'La contraseña actual no coincide.', ip: actor.ip,
      })
      throw new HttpError(403, 'La contraseña actual no coincide.', 'PASSWORD_INVALIDA')
    }
    return row
  }

  async changePassword(actor: Actor, currentPassword: string, input: PasswordInput) {
    const user = await this.checkPassword(actor, currentPassword)
    if (user.claveTemporal && input.password === currentPassword) throw new HttpError(400, 'Elegí una contraseña distinta de la temporal.')
    validatePassword(input, await readSecurityPolicy(this.db))
    const passwordHash = await hashPassword(input.password)
    const now = new Date()
    await transact(this.db, async (tx) => {
      const updated = await tx.usuario.updateMany({ where: { idUsuario: actor.id, passwordHash: user.passwordHash }, data: { passwordHash, claveTemporal: false } })
      if (!updated.count) throw new HttpError(409, 'Las credenciales cambiaron. Volvé a iniciar sesión.')
      await tx.tokenUsuario.updateMany({ where: { idUsuario: actor.id, usadoEn: null }, data: { usadoEn: now } })
      await closeUserSessions(tx, actor.id, now)
      await writeAudit(tx, { actorId: actor.id, module: 'SEGURIDAD', action: 'CAMBIAR_PASSWORD', entity: 'Usuario', entityId: actor.id, ip: actor.ip })
    })
  }
}

function userRuntime(user: ReturnType<typeof toDomainUser>) {
  return { estado: user.status, intentosFallidos: user.failedAttempts, bloqueadoHasta: user.lockedUntil, ultimoAcceso: user.lastAccessAt }
}

export async function createEmailToken(tx: Prisma.TransactionClient, idUsuario: bigint, tipo: TipoTokenUsuario, token = generateToken()) {
  await tx.tokenUsuario.create({ data: { idUsuario, tipo, tokenHash: hashToken(token), expiraEn: new Date(Date.now() + tokenValidityMinutes[tipo] * 60_000) } })
  return token
}

export async function hasInvitation(tx: Prisma.TransactionClient, idUsuario: bigint) {
  const invitation = await tx.tokenUsuario.findFirst({ where: { idUsuario, tipo: 'INVITAR_USUARIO' }, select: { idToken: true } })
  if (!invitation) return false
  const accepted = await tx.eventoAuditoria.findFirst({ where: { idUsuario, accion: 'ACEPTAR_INVITACION', resultado: 'OK' }, select: { idEvento: true } })
  return !accepted
}

export async function ensureUniqueIdentity(tx: Prisma.TransactionClient, identity: Identity, excludedId?: bigint) {
  const { email, username } = identity
  const existing = await tx.usuario.findMany({
    where: { idUsuario: { not: excludedId }, OR: [{ email }, { nombreUsuario: username }] },
    select: { email: true, nombreUsuario: true },
  })
  if (existing.some((user) => user.email === email)) throw new HttpError(409, 'Ya existe una cuenta con ese correo.', 'EMAIL_DUPLICADO')
  if (existing.some((user) => user.nombreUsuario === username)) throw new HttpError(409, 'El nombre de usuario ya está en uso.', 'USUARIO_DUPLICADO')
}

async function consumeEmailToken(tx: Prisma.TransactionClient, token: string, type: TipoTokenUsuario) {
  const now = new Date()
  const record = await tx.tokenUsuario.findUnique({ where: { tokenHash: hashToken(token) }, include: { usuario: true } })
  if (!record || record.tipo !== type || record.usadoEn || record.expiraEn <= now || record.usuario.estado === 'INACTIVO') throw invalidToken(type)
  // Marcar el enlace y los anteriores en la misma transacción evita aceptar reintentos simultáneos.
  const result = await tx.tokenUsuario.updateMany({ where: { idToken: record.idToken, usadoEn: null }, data: { usadoEn: now } })
  if (!result.count) throw invalidToken(type)
  await tx.tokenUsuario.updateMany({ where: { idUsuario: record.idUsuario, tipo: type, usadoEn: null }, data: { usadoEn: now } })
  return record
}
