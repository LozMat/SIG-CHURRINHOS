import { Prisma } from '@prisma/client'
import type { ErrorRequestHandler } from 'express'
import { ZodError } from 'zod'
import { DomainError } from '../domain/errors'
import { operatingDate } from '../domain/operatingCalendar'
import { isTransactionConflict } from './prisma'

export class HttpError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string) {
    super(message)
  }
}

export const apiError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({ message: error.message, code: error.code })
    return
  }
  if (error instanceof ZodError) {
    res.status(400).json({ message: 'Revisá los datos ingresados.', details: error.issues.map(({ path, message }) => ({ path: path.join('.'), message })) })
    return
  }
  if (error instanceof DomainError) {
    const status = error.code === 'PERMISO_DENEGADO' ? 403 : error.code.endsWith('INEXISTENTE') ? 404 : 409
    res.status(status).json({ code: error.code, message: error.message })
    return
  }
  if (isTransactionConflict(error) || (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2003'].includes(error.code))) {
    res.status(409).json({ message: 'Los datos cambiaron o existe una referencia en conflicto. Actualizá la pantalla y reintentá.' })
    return
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
    res.status(404).json({ message: 'No encontramos el registro solicitado.' })
    return
  }
  if (error instanceof SyntaxError || (typeof error === 'object' && error !== null && 'status' in error && error.status === 413)) {
    res.status(400).json({ message: 'La solicitud tiene un formato inválido o supera el límite permitido.' })
    return
  }
  console.error('Error de API', error instanceof Error ? error.message : String(error))
  res.status(500).json({ message: 'Hubo un problema al completar la operación.' })
}

export function isoDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

export function today(at = new Date()) {
  return operatingDate(at)
}
