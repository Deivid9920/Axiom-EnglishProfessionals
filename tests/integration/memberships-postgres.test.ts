/**
 * Servicio real de membresias sobre PostgreSQL.
 *
 * Estas pruebas ejecutan `approveEnrollmentRequest()` y `releaseInstitutionMembership()`
 * tal como los invocan las rutas de API, sobre un cliente PostgreSQL generado
 * desde el mismo `prisma/schema.prisma`. No reproducen el algoritmo del servicio:
 * lo importan y lo ejercitan, de modo que un cambio en la logica de negocio se
 * evalua aqui y no solo en las pruebas unitarias sobre SQLite.
 *
 * El entorno es desechable. `DATABASE_URL` se redefine antes de importar los
 * modulos de `src/lib`, que leen la variable al construir su cliente por defecto,
 * para que ninguna prueba pueda alcanzar una base persistente aunque el cliente
 * inyectado no llegue a utilizarse.
 */
import { describe, expect, test, beforeAll, afterAll } from 'vitest'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { assertDockerAvailable, startPostgresForTests } from '../postgres-container'
import { PG_TEST_CLIENT_PATH } from '../../scripts/postgres-client-paths'
import {
  installReleaseFailpoint,
  releaseFailpointMessage,
  type ReleaseFailpoint,
} from '../membership-release-failpoint'

let teardown: (() => Promise<void>) | null = null
let pg: any = null

/** URI desechable de SQLite: solo existe para que el cliente por defecto de
 * `src/lib` tenga destino aislado si alguna ruta no recibe el cliente inyectado. */
const GUARD_SQLITE = 'file:' + join(
  process.cwd(),
  ...PG_TEST_CLIENT_PATH.slice(0, -1),
  'guard.sqlite',
)

let servicio: typeof import('../../src/lib/licenses') | null = null
let membresia: typeof import('../../src/lib/memberships') | null = null
let outbox: typeof import('../../src/lib/billing/outbox') | null = null

function etiqueta(prefijo: string): string {
  return `${prefijo}-${randomBytes(4).toString('hex')}`
}

