// Cola transaccional de operaciones remotas (regla 4.1).
//
// Estas pruebas evaluan el patron outbox: la operacion remota se escribe dentro
// de la transaccion local y el worker la ejecuta despues. Los casos cubren las
// tres propiedades que el documento rector exige y que el diseño anterior no
// tenia: atomicidad entre congelacion y cola, reintento persistente tras un
// fallo del proveedor, y reclamo exclusivo ante concurrencia.
//
// El ejecutor del proveedor se inyecta: ninguna prueba realiza llamadas reales
// a Mercado Pago ni utiliza credenciales.
import { describe, expect, test, beforeEach, afterEach, vi } from 'vitest'
import {
  encolarOperacionRemota,
  procesarOutboxRemoto,
  nextOutboxRetry,
  listarOperacionesRemotasPendientes,
  OUTBOX_RETRY_SCHEDULE_MINUTES,
  OUTBOX_REQUEST_TIMEOUT_MS,
  OUTBOX_CLAIM_LEASE_MINUTES,
} from '@/lib/billing/outbox'
import { getOrCreateIsolatedTestDatabase } from '../test-database'
import type { DbCliente } from '@/lib/db'
import { PrismaClient } from '@prisma/client'

const aislada = getOrCreateIsolatedTestDatabase('unit')
const cliente: DbCliente = new PrismaClient({
  datasources: { db: { url: aislada.databaseUrl } },
})
const ORIGINAL_TOKEN = process.env.MERCADO_PAGO_ACCESS_TOKEN

beforeEach(async () => {
  // La base aislada se comparte entre ficheros del mismo proceso: partir de una
  // cola vacia hace que cada caso cuente solo lo que encola el mismo.
  await cliente.operacionRemota.deleteMany({})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  if (ORIGINAL_TOKEN === undefined) delete process.env.MERCADO_PAGO_ACCESS_TOKEN
  else process.env.MERCADO_PAGO_ACCESS_TOKEN = ORIGINAL_TOKEN
})

describe('nextOutboxRetry — calendario de reintentos', () => {
  test('el calendario es acotado y termina en agotado', () => {
    const base = new Date('2026-12-17T00:00:00Z')
    const esperado = OUTBOX_RETRY_SCHEDULE_MINUTES.map(
      minutos => new Date(base.getTime() + minutos * 60_000).toISOString(),
    )
    for (let i = 0; i < OUTBOX_RETRY_SCHEDULE_MINUTES.length; i++) {
      expect(nextOutboxRetry(i, base).nextRetryAt?.toISOString()).toBe(esperado[i])
    }
    const agotado = nextOutboxRetry(OUTBOX_RETRY_SCHEDULE_MINUTES.length, base)
    expect(agotado.exhausted).toBe(true)
    expect(agotado.nextRetryAt).toBeNull()
  })

  test('el tiempo total de espera hasta el ultimo reintento es 86 minutos', () => {
    expect(OUTBOX_RETRY_SCHEDULE_MINUTES.reduce((total, minutos) => total + minutos, 0)).toBe(86)
  })

  test('el timeout del proveedor es al menos diez veces menor que el lease', () => {
    expect(OUTBOX_REQUEST_TIMEOUT_MS)
      .toBeLessThan(OUTBOX_CLAIM_LEASE_MINUTES * 60_000 / 10)
  })

  test('mas alla del calendario sigue agotado, no vuelve a replanificar', () => {
    const base = new Date('2026-12-17T00:00:00Z')
    expect(nextOutboxRetry(99, base).exhausted).toBe(true)
  })
})

