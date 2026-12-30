import { afterEach, describe, expect, test, vi } from 'vitest'
import { captureError } from '@/lib/error-capture'
import { logger } from '@/lib/observability'
import { prisma } from '../setup'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('sanitización de observabilidad', () => {
  test('el logger elimina datos sensibles de mensajes, contexto y errores', () => {
    const output = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const error = Object.assign(
      new Error(
        'email=logger-person@example.test password=logger-pass-sentinel token=logger-token-sentinel https://api.example.test/users/logger-person%40example.test?auth=logger-query-sentinel',
      ),
      { code: 'P2025' },
    )
    error.stack = `Error: ${error.message}\n at 198.51.100.31 and 2001:db8::31`

    logger.error(
      'failed for logger-person@example.test',
      {
        request_id: 'corr-logger-01',
        error_code: 'P2002',
        email: 'logger-person@example.test',
        password: 'logger-password-sentinel',
        apiToken: 'logger-api-token-sentinel',
        authorization: 'Bearer logger-bearer-sentinel',
        request_url: 'https://api.example.test/users/logger-person%40example.test?token=logger-query-sentinel',
        ipAddress: '198.51.100.32',
        ip: '198.51.100.33',
        nested: { clientIp: '2001:db8::32' },
      },
      error,
    )

    const line = String(output.mock.calls[0][0])
    const entry = JSON.parse(line) as Record<string, unknown>
    const serialized = JSON.stringify(entry)
    expect(entry.request_id).toBe('corr-logger-01')
    expect(entry.error_code).toBe('P2025')
    expect(entry.request_url).toBe('https://api.example.test/users/[REDACTED_EMAIL]')
    expect(entry).not.toHaveProperty('ipAddress')
    expect(entry).not.toHaveProperty('ip')
    expect(entry.nested).toEqual({})
    for (const secret of [
      'logger-person@example.test',
      'logger-pass-sentinel',
      'logger-password-sentinel',
      'logger-token-sentinel',
      'logger-api-token-sentinel',
      'logger-bearer-sentinel',
      'logger-query-sentinel',
      '198.51.100.31',
      '198.51.100.32',
      '198.51.100.33',
      '2001:db8::31',
      '2001:db8::32',
    ]) {
      expect(serialized).not.toContain(secret)
    }
  })

  test('captureError conserva código y correlación, pero no persiste PII ni IP', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    await captureError({
      name: 'TypeError for capture-person@example.test',
      message: 'password=capture-password-sentinel token=capture-token-sentinel',
      code: 'P2002',
      stack: 'Error: capture-person@example.test at 203.0.113.42',
      statusCode: 500,
      requestUrl: 'https://app.example.test/api/errors?email=capture-person@example.test&token=capture-query-sentinel',
      requestMethod: 'POST',
      requestId: 'corr-capture-01',
      userAgent: 'capture-person@example.test agent',
      ipAddress: '203.0.113.43',
      metadata: {
        correlation_id: 'corr-capture-01',
        email: 'capture-person@example.test',
        password: 'capture-metadata-password',
        token: 'capture-metadata-token',
        clientIp: '203.0.113.44',
      },
    })

    const event = await prisma.errorEvent.findFirst({ where: { requestId: 'corr-capture-01' } })
    expect(event).not.toBeNull()
    expect(event?.requestUrl).toBe('https://app.example.test/api/errors')
    expect(event?.ipAddress).toBeNull()
    expect(event?.requestId).toBe('corr-capture-01')
    expect(event?.metadataJson).toContain('"error_code":"P2002"')
    expect(event?.metadataJson).toContain('"correlation_id":"corr-capture-01"')
    const persisted = JSON.stringify(event)
    for (const secret of [
      'capture-person@example.test',
      'capture-password-sentinel',
      'capture-token-sentinel',
      'capture-query-sentinel',
      'capture-metadata-password',
      'capture-metadata-token',
      '203.0.113.42',
      '203.0.113.43',
      '203.0.113.44',
    ]) {
      expect(persisted).not.toContain(secret)
    }
    expect(warn).toHaveBeenCalled()
  })
})
