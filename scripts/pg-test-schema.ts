/**
 * Aplica el esquema real de Axiom a una base PostgreSQL vacia y deja un cliente
 * Prisma dedicado para ese motor.
 *
 * Se usa desde las pruebas de integracion con Testcontainers. El esquema se toma
 * de `prisma/schema.prisma` (fuente unica de verdad), de modo que cualquier
 * cambio de modelo se refleja sin mantener una copia del DDL.
 *
 * Como Prisma necesita un datasource con proveedor PostgreSQL, se escribe una
 * variante temporal del esquema en un directorio aislado. `prisma/schema.prisma`
 * jamas se modifica, y el cliente generado va a una ruta propia bajo
 * `node_modules`, que las pruebas importan de forma estable.
 *
 * Uso: bunx tsx scripts/pg-test-schema.ts --url postgres://...
 */
import { mkdirSync, rmSync, writeFileSync, readFileSync, cpSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { PG_TEST_CLIENT_PATH } from './postgres-client-paths'

const ROOT = process.cwd()
const PG_CLIENT_DIR = join(ROOT, ...PG_TEST_CLIENT_PATH.slice(0, -1))

function parseArgs(argv: string[]): Map<string, string> {
  const args = new Map<string, string>()
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2)
      const value = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true'
      args.set(key, value)
    }
  }
  return args
}

const databaseUrl = parseArgs(process.argv.slice(2)).get('url')
if (!databaseUrl) {
  console.error('Falta --url con la conexion PostgreSQL de pruebas')
  process.exit(1)
}

const scratch = join(PG_CLIENT_DIR, 'schema')
const clientOutput = join(ROOT, ...PG_TEST_CLIENT_PATH)

try {
  mkdirSync(PG_CLIENT_DIR, { recursive: true })
  rmSync(scratch, { recursive: true, force: true })
  cpSync(join(ROOT, 'prisma'), join(scratch, 'prisma'), { recursive: true })

  const schemaPath = join(scratch, 'prisma', 'schema.prisma')
  const schema = readFileSync(join(ROOT, 'prisma', 'schema.prisma'), 'utf8')

  // Variaciones admisibles: proveedor, URL y destino del cliente generado.
  // Ni tipos, ni relaciones, ni restricciones: deben ser las del esquema real.
  const patched = schema
    .replace(/provider\s*=\s*"sqlite"/, 'provider = "postgresql"')
    .replace(/url\s*=\s*env\("DATABASE_URL"\)/, `url = "${databaseUrl}"`)
    .replace(
      /provider\s*=\s*"prisma-client-js"/,
      `provider = "prisma-client-js"\n  output   = "${clientOutput.replace(/\\/g, '/')}"`,
    )

  if (patched === schema) {
    throw new Error('No se pudo adaptar el datasource a PostgreSQL')
  }

  writeFileSync(schemaPath, patched, 'utf8')

  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--accept-data-loss'], {
    cwd: scratch,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'inherit',
  })

    // El esquema se aplica con db push, que ignora prisma/migrations: las
    // restricciones parciales se instalan aparte y se verifica su presencia,
    // para que el entorno PostgreSQL aplique las mismas reglas comerciales.
    execFileSync(
      'bun',
      [
        'run', 'scripts/aplicar-restricciones-parciales.ts',
        '--cliente', join(clientOutput, 'index.js'),
        '--url', databaseUrl,
      ],
      { cwd: ROOT, env: { ...process.env, DATABASE_URL: databaseUrl }, stdio: 'inherit' }
    )

  console.log(`Esquema aplicado. Cliente en ${clientOutput}`)
} catch (error) {
  console.error('Error aplicando el esquema:', error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  rmSync(scratch, { recursive: true, force: true })
}