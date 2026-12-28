import { afterEach, describe, expect, test, vi } from 'vitest'
import argon2 from 'argon2'
import { db } from '@/lib/db'
import { authenticate, hashPassword, verifyPassword } from '@/lib/auth'
import { prisma } from '../setup'
import { NextRequest } from 'next/server'

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    set: vi.fn(),
    get: vi.fn(),
    delete: vi.fn(),
  })),
}))

afterEach(() => {
  vi.restoreAllMocks()
})

describe('errores críticos de autenticación', () => {
  test('propaga errores de verificación Argon2 sin registrar secretos', async () => {
    const output = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const failure = Object.assign(
      new Error('password=argon-password-sentinel email=argon-person@example.test'),
      { code: 'EARGON2' },
    )
    vi.spyOn(argon2, 'verify').mockRejectedValue(failure)

    await expect(verifyPassword('argon-password-sentinel', 'not-a-hash')).rejects.toBe(failure)
    const logged = String(output.mock.calls[0][0])
    expect(logged).toContain('"error_code":"EARGON2"')
    expect(logged).not.toContain('argon-password-sentinel')
    expect(logged).not.toContain('argon-person@example.test')
  })

  test('propaga fallos al consultar usuarios en lugar de simular credenciales inválidas', async () => {
    const failure = Object.assign(new Error('database connection unavailable'), { code: 'P2024' })
    vi.spyOn(db.user, 'count').mockRejectedValue(failure)

    await expect(
      authenticate({ email: 'missing-user@example.test', password: 'fake-password' }),
    ).rejects.toBe(failure)
  })

  test('no oculta un fallo al persistir la auditoría de login', async () => {
    const email = 'auth-audit-person@example.test'
    const password = 'AuthAudit!654321'
    const passwordHash = await hashPassword(password)
    await db.user.create({ data: { email, passwordHash } })
    const failure = Object.assign(new Error('audit database unavailable'), { code: 'P2024' })
    vi.spyOn(db.auditLog, 'create').mockRejectedValue(failure)

    await expect(authenticate({ email, password, ipAddress: '198.51.100.46' })).rejects.toBe(failure)
  })

  test('el login conserva la IP solo en AuditLog.ipAddress', async () => {
    const email = 'auth-ip-person@example.test'
    const ipAddress = '198.51.100.45'
    const passwordHash = await hashPassword('AuthTest!654321')
    const user = await db.user.create({ data: { email, passwordHash } })

    const { POST } = await import('@/app/api/auth/route')
    const response = await POST(new NextRequest('http://localhost:3000/api/auth', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': ipAddress,
        'user-agent': 'vitest fake user agent',
      },
      body: JSON.stringify({ email, password: 'AuthTest!654321' }),
    }))

    expect(response.status).toBe(200)
    const loginAudit = await prisma.auditLog.findFirst({
      where: { action: 'login', userId: user.id },
    })
    expect(loginAudit?.ipAddress).toBe(ipAddress)
    const loginEvent = await prisma.systemEvent.findFirst({
      where: { name: 'USER_LOGGED_IN', producerUserId: user.id },
    })
    expect(JSON.parse(loginEvent?.payloadJson || '{}')).not.toHaveProperty('ip')
  })
})
