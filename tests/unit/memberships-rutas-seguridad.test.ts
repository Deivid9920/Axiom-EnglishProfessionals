import { describe, expect, test, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { CURRICULUM_AVAILABILITY, isCurriculumPublished } from '@/lib/memberships'

/**
 * Las rutas nuevas de licencias, bajas y membresías exponen decisiones de
 * autorización. Estas pruebas confirman que cada ruta deniega sin sesión y sin
 * permiso, ya que el control no puede depender únicamente de la interfaz.
 */
vi.mock('@/lib/auth', () => ({
  requirePermission: vi.fn(async () => ({
    ok: false,
    status: 401,
    message: 'No autenticado',
  })),
  getAuthContext: vi.fn(async () => null),
}))

function request(url: string, method: string, body?: unknown) {
  return new NextRequest(`http://localhost:3000${url}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}

function params(id: string) {
  return { params: Promise.resolve({ id }) }
}

describe('Rutas nuevas: denegación sin autenticación', () => {
  test('GET /api/coordinator/licenses responde 401', async () => {
    const { GET } = await import('@/app/api/coordinator/licenses/route')
    const res = await GET()
    expect(res.status).toBe(401)
    expect((await res.json()).error).toBeTruthy()
  })

  test('POST /api/coordinator/licenses responde 401', async () => {
    const { POST } = await import('@/app/api/coordinator/licenses/route')
    const res = await POST(request('/api/coordinator/licenses', 'POST', { groupId: 'x' }))
    expect(res.status).toBe(401)
  })

  test('POST /api/coordinator/licenses/[id]/approve responde 401', async () => {
    const { POST } = await import('@/app/api/coordinator/licenses/[id]/approve/route')
    const res = await POST(request('/api/coordinator/licenses/x/approve', 'POST'), params('x'))
    expect(res.status).toBe(401)
  })

  test('POST /api/coordinator/licenses/[id]/reject responde 401', async () => {
    const { POST } = await import('@/app/api/coordinator/licenses/[id]/reject/route')
    const res = await POST(request('/api/coordinator/licenses/x/reject', 'POST'), params('x'))
    expect(res.status).toBe(401)
  })

  test('GET /api/coordinator/leave-requests responde 401', async () => {
    const { GET } = await import('@/app/api/coordinator/leave-requests/route')
    expect((await GET()).status).toBe(401)
  })

  test('POST /api/coordinator/leave-requests responde 401', async () => {
    const { POST } = await import('@/app/api/coordinator/leave-requests/route')
    const res = await POST(request('/api/coordinator/leave-requests', 'POST', { groupId: 'x' }))
    expect(res.status).toBe(401)
  })

  test('POST /api/coordinator/leave-requests/[id]/teacher responde 401', async () => {
    const { POST } = await import('@/app/api/coordinator/leave-requests/[id]/teacher/route')
    const res = await POST(
      request('/api/coordinator/leave-requests/x/teacher', 'POST', { authorize: true }),
      params('x')
    )
    expect(res.status).toBe(401)
  })

  test('POST /api/coordinator/leave-requests/[id]/decide responde 401', async () => {
    const { POST } = await import('@/app/api/coordinator/leave-requests/[id]/decide/route')
    const res = await POST(
      request('/api/coordinator/leave-requests/x/decide', 'POST', { keepLicense: true }),
      params('x')
    )
    expect(res.status).toBe(401)
  })

  test('GET /api/memberships responde 401', async () => {
    const { GET } = await import('@/app/api/memberships/route')
    const res = await GET()
    expect(res.status).toBe(401)
    expect((await res.json()).error).toBeTruthy()
  })
})

describe('Rutas nuevas: autorización por rol', () => {
  test('un maestro autenticado recibe 403 al aprobar una licencia', async () => {
    const auth = await import('@/lib/auth')
    vi.mocked(auth.requirePermission).mockResolvedValueOnce({
      ok: false,
      status: 403,
      message: 'No tienes el permiso licenses.manage',
    } as never)
    const { POST } = await import('@/app/api/coordinator/licenses/[id]/approve/route')
    const res = await POST(request('/api/coordinator/licenses/x/approve', 'POST'), params('x'))
    expect(res.status).toBe(403)
  })

  test('un alumno autenticado recibe 403 al decidir sobre una licencia', async () => {
    const auth = await import('@/lib/auth')
    vi.mocked(auth.requirePermission).mockResolvedValueOnce({
      ok: false,
      status: 403,
      message: 'No tienes el permiso licenses.manage',
    } as never)
    const { POST } = await import('@/app/api/coordinator/leave-requests/[id]/decide/route')
    const res = await POST(
      request('/api/coordinator/leave-requests/x/decide', 'POST', { keepLicense: false }),
      params('x')
    )
    expect(res.status).toBe(403)
  })
})

describe('Membresías: reglas de curriculum', () => {
  test('sólo B1 está publicado, B2 y C1 no otorgan acceso', () => {
    expect(CURRICULUM_AVAILABILITY.B1).toBe(true)
    expect(CURRICULUM_AVAILABILITY.B2).toBe(false)
    expect(CURRICULUM_AVAILABILITY.C1).toBe(false)
    expect(isCurriculumPublished('B2')).toBe(false)
    expect(isCurriculumPublished('B1')).toBe(true)
  })
})
