import { beforeEach, describe, expect, test, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { seedPlans } from '@/lib/billing'
import { prisma } from '../setup'
import { POST as createReport } from '@/app/api/premium/report/route'
import { POST as createReviewItems } from '@/app/api/premium/review-item/route'
import {
  DELETE as deleteDraft,
  GET as getDrafts,
  POST as createDraft,
} from '@/app/api/premium/drafts/route'
import { POST as startModule, PUT as sendModuleMessage } from '@/app/api/modules/route'

const USER_ID = 'pilot-access-user'

vi.mock('@/lib/auth', () => ({
  requirePermission: vi.fn(async () => ({
    ok: true,
    ctx: { userId: 'pilot-access-user' },
  })),
}))

function request(url: string, method: string, body?: unknown) {
  return new NextRequest(`http://localhost:3000${url}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

async function createBasicUser() {
  await seedPlans()
  await prisma.user.create({
    data: {
      id: USER_ID,
      email: 'pilot-access@example.com',
      passwordHash: 'hash',
    },
  })
  const plan = await prisma.plan.findUnique({ where: { code: 'basico' } })
  if (!plan) throw new Error('Básico plan was not seeded')

  await prisma.subscription.create({
    data: {
      userId: USER_ID,
      planId: plan.id,
      status: 'active',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  })
}

async function expectPremiumDenied(response: Response) {
  expect(response.status).toBe(403)
  const body = await response.json()
  expect(body.error).toContain('Mejora a Pro')
}

describe('Pilot and Professional Studio backend access', () => {
  beforeEach(async () => {
    await createBasicUser()
  })

  test('denies every Premium Studio API operation to a Básico user', async () => {
    await expectPremiumDenied(await createReport(request('/api/premium/report', 'POST', {
      kind: 'interview',
      sessionId: 'session-id',
    })))
    await expectPremiumDenied(await createReviewItems(request('/api/premium/review-item', 'POST', {
      corrections: [{ original: 'I has', corrected: 'I have' }],
    })))
    await expectPremiumDenied(await getDrafts(request('/api/premium/drafts', 'GET')))
    await expectPremiumDenied(await createDraft(request('/api/premium/drafts', 'POST', {
      kind: 'writing',
      title: 'Draft',
    })))
    await expectPremiumDenied(await deleteDraft(request('/api/premium/drafts?id=draft-id', 'DELETE')))
  })

  test.each([
    ['professional_writing', 'text'],
    ['interview_sim', 'conversation'],
    ['meeting_sim', 'conversation'],
    ['interview_sim', 'text'],
  ])('denies starting %s via module %s to a Básico user', async (mode, moduleType) => {
    await expectPremiumDenied(await startModule(request('/api/modules', 'POST', {
      mode,
      module: moduleType,
    })))
  })

  test('denies continuing an existing Professional Studio session after downgrade', async () => {
    const session = await prisma.learningSession.create({
      data: {
        userId: USER_ID,
        module: 'conversation',
        mode: 'interview_sim',
        status: 'active',
      },
    })

    await expectPremiumDenied(await sendModuleMessage(request('/api/modules', 'PUT', {
      sessionId: session.id,
      message: 'Tell me about your experience.',
    })))
  })
})
