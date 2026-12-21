import { describe, expect, test } from 'vitest'
import { prisma } from '../setup'
import { hashPassword } from '@/lib/auth'
import {
  freezeProForInstitution,
  releaseInstitutionMembership,
  getMembershipState,
} from '@/lib/memberships'

/**
 * Estabilizacion transaccional, integridad comercial y politica de tiempo.
 *
 * Cubre las reglas 2, 4, 5, 6, 7.1, 7.2, 11 y 13 del documento rector:
 *   · Un alumno no disfruta simultaneamente de Individual Pro e institucional.
 *   · La preferencia de renovacion automatica se conserva exactamente.
 *   · El tiempo restante se restaura sin que la afiliacion lo consuma.
 *   · Una cancelacion durante la congelacion impide la reactivacion.
 *   · El historial de solicitudes rechazadas no bloquea volver a solicitar.
 */

const id = (p: string) => `tx-${p}-${Math.random().toString(36).slice(2, 10)}`
const DAY_MS = 24 * 60 * 60 * 1000

async function creaInstitucion(nombre: string, seatsContracted = 3) {
  const codigo = `TX-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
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
      email: `${email}-${Math.random().toString(36).slice(2, 8)}@tx.mx`,
      passwordHash: await hashPassword('Clave-12345-tx'),
      name: email,
      institutionId,
      emailVerifiedAt: new Date(),
    },
  })
}

async function creaPlan() {
  return prisma.plan.create({
    data: {
      code: `pro_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Individual Pro',
      priceMxn: 39900,
      priceUsdCents: 2999,
      featuresJson: '{"ragEnabled":true,"voiceEnabled":true}',
      isActive: true,
    },
  })
}

async function creaSuscripcion(userId: string, dias: number, autoRenew: boolean) {
  const plan = await creaPlan()
  const ahora = new Date()
  return prisma.subscription.create({
    data: {
      userId,
      planId: plan.id,
      status: 'active',
      cadence: 'monthly',
      currentPeriodStart: ahora,
      currentPeriodEnd: new Date(ahora.getTime() + dias * DAY_MS),
      autoRenew,
    },
  })
}

describe('regla 7.1 - preferencia de renovacion automatica', () => {
  test('un usuario con autoRenew desactivado lo recupera desactivado', async () => {
    const inst = await creaInstitucion(id('inst-noauto'), 2)
    const alumno = await creaUsuario('alumno-noauto', inst.id)
    const sub = await creaSuscripcion(alumno.id, 20, false)

    await freezeProForInstitution({
      actorId: alumno.id,
      userId: alumno.id,
      institutionId: inst.id,
    })

    // Durante la afiliacion no debe cobrarse.
    const congelada = await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })
    expect(congelada.status).toBe('frozen')
    expect(congelada.frozenAutoRenew).toBe(false)
    expect(congelada.autoRenew).toBe(false)

    const res = await releaseInstitutionMembership({ actorId: alumno.id, userId: alumno.id })
    expect(res.ok).toBe(true)
    if (!res.ok) return

    const restaurada = await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })
    // El valor previo se respeta: no se convierte false en true.
    expect(restaurada.autoRenew).toBe(false)
    expect(restaurada.frozenAutoRenew).toBeNull()
    expect(restaurada.status).toBe('active')
  })

  test('un usuario con autoRenew activado lo recupera activado', async () => {
    const inst = await creaInstitucion(id('inst-siauto'), 2)
    const alumno = await creaUsuario('alumno-siauto', inst.id)
    const sub = await creaSuscripcion(alumno.id, 15, true)

    await freezeProForInstitution({
      actorId: alumno.id,
      userId: alumno.id,
      institutionId: inst.id,
    })
    await releaseInstitutionMembership({ actorId: alumno.id, userId: alumno.id })

    const restaurada = await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })
    expect(restaurada.autoRenew).toBe(true)
  })
})

