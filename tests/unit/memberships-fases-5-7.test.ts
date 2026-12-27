// Fases 5, 6 y 7 del documento rector de membresías: licencias y plazas,
// prioridad institucional sobre Individual Pro y entitlements centralizados.
//
// Estas pruebas corren sobre la base aislada de `tests/setup.ts` y documentan
// las reglas comerciales del documento rector, no la implementación.
import { describe, test, expect, beforeEach } from 'vitest'
import {
  getInstitutionSeats, createEnrollmentRequest, approveEnrollmentRequest,
  rejectEnrollmentRequest, changeStudentGroup, createLeaveRequest,
  decideLeaveByTeacher, resolveLeaveRequest, getInstitutionOf,
} from '@/lib/licenses'
import {
  getEffectiveEntitlements, getAccessibleCurriculumLevels, freezeProForInstitution,
  releaseInstitutionMembership, getMembershipState, isCurriculumPublished,
} from '@/lib/memberships'
import { PLAN_CONFIG } from '@/lib/billing'
import { prisma } from '../setup'
import { hashPassword } from '@/lib/auth'
import {
  installReleaseFailpoint,
  releaseFailpointMessage,
  type ReleaseFailpoint,
} from '../membership-release-failpoint'

const PASSWORD = 'ClaveSegura#123'
const DAY_MS = 24 * 60 * 60 * 1000

async function seed(opts: { seats?: number; staffSeats?: number } = {}) {
  for (const name of ['STUDENT', 'COORDINADOR', 'MAESTRO', 'ADMIN']) {
    await prisma.role.upsert({ where: { name }, create: { name }, update: {} })
  }
  const passwordHash = await hashPassword(PASSWORD)

  async function user(email: string, name: string, roles: string[]) {
    return prisma.user.create({
      data: {
        email, name, passwordHash,
        userRoles: { create: roles.map(r => ({ role: { connect: { name: r } } })) },
        profile: { create: { cefrCurrent: 'A2' } },
      },
    })
  }

  const coordinator = await user('coord@mem.mx', 'Coord', ['STUDENT', 'COORDINADOR'])
  const teacher = await user('teacher@mem.mx', 'Teacher', ['STUDENT', 'MAESTRO'])
  const student1 = await user('a1@mem.mx', 'Alumno 1', ['STUDENT'])
  const student2 = await user('a2@mem.mx', 'Alumno 2', ['STUDENT'])
  const student3 = await user('a3@mem.mx', 'Alumno 3', ['STUDENT'])

  const institution = await prisma.institution.create({
    data: {
      name: 'Institucion Mem', verificationCode: 'AX-MEM-001', status: 'VERIFIED',
      verifiedAt: new Date(), seatsContracted: opts.seats ?? 2, staffSeats: opts.staffSeats ?? 3,
    },
  })

  for (const s of [coordinator, teacher, student1, student2, student3]) {
    await prisma.user.update({ where: { id: s.id }, data: { institutionId: institution.id } })
  }

  const groupA = await prisma.group.create({
    data: { name: 'Grupo A', coordinatorId: coordinator.id, institutionId: institution.id },
  })
  const groupB = await prisma.group.create({
    data: { name: 'Grupo B', coordinatorId: coordinator.id, institutionId: institution.id },
  })

  // El docente es miembro de ambos grupos: el paso docente de la baja solo puede
  // ejercerlo quien participa como docente en el grupo de la solicitud.
  for (const g of [groupA, groupB]) {
    await prisma.groupMember.create({
      data: { groupId: g.id, userId: teacher.id, roleInGroup: 'maestro' },
    })
  }

  return { coordinator, teacher, student1, student2, student3, institution, groupA, groupB }
}

