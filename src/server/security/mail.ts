import nodemailer from 'nodemailer'
import type { TipoTokenUsuario } from '@prisma/client'

export type AccountMailer = (email: string, kind: TipoTokenUsuario, token: string) => Promise<void>

// El transporte SMTP usa la misma configuración de entorno en desarrollo y producción.
export function createAccountMailer(options: { appUrl: string; smtpUrl?: string; from?: string }): AccountMailer {
  const transporter = options.smtpUrl ? nodemailer.createTransport(options.smtpUrl) : undefined
  return async (email, kind, token) => {
    if (!transporter || !options.from) throw new Error('Configurá SMTP_URL y MAIL_FROM para enviar correo.')

    const verify = kind === 'VERIFICAR_EMAIL'
    const link = new URL(options.appUrl)
    link.searchParams.set(verify ? 'verify-email' : 'reset-password', token)
    const subject = verify ? 'Verificá tu correo en SIG Churrinhos' : 'Restablecé tu contraseña en SIG Churrinhos'
    const validity = verify ? '24 horas' : '30 minutos'
    await transporter.sendMail({
      from: options.from,
      to: email,
      subject,
      text: `${subject}\n\n${link.toString()}\n\nEl enlace vence en ${validity} y se puede usar una sola vez. Si no solicitaste esta acción, podés ignorar el mensaje.`,
    })
  }
}
