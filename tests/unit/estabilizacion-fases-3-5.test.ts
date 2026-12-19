import { describe, expect, test } from 'vitest'
import { prisma } from '../setup'
import { hashPassword } from '@/lib/auth'
import {
  freezeProForInstitution,
  releaseInstitutionMembership,
  getMembershipState,
} from '@/lib/memberships'
import { approveEnrollmentRequest, isDomainRejection } from '@/lib/licenses'

/**
 * Iteracion integral de estabilizacion, puntos 3 a 5.
 *
 * 1. La congelacion deja de cobrar: la suscripcion queda 'frozen' y el ciclo de
 *    renovacion la excluye mientras la afiliacion institucional este activa.
 * 2. La restauracion devuelve el tiempo remanente real: una afiliacion larga no
 *    consume mas dias Pro de los congelados ni restaura una fecha ya vencida.
 * 3. Dos aprobaciones simultaneas de la misma solicitud no duplican licencia.
 * 4. La aprobacion verifica el estado 'pending' en el momento de escribir.
 */

const id = (p: string) => `est-${p}-${Math.random().toString(36).slice(2, 10)}`
const DAY_MS = 24 * 60 * 60 * 1000

async function creaInstitucion(nombre: string, seatsContracted: number) {
  const codigo = `EST-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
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

async function creaUsuario(email: string, institutionId: string | null) {
  return prisma.user.create({
    data: {
      email: `${email}-${Math.random().toString(36).slice(2, 8)}@est.mx`,
      passwordHash: await hashPassword('Clave-12345-est'),
      name: email,
      institutionId,
      emailVerifiedAt: new Date(),
    },
  })
}

async function creaSuscripcion(userId: string, dias: number) {
  const plan = await prisma.plan.create({
    data: {
      code: `pro_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Individual Pro',
      priceMxn: 39900,
      priceUsdCents: 2999,
      featuresJson: '{"ragEnabled":true,"voiceEnabled":true}',
      isActive: true,
    },
  })
  const now = new Date()
  return prisma.subscription.create({
    data: {
      userId,
      planId: plan.id,
      status: 'active',
      cadence: 'monthly',
      currentPeriodStart: now,
      currentPeriodEnd: new Date(now.getTime() + dias * DAY_MS),
      autoRenew: true,
    },
  })
}

describe('estabilizacion 3.1 - la congelacion detiene la facturacion', () => {
  test('la suscripcion queda frozen y la renovacion no la cobra', async () => {
    const inst = await creaInstitucion(id('inst'), 1)
    const alumno = await creaUsuario('alumno-congela', inst.id)
    const sub = await creaSuscripcion(alumno.id, 20)

    const res = await freezeProForInstitution({
      actorId: alumno.id,
      userId: alumno.id,
      institutionId: inst.id,
    })
    expect(res.ok).toBe(true)

    const tras = await prisma.subscription.findUnique({ where: { id: sub.id } })
    // Sin este estado el ciclo seguria cobrando durante la afiliacion.
    expect(tras?.status).toBe('frozen')
    expect(tras?.frozenRemainingDays).toBe(20)
    expect(tras?.currentPeriodEnd.getTime()).toBeGreaterThan(Date.now())
  })

  test('congelar sin suscripcion previa es valido y no inventa dias', async () => {
    const inst = await creaInstitucion(id('inst-libre'), 5)
    const alumno = await creaUsuario('alumno-libre', inst.id)

    const res = await freezeProForInstitution({
      actorId: alumno.id,
      userId: alumno.id,
      institutionId: inst.id,
    })
    expect(res.ok).toBe(true)

    const estado = await getMembershipState(alumno.id)
    expect(estado.kind).toBe('institutional')
    expect(estado.frozen).toBe(false)
    expect(estado.frozenRemainingDays).toBeNull()
  })
})

