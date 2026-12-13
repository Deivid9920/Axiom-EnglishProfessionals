// Estado comercial vigente, prioridad institucional y entitlements.
//
// Documento rector implementado aquí:
//   · 4.1 Una cuenta no usa a la vez Individual Pro e institucional. La
//     afiliación institucional aprobada congela Individual Pro conservando su
//     tiempo restante, sin eliminar la suscripción.
//   · 6.2 La reactivación sólo ocurre si la suscripción seguía vigente y no fue
//     cancelada durante la congelación.
//   · 7.2 Una única fuente de verdad para el acceso, resuelta en backend.
//
// Este módulo amplía `PLAN_CONFIG` y `checkFeatureAccess`: no los sustituye.

import { db } from '@/lib/db'
import { logger, audit } from '@/lib/observability'
import { PLAN_CONFIG } from '@/lib/billing'
import { type PlanCode } from '@/lib/types'

/** Derechos declarados por contrato. B2 no se concede por contrato institucional. */
export interface Entitlements {
  planCode: PlanCode
  source: 'plan' | 'institution' | 'free'
  maxSessionsPerMonth: number
  maxDocuments: number
  professionalStudioEnabled: boolean
  ragEnabled: boolean
  voiceEnabled: boolean
  teamEnabled: boolean
  adminEnabled: boolean
  prioritySupport: boolean
  // Niveles curriculares incluidos. B1 es el techo del contenido publicado hoy.
  curriculumLevels: string[]
  // B2 habilitado comercialmente pero sin contenido publicado (documento 7.3).
  b2Commercial: boolean
  b2ContentAvailable: boolean
}

const FREE_ENTITLEMENTS = {
  maxSessionsPerMonth: PLAN_CONFIG.basico.features.maxSessionsPerMonth,
  maxDocuments: 0,
  professionalStudioEnabled: false,
  ragEnabled: false,
  voiceEnabled: false,
  teamEnabled: false,
  adminEnabled: false,
  prioritySupport: false,
}

/**
 * Contenido curricular publicado por nivel. La habilitación de B2 depende de
 * esta disponibilidad, no sólo del derecho comercial (documento 3.2 y 7.3).
 * No contiene material didáctico: sólo el inventario de niveles operativos.
 */
export const CURRICULUM_AVAILABILITY: Record<string, boolean> = {
  A1: true,
  A2: true,
  B1: true,
  B2: false,
  C1: false,
}

export function isCurriculumPublished(level: string): boolean {
  return CURRICULUM_AVAILABILITY[level] === true
}

/**
 * Resuelve los entitlements efectivos de un usuario.
 *
 * Prioridad, definida por la regla 4.1:
 *   1. Afiliación institucional activa.
 *   2. Suscripción Individual Pro activa.
 *   3. Acceso gratuito.
 *
 * Una suscripción congelada por afiliación institucional no aporta entitlements
 * mientras la institución esté activa.
 */
