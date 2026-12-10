import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import type { SecurityPolicy } from '../../application/securityPolicy'

export const DEFAULT_DATABASE_SECURITY_POLICY: SecurityPolicy = {
  minPasswordLength: 12,
  maxFailedAttempts: 5,
  lockMinutes: 15,
  sessionHours: 8,
}

const keyLength = 64
const scryptOptions = { N: 32_768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
const dummySalt = Buffer.alloc(16)
const dummyKey = Buffer.alloc(keyLength)

function deriveKey(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, keyLength, scryptOptions, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
}

// Cada contraseña tiene una sal única. Una cuenta inexistente usa el mismo costo de cálculo.
export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const key = await deriveKey(password, salt)
  return `scrypt:${salt.toString('hex')}:${key.toString('hex')}`
}

export async function verifyPassword(password: string, encoded?: string) {
  const value = encoded?.match(/^scrypt:([a-f0-9]{32}):([a-f0-9]{128})$/)
  const salt = value ? Buffer.from(value[1], 'hex') : dummySalt
  const expected = value ? Buffer.from(value[2], 'hex') : dummyKey
  const matches = timingSafeEqual(await deriveKey(password, salt), expected)
  return Boolean(value && matches)
}

export function generateToken() {
  return randomBytes(32).toString('base64url')
}

export function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export function containsLettersAndNumbers(password: string) {
  return /\p{L}/u.test(password) && /\p{N}/u.test(password)
}
