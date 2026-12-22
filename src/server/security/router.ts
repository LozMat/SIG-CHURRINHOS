import { selectionDetail } from './auditItems'
import { dashboardAccess } from '../../domain/dashboard'
import { activityViews, type ActivityModule } from '../../domain/activity'
import { moduleCatalog } from '../../config/modules'
import { reportPermissions, type ReportKind } from '../../domain/reports'
import { operatingTime } from '../../domain/operatingCalendar'
import { Router, type RequestHandler } from 'express'
import { z } from 'zod'
import { csvRow } from '../csv'
import { HttpError, today } from '../http'
import { getSecurityView, identitySchema, emailSchema, listAuditEvents, listSessions, runSecurityAction, securityActionPermission, securityActionSchema } from './admin'
import { readAudit, writeAudit } from './audit'
import { getRequestIp, sessionCookie, type PasswordTokenKind, type PrismaSecurityService } from './auth'

const password = z.string().min(1).max(128)
const credentials = z.object({ identifier: z.string().trim().toLowerCase().min(1).max(150), password })
const newPassword = z.object({ password, passwordConfirmation: password })
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
const mailAddress = z.object({ email: emailSchema })
const currentPassword = z.object({ currentPassword: password })
const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(10_000).default(1), size: z.coerce.number().int().min(1).max(250).default(100) })
const auditFilters = z.object({
  eventId: z.coerce.number().int().positive().optional(),
  upperId: z.coerce.number().int().nonnegative().optional(),
  correlationId: z.uuid().optional(),
  text: z.string().trim().min(1).max(150).optional(),
  sessionId: z.coerce.number().int().positive().optional(),
  userId: z.coerce.number().int().nonnegative().optional(),
  module: z.string().trim().min(1).max(50).optional(),
  action: z.string().trim().min(1).max(100).optional(),
  entity: z.string().trim().min(1).max(80).optional(),
  entityId: z.coerce.number().int().positive().optional(),
  result: z.enum(['OK', 'RECHAZADO', 'ERROR']).optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  until: z.iso.datetime({ offset: true }).optional(),
})

// Los campos de búsqueda admiten texto libre. Solo se conservan códigos de catálogo.
function auditCode(value?: string) {
  return value && /^[A-Za-z_]{1,45}$/.test(value) ? value : undefined
}

function auditWhere(query: z.infer<typeof auditFilters>) {
  const from = query.from ? new Date(query.from) : undefined
  const until = query.until ? new Date(query.until) : undefined
  if (from && until && from >= until) throw new HttpError(400, 'La fecha inicial debe ser anterior a la final.')
  return {
    idEvento: { equals: query.eventId, lte: query.upperId },
    idSesion: query.sessionId,
    correlacion: query.correlationId,
    detalle: query.text ? { contains: query.text, mode: 'insensitive' as const } : undefined,
    idUsuario: query.userId === undefined ? undefined : query.userId === 0 ? null : BigInt(query.userId),
    modulo: query.module, accion: query.action, resultado: query.result,
    entidadAfectada: query.entity, idEntidadAfectada: query.entityId === undefined ? undefined : BigInt(query.entityId),
    fechaHora: { gte: from, lt: until },
  }
}

