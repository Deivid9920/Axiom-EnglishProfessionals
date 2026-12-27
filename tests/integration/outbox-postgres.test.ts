/**
 * Cola de operaciones remotas sobre PostgreSQL real (Testcontainers).
 *
 * Estas pruebas ejecutan `encolarOperacionRemota()` y `procesarOutboxRemoto()`
 * contra el mismo servicio que usan los flujos de congelacion y liberacion, con
 * el cliente Prisma generado desde `prisma/schema.prisma` para PostgreSQL. No
 * reproducen el algoritmo: importan y ejercitan el modulo real, de modo que un
 * cambio en su logica se evalua aqui y no solo en las pruebas unitarias.
 *
 * El entorno es desechable. `DATABASE_URL` se redefine antes de importar los
 * modulos de `src/lib` para que ninguna prueba pueda alcanzar una base
 * persistente. El ejecutor del proveedor se inyecta: ninguna prueba realiza
 * llamadas reales a Mercado Pago.
 */
import { describe, expect, test, beforeAll, afterAll, vi } from 'vitest'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { assertDockerAvailable, startPostgresForTests } from '../postgres-container'
import { PG_TEST_CLIENT_PATH } from '../../scripts/postgres-client-paths'
import {
  encolarOperacionRemota,
  procesarOutboxRemoto,
  OUTBOX_RETRY_SCHEDULE_MINUTES,
  OUTBOX_CLAIM_LEASE_MINUTES,
} from '../../src/lib/billing/outbox'

let teardown: (() => Promise<void>) | null = null
let pg: any = null

beforeAll(async () => {
  await assertDockerAvailable()
  const env = await startPostgresForTests()
  pg = new (await import(
    join(process.cwd(), ...PG_TEST_CLIENT_PATH, 'index.js')
  )).PrismaClient({ datasources: { db: { url: env.databaseUrl } } })
  await pg.$connect()
  teardown = env.teardown

  // Redefinir antes de importar: el cliente por defecto de src/lib toma este
  // destino aislado, nunca la base persistente.
  process.env.DATABASE_URL = env.databaseUrl
}, 300_000)

afterAll(async () => {
  delete process.env.DATABASE_URL
  await pg?.$disconnect()
  await teardown?.()
}, 120_000)

function referencia(): string {
  return `preapproval-${randomBytes(6).toString('hex')}`
}

async function encolar(ref: string, operacion = 'pausar') {
  return pg.operacionRemota.create({
    data: { referenciaRemota: ref, operacion },
    select: { id: true },
  })
}

