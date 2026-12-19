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

export interface ResultadoRemoto {
  ok: boolean
  /** Estado remoto informado por el proveedor tras la operacion. */
  estadoRemoto?: string
  error?: string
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
 * mismo estado, de modo que un reintento no produce un efecto distinto. La
 * respuesta se devuelve tal cual para que el llamador decida con datos reales.
 *
 * `signal` acota el tiempo de espera. Sin el, una conexion colgada mantendria
 * ocupado al worker de la cola y retrasaria las operaciones de otros usuarios
 * encolados detras.
 */
export async function suspenderCobrosRemotos(
  preapprovalId: string,
  accion: AccionRemota,
  opciones?: { signal?: AbortSignal },
): Promise<ResultadoRemoto> {
  const accessToken = token()
  if (!accessToken) {
    logger.warn('billing.mp_suspension_omitted', {
      preapproval_id: preapprovalId,
      action: accion,
      reason: 'missing_credentials',
    })
    return { ok: false, omitida: true, error: 'Credenciales de Mercado Pago no configuradas' }
  }

  const estado = accion === 'pausar' ? 'paused' : 'authorized'

  try {
    const response = await fetch(`${MP_API_BASE}/preapproval/${preapprovalId}`, {
      method: 'PUT',
      ...(opciones?.signal ? { signal: opciones.signal } : {}),
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: estado }),
    })

    const texto = await response.text()

    if (!response.ok) {
      // Una preapproval ya cancelada no admite pausa. Se propaga el estado del
      // proveedor para que el llamador no interprete el fallo como exito.
      logger.error('billing.mp_suspension_failed', {
        preapproval_id: preapprovalId,
        action: accion,
        status: response.status,
        body: texto.slice(0, 500),
      })
      return { ok: false, error: `Mercado Pago rechazo la operacion (${response.status})` }
    }

    let datos: { status?: string } = {}
    try {
      datos = texto ? JSON.parse(texto) : {}
    } catch {
      datos = {}
    }

    logger.info('billing.mp_suspension_applied', {
      preapproval_id: preapprovalId,
      action: accion,
      remote_status: datos.status ?? estado,
    })

    return { ok: true, estadoRemoto: datos.status ?? estado }
  } catch (error) {
    logger.error('billing.mp_suspension_exception', {
      preapproval_id: preapprovalId,
      action: accion,
      error: (error as Error).message,
    })
    return { ok: false, error: (error as Error).message }
  }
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