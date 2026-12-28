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

import { db, usingPostgres, resolverMotor, type DbCliente, type DbMotor } from '@/lib/db'
import { logger, audit } from '@/lib/observability'
import { freezeProForInstitution } from '@/lib/memberships'
import { type ResultadoRemoto } from '@/lib/billing/suspension-remota'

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
export async function getInstitutionOf(
  userId: string,
  cliente: DbCliente = db,
): Promise<string | null> {
  const user = await cliente.user.findUnique({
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
export async function getInstitutionSeats(
  institutionId: string,
  cliente: DbCliente = db,
): Promise<InstitutionSeats | null> {
  const inst = await cliente.institution.findUnique({
    where: { id: institutionId },
    select: { seatsContracted: true, staffSeats: true },
  })
  if (!inst) return null

  const [assigned, pendingRequests] = await Promise.all([
    cliente.studentLicense.count({ where: { institutionId, status: 'assigned' } }),
    cliente.enrollmentRequest.count({ where: { institutionId, status: 'pending' } }),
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
export async function listLicenses(
  institutionId: string,
  cliente: DbCliente = db,
): Promise<LicenseRow[]> {
  const rows = await cliente.studentLicense.findMany({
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
  cliente?: DbCliente
}): Promise<{ ok: true; requestId: string } | { ok: false; error: string }> {
  const c = opts.cliente ?? db
  const student = await c.user.findUnique({
    where: { id: opts.studentId },
    select: { id: true, institutionId: true },
  })
  if (!student) return { ok: false, error: 'Usuario no encontrado' }
  if (student.institutionId !== opts.actorInstitutionId) {
    return { ok: false, error: 'El usuario no pertenece a esta institución' }
  }

  const existing = await c.enrollmentRequest.findFirst({
    where: { institutionId: opts.actorInstitutionId, studentId: opts.studentId, status: 'pending' },
  })
  if (existing) return { ok: true, requestId: existing.id }

  // Un alumno ya licenciado en esta institución no genera solicitud nueva.
  const license = await c.studentLicense.findFirst({
    where: { institutionId: opts.actorInstitutionId, studentId: opts.studentId, status: 'assigned' },
  })
  if (license) return { ok: false, error: 'El alumno ya tiene una licencia asignada' }

  const created = await c.enrollmentRequest.create({
    data: {
      institutionId: opts.actorInstitutionId,
      studentId: opts.studentId,
      status: 'pending',
    },
  })

  await audit(
    'enrollment.requested',
    {
    userId: opts.actorId,
    resourceType: 'enrollment_request',
    resourceId: created.id,
    metadata: { studentId: opts.studentId },
    },
    opts.cliente ?? db,
  )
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
  return reason === 'NO_SEATS'
    || reason === 'ALREADY_LICENSED'
    || reason === 'GROUP_FOREIGN'
    || reason === 'ALREADY_RESOLVED'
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
  cliente?: DbCliente
  motor?: DbMotor
}): Promise<
  | {
      ok: true
      licenseId: string
      suspensionRemota: ResultadoRemoto | null
      operacionRemotaId: string | null
      suspensionRemotaEstado: string | null
    }
  | { ok: false; error: string }
> {
  const { c, motor } = resolverMotor(opts.cliente, opts.motor)
  const request = await c.enrollmentRequest.findUnique({ where: { id: opts.requestId } })
  if (!request) return { ok: false, error: 'Solicitud no encontrada' }
  if (request.institutionId !== opts.actorInstitutionId) {
    return { ok: false, error: 'La solicitud pertenece a otra institución' }
  }
  if (request.status !== 'pending') {
    return { ok: false, error: 'La solicitud ya fue resuelta' }
  }

  let congelacion:
    | {
        ok: true
        suspensionRemota: ResultadoRemoto | null
        operacionRemotaId: string | null
        suspensionRemotaEstado: string | null
      }
    | { ok: false; error: string } = {
      ok: true,
      suspensionRemota: null,
      operacionRemotaId: null,
      suspensionRemotaEstado: null,
    }
  let licenseId: string
  try {
    licenseId = await c.$transaction(async cliente => {
      // Bloqueo del cupo: se cuenta otra vez dentro de la transacción y, en
      // motores que lo admiten, se toma la institucion con bloqueo de fila
      // antes de contar. SQLite serializa escritores por si solo, pero varias
      // transacciones pueden leer el mismo conteo antes de que cualquiera
      // escriba, por lo que se adquiere un bloqueo de escritura explícito en
      // la fila de la institucion antes de leer el cupo. PostgreSQL usa
      // FOR UPDATE; SQLite no lo soporta, así que se emite un UPDATE ficticio
      // que adquiere el bloqueo de escritura y serializa las transacciones.
      const isPostgres = motor === 'postgres'
      let cupo: number | null = null
      if (isPostgres) {
        const fila = await cliente.$queryRaw<Array<{ seatsContracted: number }>>`
          SELECT "seatsContracted" FROM "Institution" WHERE "id" = ${opts.actorInstitutionId} FOR UPDATE`
        cupo = fila[0]?.seatsContracted ?? null
      } else {
        // Adquirir bloqueo de escritura en la institucion para serializar
        // transacciones concurrentes en SQLite. Un UPDATE que no cambia ningun
        // valor no adquiere bloqueo de escritura, por lo que se actualiza
        // updatedAt para forzar el bloqueo y serializar las transacciones.
        await cliente.$queryRawUnsafe(
          `UPDATE "Institution" SET "updatedAt" = datetime('now') WHERE "id" = ?`,
          opts.actorInstitutionId,
        )
        const inst = await cliente.institution.findUnique({
          where: { id: opts.actorInstitutionId },
          select: { seatsContracted: true },
        })
        cupo = inst?.seatsContracted ?? null
      }
      if (cupo === null) throw new Error('INSTITUTION_NOT_FOUND')

      const assigned = await cliente.studentLicense.count({
        where: { institutionId: opts.actorInstitutionId, status: 'assigned' },
      })
      if (assigned >= cupo) throw new Error('NO_SEATS')

      // El alumno no puede tener dos licencias activas en la misma institución.
      const already = await cliente.studentLicense.findFirst({
        where: { institutionId: opts.actorInstitutionId, studentId: request.studentId, status: 'assigned' },
      })
      if (already) throw new Error('ALREADY_LICENSED')

      const license = await cliente.studentLicense.create({
        data: {
          institutionId: opts.actorInstitutionId,
          studentId: request.studentId,
          status: 'assigned',
          currentGroupId: opts.groupId ?? null,
          assignedAt: new Date(),
          assignedById: opts.actorId,
        },
      })

      // La transicion a approved es condicional: si otra aprobacion simultanea
      // gano la solicitud, la actualizacion no afecta ninguna fila y abortamos
      // sin consumir plaza. La comprobacion previa se hizo fuera del bloque, por
      // lo que sola no es suficiente bajo concurrencia.
      const decided = await cliente.enrollmentRequest.updateMany({
        where: { id: request.id, status: 'pending' },
        data: {
          status: 'approved',
          decidedAt: new Date(),
          decidedById: opts.actorId,
          licenseId: license.id,
        },
      })
      if (decided.count === 0) throw new Error('ALREADY_RESOLVED')

      // Si se indica grupo, la membresía académica se crea junto con la licencia.
      if (opts.groupId) {
        const group = await cliente.group.findUnique({ where: { id: opts.groupId } })
        if (!group || group.institutionId !== opts.actorInstitutionId) {
          throw new Error('GROUP_FOREIGN')
        }
        await cliente.groupMember.upsert({
          where: { groupId_userId: { groupId: opts.groupId, userId: request.studentId } },
          create: { groupId: opts.groupId, userId: request.studentId, roleInGroup: 'student' },
          update: {},
        })
      }

      // Regla 4.1: el acceso institucional congela la suscripción Individual Pro
      // conservando el tiempo restante. Se ejecuta con el mismo cliente
      // transaccional, de modo que aprobacion y congelacion confirmen o fallen
      // juntas; un resultado { ok: false } aborta la transaccion y no deja
      // acceso institucional con una suscripción Pro activa.
      congelacion = await freezeProForInstitution({
        actorId: opts.actorId,
        userId: request.studentId,
        institutionId: opts.actorInstitutionId,
        cliente,
      })
      if (!congelacion.ok) throw new Error(congelacion.error)

      return license.id
    })
  } catch (e) {
    const error = e instanceof Error ? e : new Error('Non-Error exception during enrollment approval')
    const reason = error.message
    // Solo los rechazos conocidos de dominio cambian el estado de la solicitud.
    if (isDomainRejection(reason)) {
      if (reason === 'ALREADY_RESOLVED') {
        // Otra aprobacion concurrente gano la solicitud. Sobrescribir su
        // decision desde el perdedor corromperia el resultado, asi que este
        // caso no escribe: solo se registra.
        logger.info('enrollment.approval_superseded', {
          request_id: request.id, actor_id: opts.actorId,
        })
      } else {
        // Transicion condicional al estado esperado: unicamente una solicitud
        // que sigue 'pending' puede pasar a 'rejected'. Si otra operacion ya la
        // resolvio, el conteo es cero y su decision no se sobrescribe.
        const rechazada = await c.enrollmentRequest.updateMany({
          where: { id: request.id, status: 'pending' },
          data: {
            status: 'rejected',
            decidedAt: new Date(),
            decidedById: opts.actorId,
            decisionNote: reason === 'NO_SEATS' ? 'Sin plazas disponibles' : reason,
          },
        })
        if (rechazada.count === 0) {
          logger.info('enrollment.rejection_superseded', {
            request_id: request.id, reason,
          })
        }
      }
    } else {
      logger.error('enrollment.approval_unexpected_error', {
        request_id: request.id, reason, actor_id: opts.actorId,
      }, error)
    }
    logger.warn('enrollment.approval_failed', {
      request_id: request.id, reason, actor_id: opts.actorId,
    })
    if (reason === 'NO_SEATS') return { ok: false, error: 'No hay plazas disponibles' }
    if (reason === 'ALREADY_LICENSED') return { ok: false, error: 'El alumno ya tiene una licencia asignada' }
    if (reason === 'GROUP_FOREIGN') return { ok: false, error: 'El grupo no pertenece a esta institución' }
    if (reason === 'INSTITUTION_NOT_FOUND') {
      return { ok: false, error: 'No se pudo completar la aprobación' }
    }
    if (reason === 'ALREADY_RESOLVED') {
      return { ok: false, error: 'No se pudo completar la aprobación' }
    }
    throw e
  }

  // La transacción ya se confirmó: un fallo posterior no debe presentarla como fallida.
  try {
    await audit(
      'enrollment.approved',
      {
        userId: opts.actorId,
        resourceType: 'student_license',
        resourceId: licenseId,
        metadata: {
          requestId: request.id,
          studentId: request.studentId,
          proFrozen: congelacion.ok,
          frozenReason: 'error' in congelacion ? String(congelacion.error) : null,
        },
      },
      opts.cliente ?? db,
      { strict: true },
    )
  } catch (e) {
    const error = e instanceof Error ? e : new Error('Non-Error exception writing approval audit')
    logger.error('enrollment.approval_audit_failed_after_commit', {
      request_id: request.id,
      license_id: licenseId,
      actor_id: opts.actorId,
      reason: error.message,
    }, error)
  }
  try {
    logger.info('enrollment.approved', {
      request_id: request.id, license_id: licenseId, student_id: request.studentId,
    })
  } catch (e) {
    const error = e instanceof Error ? e : new Error('Non-Error exception logging enrollment approval')
    logger.error('enrollment.approval_log_failed_after_commit', {
      request_id: request.id,
      license_id: licenseId,
      actor_id: opts.actorId,
      reason: error.message,
    }, error)
  }
  return {
    ok: true,
    licenseId,
    suspensionRemota: null,
    operacionRemotaId: congelacion.ok ? congelacion.operacionRemotaId : null,
    suspensionRemotaEstado: congelacion.ok ? congelacion.suspensionRemotaEstado : null,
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
  cliente?: DbCliente
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const c = opts.cliente ?? db
  const request = await c.enrollmentRequest.findUnique({ where: { id: opts.requestId } })
  if (!request) return { ok: false, error: 'Solicitud no encontrada' }
  if (request.institutionId !== opts.actorInstitutionId) {
    return { ok: false, error: 'La solicitud pertenece a otra institución' }
  }
  if (request.status !== 'pending') return { ok: false, error: 'La solicitud ya fue resuelta' }

  await c.enrollmentRequest.update({
    where: { id: request.id },
    data: {
      status: 'rejected',
      decidedAt: new Date(),
      decidedById: opts.actorId,
      decisionNote: opts.note ?? null,
    },
  })

  await audit(
    'enrollment.rejected',
    {
      userId: opts.actorId,
      resourceType: 'enrollment_request',
      resourceId: request.id,
      metadata: { studentId: request.studentId },
    },
    opts.cliente ?? db,
  )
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
  cliente?: DbCliente
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const c = opts.cliente ?? db
  const group = await c.group.findUnique({ where: { id: opts.newGroupId } })
  if (!group || group.institutionId !== opts.actorInstitutionId) {
    return { ok: false, error: 'El grupo no pertenece a esta institución' }
  }

  const license = await c.studentLicense.findFirst({
    where: { institutionId: opts.actorInstitutionId, studentId: opts.studentId, status: 'assigned' },
  })
  if (!license) return { ok: false, error: 'El alumno no tiene licencia asignada en esta institución' }

  await c.$transaction(async tx => {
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

  await audit(
    'student.group_changed',
    {
      userId: opts.actorId,
      resourceType: 'student_license',
      resourceId: license.id,
      metadata: { studentId: opts.studentId, newGroupId: opts.newGroupId },
    },
    opts.cliente ?? db,
  )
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
  cliente?: DbCliente
}): Promise<{ ok: true } | { ok: false; error: string }> {
  // La decisión sobre la licencia institucional es del Coordinador. El
  // administrador la ejerce sólo sobre instituciones donde está vinculado.
  const isCoordinator = opts.actorRoles.includes('COORDINADOR')
  if (!isCoordinator) {
    return { ok: false, error: 'Sólo el coordinador decide sobre la licencia institucional' }
  }

  const c = opts.cliente ?? db
  const request = await c.leaveRequest.findUnique({ where: { id: opts.requestId } })
  if (!request) return { ok: false, error: 'Solicitud no encontrada' }
  if (request.institutionId !== (await getInstitutionOf(opts.actorId, c))) {
    return { ok: false, error: 'La solicitud pertenece a otra institución' }
  }
  if (request.status !== 'teacher_authorized') {
    return { ok: false, error: 'La salida aún no está autorizada por el docente' }
  }

  const license = request.licenseId
    ? await c.studentLicense.findUnique({ where: { id: request.licenseId } })
    : await c.studentLicense.findFirst({
      where: { institutionId: request.institutionId, studentId: request.studentId, status: 'assigned' },
    })

  let fallo: string | null = null
  try {
    await c.$transaction(async tx => {
      const now = new Date()

      if (opts.keepLicense) {
        const decidida = await tx.leaveRequest.updateMany({
          where: { id: request.id, status: 'teacher_authorized' },
          data: {
            status: 'left',
            coordinatorId: opts.actorId,
            coordinatorDecidedAt: now,
            licenseKept: true,
            ...(license ? { licenseId: license.id } : {}),
          },
        })
        if (decidida.count === 0) throw new Error('ALREADY_RESOLVED')
      } else {
        // La liberacion tambien es condicional: si la licencia ya estaba
        // liberada, la plaza fue devuelta por otra operacion y repetirla
        // produciria una doble liberacion.
        if (license) {
          const liberada = await tx.studentLicense.updateMany({
            where: { id: license.id, status: 'assigned' },
            data: {
              status: 'released',
              releasedAt: now,
              releasedById: opts.actorId,
              releaseReason: 'baja aprobada',
              currentGroupId: null,
              studentId: null,
            },
          })
          if (liberada.count === 0) throw new Error('ALREADY_RESOLVED')
        }
        const decidida = await tx.leaveRequest.updateMany({
          where: { id: request.id, status: 'teacher_authorized' },
          data: {
            status: license ? 'license_released' : 'left',
            coordinatorId: opts.actorId,
            coordinatorDecidedAt: now,
            licenseKept: false,
            ...(license ? { licenseId: license.id } : {}),
          },
        })
        if (decidida.count === 0) throw new Error('ALREADY_RESOLVED')
      }

      // En ambos casos el alumno deja el grupo académico.
      await tx.groupMember.deleteMany({
        where: { userId: request.studentId, groupId: request.groupId },
      })
    })
  } catch (e) {
    const reason = (e as Error).message
    if (reason !== 'ALREADY_RESOLVED') {
      logger.error('leave.resolve_unexpected_error', {
        request_id: opts.requestId, reason, actor_id: opts.actorId,
      })
    }
    fallo = reason === 'ALREADY_RESOLVED'
      ? 'La solicitud ya fue resuelta por otra operación'
      : 'No se pudo completar la decisión sobre la licencia'
  }

  if (fallo) return { ok: false, error: fallo }

  await audit(
    'leave.decided',
    {
      userId: opts.actorId,
      resourceType: 'leave_request',
      resourceId: request.id,
      metadata: { keepLicense: opts.keepLicense, studentId: request.studentId },
    },
    opts.cliente ?? db,
  )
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
  cliente?: DbCliente
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const c = opts.cliente ?? db
  const request = await c.leaveRequest.findUnique({ where: { id: opts.requestId } })
  if (!request) return { ok: false, error: 'Solicitud no encontrada' }
  if (request.status !== 'pending') {
    return { ok: false, error: 'La solicitud ya fue resuelta' }
  }

  const miembro = await c.groupMember.findUnique({
    where: { groupId_userId: { groupId: request.groupId, userId: opts.actorId } },
    select: { roleInGroup: true },
  })
  if (!miembro || miembro.roleInGroup !== 'maestro') {
    await audit(
      'leave.teacher_denied',
      {
        userId: opts.actorId,
        resourceType: 'leave_request',
        resourceId: request.id,
        metadata: { reason: 'not_group_teacher' },
      },
      opts.cliente ?? db,
    )
    return { ok: false, error: 'Sólo el docente del grupo decide esta solicitud' }
  }
  if (request.institutionId !== (await getInstitutionOf(opts.actorId, c))) {
    await audit(
      'leave.teacher_denied',
      {
        userId: opts.actorId,
        resourceType: 'leave_request',
        resourceId: request.id,
        metadata: { reason: 'institution_mismatch' },
      },
      opts.cliente ?? db,
    )
    return { ok: false, error: 'La solicitud pertenece a otra institución' }
  }

  // El estado se vuelve a comprobar al escribir: entre la lectura y la escritura
  // otra decision docente puede haber resuelto la misma solicitud, y una
  // transicion condicional evita que dos respuestas incompatibles se sobrescriban.
  // Las comprobaciones de rol y de pertenencia van antes, de modo que un docente
  // ajeno no puede provocar la transicion.
  const decidida = await c.leaveRequest.updateMany({
    where: { id: request.id, status: 'pending' },
    data: {
      status: opts.authorize ? 'teacher_authorized' : 'teacher_rejected',
      teacherId: opts.actorId,
      teacherDecidedAt: new Date(),
      teacherNote: opts.note ?? null,
    },
  })
  if (decidida.count === 0) {
    return { ok: false, error: 'La solicitud ya fue resuelta' }
  }

  await audit(
    'leave.teacher_decided',
    {
      userId: opts.actorId,
      resourceType: 'leave_request',
      resourceId: request.id,
      metadata: { authorize: opts.authorize },
    },
    opts.cliente ?? db,
  )
  return { ok: true }
}

/** Crea una solicitud de baja de grupo para un alumno. */
export async function createLeaveRequest(opts: {
  studentId: string
  groupId: string
  cliente?: DbCliente
}): Promise<{ ok: true; requestId: string } | { ok: false; error: string }> {
  const c = opts.cliente ?? db
  const membership = await c.groupMember.findUnique({
    where: { groupId_userId: { groupId: opts.groupId, userId: opts.studentId } },
  })
  if (!membership) return { ok: false, error: 'No perteneces a este grupo' }

  const existing = await c.leaveRequest.findFirst({
    where: { studentId: opts.studentId, groupId: opts.groupId, status: { in: ['pending', 'teacher_authorized'] } },
  })
  if (existing) return { ok: true, requestId: existing.id }

  const group = await c.group.findUnique({
    where: { id: opts.groupId },
    select: { institutionId: true },
  })
  if (!group?.institutionId) return { ok: false, error: 'El grupo no está vinculado a una institución' }

  const created = await c.leaveRequest
    .create({
      data: {
        institutionId: group.institutionId,
        studentId: opts.studentId,
        groupId: opts.groupId,
        status: 'pending',
      },
    })
    .catch(async error => {
      // Carrera benigna: otra peticion creo la misma solicitud entre la lectura
      // previa y el create. El indice unico parcial la rechaza y se devuelve la
      // fila existente, de modo que la operacion es idempotente.
      const code = (error as { code?: string }).code
      if (code !== 'P2002') throw error
      const duplicada = await c.leaveRequest.findFirst({
        where: {
          studentId: opts.studentId,
          groupId: opts.groupId,
          status: { in: ['pending', 'teacher_authorized'] },
        },
      })
      if (!duplicada) throw error
      return duplicada
    })

  await audit(
    'leave.requested',
    {
      userId: opts.studentId,
      resourceType: 'leave_request',
      resourceId: created.id,
      metadata: { groupId: opts.groupId },
    },
    opts.cliente ?? db,
  )
  return { ok: true, requestId: created.id }
}