// Fase 4 ? invariantes de congelacion, restauracion y su operacion remota.
// Estas pruebas cubren las propiedades que el flujo de negocios exige y que no
// estaban verificadas: idempotencia de ambos pasos, concurrencia real de la
// liberacion y atomicidad entre reactivacion local y cola remota.
describe('Fase 4: invariantes de congelacion y restauracion', () => {
  test('congelar dos veces no duplica la congelacion ni la operacion remota', async () => {
    const fx = await seed()
    const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } })
    await prisma.subscription.create({
      data: {
        userId: fx.student1.id,
        planId: pro.id,
        status: 'active',
        cadence: 'monthly',
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 45 * 86400000),
        mercadoPagoSubscriptionId: 'mp-congelar-idempotente',
      },
    })

    const primera = await freezeProForInstitution({
      actorId: fx.coordinator.id, userId: fx.student1.id, institutionId: fx.institution.id,
    })
    expect(primera.ok).toBe(true)

    // La segunda llamada es un rechazo de dominio, no una segunda congelacion:
    // el usuario ya tiene acceso institucional activo.
    const segunda = await freezeProForInstitution({
      actorId: fx.coordinator.id, userId: fx.student1.id, institutionId: fx.institution.id,
    })
    expect(segunda.ok).toBe(false)

    const membresias = await prisma.userMembership.count({
      where: { userId: fx.student1.id, isActive: true, kind: 'institutional' },
    })
    expect(membresias).toBe(1)

    // Exactamente una operacion remota encolada: la restriccion parcial del
    // esquema rechazaria una segunda, pero aqui se comprueba que el flujo no la
    // intenta siquiera.
    const operaciones = await prisma.operacionRemota.count({
      where: { referenciaRemota: 'mp-congelar-idempotente', estado: 'pendiente' },
    })
    expect(operaciones).toBe(1)
  })

  test('liberar dos veces no reactiva dos veces ni reanuda dos veces el cobro', async () => {
    const fx = await seed()
    const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } })
    await prisma.subscription.create({
      data: {
        userId: fx.student1.id,
        planId: pro.id,
        status: 'active',
        cadence: 'monthly',
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 45 * 86400000),
        mercadoPagoSubscriptionId: 'mp-liberar-idempotente',
      },
    })

    await freezeProForInstitution({
      actorId: fx.coordinator.id, userId: fx.student1.id, institutionId: fx.institution.id,
    })
    const primera = await releaseInstitutionMembership({
      actorId: fx.coordinator.id, userId: fx.student1.id,
    })
    expect(primera.ok).toBe(true)
    if (!primera.ok) return
    expect(primera.reactivated).toBe(true)

    const segunda = await releaseInstitutionMembership({
      actorId: fx.coordinator.id, userId: fx.student1.id,
    })
    expect(segunda.ok).toBe(false)

    const activas = await prisma.userMembership.count({
      where: { userId: fx.student1.id, isActive: true, kind: 'commercial' },
    })
    expect(activas).toBe(1)
    expect(await prisma.operacionRemota.count({
      where: { referenciaRemota: 'mp-liberar-idempotente', operacion: 'reactivar' },
    })).toBe(1)
    expect(await prisma.auditLog.count({
      where: {
        action: 'membership.institutional_released',
        resourceId: fx.student1.id,
      },
    })).toBe(1)
  })

  test('dos liberaciones concurrentes reactivan una sola vez', async () => {
    const fx = await seed()
    const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } })
    await prisma.subscription.create({
      data: {
        userId: fx.student1.id,
        planId: pro.id,
        status: 'active',
        cadence: 'monthly',
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 45 * 86400000),
        mercadoPagoSubscriptionId: 'mp-liberar-concurrente',
      },
    })

    await freezeProForInstitution({
      actorId: fx.coordinator.id, userId: fx.student1.id, institutionId: fx.institution.id,
    })

    // Ambas leen la misma membresia activa. La transicion condicionada al
    // estado activo (isActive: true) debe dejar que solo una escriba.
    const [a, b] = await Promise.all([
      releaseInstitutionMembership({ actorId: fx.coordinator.id, userId: fx.student1.id }),
      releaseInstitutionMembership({ actorId: fx.coordinator.id, userId: fx.student1.id }),
    ])

    const exitosas = [a, b].filter(r => r.ok).length
    expect(exitosas).toBe(1)
    expect([a, b].filter(r => !r.ok)).toHaveLength(1)

    const comerciales = await prisma.userMembership.count({
      where: { userId: fx.student1.id, isActive: true, kind: 'commercial' },
    })
    expect(comerciales).toBe(1)
    expect(await prisma.userMembership.count({
      where: { userId: fx.student1.id, isActive: true, kind: 'institutional' },
    })).toBe(0)

    const reactivaciones = await prisma.operacionRemota.count({
      where: { referenciaRemota: 'mp-liberar-concurrente', operacion: 'reactivar' },
    })
    expect(reactivaciones).toBe(1)
    expect(await prisma.auditLog.count({
      where: {
        action: 'membership.institutional_released',
        resourceId: fx.student1.id,
      },
    })).toBe(1)
  })

  test('la reactivacion local y su operacion remota confirman juntas', async () => {
    const fx = await seed()
    const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } })
    await prisma.subscription.create({
      data: {
        userId: fx.student1.id,
        planId: pro.id,
        status: 'active',
        cadence: 'monthly',
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 45 * 86400000),
        mercadoPagoSubscriptionId: 'mp-liberar-atomica',
      },
    })

    await freezeProForInstitution({
      actorId: fx.coordinator.id, userId: fx.student1.id, institutionId: fx.institution.id,
    })
    const fetchOriginal = globalThis.fetch
    let fetchCalls = 0
    globalThis.fetch = async () => {
      fetchCalls++
      return new Response('{}', { status: 200 })
    }
    let res: Awaited<ReturnType<typeof releaseInstitutionMembership>>
    try {
      res = await releaseInstitutionMembership({
        actorId: fx.coordinator.id, userId: fx.student1.id,
      })
    } finally {
      globalThis.fetch = fetchOriginal
    }
    expect(fetchCalls).toBe(0)
    expect(res.ok).toBe(true)
    if (!res.ok) return

    // El resultado declara la operacion remota como pendiente: noafirma una
    // reanudacion que el proveedor todavia no confirmo.
    expect(res.operacionRemotaId).not.toBeNull()
    expect(res.reanudacionRemotaEstado).toBe('pendiente')

    const operacion = await prisma.operacionRemota.findUniqueOrThrow({
      where: { id: res.operacionRemotaId! },
    })
    expect(operacion.operacion).toBe('reactivar')
    expect(operacion.estado).toBe('pendiente')
    expect(operacion.referenciaRemota).toBe('mp-liberar-atomica')

    // La suscripcion ya quedo reactivada localmente: las dos mitades avanzan
    // juntas en la misma transaccion.
    const sub = await prisma.subscription.findFirstOrThrow({
      where: { userId: fx.student1.id },
    })
    expect(sub.status).toBe('active')
    expect(sub.frozenRemainingDays).toBeNull()
  })

  test('congelar y liberar deja la suscripcion en el estado exacto previo', async () => {
    const fx = await seed()
    const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } })
    const finOriginal = new Date(Date.now() + 45 * 86400000)
    const sub = await prisma.subscription.create({
      data: {
        userId: fx.student1.id,
        planId: pro.id,
        status: 'active',
        cadence: 'monthly',
        currentPeriodStart: new Date(),
        currentPeriodEnd: finOriginal,
        autoRenew: false,
        mercadoPagoSubscriptionId: 'mp-conservacion',
      },
    })

    await freezeProForInstitution({
      actorId: fx.coordinator.id, userId: fx.student1.id, institutionId: fx.institution.id,
    })
    // Durante la afiliacion el cobro automatico se desactiva y el periodo se
    // recorta a los dias restantes: asi el ciclo interno no lo cobra.
    const congelada = await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })
    expect(congelada.status).toBe('frozen')
    expect(congelada.autoRenew).toBe(false)
    expect(congelada.frozenRemainingDays).toBe(45)
    expect(congelada.frozenOriginalEnd?.getTime()).toBe(finOriginal.getTime())

    await releaseInstitutionMembership({ actorId: fx.coordinator.id, userId: fx.student1.id })

    // La preferencia previa se restaura exactamente: un autoRenew desactivado
    // por el usuario no debe volver activado sin su consentimiento.
    const restaurada = await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })
    expect(restaurada.status).toBe('active')
    expect(restaurada.autoRenew).toBe(false)
    expect(restaurada.frozenAt).toBeNull()
    expect(restaurada.frozenRemainingDays).toBeNull()
    expect(restaurada.frozenAutoRenew).toBeNull()
  })
})

