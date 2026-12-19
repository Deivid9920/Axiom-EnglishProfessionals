// Fase V (PHASES.md 6.2) — Coeficientes de concordancia entre evaluadores.
//
// Implementación de referencia, verificada contra el ejemplo canónico de
// Krippendorff's alpha (Wikipedia, "A computational example", 3 codificadores x 15
// unidades): alfa nominal = 0.691, alfa interval = 0.811.
//
// Fórmulas seguida:
//   alpha = 1 - Do/De
//   Do = (n-1) * sum(o_ck * delta^2(c,k))          (sobre pares c<k)
//   De = sum(n_c * n_k * delta^2(c,k))             (sobre pares c<k)
// donde n = número total de valores apareables (sumatorio de m_u) y n_c son las
// frecuencias marginales de la matriz de coincidencias.

export type KrippendorffMethod = 'nominal' | 'ordinal' | 'interval' | 'ratio'

export interface AgreementResult {
  value: number
  /** Número de unidades con al menos dos valores apareables. */
  units: number
  /** Número total de valores apareables. */
  pairableValues: number
  /** Categorías distintas observadas. */
  categories: number
  /** true cuando hay una sola categoría: el valor 1 no significa concordancia real. */
  degenerate: boolean
  reason?: string
}

interface CoincidenceMatrix {
  /** Matriz cuadrada de conteos de coincidencia. */
  o: number[][]
  /** Frecuencias marginales por categoría. */
  marginal: number[]
  /** Total de valores apareables. */
  total: number
  pairableUnits: number
  categories: number
}

/**
 * Construye la matriz de coincidencias.
 *
 * Para cada unidad u con m_u valores, cada par ordenado (c,k) con c != k aporta
 * 1/(m_u - 1) a o_ck, y cada par (c,c) aporta 1 a o_cc. Así sum(o) = sum(m_u).
 */
function buildCoincidenceMatrix(units: number[][]): CoincidenceMatrix {
  const values = new Set<number>()
  for (const unit of units) for (const v of unit) values.add(v)
  const sorted = [...values].sort((a, b) => a - b)
  const indexOf = new Map<number, number>(sorted.map((v, i) => [v, i]))
  const v = sorted.length

  const o = Array.from({ length: v }, () => new Array<number>(v).fill(0))
  const marginal = new Array<number>(v).fill(0)
  let total = 0
  let pairableUnits = 0

  for (const unit of units) {
    const m = unit.length
    if (m < 2) continue // datos no apareables: no aportan información
    pairableUnits++
    total += m

    for (let i = 0; i < m; i++) {
      const ci = indexOf.get(unit[i])!
      marginal[ci] += 1
      for (let j = i + 1; j < m; j++) {
        const kj = indexOf.get(unit[j])!
        if (ci === kj) {
          o[ci][ci] += 1 / (m - 1)
        } else {
          o[ci][kj] += 1 / (m - 1)
          o[kj][ci] += 1 / (m - 1)
        }
      }
    }
  }

  return { o, marginal, total, pairableUnits, categories: v }
}

function deltaSquared(
  method: KrippendorffMethod,
  c: number,
  k: number,
  marginal: number[],
  values: number[],
): number {
  if (c === k) return 0
  switch (method) {
    case 'nominal':
      return 1
    case 'interval':
    case 'ratio': {
      const diff = values[c] - values[k]
      return method === 'interval' ? diff * diff : (diff * diff) / Math.pow(values[c] + values[k], 2)
    }
    case 'ordinal': {
      // delta_ordinal = (sum_{g=c..k} n_g - (n_c + n_k)/2)^2
      let inner = (marginal[c] + marginal[k]) / 2
      for (let g = c + 1; g < k; g++) inner += marginal[g]
      for (let g = k + 1; g < c; g++) inner += marginal[g]
      return inner * inner
    }
  }
}

/**
 * Krippendorff's alpha. Acepta datos incompletos (unidades con distinto número de
 * evaluadores). Devuelve 1 con `degenerate: true` cuando sólo hay una categoría,
 * para que ese valor no se interprete como concordancia real.
 */
export function krippendorffAlpha(units: number[][], method: KrippendorffMethod = 'nominal'): AgreementResult {
  if (units.length === 0) {
    return { value: 0, units: 0, pairableValues: 0, categories: 0, degenerate: true, reason: 'sin datos' }
  }

  const cm = buildCoincidenceMatrix(units)

  if (cm.pairableUnits === 0 || cm.total < 2) {
    return {
      value: 0,
      units: units.length,
      pairableValues: cm.total,
      categories: cm.categories,
      degenerate: true,
      reason: 'ninguna unidad tiene dos o más valores apareables',
    }
  }

  if (cm.categories < 2) {
    return {
      value: 1,
      units: cm.pairableUnits,
      pairableValues: cm.total,
      categories: cm.categories,
      degenerate: true,
      reason: 'una sola categoría observada: alpha no es interpretable',
    }
  }

  const values = [...new Set(units.flat())].sort((a, b) => a - b)

  let observed = 0
  let expected = 0
  for (let c = 0; c < cm.categories; c++) {
    for (let k = c + 1; k < cm.categories; k++) {
      const d = deltaSquared(method, c, k, cm.marginal, values)
      observed += cm.o[c][k] * d
      expected += cm.marginal[c] * cm.marginal[k] * d
    }
  }

  if (expected === 0) {
    return {
      value: 1,
      units: cm.pairableUnits,
      pairableValues: cm.total,
      categories: cm.categories,
      degenerate: true,
      reason: 'desacuerdo esperado nulo: alpha no es interpretable',
    }
  }

  const value = 1 - ((cm.total - 1) * observed) / expected
  return {
    value: Math.round(value * 1000) / 1000,
    units: cm.pairableUnits,
    pairableValues: cm.total,
    categories: cm.categories,
    degenerate: false,
  }
}

