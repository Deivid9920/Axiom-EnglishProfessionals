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
 * Es idempotente por registro, no por sentencia.
 *
 * Uso: bun run scripts/pg-migrate.ts --url postgres://usuario:clave@host:5432/base
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PrismaClient } from '../node_modules/.prisma-pg-test/client'

const ROOT = process.cwd()
const MIGRATIONS_DIR = join(ROOT, 'prisma', 'migrations-postgres')
const TABLA_CONTROL = '_prisma_migrations_pg'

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
  console.error('Falta --url con la conexion PostgreSQL destino')
  process.exit(1)
}

const pg = new PrismaClient({ datasources: { db: { url: databaseUrl } } })

interface Aplicada {
  id: string
}

/**
 * Divide el archivo en sentencias ejecutables.
 *
 * No es un parser de SQL completo: corta por `;` fuera de comillas y descarta
 * comentarios de linea. Es suficiente para el DDL generado por Prisma, que no
 * usa bloques BEGIN/COMMIT ni strings con punto y coma.
 */
function splitSentencias(sql: string): string[] {
  const sentencias: string[] = []
  let actual = ''
  let enComilla = false

  for (const lineaRaw of sql.split('\n')) {
    if (lineaRaw.trim().startsWith('--')) continue

    for (const caracter of lineaRaw) {
      if (caracter === "'") enComilla = !enComilla
      if (caracter === ';' && !enComilla) {
        const sentencia = actual.trim()
        if (sentencia.length > 0) sentencias.push(sentencia)
        actual = ''
        continue
      }
      actual += caracter
    }
    actual += '\n'
  }

  const resto = actual.trim()
  if (resto.length > 0) sentencias.push(resto)
  return sentencias
}

async function main(): Promise<void> {
  await pg.$connect()

  // Tabla de control propia del historial PostgreSQL, separada de
  // `_prisma_migrations` a proposito: esa la gobierna Prisma para SQLite y
  // mezclarlas haria que `migrate status` reporte un estado inconsistente.
  await pg.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS "${TABLA_CONTROL}" (
       "id" TEXT NOT NULL PRIMARY KEY,
       "aplicada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
     )`,
  )

  const filas = await pg.$queryRawUnsafe<Aplicada[]>(
    `SELECT "id" FROM "${TABLA_CONTROL}" ORDER BY "id"`,
  )
  const aplicadas = new Set(filas.map(f => f.id))

  const disponibles = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort()

  if (disponibles.length === 0) {
    console.error(`No hay migraciones en ${MIGRATIONS_DIR}`)
    process.exitCode = 1
    return
  }

  let aplicadasAhora = 0
  for (const nombre of disponibles) {
    if (aplicadas.has(nombre)) {
      console.log(`  omitida (ya aplicada): ${nombre}`)
      continue
    }

    const sql = readFileSync(join(MIGRATIONS_DIR, nombre, 'migration.sql'), 'utf8')
    if (sql.trim().length === 0) {
      console.error(`Migracion vacia: ${nombre}`)
      process.exitCode = 1
      return
    }

    console.log(`  aplicando: ${nombre}`)
    // Sentencia a sentencia: un fallo debe detener la migracion concreta, no
    // dejar la base en un estado parcialmente aplicado.
    for (const sentencia of splitSentencias(sql)) {
      await pg.$executeRawUnsafe(sentencia)
    }

    // El registro se escribe solo si todo el archivo aplico sin error.
    await pg.$executeRawUnsafe(
      `INSERT INTO "${TABLA_CONTROL}" ("id") VALUES ($1) ON CONFLICT ("id") DO NOTHING`,
      nombre,
    )
    aplicadasAhora++
  }

  if (aplicadasAhora === 0) {
    console.log('Historial PostgreSQL al dia.')
  } else {
    console.log(`${aplicadasAhora} migracion(es) aplicada(s) sobre PostgreSQL.`)
  }
}

main()
  .catch(error => {
    console.error('Error aplicando migraciones PostgreSQL:', error instanceof Error ? error.message : error)
    process.exit(1)
  })
  .finally(() => pg.$disconnect())