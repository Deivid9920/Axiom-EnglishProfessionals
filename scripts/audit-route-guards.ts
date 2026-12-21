/**
 * Auditoria estatica de endpoints.
 *
 * Recorre `src/app/api`, extrae cada handler exportado y determina que guardia
 * de autorizacion invoca antes de cualquier otra logica. El objetivo es detectar
 * rutas que operan sin comprobacion de permisos en el backend, porque la
 * interfaz no puede sustituirla (documento rector, Fase 9).
 *
 * Uso: bunx tsx scripts/audit-route-guards.ts
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const ROOT = process.cwd()
const API_DIR = join(ROOT, 'src/app/api')

interface HandlerInfo {
  file: string
  method: string
  line: number
  guard: string
  guardedLine: number
  bodyLines: number
}

const GUARDS = [
  'requirePermission',
  'requireAuthentication',
  'requireRole',
  'getAuthContext',
]

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (entry === 'route.ts' || entry === 'route.js') out.push(full)
  }
  return out
}

/** Extrae los handlers y sus guardias con suficiente contexto para decidir. */
function analyze(file: string): HandlerInfo[] {
  const src = readFileSync(file, 'utf8')
  const lines = src.split(/\r?\n/)
  const results: HandlerInfo[] = []

  const handlerRe =
    /^export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s*\(/

  for (let i = 0; i < lines.length; i++) {
    const match = handlerRe.exec(lines[i])
    if (!match) continue

    const method = match[1]
    // Lee hasta 60 lineas buscando la primera guardia o la primera operacion.
    let guard = 'NINGUNA'
    let guardedLine = -1
    const start = i + 1
    const end = Math.min(i + 60, lines.length)
    for (let j = start; j < end; j++) {
      const text = lines[j]
      const guardHit = GUARDS.find((g) => text.includes(`${g}(`))
      if (guardHit) {
        guard = guardHit
        guardedLine = j + 1
        break
      }
      // Una consulta a base de datos antes de cualquier guardia es el patron
      // critico: el handler ya decidio sin haber verificado al solicitante.
      if (/db\.\w+\.(findMany|findUnique|findFirst|create|update|delete|upsert|count|aggregate)/.test(text)) {
        break
      }
      if (/^}/.test(text)) break
    }
    results.push({
      file: relative(ROOT, file).split(sep).join('/'),
      method,
      line: i + 1,
      guard,
      guardedLine,
      bodyLines: end - start,
    })
  }
  return results
}

const files = walk(API_DIR)
const all: HandlerInfo[] = []
for (const f of files) all.push(...analyze(f))

const unguarded = all.filter((h) => h.guard === 'NINGUNA')
const byGuard = new Map<string, number>()
for (const h of all) byGuard.set(h.guard, (byGuard.get(h.guard) ?? 0) + 1)

console.log(`Handlers analizados: ${all.length} en ${files.length} archivos`)
console.log('')
console.log('Guardia detectada:')
for (const [g, n] of [...byGuard].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${n.toString().padStart(3)}  ${g}`)
}

console.log('')
if (unguarded.length === 0) {
  console.log('Sin handlers sin guardia en el modulo api.')
} else {
  console.log(`Handlers SIN guardia detectada: ${unguarded.length}`)
  for (const h of unguarded) {
    console.log(`  ${h.file}:${h.line} ${h.method}`)
  }
}

/** Rutas publicas legitimas: deben declararse, no descubrirse por accidente. */
const PUBLIC_BY_DESIGN = new Set([
  // Webhooks de proveedor de pagos: se autentican por firma, no por sesion.
  'src/app/api/billing/webhook/route.ts',
  // Registro e inicio de sesion: el solicitante auÌ n no tiene sesion.
  'src/app/api/auth/route.ts',
  // Consulta de instituci san para el registro con coÌ digo.
  'src/app/api/institutions/lookup/route.ts',
  // VerificacioÌ n puÌ blica de documentos por folio.
  'src/app/api/verify/[folio]/route.ts',
  // CaptacioÌ n comercial y salud del servicio.
  'src/app/api/sales-lead/route.ts',
  // Confirmacion de pago en sandbox: inhabilitada en produccion.
  'src/app/api/billing/dev-success/route.ts',
  // Salud del servicio de sintesis de voz, sin dato personal ni academico.
  'src/app/api/tts/route.ts',
  'src/app/api/route.ts',
])

const unexpectedPublic = unguarded.filter((h) => !PUBLIC_BY_DESIGN.has(h.file))
console.log('')
if (unexpectedPublic.length === 0) {
  console.log('No hay rutas publicas fuera de la lista permitida.')
} else {
  console.log(`Rutas publicas NO declaradas: ${unexpectedPublic.length}`)
  for (const h of unexpectedPublic) {
    console.log(`  ${h.file}:${h.line} ${h.method}`)
  }
}

const declared = all.filter((h) => PUBLIC_BY_DESIGN.has(h.file) && h.guard === 'NINGUNA')
console.log('')
console.log(`Rutas publicas declaradas y confirmadas sin guardia de sesion: ${declared.length}`)
for (const h of declared) {
  console.log(`  ${h.file}:${h.line} ${h.method}`)
}

/**
 * Las rutas comerciales y de sandbox deben declarar un gate de entorno o una
 * verificacion de firma, no confiar en que el despliegue las oculte.
 */
const ENV_GATED = new Map<string, RegExp>([
  ['src/app/api/billing/webhook/route.ts', /isDevMode\(\)|verifyMpSignature|signature/i],
  ['src/app/api/billing/dev-success/route.ts', /isDevMode\(\)|NODE_ENV/i],
])

console.log('')
console.log('Rutas sin sesion que exigen gate declarado:')
for (const [file, pattern] of ENV_GATED) {
  const body = readFileSync(join(ROOT, file), 'utf8')
  const ok = pattern.test(body)
  console.log(`  ${ok ? 'OK   ' : 'FALLA'} ${file}`)
  if (!ok) process.exitCode = 1
}