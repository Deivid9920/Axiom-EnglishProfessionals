import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

let testRoot: string | undefined

function createTemporaryDirectory() {
  testRoot = mkdtempSync(path.join(os.tmpdir(), 'axiom-sqlite-backup-'))
  return testRoot
}

function runBunScript(...args: string[]) {
  const result = spawnSync('bun', ['--no-env-file', 'run', ...args], {
    cwd: process.cwd(),
    encoding: 'utf8',
  })
  if (result.error) throw result.error
  return result
}

function expectSuccessfulBunScript(...args: string[]) {
  const result = runBunScript(...args)
  expect(result.status, result.stderr).toBe(0)
  return result.stdout
}

function createSqliteRunner(root: string) {
  const runnerPath = path.join(root, 'sqlite-runner.ts')
  writeFileSync(runnerPath, [
    "import { Database } from 'bun:sqlite'",
    'const [mode, filePath] = process.argv.slice(2)',
    "const database = mode === 'create' ? new Database(filePath) : new Database(filePath, { readonly: true, create: false })",
    "if (mode === 'create') database.exec(\"CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE); CREATE TABLE notes (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL); CREATE INDEX notes_user_id_idx ON notes(user_id); INSERT INTO users (id, email) VALUES (7, 'temporary@example.test'); INSERT INTO notes (id, user_id, body) VALUES (11, 7, 'disposable fixture');\")",
    "else console.log(JSON.stringify({ integrity: database.query('PRAGMA integrity_check').get(), schema: database.query(\"SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name\").all(), users: database.query('SELECT id, email FROM users ORDER BY id').all(), notes: database.query('SELECT id, user_id, body FROM notes ORDER BY id').all() }))",
    'database.close()',
  ].join('\n'))
  return runnerPath
}

afterEach(() => {
  if (testRoot) rmSync(testRoot, { recursive: true, force: true })
  testRoot = undefined
})

describe('SQLite backup and restore', () => {
  it('preserves integrity, schema, and records in disposable files', () => {
    const root = createTemporaryDirectory()
    const runner = createSqliteRunner(root)
    const source = path.join(root, 'source.sqlite')
    const backup = path.join(root, 'backup.sqlite')
    const restored = path.join(root, 'restored.sqlite')
    expectSuccessfulBunScript(runner, 'create', source)

    const original = JSON.parse(expectSuccessfulBunScript(runner, 'inspect', source))
    expectSuccessfulBunScript('db:backup', '--', source, backup)
    expectSuccessfulBunScript('db:restore', '--', backup, restored)

    expect(JSON.parse(expectSuccessfulBunScript(runner, 'inspect', source))).toEqual(original)
    expect(JSON.parse(expectSuccessfulBunScript(runner, 'inspect', backup))).toEqual(original)
    expect(JSON.parse(expectSuccessfulBunScript(runner, 'inspect', restored))).toEqual(original)
  })

  it('refuses to overwrite an existing database and leaves it unchanged', () => {
    const root = createTemporaryDirectory()
    const runner = createSqliteRunner(root)
    const backup = path.join(root, 'backup.sqlite')
    const existing = path.join(root, 'custom.db')
    expectSuccessfulBunScript(runner, 'create', backup)
    expectSuccessfulBunScript(runner, 'create', existing)
    const originalBytes = readFileSync(existing)

    const backupAttempt = runBunScript('db:backup', '--', backup, existing)
    expect(backupAttempt.status).not.toBe(0)
    expect(backupAttempt.stderr).toContain('Refusing to overwrite existing destination')
    const restoreAttempt = runBunScript('db:restore', '--', backup, existing)
    expect(restoreAttempt.status).not.toBe(0)
    expect(restoreAttempt.stderr).toContain('Refusing to overwrite existing destination')
    expect(readFileSync(existing)).toEqual(originalBytes)
    expect(JSON.parse(expectSuccessfulBunScript(runner, 'inspect', existing)).users).toEqual([
      { id: 7, email: 'temporary@example.test' },
    ])
  })
})
