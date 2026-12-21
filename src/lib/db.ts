import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: ['query'],
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db

/**
 * Indica si el motor activo es PostgreSQL.
 *
 * Algunas operaciones necesitan conocer el motor para elegir entre dos
 * mecanismos equivalentes. El caso concreto es el bloqueo de fila: PostgreSQL
 * admite SELECT ... FOR UPDATE y SQLite no, porque serializa escritores por
 * construccion y el bloqueo seria un error de sintaxis.
 *
 * Se deriva de DATABASE_URL en lugar de una variable adicional, para que no
 * pueda desincronizarse del cliente realmente conectado.
 */
export function usingPostgres(): boolean {
  const url = process.env.DATABASE_URL ?? ''
  return url.startsWith('postgres://') || url.startsWith('postgresql://')
}

/**
 * Motor sobre el que opera un cliente concreto.
 *
 * Se declara de forma explicita en lugar de derivarse de `usingPostgres()` porque
 * un cliente inyectado puede provenir de un datasource distinto al de la conexion
 * por defecto: las pruebas de integracion inyectan un cliente PostgreSQL mientras
 * `DATABASE_URL` sigue apuntando a la base SQLite de desarrollo.
 */
export type DbMotor = 'sqlite' | 'postgres'

/** Delegados de modelo que utilizan los servicios de membresias y licencias. */
type Delegados = 'user'
  | 'institution'
  | 'studentLicense'
  | 'enrollmentRequest'
  | 'leaveRequest'
  | 'group'
  | 'groupMember'
  | 'subscription'
  | 'userMembership'
  | 'plan'
  | 'auditLog'
  | 'operacionRemota'

/**
 * Cliente aceptado por los servicios de negocio.
 *
 * El valor por defecto es `db`, el cliente de la aplicacion. Las pruebas pueden
 * inyectar otro cliente generado sobre el mismo esquema para ejecutar el mismo
 * codigo de negocio contra otro motor, sin duplicar implementaciones.
 *
 * El tipo se construye con `Pick` sobre `PrismaClient` en lugar de una interfaz
 * escrita a mano: asi cualquier cliente generado desde `prisma/schema.prisma` es
 * compatible y el tipado de las consultas sigue siendo el real.
 */
export type DbCliente = Pick<PrismaClient, Delegados | '$transaction'>

/**
 * Resuelve el cliente y el motor de una operacion.
 *
 * Un cliente inyectado obliga a declarar su motor: deducirlo de `DATABASE_URL`
 * describiria la conexion por defecto, no la inyectada.
 */
export function resolverMotor(
  cliente: DbCliente | undefined,
  motor: DbMotor | undefined,
): { c: DbCliente; motor: DbMotor } {
  return {
    c: cliente ?? db,
    motor: motor ?? (usingPostgres() ? 'postgres' : 'sqlite'),
  }
}
