// R25 — API de coordinación: editar y eliminar grupo (sólo el coordinador creador)
// PATCH  /api/coordinator/groups/[id] → renombrar { name }
// DELETE /api/coordinator/groups/[id] → eliminar grupo y sus membresías
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requirePermission } from '@/lib/auth'
import { deleteGroup, renameGroup } from '@/lib/coordinator'
import { logger } from '@/lib/observability'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCheck = await requirePermission('groups.manage')
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.message }, { status: authCheck.status })
  }
  const { ctx } = authCheck
  const { id } = await params

  let body
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 })
  }

  const parse = z.object({ name: z.string().min(2).max(80) }).safeParse(body)
  if (!parse.success) {
    return NextResponse.json({ error: parse.error.issues[0].message }, { status: 400 })
  }

  const result = await renameGroup({ coordinatorId: ctx.userId, groupId: id, name: parse.data.name })
  if (!result.ok) {
    logger.warn('coordinator.group_rename_failed', { user_id: ctx.userId, error: result.error })
    return NextResponse.json({ error: result.error }, { status: result.error.includes('Sólo') ? 403 : 404 })
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCheck = await requirePermission('groups.manage')
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.message }, { status: authCheck.status })
  }
  const { ctx } = authCheck
  const { id } = await params

  const result = await deleteGroup({ coordinatorId: ctx.userId, groupId: id })
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.error.includes('Sólo') ? 403 : 404 })
  }
  return NextResponse.json({ ok: true })
}
