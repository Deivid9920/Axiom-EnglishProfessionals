// Cola transaccional de operaciones remotas de facturacion (regla 4.1).
//
// Problema que resuelve: congelar Individual Pro tiene dos mitades. La mitad
// local (licencia, membresia, suscripcion en 'frozen') confirma dentro de la
// transaccion que aprueba la incorporacion. La mitad remota (pausar el
// preapproval en Mercado Pago) no puede ir dentro: someteria el alta
// institucional a un servicio externo que puede fallar por causas ajenas al
// estudiante. Tampoco puede ejecutarse despues sin persistencia: si la llamada
// fallaba, su resultado vivia solo en memoria y la suscripcion quedaba
// congelada localmente pero autorizada en el proveedor, con el mandato de cobro
// vigente y sin forma de reintentarla.
//
// Patron outbox: la operacion remota se escribe como fila DENTRO de la misma
// transaccion local. El commit confirma ambas cosas juntas, de modo que no puede
// existir una congelacion sin su operacion remota ni una operacion remota
// huerfana. El worker la ejecuta despues, fuera de la transaccion, con reclamo
// atomico, reintentos con backoff y recuperacion de huerfanos.
//
// La llamada al proveedor NO se envuelve en la transaccion: eso someteria una
// decision local a un servicio externo y prolongaria el bloqueo del motor.

import { randomUUID } from 'node:crypto'
import { db, type DbCliente } from '@/lib/db'
import { logger } from '@/lib/observability'
import {
  CODIGOS_ERROR_REMOTO,
  suspenderCobrosRemotos,
  type AccionRemota,
  type CodigoErrorRemoto,
} from './suspension-remota'

/**
 * Cliente minimo que necesita la cola. Se declara con Pick en lugar de exigir
 * DbCliente completo porque el flujo de congelacion la invoca con su cliente
 * transaccional, que solo expone los delegados que la operacion escribe.
 */
type ClienteOutbox = Pick<DbCliente, 'operacionRemota'>

/** Estados de una operacion remota. */
export type EstadoOperacionRemota = 'pendiente' | 'procesando' | 'aplicada' | 'omitida' | 'fallida'

/**
 * Calendario de reintentos en minutos, contado desde el fallo anterior.
 *
 * El calendario es acotado a proposito: una operacion que no se puede aplicar
 * tras 86 minutos de espera total no suele resolverse sola, y
 * mantenerla en 'pendiente' para siempre ocultaria el problema. Al agotarse, la
 * fila queda 'fallida' y visible para reconciliacion manual; no se reencola.
 */
export const OUTBOX_RETRY_SCHEDULE_MINUTES = [1, 5, 20, 60]

/** Tiempo maximo de una llamada al proveedor antes de abortarla. */
export const OUTBOX_REQUEST_TIMEOUT_MS = 10_000

/**
 * Vigencia del reclamo. Una fila 'procesando' con claimedAt mas antiguo que esto
 * se considera huerfana y se vuelve a reclamar con un claimToken nuevo. Debe
 * superar con margen OUTBOX_REQUEST_TIMEOUT_MS para no reclamar una operacion
 * que sigue en vuelo.
 */
export const OUTBOX_CLAIM_LEASE_MINUTES = 5

/** Lote maximo por ejecucion: acota el tiempo de bloqueo del worker. */
export const OUTBOX_BATCH_SIZE = 25

/**
 * Calcula el siguiente reintento para una operacion con `intentos` fallos
 * previos. Pura y determinista: `exhausted=true` cuando el calendario se agoto.
 */
export function nextOutboxRetry(
  intentos: number,
  from: Date,
  schedule: number[] = OUTBOX_RETRY_SCHEDULE_MINUTES,
): { nextRetryAt: Date | null; exhausted: boolean } {
  if (intentos >= schedule.length) return { nextRetryAt: null, exhausted: true }
  return { nextRetryAt: new Date(from.getTime() + schedule[intentos]! * 60_000), exhausted: false }
}

