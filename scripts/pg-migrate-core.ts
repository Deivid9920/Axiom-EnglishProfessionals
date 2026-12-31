import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PrismaClient as PrismaClientType } from '@prisma/client'

const TABLA_CONTROL = '_prisma_migrations_pg'
const ADVISORY_LOCK_SQL =
  'SELECT 1::int AS "locked" FROM pg_advisory_xact_lock(1096302927, 1296654162)'
const TRANSACTION_OPTIONS = { maxWait: 30_000, timeout: 300_000 }

type ClientePostgres = Pick<PrismaClientType, '$transaction'>

interface Aplicada {
  id: string
  checksum: string | null
}

interface Migracion {
  id: string
  checksum: string
  sentencias: string[]
}

export interface BaselineEntry {
  id: string
  status: 'baselined' | 'already-current' | 'not-applied'
}

export type MigrationResult =
  | { mode: 'applied'; applied: string[]; skipped: string[] }
  | { mode: 'baseline'; entries: BaselineEntry[] }

export function checksumMigracion(sql: string): string {
  return createHash('sha256').update(sql.replace(/\r\n/g, '\n'), 'utf8').digest('hex')
}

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

export function detectarConstruccionesNoSoportadas(
  sql: string,
): Array<{ patron: string; linea: number; extracto: string }> {
  const hallazgos: Array<{ patron: string; linea: number; extracto: string }> = []
  const lineas = sql.split('\n')

  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i]
    const numeroLinea = i + 1

    // Ignorar todo lo que venga despues de un comentario de linea --
    const sinComentario = linea.split('--')[0]

    let enComillaSimple = false
    let j = 0
    while (j < sinComentario.length) {
      const c = sinComentario[j]

      if (c === "'") {
        enComillaSimple = !enComillaSimple
        j++
        continue
      }

      if (enComillaSimple) {
        j++
        continue
      }

      const segmento = sinComentario.slice(j).toUpperCase()

      // DO $$ debe detectarse antes que $$ para no consumir el primer $
      if (segmento.startsWith('DO $$')) {
        hallazgos.push({
          patron: 'DO $$',
          linea: numeroLinea,
          extracto: linea.trim().slice(0, 200),
        })
        j += 3
        continue
      }

      if (segmento.startsWith('CREATE FUNCTION')) {
        hallazgos.push({
          patron: 'CREATE FUNCTION',
          linea: numeroLinea,
          extracto: linea.trim().slice(0, 200),
        })
        j += 15
        continue
      }

      if (segmento.startsWith('CREATE PROCEDURE')) {
        hallazgos.push({
          patron: 'CREATE PROCEDURE',
          linea: numeroLinea,
          extracto: linea.trim().slice(0, 200),
        })
        j += 16
        continue
      }

      if (c === '$' && j + 1 < sinComentario.length && sinComentario[j + 1] === '$') {
        hallazgos.push({
          patron: '$$',
          linea: numeroLinea,
          extracto: linea.trim().slice(0, 200),
        })
        j += 2
        continue
      }

      if (c === '/' && j + 1 < sinComentario.length && sinComentario[j + 1] === '*') {
        hallazgos.push({
          patron: '/*',
          linea: numeroLinea,
          extracto: linea.trim().slice(0, 200),
        })
        j += 2
        continue
      }

      if (segmento.startsWith('BEGIN')) {
        const despues = segmento.slice(5)
        const siguiente = despues.trimStart()
        if (
          !siguiente.startsWith(';') &&
          !siguiente.startsWith('TRANSACTION') &&
          !siguiente.startsWith('WORK')
        ) {
          hallazgos.push({
            patron: 'BEGIN',
            linea: numeroLinea,
            extracto: linea.trim().slice(0, 200),
          })
        }
        j += 5
        continue
      }

      j++
    }
  }

  return hallazgos
}

export function leerMigraciones(directorio: string): Migracion[] {
  const migraciones = readdirSync(directorio, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => {
      const id = entry.name
      const sql = readFileSync(join(directorio, id, 'migration.sql'), 'utf8')
      if (sql.trim().length === 0) {
        throw new Error(`Migracion vacia: ${id}`)
      }
      const noSoportadas = detectarConstruccionesNoSoportadas(sql)
      if (noSoportadas.length > 0) {
        const detalle = noSoportadas
          .map(h => `  - linea ${h.linea}: ${h.patron} (${h.extracto})`)
          .join('\n')
        throw new Error(
          `Migracion ${id} contiene construcciones SQL no soportadas por splitSentencias():\n${detalle}\nReescribe la migracion sin esas construcciones o amplia splitSentencias() antes de continuar.`,
        )
      }
      return {
        id,
        checksum: checksumMigracion(sql),
        sentencias: splitSentencias(sql),
      }
    })
    .sort((a, b) => a.id.localeCompare(b.id))

  if (migraciones.length === 0) {
    throw new Error(`No hay migraciones en ${directorio}`)
  }
  return migraciones
}

