import nodemailer from 'nodemailer'
import type { TipoTokenUsuario } from '@prisma/client'

export const tokenValidityMinutes = {
  VERIFICAR_EMAIL: 24 * 60,
  INVITAR_USUARIO: 24 * 60,
  RESTABLECER_PASSWORD: 30,
  RESTABLECER_PASSWORD_ADMIN: 30,
} satisfies Record<TipoTokenUsuario, number>

type AccountMessage = { email: string; name: string; kind: TipoTokenUsuario; token: string }
export type AccountMailer = (message: AccountMessage) => Promise<void>

const templates = {
  INVITAR_USUARIO: {
    query: 'accept-invitation', subject: 'Te invitaron a formar parte de SIG-Churrinhos', action: 'Aceptar invitación',
    introduction: 'Un administrador te invitó a utilizar SIG-Churrinhos, el sistema de gestión de producción y comercialización de churrinhos.',
    instruction: 'Completá la configuración de tu cuenta y elegí tu contraseña con el siguiente enlace.',
  },
  VERIFICAR_EMAIL: {
    query: 'verify-email', subject: 'Verificá tu correo en SIG-Churrinhos', action: 'Verificar correo',
    introduction: 'Recibimos una solicitud para verificar esta dirección de correo.',
    instruction: 'Confirmá la dirección con el siguiente enlace.',
  },
  RESTABLECER_PASSWORD: {
    query: 'reset-password', subject: 'Recuperá tu contraseña en SIG-Churrinhos', action: 'Recuperar contraseña',
    introduction: 'Recibimos una solicitud para recuperar la contraseña de tu cuenta.',
    instruction: 'Elegí una contraseña nueva con el siguiente enlace.',
  },
  RESTABLECER_PASSWORD_ADMIN: {
    query: 'reset-admin-password', subject: 'Restablecimiento administrativo en SIG-Churrinhos', action: 'Establecer contraseña nueva',
    introduction: 'Un administrador restableció las credenciales de tu cuenta y cerró tus sesiones anteriores.',
    instruction: 'Elegí una contraseña nueva con el siguiente enlace.',
  },
} satisfies Record<TipoTokenUsuario, { query: string; subject: string; action: string; introduction: string; instruction: string }>

function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export function renderAccountMail(appUrl: string, { name, kind, token }: AccountMessage) {
  const template = templates[kind]
  const link = new URL(appUrl)
  for (const { query } of Object.values(templates)) link.searchParams.delete(query)
  link.searchParams.set(template.query, token)
  const minutes = tokenValidityMinutes[kind]
  const validity = minutes >= 60 ? `${minutes / 60} horas` : `${minutes} minutos`
  const greeting = `Hola, ${name}.`
  const expiration = `El enlace vence en ${validity} y se puede usar una sola vez.`
  const ignore = kind === 'INVITAR_USUARIO' ? 'Si no esperabas esta invitación, podés ignorar este mensaje.' : 'Si no esperabas este correo, podés ignorar el mensaje.'
  const signature = 'Equipo de SIG-Churrinhos'
  return {
    subject: template.subject,
    text: `${greeting}\n\n${template.introduction}\n${template.instruction}\n\n${template.action}: ${link}\n\n${expiration}\n${ignore}\n\n${signature}`,
    html: `<html lang="es-AR"><body style="font:16px system-ui,sans-serif;color:#0f172a;background:#f1f5f9;padding:24px">
      <main style="max-width:560px;margin:auto;padding:24px;background:#fff;border-radius:12px">
        <h1 style="font-size:22px">SIG-Churrinhos</h1><p>${escapeHtml(greeting)}</p>
        <p>${template.introduction}</p><p>${template.instruction}</p>
        <p><a href="${escapeHtml(link.toString())}" style="display:inline-block;padding:12px 18px;background:#155e75;color:#fff;border-radius:6px;text-decoration:none">${template.action}</a></p>
        <p>${expiration} ${ignore}</p><p>${signature}</p>
      </main></body></html>`,
  }
}

// El transporte SMTP usa la misma configuración de entorno en desarrollo y producción.
export function createAccountMailer(options: { appUrl: string; smtpUrl?: string; from?: string }): AccountMailer {
  const transporter = options.smtpUrl ? nodemailer.createTransport(options.smtpUrl) : undefined
  return async (message) => {
    if (!transporter || !options.from) throw new Error('Configurá SMTP_URL y MAIL_FROM para enviar correo.')
    await transporter.sendMail({ from: options.from, to: message.email, ...renderAccountMail(options.appUrl, message) })
  }
}
