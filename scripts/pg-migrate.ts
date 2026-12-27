/**
 * Aplica el historial de migraciones PostgreSQL de Axiom.
 *
 * Existe porque `prisma/migrations/migration_lock.toml` declara `sqlite`, y ese
 * valor es unico: `prisma migrate deploy` se niega a aplicar un historial con un
 * proveedor distinto del declarado. El camino PostgreSQL, por tanto, no puede
 * compartir el directorio de SQLite, y sus migraciones usan sintaxis nativa sin
 * `PRAGMA`, que ese motor rechaza.
 *
 * El script aplica en orden los archivos de `prisma/migrations-postgres/` usando
 * el cliente Prisma generado para ese motor, y registra los aplicados en
 * `_prisma_migrations_pg`, de modo que una segunda invocacion no repita trabajo.
 *
 * Uso: bun run db:pg:generate-client
 *      bun run scripts/pg-migrate.ts --url postgres://usuario:clave@host:5432/base
 *      bun run scripts/pg-migrate.ts --url postgres://usuario:clave@host:5432/base --baseline
 */
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { PrismaClient as PrismaClientType } from '@prisma/client'
import { PG_DEPLOY_CLIENT_PATH } from './postgres-client-paths'
import { runPostgresMigrations } from './pg-migrate-core'

const ROOT = process.cwd()
const MIGRATIONS_DIR = join(ROOT, 'prisma', 'migrations-postgres')
const CLIENT_MODULE_PATH = join(ROOT, ...PG_DEPLOY_CLIENT_PATH)
const require = createRequire(join(ROOT, 'package.json'))

type ClientePostgres = Pick<
  PrismaClientType,
  '$connect' | '$disconnect' | '$transaction'
>

type ConstructorClientePostgres = new (options: {
  datasources: { db: { url: string } }
}) => ClientePostgres

function crearClientePostgres(databaseUrl: string): ClientePostgres {
  let modulo: { PrismaClient: ConstructorClientePostgres }
  try {
    modulo = require(CLIENT_MODULE_PATH) as { PrismaClient: ConstructorClientePostgres }
  } catch {
    throw new Error('Falta el cliente PostgreSQL de despliegue. Ejecuta `bun run db:pg:generate-client`.')
  }
  return new modulo.PrismaClient({ datasources: { db: { url: databaseUrl } } })
}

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

const databaseUrl = parseArgs(process.argv.slice(2)).get('url') ?? ''
if (!databaseUrl) {
  console.error('Falta --url con la conexion PostgreSQL destino')
  process.exit(1)
}

async function main(): Promise<void> {
  const pg = crearClientePostgres(databaseUrl)
  try {
    await pg.$connect()
    const resultado = await runPostgresMigrations(
      pg,
      MIGRATIONS_DIR,
      parseArgs(process.argv.slice(2)).get('baseline') === 'true',
    )
    if (resultado.mode === 'baseline') {
      console.log('Baseline de checksums; no se ejecutaron SQL de migraciones:')
      for (const entry of resultado.entries) {
        console.log(`  ${entry.id}: ${entry.status}`)
      }
    } else {
      for (const nombre of resultado.skipped) {
        console.log(`  omitida (ya aplicada): ${nombre}`)
      }
      for (const nombre of resultado.applied) {
        console.log(`  aplicada: ${nombre}`)
      }
      if (resultado.applied.length === 0) {
        console.log('Historial PostgreSQL al dia.')
      } else {
        console.log(`${resultado.applied.length} migracion(es) aplicada(s) sobre PostgreSQL.`)
      }
    }
  } finally {
    await pg.$disconnect()
  }
}

main()
  .catch(error => {
    console.error('Error aplicando migraciones PostgreSQL:', error instanceof Error ? error.message : error)
    process.exit(1)
  })