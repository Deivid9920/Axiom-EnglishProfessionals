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

let teardown: (() => Promise<void>) | null = null
let prisma: any = null

beforeAll(async () => {
  await assertDockerAvailable()
  const env = await startPostgresForTests()
  const { PrismaClient } = await import(
    join(process.cwd(), 'node_modules', '.prisma-pg-test', 'client', 'index.js')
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