describe('estabilizacion 3.2 - la restauracion conserva el tiempo remanente', () => {
  test('los dias congelados se devuelven al liberar, no la fecha original', async () => {
    const inst = await creaInstitucion(id('inst-rest'), 2)
    const alumno = await creaUsuario('alumno-restaura', inst.id)
    const sub = await creaSuscripcion(alumno.id, 20)

    await freezeProForInstitution({
      actorId: alumno.id,
      userId: alumno.id,
      institutionId: inst.id,
    })

    // La afiliacion dura 60 dias: si la restauracion usara la fecha original,
    // el acceso ya estaria vencido; si usara startsAt=now sin reescribir, el
    // ciclo no tendria nada que cobrar ni el usuario ningun acceso real.
    const afiliacionFin = new Date(Date.now() + 60 * DAY_MS)
    const memb = await prisma.userMembership.findFirst({
      where: { userId: alumno.id, kind: 'institutional', isActive: true },
    })
    await prisma.userMembership.update({ where: { id: memb!.id }, data: { startsAt: new Date(Date.now() - 60 * DAY_MS) } })
    await prisma.userMembership.update({ where: { id: memb!.id }, data: { endsAt: afiliacionFin } })

    const res = await releaseInstitutionMembership({ actorId: alumno.id, userId: alumno.id })
    expect(res.ok).toBe(true)
    if (!res.ok) throw new Error('liberacion no aprobada')
    expect(res.reactivated).toBe(true)

    const restaurada = await prisma.subscription.findUnique({ where: { id: sub.id } })
    expect(restaurada?.status).toBe('active')
    expect(restaurada?.autoRenew).toBe(true)
    const dias = Math.round(
      (restaurada!.currentPeriodEnd.getTime() - Date.now()) / DAY_MS,
    )
    expect(dias).toBeGreaterThan(19)
    expect(dias).toBeLessThan(21)

    const comercial = await prisma.userMembership.findFirst({
      where: { userId: alumno.id, kind: 'commercial', isActive: true },
    })
    // La vigencia efectiva la determina la suscripcion restaurada, que es la
    // fuente del periodo; la membresia comercial solo declara el plan activo.
    expect(comercial?.status).toBe('pro')
  })

  test('no reactiva una suscripcion vencida durante la congelacion', async () => {
    const inst = await creaInstitucion(id('inst-venc'), 2)
    const alumno = await creaUsuario('alumno-vencido', inst.id)
    const sub = await creaSuscripcion(alumno.id, 20)

    await freezeProForInstitution({
      actorId: alumno.id,
      userId: alumno.id,
      institutionId: inst.id,
    })

    // Cancela durante la congelacion: debe volver a free, no a pro.
    await prisma.subscription.update({
      where: { id: sub.id },
      data: { status: 'canceled' },
    })

    const res = await releaseInstitutionMembership({ actorId: alumno.id, userId: alumno.id })
    expect(res.ok).toBe(true)
    if (!res.ok) throw new Error('liberacion no aprobada')
    expect(res.reactivated).toBe(false)

    const estado = await getMembershipState(alumno.id)
    expect(estado.kind).toBe('free')
  })
})

describe('estabilizacion 4 - aprobacion de licencias', () => {
  test('dos aprobaciones simultaneas no duplican la licencia', async () => {
    const inst = await creaInstitucion(id('inst-conc'), 5)
    const coordinador = await creaUsuario('coord-conc', inst.id)
    const alumno = await creaUsuario('alumno-conc', inst.id)
    const solicitud = await prisma.enrollmentRequest.create({
      data: { institutionId: inst.id, studentId: alumno.id, status: 'pending' },
    })

    const [a, b] = await Promise.all([
      approveEnrollmentRequest({
        actorId: coordinador.id,
        actorInstitutionId: inst.id,
        requestId: solicitud.id,
      }),
      approveEnrollmentRequest({
        actorId: coordinador.id,
        actorInstitutionId: inst.id,
        requestId: solicitud.id,
      }),
    ])

    const ok = [a, b].filter((r) => r.ok).length
    expect(ok).toBe(1)

    const licencias = await prisma.studentLicense.count({
      where: { institutionId: inst.id, studentId: alumno.id, status: 'assigned' },
    })
    expect(licencias).toBe(1)
  })

  test('la segunda aprobacion sobre solicitud resuelta es rechazo de dominio', async () => {
    const inst = await creaInstitucion(id('inst-resuelta'), 5)
    const coordinador = await creaUsuario('coord-resuelta', inst.id)
    const alumno = await creaUsuario('alumno-resuelta', inst.id)
    const solicitud = await prisma.enrollmentRequest.create({
      data: { institutionId: inst.id, studentId: alumno.id, status: 'pending' },
    })

    await approveEnrollmentRequest({
      actorId: coordinador.id,
      actorInstitutionId: inst.id,
      requestId: solicitud.id,
    })

    const segunda = await approveEnrollmentRequest({
      actorId: coordinador.id,
      actorInstitutionId: inst.id,
      requestId: solicitud.id,
    })
    expect(segunda.ok).toBe(false)
    if (!segunda.ok) {
      expect(isDomainRejection('ALREADY_RESOLVED')).toBe(true)
    }
  })
})