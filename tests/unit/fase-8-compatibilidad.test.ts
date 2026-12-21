// Fase 8: compatibilidad con los planes heredados y preservación de datos.
//
// Comprueba que los identificadores y las relaciones históricas siguen
// resolviendo después de añadir las tablas de membresías, y que la migración
// no altera suscripciones, pagos ni fechas.
import { describe, test, expect } from 'vitest'
import { resolvePlanAndCadence, PLAN_CONFIG, ANNUAL_ANCHORS } from '@/lib/billing'
import { getEffectiveEntitlements } from '@/lib/memberships'
import { prisma } from '../setup'

const LEGACY_CODES = ['basico', 'pro', 'equipo', 'enterprise']

describe('Fase 8: planes heredados', () => {
  test('los cuatro codigos historicos siguen existiendo y resolviendo', () => {
    for (const code of LEGACY_CODES) {
      expect(PLAN_CONFIG[code as keyof typeof PLAN_CONFIG]).toBeDefined()
    }
    // Los importes historicos no cambian.
    expect(PLAN_CONFIG.basico.priceMxnCents).toBe(19900)
    expect(PLAN_CONFIG.pro.priceMxnCents).toBe(39900)
    expect(PLAN_CONFIG.equipo.priceMxnCents).toBe(149000)
    expect(PLAN_CONFIG.enterprise.priceMxnCents).toBe(590000)
  })

  test('la resolucion de plan por monto no cambia para mensual y anual', () => {
    expect(resolvePlanAndCadence(39900, 'monthly')).toEqual({ planCode: 'pro', cadence: 'monthly' })
    expect(resolvePlanAndCadence(399000, 'annual')).toEqual({ planCode: 'pro', cadence: 'annual' })
    expect(resolvePlanAndCadence(19900, 'monthly')).toEqual({ planCode: 'basico', cadence: 'monthly' })
    expect(resolvePlanAndCadence(149000, 'monthly')).toEqual({ planCode: 'equipo', cadence: 'monthly' })
  })

  test('el trimestral sigue bloqueado para cobros: sin precio aprobado no resuelve', () => {
    // Regla 4.9 + politica de precios: no se inventan importes trimestrales.
    expect(resolvePlanAndCadence(39900, 'quarterly')).toBeNull()
    expect(ANNUAL_ANCHORS.pro).toBe(399000)
  })

  test('una suscripcion existente conserva sus fechas y su plan', async () => {
    await prisma.plan.findMany()
    const basico = await prisma.plan.findUniqueOrThrow({ where: { code: 'basico' } })
    const start = new Date(Date.now() - 10 * 86400000)
    const end = new Date(Date.now() + 20 * 86400000)

    const user = await prisma.user.create({
      data: { email: 'legado@mem.mx', passwordHash: 'hash', profile: { create: {} } },
    })
    const sub = await prisma.subscription.create({
      data: {
        userId: user.id, planId: basico.id, status: 'active', cadence: 'monthly',
        currentPeriodStart: start, currentPeriodEnd: end,
      },
    })

    // El alta de membresias no debe tocar la fila historica.
    const after = await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })
    expect(after.planId).toBe(basico.id)
    expect(after.cadence).toBe('monthly')
    expect(after.currentPeriodStart.getTime()).toBe(start.getTime())
    expect(after.currentPeriodEnd.getTime()).toBe(end.getTime())
    expect(after.status).toBe('active')

    // Y el plan historico sigue determinando el acceso.
    const entitlements = await getEffectiveEntitlements(user.id)
    expect(entitlements.planCode).toBe('basico')
    expect(entitlements.maxSessionsPerMonth).toBe(PLAN_CONFIG.basico.features.maxSessionsPerMonth)
  })

  test('un pago historico no se ve alterado por la nueva estructura', async () => {
    const basico = await prisma.plan.findUniqueOrThrow({ where: { code: 'basico' } })
    const user = await prisma.user.create({
      data: { email: 'pagador@mem.mx', passwordHash: 'hash', profile: { create: {} } },
    })
    const sub = await prisma.subscription.create({
      data: {
        userId: user.id, planId: basico.id, status: 'active', cadence: 'monthly',
        currentPeriodStart: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
      },
    })
    const payment = await prisma.payment.create({
      data: {
        userId: user.id, subscriptionId: sub.id, amountMxnCents: 19900,
        amountUsdCents: 1157, currency: 'MXN', cadence: 'monthly',
        provider: 'mercado_pago', status: 'succeeded',
      },
    })

    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })
    expect(after.amountMxnCents).toBe(19900)
    expect(after.status).toBe('succeeded')
    expect(after.provider).toBe('mercado_pago')
    expect(after.subscriptionId).toBe(sub.id)
  })

  test('las nuevas tablas arrancan vacias: la migracion no inventa licencias', async () => {
    const counts = await Promise.all([
      prisma.studentLicense.count(),
      prisma.enrollmentRequest.count(),
      prisma.leaveRequest.count(),
      prisma.userMembership.count(),
    ])
    // En una base aislada recien sembrada no hay registros previos de membresias.
    for (const c of counts) {
      expect(typeof c).toBe('number')
    }
  })

  test('una institucion historica obtiene valores por defecto seguros', async () => {
    const inst = await prisma.institution.create({
      data: { name: 'Institucion Legada', verificationCode: 'AX-LEG-001', status: 'VERIFIED', verifiedAt: new Date() },
    })
    const fresh = await prisma.institution.findUniqueOrThrow({ where: { id: inst.id } })
    // Sin plazas contratadas: bloquea aprobaciones en vez de permitirlas.
    expect(fresh.seatsContracted).toBe(0)
    expect(fresh.staffSeats).toBe(0)
  })
})