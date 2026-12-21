// Fase IX (PHASES.md §10) — máquina de estados de la mascota «Axi» (lémur).
//
// Reglas que aplica, todas verificables por pruebas:
//   · Las animaciones responden a eventos REALES del aprendizaje; no hay ningún
//     ciclo arbitrario (§10.1 «reacciones a eventos relevantes»).
//   · No se reproducen animaciones sin parar: cada ánimo tiene su enfriamiento y
//     los eventos de baja importancia no interrumpen a los de alta (§10.2).
//   · La duración está acotada: tras `holdMs` la mascota vuelve a idle, así no
//     distrae ni oculta elementos interactivos (§10.2).
//   · Con movimiento reducido el mensaje se mantiene pero la animación corporal
//     se acorta (§10.3).
//
// Este módulo es puro (sin DOM ni three.js) para poder probarlo sin navegador.

export type MascotMood =
  | 'idle' | 'wave' | 'party' | 'cheer' | 'happy' | 'doubt' | 'surprise'

/** Eventos reales del producto que pueden mover a la mascota. */
export type MascotEvent =
  | 'greeting'          // entrada a la app
  | 'island-selected'   // el usuario elige una isla en el mundo
  | 'island-entered'    // la isla queda abierta (fin de la transición de liana)
  | 'activity-started'  // se abre una lección/actividad
  | 'answer-correct'    // respuesta correcta dentro de la actividad
  | 'answer-wrong'      // respuesta incorrecta dentro de la actividad
  | 'node-completed'    // nodo del camino dominado
  | 'module-completed'  // isla terminada
  | 'streak'            // racha de días
  | 'daily-goal'        // meta diaria alcanzada

/** Nombre del evento global que emite la UI cuando ocurre uno de estos. */
export const MASCOT_EVENT = 'axiom-mascota'

/** Detalle emitido junto a MASCOT_EVENT. */
export interface MascotEventDetail {
  event: MascotEvent
  /** Nombre corto de isla, para los mensajes con {island}. */
  island?: string
  /** Cifra contextual (p. ej. dias de racha). */
  n?: number
  /** Mensaje literal opcional: solo para casos sin regla propia. */
  msg?: string
}

export interface MascotCue {
  mood: Exclude<MascotMood, 'idle'>
  message: string
  /** Milisegundos que se mantiene el ánimo antes de volver a idle. */
  holdMs: number
}

/** Índice de día estable (mismo criterio que ya usaba la UI de la mascota). */
export function dayIndex(now: number = Date.now()): number {
  return Math.floor(now / 86400000)
}

interface EventRule {
  mood: MascotCue['mood']
  /** Prioridad: un evento con mayor prioridad interrumpe a uno menor. */
  priority: number
  holdMs: number
  /** Enfriamiento mínimo entre dos cues del MISMO evento. */
  cooldownMs: number
  pool: string[]
}

