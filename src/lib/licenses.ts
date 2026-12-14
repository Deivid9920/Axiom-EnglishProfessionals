// Membresías institucionales: licencias, solicitudes de incorporación y baja.
//
// Reglas del documento rector implementadas aquí:
//   · 5.1 Una solicitud pendiente no consume licencia; el consumo ocurre al
//     aprobar, de forma transaccional y sin sobreasignación.
//   · 4.3 Cambiar de grupo no consume una licencia nueva.
//   · 5.2 Salir de un grupo y liberar la licencia son operaciones distintas.
//   · 4.5 Coordinadores y maestros no consumen licencias de estudiante.
//
// El aislamiento por institución se comprueba en cada operación: el llamador
// nunca decide a qué institución pertenece el dato que manipula.

import { db } from '@/lib/db'
import { logger, audit } from '@/lib/observability'
import { freezeProForInstitution } from '@/lib/memberships'

export type LicenseStatus = 'available' | 'assigned' | 'suspended' | 'released' | 'expired'
export type EnrollmentStatus = 'pending' | 'approved' | 'rejected' | 'canceled' | 'expired'
export type LeaveStatus =
  | 'pending'
  | 'teacher_authorized'
  | 'teacher_rejected'
  | 'canceled'
  | 'left'
  | 'license_released'

export interface LicenseRow {
  id: string
  institutionId: string
  studentId: string | null
  status: LicenseStatus
  currentGroupId: string | null
  assignedAt: string | null
  assignedById: string | null
  releasedAt: string | null
  releasedById: string | null
  releaseReason: string | null
  expiresAt: string | null
}

export interface InstitutionSeats {
  institutionId: string
  seatsContracted: number
  staffSeats: number
  assigned: number
  available: number
  pendingRequests: number
}

/** Lee la institución de un usuario. Devuelve null si no tiene afiliación. */
export async function getInstitutionOf(userId: string): Promise<string | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { institutionId: true },
  })
  return user?.institutionId ?? null
}

/**
 * Estado de plazas de una institución. `pendingRequests` cuenta sólo las
 * solicitudes pendientes, que por regla 4.4 no consumen licencia pero sí
 * informan al coordinador de la presión futura sobre el cupo.
 */
export async function getInstitutionSeats(institutionId: string): Promise<InstitutionSeats | null> {
  const inst = await db.institution.findUnique({
    where: { id: institutionId },
    select: { seatsContracted: true, staffSeats: true },
  })
  if (!inst) return null

  const [assigned, pendingRequests] = await Promise.all([
    db.studentLicense.count({ where: { institutionId, status: 'assigned' } }),
    db.enrollmentRequest.count({ where: { institutionId, status: 'pending' } }),
  ])

  return {
    institutionId,
    seatsContracted: inst.seatsContracted,
    staffSeats: inst.staffSeats,
    assigned,
    // Nunca negativo: si la contratación bajó por debajo de lo asignado, el
    // disponible es 0 y las aprobaciones quedan bloqueadas hasta corregir el cupo.
    available: Math.max(0, inst.seatsContracted - assigned),
    pendingRequests,
  }
}

/** Lista las licencias de una institución con su titular. */
export async function listLicenses(institutionId: string): Promise<LicenseRow[]> {
  const rows = await db.studentLicense.findMany({
    where: { institutionId },
    orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
  })
  return rows.map(r => ({
    id: r.id,
    institutionId: r.institutionId,
    studentId: r.studentId,
    status: r.status as LicenseStatus,
    currentGroupId: r.currentGroupId,
    assignedAt: r.assignedAt ? r.assignedAt.toISOString() : null,
    assignedById: r.assignedById,
    releasedAt: r.releasedAt ? r.releasedAt.toISOString() : null,
    releasedById: r.releasedById,
    releaseReason: r.releaseReason,
    expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
  }))
}

/**
 * Crea solicitudes de incorporación sin consumir licencia (regla 4.4).
 *
 * La unicidad por (institución, solicitud pendiente) evita que el mismo alumno
 * acumule solicitudes abiertas: si ya existe una pendiente, se devuelve la
 * existente en lugar de duplicarla.
 */
