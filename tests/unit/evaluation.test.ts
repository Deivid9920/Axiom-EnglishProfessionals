// Fase V (PHASES.md 6.2) — Pruebas del servicio de evaluación.
//
// Incluye validación contra el ejemplo canónico de Krippendorff's alpha
// (Wikipedia, "A computational example"): 3 codificadores x 15 unidades,
// alfa nominal = 0.691 y alfa interval = 0.811. Verifica además que una
// respuesta inválida del modelo se rechace en lugar de repararse.
import { describe, test, expect } from 'vitest'
import {
  buildEvaluationReport,
  buildRubricSystemPrompt,
  checkDataPolicy,
  cohensKappa,
  evaluateSample,
  krippendorffAlpha,
  latencyStats,
  mae,
  parseRubricResponse,
  pearson,
  percentile,
  precisionRecallF1,
  spearman,
  weightedCohensKappa,
  type EvaluationOutcome,
  type EvaluationSample,
} from '@/lib/evaluation'
import type { ChatCompletionResponse } from '@/lib/llm'

/** Ejemplo canónico de Krippendorff (3 codificadores x 15 unidades). */
const CANONICAL_UNITS: number[][] = [
  [3], // u1: un solo valor, no apareable
  [], // u2: sin valores
  [2, 2],
  [1, 1],
  [3, 3],
  [3, 3, 4],
  [4, 4, 4],
  [1, 3],
  [2, 2],
  [1, 1],
  [1, 1],
  [3, 3],
  [3, 3],
  [], // u14: sin valores
  [3, 4],
]

function stubProvider(content: string, name = 'nvidia-nim', model = 'nvidia/nemotron-3.5-lightning-30b-a3b') {
  let calls = 0
  return {
    name,
    model,
    chat: async () => {
      calls++
      return {
        id: 'stub-1',
        model,
        choices: [{ index: 0, message: { role: 'assistant' as const, content }, finishReason: 'stop' as const }],
        usage: { promptTokens: 100, completionTokens: 50, totalTokens: 150 },
        costMxnCents: 12,
      } satisfies ChatCompletionResponse
    },
    get calls() {
      return calls
    },
  }
}

const VALID_JSON = JSON.stringify({
  grammar: 4,
  vocabulary: 3,
  coherence: 4,
  context: 5,
  taskCompliance: 4,
  comprehensibility: 4,
  competenceLevel: 4,
  feedbackQuality: 3,
  feedback: 'Cuida el uso de artículos.',
})

const SAMPLE: EvaluationSample = {
  id: 's1',
  task: 'Redacta un correo de seguimiento tras una reunión con un cliente (120 palabras).',
  answer: 'Dear Mr. Lopez,\n\nI am writing to follow up on our meeting yesterday...',
  human: {
    grammar: 4,
    vocabulary: 3,
    coherence: 4,
    context: 5,
    taskCompliance: 4,
    comprehensibility: 4,
    competenceLevel: 4,
    feedbackQuality: 3,
  },
}

describe('Krippendorff alpha — validación contra el ejemplo canónico', () => {
  test('nominal = 0.691 (valor publicado)', () => {
    const result = krippendorffAlpha(CANONICAL_UNITS, 'nominal')
    expect(result.units).toBe(12)
    expect(result.pairableValues).toBe(26)
    expect(result.value).toBeCloseTo(0.691, 2)
    expect(result.degenerate).toBe(false)
  })

  test('interval = 0.811 (valor publicado)', () => {
    const result = krippendorffAlpha(CANONICAL_UNITS, 'interval')
    expect(result.value).toBeCloseTo(0.811, 2)
  })

  test('una sola categoría se marca degenerada en lugar de falsear concordancia', () => {
    const result = krippendorffAlpha([[1], [1, 1], [1]], 'nominal')
    expect(result.degenerate).toBe(true)
    expect(result.reason).toContain('una sola categoría')
  })

  test('concordancia perfecta con varias categorías da 1', () => {
    const units = [[1, 1, 1], [2, 2], [3, 3, 3]]
    expect(krippendorffAlpha(units, 'nominal').value).toBe(1)
  })

  test('sin unidades apareables devuelve 0 y lo explica', () => {
    const result = krippendorffAlpha([[1], [2]], 'nominal')
    expect(result.value).toBe(0)
    expect(result.reason).toContain('apareables')
  })
})

