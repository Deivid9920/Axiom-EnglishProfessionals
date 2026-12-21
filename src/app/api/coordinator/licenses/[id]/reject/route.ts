// POST /api/coordinator/licenses/[id]/reject
//
// Rechaza una solicitud pendiente. Nunca asigna ni libera licencia.
import { NextRequest, NextResponse } from 'next/server'
import { requirePermission } from '@/lib/auth'
import { rejectEnrollmentRequest, getInstitutionOf } from '@/lib/licenses'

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
  let note: string | null = null
  try {
    const body = await req.json()
    if (typeof body.note === 'string') note = body.note.trim().slice(0, 300) || null
  } catch {
    // cuerpo vacío
  }

  const result = await rejectEnrollmentRequest({
    actorId: ctx.userId,
    actorInstitutionId: institutionId,
    requestId: id,
    note,
  })
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 })
  }
  return NextResponse.json({ ok: true })
}