export async function createEnrollmentRequest(opts: {
  actorId: string
  actorInstitutionId: string
  studentId: string
}): Promise<{ ok: true; requestId: string } | { ok: false; error: string }> {
  const student = await db.user.findUnique({
    where: { id: opts.studentId },
    select: { id: true, institutionId: true },
  })
  if (!student) return { ok: false, error: 'Usuario no encontrado' }
  if (student.institutionId !== opts.actorInstitutionId) {
    return { ok: false, error: 'El usuario no pertenece a esta institución' }
  }

  const existing = await db.enrollmentRequest.findFirst({
    where: { institutionId: opts.actorInstitutionId, studentId: opts.studentId, status: 'pending' },
  })
  if (existing) return { ok: true, requestId: existing.id }

  // Un alumno ya licenciado en esta institución no genera solicitud nueva.
  const license = await db.studentLicense.findFirst({
    where: { institutionId: opts.actorInstitutionId, studentId: opts.studentId, status: 'assigned' },
  })
  if (license) return { ok: false, error: 'El alumno ya tiene una licencia asignada' }

  const created = await db.enrollmentRequest.create({
    data: {
      institutionId: opts.actorInstitutionId,
      studentId: opts.studentId,
      status: 'pending',
    },
  })

  await audit('enrollment.requested', {
    userId: opts.actorId,
    resourceType: 'enrollment_request',
    resourceId: created.id,
    metadata: { studentId: opts.studentId },
  })
  logger.info('enrollment.requested', {
    request_id: created.id, institution_id: opts.actorInstitutionId, student_id: opts.studentId,
  })
  return { ok: true, requestId: created.id }
}

/**
 * Distingue un rechazo de dominio de un fallo transitorio del motor.
 *
 * Solo los primeros cancelan la solicitud de matricula: un fallo transitorio
 * (SQLITE_BUSY, timeout de red, reinicio del motor) debe dejar la solicitud
 * pendiente para poder reintentarse sin perder una matricula legitima.
 */
export function isDomainRejection(reason: string): boolean {
  return reason === 'NO_SEATS' || reason === 'ALREADY_LICENSED' || reason === 'GROUP_FOREIGN'
}

/**
 * Aprueba una solicitud y asigna la plaza de forma atómica.
 *
 * La comprobación de cupo se hace dentro de la transacción y se vuelve a
 * verificar en el momento de insertar la licencia, para que dos aprobaciones
 * simultáneas no puedan sobreasignar. Si falla, la solicitud queda rechazada
 * con la razón y no se crea licencia parcial.
 */
