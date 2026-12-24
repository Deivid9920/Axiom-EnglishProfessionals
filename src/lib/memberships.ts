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

import { db, type DbCliente } from '@/lib/db'
import { logger, audit } from '@/lib/observability'
import { PLAN_CONFIG } from '@/lib/billing'
import { encolarOperacionRemota } from '@/lib/billing/outbox'
import { type ResultadoRemoto } from '@/lib/billing/suspension-remota'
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
export async function getEffectiveEntitlements(
  userId: string,
  cliente: DbCliente = db,
): Promise<Entitlements> {
  const membership = await cliente.userMembership.findFirst({
    where: { userId, isActive: true },
    orderBy: { createdAt: 'desc' },
  })

  // El acceso institucional llega por dos vias: la membresia creada al aprobar
  // una incorporacion (alumno) o la afiliacion directa del personal
  // (coordinador y maestro), que no consume licencia (regla 4.5).
  const user = await cliente.user.findUnique({
    where: { id: userId },
    select: { institutionId: true, userRoles: { select: { role: { select: { name: true } } } } },
  })
  const roles = user?.userRoles.map(r => r.role.name) ?? []
  const isInstitutionalStaff = roles.includes('COORDINADOR') || roles.includes('MAESTRO')

  const institutionId = membership?.kind === 'institutional'
    ? membership.institutionId
    : isInstitutionalStaff ? user?.institutionId ?? null : null

  if (institutionId) {
    const inst = await cliente.institution.findUnique({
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

  const subscription = await cliente.subscription.findFirst({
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
export async function getAccessibleCurriculumLevels(
  userId: string,
  cliente: DbCliente = db,
): Promise<string[]> {
  const entitlements = await getEffectiveEntitlements(userId, cliente)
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
  cliente?: ClienteCongelable
}): Promise<
  | {
      ok: true
      suspensionRemota: ResultadoRemoto | null
      operacionRemotaId: string | null
      suspensionRemotaEstado: string | null
    }
  | { ok: false; error: string }
> {

  const cliente = opts.cliente ?? db
  const existing = await cliente.userMembership.findFirst({
    where: { userId: opts.userId, isActive: true },
  })
  if (existing?.kind === 'institutional') {
    return { ok: false, error: 'El usuario ya tiene acceso institucional activo' }
  }

  const now = new Date()
  const subscription = await cliente.subscription.findFirst({
    where: { userId: opts.userId, status: { in: ['active', 'trialing'] } },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      autoRenew: true,
      currentPeriodEnd: true,
      mercadoPagoSubscriptionId: true,
    },
  })

  let frozenRemainingDays = 0
  if (subscription) {
    const end = subscription.currentPeriodEnd
    frozenRemainingDays = end > now
      ? Math.ceil((end.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
      : 0
  }

  // La aprobacion de una solicitud puede pasar su cliente transaccional para que
  // licencia y congelacion confirmen juntas; en ese caso no se abre otra
  // transaccion, porque anidarla bloquearia la conexion en SQLite.
  if (opts.cliente) {
    await aplicarCongelacion(opts.cliente, opts, existing, subscription, frozenRemainingDays, now)
  } else {
    await db.$transaction(async tx => {
      await aplicarCongelacion(tx, opts, existing, subscription, frozenRemainingDays, now)
    })
  }

  // La auditoria y el log se emiten solo cuando esta funcion es duenia de la
  // transaccion. Si el llamador paso su cliente transaccional, escribir auditoria
  // con el cliente global bloquearia la conexion en SQLite; en ese caso el emisor
  // corresponde a la operacion que confirma.
  if (!opts.cliente) {
    await audit(
    'membership.institutional_activated',
    {
      userId: opts.actorId,
      resourceType: 'user_membership',
      resourceId: opts.userId,
      metadata: {
        institutionId: opts.institutionId,
        frozenSubscriptionId: subscription?.id ?? null,
        frozenRemainingDays,
      },
    },
    opts.cliente ?? db,
    )
    logger.info('membership.institutional_activated', {
      user_id: opts.userId, institution_id: opts.institutionId, frozen_remaining_days: frozenRemainingDays,
    })
  }
  // La suspension en el proveedor ocurre despues del commit. Antes de el
  // una suscripcion congelada seguiria autorizada en Mercado Pago y podria
  // generar cargos; hacerlo dentro de la transaccion, en cambio, someteria
  // la aprobacion institucional a un servicio externo que puede fallar por
  // razones ajenas al usuario. Se omite sin credenciales y se registra.
  // El resultado real de la pausa en el proveedor no se conoce aqui: la
  // operacion quedo encolada en la misma transaccion que congelo la suscripcion
  // (ver aplicarCongelacion) y el worker informara su estado. Devolver un
  // resultado sintetico afirmaria una pausa que todavia no ocurrio.
  const operacionRemotaId = subscription?.mercadoPagoSubscriptionId
    ? (await (opts.cliente ?? db).operacionRemota.findFirst({
        where: { subscriptionId: subscription.id, operacion: 'pausar', estado: 'pendiente' },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      }))?.id ?? null
    : null

  return {
    ok: true,
    suspensionRemota: null,
    operacionRemotaId,
    suspensionRemotaEstado: operacionRemotaId ? 'pendiente' : null,
  }
}

/**
 * Cliente capaz de escribir la congelacion. Es DbCliente sin $transaction:
 * dentro de una transaccion abierta no se admite anidar otra, y ese es
 * precisamente el caso en el que la aprobacion pasa su cliente.
 */
/**
 * Cliente capaz de escribir la congelacion y su operacion remota. Es DbCliente
 * sin `$transaction`: dentro de una transaccion abierta no se admite anidar
 * otra, y ese es precisamente el caso en el que la aprobacion pasa su cliente.
 */
type ClienteCongelable = Pick<DbCliente, 'userMembership' | 'subscription' | 'operacionRemota'>

type ClienteCongelacion = {
  userMembership: {
    findFirst(args: unknown): Promise<{ id: string; kind: string; isActive: boolean } | null>
    update(args: unknown): Promise<unknown>
    create(args: unknown): Promise<unknown>
  }
  subscription: {
    findFirst(args: unknown): Promise<{
      id: string
      autoRenew: boolean
      currentPeriodEnd: Date
    } | null>
    update(args: unknown): Promise<unknown>
  }
}

/**
 * Escribe la congelacion sobre el cliente indicado.
 *
 * Extraida para que la misma logica se ejecute dentro de la transaccion de la
 * aprobacion cuando el llamador pasa `cliente`. No abre transaccion propia: esa
 * responsabilidad es de quien la invoca.
 */
async function aplicarCongelacion(
  tx: ClienteCongelable,
  opts: { userId: string; institutionId: string },
  existing: { id: string } | null,
  subscription: {
    id: string
    autoRenew: boolean
    currentPeriodEnd: Date
    mercadoPagoSubscriptionId: string | null
  } | null,
  frozenRemainingDays: number,
  now: Date,
): Promise<void> {
  if (existing) {
    await tx.userMembership.update({ where: { id: existing.id }, data: { isActive: false } })
  }

  if (subscription) {
    await tx.subscription.update({
      where: { id: subscription.id },
      data: {
        status: 'frozen',
        frozenAt: now,
        frozenRemainingDays,
        currentPeriodEnd:
          frozenRemainingDays > 0
            ? new Date(now.getTime() + frozenRemainingDays * 24 * 60 * 60 * 1000)
            : subscription.currentPeriodEnd,
        frozenOriginalEnd: subscription.currentPeriodEnd,
        frozenAutoRenew: subscription.autoRenew,
        autoRenew: false,
      },
    })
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

  // La operacion remota se escribe aqui, dentro de la MISMA transaccion que
  // congela la suscripcion. Es la garantia central del patron: el commit
  // confirma ambas cosas juntas, de modo que no puede existir una congelacion
  // local sin su pausa en el proveedor ni una pausa huerfana de congelacion.
  // Sin suscripcion comercial no hay preapproval que pausar.
  if (subscription?.mercadoPagoSubscriptionId) {
    await encolarOperacionRemota(tx, {
      referenciaRemota: subscription.mercadoPagoSubscriptionId,
      operacion: 'pausar',
      userId: opts.userId,
      subscriptionId: subscription.id,
    })
  }
}

/**
 * Revoca la afiliación institucional y reactiva Individual Pro si corresponde.
 *
 * No reactiva si la suscripción fue cancelada durante la congelación ni si su
 * vigencia ya venció: en ese caso el usuario vuelve al acceso gratuito.
 */
type ClienteLiberacion = Pick<
  DbCliente,
  'userMembership' | 'subscription' | 'operacionRemota' | 'auditLog'
>

type ResultadoLiberacion =
  | {
      ok: true
      reactivated: boolean
      operacionRemotaId: string | null
      reanudacionRemotaEstado: string | null
    }
  | { ok: false; error: string }

async function liberarDentroDeTransaccion(
  tx: ClienteLiberacion,
  opts: { actorId: string; userId: string },
): Promise<ResultadoLiberacion> {
  const membership = await tx.userMembership.findFirst({
    where: { userId: opts.userId, kind: 'institutional', isActive: true },
    select: { id: true, frozenSubscriptionId: true },
  })
  if (!membership) return { ok: false, error: 'El usuario no tiene afiliación institucional activa' }

  const now = new Date()
  const revocada = await tx.userMembership.updateMany({
    where: { id: membership.id, isActive: true },
    data: { isActive: false, endsAt: now },
  })
  if (revocada.count !== 1) {
    return { ok: false, error: 'La afiliacion institucional ya fue revocada' }
  }

  let reactivated = false
  let operacionRemotaId: string | null = null
  const frozen = membership.frozenSubscriptionId
    ? await tx.subscription.findUnique({
        where: { id: membership.frozenSubscriptionId },
        select: {
          id: true,
          status: true,
          autoRenew: true,
          currentPeriodEnd: true,
          frozenRemainingDays: true,
          frozenAutoRenew: true,
          mercadoPagoSubscriptionId: true,
          plan: { select: { code: true } },
        },
      })
    : null

  // Sólo reactiva una suscripción congelada por esta afiliación: ni cancelada ni
  // sin tiempo remanente, conservado en frozenRemainingDays.
  const diasCongelados = frozen?.frozenRemainingDays ?? null
  if (frozen && frozen.status !== 'canceled' && diasCongelados !== null && diasCongelados > 0) {
    await tx.subscription.update({
      where: { id: frozen.id },
      data: {
        status: 'active',
        frozenAt: null,
        frozenRemainingDays: null,
        // El tiempo remanente se cuenta desde la liberación, no desde la fecha
        // original de vencimiento.
        currentPeriodEnd: new Date(now.getTime() + diasCongelados * 24 * 60 * 60 * 1000),
        // Recupera la preferencia previa de renovación automática.
        autoRenew: frozen.frozenAutoRenew ?? frozen.autoRenew,
        frozenAutoRenew: null,
      },
    })

    await tx.userMembership.create({
      data: {
        userId: opts.userId,
        kind: 'commercial',
        // planCode alimenta los entitlements y debe coincidir con Plan.code.
        planCode: frozen.plan.code,
        status: 'pro',
        startsAt: now,
      },
    })
    reactivated = true

    if (frozen.mercadoPagoSubscriptionId) {
      // Sólo se encola aquí; el worker contacta al proveedor después del commit.
      operacionRemotaId = await encolarOperacionRemota(tx, {
        referenciaRemota: frozen.mercadoPagoSubscriptionId,
        operacion: 'reactivar',
        userId: opts.userId,
        subscriptionId: frozen.id,
      })
    }
  }

  await audit(
    'membership.institutional_released',
    {
      userId: opts.actorId,
      resourceType: 'user_membership',
      resourceId: opts.userId,
      metadata: {
        reactivated,
        reanudacion_remota: null,
        operacion_remota_id: operacionRemotaId,
      },
    },
    tx,
    { strict: true },
  )

  return {
    ok: true,
    reactivated,
    operacionRemotaId,
    reanudacionRemotaEstado: operacionRemotaId ? 'pendiente' : null,
  }
}

export async function releaseInstitutionMembership(opts: {
  actorId: string
  userId: string
  cliente?: DbCliente
}): Promise<ResultadoLiberacion> {
  const c = opts.cliente ?? db
  const resultado = await c.$transaction(tx => liberarDentroDeTransaccion(tx, opts))
  if (resultado.ok) {
    logger.info('membership.institutional_released', {
      user_id: opts.userId, reactivated: resultado.reactivated,
    })
  }
  return resultado
}

/** Estado comercial legible del usuario, para paneles y decisiones de interfaz. */
export async function getMembershipState(
  userId: string,
  cliente: DbCliente = db,
): Promise<{
  kind: 'free' | 'commercial' | 'institutional'
  planCode: PlanCode | null
  status: string
  frozen: boolean
  frozenRemainingDays: number | null
}> {
  const membership = await cliente.userMembership.findFirst({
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
  const subscription = await cliente.subscription.findFirst({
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