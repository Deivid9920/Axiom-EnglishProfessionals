/**
 * Base de datos PostgreSQL real, temporal y desechable para pruebas.
 *
 * Aprovisiona un contenedor PostgreSQL con Testcontainers, aplica el esquema de
 * Axiom y expone la URL de conexion. El entorno se destruye al terminar, de modo
 * que las pruebas nunca dependen de datos existentes ni de una maquina concreta.
 *
 * Separacion obligatoria:
 *   - Este entorno no lee ni escribe `db/custom.db` ni ninguna base persistente.
 *   - Las credenciales son propias del contenedor y no provienen de `.env`.
 *
 * Requisito: daemon de Docker accesible. Si no lo esta, el helper falla con un
 * mensaje accionable en lugar de degradar silenciosamente a SQLite, porque una
 * validacion ejecutada contra otro motor no prueba el comportamiento real.
 */
import { PostgreSqlContainer } from '@testcontainers/postgresql'
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { PG_TEST_CLIENT_PATH } from '../scripts/postgres-client-paths'

/** Version alineada con el servidor; se fija para que la prueba sea reproducible. */
export const POSTGRES_IMAGE = 'postgres:16-alpine'

const TEST_DATABASE = 'axiom_test'
const TEST_USER = 'axiom_test'
const TEST_PASSWORD = 'axiom_test_password'

export interface PostgresTestEnvironment {
  container: StartedPostgreSqlContainer
  /** URL de conexion al contenedor, ya con el esquema aplicado. */
  databaseUrl: string
  host: string
  port: number
  teardown(): Promise<void>
}

/**
 * Crea un contenedor PostgreSQL limpio y aplica el esquema real de Axiom.
 *
 * El esquema se aplica invocando `scripts/pg-test-schema.ts`, que ademas deja el
 * cliente Prisma de PostgreSQL en una ruta estable para que las pruebas lo usen.
 */
export async function startPostgresForTests(): Promise<PostgresTestEnvironment> {
  const container = await new PostgreSqlContainer(POSTGRES_IMAGE)
    .withDatabase(TEST_DATABASE)
    .withUsername(TEST_USER)
    .withPassword(TEST_PASSWORD)
    .withExposedPorts(5432)
    .withStartupTimeout(120_000)
    .start()

  const host = container.getHost()
  const port = container.getMappedPort(5432)
  const databaseUrl = container.getConnectionUri()

  applyRealSchema(databaseUrl)

  return {
    container,
    databaseUrl,
    host,
    port,
    async teardown() {
      await container.stop()
    },
  }
}

/** Aplica el esquema real mediante el script del proyecto. */
function applyRealSchema(databaseUrl: string): void {
  execFileSync('bun', ['x', 'tsx', join('scripts', 'pg-test-schema.ts'), '--url', databaseUrl], {
    cwd: process.cwd(),
    stdio: 'inherit',
    env: process.env,
  })
}

/** Verifica que el daemon responde antes de intentar aprovisionar. */
export async function assertDockerAvailable(): Promise<void> {
  try {
    execFileSync('docker', ['info', '--format', '{{.ServerVersion}}'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 15_000,
    })
  } catch {
    throw new Error(
      'Docker no responde. Inicia Docker Desktop para ejecutar las pruebas de PostgreSQL real.'
    )
  }
}

/**
 * Carga el cliente Prisma generado para PostgreSQL.
 *
 * El cliente del proyecto es de SQLite y rechaza conexiones de otro motor por
 * diseno. `scripts/pg-test-schema.ts` genera uno con proveedor PostgreSQL en una
 * ruta estable, que es el que se importa aqui.
 */
export async function loadPostgresClient() {
  const clientPath = join(process.cwd(), ...PG_TEST_CLIENT_PATH)
  const mod = await import(clientPath + '/index.js')
  return new mod.PrismaClient({
    datasources: { db: { url: '' } },
  })
}