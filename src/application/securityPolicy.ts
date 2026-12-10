export type SecurityPolicy = {
  minPasswordLength: number
  maxFailedAttempts: number
  lockMinutes: number
  sessionHours: number
}

export const defaultSecurityPolicy: SecurityPolicy = {
  minPasswordLength: 3,
  maxFailedAttempts: 5,
  lockMinutes: 15,
  sessionHours: 8,
}

export function normalizeSecurityPolicy(policy: Partial<SecurityPolicy>): SecurityPolicy {
  return {
    minPasswordLength: ensurePositiveInteger(policy.minPasswordLength, defaultSecurityPolicy.minPasswordLength),
    maxFailedAttempts: ensurePositiveInteger(policy.maxFailedAttempts, defaultSecurityPolicy.maxFailedAttempts),
    lockMinutes: ensurePositiveInteger(policy.lockMinutes, defaultSecurityPolicy.lockMinutes),
    sessionHours: ensurePositiveInteger(policy.sessionHours, defaultSecurityPolicy.sessionHours),
  }
}

function ensurePositiveInteger(value: number | undefined, fallback: number) {
  if (!Number.isFinite(value) || value === undefined) return fallback
  return Math.max(1, Math.trunc(value))
}
