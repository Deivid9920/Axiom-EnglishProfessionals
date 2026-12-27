import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getIsolatedTestDatabase } from '../test-database'

const MARKER_FILE = '.axiom-test-database'
let testRoot: string | undefined

function configureMarker(contentsForPath: (databasePath: string) => string) {
  testRoot = mkdtempSync(path.join(os.tmpdir(), 'axiom-unit-marker-'))
  const databasePath = path.join(testRoot, 'test.db')
  const databaseUrl = `file:${databasePath.replace(/\\/g, '/')}?busy_timeout=30000&socket_timeout=35&connection_limit=1`
  writeFileSync(path.join(testRoot, MARKER_FILE), contentsForPath(databasePath))
  vi.stubEnv('AXIOM_TEST_DATA_DIR', testRoot)
  vi.stubEnv('AXIOM_TEST_DATABASE_URL', databaseUrl)
  vi.stubEnv('DATABASE_URL', databaseUrl)
  return { root: testRoot, databasePath, databaseUrl }
}

afterEach(() => {
  vi.unstubAllEnvs()
  if (testRoot) rmSync(testRoot, { recursive: true, force: true })
  testRoot = undefined
})

describe('isolated test database ownership marker', () => {
  it('accepts a valid marker', () => {
    const database = configureMarker(databasePath =>
      JSON.stringify({ scope: 'unit', databasePath }),
    )

    expect(getIsolatedTestDatabase('unit')).toEqual(database)
  })

  it('rejects a marker with invalid contents', () => {
    configureMarker(() => JSON.stringify({ scope: 'e2e', databasePath: 'elsewhere' }))

    expect(() => getIsolatedTestDatabase('unit')).toThrow(
      'The isolated unit test database ownership marker is invalid',
    )
  })
})
