// Suspension remota de cobros en Mercado Pago.
//
// La congelacion local (regla 4.1) impide que el ciclo interno de renovacion
// vuelva a cobrar, pero no actua sobre el proveedor: mientras la preapproval
// siga `authorized`, Mercado Pago conserva el mandato y puede ejecutar cargos.
//
// Este modulo cierra esa diferencia usando la operacion documentada por el
// proveedor:
//
//   PUT /preapproval/{id}  body { "status": "paused" }     detiene nuevos cargos
//   PUT /preapproval/{id}  body { "status": "authorized" } reanuda los cargos
//
// Evidencia: documentacion oficial de Mercado Pago, seccion Subscription
// management (developers.mercadopago.com). La pausa no cancela un cargo en
// curso ni sus reintentos, y una suscripcion que permanezca pausada 90 dias es
// cancelada automaticamente por el proveedor. Ambas condiciones se registran
// aqui para que la renovacion local no trate esa suscripcion como vigente.
//
// No se usa `cancel`: el requisito es pausar temporalmente, y una cancelacion
// perderia el periodo restante del usuario.

import { logger } from '@/lib/observability'

/** Pausa y reanudacion son reversibles; la cancelacion no lo es. */
export type AccionRemota = 'pausar' | 'reactivar'

export const CODIGOS_ERROR_REMOTO = [
  'mp_credentials_missing',
  'mp_http_error',
  'mp_status_missing',
  'mp_status_mismatch',
  'mp_invalid_response',
  'mp_timeout',
  'mp_network_error',
  'executor_error',
  'unknown_error',
] as const

export type CodigoErrorRemoto = typeof CODIGOS_ERROR_REMOTO[number]

export interface ResultadoRemoto {
  ok: boolean
  /** Estado remoto informado por el proveedor tras la operacion. */
  estadoRemoto?: string
  codigoError?: CodigoErrorRemoto
  httpStatus?: number
  /** La operacion no llego a ejecutarse por falta de credenciales. */
  omitida?: boolean
}

const MP_API_BASE = 'https://api.mercadopago.com'

function token(): string | undefined {
  return process.env.MERCADO_PAGO_ACCESS_TOKEN
}

/**
 * Indica si la suspension remota puede ejecutarse en este entorno.
 *
 * Sin credenciales la operacion se omite en lugar de simularse: afirmar que los
 * cobros estan detenidos sin que el proveedor lo confirme seria un falso
 * positivo, que es exactamente lo que el documento rector prohibe.
 */
export function suspensionRemotaDisponible(): boolean {
  return Boolean(token())
}

/**
 * Envia la pausa o la reanudacion al proveedor.
 *
 * Idempotente por diseno: `paused` sobre una preapproval ya pausada devuelve el
 * mismo estado, de modo que un reintento no produce un efecto distinto. Solo se
 * devuelve el estado esperado cuando el proveedor lo confirma explícitamente.
 *
 * `signal` acota el tiempo de espera. Sin el, una conexion colgada mantendria
 * ocupado al worker de la cola y retrasaria las operaciones de otros usuarios
 * encolados detras.
 */
export async function suspenderCobrosRemotos(
  preapprovalId: string,
  accion: AccionRemota,
  opciones?: { signal?: AbortSignal; operationId?: string },
): Promise<ResultadoRemoto> {
  const accessToken = token()
  if (!accessToken) {
    logger.warn('billing.mp_suspension_omitted', {
      ...(opciones?.operationId ? { operation_id: opciones.operationId } : {}),
      error_code: 'mp_credentials_missing',
    })
    return { ok: false, omitida: true, codigoError: 'mp_credentials_missing' }
  }

  const estado = accion === 'pausar' ? 'paused' : 'authorized'

  let response: Response
  try {
    response = await fetch(`${MP_API_BASE}/preapproval/${preapprovalId}`, {
      method: 'PUT',
      ...(opciones?.signal ? { signal: opciones.signal } : {}),
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: estado }),
    })
  } catch {
    const codigoError = opciones?.signal?.aborted ? 'mp_timeout' : 'mp_network_error'
    logger.error('billing.mp_suspension_exception', {
      ...(opciones?.operationId ? { operation_id: opciones.operationId } : {}),
      http_status: null,
      error_code: codigoError,
    })
    return { ok: false, codigoError }
  }

  if (!response.ok) {
    logger.error('billing.mp_suspension_failed', {
      ...(opciones?.operationId ? { operation_id: opciones.operationId } : {}),
      http_status: response.status,
      error_code: 'mp_http_error',
    })
    return { ok: false, codigoError: 'mp_http_error', httpStatus: response.status }
  }

  let datos: unknown
  try {
    datos = await response.json()
  } catch {
    logger.error('billing.mp_suspension_failed', {
      ...(opciones?.operationId ? { operation_id: opciones.operationId } : {}),
      http_status: response.status,
      error_code: 'mp_invalid_response',
    })
    return { ok: false, codigoError: 'mp_invalid_response', httpStatus: response.status }
  }

  if (typeof datos !== 'object' || datos === null || Array.isArray(datos)) {
    logger.error('billing.mp_suspension_failed', {
      ...(opciones?.operationId ? { operation_id: opciones.operationId } : {}),
      http_status: response.status,
      error_code: 'mp_invalid_response',
    })
    return { ok: false, codigoError: 'mp_invalid_response', httpStatus: response.status }
  }

  const estadoRemoto = 'status' in datos ? datos.status : undefined
  if (typeof estadoRemoto !== 'string') {
    logger.error('billing.mp_suspension_failed', {
      ...(opciones?.operationId ? { operation_id: opciones.operationId } : {}),
      http_status: response.status,
      error_code: 'mp_status_missing',
    })
    return { ok: false, codigoError: 'mp_status_missing', httpStatus: response.status }
  }
  if (estadoRemoto !== estado) {
    logger.error('billing.mp_suspension_failed', {
      ...(opciones?.operationId ? { operation_id: opciones.operationId } : {}),
      http_status: response.status,
      error_code: 'mp_status_mismatch',
    })
    return { ok: false, codigoError: 'mp_status_mismatch', httpStatus: response.status }
  }

  logger.info('billing.mp_suspension_applied', {
    ...(opciones?.operationId ? { operation_id: opciones.operationId } : {}),
    http_status: response.status,
  })
  return { ok: true, estadoRemoto: estado, httpStatus: response.status }
}

/**
 * Interpreta el estado remoto recibido por webhook.
 *
 * El proveedor notifica `paused` y `cancelled`. Solo el primero es compatible
 * con una congelacion reversible: una suscripcion cancelada por el proveedor no
 * puede reactivarse y la renovacion local debe dejar de considerarla vigente.
 */
export function estadoRemotoCompatibleConCongelacion(estado: string): boolean {
  return estado === 'paused' || estado === 'authorized'
}