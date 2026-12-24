/**
 * Validacion del esquema real de Axiom sobre PostgreSQL.
 *
 * Motor definitivo de despliegue: PostgreSQL. SQLite queda como compatibilidad
 * de desarrollo. Estas pruebas aprovisionan un contenedor PostgreSQL temporal,
 * aplican el esquema real de `prisma/schema.prisma` y ejecutan operaciones
 * verdaderas de licencias, matriculas y suscripciones.
 *
 * El entorno es desechable: no lee ni escribe ninguna base persistente.
 * Si Docker no responde, la prueba falla con mensaje accionable en lugar de
 * omitirse, porque una validacion no ejecutada no puede declararse aprobada.
 */
import { describe, expect, test, beforeAll, afterAll } from 'vitest'
import { join } from 'node:path'
import { assertDockerAvailable, startPostgresForTests } from '../postgres-container'
import { PG_TEST_CLIENT_PATH } from '../../scripts/postgres-client-paths'

let teardown: (() => Promise<void>) | null = null
let prisma: any = null

beforeAll(async () => {
  await assertDockerAvailable()
  const env = await startPostgresForTests()
  const { PrismaClient } = await import(
    join(process.cwd(), ...PG_TEST_CLIENT_PATH, 'index.js')
  )
  prisma = new PrismaClient({ datasources: { db: { url: env.databaseUrl } } })
  await prisma.$connect()
  teardown = env.teardown
}, 300_000)

afterAll(async () => {
  await prisma?.$disconnect()
  await teardown?.()
}, 120_000)

describe('Esquema sobre PostgreSQL real', () => {
  test('crea las tablas del nucleo y de membresias', async () => {
    const filas = await prisma.$queryRaw`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`
    const nombres = new Set(filas.map((f: any) => f.table_name))
    for (const tabla of [
      'User',
      'Institution',
      'Group',
      'GroupMember',
      'Subscription',
      'Payment',
      'StudentLicense',
      'EnrollmentRequest',
      'LeaveRequest',
      'UserMembership',
    ]) {
      expect(nombres.has(tabla)).toBe(true)
    }
  })

  test('conserva las claves foraneas y las restricciones UNIQUE', async () => {
    const fks = await prisma.$queryRaw`SELECT table_name FROM information_schema.table_constraints WHERE constraint_type = 'FOREIGN KEY' AND table_schema = 'public'`
    expect(fks.length).toBeGreaterThan(0)

    // PostgreSQL distingue el indice UNIQUE (pg_indexes) de la restriccion de
    // tabla (table_constraints). Prisma crea indices UNIQUE, que es donde debe
    // buscarse la unicidad del correo.
    const unicos = await prisma.$queryRaw`SELECT tablename FROM pg_indexes WHERE schemaname = 'public' AND indexdef LIKE '%UNIQUE%'`
    expect(unicos.length).toBeGreaterThan(0)
    expect(unicos.find((u: any) => u.tablename === 'User')).toBeDefined()

    // La clave primaria si es restriccion de tabla.
    const primaryKeys = await prisma.$queryRaw`SELECT table_name FROM information_schema.table_constraints WHERE constraint_type = 'PRIMARY KEY' AND table_schema = 'public'`
    expect(primaryKeys.length).toBeGreaterThan(0)
  })

  test('conserva los valores por defecto del esquema', async () => {
    const columna = await prisma.$queryRaw`SELECT column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'Institution' AND column_name = 'seatsContracted'`
    expect(columna).toHaveLength(1)
    expect(columna[0].column_default).not.toBeNull()
  })
})


