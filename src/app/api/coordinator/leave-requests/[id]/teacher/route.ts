// POST /api/coordinator/leave-requests/[id]/teacher { authorize, note? }
//
// Paso docente: autorizar o rechazar la salida del alumno del grupo.
// No decide nada sobre la licencia institucional (documento 5.2).
import { NextRequest, NextResponse } from 'next/server'
import { requirePermission } from '@/lib/auth'
import { decideLeaveByTeacher, getInstitutionOf } from '@/lib/licenses'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authCheck = await requirePermission('groups.read')
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.message }, { status: authCheck.status })
  }
  const { ctx } = authCheck

  // El maestro sólo actúa sobre los grupos donde participa como docente.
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
  if (typeof body.authorize !== 'boolean') {
    return NextResponse.json({ error: 'Indica si autorizas la salida' }, { status: 400 })
  }

  const { id } = await params
  const result = await decideLeaveByTeacher({
    actorId: ctx.userId,
    requestId: id,
    authorize: body.authorize,
    note: typeof body.note === 'string' ? body.note.trim().slice(0, 300) || null : null,
  })
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 })
  }
  return NextResponse.json({ ok: true })
}