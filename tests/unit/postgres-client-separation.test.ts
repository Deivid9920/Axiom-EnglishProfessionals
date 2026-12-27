import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { PG_DEPLOY_CLIENT_PATH, PG_TEST_CLIENT_PATH } from '../../scripts/postgres-client-paths'

const ROOT = process.cwd()

function source(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8')
}

describe('clientes PostgreSQL', () => {
  test('mantiene aislado el cliente de despliegue del cliente de pruebas', () => {
    expect(PG_DEPLOY_CLIENT_PATH).not.toEqual(PG_TEST_CLIENT_PATH)
    expect(source('scripts/pg-migrate.ts')).toContain('PG_DEPLOY_CLIENT_PATH')
    expect(source('scripts/pg-migrate.ts')).not.toContain('PG_TEST_CLIENT_PATH')
    expect(source('scripts/pg-deploy-client.ts')).toContain('PG_DEPLOY_CLIENT_PATH')
    expect(source('scripts/pg-test-schema.ts')).toContain('PG_TEST_CLIENT_PATH')
  })
})