describe('encolarOperacionRemota — atomicidad con la operacion local', () => {
  test('la fila queda pendiente con el contexto de auditoria', async () => {
    const usuario = await cliente.user.create({
      data: { email: 'outbox-a@axiom.mx', passwordHash: 'h' },
    })
    // El plan 'pro' lo crea el seed: upsert por su clave natural evita depender
  // del estado previo de la base aislada.
  const plan = await cliente.plan.upsert({
    where: { code: 'pro' },
    update: {},
    create: {
      code: 'pro',
      name: 'Pro',
      priceMxn: 299,
      priceUsdCents: 1900,
      featuresJson: JSON.stringify({ maxSessionsPerMonth: 500 }),
    },
  })
    const suscripcion = await cliente.subscription.create({
      data: {
        userId: usuario.id,
        planId: plan.id,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 86_400_000),
        mercadoPagoSubscriptionId: 'preapproval-a',
      },
    })

    const id = await encolarOperacionRemota(cliente, {
      referenciaRemota: 'preapproval-a',
      operacion: 'pausar',
      userId: usuario.id,
      subscriptionId: suscripcion.id,
    })

    const fila = await cliente.operacionRemota.findUnique({ where: { id } })
    expect(fila?.estado).toBe('pendiente')
    expect(fila?.operacion).toBe('pausar')
    expect(fila?.referenciaRemota).toBe('preapproval-a')
    expect(fila?.userId).toBe(usuario.id)
    expect(fila?.subscriptionId).toBe(suscripcion.id)
    expect(fila?.ultimoError).toBeNull()
    expect(fila?.estadoRemoto).toBeNull()
  })

  test('un rollback de la transaccion descarta tambien la operacion encolada', async () => {
    // Es la garantia central del patron: si la transaccion local falla, no debe
    // quedar una operacion remota huerfana que pause un cobro que no se congelo.
    const usuario = await cliente.user.create({
      data: { email: 'outbox-b@axiom.mx', passwordHash: 'h' },
    })
    let error: unknown = null
    try {
      await cliente.$transaction(async tx => {
        await encolarOperacionRemota(tx, {
          referenciaRemota: 'preapproval-b',
          operacion: 'pausar',
          userId: usuario.id,
        })
        throw new Error('FALLO_LOCAL_SIMULADO')
      })
    } catch (e) {
      error = e
    }
    expect((error as Error).message).toBe('FALLO_LOCAL_SIMULADO')
    const restantes = await cliente.operacionRemota.count({
      where: { referenciaRemota: 'preapproval-b' },
    })
    expect(restantes).toBe(0)
  })
})

