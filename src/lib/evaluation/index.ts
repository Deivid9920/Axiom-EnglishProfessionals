// Fase V (PHASES.md 6.2-6.4) — Servicio de evaluación de Axiom.
//
// Flujo objetivo: Axiom Evaluation Service -> Model Provider Layer -> proveedor.
// Este módulo es la parte que Conserva Axiom (contexto, rúbrica, validación,
// normalización, evidencia). La capa de proveedores vive en `src/lib/llm` y es la
// única abstracción de inferencia del proyecto.
//
// El servicio NO decide cómo se actualiza el progreso del estudiante: esa
// responsabilidad sigue en el motor pedagógico determinista (src/lib/pedagogy,
// src/lib/algorithms) y en las métricas algorítmicas de src/lib/scoring.

export {
  RUBRIC,
  RUBRIC_KEYS,
  COMPETENCE_SCALE,
  buildRubricSystemPrompt,
  normalizeRubricScore,
  parseRubricResponse,
  type RubricCriterion,
  type RubricKey,
  type RubricParseResult,
  type RubricScores,
} from './rubric'

export {
  cohensKappa,
  krippendorffAlpha,
  weightedCohensKappa,
  type AgreementResult,
  type KappaResult,
  type KrippendorffMethod,
} from './agreement'

export {
  costStats,
  errorRate,
  latencyStats,
  mae,
  mean,
  pearson,
  percentile,
  precisionRecallF1,
  spearman,
  type ClassificationMetrics,
  type CostStats,
  type LatencyStats,
} from './metrics'

export {
  buildEvaluationMessages,
  evaluateSample,
  isPassing,
  type EvaluationOutcome,
  type EvaluationProvider,
  type EvaluationSample,
  type EvaluateOptions,
} from './service'

export {
  buildEvaluationReport,
  type CriterionComparison,
  type EvaluationReport,
} from './report'

export {
  ALLOWED_REGIONS,
  checkDataPolicy,
  isRegionAllowed,
  type DataPolicyVerdict,
  type ProviderDataPolicy,
} from './privacy'