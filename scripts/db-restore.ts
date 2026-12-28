import { restoreSqliteBackup } from './sqlite-backup-utils'

const [backup, destination, ...extra] = process.argv.slice(2)
if (!backup || !destination || extra.length > 0) {
  throw new Error('Usage: bun run db:restore -- <backup.sqlite> <new-database.sqlite>')
}

restoreSqliteBackup(backup, destination)
console.log(`SQLite database restored to new file: ${destination}`)