describe('procesarOutboxRemoto — ejecucion y resultado real', () => {
  test('aplica la operacion y registra el estado informado por el proveedor', async () => {
    const id = await encolarOperacionRemota(cliente, {
      referenciaRemota: 'preapproval-c',
      operacion: 'pausar',
    })

    const ejecutadas: Array<{ referenciaRemota: string; operacion: string }> = []
    const resultado = await procesarOutboxRemoto({
      now: new Date('2026-12-17T00:00:00Z'),
      cliente,
      ejecutor: async op => {
        ejecutadas.push({ referenciaRemota: op.referenciaRemota, operacion: op.operacion })
        return { ok: true, estadoRemoto: 'paused' }
      },
    })

    expect(ejecutadas).toEqual([{ referenciaRemota: 'preapproval-c', operacion: 'pausar' }])
    expect(resultado).toEqual({ procesadas: 1, aplicadas: 1, omitidas: 0, reagendadas: 0, fallidas: 0 })

    const fila = await cliente.operacionRemota.findUnique({ where: { id } })
    expect(fila?.estado).toBe('aplicada')
    expect(fila?.estadoRemoto).toBe('paused')
    expect(fila?.processedAt).not.toBeNull()
    expect(fila?.claimedAt).toBeNull()
  })

  test('distinguir omitida de fallida: sin credenciales no consume el calendario', async () => {
    const id = await encolarOperacionRemota(cliente, {
      referenciaRemota: 'preapproval-d',
      operacion: 'pausar',
    })

    const resultado = await procesarOutboxRemoto({
      cliente,
      ejecutor: async () => ({ ok: false, omitida: true, codigoError: 'mp_credentials_missing' }),
    })

    expect(resultado.omitidas).toBe(1)
    expect(resultado.reagendadas).toBe(0)
    const fila = await cliente.operacionRemota.findUnique({ where: { id } })
    expect(fila?.estado).toBe('omitida')
    expect(fila?.intentos).toBe(0)
    expect(fila?.nextRetryAt).toBeNull()
    expect(fila?.ultimoError).toBe('mp_credentials_missing')
  })

  test('un fallo del proveedor reprograma con backoff y conserva el numero de intento', async () => {
    const id = await encolarOperacionRemota(cliente, {
      referenciaRemota: 'preapproval-e',
      operacion: 'pausar',
    })
    const ahora = new Date('2026-12-17T00:00:00Z')
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const primero = await procesarOutboxRemoto({
      now: ahora,
      cliente,
      ejecutor: async () => ({ ok: false, codigoError: 'mp_http_error', httpStatus: 500 }),
    })
    expect(primero.reagendadas).toBe(1)

    let fila = await cliente.operacionRemota.findUnique({ where: { id } })
    expect(fila?.estado).toBe('pendiente')
    expect(fila?.intentos).toBe(1)
    expect(fila?.ultimoError).toBe('http_500_mp_http_error')
    const log = String(consoleWarn.mock.calls[0]?.[0] ?? '')
    expect(log).toContain('"remote_action":"pausar"')
    expect(log).toContain('"attempt":1')
    expect(fila?.nextRetryAt?.toISOString()).toBe(
      new Date(ahora.getTime() + OUTBOX_RETRY_SCHEDULE_MINUTES[0]! * 60_000).toISOString(),
    )
    expect(fila?.claimedAt).toBeNull()

    // Antes del vencimiento el worker no la toca: el backoff se respeta.
    const sinVencer = await procesarOutboxRemoto({ now: ahora, cliente, ejecutor: async () => ({ ok: true }) })
    expect(sinVencer.procesadas).toBe(0)

    // Vencido el plazo se reintenta y, esta vez, el proveedor responde.
    const despues = new Date(ahora.getTime() + OUTBOX_RETRY_SCHEDULE_MINUTES[0]! * 60_000 + 1000)
    const segundo = await procesarOutboxRemoto({
      now: despues,
      cliente,
      ejecutor: async () => ({ ok: true, estadoRemoto: 'paused' }),
    })
    expect(segundo.aplicadas).toBe(1)
    fila = await cliente.operacionRemota.findUnique({ where: { id } })
    expect(fila?.estado).toBe('aplicada')
  })

  test('el calendario agotado deja la fila fallida para reconciliacion, no invisible', async () => {
    const id = await encolarOperacionRemota(cliente, {
      referenciaRemota: 'preapproval-f',
      operacion: 'pausar',
    })
    // El calendario se consume completo: cada fallo programa el siguiente plazo y
    // el ultimo, al no tener donde replanificar, deja la fila terminal.
    let ahora = new Date('2026-12-17T00:00:00Z')
    for (let i = 0; i < OUTBOX_RETRY_SCHEDULE_MINUTES.length; i++) {
      const ciclo = await procesarOutboxRemoto({
        now: ahora,
        cliente,
        ejecutor: async () => ({ ok: false, codigoError: 'mp_http_error', httpStatus: 500 }),
      })
      if (i < OUTBOX_RETRY_SCHEDULE_MINUTES.length - 1) expect(ciclo.reagendadas).toBe(1)
      ahora = new Date(ahora.getTime() + 60 * 60_000)
    }
    const agotado = await procesarOutboxRemoto({
      now: ahora,
      cliente,
      ejecutor: async () => ({ ok: false, codigoError: 'mp_http_error', httpStatus: 500 }),
    })
    expect(agotado.fallidas).toBe(1)
    const fila = await cliente.operacionRemota.findUnique({ where: { id } })
    expect(fila?.estado).toBe('fallida')
    expect(fila?.intentos).toBe(OUTBOX_RETRY_SCHEDULE_MINUTES.length + 1)
    expect(fila?.nextRetryAt).toBeNull()

    const pendientes = await listarOperacionesRemotasPendientes(cliente)
    expect(pendientes.map(p => p.id)).toContain(id)
  })

  test('un ejecutor que lanza se trata como fallo y no detiene el resto del lote', async () => {
    const buena = await encolarOperacionRemota(cliente, { referenciaRemota: 'preapproval-g', operacion: 'pausar' })
    await encolarOperacionRemota(cliente, { referenciaRemota: 'preapproval-h', operacion: 'pausar' })

    const resultado = await procesarOutboxRemoto({
      cliente,
      ejecutor: async op => {
        if (op.referenciaRemota === 'preapproval-g') throw new Error('private network details')
        return { ok: true, estadoRemoto: 'paused' }
      },
    })
    expect(resultado.procesadas).toBe(2)
    expect(resultado.aplicadas).toBe(1)
    expect(resultado.reagendadas).toBe(1)

    const fallida = await cliente.operacionRemota.findUnique({ where: { id: buena } })
    expect(fallida?.estado).toBe('pendiente')
    expect(fallida?.ultimoError).toBe('executor_error')
  })

  test('un estado de éxito ausente o incompatible no aplica la operación', async () => {
    const sinEstado = await encolarOperacionRemota(cliente, {
      referenciaRemota: 'preapproval-no-status',
      operacion: 'pausar',
    })
    const estadoIncorrecto = await encolarOperacionRemota(cliente, {
      referenciaRemota: 'preapproval-wrong-status',
      operacion: 'pausar',
    })

    const resultado = await procesarOutboxRemoto({
      cliente,
      ejecutor: async op => op.referenciaRemota === 'preapproval-no-status'
        ? { ok: true }
        : { ok: true, estadoRemoto: 'authorized' },
    })

    expect(resultado.reagendadas).toBe(2)
    const filas = await cliente.operacionRemota.findMany({
      where: { id: { in: [sinEstado, estadoIncorrecto] } },
      orderBy: { referenciaRemota: 'asc' },
    })
    expect(filas.map(fila => [fila.estado, fila.ultimoError])).toEqual([
      ['pendiente', 'mp_status_missing'],
      ['pendiente', 'mp_status_mismatch'],
    ])
  })

  test('el ejecutor no puede persistir texto arbitrario como código de error', async () => {
    const id = await encolarOperacionRemota(cliente, {
      referenciaRemota: 'preapproval-untrusted-code',
      operacion: 'pausar',
    })

    await procesarOutboxRemoto({
      cliente,
      ejecutor: async () => ({
        ok: false,
        codigoError: 'sensitive provider detail',
      }),
    })

    const fila = await cliente.operacionRemota.findUnique({ where: { id } })
    expect(fila?.ultimoError).toBe('unknown_error')
  })

  test('el ejecutor HTTP predeterminado usa fetch simulado y persiste sólo códigos seguros', async () => {
    process.env.MERCADO_PAGO_ACCESS_TOKEN = 'token-de-prueba'
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 502,
      json: async () => ({ message: 'sensitive provider response' }),
    }))
    vi.stubGlobal('fetch', fetchMock)
    const id = await encolarOperacionRemota(cliente, {
      referenciaRemota: 'private-preapproval-reference',
      operacion: 'pausar',
    })

    const resultado = await procesarOutboxRemoto({ cliente })

    expect(resultado.reagendadas).toBe(1)
    const fila = await cliente.operacionRemota.findUnique({ where: { id } })
    expect(fila?.ultimoError).toBe('http_502_mp_http_error')
    const logs = JSON.stringify(consoleError.mock.calls)
    expect(logs).toContain(id)
    expect(logs).toContain('502')
    expect(logs).toContain('mp_http_error')
    expect(logs).not.toContain('private-preapproval-reference')
    expect(logs).not.toContain('sensitive provider response')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('procesarOutboxRemoto — reclamo exclusivo y recuperacion de huerfanos', () => {
  test('dos workers concurrentes no ejecutan la misma operacion dos veces', async () => {
    await encolarOperacionRemota(cliente, { referenciaRemota: 'preapproval-i', operacion: 'pausar' })
    // Retardo para hacer determinista la ventana: ambos leen 'pendiente' antes de
    // que cualquiera escriba 'procesando'.
    const claimTokens: string[] = []
    const ejecutorLento = async (op: { id: string; referenciaRemota: string }) => {
      const fila = await cliente.operacionRemota.findUnique({ where: { id: op.id } })
      if (fila?.claimToken) claimTokens.push(fila.claimToken)
      await new Promise(r => setTimeout(r, 40))
      return { ok: true, estadoRemoto: 'paused', referenciaRemota: op.referenciaRemota }
    }
    const [a, b] = await Promise.all([
      procesarOutboxRemoto({ cliente, ejecutor: ejecutorLento }),
      procesarOutboxRemoto({ cliente, ejecutor: ejecutorLento }),
    ])
    // La operacion se reclama una sola vez: el reparto suma exactamente una.
    expect(a.procesadas + b.procesadas).toBe(1)
    expect(a.aplicadas + b.aplicadas).toBe(1)
    expect(claimTokens).toHaveLength(1)
    expect(claimTokens[0]).toMatch(/^[0-9a-f-]{36}$/i)

    const filas = await cliente.operacionRemota.findMany({ where: { referenciaRemota: 'preapproval-i' } })
    expect(filas).toHaveLength(1)
    expect(filas[0]?.estado).toBe('aplicada')
    expect(filas[0]?.claimToken).toBeNull()
  })

  test(`una fila 'procesando' con claimedAt vencido se recupera y no se pierde`, async () => {
    const id = await encolarOperacionRemota(cliente, { referenciaRemota: 'preapproval-j', operacion: 'pausar' })
    // Simula un worker que murio tras reclamar: claimedAt antiguo, estado en vuelo.
    const vencido = new Date('2026-12-17T00:00:00Z')
    await cliente.operacionRemota.update({
      where: { id },
      data: { estado: 'procesando', claimedAt: new Date(vencido.getTime() - OUTBOX_CLAIM_LEASE_MINUTES * 60_000 - 60_000) },
    })

    const resultado = await procesarOutboxRemoto({
      now: vencido,
      cliente,
      ejecutor: async () => ({ ok: true, estadoRemoto: 'paused' }),
    })
    expect(resultado.aplicadas).toBe(1)
    const fila = await cliente.operacionRemota.findUnique({ where: { id } })
    expect(fila?.estado).toBe('aplicada')
  })

  test('recupera un lease vencido heredado con claimToken nulo y genera uno nuevo', async () => {
    const id = await encolarOperacionRemota(cliente, {
      referenciaRemota: 'preapproval-legacy-null-token',
      operacion: 'pausar',
    })
    const ahora = new Date('2026-12-17T00:00:00Z')
    await cliente.operacionRemota.update({
      where: { id },
      data: {
        estado: 'procesando',
        claimedAt: new Date(ahora.getTime() - OUTBOX_CLAIM_LEASE_MINUTES * 60_000 - 1),
        claimToken: null,
      },
    })

    let tokenDuranteEjecucion: string | null = null
    const resultado = await procesarOutboxRemoto({
      now: ahora,
      cliente,
      ejecutor: async op => {
        tokenDuranteEjecucion = (await cliente.operacionRemota.findUnique({
          where: { id: op.id },
          select: { claimToken: true },
        }))?.claimToken ?? null
        return { ok: true, estadoRemoto: 'paused' }
      },
    })

    expect(resultado.aplicadas).toBe(1)
    expect(tokenDuranteEjecucion).toMatch(/^[0-9a-f-]{36}$/i)
    expect((await cliente.operacionRemota.findUnique({ where: { id } }))?.claimToken).toBeNull()
  })

  test('no llama al proveedor si pierde el claim antes de la llamada', async () => {
    const id = await encolarOperacionRemota(cliente, {
      referenciaRemota: 'preapproval-owner-check',
      operacion: 'pausar',
    })
    const ejecutor = vi.fn(async () => ({ ok: true, estadoRemoto: 'paused' }))
    const clienteConClaimPerdido: DbCliente = new Proxy(cliente, {
      get(target, propiedad, receptor) {
        if (propiedad !== 'operacionRemota') return Reflect.get(target, propiedad, receptor)
        const delegado = Reflect.get(target, propiedad, receptor)
        return new Proxy(delegado, {
          get(targetDelegado, miembro, receptorDelegado) {
            if (miembro !== 'findFirst') {
              return Reflect.get(targetDelegado, miembro, receptorDelegado)
            }
            const buscarOriginal = targetDelegado.findFirst.bind(targetDelegado)
            return async (args: Parameters<typeof buscarOriginal>[0]) => {
              if (args?.where?.claimToken) {
                await targetDelegado.update({
                  where: { id },
                  data: { claimToken: 'replacement-worker-token' },
                })
              }
              return buscarOriginal(args)
            }
          },
        })
      },
    })

    const resultado = await procesarOutboxRemoto({ cliente: clienteConClaimPerdido, ejecutor })

    expect(resultado.procesadas).toBe(0)
    expect(ejecutor).not.toHaveBeenCalled()
    expect((await cliente.operacionRemota.findUnique({ where: { id } }))?.claimToken)
      .toBe('replacement-worker-token')
  })

  test('una fila reclamada recientemente no la roba otro worker', async () => {
    const id = await encolarOperacionRemota(cliente, { referenciaRemota: 'preapproval-k', operacion: 'pausar' })
    const ahora = new Date('2026-12-17T00:00:00Z')
    await cliente.operacionRemota.update({
      where: { id },
      data: { estado: 'procesando', claimedAt: new Date(ahora.getTime() - 60_000) },
    })

    const resultado = await procesarOutboxRemoto({
      now: ahora,
      cliente,
      ejecutor: async () => ({ ok: true, estadoRemoto: 'paused' }),
    })
    // El lease sigue vigente: la operacion esta en vuelo, no debe reenviarse.
    expect(resultado.procesadas).toBe(0)
    const fila = await cliente.operacionRemota.findUnique({ where: { id } })
    expect(fila?.estado).toBe('procesando')
  })

  test('el indice parcial rechaza una segunda operacion activa identica', async () => {
    // Regla de la Fase 3: dos congelaciones simultaneas de la misma suscripcion
    // no deben encolar dos pausas. La restriccion vive en el motor, no en una
    // lectura previa sujeta a carrera.
    const ref = 'preapproval-unico'
    await encolarOperacionRemota(cliente, { referenciaRemota: ref, operacion: 'pausar' })
    let rechazado = false
    try {
      await encolarOperacionRemota(cliente, { referenciaRemota: ref, operacion: 'pausar' })
    } catch {
      rechazado = true
    }
    expect(rechazado).toBe(true)
    expect(await cliente.operacionRemota.count({ where: { referenciaRemota: ref } })).toBe(1)
  })

  test('el historial resuelto no bloquea una nueva operacion posterior', async () => {
    const ref = 'preapproval-historico'
    await encolarOperacionRemota(cliente, { referenciaRemota: ref, operacion: 'pausar' })
    await cliente.operacionRemota.updateMany({
      where: { referenciaRemota: ref, estado: 'pendiente' },
      data: { estado: 'aplicada' },
    })
    // Mismo par (referencia, accion): la restriccion es parcial y solo cubre las
    // filas activas, de modo que la traza de auditoria no impide operar despues.
    const otra = await encolarOperacionRemota(cliente, { referenciaRemota: ref, operacion: 'pausar' })
    expect(await cliente.operacionRemota.count({ where: { referenciaRemota: ref } })).toBe(2)
    const fila = await cliente.operacionRemota.findUnique({ where: { id: otra } })
    expect(fila?.estado).toBe('pendiente')
  })

  test('el proveedor recibe la operacion encolada, no una inventada', async () => {
    await encolarOperacionRemota(cliente, { referenciaRemota: 'preapproval-l', operacion: 'reactivar' })
    const vistas: string[] = []
    await procesarOutboxRemoto({
      cliente,
      ejecutor: async op => {
        vistas.push(op.operacion)
        return { ok: true, estadoRemoto: 'authorized' }
      },
    })
    expect(vistas).toEqual(['reactivar'])
  })
})