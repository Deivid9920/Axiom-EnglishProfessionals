// Fase IX (PHASES.md §10) — máquina de estados de la mascota Axi.
// Se prueba el comportamiento contextual, los enfriamientos y el respeto al
// movimiento reducido sin necesidad de navegador.
import { describe, test, expect } from 'vitest'
import {
  MascotScheduler, mascotCueFor, axiReactionFor, axiReactionOffset,
  AXI_REACTION_MS, dayIndex, MASCOT_EVENT, type MascotEvent,
} from '@/lib/world/mascot'

const DAY = dayIndex(new Date('2026-12-09T12:00:00Z').getTime())

describe('cues por evento (deterministas)', () => {
  test('cada evento produce ánimo, mensaje no vacío y hold acotado', () => {
    const events: MascotEvent[] = [
      'greeting', 'island-selected', 'island-entered', 'activity-started',
      'answer-correct', 'answer-wrong', 'node-completed', 'module-completed',
      'streak', 'daily-goal',
    ]
    for (const e of events) {
      const cue = mascotCueFor(e, { day: DAY })
      expect(cue, e).not.toBeNull()
      expect(cue!.mood, e).not.toBe('idle')
      expect(cue!.message.length, e).toBeGreaterThan(4)
      expect(cue!.holdMs, e).toBeGreaterThan(500)
      expect(cue!.holdMs, e).toBeLessThanOrEqual(8000)
    }
  })

  test('el mismo día produce siempre el mismo mensaje (sin aleatoriedad)', () => {
    const a = mascotCueFor('answer-correct', { day: DAY })
    const b = mascotCueFor('answer-correct', { day: DAY })
    expect(a).toEqual(b)
  })

  test('los marcadores se sustituyen y los desconocidos se conservan', () => {
    const cue = mascotCueFor('island-selected', {
      day: DAY,
      vars: { island: 'Isla III' },
    })
    expect(cue!.message).toContain('Isla III')
    expect(cue!.message).not.toContain('{island}')
    const streak = mascotCueFor('streak', { day: DAY, vars: { n: 4 } })
    expect(streak!.message).toContain('4')
  })

  test('un evento inexistente devuelve null (nunca se inventa animación)', () => {
    // @ts-expect-error: se prueba el camino defensivo a propósito
    expect(mascotCueFor('evento-raro', { day: DAY })).toBeNull()
  })
})

describe('planificador: sin animaciones constantes', () => {
  test('un evento repetido dentro del enfriamiento no vuelve a animar', () => {
    let t = 1_000_000
    const s = new MascotScheduler({ now: () => t })
    const first = s.accept('answer-correct', { now: t })
    expect(first).not.toBeNull()
    // 500 ms después, respuesta correcta otra vez: se ignora por enfriamiento
    t += 500
    expect(s.accept('answer-correct', { now: t })).toBe(first)
    // tras el enfriamiento, sí se acepta uno nuevo
    t += 2600
    expect(s.accept('answer-correct', { now: t })).not.toBe(first)
  })

  test('una celebración siempre se muestra aunque otro ánimo esté vigente', () => {
    let t = 1_000_000
    const s = new MascotScheduler({ now: () => t })
    s.accept('answer-correct', { now: t })
    const party = s.accept('node-completed', { now: t + 10 })
    expect(party!.mood).toBe('party')
    expect(s.tick(t + 20)!.mood).toBe('party')
  })

  test('un evento de baja prioridad no interrumpe la celebración vigente', () => {
    let t = 1_000_000
    const s = new MascotScheduler({ now: () => t })
    s.accept('node-completed', { now: t })
    const low = s.accept('activity-started', { now: t + 10 })
    // el ánimo vigente sigue siendo la celebración, no el cambio de baja prioridad
    expect(low!.mood).toBe('party')
  })

  test('el ánimo vuelve a idle cuando se agota su tiempo', () => {
    let t = 1_000_000
    const s = new MascotScheduler({ now: () => t })
    const cue = s.accept('answer-correct', { now: t })!
    expect(s.tick(t + cue.holdMs - 1)).not.toBeNull()
    expect(s.tick(t + cue.holdMs)).toBeNull()
    // y tras volver a idle, un evento normal se acepta de nuevo
    expect(s.accept('answer-wrong', { now: t + cue.holdMs + 1 })).not.toBeNull()
  })

  test('la racha sólo se celebra una vez al día', () => {
    let t = 1_000_000
    const s = new MascotScheduler({ now: () => t })
    const first = s.accept('streak', { now: t })!
    expect(first.mood).toBe('cheer')
    t += 3600_000
    // dentro de las 24 h NO se re-anima: sigue el ánimo vigente, no uno nuevo
    expect(s.accept('streak', { now: t })).toBe(first)
    // al día siguiente se acepta uno nuevo (enfriamiento de 24 h)
    t += 82800_000
    const second = s.accept('streak', { now: t })!
    expect(second.mood).toBe('cheer')
    expect(second).not.toBe(first)
  })

  test('reset limpia el estado (entrada a vista inmersiva)', () => {
    let t = 1_000_000
    const s = new MascotScheduler({ now: () => t })
    s.accept('node-completed', { now: t })
    s.reset()
    expect(s.tick(t + 50)).toBeNull()
  })
})