describe("Cohen's kappa", () => {
  test('una unidad en desacuerdo: alpha 0 y kappa 0, no -1', () => {
    // Con una sola unidad los marginales son disjuntos (p_e = 0), así que tanto
    // alpha como kappa valen 0. kappa solo sería -1 con marginales solapados.
    expect(krippendorffAlpha([[1, 2]], 'nominal').value).toBe(0)

    const kappa = cohensKappa([1], [2])
    expect(kappa.observedAgreement).toBe(0)
    expect(kappa.expectedAgreement).toBe(0)
    expect(kappa.value).toBe(0)
  })

  test('kappa sí es negativo cuando los marginales se solapan y no hay acuerdo', () => {
    // Ambos evaluadores reparten por igual entre 1 y 2, pero nunca coinciden.
    const a = [1, 1, 2, 2]
    const b = [2, 2, 1, 1]
    const kappa = cohensKappa(a, b)
    expect(kappa.observedAgreement).toBe(0)
    expect(kappa.expectedAgreement).toBeCloseTo(0.5, 3)
    expect(kappa.value).toBeCloseTo(-1, 3)
  })

  test('acuerdo perfecto da kappa 1', () => {
    const a = [1, 2, 3, 4]
    const b = [1, 2, 3, 4]
    expect(cohensKappa(a, b).value).toBe(1)
  })

  test('kappa ponderado penaliza menos las diferencias vecinas', () => {
    const a = [1, 2, 1, 2]
    const b = [2, 3, 1, 2]
    expect(weightedCohensKappa(a, b).value).toBeGreaterThan(cohensKappa(a, b).value)
  })

  test('exige vectores de igual longitud', () => {
    expect(() => cohensKappa([1, 2], [1])).toThrow()
  })
})

describe('Métricas numéricas', () => {
  test('MAE, Pearson y Spearman', () => {
    expect(mae([4, 3, 5], [3, 3, 5])).toBeCloseTo(0.333, 2)
    expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])).toBe(1)
    expect(spearman([1, 2, 3, 4], [4, 3, 2, 1])).toBe(-1)
  })

  test('percentil por interpolación', () => {
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5)
    expect(percentile([10, 20, 30], 95)).toBeCloseTo(29, 1)
  })

  test('latencia p50 y p95', () => {
    const stats = latencyStats([100, 200, 300, 400, 1000])
    expect(stats.count).toBe(5)
    expect(stats.p50).toBe(300)
    expect(stats.p95).toBe(880)
  })

  test('precisión/recall/F1 con etiqueta positiva aprobado', () => {
    const predicted = [true, true, false, false]
    const actual = [true, false, false, false]
    const m = precisionRecallF1(predicted, actual, true)
    expect(m.tp).toBe(1)
    expect(m.fp).toBe(1)
    expect(m.fn).toBe(0)
    expect(m.precision).toBeCloseTo(0.5, 3)
    expect(m.recall).toBe(1)
    expect(m.f1).toBeCloseTo(0.667, 2)
  })
})

