import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runPostgresMigrations, checksumMigracion } from '../../scripts/pg-migrate-core'
import { PG_TEST_CLIENT_PATH } from '../../scripts/postgres-client-paths'
import { assertDockerAvailable, startPostgresForTests } from '../postgres-container'

const TABLA_CONTROL = '_prisma_migrations_pg'

let teardown: (() => Promise<void>) | null = null
let databaseUrl = ''
let pg: any
let pgConcurrente: any
let directorioMigraciones = ''

function crearMigracion(id: string, sql: string): string {
  const directorio = join(directorioMigraciones, id)
  mkdirSync(directorio, { recursive: true })
  writeFileSync(join(directorio, 'migration.sql'), sql, 'utf8')
  return directorio
}

async function existeTabla(nombre: string): Promise<boolean> {
  const filas = await pg.$queryRawUnsafe(
    `SELECT to_regclass('public."${nombre}"') IS NOT NULL AS "existe"`,
  )
  return filas[0].existe
}

beforeAll(async () => {
  await assertDockerAvailable()
  const env = await startPostgresForTests()
  databaseUrl = env.databaseUrl
  teardown = env.teardown
  const clientPath = join(process.cwd(), ...PG_TEST_CLIENT_PATH, 'index.js')
  const { PrismaClient } = await import(clientPath)
  pg = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
  pgConcurrente = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
  await Promise.all([pg.$connect(), pgConcurrente.$connect()])
}, 300_000)

afterAll(async () => {
  await pg?.$disconnect()
  await pgConcurrente?.$disconnect()
  await teardown?.()
}, 120_000)

beforeEach(async () => {
  directorioMigraciones = mkdtempSync(join(tmpdir(), 'axiom-pg-migrations-'))
  await pg.$executeRawUnsafe('DROP SCHEMA public CASCADE')
  await pg.$executeRawUnsafe('CREATE SCHEMA public')
})

afterEach(() => {
  rmSync(directorioMigraciones, { recursive: true, force: true })
})