describe('liberacion institucional transaccional', () => {
  const failpoints: ReleaseFailpoint[] = [
    'institutional-revocation',
    'subscription-restoration',
    'commercial-membership',
    'audit-log',
    'remote-outbox',
  ]

  test.each(failpoints)('revierte todos los cambios si falla %s', async point => {
    const fx = await seed()
    const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } })
    const subscription = await prisma.subscription.create({
      data: {
        userId: fx.student1.id,
        planId: pro.id,
        status: 'active',
        cadence: 'monthly',
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 45 * DAY_MS),
        mercadoPagoSubscriptionId: `mp-release-${point}`,
      },
    })
    await freezeProForInstitution({
      actorId: fx.coordinator.id,
      userId: fx.student1.id,
      institutionId: fx.institution.id,
    })

    const institutional = await prisma.userMembership.findFirstOrThrow({
      where: { userId: fx.student1.id, kind: 'institutional', isActive: true },
    })
    const auditCount = await prisma.auditLog.count({
      where: {
        action: 'membership.institutional_released',
        resourceId: fx.student1.id,
      },
    })
    const removeFailpoint = await installReleaseFailpoint(
      prisma,
      'sqlite',
      point,
      {
        institutionalMembershipId: institutional.id,
        subscriptionId: subscription.id,
        userId: fx.student1.id,
      },
    )
    const fetchOriginal = globalThis.fetch
    let fetchCalls = 0
    globalThis.fetch = async () => {
      fetchCalls++
      return new Response('{}', { status: 200 })
    }

    try {
      await expect(releaseInstitutionMembership({
        actorId: fx.coordinator.id,
        userId: fx.student1.id,
      })).rejects.toThrow(releaseFailpointMessage(point))
    } finally {
      globalThis.fetch = fetchOriginal
      await removeFailpoint()
    }

    expect(fetchCalls).toBe(0)
    const stillInstitutional = await prisma.userMembership.findUniqueOrThrow({
      where: { id: institutional.id },
    })
    const stillFrozen = await prisma.subscription.findUniqueOrThrow({
      where: { id: subscription.id },
    })
    expect(stillInstitutional.isActive).toBe(true)
    expect(stillInstitutional.endsAt).toBeNull()
    expect(stillFrozen.status).toBe('frozen')
    expect(stillFrozen.frozenRemainingDays).toBeGreaterThan(0)
    expect(await prisma.userMembership.count({
      where: { userId: fx.student1.id, kind: 'commercial', isActive: true },
    })).toBe(0)
    expect(await prisma.auditLog.count({
      where: {
        action: 'membership.institutional_released',
        resourceId: fx.student1.id,
      },
    })).toBe(auditCount)
    expect(await prisma.operacionRemota.count({
      where: { subscriptionId: subscription.id, operacion: 'reactivar' },
    })).toBe(0)
  })
})

