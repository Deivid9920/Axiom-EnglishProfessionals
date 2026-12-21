// AXIOM — R25: Coordinación y grupos (fase 1)
// Service layer para el panel de coordinación: grupos, membresías (estudiante/maestro)
// y progreso de sólo lectura de los miembros. Toda mutación exige groups.manage y
// ownership del grupo (coordinador creador). El maestro observa (groups.read) sin gestionar.

import { db } from '@/lib/db'
import { logger, audit } from '@/lib/observability'
import { registerUser } from '@/lib/auth'
import { type Role } from '@/lib/types'

export type RoleInGroup = 'student' | 'maestro'

export interface MemberProgress {
  userId: string
  name: string | null
  email: string
  controlNumber: string | null
  roleInGroup: RoleInGroup
  sessions30d: number
  lastActivityAt: string | null
  cefrCurrent: string | null
  minutes30d: number
}

export interface CoordinatorGroup {
  id: string
  name: string
  institution: { id: string; name: string; status: string } | null
  canManage: boolean
  createdAt: string
  members: MemberProgress[]
}

// ---------------------------------------------------------------- instituciones (R26)

export interface InstitutionRow {
  id: string
  name: string
  status: string
  verificationCode: string
  verifiedAt: string | null
  createdAt: string
  canVerify: boolean
}

// El coordinador solicita el alta: la institución nace PENDING con su código
// de verificación; un ADMIN la valida con institutions.verify.
export async function createInstitution(opts: {
  requestedById: string
  name: string
}): Promise<{ ok: true; institutionId: string; verificationCode: string } | { ok: false; error: string }> {
  const name = opts.name.trim()
  if (name.length < 3 || name.length > 120) {
    return { ok: false, error: 'El nombre de la institución debe tener entre 3 y 120 caracteres' }
  }

  // Límite defensivo: 20 solicitudes pendientes por solicitante
  const pending = await db.institution.count({ where: { requestedById: opts.requestedById, status: 'PENDING' } })
  if (pending >= 20) {
    return { ok: false, error: 'Tienes 20 instituciones pendientes de verificar. Espera la validación de un administrador.' }
  }

  // Código único tipo AX-INST-XXXXXX (base32 sin caracteres ambiguos)
  const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  for (let attempt = 0; attempt < 5; attempt++) {
    let suffix = ''
    for (let i = 0; i < 6; i++) suffix += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
    const verificationCode = `AX-INST-${suffix}`
    const clash = await db.institution.findUnique({ where: { verificationCode } })
    if (clash) continue

    const inst = await db.institution.create({
      data: { name, verificationCode, status: 'PENDING', requestedById: opts.requestedById },
    })
    await audit('institutions.requested', {
      userId: opts.requestedById,
      resourceType: 'institution',
      resourceId: inst.id,
      metadata: { name, verificationCode },
    })
    logger.info('institutions.requested', { institution_id: inst.id, requester_id: opts.requestedById })
    return { ok: true, institutionId: inst.id, verificationCode }
  }
  return { ok: false, error: 'No se pudo generar un código único. Intenta de nuevo.' }
}

// Admin: lista todas; coordinador/maestro: las VERIFIED + las que él solicitó (PENDING)
export async function listInstitutionsForUser(userId: string, roles: Role[]): Promise<InstitutionRow[]> {
  const isAdmin = roles.includes('ADMIN')
  const insts = await db.institution.findMany({
    where: isAdmin ? {} : { OR: [{ status: 'VERIFIED' }, { requestedById: userId }] },
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    take: 100,
  })
  return insts.map(i => ({
    id: i.id,
    name: i.name,
    status: i.status,
    verificationCode: i.verificationCode,
    verifiedAt: i.verifiedAt ? i.verifiedAt.toISOString() : null,
    createdAt: i.createdAt.toISOString(),
    canVerify: isAdmin && i.status === 'PENDING',
  }))
}

