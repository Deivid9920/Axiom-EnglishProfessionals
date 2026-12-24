import { randomBytes } from 'node:crypto'

export type ReleaseFailpoint =
  | 'institutional-revocation'
  | 'subscription-restoration'
  | 'commercial-membership'
  | 'audit-log'
  | 'remote-outbox'

export interface ReleaseFailpointIds {
  institutionalMembershipId: string
  subscriptionId: string
  userId: string
}

export function releaseFailpointMessage(point: ReleaseFailpoint): string {
  return `test_release_failpoint_${point.replace(/-/g, '_')}`
}

interface RawDatabaseClient {
  $executeRawUnsafe(query: string): Promise<number>
}

export async function installReleaseFailpoint(
  client: RawDatabaseClient,
  engine: 'sqlite' | 'postgres',
  point: ReleaseFailpoint,
  ids: ReleaseFailpointIds,
): Promise<() => Promise<void>> {
  const suffix = randomBytes(6).toString('hex')
  const triggerName = `test_release_fail_${suffix}`
  const functionName = `test_release_fail_fn_${suffix}`
  const literal = (value: string) => `'${value.replace(/'/g, "''")}'`
  const failureMessage = releaseFailpointMessage(point)
  const definitions = {
    'institutional-revocation': {
      table: 'UserMembership',
      operation: 'UPDATE',
      condition: `OLD."id" = ${literal(ids.institutionalMembershipId)} AND OLD."isActive" = ${engine === 'sqlite' ? '1' : 'TRUE'} AND NEW."isActive" = ${engine === 'sqlite' ? '0' : 'FALSE'}`,
    },
    'subscription-restoration': {
      table: 'Subscription',
      operation: 'UPDATE',
      condition: `OLD."id" = ${literal(ids.subscriptionId)} AND OLD."status" = 'frozen' AND NEW."status" = 'active'`,
    },
    'commercial-membership': {
      table: 'UserMembership',
      operation: 'INSERT',
      condition: `NEW."userId" = ${literal(ids.userId)} AND NEW."kind" = 'commercial' AND NEW."status" = 'pro'`,
    },
    'audit-log': {
      table: 'AuditLog',
      operation: 'INSERT',
      condition: `NEW."resourceId" = ${literal(ids.userId)} AND NEW."action" = 'membership.institutional_released'`,
    },
    'remote-outbox': {
      table: 'OperacionRemota',
      operation: 'INSERT',
      condition: `NEW."subscriptionId" = ${literal(ids.subscriptionId)} AND NEW."operacion" = 'reactivar'`,
    },
  } satisfies Record<ReleaseFailpoint, { table: string; operation: 'INSERT' | 'UPDATE'; condition: string }>
  const definition = definitions[point]

  if (engine === 'sqlite') {
    await client.$executeRawUnsafe(
      `CREATE TRIGGER "${triggerName}" BEFORE ${definition.operation} ON "${definition.table}" WHEN ${definition.condition} BEGIN SELECT ${failureMessage}(); END`,
    )
    return async () => {
      await client.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${triggerName}"`)
    }
  }

  await client.$executeRawUnsafe(
    `CREATE FUNCTION "${functionName}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION '${failureMessage}'; END; $$`,
  )
  await client.$executeRawUnsafe(
    `CREATE TRIGGER "${triggerName}" BEFORE ${definition.operation} ON "${definition.table}" FOR EACH ROW WHEN (${definition.condition}) EXECUTE FUNCTION "${functionName}"()`,
  )
  return async () => {
    await client.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${triggerName}" ON "${definition.table}"`)
    await client.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${functionName}"()`)
  }
}
