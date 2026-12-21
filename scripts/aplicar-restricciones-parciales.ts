/**
 * Aplica las restricciones parciales de integridad que Prisma 6 no puede declarar.
 *
 * Reglas representadas:
 *   · Un alumno no mantiene dos licencias 'assigned' en la misma institucion.
 *   · Un alumno no mantiene dos solicitudes 'pending' en la misma institucion.
 *   · Una suscripcion no encola dos operaciones remotas activas del mismo tipo.
 *
 * Por que existe este paso: `prisma db push` y `prisma migrate` leen fuentes
 * distintas. El aprovisionamiento de pruebas usa `db push`, que ignora por
 * completo `prisma/migrations`, de modo que las restricciones parciales escritas
 * a mano en SQL nunca llegaban a las bases temporales. El resultado era que la
 * regla de licencia unica se cumplia por accidente en SQLite y no se cumplia en
 * PostgreSQL. Este paso la hace explicita y verificada en ambos motores.
 *
 * El cliente se pasa como argumento en lugar de importarse, porque el cliente
 * generado por `prisma generate` apunta al proveedor declarado en el esquema
 * (SQLite en desarrollo) y rechazaria una URL PostgreSQL a nivel de motor. Los
 * entornos de pruebas disponen de su propio cliente y lo pasan aqui.
 *
 * Uso:
 *   bunx tsx scripts/aplicar-restricciones-parciales.ts --cliente <ruta> --url <datasource>
 */

/**
 * Normaliza la ruta del cliente para `import()`.
 *
 * En Windows una ruta absoluta como C:\ruta\index.js no es un especificador
 * valido para el cargador de modulos: exige una URL con esquema file:. Sin esta
 * conversion el paso funciona en Linux y falla solo en Windows, que es donde corre
 * el desarrollo.
 */
function rutaImportable(ruta: string): string {
  if (/^[a-zA-Z]:[\\/]/.test(ruta)) {
    return `file://${ruta.replace(/\\/g, '/')}`
  }
  return ruta
}

const INDICES_PARCIALES = [
  'StudentLicense_one_active_per_student',
  'EnrollmentRequest_one_pending_per_student',
  'OperacionRemota_one_active_per_subscription',
]

const SENTENCIAS: Record<string, string[]> = {
  postgresql: [
    `CREATE UNIQUE INDEX IF NOT EXISTS "StudentLicense_one_active_per_student"
       ON "StudentLicense"("institutionId", "studentId")
      WHERE "status" = 'assigned'`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "EnrollmentRequest_one_pending_per_student"
       ON "EnrollmentRequest"("institutionId", "studentId")
      WHERE "status" = 'pending'`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "OperacionRemota_one_active_per_subscription"
       ON "OperacionRemota"("referenciaRemota", "operacion")
      WHERE "estado" IN ('pendiente', 'procesando')`,
  ],
  sqlite: [
    `CREATE UNIQUE INDEX IF NOT EXISTS "StudentLicense_one_active_per_student"
       ON "StudentLicense"("institutionId", "studentId")
      WHERE "status" = 'assigned'`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "EnrollmentRequest_one_pending_per_student"
       ON "EnrollmentRequest"("institutionId", "studentId")
      WHERE "status" = 'pending'`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "OperacionRemota_one_active_per_subscription"
       ON "OperacionRemota"("referenciaRemota", "operacion")
      WHERE "estado" IN ('pendiente', 'procesando')`,
  ],
}

function argumentos(): { cliente: string; url: string } {
  const valores: Record<string, string> = {}
  for (let i = 2; i < process.argv.length; i += 2) {
    valores[process.argv[i].replace(/^--/, '')] = process.argv[i + 1]
  }
  if (!valores.cliente || !valores.url) {
    throw new Error('Uso: --cliente <ruta-del-cliente-prisma> --url <datasource>')
  }
  return { cliente: valores.cliente, url: valores.url }
}

function motorDe(url: string): keyof typeof SENTENCIAS {
  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) return 'postgresql'
  if (url.startsWith('file:')) return 'sqlite'
  throw new Error(`Datasource no reconocido: ${url}`)
}

async function main() {
  const { cliente: rutaCliente, url } = argumentos()
  const motor = motorDe(url)

  const { PrismaClient } = (await import(rutaImportable(rutaCliente))) as {
    PrismaClient: new (opts: unknown) => {
      $executeRawUnsafe(q: string): Promise<unknown>
      $queryRawUnsafe(q: string): Promise<unknown>
      $disconnect(): Promise<void>
    }
  }
  const db = new PrismaClient({ datasources: { db: { url } } })

  try {
    for (const sentencia of SENTENCIAS[motor]) {
      await db.$executeRawUnsafe(sentencia)
    }

    for (const nombre of INDICES_PARCIALES) {
      const comprobacion =
        motor === 'postgresql'
          ? await db.$queryRawUnsafe(
              `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname = '${nombre}'`
            )
          : await db.$queryRawUnsafe(
              `SELECT name FROM sqlite_master WHERE type = 'index' AND name = '${nombre}'`
            )
      if (!Array.isArray(comprobacion) || comprobacion.length === 0) {
        throw new Error(`El indice parcial ${nombre} no quedo instalado sobre ${motor}`)
      }
    }

    console.log(`Restricciones parciales aplicadas y verificadas sobre ${motor}`)
  } finally {
    await db.$disconnect()
  }
}

main().catch((error) => {
  console.error('Error aplicando restricciones parciales:', error instanceof Error ? error.message : error)
  process.exit(1)
})