export async function verifyInstitution(opts: {
  verifierId: string
  institutionId: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const inst = await db.institution.findUnique({ where: { id: opts.institutionId } })
  if (!inst) return { ok: false, error: 'Institución no encontrada' }
  if (inst.status === 'VERIFIED') return { ok: false, error: 'La institución ya está verificada' }

  await db.institution.update({
    where: { id: inst.id },
    data: { status: 'VERIFIED', verifiedAt: new Date() },
  })
  await audit('institutions.verified', {
    userId: opts.verifierId,
    resourceType: 'institution',
    resourceId: inst.id,
    metadata: { name: inst.name, verificationCode: inst.verificationCode },
  })
  logger.info('institutions.verified', { institution_id: inst.id, verifier_id: opts.verifierId })
  return { ok: true }
}

// R28 — consulta pública del código de institución (sin sesión, sin PII):
// la escuela puede confirmar que su código AX-INST-XXXXXX está activo antes de
// compartirlo con sus alumnos. Los códigos PENDING no se ocultan por completo:
// se informa que aún no están verificados (útil durante la espera del alta).
export interface PublicInstitutionLookup {
  found: boolean
  name?: string
  status?: 'PENDING' | 'VERIFIED'
  verifiedAt?: string | null
}

export async function lookupInstitutionByCode(code: string): Promise<PublicInstitutionLookup> {
  const normalized = code.trim().toUpperCase()
  if (!normalized) return { found: false }
  const inst = await db.institution.findUnique({ where: { verificationCode: normalized } })
  if (!inst) return { found: false }
  return {
    found: true,
    name: inst.name,
    status: inst.status === 'VERIFIED' ? 'VERIFIED' : 'PENDING',
    verifiedAt: inst.verifiedAt ? inst.verifiedAt.toISOString() : null,
  }
}

// ---------------------------------------------------------------- métricas de grupo (R26)

export interface GroupMetrics {
  groupId: string
  name: string
  totalMembers: number
  students: number
  maestros: number
  active30d: number          // miembros con ≥1 sesión en 30 días
  sessions30d: number        // sesiones acumuladas del grupo
  minutes30d: number         // minutos acumulados del grupo
  engagementPct: number      // active30d / alumnos × 100
  avgSessionsPerActive: number
  cefrDistribution: Record<string, number> // A1..C2 + 'Sin nivel'
  lastActivityAt: string | null
}

export async function getGroupMetrics(opts: {
  userId: string
  roles: Role[]
  groupId: string
}): Promise<{ ok: true; metrics: GroupMetrics } | { ok: false; error: string }> {
  const isAdmin = opts.roles.includes('ADMIN')
  const isCoordinator = opts.roles.includes('COORDINADOR') || isAdmin

  const group = await db.group.findUnique({
    where: { id: opts.groupId },
    include: {
      members: {
        include: {
          user: {
            include: {
              profile: { select: { cefrCurrent: true } },
              learningSessions: {
                where: { startedAt: { gte: new Date(Date.now() - 30 * 86400000) } },
                select: { startedAt: true, durationSec: true },
              },
            },
          },
        },
      },
    },
  })
  if (!group) return { ok: false, error: 'Grupo no encontrado' }

  // Coordinador dueño o admin: acceso total; maestro: sólo si es miembro del grupo
  if (isCoordinator) {
    if (group.coordinatorId !== opts.userId && !isAdmin) {
      return { ok: false, error: 'Sólo el coordinador del grupo puede ver sus métricas' }
    }
  } else {
    const membership = await db.groupMember.findUnique({
      where: { groupId_userId: { groupId: group.id, userId: opts.userId } },
    })
    if (!membership) return { ok: false, error: 'No participas en este grupo' }
  }

  const students = group.members.filter(m => m.roleInGroup === 'student')
  let sessions30d = 0
  let minutes30d = 0
  let last: Date | null = null
  const cefrDistribution: Record<string, number> = {}
  for (const m of group.members) {
    sessions30d += m.user.learningSessions.length
    minutes30d += m.user.learningSessions.reduce((acc, s) => acc + Math.round((s.durationSec ?? 0) / 60), 0)
    for (const s of m.user.learningSessions) {
      const t = s.startedAt.getTime()
      if (!last || t > last.getTime()) last = s.startedAt
    }
    const level = m.user.profile?.cefrCurrent || 'Sin nivel'
    cefrDistribution[level] = (cefrDistribution[level] || 0) + 1
  }
  const active30d = group.members.filter(m => m.user.learningSessions.length > 0).length
  const engagementPct = students.length ? Math.round((active30d / students.length) * 100) : 0
  const avgSessionsPerActive = active30d ? Math.round((sessions30d / active30d) * 10) / 10 : 0

  return {
    ok: true,
    metrics: {
      groupId: group.id,
      name: group.name,
      totalMembers: group.members.length,
      students: students.length,
      maestros: group.members.filter(m => m.roleInGroup === 'maestro').length,
      active30d,
      sessions30d,
      minutes30d,
      engagementPct,
      avgSessionsPerActive,
      cefrDistribution,
      lastActivityAt: last ? last.toISOString() : null,
    },
  }
}

// ---------------------------------------------------------------- importación masiva (R26)

export interface BulkEntryResult {
  email: string
  status: 'added' | 'updated' | 'exists' | 'error'
  message: string
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Parser de la lista pegada (R26): un correo por línea, opcionalmente
// "correo,student|maestro" o "correo;maestro" o "correo maestro".
// Sin rol explícito → student. Marca las líneas malformadas para avisar sin abortar.
export function parseBulkText(text: string): Array<{ email: string; roleInGroup: RoleInGroup; invalid?: string }> {
  return text
    .split(/[\r\n]+/)
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .map(line => {
      const parts = line.split(/[,;\s]+/).filter(Boolean)
      const email = (parts[0] || '').toLowerCase()
      const roleRaw = (parts[1] || '').toLowerCase()
      if (!EMAIL_RE.test(email)) {
        return { email, roleInGroup: 'student' as RoleInGroup, invalid: 'Correo inválido' }
      }
      if (roleRaw && roleRaw !== 'student' && roleRaw !== 'maestro' && roleRaw !== 'estudiante') {
        return { email, roleInGroup: 'student' as RoleInGroup, invalid: `Rol desconocido «${roleRaw}» (usa student o maestro)` }
      }
      const roleInGroup: RoleInGroup = roleRaw === 'maestro' ? 'maestro' : 'student'
      return { email, roleInGroup }
    })
}

// Núcleo compartido por addMember (individual) y bulkAddMembers: sin chequeo de
// ownership (el llamador ya lo validó) — mantiene el resto idéntico.
async function addMemberCore(opts: {
  actorId: string
  groupId: string
  email: string
  roleInGroup: RoleInGroup
}): Promise<{ ok: true; memberId: string; status: 'added' | 'updated' } | { ok: false; error: string; status: 'exists' | 'error' }> {
  const email = opts.email.toLowerCase().trim()
  const user = await db.user.findUnique({ where: { email } })
  if (!user) return { ok: false, status: 'error', error: `No existe una cuenta con el correo ${email}` }

  // Aislamiento institucional: en un grupo institucional la cuenta anadida debe
  // pertenecer a esa misma institucion. Sin esta comprobacion un coordinador podia
  // sumar a su grupo cuentas de otra institucion, que pasarian a leer las metricas
  // y el progreso del grupo. Un grupo sin institucion es personal del coordinador y
  // acepta cualquier cuenta.
  const grupo = await db.group.findUnique({
    where: { id: opts.groupId },
    select: { institutionId: true },
  })
  if (!grupo) return { ok: false, status: 'error', error: 'Grupo no encontrado' }
  if (grupo.institutionId !== null && grupo.institutionId !== (user.institutionId ?? null)) {
    return {
      ok: false,
      status: 'error',
      error: 'La cuenta no pertenece a la institucion de este grupo',
    }
  }

  // Límite defensivo: 200 miembros por grupo
  const count = await db.groupMember.count({ where: { groupId: opts.groupId } })
  if (count >= 200) {
    return { ok: false, status: 'error', error: 'El grupo alcanzó el límite de 200 miembros' }
  }

  const existing = await db.groupMember.findUnique({
    where: { groupId_userId: { groupId: opts.groupId, userId: user.id } },
  })
  if (existing) {
    // Idempotente amable: actualizar el rol si cambió
    if (existing.roleInGroup !== opts.roleInGroup) {
      await db.groupMember.update({
        where: { id: existing.id },
        data: { roleInGroup: opts.roleInGroup },
      })
      await audit('groups.member_role_updated', {
        userId: opts.actorId,
        resourceType: 'group_member',
        resourceId: existing.id,
        metadata: { groupId: opts.groupId, roleInGroup: opts.roleInGroup },
      })
      return { ok: true, memberId: existing.id, status: 'updated' }
    }
    return { ok: false, status: 'exists', error: 'Ese correo ya pertenece al grupo' }
  }

  const member = await db.groupMember.create({
    data: {
      groupId: opts.groupId,
      userId: user.id,
      roleInGroup: opts.roleInGroup,
    },
  })

  await audit('groups.member_added', {
    userId: opts.actorId,
    resourceType: 'group_member',
    resourceId: member.id,
    metadata: { groupId: opts.groupId, memberEmail: email, roleInGroup: opts.roleInGroup },
  })
  logger.info('groups.member_added', { group_id: opts.groupId, member_user_id: user.id })

  return { ok: true, memberId: member.id, status: 'added' }
}

// ---------------------------------------------------------------- listar

export async function listGroupsForUser(userId: string, roles: Role[]): Promise<CoordinatorGroup[]> {
  const canManage = roles.includes('COORDINADOR') || roles.includes('ADMIN')

  const groups = await db.group.findMany({
    where: canManage
      ? { coordinatorId: userId }
      : { members: { some: { userId, roleInGroup: 'maestro' } } },
    include: {
      institution: true,
      members: {
        include: {
          user: {
            include: {
              profile: true,
              learningSessions: {
                where: { startedAt: { gte: new Date(Date.now() - 30 * 86400000) } },
                select: { startedAt: true, durationSec: true },
              },
            },
          },
        },
        orderBy: { addedAt: 'asc' },
      },
    },
    orderBy: { createdAt: 'desc' },
  })

  return groups.map(g => ({
    id: g.id,
    name: g.name,
    institution: g.institution
      ? { id: g.institution.id, name: g.institution.name, status: g.institution.status }
      : null,
    canManage,
    createdAt: g.createdAt.toISOString(),
    members: g.members.map(m => {
      const started = m.user.learningSessions.map(s => s.startedAt)
      const lastActivity = started.length ? new Date(Math.max(...started.map(d => d.getTime()))) : null
      const minutes = m.user.learningSessions.reduce((acc, s) => acc + Math.round((s.durationSec ?? 0) / 60), 0)
      return {
        userId: m.user.id,
        name: m.user.name,
        email: m.user.email,
        controlNumber: m.user.controlNumber,
        roleInGroup: (m.roleInGroup === 'maestro' ? 'maestro' : 'student') as RoleInGroup,
        sessions30d: m.user.learningSessions.length,
        lastActivityAt: lastActivity ? lastActivity.toISOString() : null,
        cefrCurrent: m.user.profile?.cefrCurrent ?? null,
        minutes30d: minutes,
      }
    }),
  }))
}

// ---------------------------------------------------------------- crear / eliminar

export async function createGroup(opts: {
  coordinatorId: string
  name: string
  institutionId?: string | null
  actorRoles?: Role[]
}): Promise<{ ok: true; groupId: string } | { ok: false; error: string }> {
  const name = opts.name.trim()
  if (name.length < 2 || name.length > 80) {
    return { ok: false, error: 'El nombre del grupo debe tener entre 2 y 80 caracteres' }
  }

  // La institución debe pertenecer al actor: en caso contrario un coordinador
  // podría crear grupos en una institución ajena sólo conociendo su
  // identificador (acceso horizontal). El administrador sin afiliación actúa
  // sobre cualquier institución verificada.
  if (opts.institutionId) {
    const inst = await db.institution.findUnique({
      where: { id: opts.institutionId },
      select: { status: true },
    })
    if (!inst) return { ok: false, error: 'Institución no encontrada' }
    if (inst.status !== 'VERIFIED') {
      return { ok: false, error: 'La institución aún no está verificada' }
    }
    if (!opts.actorRoles?.includes('ADMIN')) {
      const afiliacion = await db.user.findUnique({
        where: { id: opts.coordinatorId },
        select: { institutionId: true },
      })
      if (afiliacion?.institutionId !== opts.institutionId) {
        await audit('groups.create_denied', {
          userId: opts.coordinatorId,
          resourceType: 'group',
          resourceId: opts.institutionId,
        })
        return { ok: false, error: 'La institución no corresponde a tu cuenta' }
      }
    }
  }

  // Límite defensivo: 40 grupos por coordinador
  const count = await db.group.count({ where: { coordinatorId: opts.coordinatorId } })
  if (count >= 40) {
    return { ok: false, error: 'Alcanzaste el límite de 40 grupos. Elimina uno para crear otro.' }
  }

  const group = await db.group.create({
    data: {
      name,
      coordinatorId: opts.coordinatorId,
      institutionId: opts.institutionId ?? null,
    },
  })

  await audit('groups.created', {
    userId: opts.coordinatorId,
    resourceType: 'group',
    resourceId: group.id,
    metadata: { name, institutionId: opts.institutionId ?? null },
  })
  logger.info('groups.created', { group_id: group.id, coordinator_id: opts.coordinatorId })

  return { ok: true, groupId: group.id }
}

export async function renameGroup(opts: {
  coordinatorId: string
  groupId: string
  name: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const name = opts.name.trim()
  if (name.length < 2 || name.length > 80) {
    return { ok: false, error: 'El nombre del grupo debe tener entre 2 y 80 caracteres' }
  }
  const group = await db.group.findUnique({ where: { id: opts.groupId } })
  if (!group) return { ok: false, error: 'Grupo no encontrado' }
  if (group.coordinatorId !== opts.coordinatorId) {
    await audit('groups.rename_denied', {
      userId: opts.coordinatorId,
      resourceType: 'group',
      resourceId: opts.groupId,
    })
    return { ok: false, error: 'Sólo el coordinador del grupo puede editarlo' }
  }
  if (group.name === name) return { ok: true }

  await db.group.update({ where: { id: opts.groupId }, data: { name } })
  await audit('groups.renamed', {
    userId: opts.coordinatorId,
    resourceType: 'group',
    resourceId: opts.groupId,
    metadata: { name, previousName: group.name },
  })
  logger.info('groups.renamed', { group_id: opts.groupId, coordinator_id: opts.coordinatorId })
  return { ok: true }
}

export async function deleteGroup(opts: {
  coordinatorId: string
  groupId: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const group = await db.group.findUnique({ where: { id: opts.groupId } })
  if (!group) return { ok: false, error: 'Grupo no encontrado' }
  if (group.coordinatorId !== opts.coordinatorId) {
    await audit('groups.delete_denied', {
      userId: opts.coordinatorId,
      resourceType: 'group',
      resourceId: opts.groupId,
    })
    return { ok: false, error: 'Sólo el coordinador del grupo puede eliminarlo' }
  }

  await db.group.delete({ where: { id: opts.groupId } }) // members en cascada
  await audit('groups.deleted', {
    userId: opts.coordinatorId,
    resourceType: 'group',
    resourceId: opts.groupId,
  })
  return { ok: true }
}

// ---------------------------------------------------------------- altas de usuarios con rol

/**
 * Da de alta una cuenta con el rol indicado (alumno, maestro o coordinador).
 *
 * Reutiliza `registerUser` para no duplicar validación de correo, fuerza de
 * contraseña, perfil y suscripción inicial; después sustituye el rol
 * STUDENT que ese flujo asigna por el rol solicitado. El rol ADMIN nunca se
 * otorga desde aquí: requiere el panel de un administrador.
 */
export async function createUserWithRole(opts: {
  actorId: string
  actorRoles: Role[]
  email: string
  password: string
  name: string
  role: 'STUDENT' | 'MAESTRO' | 'COORDINADOR'
  // Institución del actor que da de alta. Sin ella, el usuario queda sin
  // afiliación institucional (sólo válido para altas de ADMIN sin institución).
  institutionId?: string | null
}): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  if (opts.role === 'COORDINADOR' && !opts.actorRoles.includes('ADMIN') && !opts.actorRoles.includes('COORDINADOR')) {
    return { ok: false, error: 'No tienes permiso para dar de alta coordinadores' }
  }

  // El rol destino debe existir ANTES de crear la cuenta: en caso contrario se
  // dejaría una cuenta registrada con el rol STUDENT que asigna `registerUser`
  // y sin el rol pedido (cuenta a medias).
  const targetRole = await db.role.findUnique({ where: { name: opts.role } })
  if (!targetRole) {
    return { ok: false, error: `Rol ${opts.role} no existe en el sistema` }
  }
  const studentRole = await db.role.findUnique({ where: { name: 'STUDENT' } })

  // La institución se propaga al alta: un coordinador o maestro creado desde el
  // panel hereda la afiliación institucional del actor. Sin este paso la cuenta
  // quedaba sin institución y el aislamiento institucional resultaba ineficaz.
  //
  // Además de existir, la institución debe pertenecer al actor: en caso contrario
  // un coordinador podría dar de alta cuentas en una institución ajena sólo
  // conociendo su identificador (acceso horizontal). El administrador sin
  // afiliación actúa sobre cualquier institución verificada.
  let institutionCode: string | undefined
  if (opts.institutionId) {
    const inst = await db.institution.findUnique({
      where: { id: opts.institutionId },
      select: { verificationCode: true, status: true },
    })
    if (!inst) return { ok: false, error: 'Institución no encontrada' }
    if (inst.status !== 'VERIFIED') {
      return { ok: false, error: 'La institución aún no está verificada' }
    }
    if (!opts.actorRoles.includes('ADMIN')) {
      const afiliacion = await db.user.findUnique({
        where: { id: opts.actorId },
        select: { institutionId: true },
      })
      if (afiliacion?.institutionId !== opts.institutionId) {
        await audit('users.create_denied', {
          userId: opts.actorId,
          resourceType: 'user',
          resourceId: opts.institutionId,
        })
        return { ok: false, error: 'La institución no corresponde a tu cuenta' }
      }
    }
    institutionCode = inst.verificationCode
  }

  const created = await registerUser({
    email: opts.email,
    password: opts.password,
    name: opts.name,
    institutionCode,
  })
  if (!created.ok) return { ok: false, error: created.error }

  try {
    await db.$transaction(async tx => {
      if (studentRole) {
        await tx.userRole.deleteMany({ where: { userId: created.userId, roleId: studentRole.id } })
      }
      await tx.userRole.create({ data: { userId: created.userId, roleId: targetRole.id } })
    })
  } catch {
    return { ok: false, error: 'No se pudo aplicar el rol a la cuenta nueva' }
  }

  await audit('users.created', {
    userId: opts.actorId,
    resourceType: 'user',
    resourceId: created.userId,
    metadata: {
      role: opts.role, email: opts.email.toLowerCase().trim(),
      ...(opts.institutionId ? { institutionId: opts.institutionId } : {}),
    },
  })
  logger.info('users.created', { actor_id: opts.actorId, user_id: created.userId, role: opts.role, institution_id: opts.institutionId ?? null })
  return { ok: true, userId: created.userId }
}

/** Cambia el rol de una cuenta (sólo ADMIN). Un usuario conserva un único rol. */
export async function setUserRole(opts: {
  actorId: string
  userId: string
  role: Role
}): Promise<{ ok: true } | { ok: false; error: string }> {
  // Nadie cambia su propio rol: ni se asciende ni se degrada. Un administrador
  // que se quitara el rol ADMIN perderia el acceso al panel sin poder
  // restaurarlo desde la propia cuenta.
  if (opts.userId === opts.actorId) {
    return { ok: false, error: 'No puedes cambiar tu propio rol; pide a otro administrador que lo haga' }
  }
  const user = await db.user.findUnique({ where: { id: opts.userId } })
  if (!user) return { ok: false, error: 'Usuario no encontrado' }
  const role = await db.role.findUnique({ where: { name: opts.role } })
  if (!role) return { ok: false, error: `Rol ${opts.role} no existe en el sistema` }

  try {
    await db.$transaction(async tx => {
      await tx.userRole.deleteMany({ where: { userId: opts.userId } })
      await tx.userRole.create({ data: { userId: opts.userId, roleId: role.id } })
    })
  } catch {
    return { ok: false, error: 'No se pudo actualizar el rol de la cuenta' }
  }

  await audit('users.role_changed', {
    userId: opts.actorId,
    resourceType: 'user',
    resourceId: opts.userId,
    metadata: { role: opts.role },
  })
  logger.info('users.role_changed', { actor_id: opts.actorId, user_id: opts.userId, role: opts.role })
  return { ok: true }
}

// ---------------------------------------------------------------- membresías

export async function addMember(opts: {
  coordinatorId: string
  groupId: string
  email: string
  roleInGroup: RoleInGroup
}): Promise<{ ok: true; memberId: string } | { ok: false; error: string }> {
  const group = await db.group.findUnique({ where: { id: opts.groupId } })
  if (!group) return { ok: false, error: 'Grupo no encontrado' }
  if (group.coordinatorId !== opts.coordinatorId) {
    return { ok: false, error: 'Sólo el coordinador del grupo puede agregar miembros' }
  }

  const result = await addMemberCore({
    actorId: opts.coordinatorId,
    groupId: opts.groupId,
    email: opts.email,
    roleInGroup: opts.roleInGroup,
  })
  if (!result.ok) return { ok: false, error: result.error }
  return { ok: true, memberId: result.memberId }
}

// Importación masiva (R26): alta de muchos miembros en una sola operación.
// Devuelve el resultado por entrada; nunca aborta por un error individual.
export async function bulkAddMembers(opts: {
  coordinatorId: string
  groupId: string
  entries: Array<{ email: string; roleInGroup: RoleInGroup }>
}): Promise<{ ok: true; results: BulkEntryResult[]; added: number; updated: number; failed: number } | { ok: false; error: string }> {
  const group = await db.group.findUnique({ where: { id: opts.groupId } })
  if (!group) return { ok: false, error: 'Grupo no encontrado' }
  if (group.coordinatorId !== opts.coordinatorId) {
    return { ok: false, error: 'Sólo el coordinador del grupo puede importar miembros' }
  }
  if (opts.entries.length === 0) return { ok: false, error: 'La lista está vacía' }
  if (opts.entries.length > 100) {
    return { ok: false, error: 'Máximo 100 correos por importación. Divide la lista.' }
  }

  const results: BulkEntryResult[] = []
  let added = 0, updated = 0, failed = 0
  for (const entry of opts.entries) {
    const r = await addMemberCore({
      actorId: opts.coordinatorId,
      groupId: opts.groupId,
      email: entry.email,
      roleInGroup: entry.roleInGroup,
    })
    if (r.ok) {
      results.push({ email: entry.email.toLowerCase().trim(), status: r.status, message: r.status === 'added' ? 'Agregado' : 'Rol actualizado' })
      if (r.status === 'added') added++; else updated++
    } else {
      results.push({ email: entry.email.toLowerCase().trim(), status: r.status === 'exists' ? 'exists' : 'error', message: r.error })
      failed++
    }
  }

  await audit('groups.bulk_import', {
    userId: opts.coordinatorId,
    resourceType: 'group',
    resourceId: opts.groupId,
    metadata: { total: opts.entries.length, added, updated, failed },
  })
  logger.info('groups.bulk_import', { group_id: opts.groupId, added, updated, failed })

  return { ok: true, results, added, updated, failed }
}

export async function removeMember(opts: {
  coordinatorId: string
  groupId: string
  userId: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const group = await db.group.findUnique({ where: { id: opts.groupId } })
  if (!group) return { ok: false, error: 'Grupo no encontrado' }
  if (group.coordinatorId !== opts.coordinatorId) {
    return { ok: false, error: 'Sólo el coordinador del grupo puede remover miembros' }
  }

  const member = await db.groupMember.findUnique({
    where: { groupId_userId: { groupId: opts.groupId, userId: opts.userId } },
  })
  if (!member) return { ok: false, error: 'Ese usuario no pertenece al grupo' }

  await db.groupMember.delete({ where: { id: member.id } })
  await audit('groups.member_removed', {
    userId: opts.coordinatorId,
    resourceType: 'group_member',
    resourceId: member.id,
    metadata: { groupId: opts.groupId, removedUserId: opts.userId },
  })
  return { ok: true }
}

// ---------------------------------------------------------------- instituciones (lectura para el panel)

export async function listVerifiedInstitutions(): Promise<Array<{ id: string; name: string; status: string }>> {
  const insts = await db.institution.findMany({
    where: { status: 'VERIFIED' },
    orderBy: { name: 'asc' },
  })
  return insts.map(i => ({ id: i.id, name: i.name, status: i.status }))
}