describe('Fase 5: licencias y plazas', () => {
  test('una solicitud pendiente no consume licencia', async () => {
    const fx = await seed({ seats: 2 })
    const seatsBefore = await getInstitutionSeats(fx.institution.id)

    const req = await createEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, studentId: fx.student1.id,
    })
    expect(req.ok).toBe(true)

    const seatsAfter = await getInstitutionSeats(fx.institution.id)
    expect(seatsAfter!.assigned).toBe(seatsBefore!.assigned)
    expect(seatsAfter!.available).toBe(seatsBefore!.available)
    expect(seatsAfter!.pendingRequests).toBe(1)
  })

  test('la aprobacion consume una plaza y crea la membresia de grupo', async () => {
    const fx = await seed({ seats: 2 })
    const req = await createEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, studentId: fx.student1.id,
    })
    if (!req.ok) throw new Error('setup')

    const res = await approveEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id,
      requestId: req.requestId, groupId: fx.groupA.id,
    })
    expect(res.ok).toBe(true)

    const seats = await getInstitutionSeats(fx.institution.id)
    expect(seats!.assigned).toBe(1)
    expect(seats!.available).toBe(1)

    const membership = await prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId: fx.groupA.id, userId: fx.student1.id } },
    })
    expect(membership).not.toBeNull()
    expect(membership!.roleInGroup).toBe('student')
  })

  test('sin plazas la aprobacion se rechaza y no deja registros parciales', async () => {
    const fx = await seed({ seats: 1 })
    const r1 = await createEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, studentId: fx.student1.id,
    })
    if (!r1.ok) throw new Error('setup')
    const ok = await approveEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, requestId: r1.requestId,
    })
    expect(ok.ok).toBe(true)

    const r2 = await createEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, studentId: fx.student2.id,
    })
    if (!r2.ok) throw new Error('setup')
    const fail = await approveEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, requestId: r2.requestId,
    })
    expect(fail.ok).toBe(false)
    if (!fail.ok) expect(fail.error).toContain('No hay plazas')

    const after = await prisma.enrollmentRequest.findUniqueOrThrow({ where: { id: r2.requestId } })
    expect(after.status).toBe('rejected')
    expect(after.decisionNote).toContain('Sin plazas')
    const licenses = await prisma.studentLicense.count({ where: { studentId: fx.student2.id } })
    expect(licenses).toBe(0)
  })

  test('un alumno no puede tener dos licencias activas en la misma institucion', async () => {
    const fx = await seed({ seats: 2 })
    const r1 = await createEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, studentId: fx.student1.id,
    })
    if (!r1.ok) throw new Error('setup')
    await approveEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, requestId: r1.requestId,
    })

    // La misma persona vuelve a entrar por otra via: solicitud duplicada.
    const again = await createEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, studentId: fx.student1.id,
    })
    expect(again.ok).toBe(false)
  })

  test('la solicitud rechazada nunca asigna licencia', async () => {
    const fx = await seed()
    const req = await createEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, studentId: fx.student1.id,
    })
    if (!req.ok) throw new Error('setup')

    const res = await rejectEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id,
      requestId: req.requestId, note: 'Documentacion incompleta',
    })
    expect(res.ok).toBe(true)
    const after = await prisma.enrollmentRequest.findUniqueOrThrow({ where: { id: req.requestId } })
    expect(after.status).toBe('rejected')
    expect(after.decidedById).toBe(fx.coordinator.id)
    expect(await prisma.studentLicense.count({ where: { studentId: fx.student1.id } })).toBe(0)
  })

  test('cambiar de grupo no consume una segunda licencia', async () => {
    const fx = await seed({ seats: 1 })
    const req = await createEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, studentId: fx.student1.id,
    })
    if (!req.ok) throw new Error('setup')
    await approveEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id,
      requestId: req.requestId, groupId: fx.groupA.id,
    })

    const res = await changeStudentGroup({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id,
      studentId: fx.student1.id, newGroupId: fx.groupB.id,
    })
    expect(res.ok).toBe(true)

    const seats = await getInstitutionSeats(fx.institution.id)
    expect(seats!.assigned).toBe(1)
    expect(seats!.available).toBe(0)

    const memberships = await prisma.groupMember.findMany({ where: { userId: fx.student1.id } })
    expect(memberships).toHaveLength(1)
    expect(memberships[0].groupId).toBe(fx.groupB.id)
  })

  test('no se puede mover un alumno a un grupo de otra institucion', async () => {
    const fx = await seed({ seats: 1 })
    const req = await createEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, studentId: fx.student1.id,
    })
    if (!req.ok) throw new Error('setup')
    await approveEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, requestId: req.requestId,
    })

    const other = await prisma.institution.create({
      data: { name: 'Otra', verificationCode: 'AX-MEM-999', status: 'VERIFIED', verifiedAt: new Date() },
    })
    const foreign = await prisma.group.create({
      data: { name: 'Grupo Ajeno', coordinatorId: fx.coordinator.id, institutionId: other.id },
    })

    const res = await changeStudentGroup({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id,
      studentId: fx.student1.id, newGroupId: foreign.id,
    })
    expect(res.ok).toBe(false)
  })

  test('salir del grupo y liberar la licencia son operaciones distintas', async () => {
    const fx = await seed({ seats: 1 })
    const req = await createEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, studentId: fx.student1.id,
    })
    if (!req.ok) throw new Error('setup')
    await approveEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id,
      requestId: req.requestId, groupId: fx.groupA.id,
    })

    const leave = await createLeaveRequest({ studentId: fx.student1.id, groupId: fx.groupA.id })
    if (!leave.ok) throw new Error('setup')

    // Paso 1: el docente autoriza la salida del grupo.
    const t = await decideLeaveByTeacher({ actorId: fx.teacher.id, requestId: leave.requestId, authorize: true })
    expect(t.ok).toBe(true)

    // Paso 2: el coordinador decide CONSERVAR la licencia.
    const keep = await resolveLeaveRequest({
      actorId: fx.coordinator.id, actorRoles: ['COORDINADOR'], requestId: leave.requestId, keepLicense: true,
    })
    expect(keep.ok).toBe(true)

    const seats = await getInstitutionSeats(fx.institution.id)
    expect(seats!.assigned).toBe(1) // la licencia sigue asignada

    const inGroup = await prisma.groupMember.findMany({ where: { userId: fx.student1.id } })
    expect(inGroup).toHaveLength(0) // pero salió del grupo
  })

  test('el coordinador puede liberar la licencia y la plaza vuelve a estar disponible', async () => {
    const fx = await seed({ seats: 1 })
    const req = await createEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, studentId: fx.student2.id,
    })
    if (!req.ok) throw new Error('setup')
    await approveEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id,
      requestId: req.requestId, groupId: fx.groupA.id,
    })

    const leave = await createLeaveRequest({ studentId: fx.student2.id, groupId: fx.groupA.id })
    if (!leave.ok) throw new Error('setup')
    await decideLeaveByTeacher({ actorId: fx.teacher.id, requestId: leave.requestId, authorize: true })
    const rel = await resolveLeaveRequest({
      actorId: fx.coordinator.id, actorRoles: ['COORDINADOR'], requestId: leave.requestId, keepLicense: false,
    })
    expect(rel.ok).toBe(true)

    const seats = await getInstitutionSeats(fx.institution.id)
    expect(seats!.assigned).toBe(0)
    expect(seats!.available).toBe(1)

    const license = await prisma.studentLicense.findFirst({ where: { institutionId: fx.institution.id } })
    expect(license!.status).toBe('released')
    expect(license!.releasedById).toBe(fx.coordinator.id)
    expect(license!.releasedAt).not.toBeNull()
    expect(license!.studentId).toBeNull()
  })

  test('la liberacion requiere autorizacion previa del docente', async () => {
    const fx = await seed()
    const req = await createEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, studentId: fx.student1.id,
    })
    if (!req.ok) throw new Error('setup')
    // La aprobacion matricula en el grupo: sin eso no hay salida que autorizar.
    await approveEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id,
      requestId: req.requestId, groupId: fx.groupB.id,
    })

    const leave = await createLeaveRequest({ studentId: fx.student1.id, groupId: fx.groupB.id })
    if (!leave.ok) throw new Error('setup')

    const tooEarly = await resolveLeaveRequest({
      actorId: fx.coordinator.id, actorRoles: ['COORDINADOR'], requestId: leave.requestId, keepLicense: false,
    })
    expect(tooEarly.ok).toBe(false)
    if (!tooEarly.ok) expect(tooEarly.error).toContain('docente')
  })

  test('coordinadores y maestros no consumen licencias de estudiante', async () => {
    const fx = await seed({ seats: 0, staffSeats: 3 })
    const seats = await getInstitutionSeats(fx.institution.id)
    expect(seats!.seatsContracted).toBe(0)
    expect(seats!.staffSeats).toBe(3)

    // El personal puede trabajar sin plazas de estudiante emitidas.
    expect(await getInstitutionOf(fx.coordinator.id)).toBe(fx.institution.id)
    expect(await prisma.studentLicense.count({ where: { institutionId: fx.institution.id } })).toBe(0)
  })

  test('la aprobacion valida que el grupo sea de la misma institucion', async () => {
    const fx = await seed()
    const req = await createEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id, studentId: fx.student1.id,
    })
    if (!req.ok) throw new Error('setup')

    const other = await prisma.institution.create({
      data: { name: 'Ajena', verificationCode: 'AX-MEM-AJENA', status: 'VERIFIED', verifiedAt: new Date() },
    })
    const foreignGroup = await prisma.group.create({
      data: { name: 'Ajeno', coordinatorId: fx.coordinator.id, institutionId: other.id },
    })

    const res = await approveEnrollmentRequest({
      actorId: fx.coordinator.id, actorInstitutionId: fx.institution.id,
      requestId: req.requestId, groupId: foreignGroup.id,
    })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toContain('no pertenece a esta institución')
  })
})

