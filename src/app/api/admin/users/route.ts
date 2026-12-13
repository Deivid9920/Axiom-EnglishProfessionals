import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { createUserWithRole, setUserRole } from '@/lib/coordinator'
import { logger } from '@/lib/observability'

export async function GET() {
  const authCheck = await requirePermission('admin.users.read')
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.message }, { status: authCheck.status })
  }

  const users = await db.user.findMany({
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
      lastLoginAt: true,
      profile: true,
      userRoles: { include: { role: true } },
      _count: {
        select: {
          learningSessions: true,
          payments: true,
          agentMemories: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })

  return NextResponse.json({
    ok: true,
    users: users.map(u => ({
      id: u.id,
      email: u.email,
      name: u.name,
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt,
      cefrCurrent: u.profile?.cefrCurrent,
      professionalDomain: u.profile?.professionalDomain,
      theta: u.profile?.theta,
      roles: u.userRoles.map(r => r.role.name),
      stats: {
        sessionsCount: u._count.learningSessions,
        paymentsCount: u._count.payments,
        agentMemoriesCount: u._count.agentMemories,
      },
    })),
  })
}

// Alta con rol: alumnos, maestros y coordinadores. El rol ADMIN no se otorga
// desde este endpoint: requiere el panel de un administrador.
export async function POST(req: NextRequest) {
  const authCheck = await requirePermission('users.create')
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

  const schema = z.object({
    email: z.string().email().max(200),
    password: z.string().min(8).max(200),
    name: z.string().min(2).max(80),
    role: z.enum(['STUDENT', 'MAESTRO', 'COORDINADOR']),
  })
  const parse = schema.safeParse(body)
  if (!parse.success) {
    return NextResponse.json({ error: parse.error.issues[0].message }, { status: 400 })
  }

  // El usuario creado hereda la afiliación institucional del actor: los
  // coordinadores y maestros dados de alta quedan ligados a la misma institución
  // para que el aislamiento por institución sea efectivo desde el primer acceso.
  const actor = await db.user.findUnique({
    where: { id: ctx.userId },
    select: { institutionId: true },
  })

  const result = await createUserWithRole({
    actorId: ctx.userId,
    actorRoles: ctx.roles,
    email: parse.data.email,
    password: parse.data.password,
    name: parse.data.name,
    role: parse.data.role,
    institutionId: actor?.institutionId ?? null,
  })
  if (!result.ok) {
    logger.warn('admin.user_create_failed', { actor_id: ctx.userId, error: result.error })
    return NextResponse.json({ error: result.error }, { status: 400 })
  }

  return NextResponse.json({ ok: true, userId: result.userId }, { status: 201 })
}

// Cambio de rol de una cuenta existente (sólo ADMIN)
export async function PATCH(req: NextRequest) {
  const authCheck = await requirePermission('admin.users.write')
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

  const parse = z.object({
    userId: z.string().min(1),
    role: z.enum(['STUDENT', 'MAESTRO', 'COORDINADOR', 'ADMIN']),
  }).safeParse(body)
  if (!parse.success) {
    return NextResponse.json({ error: parse.error.issues[0].message }, { status: 400 })
  }

  const result = await setUserRole({
    actorId: ctx.userId,
    userId: parse.data.userId,
    role: parse.data.role,
  })
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 })
  }
  return NextResponse.json({ ok: true })
}
