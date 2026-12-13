import { describe, expect, test } from 'vitest'
import { prisma } from '../setup'
import { hashPassword } from '@/lib/auth'
import { createEnrollmentRequest, approveEnrollmentRequest } from '@/lib/licenses'

/**
 * Fase 9 — Concurrencia en la aprobacion de licencias.
 *
 * Con una sola plaza contratada y cinco solicitudes aprobadas en paralelo, el
 * resultado correcto es exactamente una licencia asignada y cinco solicitudes
 * resueltas. La verificacion de plaza debe ocurrir dentro de la transaccion.
 */

const solo = (p: string) => `cc-${p}-${Math.random().toString(36).slice(2, 10)}`

async function creaInstitucionConPlaza(seats: number) {
  const inst = await prisma.institution.create({
    data: {
      name: solo('Concurrencia'),
      verificationCode: solo('code').toUpperCase(),
      status: 'VERIFIED',
      verifiedAt: new Date(),
      seatsContracted: seats,
      staffSeats: 2,
    },
  })
  const coordinador = await prisma.user.create({
    data: {
      email: `${solo('coord')}@cc.mx`,
      passwordHash: await hashPassword('Clave-12345-cc'),
      name: 'Coordinador CC',
      institutionId: inst.id,
    },
  })
  const rol = await prisma.role.findUnique({ where: { name: 'COORDINADOR' } })
  if (rol) await prisma.userRole.create({ data: { userId: coordinador.id, roleId: rol.id } })
  return { inst, coordinador, coordinadorId: coordinador.id }
}

async function creaAlumno(institutionId: string, nombre: string) {
  return prisma.user.create({
    data: {
      email: `${solo(nombre)}@cc.mx`,
      passwordHash: await hashPassword('Clave-12345-cc'),
      name: nombre,
      institutionId,
    },
  })
}

describe('Aprobacion concurrente de licencias', () => {
  test('con una sola plaza se asigna una unica licencia entre cinco solicitudes', async () => {
    const { inst, coordinador } = await creaInstitucionConPlaza(1)

    const alumnos: Awaited<ReturnType<typeof creaAlumno>>[] = []
    for (let i = 0; i < 5; i++) {
      alumnos.push(await creaAlumno(inst.id, `Alumno-${i}`))
    }

    const solicitudes: string[] = []
    for (const alumno of alumnos) {
      const creada = await createEnrollmentRequest({
        actorId: coordinador.id,
        actorInstitutionId: inst.id,
        studentId: alumno.id,
      })
      expect(creada.ok).toBe(true)
      if (creada.ok) solicitudes.push(creada.requestId)
    }
    expect(solicitudes).toHaveLength(5)

    // Antes de aprobar, ninguna solicitud consume licencia (regla 4.4).
    const antes = await prisma.studentLicense.count({ where: { institutionId: inst.id } })
    expect(antes).toBe(0)

    const resultados = await Promise.all(
      solicitudes.map((requestId) =>
        approveEnrollmentRequest({
          actorId: coordinador.id,
          actorInstitutionId: inst.id,
          requestId,
        })
      )
    )

    const aprobadas = resultados.filter((r) => r.ok).length
    expect(aprobadas).toBe(1)

    // Exactamente una licencia asignada y ninguna plaza negativa.
    const licencias = await prisma.studentLicense.findMany({ where: { institutionId: inst.id } })
    expect(licencias).toHaveLength(1)
    expect(licencias[0].status).toBe('assigned')

    const seats = await prisma.institution.findUnique({
      where: { id: inst.id },
      select: { seatsContracted: true },
    })
    expect(seats?.seatsContracted).toBe(1)

    // Las solicitudes restantes quedan resueltas, no colgadas.
    const pendientes = await prisma.enrollmentRequest.count({
      where: { institutionId: inst.id, status: 'pending' },
    })
    expect(pendientes).toBe(0)
  })

  test('las solicitudes pendientes no consumen licencia', async () => {
    const { inst, coordinadorId } = await creaInstitucionConPlaza(5)
    const alumnos = await Promise.all([1, 2, 3].map((n) => creaAlumno(inst.id, `Pend-${n}`)))
    // El coordinador creado arriba es el unico usuario vinculado a la institucion.
    const coordinador = { id: coordinadorId }

    for (const alumno of alumnos) {
      const creada = await createEnrollmentRequest({
        actorId: coordinador.id,
        actorInstitutionId: inst.id,
        studentId: alumno.id,
      })
      expect(creada.ok).toBe(true)
    }

    const asignadas = await prisma.studentLicense.count({
      where: { institutionId: inst.id, status: 'assigned' },
    })
    expect(asignadas).toBe(0)

    const seats = await prisma.institution.findUnique({
      where: { id: inst.id },
      select: { seatsContracted: true },
    })
    // El cupo sigue intacto: cinco plazas contratadas, ninguna ocupada.
    expect(seats?.seatsContracted).toBe(5)
  })
})