describe('Validación de la respuesta del evaluador', () => {
  test('acepta JSON válido con las ocho claves', () => {
    const result = parseRubricResponse(VALID_JSON)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.scores.grammar).toBe(4)
      expect(result.scores.competenceLevel).toBe(4)
      expect(result.feedback).toContain('artículos')
    }
  })

  test('acepta el JSON dentro de un bloque ```json', () => {
    const result = parseRubricResponse('```json\n' + VALID_JSON + '\n```')
    expect(result.ok).toBe(true)
  })

  test('rechaza puntuación fuera de rango', () => {
    const bad = JSON.stringify({ ...JSON.parse(VALID_JSON), grammar: 9 })
    const result = parseRubricResponse(bad)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toContain('fuera del rango')
  })

  test('rechaza valor no entero', () => {
    const bad = JSON.stringify({ ...JSON.parse(VALID_JSON), vocabulary: 3.5 })
    const result = parseRubricResponse(bad)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toContain('entero')
  })

  test('rechaza clave inexistente en la rúbrica', () => {
    const bad = JSON.stringify({ ...JSON.parse(VALID_JSON), tone: 5 })
    const result = parseRubricResponse(bad)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toContain('no contempladas')
  })

  test('rechaza respuesta sin JSON', () => {
    const result = parseRubricResponse('La respuesta es buena, un 4.')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toContain('no se encontró un objeto JSON')
  })

  test('rechaza respuesta vacía', () => {
    expect(parseRubricResponse('').ok).toBe(false)
  })

  test('el prompt del sistema declara las ocho claves exactas', () => {
    const prompt = buildRubricSystemPrompt()
    for (const key of ['grammar', 'vocabulary', 'coherence', 'context', 'taskCompliance', 'comprehensibility', 'competenceLevel', 'feedbackQuality']) {
      expect(prompt).toContain(`"${key}"`)
    }
  })
})

describe('Servicio de evaluación', () => {
  test('una respuesta válida produce puntuaciones normalizadas 0-1', async () => {
    const provider = stubProvider(VALID_JSON)
    const outcome = await evaluateSample(SAMPLE, provider)

    expect(outcome.ok).toBe(true)
    expect(outcome.rawScores?.grammar).toBe(4)
    // (4 - 1) / (5 - 1) = 0.75
    expect(outcome.normalizedScores?.grammar).toBe(0.75)
    expect(provider.calls).toBe(1)
  })

  test('una respuesta inválida se registra como inválida, sin reintentos ni reparación', async () => {
    const provider = stubProvider('no puedo evaluar esto')
    const outcome = await evaluateSample(SAMPLE, provider)

    expect(outcome.ok).toBe(false)
    expect(outcome.invalidReason).toBeTruthy()
    expect(provider.calls).toBe(1)
    expect(outcome.rawScores).toBeUndefined()
  })

  test('un fallo del proveedor se distingue de una respuesta inválida', async () => {
    const provider = {
      name: 'nvidia-nim',
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      chat: async () => {
        throw new Error('NVIDIA NIM API 503: sin capacidad')
      },
    }
    const outcome = await evaluateSample(SAMPLE, provider)

    expect(outcome.ok).toBe(false)
    expect(outcome.error).toContain('503')
    expect(outcome.invalidReason).toBeUndefined()
  })

  test('la latencia se mide con el reloj inyectado', async () => {
    let t = 1000
    const provider = stubProvider(VALID_JSON)
    const outcome = await evaluateSample(SAMPLE, provider, { now: () => t += 250 })

    expect(outcome.latencyMs).toBe(250)
  })
})

