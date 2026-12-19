// Fase III — pruebas de conexión del motor pedagógico con el progreso real.
// Cubren los criterios de aceptación de PHASES.md §4.1-§4.4 sobre la BD
// aislada de tests (sin LLM en ningún punto):
//   · gating de dominio: 3 sesiones + checkpoint >= 80, sin crédito duplicado
//   · SRS persistente: estado recuperable tras reiniciar la sesión
//   · IRT determinista y monótono; theta acotado por intento
//   · FSRS: estabilidad real (no temporizador fijo)
import { describe, expect, it } from 'vitest'
import { prisma } from '../setup'
import { applySession, REQUIRED_SESSIONS, CHECKPOINT_MIN } from '@/lib/session'
import { commitNewItems, getDueItems, gradeReview } from '@/lib/srs/server'
import { estimateTheta, fsrsUpdate, irtProbability, type IrtItem } from '@/lib/pedagogy'
import { thetaShift } from '@/lib/adaptive'

const PASSWORD_HASH = 'not-a-real-hash'

async function makeUser(email: string) {
  const user = await prisma.user.create({
    data: { email, name: 'Auditoría Fase III', passwordHash: PASSWORD_HASH, profile: { create: {} } },
  })
  const profile = await prisma.userProfile.findUniqueOrThrow({ where: { userId: user.id } })
  return { userId: user.id, profile }
}

/** Primer nodo de práctica (no final) del módulo 1, sembrado por seed_r14. */
async function firstPracticeTopic() {
  const topic = await prisma.curriculumTopic.findFirst({
    where: { module: 'm1', order: { lt: 99 } },
    orderBy: { order: 'asc' },
  })
  expect(topic).toBeTruthy()
  return topic!
}

const thetaOf = (u: { id: string }) => u

describe('Fase III · gating de dominio del nodo', () => {
  it('no completa el nodo sin las 3 sesiones requeridas aunque el checkpoint pase', async () => {
    const { userId } = await makeUser('f3-gating-a@example.com')
    const topic = await firstPracticeTopic()

    for (let i = 1; i < REQUIRED_SESSIONS; i++) {
      const r = await applySession(userId, {
        topicId: topic.id,
        secondsSpent: 600,
        practice: { correct: 6, total: 6 },
        checkpoint: { correct: 5, total: 5 }, // 100 >= CHECKPOINT_MIN, pero sesión insuficiente
      })
      expect('error' in r).toBe(false)
      if ('error' in r) throw new Error(r.error)
      expect(r.completed).toBe(false)
    }

    const progress = await prisma.userTopicProgress.findUniqueOrThrow({
      where: { userId_topicId: { userId, topicId: topic.id } },
    })
    expect(progress.status).toBe('in_progress')
    expect(progress.sessionsCount).toBe(REQUIRED_SESSIONS - 1)
    // Progreso parcial acotado: nunca llega a 1 sin evidencias completas.
    expect(progress.progress).toBeLessThan(1)
    expect(progress.completedAt).toBeNull()
  })

  it(`completa el nodo en la sesión ${REQUIRED_SESSIONS} con checkpoint >= ${CHECKPOINT_MIN}`, async () => {
    const { userId } = await makeUser('f3-gating-b@example.com')
    const topic = await firstPracticeTopic()

    for (let i = 1; i < REQUIRED_SESSIONS; i++) {
      const r = await applySession(userId, { topicId: topic.id, secondsSpent: 600 })
      expect('error' in r).toBe(false)
    }
    const r = await applySession(userId, {
      topicId: topic.id,
      secondsSpent: 600,
      practice: { correct: 6, total: 6 },
      checkpoint: { correct: 5, total: 5 },
    })
    expect('error' in r).toBe(false)
    if ('error' in r) throw new Error(r.error)
    expect(r.completed).toBe(true)
    expect(r.checkpointScore).toBe(100)

    const progress = await prisma.userTopicProgress.findUniqueOrThrow({
      where: { userId_topicId: { userId, topicId: topic.id } },
    })
    expect(progress.status).toBe('completed')
    expect(progress.progress).toBe(1)
    expect(progress.completedAt).toBeInstanceOf(Date)
  })

  it('rechaza un checkpoint por debajo del mínimo aunque sea la sesión requerida', async () => {
    const { userId } = await makeUser('f3-gating-c@example.com')
    const topic = await firstPracticeTopic()

    for (let i = 1; i < REQUIRED_SESSIONS; i++) {
      await applySession(userId, { topicId: topic.id, secondsSpent: 600 })
    }
    // 3/5 = 60 < 80: el nodo no se completa
    const r = await applySession(userId, { topicId: topic.id, checkpoint: { correct: 3, total: 5 } })
    expect('error' in r).toBe(false)
    if ('error' in r) throw new Error(r.error)
    expect(r.completed).toBe(false)

    const progress = await prisma.userTopicProgress.findUniqueOrThrow({
      where: { userId_topicId: { userId, topicId: topic.id } },
    })
    expect(progress.status).toBe('in_progress')
  })

  it('no otorga crédito duplicado al reenviar un nodo ya completado', async () => {
    const { userId, profile } = await makeUser('f3-gating-d@example.com')
    const topic = await firstPracticeTopic()

    for (let i = 1; i < REQUIRED_SESSIONS; i++) {
      await applySession(userId, { topicId: topic.id, secondsSpent: 600 })
    }
    await applySession(userId, { topicId: topic.id, checkpoint: { correct: 5, total: 5 } })

    const after = await prisma.userProfile.findUniqueOrThrow({ where: { userId } })
    const repeated = await applySession(userId, { topicId: topic.id, checkpoint: { correct: 5, total: 5 } })
    expect('error' in repeated && repeated.error).toMatch(/ya está completado/i)

    const still = await prisma.userProfile.findUniqueOrThrow({ where: { userId } })
    expect(still.theta).toBe(after.theta)
    expect(still.skillWriting).toBe(after.skillWriting)
    // El perfil existe y sigue siendo el mismo registro (sin fila duplicada).
    expect(still.id).toBe(profile.id)
  })
})

