// Fase V (PHASES.md 6.2) — Comparación de resultados del modelo con referencias
// humanas. PHASES.md exige no usar un único indicador como prueba suficiente de
// calidad: el informe expone concordancia, clasificación, error numérico,
// correlación, latencia, coste y tasa de errores de forma conjunta.

import { cohensKappa, krippendorffAlpha, type AgreementResult } from './agreement'
import {
  costStats,
  errorRate,
  groupByReason,
  latencyStats,
  mae,
  pearson,
  precisionRecallF1,
  spearman,
  type ClassificationMetrics,
  type CostStats,
  type LatencyStats,
} from './metrics'
import { RUBRIC, RUBRIC_KEYS, type RubricKey, type RubricScores } from './rubric'
import type { EvaluationOutcome, EvaluationSample } from './service'

export interface CriterionComparison {
  key: RubricKey
  label: string
  n: number
  /** Error absoluto medio sobre la escala 1-5 contra la media humana. */
  mae: number
  pearson: number
  spearman: number
  /** Aprobado/suspendido con umbral 3 en la escala 1-5. */
  classification: ClassificationMetrics
  /** Concordancia entre evaluadores humanos y el modelo (ordinal). */
  alphaOrdinal: AgreementResult
  /** Cohen's kappa del modelo contra la media humana redondeada. */
  kappa: number
}

export interface EvaluationReport {
  samples: number
  valid: number
  invalid: number
  /** Respuestas inválidas o erróneas sobre el total de intentos. */
  errorRate: number
  invalidReasons: Record<string, number>
  latency: LatencyStats
  cost: CostStats
  criteria: CriterionComparison[]
  overallMae: number
}

const PASS_THRESHOLD = 3

function meanOf(values: number[]): number {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : Number.NaN
}

/**Media de los evaluadores humanos por criterio, en la escala 1-5 de la rúbrica. */
function humanAverage(sample: EvaluationSample, keys: readonly RubricKey[]): Partial<Record<RubricKey, number>> {
  const raters = sample.humanRaters && sample.humanRaters.length > 0 ? sample.humanRaters : sample.human ? [sample.human] : []
  const out: Partial<Record<RubricKey, number>> = {}
  for (const key of keys) {
    const values = raters
      .map(r => r[key])
      .filter((v): v is number => typeof v === 'number')
    if (values.length > 0) out[key] = meanOf(values)
  }
  return out
}

/** Lista de puntuaciones humanas por criterio (una por evaluador). */
function humanRaterValues(sample: EvaluationSample, key: RubricKey): number[] {
  const raters = sample.humanRaters && sample.humanRaters.length > 0 ? sample.humanRaters : sample.human ? [sample.human] : []
  return raters.map(r => r[key]).filter((v): v is number => typeof v === 'number')
}

/**
 * Construye el informe agregado. Las muestras sin referencia humana se excluyen
 * de las comparaciones por criterio, pero sí cuentan en latencia, coste y tasa
 * de error: son intentos reales contra el proveedor.
 */
export function buildEvaluationReport(
  samples: EvaluationSample[],
  outcomes: EvaluationOutcome[],
  keys: readonly RubricKey[] = RUBRIC_KEYS,
): EvaluationReport {
  const bySample = new Map(samples.map(s => [s.id, s]))

  const paired = outcomes
    .map(outcome => {
      const sample = bySample.get(outcome.sampleId)
      return sample ? { sample, outcome } : null
    })
    .filter((p): p is { sample: EvaluationSample; outcome: EvaluationOutcome } => p !== null)

  const withHuman = paired.filter(({ sample }) => {
    const avg = humanAverage(sample, keys)
    return Object.keys(avg).length > 0
  })

  const invalidOutcomes = outcomes.filter(o => !o.ok)
  const invalidReasons = groupByReason(
    invalidOutcomes.map(o => ({
      reason: o.invalidReason ?? `error de proveedor: ${o.error ?? 'desconocido'}`,
    })),
  )

  const criteria = keys.map<CriterionComparison>(key => {
      const usable = withHuman.filter(({ sample, outcome }) => {
        const avg = humanAverage(sample, keys)[key]
        return outcome.ok && typeof outcome.rawScores?.[key] === 'number' && typeof avg === 'number'
      })

    const modelRounded = usable.map(({ outcome }) => outcome.rawScores![key])
    const humanMean = usable.map(({ sample }) => humanAverage(sample, keys)[key]!)
    const predicted = modelRounded.map(v => v >= PASS_THRESHOLD)
    const actual = humanMean.map(v => v >= PASS_THRESHOLD)

    const units = paired
      .filter(({ outcome }) => outcome.ok && typeof outcome.rawScores?.[key] === 'number')
      .map(({ sample, outcome }) => {
        const humans = humanRaterValues(sample, key)
        return humans.length > 0 ? [...humans, outcome.rawScores![key]] : [outcome.rawScores![key]]
      })
      .filter(u => u.length >= 2)

    return {
      key,
      label: RUBRIC[key].label,
      n: usable.length,
      mae: mae(modelRounded, humanMean),
      pearson: pearson(modelRounded, humanMean),
      spearman: spearman(modelRounded, humanMean),
      classification: precisionRecallF1(predicted, actual, true),
      alphaOrdinal: krippendorffAlpha(units, 'ordinal'),
      kappa: cohensKappa(modelRounded, humanMean.map(v => Math.round(v))).value,
    }
  })

  const overallMae =
    criteria.length > 0
      ? Math.round((criteria.reduce((sum, c) => sum + c.mae, 0) / criteria.length) * 1000) / 1000
      : 0

  return {
    samples: outcomes.length,
    valid: outcomes.filter(o => o.ok).length,
    invalid: invalidOutcomes.length,
    errorRate: errorRate(invalidOutcomes.length, outcomes.length),
    invalidReasons,
    latency: latencyStats(outcomes.map(o => o.latencyMs)),
    cost: costStats(outcomes.map(o => o.costMxnCents)),
    criteria,
    overallMae,
  }
}