function respuestaMercadoPago(init: RequestInit): Response {
  const estado = (JSON.parse(String(init.body)) as { status: string }).status
  return new Response(JSON.stringify({ status: estado }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Crea institucion, alumnos y solicitudes pendientes, y devuelve sus ids. */
async function prepararEscenario(opts: {
  asientos: number
  alumnos: number
}) {
  const inst = await pg.institution.create({
    data: {
      name: `Institucion ${etiqueta('I')}`,
      verificationCode: etiqueta('V').toUpperCase(),
      status: 'VERIFIED',
      verifiedAt: new Date(),
      seatsContracted: opts.asientos,
      staffSeats: 2,
    },
  })

  const alumnoIds: string[] = []
  for (let i = 0; i < opts.alumnos; i++) {
    const u = await pg.user.create({
      data: {
        email: `${etiqueta('a')}@axiom.mx`,
        passwordHash: 'h',
        name: `Alumno ${i}`,
        institutionId: inst.id,
      },
    })
    alumnoIds.push(u.id)
  }

  const solicitudIds: string[] = []
  for (const studentId of alumnoIds) {
    const r = await pg.enrollmentRequest.create({
      data: { institutionId: inst.id, studentId, status: 'pending' },
    })
    solicitudIds.push(r.id)
  }

  const aprobador = await pg.user.create({
    data: {
      email: `${etiqueta('c')}@axiom.mx`,
      passwordHash: 'h',
      name: 'Coordinador',
      institutionId: inst.id,
    },
  })

  return { institutionId: inst.id, alumnoIds, solicitudIds, aprobadorId: aprobador.id }
}

/** Crea un plan comercial y una suscripcion vigente para el alumno indicado. */
async function darSuscripcionPro(userId: string, diasRestantes: number, autoRenew: boolean) {
  const plan = await pg.plan.upsert({
    where: { code: 'pro' },
    update: {},
    create: {
      code: 'pro',
      name: 'Pro',
      priceMxn: 39900,
      priceUsdCents: 2390,
      featuresJson: '{}',
    },
  })
  const ahora = new Date()
  const sub = await pg.subscription.create({
    data: {
      userId,
      planId: plan.id,
      status: 'active',
      cadence: 'monthly',
      currentPeriodStart: new Date(ahora.getTime() - 10 * 24 * 60 * 60 * 1000),
      currentPeriodEnd: new Date(ahora.getTime() + diasRestantes * 24 * 60 * 60 * 1000),
      autoRenew,
      mercadoPagoSubscriptionId:
        process.env.MP_PRUEBA_PREAPPROVAL ?? `preapproval-${randomBytes(6).toString('hex')}`,
    },
  })
  const membresia = await pg.userMembership.create({
    data: {
      userId,
      kind: 'commercial',
      planCode: plan.code,
      status: 'pro',
      startsAt: new Date(),
    },
  })
  return { plan, sub, membresia }
}

beforeAll(async () => {
  await assertDockerAvailable()
  const env = await startPostgresForTests()
  pg = new (await import(
    join(process.cwd(), ...PG_TEST_CLIENT_PATH, 'index.js')
  )).PrismaClient({ datasources: { db: { url: env.databaseUrl } } })
  await pg.$connect()
  teardown = env.teardown

  // Redefinir antes de importar: el cliente por defecto de src/lib se construye
  // al cargar el modulo y tomara este destino aislado, nunca la base persistente.
  process.env.DATABASE_URL = env.databaseUrl
  const [lic, mem, out] = await Promise.all([
    import('../../src/lib/licenses'),
    import('../../src/lib/memberships'),
      import('../../src/lib/billing/outbox'),
  ])
  servicio = lic
  membresia = mem
    outbox = out
}, 300_000)

afterAll(async () => {
  delete process.env.DATABASE_URL
  await pg?.$disconnect()
  await teardown?.()
}, 120_000)

describe('Servicio real de membresias sobre PostgreSQL', () => {
  test('escenario A: tres plazas y seis solicitudes concurrentes', async () => {
    const { institutionId, solicitudIds, aprobadorId } = await prepararEscenario({ asientos: 3, alumnos: 6 })

    const resultados = await Promise.allSettled(
      solicitudIds.map(requestId =>
        servicio!.approveEnrollmentRequest({
          actorId: aprobadorId,
          actorInstitutionId: institutionId,
          requestId,
          cliente: pg,
          motor: 'postgres',
        })
      )
    )

    const aprobadas = resultados.filter((r: any) => r.status === 'fulfilled' && r.value.ok).length
    const rechazadas = resultados.filter((r: any) => r.status === 'fulfilled' && !r.value.ok).length
    const licencias = await pg.studentLicense.count({
      where: { institutionId, status: 'assigned' },
    })

    // Exactamente tres aprobaciones y tres rechazos por falta de plazas.
    expect(licencias).toBe(3)
    expect(aprobadas).toBe(3)
    expect(rechazadas).toBe(3)

    // Las solicitudes perdedoras quedan rechazadas con razon de dominio, no
    // pendientes: la operacion se resolvio y no puede reintentarse a ciegas.
    const pendientes = await pg.enrollmentRequest.count({
      where: { institutionId, status: 'pending' },
    })
    expect(pendientes).toBe(0)

    const notas = await pg.enrollmentRequest.findMany({
      where: { institutionId, status: 'rejected' },
      select: { decisionNote: true },
    })
    expect(notas.every(n => n.decisionNote === 'Sin plazas disponibles')).toBe(true)
  }, 300_000)

  test('escenario B: dos aprobaciones concurrentes del mismo alumno dejan una licencia', async () => {
    const { institutionId, alumnoIds, solicitudIds, aprobadorId } = await prepararEscenario({ asientos: 5, alumnos: 2 })
    const primera = solicitudIds[0]

    const resultados = await Promise.allSettled([
      servicio!.approveEnrollmentRequest({
        actorId: aprobadorId,
        actorInstitutionId: institutionId,
        requestId: primera,
        cliente: pg,
        motor: 'postgres',
      }),
      servicio!.approveEnrollmentRequest({
        actorId: aprobadorId,
        actorInstitutionId: institutionId,
        // La misma solicitud disparada dos veces: solo una transicion es valida.
        requestId: primera,
        cliente: pg,
        motor: 'postgres',
      }),
    ])

    const utiles = resultados.filter((r: any) => r.status === 'fulfilled' && r.value.ok).length
    const licencias = await pg.studentLicense.count({
      where: { institutionId, studentId: alumnoIds[0], status: 'assigned' },
    })
    expect(licencias).toBe(1)
    expect(utiles).toBe(1)
  }, 300_000)

  test('escenario C: la restriccion parcial impide una segunda solicitud pendiente del mismo alumno', async () => {
    const { institutionId, alumnoIds, solicitudIds, aprobadorId } = await prepararEscenario({ asientos: 5, alumnos: 1 })

    // La solicitud inicial ya existe. Intentar crear otra pendiente del mismo
    // alumno debe fallar: la restriccion parcial lo impide y ese es el motivo
    // por el que no puede haber dos flujos de aprobacion simultaneos.
    let rechazada = false
    try {
      await pg.enrollmentRequest.create({
        data: { institutionId, studentId: alumnoIds[0], status: 'pending' },
      })
    } catch {
      rechazada = true
    }
    expect(rechazada).toBe(true)

    const utiles = await (async () => {
      const r = await servicio!.approveEnrollmentRequest({
        actorId: aprobadorId,
        actorInstitutionId: institutionId,
        requestId: solicitudIds[0],
        cliente: pg,
        motor: 'postgres',
      })
      return r.ok ? 1 : 0
    })()
    expect(utiles).toBe(1)

    const licencias = await pg.studentLicense.count({
      where: { institutionId, studentId: alumnoIds[0], status: 'assigned' },
    })
    expect(licencias).toBe(1)
  }, 300_000)

  test('escenario D: aprobacion institucional y congelacion de Pro son atomicas', async () => {
    const { institutionId, alumnoIds, solicitudIds, aprobadorId } = await prepararEscenario({ asientos: 3, alumnos: 1 })
    const { plan, sub } = await darSuscripcionPro(alumnoIds[0], 20, true)

    const resultado = await servicio!.approveEnrollmentRequest({
      actorId: aprobadorId,
      actorInstitutionId: institutionId,
      requestId: solicitudIds[0],
      cliente: pg,
      motor: 'postgres',
    })
    expect(resultado.ok).toBe(true)

    const licencia = await pg.studentLicense.findFirst({
      where: { institutionId, studentId: alumnoIds[0] },
    })
    expect(licencia?.status).toBe('assigned')

    // La suscripcion sigue existiendo, congelada, con el tiempo remanente
    // conservado y sin renovacion automatica mientras la institucion este activa.
    const congelada = await pg.subscription.findUnique({ where: { id: sub.id } })
    expect(congelada?.status).toBe('frozen')
    expect(congelada?.frozenRemainingDays).toBeGreaterThan(0)
    expect(congelada?.autoRenew).toBe(false)
    expect(congelada?.frozenAutoRenew).toBe(true)

    // La membresia comercial quedo inactiva y la institucional activa.
    const membresias = await pg.userMembership.findMany({
      where: { userId: alumnoIds[0] },
      orderBy: { createdAt: 'asc' },
    })
    const comercial = membresias.find(m => m.kind === 'commercial')
    const institucional = membresias.find(m => m.kind === 'institutional')
    expect(comercial?.isActive).toBe(false)
    expect(institucional?.isActive).toBe(true)
    expect(institucional?.institutionId).toBe(institutionId)
    expect(plan.id).toBe(sub.planId)
  }, 300_000)

  test('escenario E: un fallo en la congelacion revierte toda la aprobacion', async () => {
    const { institutionId, alumnoIds, solicitudIds, aprobadorId } = await prepararEscenario({ asientos: 3, alumnos: 1 })
    await darSuscripcionPro(alumnoIds[0], 20, true)

    // Doble que delega en el cliente PostgreSQL real salvo en la escritura de
    // la congelacion, que es la unica operacion que debe fallar. Todo lo demas
    // (bloqueo de fila, conteo de plazas, insercion de licencia) se ejecuta de
    // verdad contra el motor, de modo que el rollback se prueba con datos reales.
    const FALLO = 'FALLO_CONTROLADO_CONGELACION'

    /** Envuelve un cliente para que falle solo la escritura que congela. */
    const envolver = (objetivo: any): any =>
      new Proxy(objetivo, {
        get(t, prop) {
          if (prop === 'subscription') {
            return {
              ...t.subscription,
              // Solo falla la escritura que deja la suscripcion congelada. Las
              // lecturas siguen respondiendo para que el flujo llegue hasta ella.
              update: (args: any) =>
                args?.data?.status === 'frozen'
                  ? Promise.reject(new Error(FALLO))
                  : t.subscription.update(args),
            }
          }
          if (prop === '$transaction') {
            return (fn: any) => t.$transaction((tx: any) => fn(envolver(tx)))
          }
          return (t as any)[prop]
        },
      })

    const clienteConFallo = envolver(pg)

    const resultado = await servicio!.approveEnrollmentRequest({
      actorId: aprobadorId,
      actorInstitutionId: institutionId,
      requestId: solicitudIds[0],
      cliente: clienteConFallo,
      motor: 'postgres',
    })

    expect(resultado.ok).toBe(false)

    // Ni licencia, ni membresia institucional, ni congelacion parcial.
    const licencias = await pg.studentLicense.count({
      where: { institutionId, studentId: alumnoIds[0], status: 'assigned' },
    })
    expect(licencias).toBe(0)

    const membresias = await pg.userMembership.count({
      where: { userId: alumnoIds[0], kind: 'institutional', isActive: true },
    })
    expect(membresias).toBe(0)

    const congeladas = await pg.subscription.count({
      where: { userId: alumnoIds[0], status: 'frozen' },
    })
    expect(congeladas).toBe(0)

    // La solicitud sigue pendiente: el fallo no es de dominio y debe poder
    // reintentarse cuando la causa desaparezca.
    const solicitud = await pg.enrollmentRequest.findUnique({ where: { id: solicitudIds[0] } })
    expect(solicitud?.status).toBe('pending')
  }, 300_000)

  test('escenario F: el historico legitimo se conserva y permite operar de nuevo', async () => {
    const { institutionId, alumnoIds, solicitudIds, aprobadorId } = await prepararEscenario({ asientos: 3, alumnos: 1 })
    const studentId = alumnoIds[0]

    // Rechazo y nueva solicitud: el alumno puede volver a pedir la plaza.
    await pg.enrollmentRequest.update({
      where: { id: solicitudIds[0] },
      data: { status: 'rejected', decidedAt: new Date(), decisionNote: 'prueba' },
    })
    const segunda = await pg.enrollmentRequest.create({
      data: { institutionId, studentId, status: 'pending' },
    })

    const aprobada = await servicio!.approveEnrollmentRequest({
      actorId: aprobadorId,
      actorInstitutionId: institutionId,
      requestId: segunda.id,
      cliente: pg,
      motor: 'postgres',
    })
    expect(aprobada.ok).toBe(true)

    // Licencia liberada y nueva asignacion: el historico no bloquea la plaza.
    // La baja aprobada desactiva tambien la afiliacion institucional, que es
    // lo que ocurre en el flujo real mediante resolveLeaveRequest.
    await pg.studentLicense.updateMany({
      where: { institutionId, studentId, status: 'assigned' },
      data: { status: 'released', releasedAt: new Date(), releasedById: aprobadorId },
    })
    await pg.userMembership.updateMany({
      where: { userId: studentId, kind: 'institutional', isActive: true },
      data: { isActive: false, endsAt: new Date() },
    })
    const tercera = await pg.enrollmentRequest.create({
      data: { institutionId, studentId, status: 'pending' },
    })
    const reasignada = await servicio!.approveEnrollmentRequest({
      actorId: aprobadorId,
      actorInstitutionId: institutionId,
      requestId: tercera.id,
      cliente: pg,
      motor: 'postgres',
    })
    expect(reasignada.ok).toBe(true)

    const historico = await pg.enrollmentRequest.findMany({
      where: { institutionId, studentId },
      select: { status: true },
    })
    // Una rechazada y dos aprobadas: ninguna se borro para permitir la nueva.
    expect(historico.filter(h => h.status === 'rejected').length).toBe(1)
    expect(historico.filter(h => h.status === 'approved').length).toBe(2)

    const liberadas = await pg.studentLicense.count({
      where: { institutionId, studentId, status: 'released' },
    })
    expect(liberadas).toBe(1)
  }, 300_000)

  test('la liberacion restaura dias y autoRenew originales', async () => {
    const { institutionId, alumnoIds, solicitudIds, aprobadorId } = await prepararEscenario({ asientos: 3, alumnos: 1 })
    const studentId = alumnoIds[0]
    const { plan, sub } = await darSuscripcionPro(studentId, 30, true)

    const aprobada = await servicio!.approveEnrollmentRequest({
      actorId: aprobadorId,
      actorInstitutionId: institutionId,
      requestId: solicitudIds[0],
      cliente: pg,
      motor: 'postgres',
    })
    expect(aprobada.ok).toBe(true)

    const liberacion = await membresia!.releaseInstitutionMembership({
      actorId: aprobadorId,
      userId: studentId,
      cliente: pg,
    })
    // Contrato: la liberacion devuelve su propio resultado y, cuando hay
    // operacion remota encolada en la misma transaccion, su id y su estado
    // 'pendiente'. No devuelve el resultado del proveedor, porque el trabajador
    // todavia no lo ejecuto: afirmarlo aqui seria inventar una reanudacion.
    expect(liberacion).toEqual({
      ok: true,
      reactivated: true,
      operacionRemotaId: expect.any(String),
      reanudacionRemotaEstado: 'pendiente',
    })

    const restaurada = await pg.subscription.findUnique({ where: { id: sub.id } })
    expect(restaurada?.status).toBe('active')
    expect(restaurada?.frozenRemainingDays).toBeNull()
    expect(restaurada?.autoRenew).toBe(true)
    expect(restaurada?.currentPeriodEnd.getTime()).toBeGreaterThan(Date.now())

    // La membresia comercial reactivada lleva el codigo comercial del plan.
    const membresias = await pg.userMembership.findMany({
      where: { userId: studentId, kind: 'commercial' },
      orderBy: { createdAt: 'asc' },
    })
    // Una la siembra el alta comercial y otra la crea la liberacion al
    // reactivar Individual Pro. Lo que no puede haber es una tercera.
    expect(membresias.length).toBe(2)
    expect(membresias[1].planCode).toBe(plan.code)
    expect(membresias[1].planCode).not.toBe(plan.id)
  }, 300_000)

  test('escenario G: la congelacion encola la pausa y el trabajador la ejecuta', async () => {
    const { institutionId, alumnoIds, solicitudIds, aprobadorId } = await prepararEscenario({ asientos: 3, alumnos: 1 })
    const studentId = alumnoIds[0]
    const { sub } = await darSuscripcionPro(studentId, 20, true)
    const tokenPrevio = process.env.MERCADO_PAGO_ACCESS_TOKEN
    process.env.MERCADO_PAGO_ACCESS_TOKEN = 'token-de-prueba'

    const llamadas: Array<{ url: string; init: any }> = []
    const fetchOriginal = globalThis.fetch
    globalThis.fetch = (async (url: any, init: any) => {
      llamadas.push({ url: String(url), init })
      return respuestaMercadoPago(init)
    }) as typeof fetch

    // El mock de fetch y la credencial se mantienen activos mientras el
    // trabajador procesa la cola: restaurarlos antes dejaria la ejecucion
    // remota sin proveedor simulado y el escenario no probaria nada.
    let resultado: any
    try {
      resultado = await servicio!.approveEnrollmentRequest({
        actorId: aprobadorId,
        actorInstitutionId: institutionId,
        requestId: solicitudIds[0],
        cliente: pg,
        motor: 'postgres',
      })

      expect(resultado.ok).toBe(true)

      // Paso 1 y 2: la operacion quedo registrada dentro de la misma transaccion
      // local. Nada se envio al proveedor todavia: el servicio no puede afirmar
      // una pausa que el trabajador no ha ejecutado.
      expect(llamadas.length).toBe(0)
      expect(resultado.suspensionRemota).toBeNull()
      expect(resultado.operacionRemotaId).toEqual(expect.any(String))
      expect(resultado.suspensionRemotaEstado).toBe('pendiente')

      const encolada = await pg.operacionRemota.findUnique({ where: { id: resultado.operacionRemotaId } })
      expect(encolada?.operacion).toBe('pausar')
      expect(encolada?.estado).toBe('pendiente')
      expect(encolada?.subscriptionId).toBe(sub.id)

      // El estado local ya quedo congelado antes de tocar el proveedor.
      const congelada = await pg.subscription.findUnique({ where: { id: sub.id } })
      expect(congelada?.status).toBe('frozen')

      // Paso 3 a 6: el trabajador reclama la operacion y ejecuta el PUT documentado.
      // La base de Postgres no se limpia entre casos, de modo que la cola puede
      // contener operaciones de escenarios anteriores. El recuento total seria
      // entonces ambiguo: se acota por la referencia remota de esta suscripcion.
      const procesado = await outbox!.procesarOutboxRemoto({ cliente: pg, now: new Date() })
            // La cola conserva operaciones de escenarios anteriores sobre la misma
            // base; se filtra por el cuerpo, exclusivo de la pausa.
      const propias = llamadas.filter(l => l.url ===
              `https://api.mercadopago.com/preapproval/${sub.mercadoPagoSubscriptionId}`
              && String(l.init.body).includes('paused'))
      expect(procesado.procesadas).toBeGreaterThan(0)
      expect(propias.length).toBe(1)
      expect(propias[0].url).toBe(
      `https://api.mercadopago.com/preapproval/${sub.mercadoPagoSubscriptionId}`
    )
      expect(propias[0].init.method).toBe('PUT')
      expect(JSON.parse(String(propias[0].init.body))).toEqual({ status: 'paused' })

      // El estado final refleja la confirmacion del proveedor, no el registro.
      const final = await pg.operacionRemota.findUnique({ where: { id: resultado.operacionRemotaId } })
      expect(final?.estado).toBe('aplicada')
      expect(final?.estadoRemoto).toBe('paused')
      // `intentos` cuenta solo los fallidos: un exito al primer pase lo deja en 0.
      expect(final?.intentos).toBe(0)
      expect(final?.claimedAt).toBeNull()
      expect(final?.processedAt).not.toBeNull()
    } finally {
      globalThis.fetch = fetchOriginal
      if (tokenPrevio !== undefined) process.env.MERCADO_PAGO_ACCESS_TOKEN = tokenPrevio
      else delete process.env.MERCADO_PAGO_ACCESS_TOKEN
    }
  }, 300_000)

  test('escenario H: sin credenciales la pausa se omite y no se afirma exito', async () => {
    const { institutionId, alumnoIds, solicitudIds, aprobadorId } = await prepararEscenario({ asientos: 3, alumnos: 1 })
    const studentId = alumnoIds[0]
    const { sub } = await darSuscripcionPro(studentId, 20, true)
    await pg.operacionRemota.deleteMany({
      where: { referenciaRemota: sub.mercadoPagoSubscriptionId },
    })

    const tokenPrevio = process.env.MERCADO_PAGO_ACCESS_TOKEN
    delete process.env.MERCADO_PAGO_ACCESS_TOKEN
    const llamadas: Array<{ url: string; init: any }> = []
    const fetchOriginal = globalThis.fetch
    globalThis.fetch = (async (url: any, init: any) => {
      llamadas.push({ url: String(url), init })
      return respuestaMercadoPago(init)
    }) as typeof fetch

    let resultado: any
    try {
      resultado = await servicio!.approveEnrollmentRequest({
        actorId: aprobadorId,
        actorInstitutionId: institutionId,
        requestId: solicitudIds[0],
        cliente: pg,
        motor: 'postgres',
      })
    } finally {
      globalThis.fetch = fetchOriginal
      if (tokenPrevio !== undefined) process.env.MERCADO_PAGO_ACCESS_TOKEN = tokenPrevio
    }

    await pg.operacionRemota.deleteMany({
      where: { id: { not: resultado.operacionRemotaId } },
    })

    // Contrato correcto sin credenciales: la operacion queda registrada y el
        // trabajador la marca 'omitida' sin tocar el proveedor. El servicio no
        // devuelve suspensionRemota porque todavia no sabe que ocurrira con ella.
    expect(resultado.ok).toBe(true)
    expect(llamadas.length).toBe(0)
        expect(resultado.suspensionRemota).toBeNull()
        expect(resultado.operacionRemotaId).toEqual(expect.any(String))
        expect(resultado.suspensionRemotaEstado).toBe('pendiente')

    const congelada = await pg.subscription.findUnique({ where: { id: sub.id } })
    expect(congelada?.status).toBe('frozen')

        // Paso 3 a 6: el trabajador la procesa y omite sin enviar nada al proveedor.
        const procesado = await outbox!.procesarOutboxRemoto({ cliente: pg, now: new Date() })
        expect(procesado.procesadas).toBe(1)
        expect(procesado.omitidas).toBe(1)
        expect(llamadas.length).toBe(0)

        // Queda documentada como omitida: no es exito ni fallo definitivo. El cobro
        // sigue autorizado en el proveedor hasta que existan credenciales, y eso es
        // un bloqueo externo, no un estado que el sistema pueda afirmar como
        // suspendido.
        const omitida = await pg.operacionRemota.findUnique({ where: { id: resultado.operacionRemotaId } })
        expect(omitida?.estado).toBe('omitida')
        expect(resultado.suspensionRemotaEstado).not.toBe('omitida')
  }, 300_000)

  test('escenario I: la liberacion reanuda el cobro en el proveedor', async () => {
    const { institutionId, alumnoIds, solicitudIds, aprobadorId } = await prepararEscenario({ asientos: 3, alumnos: 1 })
    const studentId = alumnoIds[0]
    const { sub } = await darSuscripcionPro(studentId, 25, false)
    await pg.operacionRemota.deleteMany({
      where: { referenciaRemota: sub.mercadoPagoSubscriptionId },
    })
    const tokenPrevio = process.env.MERCADO_PAGO_ACCESS_TOKEN
    process.env.MERCADO_PAGO_ACCESS_TOKEN = 'token-de-prueba'

    await servicio!.approveEnrollmentRequest({
      actorId: aprobadorId,
      actorInstitutionId: institutionId,
      requestId: solicitudIds[0],
      cliente: pg,
      motor: 'postgres',
    })

    const llamadas: Array<{ url: string; init: any }> = []
    const fetchOriginal = globalThis.fetch
    globalThis.fetch = (async (url: any, init: any) => {
      llamadas.push({ url: String(url), init })
      return respuestaMercadoPago(init)
    }) as typeof fetch

    // El mock de fetch se mantiene activo durante el procesamiento del
    // trabajador; restaurarlo antes dejaria la ejecucion remota sin proveedor.
    let liberacion: any
    try {
      liberacion = await membresia!.releaseInstitutionMembership({
        actorId: aprobadorId,
        userId: studentId,
        cliente: pg,
      })

      expect(liberacion.ok).toBe(true)
      expect(liberacion.reactivated).toBe(true)

        // Paso 1 y 2: la liberacion encolo la reanudacion en su misma transaccion.
        // Nada se envio al proveedor todavia.
        expect(llamadas.length).toBe(0)
        expect(liberacion.operacionRemotaId).toEqual(expect.any(String))
        expect(liberacion.reanudacionRemotaEstado).toBe('pendiente')

        const encolada = await pg.operacionRemota.findUnique({ where: { id: liberacion.operacionRemotaId } })
        expect(encolada?.operacion).toBe('reactivar')
        expect(encolada?.estado).toBe('pendiente')
        expect(encolada?.subscriptionId).toBe(sub.id)

        const operacionesPropias = await pg.operacionRemota.findMany({
          where: { subscriptionId: sub.id },
          select: { id: true },
        })
        await pg.operacionRemota.deleteMany({
          where: { id: { notIn: operacionesPropias.map(operacion => operacion.id) } },
        })

        // Paso 3 a 6: el trabajador reclama y ejecuta el PUT documentado.
        // La base de Postgres no se limpia entre casos: se acota por la referencia
        // remota de esta suscripcion para no depender del estado residual del lote.
        const pausaProcesada = await outbox!.procesarOutboxRemoto({ cliente: pg, now: new Date() })
        expect(pausaProcesada.aplicadas).toBe(1)
        const procesado = await outbox!.procesarOutboxRemoto({ cliente: pg, now: new Date() })
                // La aprobacion previa encolo una pausa sobre la misma suscripcion, de
                // modo que la URL coincide para ambas acciones. Se filtra por el cuerpo:
                // solo la reanudacion envia 'authorized'.
        const propias = llamadas.filter(l => l.url ===
                  `https://api.mercadopago.com/preapproval/${sub.mercadoPagoSubscriptionId}`
                  && String(l.init.body).includes('authorized'))
        expect(procesado.procesadas).toBeGreaterThan(0)
        expect(propias.length).toBe(1)
        expect(llamadas
          .filter(l => l.url === `https://api.mercadopago.com/preapproval/${sub.mercadoPagoSubscriptionId}`)
          .map(l => JSON.parse(String(l.init.body)).status))
          .toEqual(['paused', 'authorized'])
        expect(propias[0].url).toBe(
      `https://api.mercadopago.com/preapproval/${sub.mercadoPagoSubscriptionId}`
    )
        expect(propias[0].init.method).toBe('PUT')
        expect(JSON.parse(String(propias[0].init.body))).toEqual({ status: 'authorized' })

        // El estado final refleja la confirmacion del proveedor.
        const completada = await pg.operacionRemota.findUnique({ where: { id: liberacion.operacionRemotaId } })
        expect(completada?.estado).toBe('aplicada')
        expect(completada?.estadoRemoto).toBe('authorized')

    const restaurada = await pg.subscription.findUnique({ where: { id: sub.id } })
    expect(restaurada?.status).toBe('active')
    } finally {
      globalThis.fetch = fetchOriginal
      if (tokenPrevio !== undefined) process.env.MERCADO_PAGO_ACCESS_TOKEN = tokenPrevio
      else delete process.env.MERCADO_PAGO_ACCESS_TOKEN
    }
  }, 300_000)

  const releaseFailpoints: ReleaseFailpoint[] = [
    'institutional-revocation',
    'subscription-restoration',
    'commercial-membership',
    'audit-log',
    'remote-outbox',
  ]

  test.each(releaseFailpoints)('revierte toda la liberacion si falla %s', async point => {
    const { institutionId, alumnoIds, solicitudIds, aprobadorId } =
      await prepararEscenario({ asientos: 3, alumnos: 1 })
    const studentId = alumnoIds[0]
    const { sub } = await darSuscripcionPro(studentId, 30, true)
    const aprobada = await servicio!.approveEnrollmentRequest({
      actorId: aprobadorId,
      actorInstitutionId: institutionId,
      requestId: solicitudIds[0],
      cliente: pg,
      motor: 'postgres',
    })
    expect(aprobada.ok).toBe(true)

    const institutional = await pg.userMembership.findFirstOrThrow({
      where: { userId: studentId, kind: 'institutional', isActive: true },
    })
    const auditCount = await pg.auditLog.count({
      where: {
        action: 'membership.institutional_released',
        resourceId: studentId,
      },
    })
    const removeFailpoint = await installReleaseFailpoint(
      pg,
      'postgres',
      point,
      {
        institutionalMembershipId: institutional.id,
        subscriptionId: sub.id,
        userId: studentId,
      },
    )
    const fetchOriginal = globalThis.fetch
    let fetchCalls = 0
    globalThis.fetch = async () => {
      fetchCalls++
      return new Response('{}', { status: 200 })
    }

    try {
      await expect(membresia!.releaseInstitutionMembership({
        actorId: aprobadorId,
        userId: studentId,
        cliente: pg,
      })).rejects.toThrow(releaseFailpointMessage(point))
    } finally {
      globalThis.fetch = fetchOriginal
      await removeFailpoint()
    }

    expect(fetchCalls).toBe(0)
    const stillInstitutional = await pg.userMembership.findUniqueOrThrow({
      where: { id: institutional.id },
    })
    const stillFrozen = await pg.subscription.findUniqueOrThrow({ where: { id: sub.id } })
    expect(stillInstitutional.isActive).toBe(true)
    expect(stillInstitutional.endsAt).toBeNull()
    expect(stillFrozen.status).toBe('frozen')
    expect(stillFrozen.frozenRemainingDays).toBeGreaterThan(0)
    expect(await pg.userMembership.count({
      where: { userId: studentId, kind: 'commercial', isActive: true },
    })).toBe(0)
    expect(await pg.auditLog.count({
      where: {
        action: 'membership.institutional_released',
        resourceId: studentId,
      },
    })).toBe(auditCount)
    expect(await pg.operacionRemota.count({
      where: { subscriptionId: sub.id, operacion: 'reactivar' },
    })).toBe(0)
  }, 300_000)

  test('dos liberaciones concurrentes no reactivan dos veces', async () => {
    const { institutionId, alumnoIds, solicitudIds, aprobadorId } = await prepararEscenario({ asientos: 3, alumnos: 1 })
    const studentId = alumnoIds[0]
    const { sub } = await darSuscripcionPro(studentId, 30, false)

    const aprobada = await servicio!.approveEnrollmentRequest({
      actorId: aprobadorId,
      actorInstitutionId: institutionId,
      requestId: solicitudIds[0],
      cliente: pg,
      motor: 'postgres',
    })
    expect(aprobada.ok).toBe(true)

    const resultados = await Promise.all([
      membresia!.releaseInstitutionMembership({ actorId: aprobadorId, userId: studentId, cliente: pg }),
      membresia!.releaseInstitutionMembership({ actorId: aprobadorId, userId: studentId, cliente: pg }),
    ])

    expect(resultados.filter(resultado => resultado.ok && resultado.reactivated)).toHaveLength(1)
    expect(resultados.filter(resultado => !resultado.ok)).toHaveLength(1)

    const comerciales = await pg.userMembership.count({
      where: { userId: studentId, kind: 'commercial' },
    })
    // La siembra mas la unica reactivacion valida.
    expect(comerciales).toBe(2)
    expect(await pg.userMembership.count({
      where: { userId: studentId, kind: 'commercial', isActive: true },
    })).toBe(1)
    expect(await pg.userMembership.count({
      where: { userId: studentId, kind: 'institutional', isActive: true },
    })).toBe(0)
    expect(await pg.operacionRemota.count({
      where: { subscriptionId: sub.id, operacion: 'reactivar' },
    })).toBe(1)
    expect(await pg.auditLog.count({
      where: {
        action: 'membership.institutional_released',
        resourceId: studentId,
      },
    })).toBe(1)
  }, 300_000)
})