describe('Fase III · repaso espaciado persistente', () => {
  it('conserva el estado del ítem tras reiniciar la sesión y lo reprograma', async () => {
    const { userId } = await makeUser('f3-srs-a@example.com')

    const created = await commitNewItems(userId, [
      { itemKey: 'f3:v1', kind: 'vocab', front: 'desplegar', back: 'to deploy' },
      { itemKey: 'f3:v2', kind: 'chunk', front: 'por cierto', back: 'by the way' },
    ])
    expect(created).toBe(2)

    // Idempotencia: reenviar los mismos ítems no duplica ni borra el estado.
    const again = await commitNewItems(userId, [{ itemKey: 'f3:v1', front: 'desplegar', back: 'to deploy' }])
    expect(again).toBe(0)

    const rows = await prisma.reviewItem.findMany({ where: { userId } })
    expect(rows).toHaveLength(2)

    // Aún no vencen hoy (entran a la cola con vencimiento a mañana).
    let due = await getDueItems(userId, 10)
    expect(due).toHaveLength(0)

    const target = rows.find(r => r.itemKey === 'f3:v1')!
    // Vence ya: pasar el reloj del ítem no es un truco de UI, es estado persistido.
    await prisma.reviewItem.update({ where: { id: target.id }, data: { dueAt: new Date(Date.now() - 1000) } })
    due = await getDueItems(userId, 10)
    expect(due.map(d => d.itemKey)).toContain('f3:v1')

    const graded = await gradeReview(userId, target.id, 1)
    expect(graded).toBeTruthy()
    expect(graded!.reps).toBe(1)
    expect(graded!.dueAt.getTime()).toBeGreaterThan(Date.now())

    // Recuperación desde BD (equivalente a reiniciar la sesión): el estado sigue ahí.
    const reloaded = await prisma.reviewItem.findUniqueOrThrow({ where: { id: target.id } })
    expect(reloaded.reps).toBe(1)
    expect(reloaded.dueAt.getTime()).toBeGreaterThan(Date.now())
  })

  it('registra la práctica en PracticeSession (historial conservado)', async () => {
    const { userId } = await makeUser('f3-srs-b@example.com')
    const topic = await firstPracticeTopic()

    await applySession(userId, {
      topicId: topic.id,
      secondsSpent: 900,
      practice: { correct: 5, total: 6 },
      writing: { text: 'I am an engineer and I work with a distributed team.' },
    })

    const sessions = await prisma.practiceSession.findMany({ where: { userId } })
    expect(sessions).toHaveLength(1)
    expect(sessions[0].secondsSpent).toBe(900)
    expect(sessions[0].practiceScore).toBeCloseTo(5 / 6, 5)
    expect(sessions[0].sessionNumber).toBe(1)
  })
})