/** Operacion encolable tal como la construyen los flujos de congelacion. */
export interface OperacionRemotaEncolar {
  /** Identificador de la suscripcion en el proveedor (preapproval id). */
  referenciaRemota: string
  operacion: AccionRemota
  userId?: string | null
  subscriptionId?: string | null
}

/**
 * Encola una operacion remota sobre el cliente indicado.
 *
 * Debe invocarse con el cliente transaccional de la operacion local para que
 * ambas confirmen juntas. Devuelve el id de la fila para poder correlacionarla
 * en registros y pruebas.
 */
export async function encolarOperacionRemota(
  tx: ClienteOutbox,
  op: OperacionRemotaEncolar,
): Promise<string> {
  const fila = await tx.operacionRemota.create({
    data: {
      proveedor: 'mercado_pago',
      referenciaRemota: op.referenciaRemota,
      operacion: op.operacion,
      estado: 'pendiente',
      userId: op.userId ?? null,
      subscriptionId: op.subscriptionId ?? null,
      ultimoError: null,
    },
    select: { id: true },
  })
  logger.info('billing.outbox_enqueued', {
    operacion_id: fila.id,
  })
  return fila.id
}

/**
 * Reclama un lote de operaciones listas para ejecutar.
 *
 * Cada reclamo genera un token y una sola actualizacion condicional. La
 * recuperacion compara el claimedAt leido, y una operacion previa activa de la
 * misma preaprobacion bloquea las posteriores.
 */
async function reclamarLote(
  cliente: DbCliente,
  ahora: Date,
  limite: number,
): Promise<Array<{
  id: string
  proveedor: string
  referenciaRemota: string
  operacion: string
  intentos: number
  claimToken: string
}>> {
  const limiteHuerfanas = new Date(ahora.getTime() - OUTBOX_CLAIM_LEASE_MINUTES * 60_000)
  const candidatas = await cliente.operacionRemota.findMany({
    where: {
      OR: [
        { estado: 'pendiente', OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: ahora } }] },
        { estado: 'procesando', claimedAt: { lt: limiteHuerfanas } },
      ],
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: limite,
    select: {
      id: true,
      proveedor: true,
      referenciaRemota: true,
      operacion: true,
      intentos: true,
      estado: true,
      createdAt: true,
      nextRetryAt: true,
      claimedAt: true,
      claimToken: true,
    },
  })

  const reclamadas: Array<{
    id: string
    proveedor: string
    referenciaRemota: string
    operacion: string
    intentos: number
    claimToken: string
  }> = []
  for (const fila of candidatas) {
    const anteriorActiva = await cliente.operacionRemota.findFirst({
      where: {
        proveedor: fila.proveedor,
        referenciaRemota: fila.referenciaRemota,
        estado: { in: ['pendiente', 'procesando'] },
        OR: [
          { createdAt: { lt: fila.createdAt } },
          { createdAt: fila.createdAt, id: { lt: fila.id } },
        ],
      },
      select: { id: true },
    })
    if (anteriorActiva) continue

    const claimToken = randomUUID()
    const where = fila.estado === 'pendiente'
      ? {
          id: fila.id,
          estado: 'pendiente',
          claimToken: null,
          OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: ahora } }],
        }
      : {
          id: fila.id,
          estado: 'procesando',
          claimedAt: fila.claimedAt,
          claimToken: fila.claimToken,
        }
    const resultado = await cliente.operacionRemota.updateMany({
      where,
      data: { estado: 'procesando', claimedAt: ahora, claimToken },
    })
    if (resultado.count === 1) {
      reclamadas.push({
        id: fila.id,
        proveedor: fila.proveedor,
        referenciaRemota: fila.referenciaRemota,
        operacion: fila.operacion,
        intentos: fila.intentos,
        claimToken,
      })
    }
  }
  return reclamadas
}

export interface OutboxProcesoResultado {
  /** Filas examinadas (reclamadas por este worker). */
  procesadas: number
  /** Aplicadas correctamente en el proveedor. */
  aplicadas: number
  /** Omitidas por falta de credenciales. */
  omitidas: number
  /** Reagendadas tras un fallo reversible. */
  reagendadas: number
  /** Calendario agotado: requieren intervencion. */
  fallidas: number
}

