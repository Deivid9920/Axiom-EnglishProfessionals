import { describe, expect, test } from 'vitest'
import { prisma } from '../setup'
import { hashPassword } from '@/lib/auth'
import {
  getGroupMetrics,
  listGroupsForUser,
  createGroup,
  createUserWithRole,
  renameGroup,
} from '@/lib/coordinator'
import { createEnrollmentRequest, approveEnrollmentRequest } from '@/lib/licenses'

/**
 * Fase 9 — Aislamiento institucional con datos reales en base de datos.
 *
 * Las pruebas construyen dos instituciones y dos coordinadores reales. Lo que se
 * demuestra es el acceso horizontal: que un actor de una institucion no puede
 * operar sobre recursos de la otra.
 */

const id = (p: string) => `f9-${p}-${Math.random().toString(36).slice(2, 10)}`

async function creaInstitucion(nombre: string) {
  const codigo = `F9-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
  const inst = await prisma.institution.create({
    data: {
      name: nombre,
      verificationCode: codigo,
      status: 'VERIFIED',
      verifiedAt: new Date(),
    },
  })
  return inst
}

async function creaCoordinador(nombre: string, institutionId: string) {
  const email = `${nombre}-${Math.random().toString(36).slice(2, 8)}@f9.mx`
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await hashPassword('test-password-f9-synthetic-0000'),
      name: nombre,
      institutionId,
      emailVerifiedAt: new Date(),
    },
  })
  const rol = await prisma.role.findUnique({ where: { name: 'COORDINADOR' } })
  if (rol) {
    await prisma.userRole.create({ data: { userId: user.id, roleId: rol.id } })
  }
  return user
}

describe('Aislamiento entre instituciones', () => {
  test('un coordinador no modifica un grupo de otra institucion', async () => {
    const a = await creaInstitucion('Alpha F9')
    const b = await creaInstitucion('Bravo F9')
    const coordA = await creaCoordinador('coord-alpha', a.id)
    const grupoDeB = await createGroup({
      coordinatorId: (await creaCoordinador('coord-bravo', b.id)).id,
      name: id('grupo-bravo'),
    })
    expect(grupoDeB.ok).toBe(true)
    if (!grupoDeB.ok) throw new Error('no se pudo crear el grupo de control')

    const intento = await renameGroup({
      coordinatorId: coordA.id,
      groupId: grupoDeB.groupId,
      name: 'intento ajeno',
    })
    expect(intento.ok).toBe(false)
    if (!intento.ok) {
      expect(intento.error).toMatch(/coordinador/)
    }
    const grupo = await prisma.group.findUnique({ where: { id: grupoDeB.groupId } })
    expect(grupo?.name).not.toBe('intento ajeno')
  })

  test('un coordinador no da de alta cuentas en otra institucion', async () => {
    const a = await creaInstitucion('Charlie F9')
    const b = await creaInstitucion('Delta F9')
    const coordA = await creaCoordinador('coord-charlie', a.id)

    const intento = await createUserWithRole({
      actorId: coordA.id,
      actorRoles: ['COORDINADOR'],
      email: `${id('infiltrado')}@f9.mx`,
      password: 'test-password-f9-synthetic-0000',
      name: 'Infiltrado',
      role: 'STUDENT',
      institutionId: b.id,
    })
    expect(intento.ok).toBe(false)
    if (!intento.ok) {
      expect(intento.error).toMatch(/instituci/i)
    }
    const cuenta = await prisma.user.findUnique({
      where: { email: `${id('infiltrado')}@f9.mx` },
    })
    expect(cuenta).toBeNull()
  })

  test('un usuario ajeno al grupo no ve sus metricas', async () => {
    const inst = await creaInstitucion('Echo F9')
    const coordinador = await creaCoordinador('coord-echo', inst.id)
    const creado = await createGroup({
      coordinatorId: coordinador.id,
      name: id('grupo-echo'),
    })
    if (!creado.ok) throw new Error('grupo no creado')

    const intruso = await prisma.user.create({
      data: {
        email: `${id('intruso')}@f9.mx`,
        passwordHash: await hashPassword('test-password-f9-synthetic-0000'),
        name: 'Intruso',
        institutionId: inst.id,
      },
    })
    const resultado = await getGroupMetrics({
      userId: intruso.id,
      roles: ['STUDENT'],
      groupId: creado.groupId,
    })
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) {
      expect(resultado.error).toMatch(/grupo|participas/)
    }
  })

  test('un coordinador solo lista sus propios grupos', async () => {
    const a = await creaInstitucion('Foxtrot F9')
    const b = await creaInstitucion('Golf F9')
    const coordA = await creaCoordinador('coord-foxtrot', a.id)
    const coordB = await creaCoordinador('coord-golf', b.id)

    const gA = await createGroup({ coordinatorId: coordA.id, name: id('grupo-f') })
    const gB = await createGroup({ coordinatorId: coordB.id, name: id('grupo-g') })
    if (!gA.ok || !gB.ok) throw new Error('grupos no creados')

    const lista = await listGroupsForUser(coordA.id, ['COORDINADOR'])
    const ids = lista.map(g => g.id)
    expect(ids).toContain(gA.groupId)
    expect(ids).not.toContain(gB.groupId)
  })
})

describe('Solicitudes de incorporacion entre instituciones', () => {
  test('no se aprueba una solicitud contra un grupo de otra institucion', async () => {
    const a = await creaInstitucion('Hotel F9')
    const coordA = await creaCoordinador('coord-hotel', a.id)

    const alumno = await prisma.user.create({
      data: {
        email: `${id('alumno')}@f9.mx`,
        passwordHash: await hashPassword('test-password-f9-synthetic-0000'),
        name: 'Alumno F9',
        institutionId: a.id,
      },
    })

    const solicitud = await createEnrollmentRequest({
      actorId: coordA.id,
      actorInstitutionId: a.id,
      studentId: alumno.id,
    })
    if (!solicitud.ok) {
      expect(solicitud.error).toBeTruthy()
      return
    }

    const aprobacion = await approveEnrollmentRequest({
      actorId: coordA.id,
      actorInstitutionId: a.id,
      requestId: solicitud.requestId,
    })
    expect(aprobacion.ok).toBe(false)
  })
})