export function createSecurityRouter(service: PrismaSecurityService, appUrl: string, { recoveryHints = false } = {}) {
  const router = Router()
  const cookie = { httpOnly: true, sameSite: 'strict', secure: new URL(appUrl).protocol === 'https:', path: '/' } as const
  const loginLimit = rateLimit(30, 15 * 60_000)
  const emailLimit = rateLimit(12, 15 * 60_000)
  const passwordLimit = rateLimit(20, 15 * 60_000)

  router.post('/activity', async (req, res) => {
    const input = z.discriminatedUnion('action', [
      z.strictObject({
        action: z.literal('indicator'), section: z.enum(['stock', 'production', 'accounting']),
        source: z.enum(['manual', 'filters']),
      }),
      z.strictObject({
        action: z.literal('detail'), entity: z.enum(['Receta', 'Produccion', 'Inventario', 'OperacionContable']),
        id: z.number().int().positive().safe(),
      }),
      z.strictObject({ action: z.literal('view'), module: z.enum(Object.keys(activityViews) as ActivityModule[]), view: z.string().max(40) }),
      z.strictObject({ action: z.literal('list'), entity: z.enum(['Catalogo','MovimientosStock','Recetas','Lotes','Accesos','Roles','Permisos','Usuarios','Operaciones']),
        searched: z.boolean(), filters: z.strictObject({
          estado: z.string().regex(/^[A-Za-z_]{0,24}$/).optional(), movimiento: z.string().regex(/^[A-Z_]{0,30}$/).optional(),
          operacion: z.enum(['','VENTA','COMPRA','INGRESO','EGRESO']).optional(),
          desde: z.union([z.literal(''), z.iso.date()]).optional(), hasta: z.union([z.literal(''), z.iso.date()]).optional(),
          alertas: z.boolean().optional(), merma: z.boolean().optional(), versionesAnteriores: z.boolean().optional(),
          unidad: z.string().max(10).optional(), importe: z.string().regex(/^[0-9.]{0,20}$/).optional(),
          cantidad: z.string().regex(/^[0-9.]{0,20}$/).optional(), numero: z.string().regex(/^\d{0,16}$/).optional(),
        }) }),
      z.strictObject({ action: z.literal('search'), entity: z.enum(['clients', 'products', 'materials', 'local', 'panelItems', 'panelProducts', 'panelMaterials', 'panelCustomers', 'panelPresentations']), id: z.number().int().nonnegative().safe().optional() }),
    ]).parse(req.body)
    if (input.action === 'view') {
      if (!(activityViews[input.module] as readonly string[]).includes(input.view)) throw new HttpError(400, 'Vista desconocida.')
      const permissions = moduleCatalog.find(row => row.id === input.module)?.permissions ?? []
      const actor = await service.requireActor(req, ...permissions)
      await readAudit(service.db, actor, input.module === 'dashboard' ? 'PANEL' : input.module.toUpperCase(), 'Vista', 'ABRIR_VISTA', undefined, input.view)
    } else if (input.action === 'indicator') {
      const actor = await service.requireActor(req)
      const access = dashboardAccess(code => actor.user.effectivePermissions.includes(code))
      const allowed = input.section === 'stock' ? access.inventory : access[input.section]
      if (!allowed) throw new HttpError(403, 'Sin acceso a estos indicadores.')
      const module = { accounting: 'CONTABILIDAD', production: 'PRODUCCION', stock: 'STOCK' }[input.section]
      await readAudit(service.db, actor, module, 'Panel', 'DESPLEGAR_INDICADORES', undefined,
        input.source === 'manual' ? 'Apertura manual' : 'Apertura al aplicar filtros')
    } else if (input.action === 'detail') {
      const module = { Receta: 'produccion', Produccion: 'produccion', Inventario: 'stock', OperacionContable: 'contabilidad' }[input.entity]
      const permissions = moduleCatalog.find(row => row.id === module)?.permissions ?? []
      const actor = await service.requireActor(req, ...permissions)
      await readAudit(service.db, actor, module.toUpperCase(), input.entity, 'VER_DETALLE', input.id)
    } else if (input.action === 'list') {
      const module = {Catalogo:'STOCK', MovimientosStock:'STOCK', Lotes:'PRODUCCION', Recetas:'PRODUCCION', Operaciones:'CONTABILIDAD',
        Accesos:'SEGURIDAD',Roles:'SEGURIDAD',Permisos:'SEGURIDAD',Usuarios:'SEGURIDAD'}[input.entity]
      const permissions = moduleCatalog.find(row => row.id === module.toLowerCase())?.permissions ?? []
      const actor = await service.requireActor(req, ...permissions)
      await readAudit(service.db, actor, module, input.entity, 'FILTRAR_LISTADO', undefined,
        JSON.stringify({...input.filters, busqueda:input.searched}))
    } else {
      const actor = await service.requireActor(req)
      await readAudit(service.db, actor, 'BUSQUEDAS', input.entity, input.id === undefined ? 'BUSCAR' : 'SELECCIONAR_RESULTADO', input.id,
        await selectionDetail(service.db, input.entity, input.id))
    }
    res.status(204).end()
  })

  router.post('/reports/prepare', async (req, res) => {
    const { kind, format, receipt } = z.strictObject({
      receipt: z.boolean().optional(),
      kind: z.enum(Object.keys(reportPermissions) as ReportKind[]),
      format: z.enum(['CSV', 'PDF']),
    }).parse(req.body)
    const actor = await service.requireActor(req, ...reportPermissions[kind])
    const preparation = await readAudit(service.db, actor, 'INFORMES', kind, 'PREPARAR_' + format)
    if (receipt) { res.json({ preparationId: preparation.idEvento.toString() }); return }
    res.status(204).end()
  })

  router.post('/reports/result', async (req, res) => {
    const { kind, format, result, preparationId } = z.strictObject({ preparationId: z.string().regex(/^[1-9]\d{0,17}$/), kind: z.enum(Object.keys(reportPermissions) as ReportKind[]),
      format: z.enum(['PDF', 'CSV']), result: z.enum(['OK', 'ERROR']) }).parse(req.body)
    const actor = await service.requireActor(req, ...reportPermissions[kind])
    const prepared = await service.db.eventoAuditoria.findFirst({
      where: { idEvento: BigInt(preparationId), idSesion: actor.sessionId, idUsuario: actor.id,
        accion: 'PREPARAR_' + format, entidadAfectada: kind, modulo: 'INFORMES' },
      select: { idEvento: true },
    })
    if (!prepared) throw new HttpError(409, 'La preparación del informe no corresponde a esta sesión.')
    await writeAudit(service.db, { module: 'INFORMES', entityId: prepared.idEvento, actorId: actor.id, ip: actor.ip, entity: kind,
      action: 'EXPORTAR_' + format, result, detail: result === 'ERROR' ? 'Error de generación informado por el navegador.' :
        format === 'PDF' ? 'Reporte entregado al diálogo de impresión.' : 'Descarga solicitada por el navegador.' })
    res.status(204).end()
  })

  router.post('/auth/login', loginLimit, async (req, res) => {
    const input = credentials.parse(req.body)
    const { user, token: sessionToken, expiresAt } = await service.login(input.identifier, input.password, getRequestIp(req))
    res.cookie(sessionCookie, sessionToken, { ...cookie, expires: expiresAt }).json({ user })
  })
  router.get('/auth/session', async (req, res) => {
    res.json({ user: (await service.getActor(req))?.user ?? null })
  })
  router.post('/auth/logout', async (req, res) => {
    await service.logout(req)
    res.clearCookie(sessionCookie, cookie).status(204).end()
  })
  router.post('/auth/register', emailLimit, async (req, res) => {
    const input = identitySchema.extend(newPassword.shape).parse(req.body)
    await service.register(input, getRequestIp(req))
    res.status(201).json({ message: 'Te enviamos un enlace para verificar tu correo.' })
  })
  router.post('/auth/resend-verification', emailLimit, async (req, res) => {
    await service.requestEmail(mailAddress.parse(req.body).email, 'VERIFICAR_EMAIL', getRequestIp(req))
    res.json({ message: 'Si hay una cuenta pendiente, recibirás un correo de verificación.' })
  })
  router.post('/auth/verify-email', emailLimit, async (req, res) => {
    await service.verifyEmail(z.object({ token }).parse(req.body).token, getRequestIp(req))
    res.json({ message: 'Correo verificado. Ya podés iniciar sesión.' })
  })
  router.post('/auth/forgot-password', emailLimit, async (req, res) => {
    const { email } = mailAddress.parse(req.body)
    const status = await service.requestEmail(email, 'RESTABLECER_PASSWORD', getRequestIp(req))
    if (!recoveryHints) {
      res.json({ message: 'Si la cuenta está habilitada, vas a recibir un enlace. Si todavía no tenés cuenta, registrate primero.' })
      return
    }
    const responses = {
      missing: { message: 'Ese correo no está registrado. Revisá la dirección o registrate primero.', offerRegistration: true },
      ineligible: { message: 'Esta cuenta no puede recuperar la contraseña por correo. Consultá con Administración.' },
      recent: { message: 'Ya solicitaste un enlace hace menos de un minuto. Revisá tu correo o esperá un minuto para volver a intentarlo.' },
      requested: { message: 'Solicitaste un enlace de recuperación. Revisá tu correo y la carpeta de spam.' },
    }
    res.json(responses[status])
  })
  const passwordLinks: { path: string; kind: PasswordTokenKind; message: string }[] = [
    { path: 'reset-password', kind: 'RESTABLECER_PASSWORD', message: 'Contraseña actualizada. Volvé a iniciar sesión.' },
    { path: 'reset-admin-password', kind: 'RESTABLECER_PASSWORD_ADMIN', message: 'Credenciales restablecidas. Volvé a iniciar sesión.' },
    { path: 'accept-invitation', kind: 'INVITAR_USUARIO', message: 'Invitación aceptada. Ya podés iniciar sesión.' },
  ]
  for (const { path, kind, message } of passwordLinks) {
    router.post(`/auth/${path}`, passwordLimit, async (req, res) => {
      const input = newPassword.extend({ token }).parse(req.body)
      await service.setPasswordFromLink(input.token, input, kind, getRequestIp(req))
      res.clearCookie(sessionCookie, cookie).json({ message })
    })
  }
  router.post('/auth/check-password', passwordLimit, async (req, res) => {
    const actor = await service.requireActor(req)
    await service.checkPassword(actor, currentPassword.parse(req.body).currentPassword)
    await readAudit(service.db, actor, 'SEGURIDAD', 'Usuario', 'COMPROBAR_PASSWORD', actor.id)
    res.json({ valid: true })
  })
  router.post('/auth/change-password', passwordLimit, async (req, res) => {
    const actor = await service.requireActor(req)
    const input = newPassword.extend(currentPassword.shape).parse(req.body)
    await service.changePassword(actor, input.currentPassword, input)
    res.clearCookie(sessionCookie, cookie).json({ message: 'Contraseña actualizada. Volvé a iniciar sesión.' })
  })

  router.get('/security', async (req, res) => {
    const actor = await service.requireActor(req, 'SEG_USUARIOS_VER', 'SEG_USUARIOS_GESTIONAR', 'SEG_ROLES_GESTIONAR', 'SEG_AUDITORIA_VER')
    const data = await getSecurityView(service, actor)
    await readAudit(service.db, actor, 'SEGURIDAD', 'Seguridad', 'CONSULTAR_SEGURIDAD')
    res.json(data)
  })
  router.post('/security/actions', async (req, res) => {
    const input = securityActionSchema.parse(req.body)
    const actor = await service.requireActor(req)
    try {
      const result = await runSecurityAction(service, actor, input)
      if (result) {
        res.json(result)
        return
      }
    } catch (error) {
      if (error instanceof HttpError && error.status < 500) {
        const assignment = 'permissionCode' in input ? input : null
        const accessUserId = 'userId' in input ? input.userId : undefined
        await writeAudit(service.db, {
          actorId: actor.id, module: 'SEGURIDAD', action: `RECHAZAR_${input.action.toUpperCase()}`,
          entity: accessUserId === undefined ? 'Seguridad' : 'Usuario', entityId: accessUserId,
          detail: [securityActionPermission[input.action], assignment?.permissionCode, error.message].filter(Boolean).join(' · '),
          result: 'RECHAZADO', ip: actor.ip,
        })
      }
      throw error
    }
    res.status(204).end()
  })
  router.get('/security/sessions', async (req, res) => {
    const actor = await service.requireActor(req, 'SEG_USUARIOS_GESTIONAR', 'SEG_AUDITORIA_VER')
    const { page, size } = pageSchema.parse(req.query)
    const sessions = await listSessions(service, (page - 1) * size, size)
    await readAudit(service.db,actor,'SEGURIDAD','Sesion','CONSULTAR_SESIONES')
    res.json({ page, size, sessions })
  })
  router.get('/security/audit', async (req, res) => {
    const actor = await service.requireActor(req, 'SEG_AUDITORIA_VER')
    const query = pageSchema.extend(auditFilters.shape).parse(req.query)
    const { page, size } = query
    // La lectura también deja un evento. El tope fija el universo durante la paginación.
    const upperId = query.upperId ?? Number((await service.db.eventoAuditoria.aggregate({_max:{idEvento:true}}))._max.idEvento ?? 0)
    const events = await listAuditEvents(service, (page - 1) * size, size + 1, auditWhere({...query,upperId}))
    await readAudit(service.db, actor, 'SEGURIDAD', 'EventoAuditoria', 'CONSULTAR_AUDITORIA', query.eventId, JSON.stringify({
      pagina: page, hastaEvento: upperId, usuario: query.userId, sesion: query.sessionId,
      desde: query.from, hasta: query.until, resultado: query.result, entidadId: query.entityId,
      modulo: auditCode(query.module), accion: auditCode(query.action), entidad: auditCode(query.entity),
      busqueda: !!query.text,
      correlacion: query.correlationId,
    }))
    res.json({ page, size, upperId, more:events.length>size, auditEvents:events.slice(0,size) })
  })
  router.get('/security/audit/:eventId/changes', async (req,res)=>{
    const actor=await service.requireActor(req,'SEG_AUDITORIA_VER')
    const id=z.coerce.number().int().positive().parse(req.params.eventId)
    const event=await service.db.eventoAuditoria.findUniqueOrThrow({where:{idEvento:id}})
    const changes=await service.db.cambioAuditoria.findMany({where:{correlacion:event.correlacion},orderBy:{id:'asc'},
      select:{tabla:true,antes:true,despues:true}})
    await readAudit(service.db,actor,'SEGURIDAD','EventoAuditoria','CONSULTAR_CAMBIOS',id)
    res.json(changes)
  })
  router.get('/security/audit/export', async (req, res) => {
    const actor = await service.requireActor(req, 'SEG_AUDITORIA_VER')
    const filters = auditFilters.parse(req.query)
    const events = await listAuditEvents(service, 0, null, auditWhere(filters))
    const lines = [
      csvRow(['Exportado · Hora de Rosario', operatingTime.format(new Date())]),
      csvRow(['Filtros', JSON.stringify(filters)]),
      csvRow(['ID', 'Correlación', 'Fecha · Rosario', 'Usuario', 'Módulo', 'Acción', 'Entidad', 'Registro afectado', 'Resultado', 'Detalle', 'IP', 'Sesión', 'Vista']),
      ...events.map((event) => csvRow([
        event.id, event.correlationId, operatingTime.format(event.occurredAt), event.userUsername, event.module, event.action, event.affectedEntity,
        event.affectedEntityId, event.result, event.detail, event.ipAddress, event.sessionId, event.view,
      ])),
    ]
    await readAudit(service.db, actor,'SEGURIDAD','EventoAuditoria','EXPORTAR_AUDITORIA',undefined,events.length+' registros')
    res.attachment(`auditoria-${today()}.csv`).type('text/csv').send('\uFEFF' + lines.join('\r\n'))
  })
  return router
}

// Limita los intentos de contraseña y las solicitudes públicas de correo por IP.
function rateLimit(max: number, windowMs: number): RequestHandler {
  const attempts = new Map<string, { count: number; expiresAt: number }>()
  let purgeAt = 0
  return (req, res, next) => {
    const now = Date.now()
    if (now >= purgeAt) {
      for (const [key, entry] of attempts) if (now >= entry.expiresAt) attempts.delete(key)
      purgeAt = now + windowMs
    }
    const ip = getRequestIp(req)
    const entry = attempts.get(ip)
    if (entry && now < entry.expiresAt) {
      if (entry.count >= max) {
        res.set('Retry-After', String(Math.ceil((entry.expiresAt - now) / 1_000)))
        throw new HttpError(429, 'Demasiados intentos. Esperá unos minutos y volvé a probar.')
      }
      entry.count += 1
    } else {
      if (attempts.size >= 10_000 && !entry) throw new HttpError(429, 'Demasiados intentos. Volvé a probar en unos minutos.')
      attempts.set(ip, { count: 1, expiresAt: now + windowMs })
    }
    next()
  }
}