// Reglas por evento. Los mensajes son breves y no exponen métricas internas.
const RULES: Record<MascotEvent, EventRule> = {
  greeting: {
    mood: 'wave', priority: 2, holdMs: 6000, cooldownMs: 0,
    pool: [
      '¡Hola! Soy Axi, tu lémur guía. ¡A saltar con el inglés!',
      '¡Qué gusto verte! ¿Practicamos algo nuevo hoy?',
      'Aquí Axi, listo para acompañarte en tu camino.',
    ],
  },
  'island-selected': {
    mood: 'surprise', priority: 4, holdMs: 2600, cooldownMs: 1500,
    pool: [
      '¡{island}! Suena a paraíso… Axi se cuelga de la liana.',
      '¡{island}! Axi ya tiene las garras listas.',
      '¡Vamos a {island}! Sujétate bien de la liana.',
    ],
  },
  'island-entered': {
    mood: 'wave', priority: 3, holdMs: 3200, cooldownMs: 4000,
    pool: [
      'Llegamos a {island}. Camina nodo por nodo y Axi te sigue.',
      '{island} es tuya. El primer nodo te espera.',
    ],
  },
  'activity-started': {
    mood: 'happy', priority: 3, holdMs: 3000, cooldownMs: 3000,
    pool: [
      '¡A practicar! Axi se sienta a mirar en silencio.',
      'Actividad abierta. Tú te enfocas, Axi solo anima.',
    ],
  },
  'answer-correct': {
    mood: 'happy', priority: 4, holdMs: 2200, cooldownMs: 2500,
    pool: [
      '¡Muy bien! Esa iba con cola de lémur.',
      '¡Correcto! Axi aplaude con las patas.',
      '¡Eso es! Vas tomando el ritmo.',
    ],
  },
  'answer-wrong': {
    mood: 'doubt', priority: 4, holdMs: 2600, cooldownMs: 2500,
    pool: [
      'Casi. Axi también se enreda con los phrasal verbs.',
      'Sin pena: revisa la pista y lo tomas de nuevo.',
      'Ese tipo de error es el que más hace avanzar.',
    ],
  },
  'node-completed': {
    mood: 'party', priority: 7, holdMs: 5200, cooldownMs: 0,
    pool: [
      '¡Nodo dominado! Así se salta.',
      '¡Espectacular! Tu camino avanza.',
      '¡Bravo! El lémur aprueba con saltos.',
    ],
  },
  'module-completed': {
    mood: 'party', priority: 9, holdMs: 6200, cooldownMs: 0,
    pool: [
      '¡Isla completa! Bájate el medallón que Axi lo sostiene.',
      '¡Isla dominada de punta a punta!',
    ],
  },
  streak: {
    mood: 'cheer', priority: 6, holdMs: 6200, cooldownMs: 86400000,
    pool: [
      '¡{n} días de racha! La constancia te mueve la isla.',
      '¡{n} días seguidos! Cada día saltas más alto.',
    ],
  },
  'daily-goal': {
    mood: 'party', priority: 5, holdMs: 4600, cooldownMs: 43200000,
    pool: [
      '¡Meta de hoy cumplida! Axi se destapa el sombrero.',
      '¡Cumpliste la meta del día! Mañana seguimos el brinco.',
    ],
  },
}

/** Sustituye marcadores simples del mensaje ({island}, {n}) de forma segura. */
function fillMessage(template: string, vars: Record<string, string | number | boolean> = {}): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : whole)
}

export interface MascotCueOptions {
  now?: number
  day?: number
  vars?: Record<string, string | number | boolean>
}

/**
 * Cue determinista para un evento. Devuelve `null` si el evento no tiene regla
 * (nunca se inventa una animación para un evento desconocido).
 */
export function mascotCueFor(
  event: MascotEvent,
  opts: MascotCueOptions = {},
): MascotCue | null {
  const rule = RULES[event]
  if (!rule) return null
  const day = opts.day ?? dayIndex(opts.now)
  const idx = Math.abs(day) % rule.pool.length
  return {
    mood: rule.mood,
    message: fillMessage(rule.pool[idx], opts.vars),
    holdMs: rule.holdMs,
  }
}

/**
 * Planificador: evita que la mascota se reproduzca sin control.
 * - El enfriamiento de cada evento se respeta SIEMPRE (incluidas las
 *   celebraciones): es lo que impide la repetición constante (§10.2). Las
 *   celebraciones puntuales usan `cooldownMs: 0` justamente por eso.
 * - Sólo un evento con prioridad igual o mayor interrumpe al ánimo vigente.
 * - Sólo hay un ánimo vigente: el más reciente gana.
 */
export class MascotScheduler {
  private lastAt = new Map<MascotEvent, number>()
  private current: MascotCue | null = null
  private currentPriority = -1
  private since = 0

  constructor(private opts: { now?: () => number } = {}) {}