describe('Fase 6: prioridad institucional sobre Individual Pro', () => {
  test('la auditoria de aprobacion registra que Pro quedo congelado', async () => {
    const fx = await seed()
    const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } })
    await prisma.subscription.create({
      data: {
        userId: fx.student1.id,
        planId: pro.id,
        status: 'active',
        cadence: 'monthly',
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 45 * DAY_MS),
      },
    })
    const solicitud = await createEnrollmentRequest({
      actorId: fx.coordinator.id,
      actorInstitutionId: fx.institution.id,
      studentId: fx.student1.id,
    })
    if (!solicitud.ok) throw new Error('setup')

    const resultado = await approveEnrollmentRequest({
      actorId: fx.coordinator.id,
      actorInstitutionId: fx.institution.id,
      requestId: solicitud.requestId,
    })
    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return

    const auditoria = await prisma.auditLog.findFirstOrThrow({
      where: {
        action: 'enrollment.approved',
        resourceType: 'student_license',
        resourceId: resultado.licenseId,
      },
    })
    expect(JSON.parse(auditoria.metadataJson ?? '{}')).toMatchObject({
      requestId: solicitud.requestId,
      studentId: fx.student1.id,
      proFrozen: true,
    })
  })

  test('la afiliacion institucional congela Pro conservando el tiempo restante', async () => {
    const fx = await seed()
    const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } })
    const endsAt = new Date(Date.now() + 45 * 24 * 60 * 60 * 1000)
    await prisma.subscription.create({
      data: {
        userId: fx.student1.id, planId: pro.id, status: 'active', cadence: 'monthly',
        currentPeriodStart: new Date(), currentPeriodEnd: endsAt,
      },
    })

    const res = await freezeProForInstitution({
      actorId: fx.coordinator.id, userId: fx.student1.id, institutionId: fx.institution.id,
    })
    expect(res.ok).toBe(true)

    // La suscripción NO se eliminó ni canceló: queda congelada y conserva
    // el periodo restante en frozenRemainingDays en lugar de currentPeriodEnd,
    // para que el ciclo de renovación no la intente cobrar durante la
    // afiliación institucional.
    const sub = await prisma.subscription.findFirstOrThrow({ where: { userId: fx.student1.id } })
    expect(sub.status).toBe('frozen')
    expect(sub.frozenRemainingDays).toBe(45)
    expect(sub.frozenOriginalEnd?.getTime()).toBe(endsAt.getTime())

    const frozen = await prisma.userMembership.findFirstOrThrow({
      where: { userId: fx.student1.id, isActive: true },
    })
    expect(frozen.kind).toBe('institutional')
    expect(frozen.frozenSubscriptionId).toBe(sub.id)
    expect(frozen.frozenRemainingDays).toBe(45)
  })

  test('mientras la institucion esta activa el usuario usa sus entitlements', async () => {
    const fx = await seed({ seats: 5 })
    const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } })
    await prisma.subscription.create({
      data: {
        userId: fx.student2.id, planId: pro.id, status: 'active', cadence: 'monthly',
        currentPeriodStart: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
      },
    })

    await freezeProForInstitution({
      actorId: fx.coordinator.id, userId: fx.student2.id, institutionId: fx.institution.id,
    })

    const state = await getMembershipState(fx.student2.id)
    expect(state.kind).toBe('institutional')
    expect(state.frozen).toBe(true)

    const entitlements = await getEffectiveEntitlements(fx.student2.id)
    expect(entitlements.source).toBe('institution')
  })

  test('reactiva Pro si la suscripcion seguia vigente y no fue cancelada', async () => {
    const fx = await seed()
    const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } })
    const endsAt = new Date(Date.now() + 45 * 24 * 60 * 60 * 1000)
    const sub = await prisma.subscription.create({
      data: {
        userId: fx.student3.id, planId: pro.id, status: 'active', cadence: 'monthly',
        currentPeriodStart: new Date(), currentPeriodEnd: endsAt,
      },
    })

    await freezeProForInstitution({
      actorId: fx.coordinator.id, userId: fx.student3.id, institutionId: fx.institution.id,
    })
    const res = await releaseInstitutionMembership({ actorId: fx.coordinator.id, userId: fx.student3.id })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.reactivated).toBe(true)

    const state = await getMembershipState(fx.student3.id)
    expect(state.kind).toBe('commercial')

    // El tiempo remanente se conserva: se restaura a partir de la liberacion,
    // no desde la fecha original, que ya estaria agotada en una afiliacion larga.
    const after = await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })
    const dias = Math.round((after.currentPeriodEnd.getTime() - Date.now()) / (24 * 60 * 60 * 1000))
    expect(dias).toBeGreaterThan(44)
    expect(dias).toBeLessThan(46)
    expect(after.autoRenew).toBe(true)
  })

  test('no reactiva una suscripcion cancelada durante la congelacion', async () => {
    const fx = await seed()
    const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } })
    const sub = await prisma.subscription.create({
      data: {
        userId: fx.student1.id, planId: pro.id, status: 'active', cadence: 'monthly',
        currentPeriodStart: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
      },
    })

    await freezeProForInstitution({
      actorId: fx.coordinator.id, userId: fx.student1.id, institutionId: fx.institution.id,
    })

    // Usuario cancela durante la congelación.
    await prisma.subscription.update({ where: { id: sub.id }, data: { status: 'canceled' } })

    const res = await releaseInstitutionMembership({ actorId: fx.coordinator.id, userId: fx.student1.id })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.reactivated).toBe(false)

    const state = await getMembershipState(fx.student1.id)
    expect(state.kind).toBe('free')
  })

  test('no reactiva una suscripcion que vencio durante la congelacion', async () => {
    const fx = await seed()
    const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } })
    // Fecha fija: la comparacion de despues no depende de cuando corrio el test.
    const periodEnd = new Date(Date.now() - 10 * 86400000)
    const sub = await prisma.subscription.create({
      data: {
        userId: fx.student2.id, planId: pro.id, status: 'active', cadence: 'monthly',
        currentPeriodStart: new Date(Date.now() - 40 * 86400000),
        currentPeriodEnd: periodEnd,
      },
    })

    await freezeProForInstitution({
      actorId: fx.coordinator.id, userId: fx.student2.id, institutionId: fx.institution.id,
    })
    const res = await releaseInstitutionMembership({ actorId: fx.coordinator.id, userId: fx.student2.id })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.reactivated).toBe(false)

    // La vía institucional se cerró y no se dejó membresía comercial activa.
    const active = await prisma.userMembership.findMany({
      where: { userId: fx.student2.id, isActive: true },
    })
    expect(active).toHaveLength(0)

    // El registro de la suscripción no se destruye: queda congelada sin días
    // remanentes, de modo que la restauración no reanude cobros ni acceso.
    const after = await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })
    expect(after.status).toBe('frozen')
    expect(after.frozenRemainingDays).toBe(0)
    expect(after.currentPeriodEnd.getTime()).toBe(periodEnd.getTime())

    // Sin embargo el acceso efectivo no es comercial: el ciclo ya venció.
    const state = await getMembershipState(fx.student2.id)
    expect(state.status).not.toBe('pro')
  })

  test('sin suscripcion previa, la liberacion deja el acceso gratuito', async () => {
    const fx = await seed()
    await freezeProForInstitution({
      actorId: fx.coordinator.id, userId: fx.student3.id, institutionId: fx.institution.id,
    })
    const res = await releaseInstitutionMembership({ actorId: fx.coordinator.id, userId: fx.student3.id })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.reactivated).toBe(false)
    expect((await getMembershipState(fx.student3.id)).kind).toBe('free')
  })

  test('no permite dos afiliaciones institucionales activas', async () => {
    const fx = await seed()
    await freezeProForInstitution({
      actorId: fx.coordinator.id, userId: fx.student1.id, institutionId: fx.institution.id,
    })
    const second = await freezeProForInstitution({
      actorId: fx.coordinator.id, userId: fx.student1.id, institutionId: fx.institution.id,
    })
    expect(second.ok).toBe(false)
    if (!second.ok) expect(second.error).toContain('ya tiene acceso institucional')
  })
})

