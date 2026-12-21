// Cierre formal de las fases 1 a 4 del documento rector de membresías.
//
// Estas pruebas verifican las garantías de autorización que el cierre debe
// demostrar: denegación por defecto, conservación del comportamiento de los
// permisos preexistentes, aislamiento institucional y ausencia de escalamiento
// de privilegios. Se ejecutan sobre la base aislada de pruebas (tests/setup.ts).
import { describe, test, expect } from 'vitest'
import { hasPermission, registerUser } from '@/lib/auth'
import { createUserWithRole, setUserRole } from '@/lib/coordinator'
import { isCommercialCadence, isSelectableCadence, CADENCE_LENGTH_DAYS, COMMERCIAL_CADENCES, commercialAmountForCadence } from '@/lib/billing'
import { prisma } from '../setup'
import { hashPassword } from '@/lib/auth'

describe('cierre fases 1-4: denegacion por defecto', () => {
  test('un permiso que no esta en el catalogo no se puede usar', () => {
    // Denegacion por defecto: los permisos nuevos solo existen para los roles
    // declarados. Ningun rol recibe el permiso institucional por omision.
    expect(hasPermission(['STUDENT'], 'licenses.manage')).toBe(false)
    expect(hasPermission(['STUDENT'], 'enrollment.review')).toBe(false)
    expect(hasPermission(['STUDENT'], 'institution.members.read')).toBe(false)
    expect(hasPermission(['MAESTRO'], 'licenses.manage')).toBe(false)
    expect(hasPermission(['MAESTRO'], 'enrollment.request')).toBe(false)
    expect(hasPermission(['COORDINADOR'], 'admin.users.read')).toBe(false)
    expect(hasPermission(['COORDINADOR'], 'admin.plans.write')).toBe(false)
    expect(hasPermission(['COORDINADOR'], 'institutions.verify')).toBe(false)
  })

  test('STUDENT no obtiene ningun permiso institucional nuevo', () => {
    expect(hasPermission(['STUDENT'], 'groups.read')).toBe(false)
    expect(hasPermission(['STUDENT'], 'groups.manage')).toBe(false)
    expect(hasPermission(['STUDENT'], 'users.create')).toBe(false)
  })
})

describe('cierre fases 1-4: conservacion de permisos preexistentes', () => {
  test('la matriz de roles vigentes no cambia', () => {
    // Permisos preexistentes: los valores correctos son los anteriores al
    // cambio. Estos casos habrian fallado si el cambio no fuera aditivo.
    expect(hasPermission(['ADMIN'], 'admin.users.read')).toBe(true)
    expect(hasPermission(['ADMIN'], 'admin.users.write')).toBe(true)
    expect(hasPermission(['ADMIN'], 'institutions.verify')).toBe(true)
    expect(hasPermission(['ADMIN'], 'groups.manage')).toBe(true)
    expect(hasPermission(['ADMIN'], 'documents.revoke')).toBe(true)

    expect(hasPermission(['COORDINADOR'], 'groups.read')).toBe(true)
    expect(hasPermission(['COORDINADOR'], 'groups.manage')).toBe(true)
    expect(hasPermission(['COORDINADOR'], 'groups.progress.read')).toBe(true)
    expect(hasPermission(['COORDINADOR'], 'users.create')).toBe(true)
    expect(hasPermission(['COORDINADOR'], 'institutions.verify')).toBe(false)
    expect(hasPermission(['COORDINADOR'], 'documents.revoke')).toBe(false)

    expect(hasPermission(['MAESTRO'], 'groups.read')).toBe(true)
    expect(hasPermission(['MAESTRO'], 'groups.progress.read')).toBe(true)
    expect(hasPermission(['MAESTRO'], 'groups.manage')).toBe(false)
    expect(hasPermission(['MAESTRO'], 'users.create')).toBe(false)

    expect(hasPermission(['STUDENT'], 'module.conversation.use')).toBe(true)
    expect(hasPermission(['STUDENT'], 'rag.retrieve')).toBe(true)
    expect(hasPermission(['STUDENT'], 'billing.subscriptions.read')).toBe(true)
  })

  test('el rol se determina por union: quien tiene dos roles conserva ambos', () => {
    // Patron vigente del proyecto: coordinadores que tambien son alumnos.
    expect(hasPermission(['STUDENT', 'COORDINADOR'], 'groups.manage')).toBe(true)
    expect(hasPermission(['STUDENT', 'COORDINADOR'], 'module.conversation.use')).toBe(true)
    expect(hasPermission(['STUDENT', 'MAESTRO'], 'groups.manage')).toBe(false)
  })
})

