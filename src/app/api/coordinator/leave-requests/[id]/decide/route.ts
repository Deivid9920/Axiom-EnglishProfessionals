// POST /api/coordinator/leave-requests/[id]/decide { keepLicense }
//
// Paso del coordinador: conservar o liberar la licencia institucional.
// Conservar mantiene la plaza asignada al alumno; liberar la devuelve al cupo.
import { NextRequest, NextResponse } from 'next/server'
import { requirePermission } from '@/lib/auth'
import { resolveLeaveRequest, getInstitutionOf } from '@/lib/licenses'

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

  let body
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  }
  if (typeof body.keepLicense !== 'boolean') {
    return NextResponse.json({ error: 'Indica si la licencia se conserva' }, { status: 400 })
  }

  const { id } = await params
  const result = await resolveLeaveRequest({
    actorId: ctx.userId,
    actorRoles: ctx.roles,
    requestId: id,
    keepLicense: body.keepLicense,
  })
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 })
  }
  return NextResponse.json({ ok: true })
}