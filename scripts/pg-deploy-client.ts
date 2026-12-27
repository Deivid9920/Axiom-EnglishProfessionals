import { copyFileSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { PG_DEPLOY_CLIENT_PATH } from './postgres-client-paths'

const ROOT = process.cwd()
const DEPLOY_CLIENT_DIR = join(ROOT, ...PG_DEPLOY_CLIENT_PATH)
const PRISMA_CLI = join(ROOT, 'node_modules', 'prisma', 'build', 'index.js')

const schemaOriginal = readFileSync(join(ROOT, 'prisma', 'schema.prisma'), 'utf8')
const schemaPostgres = schemaOriginal
  .replace(/provider\s*=\s*"sqlite"/, 'provider = "postgresql"')
  .replace(
    /url\s*=\s*env\("DATABASE_URL"\)/,
    'url = "postgresql://generate:generate@localhost:5432/generate"',
  )
  .replace(
    /provider\s*=\s*"prisma-client-js"/,
    `provider = "prisma-client-js"\n  output   = "${DEPLOY_CLIENT_DIR.replace(/\\/g, '/')}"`,
  )

if (schemaPostgres === schemaOriginal || schemaPostgres.includes('provider = "sqlite"')) {
  throw new Error('No se pudo preparar el esquema PostgreSQL para generar el cliente de despliegue')
}

const scratch = mkdtempSync(join(tmpdir(), 'axiom-pg-deploy-client-'))
const schemaPath = join(scratch, 'schema.prisma')

try {
  copyFileSync(join(ROOT, 'package.json'), join(scratch, 'package.json'))
  symlinkSync(
    join(ROOT, 'node_modules'),
    join(scratch, 'node_modules'),
    process.platform === 'win32' ? 'junction' : 'dir',
  )
  writeFileSync(schemaPath, schemaPostgres, 'utf8')
  execFileSync('bun', [PRISMA_CLI, 'generate', '--schema', schemaPath], {
    cwd: scratch,
    stdio: 'inherit',
  })
  console.log(`Cliente PostgreSQL de despliegue generado en ${DEPLOY_CLIENT_DIR}`)
} catch (error) {
  console.error('Error generando el cliente PostgreSQL de despliegue:', error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