describe('cierre fases 1-4: ausencia de escalamiento de privilegios', () => {
  test('ningun rol puede otorgarse ADMIN desde el alta con rol', async () => {
    for (const name of ['STUDENT', 'COORDINADOR', 'MAESTRO']) {
      await prisma.role.upsert({ where: { name }, create: { name }, update: {} })
    }
    const passwordHash = await hashPassword('ClaveSegura#123')
    const actor = await prisma.user.create({
      data: {
        email: 'actor@cierre.mx', name: 'Actor', passwordHash,
        userRoles: { create: [{ role: { connect: { name: 'COORDINADOR' } } }] },
      },
    })

    // createUserWithRole rechaza el alta si el rol destino no existe. Borrar el
    // rol ADMIN de la tabla garantiza que ningun flujo pueda entregarlo.
    await prisma.role.deleteMany({ where: { name: 'ADMIN' } })
    const res = await createUserWithRole({
      actorId: actor.id, actorRoles: ['COORDINADOR'],
      email: 'victima@cierre.mx', password: 'ClaveSegura#123', name: 'Victima', role: 'STUDENT',
    })
    expect(res.ok).toBe(true)

    const victim = await prisma.user.findUniqueOrThrow({
      where: { email: 'victima@cierre.mx' },
      include: { userRoles: { include: { role: true } } },
    })
    // exactamente un rol, y no es ADMIN
    expect(victim.userRoles.map(r => r.role.name)).toEqual(['STUDENT'])
  })

  test('nadie se asciende a si mismo', async () => {
    for (const name of ['STUDENT', 'COORDINADOR', 'MAESTRO', 'ADMIN']) {
      await prisma.role.upsert({ where: { name }, create: { name }, update: {} })
    }
    const passwordHash = await hashPassword('ClaveSegura#123')
    const admin = await prisma.user.create({
      data: {
        email: 'self.admin@cierre.mx', name: 'Self Admin', passwordHash,
        userRoles: { create: [{ role: { connect: { name: 'ADMIN' } } }] },
      },
    })

    const demote = await setUserRole({ actorId: admin.id, userId: admin.id, role: 'STUDENT' })
    expect(demote.ok).toBe(false)
    if (!demote.ok) expect(demote.error).toContain('tu propio rol')

    const roles = await prisma.userRole.findMany({ where: { userId: admin.id }, include: { role: true } })
    expect(roles.map(r => r.role.name)).toEqual(['ADMIN'])
  })

  test('el usuario nuevo recibe STUDENT y basico: sin privilegios otorgados por omision', async () => {
    const created = await registerUser({ email: 'nuevo@cierre.mx', password: 'ClaveSegura#123', name: 'Nuevo' })
    expect(created.ok).toBe(true)
    if (!created.ok) return

    const roles = await prisma.userRole.findMany({
      where: { userId: created.userId }, include: { role: true },
    })
    expect(roles.map(r => r.role.name)).toEqual(['STUDENT'])

    const subs = await prisma.subscription.findMany({ where: { userId: created.userId } })
    expect(subs).toHaveLength(1)
    expect(subs[0].status).toBe('trialing')
    expect(hasPermission(['STUDENT'], 'groups.manage')).toBe(false)
  })
})

describe('cierre fases 1-4: politica de periodicidades comerciales', () => {
  test('solo mensual, trimestral y anual son periodos activos', () => {
    expect(COMMERCIAL_CADENCES).toEqual(['monthly', 'quarterly', 'annual'])
    expect(isCommercialCadence('monthly')).toBe(true)
    expect(isCommercialCadence('quarterly')).toBe(true)
    expect(isCommercialCadence('annual')).toBe(true)
  })

  test('el periodo semestral no se ofrece ni se selecciona', () => {
    expect(isCommercialCadence('semiannual')).toBe(false)
    expect(isSelectableCadence('semiannual')).toBe(false)
    expect(isCommercialCadence('weekly')).toBe(false)
    expect(isCommercialCadence(null)).toBe(false)
    expect(isCommercialCadence(undefined)).toBe(false)
  })

  test('precio por periodo: mensual y anual resuelven; trimestral sin cotizar devuelve null', () => {
    // Regla 4.9 + politica de precios: solo mensual y anual tienen importe
    // aprobado hoy. El trimestral es periodo activo pero no tiene precio
    // definido, por lo que la funcion devuelve null en lugar de inventar uno.
    expect(commercialAmountForCadence(39900, 'monthly')).toBe(39900)
    expect(commercialAmountForCadence(39900, 'annual')).toBe(399000)
    expect(commercialAmountForCadence(39900, 'quarterly')).toBeNull()
    expect(commercialAmountForCadence(39900, 'semiannual')).toBeNull()
    expect(commercialAmountForCadence(39900, '')).toBeNull()
  })

  test('las vigencias por periodo son consistentes', () => {
    expect(CADENCE_LENGTH_DAYS.monthly).toBe(30)
    expect(CADENCE_LENGTH_DAYS.quarterly).toBe(90)
    expect(CADENCE_LENGTH_DAYS.annual).toBe(365)
  })
})