export interface OutboxProcesoOpciones {
  now?: Date
  cliente?: DbCliente
  /** Inyeccion para pruebas: ejecuta la llamada real al proveedor por defecto. */
  ejecutor?: (op: {
    id: string
    referenciaRemota: string
    operacion: AccionRemota
  }) => Promise<{
    ok: boolean
    estadoRemoto?: string
    codigoError?: unknown
    httpStatus?: number
    omitida?: boolean
  }>
  limite?: number
}

function esCodigoErrorRemoto(codigo: unknown): codigo is CodigoErrorRemoto {
  return typeof codigo === 'string' && CODIGOS_ERROR_REMOTO.some(codigoValido => codigoValido === codigo)
}

function httpStatusSeguro(status: unknown): number | undefined {
  return typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599
    ? status
    : undefined
}

function errorOutbox(codigo: CodigoErrorRemoto, status?: number): string {
  return status === undefined ? codigo : `http_${status}_${codigo}`
}

/**
 * Procesa la cola: reclama, ejecuta fuera de la transaccion y registra el
 * resultado real de cada operacion.
 *
 * Separacion deliberada entre tres casos, porque tienen significados distintos:
 *   · aplicada  — el proveedor confirmo el nuevo estado.
 *   · omitida   — no habia credenciales; la operacion sigue siendo necesaria,
 *                 pero afirmar que el cobro esta detenido seria falso.
 *   · reagendada/fallida — el proveedor o la red fallaron.
 */
