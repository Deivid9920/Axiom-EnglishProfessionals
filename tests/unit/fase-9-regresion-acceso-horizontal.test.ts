import { describe, expect, test } from 'vitest'
import { prisma } from '../setup'
import { hashPassword } from '@/lib/auth'
import { createGroup, addMember, bulkAddMembers } from '@/lib/coordinator'
import { decideLeaveByTeacher, createLeaveRequest, approveEnrollmentRequest, isDomainRejection } from '@/lib/licenses'

/**
 * Fase 9 (regresion) — Acceso horizontal detectado en la auditoria independiente.
 *
 * Cada prueba cubre una correccion concreta y fallaria sin ella:
 *   1. createGroup acepta solo la institucion del actor.
 *   2. addMember / bulkAddMembers rechazan cuentas de otra institucion.
 *   3. decideLeaveByTeacher exige ser docente del grupo y misma institucion.
 *   4. un fallo transitorio en la aprobacion no cancela una matricula legitima.
 */

const id = (p: string) => `f9r-${p}-${Math.random().toString(36).slice(2, 10)}`

async function creaInstitucion(nombre: string, seatsContracted = 0) {
  const codigo = `F9R-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
  return prisma.institution.create({
    data: {
      name: nombre,
      verificationCode: codigo,
      status: 'VERIFIED',
      verifiedAt: new Date(),
      seatsContracted,
    },
  })
}

async function creaUsuario(nombre: string, institutionId: string | null, rol?: string) {
  const email = `${nombre}-${Math.random().toString(36).slice(2, 8)}@f9r.mx`
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await hashPassword('test-password-f9r-synthetic-0000'),
      name: nombre,
      institutionId,
      emailVerifiedAt: new Date(),
    },
  })
  if (rol) {
    const r = await prisma.role.findUnique({ where: { name: rol } })
    if (r) await prisma.userRole.create({ data: { userId: user.id, roleId: r.id } })
  }
  return user
}

async function creaMaestro(nombre: string, institutionId: string) {
  const user = await creaUsuario(nombre, institutionId)
  const rol = await prisma.role.findUnique({ where: { name: 'MAESTRO' } })
  if (rol) await prisma.userRole.create({ data: { userId: user.id, roleId: rol.id } })
  return user
}

describe('Regresion de acceso horizontal (auditoria independiente)', () => {
  test('1. createGroup rechaza una institucion ajena al actor', async () => {
    const propia = await creaInstitucion('F9R propia')
    const ajena = await creaInstitucion('F9R ajena')
    const coordinador = await creaUsuario(`coord-${id('a')}`, propia.id, 'COORDINADOR')

    const denegado = await createGroup({
      coordinatorId: coordinador.id,
      name: 'Grupo en institucion ajena',
      institutionId: ajena.id,
      actorRoles: ['COORDINADOR'],
    })
    expect(denegado.ok).toBe(false)
    if (!denegado.ok) expect(denegado.error).toMatch(/no corresponde a tu cuenta/)

    const permitido = await createGroup({
      coordinatorId: coordinador.id,
      name: 'Grupo en mi institucion',
      institutionId: propia.id,
      actorRoles: ['COORDINADOR'],
    })
    expect(permitido.ok).toBe(true)
  })

  test('2. addMember y bulkAddMembers rechazan cuentas de otra institucion', async () => {
    const inst = await creaInstitucion('F9R grupo')
    const coordinador = await creaUsuario(`coord-${id('b')}`, inst.id, 'COORDINADOR')
    const grupo = await createGroup({
      coordinatorId: coordinador.id,
      name: 'Grupo aislado',
      institutionId: inst.id,
      actorRoles: ['COORDINADOR'],
    })
    expect(grupo.ok).toBe(true)
    if (!grupo.ok) return

    // Cuenta ajena a la institucion del grupo.
    const otraInst = await creaInstitucion('F9R otra')
    const intruso = await creaUsuario(`intruso-${id('b')}`, otraInst.id)

    const individual = await addMember({
      coordinatorId: coordinador.id,
      groupId: grupo.groupId,
      email: intruso.email,
      roleInGroup: 'student',
    })
    expect(individual.ok).toBe(false)
    if (!individual.ok) expect(individual.error).toMatch(/no pertenece a la institucion/)

    const masivo = await bulkAddMembers({
      coordinatorId: coordinador.id,
      groupId: grupo.groupId,
      entries: [{ email: intruso.email, roleInGroup: 'student' }],
    })
    expect(masivo.ok).toBe(true)
    if (masivo.ok) {
      expect(masivo.results[0].status).toBe('error')
      expect(masivo.results[0].message).toMatch(/no pertenece a la institucion/)
    }
  })

  test('3. decideLeaveByTeacher solo actua sobre el grupo donde se es docente', async () => {
    const inst = await creaInstitucion('F9R leave')
    const coordinador = await creaUsuario(`coord-${id('c')}`, inst.id, 'COORDINADOR')
    const grupo = await createGroup({
      coordinatorId: coordinador.id,
      name: 'Grupo docente',
      institutionId: inst.id,
      actorRoles: ['COORDINADOR'],
    })
    expect(grupo.ok).toBe(true)
    if (!grupo.ok) return

    const docente = await creaMaestro(`maestro-${id('c')}`, inst.id)
    const alumno = await creaUsuario(`alumno-${id('c')}`, inst.id)

    await prisma.groupMember.create({
      data: { groupId: grupo.groupId, userId: docente.id, roleInGroup: 'maestro' },
    })
    await prisma.groupMember.create({
      data: { groupId: grupo.groupId, userId: alumno.id, roleInGroup: 'student' },
    })

    // Un docente de la misma institucion que no pertenece al grupo no puede decidir.
    const otroDocente = await creaMaestro(`maestro-otro-${id('c')}`, inst.id)
    const solicitud = await createLeaveRequest({ studentId: alumno.id, groupId: grupo.groupId })
    expect(solicitud.ok).toBe(true)
    if (!solicitud.ok) return

    const ajeno = await decideLeaveByTeacher({
      actorId: otroDocente.id,
      requestId: solicitud.requestId,
      authorize: true,
    })
    expect(ajeno.ok).toBe(false)
    if (!ajeno.ok) expect(ajeno.error).toMatch(/docente del grupo/)

    await prisma.leaveRequest.update({
      where: { id: solicitud.requestId },
      data: { status: 'pending' },
    })

    // El docente real del grupo si puede.
    const propio = await decideLeaveByTeacher({
      actorId: docente.id,
      requestId: solicitud.requestId,
      authorize: true,
    })
    expect(propio.ok).toBe(true)
  })

  test('4. un fallo transitorio no cancela una matricula pendiente', async () => {
    // Contrato verificable sin mockear el motor: la clasificacion del error decide
    // si la solicitud se cancela. Un fallo transitorio del motor no es un rechazo
    // de dominio, por lo que la solicitud sobrevive y puede reintentarse.
    expect(isDomainRejection('NO_SEATS')).toBe(true)
    expect(isDomainRejection('ALREADY_LICENSED')).toBe(true)
    expect(isDomainRejection('GROUP_FOREIGN')).toBe(true)
    expect(isDomainRejection('SQLITE_BUSY: database is locked')).toBe(false)
    expect(isDomainRejection('INSTITUTION_NOT_FOUND')).toBe(false)

    // Y con plazas agotadas, que si es un rechazo de dominio, la solicitud queda
    // cancelada y no se crea licencia parcial.
    const inst = await creaInstitucion('F9R cupo', 1)
    const coordinador = await creaUsuario(`coord-${id('d')}`, inst.id, 'COORDINADOR')
    const alumno = await creaUsuario(`alumno-${id('d')}`, inst.id)

    await prisma.studentLicense.create({
      data: { institutionId: inst.id, studentId: alumno.id, status: 'assigned', assignedAt: new Date() },
    })
    const solicitud = await prisma.enrollmentRequest.create({
      data: { institutionId: inst.id, studentId: alumno.id, status: 'pending' },
    })

    const sinPlazas = await approveEnrollmentRequest({
      actorId: coordinador.id,
      actorInstitutionId: inst.id,
      requestId: solicitud.id,
    })
    expect(sinPlazas.ok).toBe(false)
    if (sinPlazas.ok) return
    expect(sinPlazas.error).toMatch(/No hay plazas disponibles/)

    const despues = await prisma.enrollmentRequest.findUnique({ where: { id: solicitud.id } })
    expect(despues?.status).toBe('rejected')
    expect(despues?.decisionNote).toBe('Sin plazas disponibles')
  }, 20000)
})
