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

import { db, type DbCliente } from '@/lib/db'
import { logger } from '@/lib/observability'
import { suspenderCobrosRemotos, type AccionRemota } from './suspension-remota'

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
 * tras venticuatro minutos de espera total no suele resolverse sola, y
 * mantenerla en 'pendiente' para siempre ocultaria el problema. Al agotarse, la
 * fila queda 'fallida' y visible para reconciliacion manual o automatica.
 */
export const OUTBOX_RETRY_SCHEDULE_MINUTES = [1, 5, 20, 60]

/** Tiempo maximo de una llamada al proveedor antes de abortarla. */
export const OUTBOX_REQUEST_TIMEOUT_MS = 10_000

/**
 * Vigencia del reclamo. Una fila 'procesando' con claimedAt mas antiguo que esto
 * se considera huerfana (el worker murio entre el reclamo y la escritura final)
 * y se vuelve a reclamar. Debe superar con margen OUTBOX_REQUEST_TIMEOUT_MS para
 * no reclamar una operacion que sigue en vuelo.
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
  /** Nota de contexto para depuracion; nunca contiene credenciales. */
  nota?: string | null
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
      ultimoError: op.nota ?? null,
    },
    select: { id: true },
  })
  logger.info('billing.outbox_enqueued', {
    operacion_id: fila.id,
    remote_ref: op.referenciaRemota,
    action: op.operacion,
  })
  return fila.id
}

/**
 * Reclama un lote de operaciones listas para ejecutar.
 *
 * El reclamo es atomico por diseno: cada fila se toma con un updateMany
 * condicionado a estado 'pendiente'. Si dos workers compiten, solo uno obtiene
 * conteo distinto de cero por fila, de modo que la misma operacion no se envia
 * dos veces al proveedor. No se usa `update` simple con lectura previa porque
 * dejaria una ventana entre las dos sentencias.
 */
async function reclamarLote(
  cliente: DbCliente,
  ahora: Date,
  limite: number,
): Promise<Array<{ id: string; referenciaRemota: string; operacion: string; intentos: number }>> {
  const limiteHuerfanas = new Date(ahora.getTime() - OUTBOX_CLAIM_LEASE_MINUTES * 60_000)
  const candidatas = await cliente.operacionRemota.findMany({
    where: {
      OR: [
        { estado: 'pendiente', OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: ahora } }] },
        { estado: 'procesando', claimedAt: { lt: limiteHuerfanas } },
      ],
    },
    orderBy: { createdAt: 'asc' },
    take: limite,
    select: { id: true, referenciaRemota: true, operacion: true, intentos: true, estado: true },
  })

  const reclamadas: Array<{ id: string; referenciaRemota: string; operacion: string; intentos: number }> = []
  for (const fila of candidatas) {
    const resultado = await cliente.operacionRemota.updateMany({
      where: { id: fila.id, estado: fila.estado },
      data: { estado: 'procesando', claimedAt: ahora },
    })
    // Conteo cero significa que otro worker la tomo primero: se descarta sin
    // volver a escribir, para no pisar el claimedAt del dueno real.
    if (resultado.count === 1) {
      reclamadas.push({
        id: fila.id,
        referenciaRemota: fila.referenciaRemota,
        operacion: fila.operacion,
        intentos: fila.intentos,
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
  }) => Promise<{ ok: boolean; estadoRemoto?: string; error?: string; omitida?: boolean }>
  limite?: number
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
    const r = await suspenderCobrosRemotos(op.referenciaRemota, op.operacion, { signal: senal })
    return { ok: r.ok, estadoRemoto: r.estadoRemoto, error: r.error, omitida: r.omitida }
  })

  const resultado: OutboxProcesoResultado = {
    procesadas: 0, aplicadas: 0, omitidas: 0, reagendadas: 0, fallidas: 0,
  }

  const lote = await reclamarLote(cliente, ahora, opts.limite ?? OUTBOX_BATCH_SIZE)
  if (lote.length === 0) return resultado

  for (const fila of lote) {
    resultado.procesadas++
    const operacion = fila.operacion as AccionRemota
    let salida: { ok: boolean; estadoRemoto?: string; error?: string; omitida?: boolean }
    try {
      salida = await ejecutor({
        id: fila.id,
        referenciaRemota: fila.referenciaRemota,
        operacion,
      })
    } catch (error) {
      // Un ejecutor que lanza (red, timeout) es un fallo como cualquier otro:
      // se trata abajo, nunca se propaga para no detener el resto del lote.
      salida = { ok: false, error: (error as Error).message }
    }

    if (salida.ok) {
      await cliente.operacionRemota.updateMany({
        where: { id: fila.id, estado: 'procesando' },
        data: {
          estado: 'aplicada',
          estadoRemoto: salida.estadoRemoto ?? null,
          ultimoError: null,
          processedAt: ahora,
          claimedAt: null,
          nextRetryAt: null,
        },
      })
      resultado.aplicadas++
      logger.info('billing.outbox_applied', {
        operacion_id: fila.id, remote_action: operacion, remote_status: salida.estadoRemoto ?? null,
      })
      continue
    }

    if (salida.omitida) {
      // Sin credenciales la operacion no se envio. Se marca 'omitida' (estado
      // propio) en lugar de 'fallida': no es un error del proveedor y no debe
      // consumir el calendario de reintentos, pero tampoco puede figurar como
      // aplicada. Queda registrada para que la reconciliacion la detecte.
      await cliente.operacionRemota.updateMany({
        where: { id: fila.id, estado: 'procesando' },
        data: {
          estado: 'omitida',
          ultimoError: salida.error ?? 'omitida',
          processedAt: ahora,
          claimedAt: null,
          nextRetryAt: null,
        },
      })
      resultado.omitidas++
      logger.warn('billing.outbox_omitted', {
        operacion_id: fila.id, remote_action: operacion, reason: salida.error ?? 'missing_credentials',
      })
      continue
    }

    const siguiente = nextOutboxRetry(fila.intentos, ahora)
    if (siguiente.exhausted) {
      await cliente.operacionRemota.updateMany({
        where: { id: fila.id, estado: 'procesando' },
        data: {
          estado: 'fallida',
          intentos: fila.intentos + 1,
          ultimoError: salida.error ?? 'error desconocido',
          processedAt: ahora,
          claimedAt: null,
          nextRetryAt: null,
        },
      })
      resultado.fallidas++
      logger.error('billing.outbox_exhausted', {
        operacion_id: fila.id, remote_action: operacion, attempts: fila.intentos + 1,
      })
      continue
    }

    await cliente.operacionRemota.updateMany({
      where: { id: fila.id, estado: 'procesando' },
      data: {
        estado: 'pendiente',
        intentos: fila.intentos + 1,
        ultimoError: salida.error ?? 'error desconocido',
        nextRetryAt: siguiente.nextRetryAt,
        claimedAt: null,
      },
    })
    resultado.reagendadas++
    logger.warn('billing.outbox_rescheduled', {
      operacion_id: fila.id, remote_action: operacion, attempt: fila.intentos + 1,
      next_retry_at: siguiente.nextRetryAt?.toISOString() ?? null,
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