export async function procesarOutboxRemoto(
  opts: OutboxProcesoOpciones = {},
): Promise<OutboxProcesoResultado> {
  const cliente = opts.cliente ?? db
  const ahora = opts.now ?? new Date()
  const ejecutor = opts.ejecutor ?? (async op => {
    const senal = AbortSignal.timeout(OUTBOX_REQUEST_TIMEOUT_MS)
    const r = await suspenderCobrosRemotos(op.referenciaRemota, op.operacion, {
      signal: senal,
      operationId: op.id,
    })
    return {
      ok: r.ok,
      estadoRemoto: r.estadoRemoto,
      codigoError: r.codigoError,
      httpStatus: r.httpStatus,
      omitida: r.omitida,
    }
  })

  const resultado: OutboxProcesoResultado = {
    procesadas: 0, aplicadas: 0, omitidas: 0, reagendadas: 0, fallidas: 0,
  }

  const lote = await reclamarLote(cliente, ahora, opts.limite ?? OUTBOX_BATCH_SIZE)
  if (lote.length === 0) return resultado

  for (const fila of lote) {
    // El lease pudo vencer mientras se preparaba el lote.
    const sigueSiendoDueño = await cliente.operacionRemota.findFirst({
      where: { id: fila.id, estado: 'procesando', claimToken: fila.claimToken },
      select: { id: true },
    })
    if (!sigueSiendoDueño) continue

    resultado.procesadas++
    const operacion = fila.operacion as AccionRemota
    let salida: {
      ok: boolean
      estadoRemoto?: string
      codigoError?: unknown
      httpStatus?: number
      omitida?: boolean
    }
    try {
      salida = await ejecutor({
        id: fila.id,
        referenciaRemota: fila.referenciaRemota,
        operacion,
      })
    } catch {
      // Un ejecutor que lanza (red, timeout) es un fallo como cualquier otro:
      // se trata abajo, nunca se propaga para no detener el resto del lote.
      salida = { ok: false, codigoError: 'executor_error' }
    }

    const estadoEsperado = operacion === 'pausar' ? 'paused' : 'authorized'
    if (salida.ok && salida.estadoRemoto !== estadoEsperado) {
      salida = {
        ok: false,
        codigoError: salida.estadoRemoto === undefined ? 'mp_status_missing' : 'mp_status_mismatch',
        httpStatus: salida.httpStatus,
      }
    }
    const httpStatus = httpStatusSeguro(salida.httpStatus)

    if (salida.ok) {
      const actualizada = await cliente.operacionRemota.updateMany({
        where: { id: fila.id, estado: 'procesando', claimToken: fila.claimToken },
        data: {
          estado: 'aplicada',
          estadoRemoto: salida.estadoRemoto ?? null,
          ultimoError: null,
          processedAt: ahora,
          claimedAt: null,
          claimToken: null,
          nextRetryAt: null,
        },
      })
      if (actualizada.count !== 1) continue
      resultado.aplicadas++
      logger.info('billing.outbox_applied', {
        operacion_id: fila.id,
        remote_action: operacion,
        attempt: fila.intentos + 1,
        http_status: httpStatus ?? null,
      })
      continue
    }

    if (salida.omitida) {
      // Sin credenciales la operacion no se envio. Se marca 'omitida' (estado
      // propio) en lugar de 'fallida': no es un error del proveedor y no debe
      // consumir el calendario de reintentos, pero tampoco puede figurar como
      // aplicada. Queda registrada para que la reconciliacion la detecte.
      const codigoError = esCodigoErrorRemoto(salida.codigoError)
        ? salida.codigoError
        : 'mp_credentials_missing'
      const actualizada = await cliente.operacionRemota.updateMany({
        where: { id: fila.id, estado: 'procesando', claimToken: fila.claimToken },
        data: {
          estado: 'omitida',
          ultimoError: errorOutbox(codigoError, httpStatus),
          processedAt: ahora,
          claimedAt: null,
          claimToken: null,
          nextRetryAt: null,
        },
      })
      if (actualizada.count !== 1) continue
      resultado.omitidas++
      logger.warn('billing.outbox_omitted', {
        operacion_id: fila.id,
        remote_action: operacion,
        attempt: fila.intentos + 1,
        error_code: codigoError,
      })
      continue
    }

    const codigoError = esCodigoErrorRemoto(salida.codigoError) ? salida.codigoError : 'unknown_error'
    const siguiente = nextOutboxRetry(fila.intentos, ahora)
    if (siguiente.exhausted) {
      const actualizada = await cliente.operacionRemota.updateMany({
        where: { id: fila.id, estado: 'procesando', claimToken: fila.claimToken },
        data: {
          estado: 'fallida',
          intentos: fila.intentos + 1,
          ultimoError: errorOutbox(codigoError, httpStatus),
          processedAt: ahora,
          claimedAt: null,
          claimToken: null,
          nextRetryAt: null,
        },
      })
      if (actualizada.count !== 1) continue
      resultado.fallidas++
      logger.error('billing.outbox_exhausted', {
        operacion_id: fila.id,
        remote_action: operacion,
        attempt: fila.intentos + 1,
        http_status: httpStatus ?? null,
        error_code: codigoError,
      })
      continue
    }

    const actualizada = await cliente.operacionRemota.updateMany({
      where: { id: fila.id, estado: 'procesando', claimToken: fila.claimToken },
      data: {
        estado: 'pendiente',
        intentos: fila.intentos + 1,
        ultimoError: errorOutbox(codigoError, httpStatus),
        nextRetryAt: siguiente.nextRetryAt,
        claimedAt: null,
        claimToken: null,
      },
    })
    if (actualizada.count !== 1) continue
    resultado.reagendadas++
    logger.warn('billing.outbox_rescheduled', {
      operacion_id: fila.id,
      remote_action: operacion,
      attempt: fila.intentos + 1,
      http_status: httpStatus ?? null,
      error_code: codigoError,
    })
  }

  return resultado
}

/**
 * Operaciones que llevan demasiado tiempo sin resolverse.
 *
 * No corrige nada: expone el trabajo pendiente para que la reconciliacion
 * administrativa o automatica actue con informacion real, en lugar de dejar
 * filas invisibles en la base.
 */
export async function listarOperacionesRemotasPendientes(
  cliente: DbCliente = db,
): Promise<Array<{
  id: string
  referenciaRemota: string
  operacion: string
  estado: string
  intentos: number
  ultimoError: string | null
  createdAt: Date
}>> {
  return cliente.operacionRemota.findMany({
    where: { estado: { in: ['pendiente', 'procesando', 'fallida'] } },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true, referenciaRemota: true, operacion: true, estado: true,
      intentos: true, ultimoError: true, createdAt: true,
    },
  })
}