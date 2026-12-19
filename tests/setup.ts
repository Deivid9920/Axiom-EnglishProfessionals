// Vitest setup — runs before all tests against an isolated temporary database.

import { beforeAll, afterAll, beforeEach } from 'vitest'
import { getIsolatedTestDatabase } from './test-database'

const { databaseUrl } = getIsolatedTestDatabase('unit')
// Asignación intencional de NODE_ENV: es de sólo lectura en los tipos de Node
;(process.env as Record<string, string>).NODE_ENV = 'test'
process.env.JWT_SECRET = 'test-jwt-secret-for-vitest-only-32chars'

import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })

beforeAll(async () => {
  await prisma.$connect()
})

afterAll(async () => {
  await prisma.$disconnect()
})

beforeEach(async () => {
  // Order matters due to FK constraints
  const tables = [
    'AgentToolCall',
    'AgentRun',
    'AgentMemory',
    'SessionEvaluation',
    'SessionMessage',
    'LearningSession',
    'UserProgress',
    'ReviewSchedule',
    'VocabularyItem',
    'DocumentChunk',
    'UserDocument',
    'SystemEvent',
    'MetricPoint',
    'AuditLog',
    'ErrorEvent',
    'ExperimentAssignment',
    'ExperimentVariant',
    'Experiment',
    'FeatureFlagAssignment',
    'FeatureFlag',
    'Subscription',
    'Payment',
    'AuthSession',
    'PasswordResetToken',
    'UserRole',
    'UserProfile',
      // Membresias (fases 5-8): se limpian antes de User por las FK.
      'StudentLicense',
      'EnrollmentRequest',
      'LeaveRequest',
      'UserMembership',
      // Cola de operaciones remotas: FK a Subscription y User (SetNull).
      'OperacionRemota',
    'GroupMember',   // R25: antes de User/Group por las FK
    'Group',         // R25: coordinador referencia a User
    'Institution',   // R25: sin FK hacia User, va al final de las nuevas
    'IssuedDocument', // R27: sin FK dura hacia User, antes de User
    'EmailLog',      // R30-b: FK a User (SetNull), antes de User
    'User',
  ]
  for (const table of tables) {
    await prisma[table].deleteMany({})
  }
})

export { prisma }
