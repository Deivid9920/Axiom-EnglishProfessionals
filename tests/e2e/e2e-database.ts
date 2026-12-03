import { PrismaClient } from '@prisma/client'
import { getIsolatedTestDatabase } from '../test-database'

const { databaseUrl } = getIsolatedTestDatabase('e2e')

export const prismaE2E = new PrismaClient({
  datasources: { db: { url: databaseUrl } },
})
