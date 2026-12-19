// Fase V (PHASES.md 6.2) — Rúbricas de evaluación y validación determinista.
//
// Axiom conserva la responsabilidad de construir el contexto, aplicar la rúbrica,
// validar la respuesta del proveedor y normalizar el resultado (PHASES.md 6.4).
// El proveedor externo únicamente aporta inferencia: nada de lo que devuelva se
// acepta sin pasar por esta validación.

export const RUBRIC_KEYS = [
  'grammar',
  'vocabulary',
  'coherence',
  'context',
  'taskCompliance',
  'comprehensibility',
  'competenceLevel',
  'feedbackQuality',
] as const

export type RubricKey = (typeof RUBRIC_KEYS)[number]

/** Anclajes 1-5 por criterio. */
export interface RubricCriterion {
  label: string
  description: string
  min: number
  max: number
}

export const RUBRIC: Record<RubricKey, RubricCriterion> = {
  grammar: {
    label: 'Gramática',
    description:
      'Corrección morfológica y sintáctica: concordancia, tiempos verbales, orden de palabras y puntuación.',
    min: 1,
    max: 5,
  },
  vocabulary: {
    label: 'Vocabulario',
    description:
      'Amplitud y precisión léxica, registro adecuado al contexto profesional y ausencia de falsos amigos.',
    min: 1,
    max: 5,
  },
  coherence: {
    label: 'Coherencia',
    description:
      'Progresión lógica de las ideas, conectores y cohesión entre frases y párrafos.',
    min: 1,
    max: 5,
  },
  context: {
    label: 'Contexto',
    description:
      'Adecuación a la situación comunicativa, al interlocutor y al propósito profesional de la tarea.',
    min: 1,
    max: 5,
  },
  taskCompliance: {
    label: 'Cumplimiento de la tarea',
    description:
      'Cumple lo solicitado: formato, extensión, datos requeridos y restricciones explícitas del enunciado.',
    min: 1,
    max: 5,
  },
  comprehensibility: {
    label: 'Comprensibilidad',
    description: 'Un hablante nativo no especializado entiende el mensaje sin releerlo.',
    min: 1,
    max: 5,
  },
  competenceLevel: {
    label: 'Nivel de competencia',
    description:
      'Nivel CEFR inferido del desempeño global (A1, A2, B1, B2, C1, C2), coherente con las demás dimensiones.',
    min: 1,
    max: 5,
  },
  feedbackQuality: {
    label: 'Calidad de la retroalimentación',
    description:
      'La realimentación es específica, accionable, señala el error con su corrección y no desmotiva.',
    min: 1,
    max: 5,
  },
}

/** Escala CEFR asociada a la puntuación 1-5 de `competenceLevel`. */
export const COMPETENCE_SCALE: Record<number, string> = {
  1: 'A1',
  2: 'A2',
  3: 'B1',
  4: 'B2',
  5: 'C1/C2',
}

export type RubricScores = Record<RubricKey, number>

export interface RubricParseSuccess {
  ok: true
  scores: RubricScores
  feedback?: string
  raw: string
}

export interface RubricParseFailure {
  ok: false
  reason: string
  raw: string
}

export type RubricParseResult = RubricParseSuccess | RubricParseFailure

const FEEDBACK_KEY = 'feedback'

function failure(raw: string, reason: string): RubricParseFailure {
  return { ok: false, reason, raw }
}

/**
 * Extrae el objeto JSON de la respuesta. Se acepta un bloque ```json delimitado
 * o el primer objeto JSON equilibrado del texto; cualquier otra forma es inválida.
 */
function extractJsonObject(raw: string): string | null {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced && fenced[1]) {
    const candidate = fenced[1].trim()
    if (candidate.startsWith('{')) return candidate
  }

  const start = raw.indexOf('{')
  if (start < 0) return null

  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < raw.length; i++) {
    const ch = raw[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) return raw.slice(start, i + 1)
    }
  }
  return null
}

/**
 * Valida la respuesta del modelo contra el contrato de la rúbrica.
 *
 * Reglas (deterministas, sin LLM):
 * - Debe contener un único objeto JSON.
 * - Deben estar las ocho claves de la rúbrica.
 * - Cada valor debe ser número entero dentro de [min, max].
 * - No se aceptan claves adicionales salvo `feedback` (texto libre).
 * - No se coercionan cadenas ni se rellenan huecos con valores por defecto.
 */
export function parseRubricResponse(raw: string): RubricParseResult {
  const text = (raw || '').trim()
  if (!text) return failure(text, 'respuesta vacía')

  const jsonText = extractJsonObject(text)
  if (!jsonText) return failure(text, 'no se encontró un objeto JSON en la respuesta')

  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch (error) {
    return failure(text, `JSON inválido: ${(error as Error).message}`)
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return failure(text, 'la respuesta no es un objeto JSON')
  }

  const record = parsed as Record<string, unknown>

  const missing = RUBRIC_KEYS.filter(key => !(key in record))
  if (missing.length > 0) {
    return failure(text, `faltan criterios de la rúbrica: ${missing.join(', ')}`)
  }

  const allowedExtra = new Set<string>([FEEDBACK_KEY])
  const unexpected = Object.keys(record).filter(
    key => !(RUBRIC_KEYS as readonly string[]).includes(key) && !allowedExtra.has(key),
  )
  if (unexpected.length > 0) {
    return failure(text, `claves no contempladas en la rúbrica: ${unexpected.join(', ')}`)
  }

  const scores = {} as RubricScores
  for (const key of RUBRIC_KEYS) {
    const criterion = RUBRIC[key]
    const value = record[key]
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return failure(text, `el criterio ${key} no es un número finito`)
    }
    if (!Number.isInteger(value)) {
      return failure(text, `el criterio ${key} debe ser un entero, recibido ${value}`)
    }
    if (value < criterion.min || value > criterion.max) {
      return failure(
        text,
        `el criterio ${key} (${value}) está fuera del rango ${criterion.min}-${criterion.max}`,
      )
    }
    scores[key] = value
  }

  const feedbackValue = record[FEEDBACK_KEY]
  if (feedbackValue !== undefined && typeof feedbackValue !== 'string') {
    return failure(text, 'el campo feedback debe ser texto')
  }

  return {
    ok: true,
    scores,
    feedback: typeof feedbackValue === 'string' ? feedbackValue : undefined,
    raw: text,
  }
}

/** Normaliza una puntuación de rúbrica a 0-1. */
export function normalizeRubricScore(value: number, min: number, max: number): number {
  if (max === min) return 0
  return Math.round(((value - min) / (max - min)) * 1000) / 1000
}

/** Prompt de sistema que fija el contrato JSON de la rúbrica. */
export function buildRubricSystemPrompt(keys: readonly RubricKey[] = RUBRIC_KEYS): string {
  const criteria = keys
    .map(key => `  - "${key}": entero ${RUBRIC[key].min}-${RUBRIC[key].max}. ${RUBRIC[key].description}`)
    .join('\n')

  return [
    'Eres un evaluador de inglés profesional. Aplica la rúbrica indicada a la respuesta del estudiante.',
    '',
    'Rúbrica (escala 1-5 por criterio):',
    criteria,
    '',
    'Responde EXCLUSIVAMENTE con un objeto JSON con estas claves exactas:',
    keys.map(key => `"${key}"`).join(', '),
    'y, opcionalmente, "feedback" con un texto breve y accionable en español.',
    'No añadas explicaciones fuera del JSON, ni claves adicionales, ni valores no enteros.',
  ].join('\n')
}