export async function approveEnrollmentRequest(opts: {
  actorId: string
  actorInstitutionId: string
  requestId: string
  groupId?: string | null
}): Promise<{ ok: true; licenseId: string } | { ok: false; error: string }> {
  const request = await db.enrollmentRequest.findUnique({ where: { id: opts.requestId } })
  if (!request) return { ok: false, error: 'Solicitud no encontrada' }
  if (request.institutionId !== opts.actorInstitutionId) {
    return { ok: false, error: 'La solicitud pertenece a otra institución' }
  }
  if (request.status !== 'pending') {
    return { ok: false, error: 'La solicitud ya fue resuelta' }
  }

  try {
    const licenseId = await db.$transaction(async tx => {
      // Bloqueo lógico del cupo: contamos las asignadas otra vez dentro de la
      // transacción. Con SQLite esto serializa writers concurrentes.
      const assigned = await tx.studentLicense.count({
        where: { institutionId: opts.actorInstitutionId, status: 'assigned' },
      })
      const inst = await tx.institution.findUnique({
        where: { id: opts.actorInstitutionId },
        select: { seatsContracted: true },
      })
      if (!inst) throw new Error('INSTITUTION_NOT_FOUND')
      if (assigned >= inst.seatsContracted) throw new Error('NO_SEATS')

      // El alumno no puede tener dos licencias activas en la misma institución.
      const already = await tx.studentLicense.findFirst({
        where: { institutionId: opts.actorInstitutionId, studentId: request.studentId, status: 'assigned' },
      })
      if (already) throw new Error('ALREADY_LICENSED')

      const license = await tx.studentLicense.create({
        data: {
          institutionId: opts.actorInstitutionId,
          studentId: request.studentId,
          status: 'assigned',
          currentGroupId: opts.groupId ?? null,
          assignedAt: new Date(),
          assignedById: opts.actorId,
        },
      })

      await tx.enrollmentRequest.update({
        where: { id: request.id },
        data: {
          status: 'approved',
          decidedAt: new Date(),
          decidedById: opts.actorId,
          licenseId: license.id,
        },
      })

      // Si se indica grupo, la membresía académica se crea junto con la licencia.
      if (opts.groupId) {
        const group = await tx.group.findUnique({ where: { id: opts.groupId } })
        if (!group || group.institutionId !== opts.actorInstitutionId) {
          throw new Error('GROUP_FOREIGN')
        }
        await tx.groupMember.upsert({
          where: { groupId_userId: { groupId: opts.groupId, userId: request.studentId } },
          create: { groupId: opts.groupId, userId: request.studentId, roleInGroup: 'student' },
          update: {},
        })
      }

      return license.id
    })

    // Regla 4.1: el acceso institucional congela la suscripción Individual Pro
    // conservando el tiempo restante (documento 4.1 y 5.2). Se ejecuta fuera de la
    // transaccion: usa el cliente general y anidarlo dentro del bloque provoca
    // interbloqueo en SQLite.
    await freezeProForInstitution({
      actorId: opts.actorId,
      userId: request.studentId,
      institutionId: opts.actorInstitutionId,
    })

    await audit('enrollment.approved', {
      userId: opts.actorId,
      resourceType: 'student_license',
      resourceId: licenseId,
      metadata: { requestId: request.id, studentId: request.studentId },
    })
    logger.info('enrollment.approved', {
      request_id: request.id, license_id: licenseId, student_id: request.studentId,
    })
    return { ok: true, licenseId }
  } catch (e) {
    const reason = (e as Error).message
    // Solo los rechazos de dominio cancelan la solicitud. Un fallo transitorio
    // (SQLITE_BUSY, timeout de red) deja la solicitud pendiente para reintentar;
    // marcarla como rechazada perdia una matrícula legítima sin decisión
    // humana: la nota además era el mensaje técnico crudo, no una razón.
    if (isDomainRejection(reason)) {
      await db.enrollmentRequest.update({
        where: { id: request.id },
        data: {
          status: 'rejected',
          decidedAt: new Date(),
          decidedById: opts.actorId,
          decisionNote: reason === 'NO_SEATS' ? 'Sin plazas disponibles' : reason,
        },
      })
    }
    logger.warn('enrollment.approval_failed', {
      request_id: request.id, reason, actor_id: opts.actorId,
    })
    if (reason === 'NO_SEATS') return { ok: false, error: 'No hay plazas disponibles' }
    if (reason === 'ALREADY_LICENSED') return { ok: false, error: 'El alumno ya tiene una licencia asignada' }
    if (reason === 'GROUP_FOREIGN') return { ok: false, error: 'El grupo no pertenece a esta institución' }
    return { ok: false, error: 'No se pudo completar la aprobación' }
  }
}

/**
 * Rechaza una solicitud pendiente. Nunca asigna ni libera licencia.
 */
