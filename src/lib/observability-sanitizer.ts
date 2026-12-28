import { isIP } from 'node:net'

const REDACTED = '[REDACTED]'
const REDACTED_IP = '[REDACTED_IP]'
const sensitiveKeyParts = new Set([
  'email',
  'password',
  'pass',
  'passphrase',
  'passwd',
  'pwd',
  'token',
  'secret',
  'authorization',
  'cookie',
])
const sensitiveCompoundKeys = ['api_key', 'private_key', 'encryption_key', 'signing_key']
const ipKeys = new Set([
  'ip',
  'ip_addr',
  'ip_address',
  'ipaddress',
  'client_ip',
  'clientip',
  'remote_ip',
  'remoteip',
  'remote_addr',
  'remote_address',
  'source_ip',
  'sourceip',
  'peer_ip',
  'peerip',
  'origin_ip',
  'originip',
  'x_forwarded_for',
  'forwarded_for',
  'x_real_ip',
  'cf_connecting_ip',
])
const secretAssignment = /(["']?(?:pass(?:word|phrase)?|passwd|pwd|token|access[_-]?token|refresh[_-]?token|secret|api[_-]?key|authorization|cookie)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&}]+)/gi

function normalizedKey(key: string) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
}

function isSensitiveKey(key: string) {
  const normalized = normalizedKey(key)
  if (/^(input|output|prompt|completion|total)_tokens$|^token_count$/.test(normalized)) {
    return false
  }
  return normalized.split('_').some(part => sensitiveKeyParts.has(part))
    || sensitiveCompoundKeys.some(name => (
      normalized === name
      || normalized.startsWith(`${name}_`)
      || normalized.endsWith(`_${name}`)
      || normalized.includes(`_${name}_`)
    ))
}

function isIpKey(key: string) {
  return ipKeys.has(normalizedKey(key))
}

function redactIpAddresses(value: string) {
  const ipv4Redacted = value.replace(
    /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g,
    REDACTED_IP,
  )

  return ipv4Redacted.replace(
    /(^|[^\w])([0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7})(?=$|[^\w])/gi,
    (match, prefix: string, address: string) => (
      isIP(address) === 6 ? `${prefix}${REDACTED_IP}` : match
    ),
  )
}

export function sanitizeLogString(value: string): string {
  return redactIpAddresses(
    value
      .replace(/((?:https?:\/\/|\/)[^\s"'<>?#]+)[?#][^\s"'<>]*/gi, '$1?[REDACTED]')
      .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED_TOKEN]')
      .replace(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED_TOKEN]')
      .replace(/\b(?:sk|ghp|gho|github_pat|glpat|xox[baprs]|akia)[-_][A-Za-z0-9_-]{8,}\b/gi, '[REDACTED_TOKEN]')
      .replace(secretAssignment, '$1[REDACTED]')
      .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
  )
}

export function sanitizeRequestUrl(value: string): string {
  try {
    const absolute = /^[a-z][a-z\d+.-]*:\/\//i.test(value)
    const url = new URL(value, 'http://relative.invalid')
    const pathname = decodeURIComponent(url.pathname)
    const safeUrl = absolute ? `${url.protocol}//${url.host}${pathname}` : pathname
    return sanitizeLogString(safeUrl)
  } catch {
    return sanitizeLogString(value.split(/[?#]/, 1)[0])
  }
}

export function sanitizeErrorCode(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(value)) {
    return undefined
  }
  return sanitizeLogString(value) === value ? value : undefined
}

export function getSafeErrorCode(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || !('code' in value)) return undefined
  return sanitizeErrorCode(value.code)
}

function sanitizeError(error: Error): Record<string, unknown> {
  const result: Record<string, unknown> = {
    name: sanitizeLogString(error.name),
    message: sanitizeLogString(error.message),
  }
  if (error.stack) result.stack = sanitizeLogString(error.stack)
  const code = getSafeErrorCode(error)
  if (code) result.code = code
  return result
}

function sanitizeValue(value: unknown, key: string, seen: WeakSet<object>): unknown {
  if (isIpKey(key)) return undefined
  if (isSensitiveKey(key)) return REDACTED
  if (typeof value === 'string') {
    return /(?:^|_)url(?:_|$)/i.test(normalizedKey(key))
      ? sanitizeRequestUrl(value)
      : sanitizeLogString(value)
  }
  if (value === null || typeof value === 'number' || typeof value === 'boolean') return value
  if (typeof value === 'bigint') return value.toString()
  if (value instanceof Date) return value.toISOString()
  if (value instanceof Error) return sanitizeError(value)
  if (Array.isArray(value)) {
    return value.map(item => sanitizeValue(item, '', seen))
  }
  if (typeof value !== 'object') return undefined
  if (seen.has(value)) return '[Circular]'
  seen.add(value)

  const result: Record<string, unknown> = {}
  for (const [nestedKey, nestedValue] of Object.entries(value)) {
    const sanitized = sanitizeValue(nestedValue, nestedKey, seen)
    if (sanitized !== undefined) result[nestedKey] = sanitized
  }
  return result
}

export function sanitizeLogData(value: Record<string, unknown>): Record<string, unknown> {
  return sanitizeValue(value, '', new WeakSet()) as Record<string, unknown>
}
