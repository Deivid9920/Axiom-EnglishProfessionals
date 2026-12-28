import { Database } from 'bun:sqlite'
import { lstatSync, realpathSync } from 'node:fs'
import path from 'node:path'

function isErrnoCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code
}

function existingDatabasePath(value: string, label: string): string {
  const resolved = path.resolve(value)
  let stat
  try {
    stat = lstatSync(resolved)
  } catch (error) {
    if (isErrnoCode(error, 'ENOENT')) {
      throw new Error(`${label} database does not exist: ${resolved}`)
    }
    throw error
  }

  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new Error(`${label} database must be a regular, non-symlink file: ${resolved}`)
  }

  return realpathSync(resolved)
}

function newDestinationPath(value: string, sourcePath: string): string {
  if (!value.trim()) throw new Error('Destination path is required')

  const requestedPath = path.resolve(value)
  const parentPath = realpathSync(path.dirname(requestedPath))
  const destinationPath = path.join(parentPath, path.basename(requestedPath))
  const samePath = process.platform === 'win32'
    ? destinationPath.toLowerCase() === sourcePath.toLowerCase()
    : destinationPath === sourcePath

  if (samePath) throw new Error('Source and destination must be different files')

  try {
    lstatSync(destinationPath)
    throw new Error(`Refusing to overwrite existing destination: ${destinationPath}`)
  } catch (error) {
    if (isErrnoCode(error, 'ENOENT')) return destinationPath
    throw error
  }
}

function assertIntegrity(database: Database, filePath: string) {
  const result = database.query('PRAGMA integrity_check').get()
  if (!result || Object.values(result)[0] !== 'ok') {
    throw new Error(`SQLite integrity check failed: ${filePath}`)
  }
}

function snapshotSqliteDatabase(source: string, destination: string) {
  const sourcePath = existingDatabasePath(source, 'Source')
  const destinationPath = newDestinationPath(destination, sourcePath)
  const database = new Database(sourcePath, { readonly: true, create: false })

  try {
    assertIntegrity(database, sourcePath)
    const sqlPath = destinationPath.replace(/'/g, "''")
    database.exec(`VACUUM INTO '${sqlPath}'`)
  } finally {
    database.close()
  }

  const snapshot = new Database(destinationPath, { readonly: true, create: false })
  try {
    assertIntegrity(snapshot, destinationPath)
  } finally {
    snapshot.close()
  }
}

export function createSqliteBackup(source: string, destination: string) {
  snapshotSqliteDatabase(source, destination)
}

export function restoreSqliteBackup(backup: string, destination: string) {
  snapshotSqliteDatabase(backup, destination)
}