describe('migrador PostgreSQL transaccional', () => {
  test('revierte el SQL y el historial completos si falla una sentencia', async () => {
    crearMigracion(
      '001_atomic',
      'CREATE TABLE "RollbackProbe" ("id" INTEGER);\nINVALID MIGRATION SQL;\n',
    )

    await expect(runPostgresMigrations(pg, directorioMigraciones))
      .rejects.toThrow(/42601|syntax error/i)

    expect(await existeTabla('RollbackProbe')).toBe(false)
    expect(await existeTabla(TABLA_CONTROL)).toBe(false)
  })

  test('dos ejecutores simultáneos aplican una sola vez bajo el advisory lock', async () => {
    crearMigracion('001_concurrent', 'CREATE TABLE "ConcurrentProbe" ("id" INTEGER);\n')

    const resultados = await Promise.all([
      runPostgresMigrations(pg, directorioMigraciones),
      runPostgresMigrations(pgConcurrente, directorioMigraciones),
    ])
    const historial = await pg.$queryRawUnsafe(
      `SELECT "id", "checksum" FROM "${TABLA_CONTROL}"`,
    )

    expect(resultados.map(resultado => resultado.mode)).toEqual(['applied', 'applied'])
    expect(resultados.flatMap(resultado => resultado.mode === 'applied' ? resultado.applied : []))
      .toHaveLength(1)
    expect(resultados.flatMap(resultado => resultado.mode === 'applied' ? resultado.skipped : []))
      .toHaveLength(1)
    expect(historial).toHaveLength(1)
    expect(await existeTabla('ConcurrentProbe')).toBe(true)
  })

  test('rechaza una migración aplicada cuyo archivo cambió', async () => {
    const directorio = crearMigracion(
      '001_mutable',
      'CREATE TABLE "MutableProbe" ("id" INTEGER);\n',
    )
    await runPostgresMigrations(pg, directorioMigraciones)
    writeFileSync(
      join(directorio, 'migration.sql'),
      'CREATE TABLE "MutableProbe" ("id" INTEGER, "changed" TEXT);\n',
      'utf8',
    )

    await expect(runPostgresMigrations(pg, directorioMigraciones))
      .rejects.toThrow('checksum')
    const columnas = await pg.$queryRawUnsafe(
      `SELECT "column_name" FROM information_schema.columns
       WHERE "table_schema" = 'public' AND "table_name" = 'MutableProbe'`,
    )

    expect(columnas.map((columna: { column_name: string }) => columna.column_name))
      .toEqual(['id'])
  })

  test('una fila antigua sin baseline falla sin alterar el esquema ni ejecutar SQL', async () => {
    crearMigracion('001_legacy', 'CREATE TABLE "LegacyProbe" ("id" INTEGER);\n')
    await pg.$executeRawUnsafe(
      `CREATE TABLE "${TABLA_CONTROL}" (
         "id" TEXT NOT NULL PRIMARY KEY,
         "aplicada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
       )`,
    )
    await pg.$executeRawUnsafe(
      `INSERT INTO "${TABLA_CONTROL}" ("id") VALUES ($1)`,
      '001_legacy',
    )

    await expect(runPostgresMigrations(pg, directorioMigraciones))
      .rejects.toThrow('checksum NULL')
    const checksumColumn = await pg.$queryRawUnsafe(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE "table_schema" = 'public'
           AND "table_name" = $1
           AND "column_name" = 'checksum'
       ) AS "existe"`,
      TABLA_CONTROL,
    )

    expect(checksumColumn[0].existe).toBe(false)
    expect(await existeTabla('LegacyProbe')).toBe(false)
  })

  test('baseline lista todas las migraciones, guarda hashes y no ejecuta su SQL', async () => {
    crearMigracion('001_applied', 'CREATE TABLE "BaselineProbe" ("id" INTEGER);\n')
    crearMigracion('002_pending', 'CREATE TABLE "MustNotRun" ("id" INTEGER);\n')
    await pg.$executeRawUnsafe(
      `CREATE TABLE "${TABLA_CONTROL}" (
         "id" TEXT NOT NULL PRIMARY KEY,
         "aplicada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
       )`,
    )
    await pg.$executeRawUnsafe(
      `INSERT INTO "${TABLA_CONTROL}" ("id") VALUES ($1)`,
      '001_applied',
    )

    const resultado = await runPostgresMigrations(pg, directorioMigraciones, true)

    expect(resultado).toEqual({
      mode: 'baseline',
      entries: [
        { id: '001_applied', status: 'baselined' },
        { id: '002_pending', status: 'not-applied' },
      ],
    })
    const historial = await pg.$queryRawUnsafe(
      `SELECT "checksum" FROM "${TABLA_CONTROL}" WHERE "id" = $1`,
      '001_applied',
    )
    expect(historial[0].checksum)
      .toBe(checksumMigracion('CREATE TABLE "BaselineProbe" ("id" INTEGER);\n'))
    expect(await existeTabla('BaselineProbe')).toBe(false)
    expect(await existeTabla('MustNotRun')).toBe(false)
  })

  test('acepta el mismo contenido con finales LF y CRLF', async () => {
    const sqlLf = 'CREATE TABLE "LineEndingProbe" ("id" INTEGER);\n'
    crearMigracion('001_line_endings', sqlLf.replace(/\n/g, '\r\n'))

    await runPostgresMigrations(pg, directorioMigraciones)
    writeFileSync(
      join(directorioMigraciones, '001_line_endings', 'migration.sql'),
      sqlLf,
      'utf8',
    )
    const resultado = await runPostgresMigrations(pg, directorioMigraciones)

    expect(checksumMigracion(sqlLf)).toBe(checksumMigracion(sqlLf.replace(/\n/g, '\r\n')))
    expect(resultado).toEqual({
      mode: 'applied',
      applied: [],
      skipped: ['001_line_endings'],
    })
  })

  test('falla si el historial contiene una migración ausente del disco', async () => {
    const directorio = crearMigracion(
      '001_removed',
      'CREATE TABLE "RemovedProbe" ("id" INTEGER);\n',
    )
    await runPostgresMigrations(pg, directorioMigraciones)
    rmSync(directorio, { recursive: true, force: true })
    crearMigracion('002_remaining', 'CREATE TABLE "RemainingProbe" ("id" INTEGER);\n')

    await expect(runPostgresMigrations(pg, directorioMigraciones))
      .rejects.toThrow('ya no existe en disco')

    expect(await existeTabla('RemainingProbe')).toBe(false)
  })
})