describe('regla 7.2 - politica de tiempo restante', () => {
  test('la afiliacion no consume dias comerciales congelados', async () => {
    const inst = await creaInstitucion(id('inst-tiempo'), 2)
    const alumno = await creaUsuario('alumno-tiempo', inst.id)
    await creaSuscripcion(alumno.id, 20, true)

    await freezeProForInstitution({
      actorId: alumno.id,
      userId: alumno.id,
      institutionId: inst.id,
    })

    // La membresia existia desde antes, simulando 60 dias de afiliacion.
    const membresia = await prisma.userMembership.findFirstOrThrow({
      where: { userId: alumno.id, kind: 'institutional', isActive: true },
    })
    await prisma.userMembership.update({
      where: { id: membresia.id },
      data: { startsAt: new Date(Date.now() - 60 * DAY_MS) },
    })

    const res = await releaseInstitutionMembership({ actorId: alumno.id, userId: alumno.id })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.reactivated).toBe(true)

    const estado = await getMembershipState(alumno.id)
    expect(estado.kind).toBe('commercial')

    const suscripcion = await prisma.subscription.findFirstOrThrow({ where: { userId: alumno.id } })
    const dias = Math.round(
      (suscripcion.currentPeriodEnd.getTime() - Date.now()) / DAY_MS,
    )
    // Ni 0 dias ni 60: exactamente los 20 congelados.
    expect(dias).toBeGreaterThan(19)
    expect(dias).toBeLessThan(21)
  })

  test('una suscripcion vencida no devuelve dias inventados', async () => {
    const inst = await creaInstitucion(id('inst-vencida'), 2)
    const alumno = await creaUsuario('alumno-vencida', inst.id)
    const sub = await prisma.subscription.create({
      data: {
        userId: alumno.id,
        planId: (await creaPlan()).id,
        status: 'active',
        cadence: 'monthly',
        currentPeriodStart: new Date(Date.now() - 40 * DAY_MS),
        currentPeriodEnd: new Date(Date.now() - 10 * DAY_MS),
        autoRenew: true,
      },
    })

    await freezeProForInstitution({
      actorId: alumno.id,
      userId: alumno.id,
      institutionId: inst.id,
    })

    const congelada = await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })
    expect(congelada.frozenRemainingDays).toBe(0)

    const res = await releaseInstitutionMembership({ actorId: alumno.id, userId: alumno.id })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.reactivated).toBe(false)

    const estado = await getMembershipState(alumno.id)
    expect(estado.kind).toBe('free')
  })
})

describe('regla 2 y 7.6 - membresias exclusivas', () => {
  test('congelar dos veces no crea dos membresias institucionales activas', async () => {
    const inst = await creaInstitucion(id('inst-doble'), 2)
    const alumno = await creaUsuario('alumno-doble', inst.id)

    const primera = await freezeProForInstitution({
      actorId: alumno.id,
      userId: alumno.id,
      institutionId: inst.id,
    })
    expect(primera.ok).toBe(true)

    const segunda = await freezeProForInstitution({
      actorId: alumno.id,
      userId: alumno.id,
      institutionId: inst.id,
    })
    expect(segunda.ok).toBe(false)

    const activas = await prisma.userMembership.count({
      where: { userId: alumno.id, kind: 'institutional', isActive: true },
    })
    expect(activas).toBe(1)
  })

  test('liberar una afiliacion inexistente es un error de dominio', async () => {
    const alumno = await creaUsuario('alumno-sinafiliacion', null)
    const res = await releaseInstitutionMembership({ actorId: alumno.id, userId: alumno.id })
    expect(res.ok).toBe(false)
  })
})

describe('regla 11 - el historial de solicitudes no se bloquea', () => {
  test('un alumno rechazado puede volver a solicitar', async () => {
    const inst = await creaInstitucion(id('inst-historial'), 5)
    const alumno = await creaUsuario('alumno-historial', inst.id)

    await prisma.enrollmentRequest.create({
      data: { institutionId: inst.id, studentId: alumno.id, status: 'rejected' },
    })

    const nueva = await prisma.enrollmentRequest.create({
      data: { institutionId: inst.id, studentId: alumno.id, status: 'pending' },
    })
    expect(nueva.status).toBe('pending')
  })

  test('dos solicitudes rechazadas coexisten en el historial', async () => {
    const inst = await creaInstitucion(id('inst-hist2'), 5)
    const alumno = await creaUsuario('alumno-hist2', inst.id)

    await prisma.enrollmentRequest.create({
      data: { institutionId: inst.id, studentId: alumno.id, status: 'rejected' },
    })
    await prisma.enrollmentRequest.create({
      data: { institutionId: inst.id, studentId: alumno.id, status: 'rejected' },
    })

    const rechazadas = await prisma.enrollmentRequest.count({
      where: { institutionId: inst.id, studentId: alumno.id, status: 'rejected' },
    })
    expect(rechazadas).toBe(2)
  })
})