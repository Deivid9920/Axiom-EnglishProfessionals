// Fase V (PHASES.md 6.2) — Métricas de comparación contra referencias humanas.
// Todas deterministas y sin dependencias externas.

export interface ClassificationMetrics {
  tp: number
  fp: number
  fn: number
  precision: number
  recall: number
  f1: number
  /** Casos donde la etiqueta positiva no estaba presente en ninguno de los dos. */
  supportTrue: number
  supportPredicted: number
}

/**
 * Precision/Recall/F1 para una etiqueta binaria (por ejemplo "aprobado" vs
 * "suspendido"). `predicted` y `actual` deben estar alineados por unidad.
 */
export function precisionRecallF1(
  predicted: boolean[],
  actual: boolean[],
  positive = true,
): ClassificationMetrics {
  if (predicted.length !== actual.length) {
    throw new Error('precisionRecallF1 requiere vectores de igual longitud')
  }

  let tp = 0
  let fp = 0
  let fn = 0
  for (let i = 0; i < predicted.length; i++) {
    if (predicted[i] === positive && actual[i] === positive) tp++
    else if (predicted[i] === positive && actual[i] !== positive) fp++
    else if (predicted[i] !== positive && actual[i] === positive) fn++
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 0
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0

  return {
    tp,
    fp,
    fn,
    precision: Math.round(precision * 1000) / 1000,
    recall: Math.round(recall * 1000) / 1000,
    f1: Math.round(f1 * 1000) / 1000,
    supportTrue: actual.filter(v => v === positive).length,
    supportPredicted: predicted.filter(v => v === positive).length,
  }
}

/** Error absoluto medio. */
export function mae(predicted: number[], actual: number[]): number {
  if (predicted.length !== actual.length) throw new Error('mae requiere vectores de igual longitud')
  if (predicted.length === 0) return 0
  const total = predicted.reduce((sum, p, i) => sum + Math.abs(p - actual[i]), 0)
  return Math.round((total / predicted.length) * 1000) / 1000
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((a, b) => a + b, 0) / values.length
}

export function pearson(x: number[], y: number[]): number {
  if (x.length !== y.length) throw new Error('pearson requiere vectores de igual longitud')
  const n = x.length
  if (n === 0) return 0

  const mx = mean(x)
  const my = mean(y)
  let num = 0
  let dx = 0
  let dy = 0
  for (let i = 0; i < n; i++) {
    const a = x[i] - mx
    const b = y[i] - my
    num += a * b
    dx += a * a
    dy += b * b
  }

  const denominator = Math.sqrt(dx * dy)
  if (denominator === 0) return 0 // alguna serie es constante: correlación no definida
  return Math.round((num / denominator) * 1000) / 1000
}

function ranks(values: number[]): number[] {
  const order = values
    .map((v, i) => ({ v, i }))
    .sort((a, b) => a.v - b.v || a.i - b.i)

  const result = new Array<number>(values.length)
  let position = 0
  while (position < order.length) {
    let end = position
    while (end + 1 < order.length && order[end + 1].v === order[position].v) end++
    const averageRank = (position + end) / 2 + 1
    for (let k = position; k <= end; k++) result[order[k].i] = averageRank
    position = end + 1
  }
  return result
}

/** Spearman: correlación de Pearson sobre rangos, con manejo de empates. */
export function spearman(x: number[], y: number[]): number {
  if (x.length !== y.length) throw new Error('spearman requiere vectores de igual longitud')
  return pearson(ranks(x), ranks(y))
}

/**
 * Percentil por interpolación lineal (método de numpy/R tipo 7).
 * `p` en porcentaje (0-100).
 */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  if (sorted.length === 1) return Math.round(sorted[0] * 1000) / 1000

  const position = (p / 100) * (sorted.length - 1)
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  if (lower === upper) return Math.round(sorted[lower] * 1000) / 1000

  const fraction = position - lower
  const value = sorted[lower] + (sorted[upper] - sorted[lower]) * fraction
  return Math.round(value * 1000) / 1000
}

export interface LatencyStats {
  count: number
  p50: number
  p95: number
  min: number
  max: number
  mean: number
}

export function latencyStats(latenciesMs: number[]): LatencyStats {
  if (latenciesMs.length === 0) {
    return { count: 0, p50: 0, p95: 0, min: 0, max: 0, mean: 0 }
  }
  return {
    count: latenciesMs.length,
    p50: percentile(latenciesMs, 50),
    p95: percentile(latenciesMs, 95),
    min: Math.round(Math.min(...latenciesMs) * 1000) / 1000,
    max: Math.round(Math.max(...latenciesMs) * 1000) / 1000,
    mean: Math.round(mean(latenciesMs) * 1000) / 1000,
  }
}

export interface CostStats {
  count: number
  totalMxnCents: number
  meanMxnCents: number
  p50MxnCents: number
  p95MxnCents: number
}

export function costStats(costsMxnCents: number[]): CostStats {
  if (costsMxnCents.length === 0) {
    return { count: 0, totalMxnCents: 0, meanMxnCents: 0, p50MxnCents: 0, p95MxnCents: 0 }
  }
  const total = costsMxnCents.reduce((a, b) => a + b, 0)
  return {
    count: costsMxnCents.length,
    totalMxnCents: Math.round(total),
    meanMxnCents: Math.round(total / costsMxnCents.length),
    p50MxnCents: Math.round(percentile(costsMxnCents, 50)),
    p95MxnCents: Math.round(percentile(costsMxnCents, 95)),
  }
}

/**
 * Tasa de errores: proporción de respuestas inválidas (no parseables) sobre el
 * total de intentos, más el desglose por motivo cuando se facilita.
 */
export function errorRate(invalidCount: number, totalCount: number): number {
  if (totalCount === 0) return 0
  return Math.round((invalidCount / totalCount) * 1000) / 1000
}

export function groupByReason<A extends { reason: string }>(items: readonly A[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const item of items) out[item.reason] = (out[item.reason] || 0) + 1
  return out
}