export async function rejectEnrollmentRequest(opts: {
  actorId: string
  actorInstitutionId: string
  requestId: string
  note?: string | null
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const request = await db.enrollmentRequest.findUnique({ where: { id: opts.requestId } })
  if (!request) return { ok: false, error: 'Solicitud no encontrada' }
  if (request.institutionId !== opts.actorInstitutionId) {
    return { ok: false, error: 'La solicitud pertenece a otra institución' }
  }
  if (request.status !== 'pending') return { ok: false, error: 'La solicitud ya fue resuelta' }

  await db.enrollmentRequest.update({
    where: { id: request.id },
    data: {
      status: 'rejected',
      decidedAt: new Date(),
      decidedById: opts.actorId,
      decisionNote: opts.note ?? null,
    },
  })

  await audit('enrollment.rejected', {
    userId: opts.actorId,
    resourceType: 'enrollment_request',
    resourceId: request.id,
    metadata: { studentId: request.studentId },
  })
  return { ok: true }
}

/**
 * Cambia el grupo de un alumno licenciado sin consumir una segunda plaza
 * (regla 4.3). La licencia se mantiene; sólo se actualiza la membresía
 * académica y la referencia operativa del grupo.
 */
export async function changeStudentGroup(opts: {
  actorId: string
  actorInstitutionId: string
  studentId: string
  newGroupId: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const group = await db.group.findUnique({ where: { id: opts.newGroupId } })
  if (!group || group.institutionId !== opts.actorInstitutionId) {
    return { ok: false, error: 'El grupo no pertenece a esta institución' }
  }

  const license = await db.studentLicense.findFirst({
    where: { institutionId: opts.actorInstitutionId, studentId: opts.studentId, status: 'assigned' },
  })
  if (!license) return { ok: false, error: 'El alumno no tiene licencia asignada en esta institución' }

  await db.$transaction(async tx => {
    const previous = await tx.groupMember.findMany({
      where: { userId: opts.studentId, group: { institutionId: opts.actorInstitutionId } },
      select: { groupId: true },
    })
    const previousIds = previous.map(p => p.groupId).filter(id => id !== opts.newGroupId)
    if (previousIds.length) {
      await tx.groupMember.deleteMany({
        where: { userId: opts.studentId, groupId: { in: previousIds } },
      })
    }
    await tx.groupMember.upsert({
      where: { groupId_userId: { groupId: opts.newGroupId, userId: opts.studentId } },
      create: { groupId: opts.newGroupId, userId: opts.studentId, roleInGroup: 'student' },
      update: {},
    })
    await tx.studentLicense.update({
      where: { id: license.id },
      data: { currentGroupId: opts.newGroupId },
    })
  })

  await audit('student.group_changed', {
    userId: opts.actorId,
    resourceType: 'student_license',
    resourceId: license.id,
    metadata: { studentId: opts.studentId, newGroupId: opts.newGroupId },
  })
  logger.info('student.group_changed', {
    license_id: license.id, student_id: opts.studentId, new_group_id: opts.newGroupId,
  })
  return { ok: true }
}

/**
 * Libera o conserva la licencia tras el paso docente.
 *
 * Conservar deja la licencia asignada (el alumno sigue siendo miembro de la
 * institución) y sólo sale del grupo. Liberar marca la licencia como liberada,
 * registra quién decidió y cuándo, y deja la plaza disponible para otro alumno.
 */
export async function resolveLeaveRequest(opts: {
  actorId: string
  actorRoles: string[]
  requestId: string
  keepLicense: boolean
}): Promise<{ ok: true } | { ok: false; error: string }> {
  // La decisión sobre la licencia institucional es del Coordinador. El
  // administrador la ejerce sólo sobre instituciones donde está vinculado.
  const isCoordinator = opts.actorRoles.includes('COORDINADOR')
  if (!isCoordinator) {
    return { ok: false, error: 'Sólo el coordinador decide sobre la licencia institucional' }
  }

  const request = await db.leaveRequest.findUnique({ where: { id: opts.requestId } })
  if (!request) return { ok: false, error: 'Solicitud no encontrada' }
  if (request.institutionId !== (await getInstitutionOf(opts.actorId))) {
    return { ok: false, error: 'La solicitud pertenece a otra institución' }
  }
  if (request.status !== 'teacher_authorized') {
    return { ok: false, error: 'La salida aún no está autorizada por el docente' }
  }

  const license = request.licenseId
    ? await db.studentLicense.findUnique({ where: { id: request.licenseId } })
    : await db.studentLicense.findFirst({
      where: { institutionId: request.institutionId, studentId: request.studentId, status: 'assigned' },
    })

  await db.$transaction(async tx => {
    const now = new Date()

    if (opts.keepLicense) {
      await tx.leaveRequest.update({
        where: { id: request.id },
        data: {
          status: 'left',
          coordinatorId: opts.actorId,
          coordinatorDecidedAt: now,
          licenseKept: true,
          ...(license ? { licenseId: license.id } : {}),
        },
      })
    } else {
      if (license) {
        await tx.studentLicense.update({
          where: { id: license.id },
          data: {
            status: 'released',
            releasedAt: now,
            releasedById: opts.actorId,
            releaseReason: 'baja aprobada',
            currentGroupId: null,
            studentId: null,
          },
        })
      }
      await tx.leaveRequest.update({
        where: { id: request.id },
        data: {
          status: license ? 'license_released' : 'left',
          coordinatorId: opts.actorId,
          coordinatorDecidedAt: now,
          licenseKept: false,
          ...(license ? { licenseId: license.id } : {}),
        },
      })
    }

    // En ambos casos el alumno deja el grupo académico.
    await tx.groupMember.deleteMany({
      where: { userId: request.studentId, groupId: request.groupId },
    })
  })

  await audit('leave.decided', {
    userId: opts.actorId,
    resourceType: 'leave_request',
    resourceId: request.id,
    metadata: { keepLicense: opts.keepLicense, studentId: request.studentId },
  })
  logger.info('leave.decided', {
    request_id: request.id, keep_license: opts.keepLicense,
  })
  return { ok: true }
}

/**
 * Autoriza o rechaza la salida del grupo. Es el paso docente: no decide nada
 * sobre la licencia institucional (documento 5.2).
 */
export async function decideLeaveByTeacher(opts: {
  actorId: string
  requestId: string
  authorize: boolean
  note?: string | null
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const request = await db.leaveRequest.findUnique({ where: { id: opts.requestId } })
  if (!request) return { ok: false, error: 'Solicitud no encontrada' }
  if (request.status !== 'pending') return { ok: false, error: 'La solicitud ya fue resuelta' }

  // Paso docente: solo el docente asignado al grupo decide. Sin esta comprobacion
  // cualquier cuenta con groups.read podia autorizar o rechazar solicitudes de
  // otros grupos e incluso de otra institucion conociendo el identificador.
  const miembro = await db.groupMember.findUnique({
    where: { groupId_userId: { groupId: request.groupId, userId: opts.actorId } },
    select: { roleInGroup: true },
  })
  if (!miembro || miembro.roleInGroup !== 'maestro') {
    await audit('leave.teacher_denied', {
      userId: opts.actorId,
      resourceType: 'leave_request',
      resourceId: request.id,
      metadata: { reason: 'not_group_teacher' },
    })
    return { ok: false, error: 'Sólo el docente del grupo decide esta solicitud' }
  }
  if (request.institutionId !== (await getInstitutionOf(opts.actorId))) {
    await audit('leave.teacher_denied', {
      userId: opts.actorId,
      resourceType: 'leave_request',
      resourceId: request.id,
      metadata: { reason: 'institution_mismatch' },
    })
    return { ok: false, error: 'La solicitud pertenece a otra institución' }
  }

  await db.leaveRequest.update({
    where: { id: request.id },
    data: {
      status: opts.authorize ? 'teacher_authorized' : 'teacher_rejected',
      teacherId: opts.actorId,
      teacherDecidedAt: new Date(),
      teacherNote: opts.note ?? null,
    },
  })

  await audit('leave.teacher_decided', {
    userId: opts.actorId,
    resourceType: 'leave_request',
    resourceId: request.id,
    metadata: { authorize: opts.authorize },
  })
  return { ok: true }
}

/** Crea una solicitud de baja de grupo para un alumno. */
export async function createLeaveRequest(opts: {
  studentId: string
  groupId: string
}): Promise<{ ok: true; requestId: string } | { ok: false; error: string }> {
  const membership = await db.groupMember.findUnique({
    where: { groupId_userId: { groupId: opts.groupId, userId: opts.studentId } },
  })
  if (!membership) return { ok: false, error: 'No perteneces a este grupo' }

  const existing = await db.leaveRequest.findFirst({
    where: { studentId: opts.studentId, groupId: opts.groupId, status: { in: ['pending', 'teacher_authorized'] } },
  })
  if (existing) return { ok: true, requestId: existing.id }

  const group = await db.group.findUnique({
    where: { id: opts.groupId },
    select: { institutionId: true },
  })
  if (!group?.institutionId) return { ok: false, error: 'El grupo no está vinculado a una institución' }

  const created = await db.leaveRequest.create({
    data: {
      institutionId: group.institutionId,
      studentId: opts.studentId,
      groupId: opts.groupId,
      status: 'pending',
    },
  })

  await audit('leave.requested', {
    userId: opts.studentId,
    resourceType: 'leave_request',
    resourceId: created.id,
    metadata: { groupId: opts.groupId },
  })
  return { ok: true, requestId: created.id }
}