export interface KappaResult {
  value: number
  observedAgreement: number
  expectedAgreement: number
  pairs: number
  /** true cuando se aplicaron pesos lineales a las categorías. */
  weighted?: boolean
  reason?: string
}

/** Cohen's kappa (sin ponderar) entre dos evaluadores alineados por unidad. */
export function cohensKappa(a: number[], b: number[]): KappaResult {
  if (a.length !== b.length) throw new Error('cohensKappa requiere dos vectores de igual longitud')
  const n = a.length
  if (n === 0) return { value: 0, observedAgreement: 0, expectedAgreement: 0, pairs: 0 }

  const categories = [...new Set([...a, ...b])].sort((x, y) => x - y)
  const countsA = new Map<number, number>()
  const countsB = new Map<number, number>()
  let observed = 0
  for (let i = 0; i < n; i++) {
    if (a[i] === b[i]) observed++
    countsA.set(a[i], (countsA.get(a[i]) || 0) + 1)
    countsB.set(b[i], (countsB.get(b[i]) || 0) + 1)
  }

  const pObserved = observed / n
  let pExpected = 0
  for (const c of categories) {
    pExpected += ((countsA.get(c) || 0) / n) * ((countsB.get(c) || 0) / n)
  }

  const denominator = 1 - pExpected
  if (denominator === 0) {
    return {
      value: 0,
      observedAgreement: Math.round(pObserved * 1000) / 1000,
      expectedAgreement: Math.round(pExpected * 1000) / 1000,
      pairs: n,
      reason: 'acuerdo esperado perfecto: kappa no está definido',
    }
  }

  const value = (pObserved - pExpected) / denominator
  return {
    value: Math.round(value * 1000) / 1000,
    observedAgreement: Math.round(pObserved * 1000) / 1000,
    expectedAgreement: Math.round(pExpected * 1000) / 1000,
    pairs: n,
  }
}

/**
 * Cohen's kappa ponderado con pesos lineales: el desacuerdo entre categorías a
 * distancia d (en pasos de la escala) pesa d/(k-1).
 */
export function weightedCohensKappa(a: number[], b: number[]): KappaResult {
  if (a.length !== b.length) throw new Error('weightedCohensKappa requiere dos vectores de igual longitud')
  const n = a.length
  if (n === 0) return { value: 0, observedAgreement: 0, expectedAgreement: 0, pairs: 0 }

  const categories = [...new Set([...a, ...b])].sort((x, y) => x - y)
  const index = new Map<number, number>(categories.map((c, i) => [c, i]))
  const k = categories.length
  const weight = (x: number, y: number) =>
    k === 1 ? 0 : Math.abs(index.get(x)! - index.get(y)!) / (k - 1)

  let observedWeighted = 0
  for (let i = 0; i < n; i++) observedWeighted += weight(a[i], b[i])

  const marginA = new Array<number>(k).fill(0)
  const marginB = new Array<number>(k).fill(0)
  for (let i = 0; i < n; i++) {
    marginA[index.get(a[i])!]++
    marginB[index.get(b[i])!]++
  }

  let expectedWeighted = 0
  for (let c = 0; c < k; c++) {
    for (let d = 0; d < k; d++) {
      expectedWeighted += (marginA[c] / n) * (marginB[d] / n) * weight(categories[c], categories[d])
    }
  }

  // expectedWeighted ya es una esperanza sobre proporciones (sum p_A(c)*p_B(d) = 1):
  // no se divide de nuevo por n.
  const observedMean = 1 - observedWeighted / n
  const expectedMean = 1 - expectedWeighted
  const denominator = 1 - expectedMean
    if (denominator === 0) {
      return {
        value: 0,
        observedAgreement: Math.round(observedMean * 1000) / 1000,
        expectedAgreement: Math.round(expectedMean * 1000) / 1000,
        pairs: n,
        weighted: true,
        reason: 'acuerdo esperado perfecto: kappa no está definido',
      }
    }

    const value = (observedMean - expectedMean) / denominator

  return {
    value: Math.round(value * 1000) / 1000,
    observedAgreement: Math.round(observedMean * 1000) / 1000,
    expectedAgreement: Math.round(expectedMean * 1000) / 1000,
    pairs: n,
      weighted: true,
  }
}