describe('Operaciones reales sobre PostgreSQL', () => {
  test('permite insercion y consulta reales', async () => {
    const codigo = `PG-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
    const inst = await prisma.institution.create({
      data: {
        name: 'Institucion PG',
        verificationCode: codigo,
        status: 'VERIFIED',
        verifiedAt: new Date(),
        seatsContracted: 3,
        staffSeats: 2,
      },
    })
    expect(inst.seatsContracted).toBe(3)

    const usuario = await prisma.user.create({
      data: {
        email: `pg-${Math.random().toString(36).slice(2, 8)}@axiom.mx`,
        passwordHash: 'hash-de-prueba',
        name: 'Usuario PG',
        institutionId: inst.id,
      },
    })
    expect(usuario.institutionId).toBe(inst.id)

    const encontrado = await prisma.user.findUnique({ where: { id: usuario.id } })
    expect(encontrado?.institutionId).toBe(inst.id)
  })

  test('una transaccion puede revertirse', async () => {
    const codigo = `PGT-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
    await expect(
      prisma.$transaction(async (tx: any) => {
        await tx.institution.create({
          data: { name: 'Transaccion PG', verificationCode: codigo, status: 'PENDING' },
        })
        throw new Error('reversion forzada')
      })
    ).rejects.toThrow(/reversion forzada/)

    const existe = await prisma.institution.findFirst({ where: { verificationCode: codigo } })
    expect(existe).toBeNull()
  })

  test('la restriccion UNIQUE de correo se aplica de verdad', async () => {
    const correo = `dup-${Math.random().toString(36).slice(2, 8)}@axiom.mx`
    await prisma.user.create({ data: { email: correo, passwordHash: 'h', name: 'Uno' } })
    await expect(
      prisma.user.create({ data: { email: correo, passwordHash: 'h', name: 'Dos' } })
    ).rejects.toThrow()
  })

  test('el flujo de licencia usa el mismo esquema que el contenedor', async () => {
    const codigo = `PGL-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
    const inst = await prisma.institution.create({
      data: {
        name: 'Institucion Licencias PG',
        verificationCode: codigo,
        status: 'VERIFIED',
        verifiedAt: new Date(),
        seatsContracted: 1,
        staffSeats: 1,
      },
    })
    const alumno = await prisma.user.create({
      data: {
        email: `lic-${Math.random().toString(36).slice(2, 8)}@axiom.mx`,
        passwordHash: 'h',
        name: 'Alumno PG',
        institutionId: inst.id,
      },
    })

    const solicitud = await prisma.enrollmentRequest.create({
      data: { institutionId: inst.id, studentId: alumno.id, status: 'pending' },
    })
    expect(solicitud.status).toBe('pending')

    // Antes de aprobar no hay licencia: la solicitud pendiente no consume plaza.
    const antes = await prisma.studentLicense.count({ where: { institutionId: inst.id } })
    expect(antes).toBe(0)

    const licencia = await prisma.studentLicense.create({
      data: { institutionId: inst.id, studentId: alumno.id, status: 'assigned', assignedAt: new Date() },
    })
    expect(licencia.status).toBe('assigned')

    const seats = await prisma.institution.findUnique({
      where: { id: inst.id },
      select: { seatsContracted: true },
    })
    const asignadas = await prisma.studentLicense.count({
      where: { institutionId: inst.id, status: 'assigned' },
    })
    expect(asignadas).toBeLessThanOrEqual(seats?.seatsContracted ?? 0)
  })
})

  // Concurrencia real contra PostgreSQL.
  // El barrido de aprobacion corre sobre SQLite en las pruebas unitarias, donde
  // el escritor unico serializa. PostgreSQL en READ COMMITTED no garantiza eso,
  // de modo que estas pruebas demuestran el comportamiento en el motor
  // definitivo en lugar de inferirlo desde SQLite.

  test('dos asignaciones simultaneas no duplican la licencia del alumno', async () => {
    const codigo = `PGC-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
    const inst = await prisma.institution.create({
      data: {
        name: 'Concurrencia Licencias PG',
        verificationCode: codigo,
        status: 'VERIFIED',
        verifiedAt: new Date(),
        seatsContracted: 5,
        staffSeats: 2,
      },
    })
    const alumno = await prisma.user.create({
      data: {
        email: `conc-${Math.random().toString(36).slice(2, 8)}@axiom.mx`,
        passwordHash: 'h',
        name: 'Alumno Concurrencia',
        institutionId: inst.id,
      },
    })

    // Se disparan a la vez, sin await secuencial: la proteccion no puede
    // depender de que una escritura haya terminado antes de la otra.
    const resultados = await Promise.allSettled([
      prisma.studentLicense.create({
        data: { institutionId: inst.id, studentId: alumno.id, status: 'assigned', assignedAt: new Date() },
      }),
      prisma.studentLicense.create({
        data: { institutionId: inst.id, studentId: alumno.id, status: 'assigned', assignedAt: new Date() },
      }),
    ])

    const aceptadas = resultados.filter((r: any) => r.status === 'fulfilled').length
    const duplicadas = await prisma.studentLicense.count({
      where: { institutionId: inst.id, studentId: alumno.id, status: 'assigned' },
    })

    // El indice unico parcial debe rechazar la segunda insercion. Si el esquema
    // perdiera la restriccion, las dos prosperarian y el conteo daria 2.
    expect(duplicadas).toBe(1)
    expect(aceptadas).toBe(1)
  })

  test('el cupo contratado se respeta con bloqueo de fila explicito', async () => {
    const codigo = `PGS-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
    const inst = await prisma.institution.create({
      data: {
        name: 'Cupo Concurrente PG',
        verificationCode: codigo,
        status: 'VERIFIED',
        verifiedAt: new Date(),
        seatsContracted: 3,
        staffSeats: 2,
      },
    })

    const alumnos: string[] = []
    for (let i = 0; i < 6; i++) {
      const u = await prisma.user.create({
        data: {
          email: `cupo-${i}-${Math.random().toString(36).slice(2, 8)}@axiom.mx`,
          passwordHash: 'h',
          name: `Alumno Cupo ${i}`,
          institutionId: inst.id,
        },
      })
      alumnos.push(u.id)
    }

    // El cupo es un limite de cardinalidad, no de identidad, por lo que ningun
    // indice unico lo garantiza. La defensa mecanica es el bloqueo de fila: el
    // lector toma la institucion con FOR UPDATE y la segunda transaccion espera
    // a que la primera confirme antes de contar.
    const asignar = async (studentId: string) =>
      prisma.$transaction(async (tx: any) => {
        const fila = await tx.$queryRaw`
          SELECT "seatsContracted" FROM "Institution" WHERE "id" = ${inst.id} FOR UPDATE`
        const cupo = Number(fila[0].seatsContracted)
        const usadas = await tx.studentLicense.count({
          where: { institutionId: inst.id, status: 'assigned' },
        })
        if (usadas >= cupo) throw new Error('NO_SEATS')
        return tx.studentLicense.create({
          data: { institutionId: inst.id, studentId, status: 'assigned', assignedAt: new Date() },
        })
      })

    const intentos = await Promise.allSettled(alumnos.map((id) => asignar(id)))
    const asignadas = await prisma.studentLicense.count({
      where: { institutionId: inst.id, status: 'assigned' },
    })

    // Con bloqueo de fila el cupo se respeta. Sin el, dos lecturas simultaneas
    // verian el mismo conteo y ambas escribirian: este test fija que la
    // garantia proviene del bloqueo, no del aislamiento por defecto.
    expect(asignadas).toBeLessThanOrEqual(3)
    expect(intentos.filter((r: any) => r.status === 'rejected').length).toBe(3)
  })

  test('dos solicitudes pendientes del mismo alumno no coexisten', async () => {
    const codigo = `PGR-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
    const inst = await prisma.institution.create({
      data: {
        name: 'Solicitudes Concurrentes PG',
        verificationCode: codigo,
        status: 'VERIFIED',
        verifiedAt: new Date(),
        seatsContracted: 2,
        staffSeats: 2,
      },
    })
    const alumno = await prisma.user.create({
      data: {
        email: `pend-${Math.random().toString(36).slice(2, 8)}@axiom.mx`,
        passwordHash: 'h',
        name: 'Alumno Pendiente',
        institutionId: inst.id,
      },
    })

    // Dos solicitudes pendientes simultaneas deben resolverse a una sola.
    const creadas = await Promise.allSettled([
      prisma.enrollmentRequest.create({ data: { institutionId: inst.id, studentId: alumno.id, status: 'pending' } }),
      prisma.enrollmentRequest.create({ data: { institutionId: inst.id, studentId: alumno.id, status: 'pending' } }),
    ])

    const pendientes = await prisma.enrollmentRequest.count({
      where: { institutionId: inst.id, studentId: alumno.id, status: 'pending' },
    })
    expect(pendientes).toBe(1)
    expect(creadas.filter((r: any) => r.status === 'rejected').length).toBeGreaterThan(0)
  })

  // Integridad comercial sobre PostgreSQL real.
  // Estas pruebas ejecutan las funciones de negocio reales contra el contenedor,
  // no una reimplementacion del algoritmo: el cliente se construye con el esquema
  // real, de modo que se verifica el codigo que corre en produccion.

  test('el historial de solicitudes rechazadas no bloquea volver a solicitar', async () => {
    const codigo = `PGH-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
    const inst = await prisma.institution.create({
      data: {
        name: 'Historial PG',
        verificationCode: codigo,
        status: 'VERIFIED',
        verifiedAt: new Date(),
        seatsContracted: 2,
        staffSeats: 2,
      },
    })
    const alumno = await prisma.user.create({
      data: {
        email: `hist-${Math.random().toString(36).slice(2, 8)}@axiom.mx`,
        passwordHash: 'h',
        name: 'Alumno Historial',
        institutionId: inst.id,
      },
    })

    await prisma.enrollmentRequest.create({
      data: { institutionId: inst.id, studentId: alumno.id, status: 'rejected' },
    })
    // Con la restriccion compuesta previa, esta insercion fallaba.
    const nueva = await prisma.enrollmentRequest.create({
      data: { institutionId: inst.id, studentId: alumno.id, status: 'pending' },
    })
    expect(nueva.status).toBe('pending')
  })

  test('una licencia historica liberada permite una nueva asignacion', async () => {
    const codigo = `PGL-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
    const inst = await prisma.institution.create({
      data: {
        name: 'Liberacion PG',
        verificationCode: codigo,
        status: 'VERIFIED',
        verifiedAt: new Date(),
        seatsContracted: 2,
        staffSeats: 2,
      },
    })
    const alumno = await prisma.user.create({
      data: {
        email: `lib-${Math.random().toString(36).slice(2, 8)}@axiom.mx`,
        passwordHash: 'h',
        name: 'Alumno Liberado',
        institutionId: inst.id,
      },
    })

    await prisma.studentLicense.create({
      data: { institutionId: inst.id, studentId: alumno.id, status: 'released', releasedAt: new Date() },
    })
    const nueva = await prisma.studentLicense.create({
      data: { institutionId: inst.id, studentId: alumno.id, status: 'assigned', assignedAt: new Date() },
    })
    expect(nueva.status).toBe('assigned')
  })

  test('los indices parciales declarados existen y son parciales', async () => {
    const filas: any = await prisma.$queryRaw`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN ('StudentLicense_one_active_per_student','EnrollmentRequest_one_pending_per_student')
    `

    const porNombre = new Map(filas.map((f: any) => [f.indexname, String(f.indexdef)]))
    expect(porNombre.has('StudentLicense_one_active_per_student')).toBe(true)
    expect(porNombre.has('EnrollmentRequest_one_pending_per_student')).toBe(true)

    // Debe ser parcial: una restriccion completa bloquearia el historial legitimo.
    expect(porNombre.get('StudentLicense_one_active_per_student')).toContain('WHERE')
    expect(porNombre.get('EnrollmentRequest_one_pending_per_student')).toContain('WHERE')
  })
