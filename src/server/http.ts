import { recordFailure } from './security/audit'
import { Prisma } from '@prisma/client'
import type { ErrorRequestHandler } from 'express'
import { ZodError } from 'zod'
import { DomainError } from '../domain/errors'
import { operatingDate } from '../domain/operatingCalendar'
import { isTransactionConflict } from './prisma'

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message)
  }
}

export const apiError: ErrorRequestHandler = async (error, req, res, _next) => {
  async function respond(status: number, body: object) {
    try {
      await recordFailure(req, status)
    } catch {
      console.error('No se pudo registrar el fallo en auditoría.', res.getHeader('X-Correlation-ID'))
    }
    res.status(status).json(body)
  }
  if (error instanceof HttpError) {
    await respond(error.status, { message: error.message, code: error.code })
    return
  }
  if (error instanceof ZodError) {
    await respond(400, {
      message: 'Revisá los datos ingresados.',
      details: error.issues.map(({ path, message }) => ({ path: path.join('.'), message })),
    })
    return
  }
  if (error instanceof DomainError) {
    const status = error.code === 'PERMISO_DENEGADO' ? 403 : error.code.endsWith('INEXISTENTE') ? 404 : 409
    await respond(status, { code: error.code, message: error.message })
    return
  }
  if (
    isTransactionConflict(error) ||
    (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2003'].includes(error.code))
  ) {
    await respond(409, {
      message: 'Los datos cambiaron o existe una referencia en conflicto. Actualizá la pantalla y reintentá.',
    })
    return
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
    await respond(404, { message: 'No encontramos el registro solicitado.' })
    return
  }
  if (
    error instanceof SyntaxError ||
    (typeof error === 'object' && error !== null && 'status' in error && error.status === 413)
  ) {
    await respond(400, { message: 'La solicitud tiene un formato inválido o supera el límite permitido.' })
    return
  }
  console.error('Error de API', res.getHeader('X-Correlation-ID'))
  await respond(500, { message: 'Hubo un problema al completar la operación.' })
}

export function isoDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

export function today(at = new Date()) {
  return operatingDate(at)
}