describe('Cola de operaciones remotas sobre PostgreSQL', () => {
  test('el commit confirma la operacion remota junto con la congelacion local', async () => {
    const ref = referencia()
    // Una transaccion que encola y revierte: si el patron outbox es correcto, la
    // operacion remota no sobrevive al rollback.
    let error: unknown = null
    try {
      await pg.$transaction(async (tx: any) => {
        await encolarOperacionRemota(tx, { referenciaRemota: ref, operacion: 'pausar' })
        throw new Error('FALLO_LOCAL_SIMULADO')
      })
    } catch (e) {
      error = e
    }
    expect((error as Error).message).toBe('FALLO_LOCAL_SIMULADO')
    const huerfanas = await pg.operacionRemota.count({ where: { referenciaRemota: ref } })
    expect(huerfanas).toBe(0)
  })

  test('un fallo del proveedor reprograma y, tras reintentar, la operacion se aplica', async () => {
    const ref = referencia()
    await encolar(ref)
    const ahora = new Date('2026-12-17T00:00:00Z')

    const primero = await procesarOutboxRemoto({
      now: ahora,
      cliente: pg,
      ejecutor: async () => ({ ok: false, codigoError: 'mp_http_error', httpStatus: 500 }),
    })
    expect(primero.reagendadas).toBe(1)

    let fila = await pg.operacionRemota.findFirst({ where: { referenciaRemota: ref } })
    expect(fila.estado).toBe('pendiente')
    expect(fila.intentos).toBe(1)
    expect(fila.nextRetryAt.toISOString()).toBe(
      new Date(ahora.getTime() + OUTBOX_RETRY_SCHEDULE_MINUTES[0]! * 60_000).toISOString(),
    )

    // Antes del vencimiento el worker no la toca: el backoff se respeta.
    expect((await procesarOutboxRemoto({
      now: ahora,
      cliente: pg,
      ejecutor: async () => ({ ok: true }),
    })).procesadas).toBe(0)

    const despues = new Date(ahora.getTime() + OUTBOX_RETRY_SCHEDULE_MINUTES[0]! * 60_000 + 1_000)
    const segundo = await procesarOutboxRemoto({
      now: despues,
      cliente: pg,
      ejecutor: async () => ({ ok: true, estadoRemoto: 'paused' }),
    })
    expect(segundo.aplicadas).toBe(1)
    fila = await pg.operacionRemota.findFirst({ where: { referenciaRemota: ref } })
    expect(fila.estado).toBe('aplicada')
    expect(fila.estadoRemoto).toBe('paused')
  })

  test('dos workers concurrentes ejecutan la operacion una sola vez', async () => {
    const ref = referencia()
    await encolar(ref)

    const ejecutorLento = async (op: { id: string; referenciaRemota: string; operacion: string }) => {
      await new Promise(r => setTimeout(r, 50))
      return { ok: true, estadoRemoto: 'paused' }
    }
    const [a, b] = await Promise.all([
      procesarOutboxRemoto({ cliente: pg, ejecutor: ejecutorLento }),
      procesarOutboxRemoto({ cliente: pg, ejecutor: ejecutorLento }),
    ])

    // El bloqueo de fila de PostgreSQL hace que el segundo worker obtenga conteo
    // cero sobre las filas ya reclamadas: el reparto suma exactamente una.
    expect(a.procesadas + b.procesadas).toBe(1)
    expect(a.aplicadas + b.aplicadas).toBe(1)

    const filas = await pg.operacionRemota.findMany({ where: { referenciaRemota: ref } })
    expect(filas).toHaveLength(1)
    expect(filas[0].estado).toBe('aplicada')
  }, 60_000)

  test('un worker que pierde el claim no sobrescribe el resultado del nuevo dueño', async () => {
    const ref = referencia()
    const { id } = await encolar(ref)
    const ahoraAntigua = new Date(Date.now() - 10 * 60_000)
    let inicioLlamada!: () => void
    let liberarLlamada!: () => void
    const llamadaIniciada = new Promise<void>(resolve => { inicioLlamada = resolve })
    const esperarRespuesta = new Promise<void>(resolve => { liberarLlamada = resolve })
    let tokenAntiguo: string | null = null
    let tokenNuevo: string | null = null

    const workerAntiguo = procesarOutboxRemoto({
      now: ahoraAntigua,
      cliente: pg,
      ejecutor: async () => {
        tokenAntiguo = (await pg.operacionRemota.findUnique({
          where: { id },
          select: { claimToken: true },
        }))?.claimToken ?? null
        inicioLlamada()
        await esperarRespuesta
        return { ok: false, codigoError: 'mp_http_error', httpStatus: 500 }
      },
    })
    await llamadaIniciada

    const ahoraRecuperacion = new Date(
      ahoraAntigua.getTime() + OUTBOX_CLAIM_LEASE_MINUTES * 60_000 + 1,
    )
    const recuperacion = await procesarOutboxRemoto({
      now: ahoraRecuperacion,
      cliente: pg,
      ejecutor: async () => {
        tokenNuevo = (await pg.operacionRemota.findUnique({
          where: { id },
          select: { claimToken: true },
        }))?.claimToken ?? null
        return { ok: true, estadoRemoto: 'paused' }
      },
    })

    liberarLlamada()
    const resultadoAntiguo = await workerAntiguo
    const fila = await pg.operacionRemota.findUnique({ where: { id } })

    expect(tokenAntiguo).toBeTruthy()
    expect(tokenNuevo).toBeTruthy()
    expect(tokenNuevo).not.toBe(tokenAntiguo)
    expect(recuperacion.aplicadas).toBe(1)
    expect(resultadoAntiguo.aplicadas + resultadoAntiguo.reagendadas + resultadoAntiguo.fallidas)
      .toBe(0)
    expect(fila.estado).toBe('aplicada')
    expect(fila.ultimoError).toBeNull()
    expect(fila.intentos).toBe(0)
    expect(fila.estadoRemoto).toBe('paused')
  }, 60_000)

  test('dos recuperaciones que leyeron el mismo claimedAt vencido solo reclaman una vez', async () => {
    const ref = referencia()
    const { id } = await encolar(ref)
    const ahora = new Date()
    await pg.operacionRemota.update({
      where: { id },
      data: {
        estado: 'procesando',
        claimedAt: new Date(ahora.getTime() - OUTBOX_CLAIM_LEASE_MINUTES * 60_000 - 1),
        claimToken: null,
      },
    })

    const findManyOriginal = pg.operacionRemota.findMany.bind(pg.operacionRemota)
    let lecturas = 0
    let liberarLecturas!: () => void
    const ambasLeen = new Promise<void>(resolve => { liberarLecturas = resolve })
    const findManySpy = vi.spyOn(pg.operacionRemota, 'findMany').mockImplementation(async args => {
      const filas = await findManyOriginal(args)
      lecturas++
      if (lecturas === 2) liberarLecturas()
      await ambasLeen
      return filas
    })
    const tokens: string[] = []
    const ejecutor = async () => {
      const fila = await pg.operacionRemota.findUnique({
        where: { id },
        select: { claimToken: true },
      })
      if (fila?.claimToken) tokens.push(fila.claimToken)
      return { ok: true, estadoRemoto: 'paused' }
    }

    try {
      const [a, b] = await Promise.all([
        procesarOutboxRemoto({ now: ahora, cliente: pg, ejecutor }),
        procesarOutboxRemoto({ now: ahora, cliente: pg, ejecutor }),
      ])
      expect(a.procesadas + b.procesadas).toBe(1)
      expect(a.aplicadas + b.aplicadas).toBe(1)
      expect(tokens).toHaveLength(1)
    } finally {
      findManySpy.mockRestore()
    }
  }, 60_000)

  test('no reclama reactivacion mientras una pausa anterior sigue en curso', async () => {
    const ref = referencia()
    await encolar(ref, 'pausar')
    await new Promise(resolve => setTimeout(resolve, 10))
    await encolar(ref, 'reactivar')
    let inicioPausa!: () => void
    let liberarPausa!: () => void
    const pausaIniciada = new Promise<void>(resolve => { inicioPausa = resolve })
    const esperarPausa = new Promise<void>(resolve => { liberarPausa = resolve })
    const acciones: string[] = []

    const pausa = procesarOutboxRemoto({
      cliente: pg,
      ejecutor: async op => {
        acciones.push(op.operacion)
        inicioPausa()
        await esperarPausa
        return { ok: true, estadoRemoto: 'paused' }
      },
    })
    await pausaIniciada

    const reactivacionBloqueada = await procesarOutboxRemoto({
      cliente: pg,
      ejecutor: async op => {
        acciones.push(op.operacion)
        return { ok: true, estadoRemoto: 'authorized' }
      },
    })
    expect(reactivacionBloqueada.procesadas).toBe(0)
    expect(acciones).toEqual(['pausar'])

    liberarPausa()
    expect((await pausa).aplicadas).toBe(1)
    const reactivacion = await procesarOutboxRemoto({
      cliente: pg,
      ejecutor: async op => {
        acciones.push(op.operacion)
        return { ok: true, estadoRemoto: 'authorized' }
      },
    })

    expect(reactivacion.aplicadas).toBe(1)
    expect(acciones).toEqual(['pausar', 'reactivar'])
  }, 60_000)

  test('una fila reclamada con lease vencido se recupera y no se pierde', async () => {
    const ref = referencia()
    const { id } = await encolar(ref)
    // Simula un worker que murio tras reclamar: claimedAt antiguo, estado en vuelo.
    await pg.operacionRemota.update({
      where: { id },
      data: {
        estado: 'procesando',
        claimedAt: new Date(Date.now() - 10 * 60_000),
        claimToken: null,
      },
    })

    let tokenDuranteEjecucion: string | null = null
    const resultado = await procesarOutboxRemoto({
      cliente: pg,
      ejecutor: async () => {
        tokenDuranteEjecucion = (await pg.operacionRemota.findUnique({
          where: { id },
          select: { claimToken: true },
        }))?.claimToken ?? null
        return { ok: true, estadoRemoto: 'paused' }
      },
    })
    expect(resultado.aplicadas).toBe(1)
    expect(tokenDuranteEjecucion).toMatch(/^[0-9a-f-]{36}$/i)
    const fila = await pg.operacionRemota.findUnique({ where: { id } })
    expect(fila.estado).toBe('aplicada')
    expect(fila.claimToken).toBeNull()
  }, 60_000)

  test('sin credenciales la operacion queda omitida, no aplicada', async () => {
    const ref = referencia()
    await encolar(ref)
    const resultado = await procesarOutboxRemoto({
      cliente: pg,
      ejecutor: async () => ({
        ok: false,
        omitida: true,
        codigoError: 'mp_credentials_missing',
      }),
    })
    expect(resultado.omitidas).toBe(1)
    const fila = await pg.operacionRemota.findFirst({ where: { referenciaRemota: ref } })
    expect(fila.estado).toBe('omitida')
    expect(fila.intentos).toBe(0)
  })
})