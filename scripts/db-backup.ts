import { createSqliteBackup } from './sqlite-backup-utils'

const [source, destination, ...extra] = process.argv.slice(2)
if (!source || !destination || extra.length > 0) {
  throw new Error('Usage: bun run db:backup -- <source.sqlite> <new-backup.sqlite>')
}

createSqliteBackup(source, destination)
console.log(`SQLite backup created: ${destination}`)
