// Fase V (PHASES.md 6.2 y 6.4) — Servicio de evaluación de Axiom.
//
// Responsabilidades que Conserva Axiom (no el proveedor):
//   construir el contexto, aplicar la rúbrica, validar la respuesta,
//   normalizar resultados y registrar evidencia.
//
// El proveedor externo únicamente aporta inferencia. La decisión de actualizar
// el progreso del estudiante sigue perteneciendo al motor pedagógico
// (src/lib/pedagogy, src/lib/algorithms): este servicio no escribe progreso.

import type { ChatCompletionRequest, ChatCompletionResponse } from '@/lib/llm'
import {
  RUBRIC,
  RUBRIC_KEYS,
  buildRubricSystemPrompt,
  normalizeRubricScore,
  parseRubricResponse,
  type RubricKey,
  type RubricScores,
} from './rubric'

export interface EvaluationSample {
  id: string
  /** Contexto de la tarea: enunciado, nivel, restricciones. */
  task: string
  /** Respuesta del estudiante que se evalúa. */
  answer: string
  /** Puntuaciones humanas de referencia 1-5 por criterio. */
  human?: Partial<RubricScores>
  /** Varios evaluadores humanos por muestra, para medir concordancia. */
  humanRaters?: Partial<RubricScores>[]
  metadata?: Record<string, unknown>
}

export interface EvaluationProvider {
  name: string
  model: string
  chat(req: ChatCompletionRequest): Promise<ChatCompletionResponse>
}

export interface EvaluationOutcome {
  sampleId: string
  provider: string
  model: string
  ok: boolean
  rawScores?: RubricScores
  normalizedScores?: Record<RubricKey, number>
  feedback?: string
  /** Motivo de invalidación cuando ok === false. */
  invalidReason?: string
  /** Error de transporte o del proveedor (distinto de respuesta inválida). */
  error?: string
  latencyMs: number
  costMxnCents: number
  promptTokens: number
  completionTokens: number
}

export interface EvaluateOptions {
  temperature?: number
  maxTokens?: number
  keys?: readonly RubricKey[]
  /** Reloj inyectable para probar la latencia sin esperar. */
  now?: () => number
}

const PASS_THRESHOLD = 3

export function buildEvaluationMessages(
  sample: EvaluationSample,
  keys: readonly RubricKey[] = RUBRIC_KEYS,
): ChatCompletionRequest['messages'] {
  return [
    { role: 'system', content: buildRubricSystemPrompt(keys) },
    {
      role: 'user',
      content: [
        'TAREA:',
        sample.task,
        '',
        'RESPUESTA DEL ESTUDIANTE:',
        sample.answer,
      ].join('\n'),
    },
  ]
}

/**
 * Evalúa una muestra con el proveedor indicado y valida su respuesta.
 *
 * No hay reintentos ni reparación: una respuesta inválida se registra como tal
 * para que alimente la "tasa de errores y respuestas inválidas" exigida por
 * PHASES.md 6.2, en lugar de enmascararse con un segundo intento.
 */
export async function evaluateSample(
  sample: EvaluationSample,
  provider: EvaluationProvider,
  options: EvaluateOptions = {},
): Promise<EvaluationOutcome> {
  const keys = options.keys ?? RUBRIC_KEYS
  const now = options.now ?? Date.now
  const startedAt = now()

  const request: ChatCompletionRequest = {
    model: provider.model,
    messages: buildEvaluationMessages(sample, keys),
    // Temperatura baja: el evaluador debe ser estable, no creativo.
    temperature: options.temperature ?? 0.1,
    maxTokens: options.maxTokens ?? 1024,
  }

  let response: ChatCompletionResponse
  try {
    response = await provider.chat(request)
  } catch (error) {
    return {
      sampleId: sample.id,
      provider: provider.name,
      model: provider.model,
      ok: false,
      error: (error as Error).message,
      latencyMs: now() - startedAt,
      costMxnCents: 0,
      promptTokens: 0,
      completionTokens: 0,
    }
  }

  const latencyMs = now() - startedAt
  const base = {
    sampleId: sample.id,
    provider: provider.name,
    model: response.model || provider.model,
    latencyMs,
    costMxnCents: response.costMxnCents,
    promptTokens: response.usage.promptTokens,
    completionTokens: response.usage.completionTokens,
  }

  const content = response.choices?.[0]?.message?.content ?? ''
  const parsed = parseRubricResponse(content)

  if (!parsed.ok) {
    return { ...base, ok: false, invalidReason: parsed.reason }
  }

  const normalizedScores = {} as Record<RubricKey, number>
  for (const key of keys) {
    normalizedScores[key] = normalizeRubricScore(parsed.scores[key], RUBRIC[key].min, RUBRIC[key].max)
  }

  return {
    ...base,
    ok: true,
    rawScores: parsed.scores,
    normalizedScores,
    feedback: parsed.feedback,
  }
}

/** Aprueba una puntuación de rúbrica 1-5 cuando alcanza el umbral mínimo. */
export function isPassing(rawScore: number, threshold: number = PASS_THRESHOLD): boolean {
  return rawScore >= threshold
}