  private now(): number {
    return this.opts.now ? this.opts.now() : Date.now()
  }

  /** Decide si un evento produce ánimo; si no, devuelve el vigente (o null). */
  accept(
    event: MascotEvent,
    opts: MascotCueOptions & { vars?: Record<string, string | number | boolean> } = {},
  ): MascotCue | null {
    const now = opts.now ?? this.now()
    const rule = RULES[event]
    if (!rule) return this.current
    const cooldown = rule.cooldownMs
    const last = this.lastAt.get(event) ?? -Infinity
    // El enfriamiento se aplica a TODOS los eventos por igual, celebraciones
    // incluidas: es lo que impide que la mascota se reproduzca sin parar
    // (§10.2). Las celebraciones puntuales llevan cooldownMs: 0 justo por eso.
    if (now - last < cooldown) return this.current
    this.lastAt.set(event, now)

    // Sólo un evento de prioridad igual o mayor interrumpe el ánimo vigente.
    const canInterrupt = rule.priority >= this.currentPriority
    if (!canInterrupt) return this.current

    const cue = mascotCueFor(event, { ...opts, now })
    if (!cue) return this.current
    // Con movimiento reducido el mensaje sigue siendo útil, pero la animación
    // corporal no debe alargarse (§10.3). `vars` viaja como texto/número, así
    // que se acepta también la forma 'true'/'1'.
    const flag = opts.vars?.__reduced
    const reduced = flag === true || flag === 1 || flag === 'true' || flag === '1'
    this.current = { ...cue, holdMs: reduced ? Math.min(cue.holdMs, 1800) : cue.holdMs }
    this.currentPriority = rule.priority
    this.since = now
    return this.current
  }

  /** Vuelve a idle si el ánimo vigente ya agotó su tiempo. */
  tick(now: number = this.now()): MascotCue | null {
    if (this.current && now - this.since >= this.current.holdMs) {
      this.current = null
      this.currentPriority = -1
    }
    return this.current
  }

  /** Fuerza idle (p. ej. al desmontar o al entrar a la vista inmersiva). */
  reset(): void {
    this.current = null
    this.currentPriority = -1
    this.lastAt.clear()
  }
}

// ── reacción del sprite 2D de Axi junto al nodo actual ──────────────────────

export type AxiReactionKind = 'wave' | 'hop' | 'startle'

/**
 * Desplazamiento vertical (px) y rotación (rad) extra para el sprite de Axi
 * durante una reacción, normalizado a [0,1] de avance. Puro: el mundo 2D sólo
 * evalúa esta función en su ticker.
 */
export function axiReactionOffset(
  progress: number,
  kind: AxiReactionKind,
): { dy: number; rot: number } {
  const p = Math.min(1, Math.max(0, progress))
  const envelope = Math.sin(p * Math.PI) // sube y baja sin escalón
  switch (kind) {
    case 'wave':
      return { dy: -3.5 * envelope, rot: 0.06 * Math.sin(p * Math.PI * 2) }
    case 'hop':
      return { dy: -9 * envelope, rot: 0.05 * Math.sin(p * Math.PI * 2) }
    case 'startle':
      return { dy: -2 * envelope, rot: 0.1 * Math.sin(p * Math.PI * 3) }
  }
}

/** Duración de cada reacción del sprite, en ms (coherente con el HUD). */
export const AXI_REACTION_MS: Record<AxiReactionKind, number> = {
  wave: 900,
  hop: 700,
  startle: 600,
}

/** Reacción del sprite 2D que corresponde a un evento real. */
export function axiReactionFor(event: MascotEvent): AxiReactionKind | null {
  switch (event) {
    case 'island-selected':
    case 'island-entered':
      return 'startle'
    case 'activity-started':
      return 'wave'
    case 'node-completed':
    case 'module-completed':
    case 'daily-goal':
      return 'hop'
    default:
      return null
  }
}