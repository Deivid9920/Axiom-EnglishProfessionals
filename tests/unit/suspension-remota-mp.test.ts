// Fase IV — suspension remota de cobros en Mercado Pago.
//
// La congelacion local impide que el ciclo interno de renovacion vuelva a cobrar,
// pero no actua sobre el proveedor: mientras la preapproval siga `authorized`,
// Mercado Pago conserva el mandato y puede ejecutar cargos. Estas pruebas fijan
// el comportamiento del modulo que cierra esa diferencia.
//
// Se mockea `fetch`, que es la unica salida del servicio: se verifica el cuerpo
// y el verbo enviados contra la operacion documentada por el proveedor
//   PUT /preapproval/{id}  {"status":"paused"}     detiene nuevos cargos
//   PUT /preapproval/{id}  {"status":"authorized"} reanuda los cargos
// y se comprueba que una respuesta no exitosa NUNCA se presenta como exito.
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  suspenderCobrosRemotos,
  suspensionRemotaDisponible,
  estadoRemotoCompatibleConCongelacion,
} from '@/lib/billing/suspension-remota'

const PREAPPROVAL = 'preapproval-de-prueba'
const MP_BASE = 'https://api.mercadopago.com/preapproval/'

const ORIGINAL_TOKEN = process.env.MERCADO_PAGO_ACCESS_TOKEN

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  if (ORIGINAL_TOKEN === undefined) delete process.env.MERCADO_PAGO_ACCESS_TOKEN
  else process.env.MERCADO_PAGO_ACCESS_TOKEN = ORIGINAL_TOKEN
})

function mockFetch(respuesta: { ok: boolean; status: number; cuerpo: unknown }) {
  const fetchMock = vi.fn(async () => ({
    ok: respuesta.ok,
    status: respuesta.status,
    json: async () => {
      if (typeof respuesta.cuerpo === 'string') return JSON.parse(respuesta.cuerpo)
      return respuesta.cuerpo
    },
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('disponibilidad de la suspension remota', () => {
  beforeEach(() => {
    process.env.MERCADO_PAGO_ACCESS_TOKEN = 'token-de-prueba'
  })

  test('con credenciales la operacion esta disponible', () => {
    expect(suspensionRemotaDisponible()).toBe(true)
  })

  test('sin credenciales la operacion se declara no disponible', () => {
    delete process.env.MERCADO_PAGO_ACCESS_TOKEN
    expect(suspensionRemotaDisponible()).toBe(false)
  })
})

describe('pausa de cobros', () => {
  beforeEach(() => {
    process.env.MERCADO_PAGO_ACCESS_TOKEN = 'token-de-prueba'
  })

  test('pausar envia PUT con status paused a la preapproval indicada', async () => {
    const fetchMock = mockFetch({ ok: true, status: 200, cuerpo: { status: 'paused' } })

    const resultado = await suspenderCobrosRemotos(PREAPPROVAL, 'pausar')

    expect(resultado.ok).toBe(true)
    expect(resultado.estadoRemoto).toBe('paused')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(MP_BASE + PREAPPROVAL)
    expect(init.method).toBe('PUT')
    expect(JSON.parse(String(init.body))).toEqual({ status: 'paused' })
    const cabeceras = init.headers as Record<string, string>
    expect(cabeceras.Authorization).toBe('Bearer token-de-prueba')
  })

  test('reactivar envia PUT con status authorized', async () => {
    const fetchMock = mockFetch({ ok: true, status: 200, cuerpo: { status: 'authorized' } })

    const resultado = await suspenderCobrosRemotos(PREAPPROVAL, 'reactivar')

    expect(resultado.ok).toBe(true)
    expect(resultado.estadoRemoto).toBe('authorized')
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({ status: 'authorized' })
  })

  test('una respuesta vacia del proveedor no confirma la operacion', async () => {
    mockFetch({ ok: true, status: 200, cuerpo: '' })

    const resultado = await suspenderCobrosRemotos(PREAPPROVAL, 'pausar')

    expect(resultado).toEqual({
      ok: false,
      codigoError: 'mp_invalid_response',
      httpStatus: 200,
    })
  })

  test('un estado remoto distinto al solicitado no se considera éxito', async () => {
    mockFetch({ ok: true, status: 200, cuerpo: { status: 'authorized' } })

    const resultado = await suspenderCobrosRemotos(PREAPPROVAL, 'pausar')

    expect(resultado).toEqual({
      ok: false,
      codigoError: 'mp_status_mismatch',
      httpStatus: 200,
    })
  })

  test('un 2xx sin estado remoto no se considera éxito', async () => {
    mockFetch({ ok: true, status: 204, cuerpo: '' })

    const resultado = await suspenderCobrosRemotos(PREAPPROVAL, 'pausar')

    expect(resultado.ok).toBe(false)
    expect(resultado.codigoError).toBe('mp_invalid_response')
    expect(resultado.httpStatus).toBe(204)
  })

  test('un rechazo del proveedor se propaga como fallo, nunca como exito', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockFetch({ ok: false, status: 400, cuerpo: { message: 'sensitive provider response' } })

    const resultado = await suspenderCobrosRemotos(PREAPPROVAL, 'pausar')

    expect(resultado.ok).toBe(false)
    expect(resultado.omitida).toBeUndefined()
    expect(resultado.codigoError).toBe('mp_http_error')
    expect(resultado.httpStatus).toBe(400)
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain('sensitive provider response')
  })

  test('un error de red se propaga como fallo', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('socket cerrado')
      }),
    )

    const resultado = await suspenderCobrosRemotos(PREAPPROVAL, 'pausar')

    expect(resultado.ok).toBe(false)
    expect(resultado.codigoError).toBe('mp_network_error')
  })

  test('los logs de error contienen sólo id interno, estado HTTP y código controlado', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockFetch({ ok: false, status: 503, cuerpo: { message: 'provider detail must not leak' } })

    await suspenderCobrosRemotos(PREAPPROVAL, 'pausar', { operationId: 'internal-operation-1' })

    const logs = JSON.stringify(consoleError.mock.calls)
    expect(logs).toContain('internal-operation-1')
    expect(logs).toContain('503')
    expect(logs).toContain('mp_http_error')
    expect(logs).not.toContain(PREAPPROVAL)
    expect(logs).not.toContain('provider detail must not leak')
  })

  test('sin credenciales la operacion se omite y no se llama al proveedor', async () => {
    delete process.env.MERCADO_PAGO_ACCESS_TOKEN
    const fetchMock = mockFetch({ ok: true, status: 200, cuerpo: { status: 'paused' } })

    const resultado = await suspenderCobrosRemotos(PREAPPROVAL, 'pausar')

    expect(resultado.ok).toBe(false)
    expect(resultado.omitida).toBe(true)
    expect(resultado.codigoError).toBe('mp_credentials_missing')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('estado remoto frente a la congelacion', () => {
  test('paused es compatible con una congelacion reversible', () => {
    expect(estadoRemotoCompatibleConCongelacion('paused')).toBe(true)
  })

  test('authorized tambien es compatible: es el estado de reanudacion', () => {
    expect(estadoRemotoCompatibleConCongelacion('authorized')).toBe(true)
  })

  test('cancelled no es compatible: el proveedor ya cerro el mandato', () => {
    expect(estadoRemotoCompatibleConCongelacion('cancelled')).toBe(false)
  })

  test('un estado desconocido no se trata como compatible', () => {
    expect(estadoRemotoCompatibleConCongelacion('pendiente')).toBe(false)
  })
})