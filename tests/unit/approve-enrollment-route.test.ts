import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  getInstitutionOf: vi.fn(),
  approveEnrollmentRequest: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({
  requirePermission: mocks.requirePermission,
}))

vi.mock('@/lib/licenses', () => ({
  getInstitutionOf: mocks.getInstitutionOf,
  approveEnrollmentRequest: mocks.approveEnrollmentRequest,
}))

describe('POST /api/coordinator/licenses/[id]/approve', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requirePermission.mockResolvedValue({
      ok: true,
      ctx: { userId: 'coordinator-test' },
    })
    mocks.getInstitutionOf.mockResolvedValue('institution-test')
  })

  it('responde 500, no 409, si la aprobacion falla por timeout', async () => {
    const timeout = Object.assign(new Error('Transaction timed out'), { code: 'P2028' })
    mocks.approveEnrollmentRequest.mockRejectedValueOnce(timeout)
    const { POST } = await import('@/app/api/coordinator/licenses/[id]/approve/route')
    const request = new NextRequest(
      'http://localhost:3000/api/coordinator/licenses/request-test/approve',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      },
    )

    const response = await POST(request, {
      params: Promise.resolve({ id: 'request-test' }),
    })

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'No se pudo completar la aprobación' })
  })
})