describe('Informe comparado con referencias humanas', () => {
  const samples: EvaluationSample[] = [
    SAMPLE,
    {
      ...SAMPLE,
      id: 's2',
      human: { ...SAMPLE.human, grammar: 2, competenceLevel: 2 },
    },
    { ...SAMPLE, id: 's3', human: undefined },
  ]

  const outcomes: EvaluationOutcome[] = [
    {
      sampleId: 's1',
      provider: 'nvidia-nim',
      model: 'm',
      ok: true,
      rawScores: {
        grammar: 4,
        vocabulary: 3,
        coherence: 4,
        context: 5,
        taskCompliance: 4,
        comprehensibility: 4,
        competenceLevel: 4,
        feedbackQuality: 3,
      },
      latencyMs: 100,
      costMxnCents: 12,
      promptTokens: 100,
      completionTokens: 50,
    },
    {
      sampleId: 's2',
      provider: 'nvidia-nim',
      model: 'm',
      ok: true,
      rawScores: {
        grammar: 3,
        vocabulary: 3,
        coherence: 4,
        context: 5,
        taskCompliance: 4,
        comprehensibility: 4,
        competenceLevel: 3,
        feedbackQuality: 3,
      },
      latencyMs: 300,
      costMxnCents: 18,
      promptTokens: 100,
      completionTokens: 50,
    },
    {
      sampleId: 's3',
      provider: 'nvidia-nim',
      model: 'm',
      ok: false,
      invalidReason: 'faltan criterios de la rúbrica: grammar',
      latencyMs: 50,
      costMxnCents: 0,
      promptTokens: 0,
      completionTokens: 0,
    },
  ]

  test('expone todos los indicadores exigidos, no uno solo', () => {
    const report = buildEvaluationReport(samples, outcomes)

    expect(report.samples).toBe(3)
    expect(report.valid).toBe(2)
    expect(report.invalid).toBe(1)
    expect(report.errorRate).toBeCloseTo(0.333, 2)
    expect(report.invalidReasons).toHaveProperty('faltan criterios de la rúbrica: grammar')

    // Latencia p50/p95 y coste.
    expect(report.latency.p50).toBe(100)
    expect(report.latency.p95).toBe(280)
    expect(report.cost.totalMxnCents).toBe(30)

    // Por criterio: MAE, correlación, clasificación y concordancia.
    const grammar = report.criteria.find(c => c.key === 'grammar')!
    expect(grammar.n).toBe(2)
    expect(grammar.mae).toBeCloseTo(0.5, 2)
    expect(grammar.classification.tp).toBeGreaterThanOrEqual(0)
    expect(grammar.alphaOrdinal.categories).toBeGreaterThan(0)
    expect(typeof grammar.kappa).toBe('number')

    expect(report.criteria).toHaveLength(8)
  })

  test('múltiples evaluadores humanos alimentan la concordancia', () => {
    const multi: EvaluationSample[] = [
      {
        ...SAMPLE,
        humanRaters: [
          { grammar: 4 },
          { grammar: 5 },
          { grammar: 4 },
        ],
      },
    ]
    const out: EvaluationOutcome[] = [
      {
        ...outcomes[0],
        sampleId: 's1',
        rawScores: { ...outcomes[0].rawScores!, grammar: 4 },
      },
    ]

    const report = buildEvaluationReport(multi, out)
    const grammar = report.criteria.find(c => c.key === 'grammar')!
    // media humana = (4+5+4)/3 = 4.333 -> redondeo 4
    expect(grammar.n).toBe(1)
    expect(grammar.mae).toBeCloseTo(0.333, 2)
    expect(grammar.alphaOrdinal.units).toBe(1)
    expect(grammar.alphaOrdinal.pairableValues).toBe(4)
  })
})

describe('Compuerta de privacidad (PHASES.md 6.3)', () => {
  const base = {
    name: 'openrouter',
    storesContent: false,
    trainsOnPrompts: false,
    region: 'us',
    policyReviewed: true,
    studentDataApproved: true,
  }

  test('permite el envío cuando todo está aprobado y verificado', () => {
    expect(checkDataPolicy(base).allowed).toBe(true)
  })

  test('bloquea sin atestación de política revisada', () => {
    const verdict = checkDataPolicy({ ...base, policyReviewed: false })
    expect(verdict.allowed).toBe(false)
    expect(verdict.reasons.join(' ')).toContain('revisada')
  })

  test('bloquea sin autorización para datos de estudiantes', () => {
    const verdict = checkDataPolicy({ ...base, studentDataApproved: false })
    expect(verdict.allowed).toBe(false)
    expect(verdict.reasons.join(' ')).toContain('autorización')
  })

  test('bloquea si el proveedor entrena con los prompts', () => {
    const verdict = checkDataPolicy({ ...base, trainsOnPrompts: true })
    expect(verdict.allowed).toBe(false)
    expect(verdict.reasons.join(' ')).toContain('entrenamiento')
  })

  test('bloquea si el proveedor almacena el contenido', () => {
    const verdict = checkDataPolicy({ ...base, storesContent: true })
    expect(verdict.allowed).toBe(false)
    expect(verdict.reasons.join(' ')).toContain('almacena')
  })
})