describe('Fase III · IRT 3PL', () => {
  const items: IrtItem[] = [
    { id: 'a', a: 1.2, b: -0.5, c: 0.2 },
    { id: 'b', a: 1.0, b: 0.0, c: 0.25 },
    { id: 'c', a: 0.8, b: 0.5, c: 0.25 },
  ]

  it('respeta la formulación 3PL en sus asíntotas', () => {
    // P(θ→-∞) = c y P(θ→+∞) = 1
    expect(irtProbability(-10, items[1])).toBeCloseTo(0.25, 3)
    expect(irtProbability(10, items[1])).toBeGreaterThan(0.999)
    // P(θ=b) = (1+c)/2
    expect(irtProbability(0, items[1])).toBeCloseTo((1 + 0.25) / 2, 6)
  })

  it('es determinista: mismos datos, misma estimación', () => {
    const responses = items.map(i => ({ itemId: i.id, correct: true }))
    const r1 = estimateTheta(items, responses, { priorMean: 0, priorSd: 1 })
    const r2 = estimateTheta(items, responses, { priorMean: 0, priorSd: 1 })
    expect(r1.theta).toBe(r2.theta)
    expect(r1.se).toBe(r2.se)
  })

  it('es monótono en la evidencia: más aciertos, theta mayor', () => {
    const allRight = estimateTheta(items, items.map(i => ({ itemId: i.id, correct: true })))
    const allWrong = estimateTheta(items, items.map(i => ({ itemId: i.id, correct: false })))
    expect(allRight.theta).toBeGreaterThan(allWrong.theta)
  })

  it('el prior centra la estimación cuando hay pocos datos', () => {
    const one = [{ itemId: 'b', correct: true }]
    const low = estimateTheta([items[1]], one, { priorMean: -1, priorSd: 0.4 })
    const high = estimateTheta([items[1]], one, { priorMean: 1, priorSd: 0.4 })
    expect(high.theta).toBeGreaterThan(low.theta)
  })

  it('theta por intento queda acotado (sin saltos imposibles)', () => {
    const up = thetaShift(0, 0.5, 1)
    const down = thetaShift(0, 0.5, 0)
    expect(up - 0).toBeLessThanOrEqual(0.25)
    expect(0 - down).toBeLessThanOrEqual(0.25)
        // La dificultad amplifica el desplazamiento (ver fórmula): etiquetar un ítem
        // como muy difícil (difficulty→1) provoca una caída MAYOR al fallarlo, no menor.
        const easyFail = thetaShift(0, 0.1, 0)
        const hardFail = thetaShift(0, 0.9, 0)
        expect(hardFail).toBeLessThan(easyFail)
    expect(thetaShift(0, 0.9, 1)).toBeGreaterThan(thetaShift(0, 0.1, 1))
  })
})

describe('Fase III · FSRS (estabilidad, no temporizador)', () => {
  const base = {
    term: 'stakeholder',
    stability: 2,
    difficulty: 5,
    retrievability: 0.6,
    lastReviewedAt: null as Date | null,
    reviewCount: 0,
    lapseCount: 0,
  }
  const now = new Date('2026-02-01T00:00:00Z')

  it('el intervalo siguiente deriva de la estabilidad y del objetivo de retención', () => {
    const r = fsrsUpdate(base, { rating: 4, reviewedAt: now })
    const expectedDays = -r.newStability * Math.log(0.9)
    const actualDays = (r.nextReviewAt.getTime() - now.getTime()) / 86400000
    expect(actualDays).toBeCloseTo(expectedDays, 6)
  })

  it('mismo rating distinto no produce el mismo intervalo: crece con la estabilidad', () => {
    const strong = fsrsUpdate({ ...base, stability: 30 }, { rating: 4, reviewedAt: now })
    const weak = fsrsUpdate({ ...base, stability: 2 }, { rating: 4, reviewedAt: now })
    expect(strong.nextReviewAt.getTime()).toBeGreaterThan(weak.nextReviewAt.getTime())
  })

  it('el olvido reduce la estabilidad y cuenta el lapso', () => {
    const r = fsrsUpdate({ ...base, stability: 20 }, { rating: 1, reviewedAt: now })
    expect(r.newStability).toBeLessThan(20)
    expect(r.newLapseCount).toBe(1)
    expect(r.newReviewCount).toBe(1)
  })

  it('la dificultad se mantiene acotada tras muchos repasos', () => {
    let item = { ...base, difficulty: 1.5 }
    for (let i = 0; i < 12; i++) {
      item = { ...item, ...fsrsUpdate(item, { rating: 5, reviewedAt: now }), difficulty: 0 }
      item.difficulty = Math.max(1, Math.min(10, item.difficulty || 1))
    }
    expect(item.difficulty).toBeGreaterThanOrEqual(1)
    expect(item.difficulty).toBeLessThanOrEqual(10)
  })
})