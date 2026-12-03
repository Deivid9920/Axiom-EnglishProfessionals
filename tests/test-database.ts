import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
  type Stats,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export type TestDatabaseScope = 'unit' | 'e2e'

const MARKER_FILE = '.axiom-test-database'
const DATABASE_FILE = 'test.db'

interface IsolatedTestDatabase {
  root: string
  databasePath: string
  databaseUrl: string
}

function databaseUrlFor(databasePath: string) {
  return `file:${databasePath.replace(/\\/g, '/')}`
}

function markerContents(scope: TestDatabaseScope, databasePath: string) {
  return JSON.stringify({ scope, databasePath })
}

function sameFileIdentity(openedFile: Stats, pathFile: Stats) {
  return openedFile.dev === pathFile.dev && openedFile.ino === pathFile.ino
}

export function getOrCreateIsolatedTestDatabase(scope: TestDatabaseScope): IsolatedTestDatabase {
  if (process.env.AXIOM_TEST_DATA_DIR || process.env.AXIOM_TEST_DATABASE_URL) {
    return getIsolatedTestDatabase(scope)
  }

  const root = mkdtempSync(path.join(os.tmpdir(), `axiom-${scope}-`))
  const databasePath = path.join(root, DATABASE_FILE)
  const databaseUrl = databaseUrlFor(databasePath)

  writeFileSync(
    path.join(root, MARKER_FILE),
    markerContents(scope, databasePath),
    { flag: 'wx' },
  )

  process.env.AXIOM_TEST_DATA_DIR = root
  process.env.AXIOM_TEST_DATABASE_URL = databaseUrl
  process.env.DATABASE_URL = databaseUrl

  return { root, databasePath, databaseUrl }
}

export function getIsolatedTestDatabase(scope: TestDatabaseScope): IsolatedTestDatabase {
  const rootValue = process.env.AXIOM_TEST_DATA_DIR
  const databaseUrl = process.env.AXIOM_TEST_DATABASE_URL
  if (!rootValue || !databaseUrl) {
    throw new Error(`Missing isolated ${scope} test database environment`)
  }

  const root = path.resolve(rootValue)
  const tempRoot = path.resolve(os.tmpdir())
  const relativeRoot = path.relative(tempRoot, root)
  if (
    !relativeRoot ||
    relativeRoot.startsWith('..') ||
    path.isAbsolute(relativeRoot) ||
    relativeRoot.includes(path.sep) ||
    !path.basename(root).startsWith(`axiom-${scope}-`)
  ) {
    throw new Error(`Refusing to use a ${scope} test database outside its dedicated temp directory`)
  }

  const rootStat = lstatSync(root)
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    throw new Error(`Invalid isolated ${scope} test database directory`)
  }

  const databasePath = path.join(root, DATABASE_FILE)
  const expectedUrl = databaseUrlFor(databasePath)
  if (
    databaseUrl !== expectedUrl ||
    process.env.DATABASE_URL !== expectedUrl
  ) {
    throw new Error(`DATABASE_URL does not match the isolated ${scope} test database`)
  }

  const markerPath = path.join(root, MARKER_FILE)
  const markerStatBeforeOpen = lstatSync(markerPath)
  if (
    !markerStatBeforeOpen.isFile() ||
    markerStatBeforeOpen.isSymbolicLink()
  ) {
    throw new Error(`The isolated ${scope} test database ownership marker is invalid`)
  }

  let markerFd: number | undefined
  try {
    markerFd = openSync(
      markerPath,
      constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
    )
    const markerDescriptorStat = fstatSync(markerFd)
    const markerStatAfterOpen = lstatSync(markerPath)
    if (
      !markerDescriptorStat.isFile() ||
      !markerStatAfterOpen.isFile() ||
      markerStatAfterOpen.isSymbolicLink() ||
      !sameFileIdentity(markerDescriptorStat, markerStatBeforeOpen) ||
      !sameFileIdentity(markerDescriptorStat, markerStatAfterOpen) ||
      readFileSync(markerFd, 'utf8') !== markerContents(scope, databasePath)
    ) {
      throw new Error(`The isolated ${scope} test database ownership marker is invalid`)
    }
  } finally {
    if (markerFd !== undefined) closeSync(markerFd)
  }

  return { root, databasePath, databaseUrl: expectedUrl }
}

export function assertTestDatabaseIsAbsentOrEmpty(scope: TestDatabaseScope) {
  const { databasePath } = getIsolatedTestDatabase(scope)
  if (!existsSync(databasePath)) return

  const databaseStat = lstatSync(databasePath)
  if (!databaseStat.isFile() || databaseStat.isSymbolicLink() || databaseStat.size > 0) {
    throw new Error(`Refusing to overwrite a non-empty ${scope} test database`)
  }
}

export function cleanupIsolatedTestDatabase(scope: TestDatabaseScope) {
  const { root } = getIsolatedTestDatabase(scope)
  rmSync(root, { recursive: true, maxRetries: 5, retryDelay: 200 })
}