describe('movimiento reducido (§10.3)', () => {
  test('el mensaje se conserva pero el ánimo se acorta', () => {
    let t = 1_000_000
    const s = new MascotScheduler({ now: () => t })
    const cue = s.accept('module-completed', { now: t, vars: { __reduced: true } })!
    const full = mascotCueFor('module-completed', { day: DAY })!
    expect(cue.message).toBe(full.message)
    expect(cue.holdMs).toBeLessThanOrEqual(1800)
    expect(cue.holdMs).toBeLessThan(full.holdMs)
  })
})

describe('contrato con la UI (§10.1: la UI sólo informa hechos)', () => {
  test('el nombre del evento global es estable y no vacío', () => {
    expect(MASCOT_EVENT).toBe('axiom-mascota')
  })

  test('el detalle tal como lo emite page.tsx produce el mensaje con la isla', () => {
    // detail: { event, island, n, __reduced } — el mismo objeto que construye
    // el listener de la mascota en src/app/page.tsx.
    const s = new MascotScheduler({ now: () => 1_000_000 })
    const cue = s.accept('island-selected', {
      now: 1_000_000,
      vars: { island: 'Isla III', n: 0, __reduced: false },
    })
    expect(cue).not.toBeNull()
    expect(cue!.message).toContain('Isla III')
    expect(cue!.mood).toBe('surprise')
  })

  test('el booleano de movimiento reducido que emite la UI se respeta', () => {
    const s = new MascotScheduler({ now: () => 1_000_000 })
    const cue = s.accept('activity-started', {
      now: 1_000_000,
      vars: { island: 'la isla', n: 0, __reduced: true },
    })
    expect(cue!.holdMs).toBeLessThanOrEqual(1800)
  })

  test('respuesta correcta e incorrecta producen ánimos distintos', () => {
    const good = mascotCueFor('answer-correct', { day: DAY })!
    const bad = mascotCueFor('answer-wrong', { day: DAY })!
    expect(good.mood).toBe('happy')
    expect(bad.mood).toBe('doubt')
  })
})

describe('reacción del sprite 2D junto al nodo actual', () => {
  test('los eventos con reacción devuelven un tipo conocido', () => {
    expect(axiReactionFor('island-selected')).toBe('startle')
    expect(axiReactionFor('activity-started')).toBe('wave')
    expect(axiReactionFor('node-completed')).toBe('hop')
    expect(axiReactionFor('answer-wrong')).toBeNull()
    expect(axiReactionFor('greeting')).toBeNull()
  })

  test('el desplazamiento arranca y acaba en cero (sin saltos de posición)', () => {
    for (const kind of ['wave', 'hop', 'startle'] as const) {
      const a = axiReactionOffset(0, kind)
      const b = axiReactionOffset(1, kind)
      expect(Math.abs(a.dy)).toBeLessThan(0.001)
      expect(Math.abs(b.dy)).toBeLessThan(0.001)
      const mid = axiReactionOffset(0.5, kind)
      expect(Math.abs(mid.dy)).toBeGreaterThan(0.5)
    }
  })

  test('el progreso fuera de rango se acota', () => {
    expect(axiReactionOffset(-3, 'hop')).toEqual(axiReactionOffset(0, 'hop'))
    expect(axiReactionOffset(9, 'hop')).toEqual(axiReactionOffset(1, 'hop'))
  })

  test('todas las duraciones son cortas (no secuestran la vista)', () => {
    for (const ms of Object.values(AXI_REACTION_MS)) {
      expect(ms).toBeGreaterThan(200)
      expect(ms).toBeLessThanOrEqual(1000)
    }
  })
})