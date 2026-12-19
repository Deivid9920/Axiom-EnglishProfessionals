// Solicitudes de baja de grupo.
//
// GET  /api/coordinator/leave-requests → pendientes de la institución
// POST /api/coordinator/leave-requests { groupId } → el alumno pide su baja
//
// La separación de pasos es la del documento 5.2: el docente autoriza la
// salida del grupo y el coordinador decide sobre la licencia institucional.
import { NextRequest, NextResponse } from 'next/server'
import { requirePermission } from '@/lib/auth'
import { db } from '@/lib/db'
import { createLeaveRequest, getInstitutionOf } from '@/lib/licenses'

export async function GET() {
  const authCheck = await requirePermission('groups.read')
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.message }, { status: authCheck.status })
  }
  const { ctx } = authCheck

  const institutionId = await getInstitutionOf(ctx.userId)
  if (!institutionId) {
    return NextResponse.json({ ok: true, requests: [] })
  }

  // El maestro sólo ve las solicitudes de los grupos donde participa.
  const isCoordinator = ctx.roles.includes('COORDINADOR') || ctx.roles.includes('ADMIN')
  const requests = await db.leaveRequest.findMany({
    where: isCoordinator
      ? { institutionId, status: { in: ['pending', 'teacher_authorized'] } }
      : {
          institutionId,
          group: { members: { some: { userId: ctx.userId, roleInGroup: 'maestro' } } },
          status: { in: ['pending', 'teacher_authorized'] },
        },
    include: {
      student: { select: { id: true, email: true, name: true } },
      group: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'asc' },
  })

  return NextResponse.json({
    ok: true,
    canDecideLicense: isCoordinator,
    requests,
  })
}

export async function POST(req: NextRequest) {
  const authCheck = await requirePermission('groups.read')
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.message }, { status: authCheck.status })
  }
  const { ctx } = authCheck

  let body
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  }
  const groupId = typeof body.groupId === 'string' ? body.groupId.trim() : ''
  if (!groupId) {
    return NextResponse.json({ error: 'Falta el identificador del grupo' }, { status: 400 })
  }

  // El alumno que pide la baja es siempre el de la sesión.
  const result = await createLeaveRequest({ studentId: ctx.userId, groupId })
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 })
  }
  return NextResponse.json({ ok: true, requestId: result.requestId }, { status: 201 })
}