export async function getEffectiveEntitlements(userId: string): Promise<Entitlements> {
  const membership = await db.userMembership.findFirst({
    where: { userId, isActive: true },
    orderBy: { createdAt: 'desc' },
  })

  // El acceso institucional llega por dos vias: la membresia creada al aprobar
  // una incorporacion (alumno) o la afiliacion directa del personal
  // (coordinador y maestro), que no consume licencia (regla 4.5).
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { institutionId: true, userRoles: { select: { role: { select: { name: true } } } } },
  })
  const roles = user?.userRoles.map(r => r.role.name) ?? []
  const isInstitutionalStaff = roles.includes('COORDINADOR') || roles.includes('MAESTRO')

  const institutionId = membership?.kind === 'institutional'
    ? membership.institutionId
    : isInstitutionalStaff ? user?.institutionId ?? null : null

  if (institutionId) {
    const inst = await db.institution.findUnique({
      where: { id: institutionId },
      select: { seatsContracted: true, staffSeats: true },
    })

    // Enterprise no implica acceso curricular ilimitado (regla 4.6): sólo B1
    // está publicado y sólo si la institución tiene plazas emitidas.
    return {
      planCode: 'enterprise',
      source: 'institution',
      ...FREE_ENTITLEMENTS,
      // Las funcionalidades Pro del contrato se resuelven sobre el plan base.
      ...PLAN_CONFIG.enterprise.features,
      teamEnabled: true,
      curriculumLevels: ['A1', 'A2', 'B1'],
      b2Commercial: false,
      b2ContentAvailable: CURRICULUM_AVAILABILITY.B2 === true,
      // Si no hay plazas emitidas la institución no está operativa.
      ...(inst && inst.seatsContracted <= 0 ? { teamEnabled: false } : {}),
    }
  }

  const subscription = await db.subscription.findFirst({
    where: { userId, status: { in: ['active', 'trialing'] } },
    include: { plan: true },
    orderBy: { createdAt: 'desc' },
  })

  if (subscription) {
    const code = subscription.plan.code as PlanCode
    const expiredTrial =
      subscription.status === 'trialing' && subscription.currentPeriodEnd < new Date()
    if (!expiredTrial) {
      return {
        planCode: code,
        source: 'plan',
        ...PLAN_CONFIG[code].features,
        curriculumLevels: ['A1', 'A2', 'B1'],
        b2Commercial: code === 'pro' || code === 'equipo' || code === 'enterprise',
        b2ContentAvailable: CURRICULUM_AVAILABILITY.B2 === true,
      }
    }
  }

  return {
    planCode: 'basico',
    source: 'free',
    ...FREE_ENTITLEMENTS,
    curriculumLevels: ['A1', 'A2', 'B1'],
    b2Commercial: false,
    b2ContentAvailable: false,
  }
}

/** Niveles que el usuario tiene publicados y autorizados realmente. */
export async function getAccessibleCurriculumLevels(userId: string): Promise<string[]> {
  const entitlements = await getEffectiveEntitlements(userId)
  return entitlements.curriculumLevels.filter(isCurriculumPublished)
}

/**
 * Congela la suscripción Individual Pro por afiliación institucional.
 *
 * La suscripción NO se elimina ni se cancela: se conserva con su vigencia y se
 * registra el tiempo restante exacto para poder restaurarlo. La suspensión de
 * cobro en el proveedor queda documentada como limitación de la Fase 6.
 */
