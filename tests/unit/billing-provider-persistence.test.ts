import { afterEach, describe, expect, test, vi } from 'vitest'

const ORIGINAL_TOKEN = process.env.MERCADO_PAGO_ACCESS_TOKEN
let disconnectDb: (() => Promise<void>) | undefined

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  if (disconnectDb) await disconnectDb()
  disconnectDb = undefined
  if (ORIGINAL_TOKEN === undefined) delete process.env.MERCADO_PAGO_ACCESS_TOKEN
  else process.env.MERCADO_PAGO_ACCESS_TOKEN = ORIGINAL_TOKEN
})

async function loadBillingWithProviderToken() {
  process.env.MERCADO_PAGO_ACCESS_TOKEN = 'test-token'
  vi.resetModules()
  const [{ db }, billing] = await Promise.all([
    import('@/lib/db'),
    import('@/lib/billing'),
  ])
  disconnectDb = () => db.$disconnect()
  return { db, billing }
}

describe('persistencia después de una respuesta exitosa de Mercado Pago', () => {
  test('la preferencia conserva el id externo en el log si falla la escritura local', async () => {
    const { db, billing } = await loadBillingWithProviderToken()
    const user = await db.user.create({
      data: { email: 'preference-persist-failure@axiom.mx', passwordHash: 'test-hash' },
    })
    const externalId = 'preference-external-123'
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 201,
      json: async () => ({
        id: externalId,
        init_point: 'https://checkout.example/init',
        sandbox_init_point: 'https://checkout.example/sandbox',
      }),
    })))
    vi.spyOn(db.payment, 'update').mockRejectedValue(new Error('private database diagnostic'))

    const resultado = await billing.createPaymentPreference({
      userId: user.id,
      planCode: 'pro',
      cadence: 'monthly',
    })

    expect(resultado).toEqual({ ok: false, error: 'local_persistence_failed' })
    const payment = await db.payment.findFirst({ where: { userId: user.id } })
    expect(payment?.providerPaymentId).toBeNull()
    const logs = JSON.stringify(consoleError.mock.calls)
    expect(logs).toContain(payment!.id)
    expect(logs).toContain(externalId)
    expect(logs).toContain('local_persistence_failed')
    expect(logs).not.toContain('private database diagnostic')
  })

  test('la preaprobación conserva el id externo en el log si falla la escritura local', async () => {
    const { db, billing } = await loadBillingWithProviderToken()
    const user = await db.user.create({
      data: { email: 'preapproval-persist-failure@axiom.mx', passwordHash: 'test-hash' },
    })
    const externalId = 'preapproval-external-456'
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 201,
      json: async () => ({
        id: externalId,
        init_point: 'https://checkout.example/preapproval',
      }),
    })))
    vi.spyOn(db.payment, 'update').mockRejectedValue(new Error('private database diagnostic'))

    const resultado = await billing.createPreapproval({
      userId: user.id,
      planCode: 'pro',
      cadence: 'monthly',
    })

    expect(resultado).toEqual({ ok: false, error: 'local_persistence_failed' })
    const payment = await db.payment.findFirst({ where: { userId: user.id } })
    expect(payment?.providerPaymentId).toBeNull()
    const logs = JSON.stringify(consoleError.mock.calls)
    expect(logs).toContain(payment!.id)
    expect(logs).toContain(externalId)
    expect(logs).toContain('local_persistence_failed')
    expect(logs).not.toContain('private database diagnostic')
  })
})

describe('validación de respuestas de Mercado Pago', () => {
  test('la preferencia puede omitirse sandbox_init_point', async () => {
    const { db, billing } = await loadBillingWithProviderToken()
    const user = await db.user.create({
      data: { email: 'preference-no-sandbox@axiom.mx', passwordHash: 'test-hash' },
    })
    const externalId = 'preference-without-sandbox-789'
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 201,
      json: async () => ({
        id: externalId,
        init_point: 'https://checkout.example/init',
      }),
    })))

    const resultado = await billing.createPaymentPreference({
      userId: user.id,
      planCode: 'pro',
      cadence: 'monthly',
    })

    expect(resultado).toEqual({
      ok: true,
      preferenceId: externalId,
      initPoint: 'https://checkout.example/init',
    })
    const payment = await db.payment.findFirst({ where: { userId: user.id } })
    expect(payment?.providerPaymentId).toBe(externalId)
  })

  test('la respuesta inválida de preferencia registra el id externo disponible', async () => {
    const { db, billing } = await loadBillingWithProviderToken()
    const user = await db.user.create({
      data: { email: 'preference-invalid-response@axiom.mx', passwordHash: 'test-hash' },
    })
    const externalId = 'preference-invalid-123'
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 201,
      json: async () => ({ id: externalId }),
    })))

    const resultado = await billing.createPaymentPreference({
      userId: user.id,
      planCode: 'pro',
      cadence: 'monthly',
    })

    expect(resultado).toEqual({ ok: false, error: 'mp_invalid_response' })
    const payment = await db.payment.findFirst({ where: { userId: user.id } })
    expect(payment?.providerPaymentId).toBeNull()
    const logs = JSON.stringify(consoleError.mock.calls)
    expect(logs).toContain(payment!.id)
    expect(logs).toContain(externalId)
    expect(logs).toContain('mp_invalid_response')
  })

  test('la respuesta inválida de preaprobación registra el id externo disponible', async () => {
    const { db, billing } = await loadBillingWithProviderToken()
    const user = await db.user.create({
      data: { email: 'preapproval-invalid-response@axiom.mx', passwordHash: 'test-hash' },
    })
    const externalId = 'preapproval-invalid-456'
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 201,
      json: async () => ({ id: externalId }),
    })))

    const resultado = await billing.createPreapproval({
      userId: user.id,
      planCode: 'pro',
      cadence: 'monthly',
    })

    expect(resultado).toEqual({ ok: false, error: 'mp_invalid_response' })
    const payment = await db.payment.findFirst({ where: { userId: user.id } })
    expect(payment?.providerPaymentId).toBeNull()
    const logs = JSON.stringify(consoleError.mock.calls)
    expect(logs).toContain(payment!.id)
    expect(logs).toContain(externalId)
    expect(logs).toContain('mp_invalid_response')
  })
})