async function prepararHistorial(tx: Parameters<Parameters<ClientePostgres['$transaction']>[0]>[0]) {
  await tx.$queryRawUnsafe(ADVISORY_LOCK_SQL)
  await tx.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS "${TABLA_CONTROL}" (
       "id" TEXT NOT NULL PRIMARY KEY,
       "aplicada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
       "checksum" TEXT NULL
     )`,
  )
  await tx.$executeRawUnsafe(
    `ALTER TABLE "${TABLA_CONTROL}" ADD COLUMN IF NOT EXISTS "checksum" TEXT NULL`,
  )
}

async function leerHistorial(
  tx: Parameters<Parameters<ClientePostgres['$transaction']>[0]>[0],
): Promise<Aplicada[]> {
  return tx.$queryRawUnsafe<Aplicada[]>(
    `SELECT "id", "checksum" FROM "${TABLA_CONTROL}" ORDER BY "id"`,
  )
}

function validarHistorial(
  aplicadas: Aplicada[],
  migracionesPorId: Map<string, Migracion>,
  permitirChecksumNulo: boolean,
): void {
  for (const aplicada of aplicadas) {
    const migracion = migracionesPorId.get(aplicada.id)
    if (!migracion) {
      throw new Error(`La migracion registrada ${aplicada.id} ya no existe en disco`)
    }
    if (aplicada.checksum === null) {
      if (permitirChecksumNulo) continue
      throw new Error(
        `La migracion ${aplicada.id} tiene checksum NULL; ejecuta explicitamente con --baseline`,
      )
    }
    if (aplicada.checksum !== migracion.checksum) {
      throw new Error(`El checksum de la migracion aplicada ${aplicada.id} no coincide con su archivo`)
    }
  }
}

async function ejecutarMigraciones(
  pg: ClientePostgres,
  migraciones: Migracion[],
): Promise<MigrationResult> {
  const migracionesPorId = new Map(migraciones.map(migracion => [migracion.id, migracion]))
  const aplicadas: string[] = []
  const omitidas: string[] = []

  for (const migracion of migraciones) {
    const fueAplicada = await pg.$transaction(async tx => {
      await prepararHistorial(tx)
      const historial = await leerHistorial(tx)
      validarHistorial(historial, migracionesPorId, false)

      if (historial.some(fila => fila.id === migracion.id)) return false

      for (const sentencia of migracion.sentencias) {
        await tx.$executeRawUnsafe(sentencia)
      }
      await tx.$executeRawUnsafe(
        `INSERT INTO "${TABLA_CONTROL}" ("id", "checksum") VALUES ($1, $2)`,
        migracion.id,
        migracion.checksum,
      )
      return true
    }, TRANSACTION_OPTIONS)

    if (fueAplicada) aplicadas.push(migracion.id)
    else omitidas.push(migracion.id)
  }

  return { mode: 'applied', applied: aplicadas, skipped: omitidas }
}

async function baselineMigraciones(
  pg: ClientePostgres,
  migraciones: Migracion[],
): Promise<MigrationResult> {
  const migracionesPorId = new Map(migraciones.map(migracion => [migracion.id, migracion]))
  return pg.$transaction(async tx => {
    await prepararHistorial(tx)
    const historial = await leerHistorial(tx)
    validarHistorial(historial, migracionesPorId, true)

    const historialPorId = new Map(historial.map(fila => [fila.id, fila]))
    const entries: BaselineEntry[] = []
    for (const migracion of migraciones) {
      const aplicada = historialPorId.get(migracion.id)
      if (!aplicada) {
        entries.push({ id: migracion.id, status: 'not-applied' })
      } else if (aplicada.checksum === null) {
        await tx.$executeRawUnsafe(
          `UPDATE "${TABLA_CONTROL}" SET "checksum" = $2 WHERE "id" = $1 AND "checksum" IS NULL`,
          migracion.id,
          migracion.checksum,
        )
        entries.push({ id: migracion.id, status: 'baselined' })
      } else {
        entries.push({ id: migracion.id, status: 'already-current' })
      }
    }
    return { mode: 'baseline', entries }
  }, TRANSACTION_OPTIONS)
}

export async function runPostgresMigrations(
  pg: ClientePostgres,
  directorio: string,
  baseline = false,
): Promise<MigrationResult> {
  const migraciones = leerMigraciones(directorio)
  return baseline
    ? baselineMigraciones(pg, migraciones)
    : ejecutarMigraciones(pg, migraciones)
}
