import { execFileSync } from 'node:child_process'
import {
  assertTestDatabaseIsAbsentOrEmpty,
  cleanupIsolatedTestDatabase,
  getIsolatedTestDatabase,
} from './test-database'

export default function globalSetup() {
  const database = getIsolatedTestDatabase('unit')
  assertTestDatabaseIsAbsentOrEmpty('unit')

  const env = {
    ...process.env,
    DATABASE_URL: database.databaseUrl,
    JWT_SECRET: 'test-jwt-secret-for-vitest-only-32chars',
    HF_TOKEN: '',
    QDRANT_URL: '',
  }

  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], {
    cwd: process.cwd(),
    env,
    stdio: 'inherit',
  })
  execFileSync('bun', ['run', 'scripts/seed.ts'], {
    cwd: process.cwd(),
    env,
    stdio: 'inherit',
  })

  return () => cleanupIsolatedTestDatabase('unit')
}