describe('Fase 7: entitlements centralizados', () => {
  test('el acceso gratuito tiene el techo del plan basico y sin funciones Pro', async () => {
    const fx = await seed()
    const e = await getEffectiveEntitlements(fx.student1.id)
    expect(e.source).toBe('free')
    expect(e.planCode).toBe('basico')
    expect(e.maxSessionsPerMonth).toBe(PLAN_CONFIG.basico.features.maxSessionsPerMonth)
    expect(e.professionalStudioEnabled).toBe(false)
    expect(e.voiceEnabled).toBe(false)
    expect(e.ragEnabled).toBe(false)
    expect(e.b2Commercial).toBe(false)
  })

  test('Individual Pro mantiene sus funciones sin duplicar PLAN_CONFIG', async () => {
    const fx = await seed()
    const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } })
    await prisma.subscription.create({
      data: {
        userId: fx.student2.id, planId: pro.id, status: 'active', cadence: 'monthly',
        currentPeriodStart: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
      },
    })
    const e = await getEffectiveEntitlements(fx.student2.id)
    expect(e.planCode).toBe('pro')
    expect(e.professionalStudioEnabled).toBe(true)
    expect(e.voiceEnabled).toBe(PLAN_CONFIG.pro.features.voiceEnabled)
    expect(e.b2Commercial).toBe(true)
  })

  test('Enterprise no concede B2 ni niveles no publicados (regla 4.6)', async () => {
    const fx = await seed({ seats: 5 })
    const ent = await getEffectiveEntitlements(fx.coordinator.id)
    // La institucion esta activa con plazas emitidas.
    expect(ent.source).toBe('institution')
    expect(ent.curriculumLevels).toEqual(['A1', 'A2', 'B1'])
    expect(ent.b2Commercial).toBe(false)
    expect(ent.b2ContentAvailable).toBe(false)
  })

  test('el contenido B2 no esta publicado: no se concede acceso', async () => {
    expect(isCurriculumPublished('B1')).toBe(true)
    expect(isCurriculumPublished('B2')).toBe(false)
    expect(isCurriculumPublished('C1')).toBe(false)

    const fx = await seed()
    const levels = await getAccessibleCurriculumLevels(fx.student1.id)
    expect(levels).toEqual(['A1', 'A2', 'B1'])
    expect(levels).not.toContain('B2')
  })

  test('el usuario solo ve niveles publicados aunque el plan los incluya', async () => {
    const fx = await seed()
    const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } })
    await prisma.subscription.create({
      data: {
        userId: fx.student1.id, planId: pro.id, status: 'active', cadence: 'monthly',
        currentPeriodStart: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
      },
    })
    const e = await getEffectiveEntitlements(fx.student1.id)
    expect(e.b2Commercial).toBe(true) // derecho comercial
    expect(e.b2ContentAvailable).toBe(false) // pero sin contenido publicado
    const levels = await getAccessibleCurriculumLevels(fx.student1.id)
    expect(levels).toEqual(['A1', 'A2', 'B1'])
  })

  test('una institucion sin plazas emitidas no opera como institucional', async () => {
    const fx = await seed({ seats: 0 })
    const e = await getEffectiveEntitlements(fx.coordinator.id)
    expect(e.source).toBe('institution')
    expect(e.teamEnabled).toBe(false)
    expect(e.curriculumLevels).toEqual(['A1', 'A2', 'B1'])
  })

  test('un trial vencido cae al acceso gratuito', async () => {
    const fx = await seed()
    const pro = await prisma.plan.findUniqueOrThrow({ where: { code: 'pro' } })
    await prisma.subscription.create({
      data: {
        userId: fx.student3.id, planId: pro.id, status: 'trialing', cadence: 'monthly',
        currentPeriodStart: new Date(Date.now() - 20 * 86400000),
        currentPeriodEnd: new Date(Date.now() - 1 * 86400000),
      },
    })
    const e = await getEffectiveEntitlements(fx.student3.id)
    expect(e.source).toBe('free')
    expect(e.professionalStudioEnabled).toBe(false)
  })
})