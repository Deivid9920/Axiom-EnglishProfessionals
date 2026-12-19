// Validación de email en registerUser — prevención de ReDoS.
// La expresión regular se aplica sobre datos controlados por el usuario, por lo
// que se acota la longitud antes de validar el formato.
import { describe, test, expect } from 'vitest'
import { registerUser } from '@/lib/auth'
import { prisma } from '../setup'

async function seedUser(email: string, passwordHash: string) {
  await prisma.role.upsert({ where: { name: 'STUDENT' }, create: { name: 'STUDENT' }, update: {} })
  await prisma.user.create({
    data: {
      email,
      name: 'Usuario Prueba',
      passwordHash,
      profile: { create: { cefrCurrent: 'A2', cefrInitial: 'A2' } },
    },
  })
}

function expectInvalid(result: { ok: false; error: string }, error: string) {
  expect(result.ok).toBe(false)
  expect(result.error).toBe(error)
}

describe('Validación de email (ReDoS)', () => {
  test('acepta correos válidos', async () => {
    const result = await registerUser({
      email: 'usuario@ejemplo.com',
      password: 'ContraseñaSegura123',
    })
    expect(result.ok).toBe(true)
  })

  test('rechaza correos inválidos', async () => {
    const result = await registerUser({
      email: 'no-es-un-correo',
      password: 'ContraseñaSegura123',
    })
    if (!result.ok) expectInvalid(result, 'Email inválido')
    else throw new Error('Se esperaba un resultado inválido')
  })

  test('rechaza cadena vacía', async () => {
    const result = await registerUser({
      email: '',
      password: 'ContraseñaSegura123',
    })
    if (!result.ok) expectInvalid(result, 'Email inválido')
    else throw new Error('Se esperaba un resultado inválido')
  })

  test('rechaza correo con espacios', async () => {
    const result = await registerUser({
      email: 'usuario @ejemplo.com',
      password: 'ContraseñaSegura123',
    })
    if (!result.ok) expectInvalid(result, 'Email inválido')
    else throw new Error('Se esperaba un resultado inválido')
  })

  test('rechaza correo sin dominio', async () => {
    const result = await registerUser({
      email: 'usuario@',
      password: 'ContraseñaSegura123',
    })
    if (!result.ok) expectInvalid(result, 'Email inválido')
    else throw new Error('Se esperaba un resultado inválido')
  })

  test('rechaza correo con caracteres repetidos (entrada adversaria ReDoS)', async () => {
    const adversarial = 'a'.repeat(1000) + '@' + 'b'.repeat(1000) + '.c'
    const start = Date.now()
    const result = await registerUser({
      email: adversarial,
      password: 'ContraseñaSegura123',
    })
    const elapsed = Date.now() - start
    if (!result.ok) expectInvalid(result, 'Email inválido')
    else throw new Error('Se esperaba un resultado inválido')
    // La validación debe ser acotada: mucho menos de 1 segundo.
    expect(elapsed).toBeLessThan(1000)
  })

  test('rechaza correo extremadamente largo (>254 caracteres)', async () => {
    const longEmail = 'a'.repeat(252) + '@b.c' // 256 caracteres
    const result = await registerUser({
      email: longEmail,
      password: 'ContraseñaSegura123',
    })
    if (!result.ok) expectInvalid(result, 'Email inválido')
    else throw new Error('Se esperaba un resultado inválido')
  })

  test('rechaza correo con punto al inicio del dominio', async () => {
    const result = await registerUser({
      email: 'usuario@.com',
      password: 'ContraseñaSegura123',
    })
    if (!result.ok) expectInvalid(result, 'Email inválido')
    else throw new Error('Se esperaba un resultado inválido')
  })

  test('no permite registro duplicado de email', async () => {
    await seedUser('duplicado@ejemplo.com', await (await import('@/lib/auth')).hashPassword('ContraseñaSegura123'))
    const result = await registerUser({
      email: 'duplicado@ejemplo.com',
      password: 'ContraseñaSegura123',
    })
    if (!result.ok) expectInvalid(result, 'No se pudo crear la cuenta. Verifica tus datos.')
    else throw new Error('Se esperaba un resultado inválido')
  })
})