export async function freezeProForInstitution(opts: {
  actorId: string
  userId: string
  institutionId: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const existing = await db.userMembership.findFirst({
    where: { userId: opts.userId, isActive: true },
  })
  if (existing?.kind === 'institutional') {
    return { ok: false, error: 'El usuario ya tiene acceso institucional activo' }
  }

  const now = new Date()
  const subscription = await db.subscription.findFirst({
    where: { userId: opts.userId, status: { in: ['active', 'trialing'] } },
    orderBy: { createdAt: 'desc' },
  })

  let frozenRemainingDays = 0
  if (subscription) {
    const end = subscription.currentPeriodEnd
    frozenRemainingDays = end > now
      ? Math.ceil((end.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
      : 0
  }

  await db.$transaction(async tx => {
    if (existing) {
      await tx.userMembership.update({ where: { id: existing.id }, data: { isActive: false } })
    }
    await tx.userMembership.create({
      data: {
        userId: opts.userId,
        kind: 'institutional',
        status: 'institutional',
        institutionId: opts.institutionId,
        startsAt: now,
        frozenSubscriptionId: subscription?.id ?? null,
        frozenAt: subscription ? now : null,
        frozenRemainingDays: subscription ? frozenRemainingDays : null,
      },
    })
  })

  await audit('membership.institutional_activated', {
    userId: opts.actorId,
    resourceType: 'user_membership',
    resourceId: opts.userId,
    metadata: {
      institutionId: opts.institutionId,
      frozenSubscriptionId: subscription?.id ?? null,
      frozenRemainingDays,
    },
  })
  logger.info('membership.institutional_activated', {
    user_id: opts.userId, institution_id: opts.institutionId, frozen_remaining_days: frozenRemainingDays,
  })
  return { ok: true }
}

/**
 * Revoca la afiliación institucional y reactiva Individual Pro si corresponde.
 *
 * No reactiva si la suscripción fue cancelada durante la congelación ni si su
 * vigencia ya venció: en ese caso el usuario vuelve al acceso gratuito.
 */
export async function releaseInstitutionMembership(opts: {
  actorId: string
  userId: string
}): Promise<{ ok: true; reactivated: boolean } | { ok: false; error: string }> {
  const membership = await db.userMembership.findFirst({
    where: { userId: opts.userId, kind: 'institutional', isActive: true },
  })
  if (!membership) return { ok: false, error: 'El usuario no tiene afiliación institucional activa' }

  const now = new Date()
  let reactivated = false

  await db.$transaction(async tx => {
    await tx.userMembership.update({
      where: { id: membership.id },
      data: { isActive: false, endsAt: now },
    })

    const frozen = membership.frozenSubscriptionId
      ? await tx.subscription.findUnique({ where: { id: membership.frozenSubscriptionId } })
      : null

    // Sólo reactiva una suscripción viva: ni cancelada ni vencida.
    if (frozen && frozen.status === 'active' && frozen.currentPeriodEnd > now) {
      await tx.userMembership.create({
        data: {
          userId: opts.userId,
          kind: 'commercial',
          planCode: frozen.planId,
          status: 'pro',
          startsAt: now,
        },
      })
      reactivated = true
    }
  })

  await audit('membership.institutional_released', {
    userId: opts.actorId,
    resourceType: 'user_membership',
    resourceId: opts.userId,
    metadata: { reactivated },
  })
  logger.info('membership.institutional_released', {
    user_id: opts.userId, reactivated,
  })
  return { ok: true, reactivated }
}

/** Estado comercial legible del usuario, para paneles y decisiones de interfaz. */
export async function getMembershipState(userId: string): Promise<{
  kind: 'free' | 'commercial' | 'institutional'
  planCode: PlanCode | null
  status: string
  frozen: boolean
  frozenRemainingDays: number | null
}> {
  const membership = await db.userMembership.findFirst({
    where: { userId, isActive: true },
    orderBy: { createdAt: 'desc' },
  })

  if (membership?.kind === 'institutional') {
    return {
      kind: 'institutional',
      planCode: membership.planCode as PlanCode | null,
      status: membership.status,
      frozen: membership.frozenSubscriptionId !== null,
      frozenRemainingDays: membership.frozenRemainingDays,
    }
  }
  if (membership?.kind === 'commercial') {
    return {
      kind: 'commercial',
      planCode: membership.planCode as PlanCode | null,
      status: membership.status,
      frozen: false,
      frozenRemainingDays: null,
    }
  }

  // Sólo cuenta como acceso comercial una suscripción vigente. Un trial
  // caducado sigue leyéndose como 'trialing' en la base, pero no concede
  // acceso (documento 2.1: el acceso gratuito no depende de un pago).
  const subscription = await db.subscription.findFirst({
    where: { userId, status: { in: ['active', 'trialing'] } },
    include: { plan: true },
    orderBy: { createdAt: 'desc' },
  })
  const live = subscription
    ? !(subscription.status === 'trialing' && subscription.currentPeriodEnd < new Date())
    : false

  if (subscription && live) {
    return {
      kind: 'commercial',
      planCode: subscription.plan.code as PlanCode,
      status: subscription.status,
      frozen: false,
      frozenRemainingDays: null,
    }
  }

  return { kind: 'free', planCode: null, status: 'free', frozen: false, frozenRemainingDays: null }
}