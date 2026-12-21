// Membresías: estado de plazas y listado de licencias de la institución.
//
// GET  /api/coordinator/licenses → cupo, plazas y solicitudes pendientes
// POST /api/coordinator/licenses { studentId } → crea solicitud de incorporación
//
// El acceso se limita a la institución del actor: nunca se acepta un
// identificador de institución por parte del cliente.
import { NextRequest, NextResponse } from 'next/server'
import { requirePermission } from '@/lib/auth'
import { db } from '@/lib/db'
import {
  getInstitutionSeats, listLicenses, createEnrollmentRequest, getInstitutionOf,
} from '@/lib/licenses'
import { logger } from '@/lib/observability'

export async function GET() {
  const authCheck = await requirePermission('licenses.manage')
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.message }, { status: authCheck.status })
  }
  const { ctx } = authCheck

  const institutionId = await getInstitutionOf(ctx.userId)
  if (!institutionId) {
    return NextResponse.json({ ok: true, institution: null, seats: null, licenses: [], pending: [] })
  }

  const [seats, licenses, pending] = await Promise.all([
    getInstitutionSeats(institutionId),
    listLicenses(institutionId),
    db.enrollmentRequest.findMany({
      where: { institutionId, status: 'pending' },
      include: { student: { select: { id: true, email: true, name: true } } },
      orderBy: { requestedAt: 'asc' },
    }),
  ])

  return NextResponse.json({ ok: true, institution: { id: institutionId }, seats, licenses, pending })
}

export async function POST(req: NextRequest) {
  const authCheck = await requirePermission('enrollment.review')
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.message }, { status: authCheck.status })
  }
  const { ctx } = authCheck

  const institutionId = await getInstitutionOf(ctx.userId)
  if (!institutionId) {
    return NextResponse.json({ error: 'Tu cuenta no está vinculada a una institución' }, { status: 400 })
  }

  let body
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  }
  const studentId = typeof body.studentId === 'string' ? body.studentId.trim() : ''
  if (!studentId) {
    return NextResponse.json({ error: 'Falta el identificador del alumno' }, { status: 400 })
  }

  const result = await createEnrollmentRequest({
    actorId: ctx.userId,
    actorInstitutionId: institutionId,
    studentId,
  })
  if (!result.ok) {
    logger.warn('licenses.enrollment_request_failed', { user_id: ctx.userId, error: result.error })
    return NextResponse.json({ error: result.error }, { status: 400 })
  }
  return NextResponse.json({ ok: true, requestId: result.requestId }, { status: 201 })
}