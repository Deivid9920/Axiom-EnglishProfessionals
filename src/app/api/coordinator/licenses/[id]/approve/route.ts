// POST /api/coordinator/licenses/[id]/approve
//
// Aprueba una solicitud de incorporación y asigna la plaza de forma atómica.
// Si no hay plazas disponibles rechaza la solicitud sin dejar licencia parcial.
//
// El identificador `id` es el de la SOLICITUD. La institución se resuelve
// siempre desde la sesión, nunca desde el cuerpo de la petición.
import { NextRequest, NextResponse } from 'next/server'
import { requirePermission } from '@/lib/auth'
import { approveEnrollmentRequest, getInstitutionOf } from '@/lib/licenses'
import { logger } from '@/lib/observability'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authCheck = await requirePermission('licenses.manage')
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.message }, { status: authCheck.status })
  }
  const { ctx } = authCheck

  const institutionId = await getInstitutionOf(ctx.userId)
  if (!institutionId) {
    return NextResponse.json({ error: 'Tu cuenta no está vinculada a una institución' }, { status: 400 })
  }

  const { id } = await params
  let groupId: string | null = null
  try {
    const body = await req.json()
    if (typeof body.groupId === 'string' && body.groupId.trim()) groupId = body.groupId.trim()
  } catch {
    // cuerpo vacío: aprobación sin grupo explícito
  }

  let result: Awaited<ReturnType<typeof approveEnrollmentRequest>>
  try {
    result = await approveEnrollmentRequest({
      actorId: ctx.userId,
      actorInstitutionId: institutionId,
      requestId: id,
      groupId,
    })
  } catch {
    return NextResponse.json({ error: 'No se pudo completar la aprobación' }, { status: 500 })
  }

  if (!result.ok) {
    logger.warn('licenses.approval_failed', { user_id: ctx.userId, request_id: id, error: result.error })
    return NextResponse.json({ error: result.error }, { status: 409 })
  }
  return NextResponse.json({ ok: true, licenseId: result.licenseId })
}