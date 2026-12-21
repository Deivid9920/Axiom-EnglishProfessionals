// Fase V (PHASES.md 6.3) — Compuerta de privacidad antes de enviar datos reales
// de estudiantes a un proveedor externo.
//
// PHASES.md 6.3: "No envíes datos personales o documentos privados a proveedores
// externos sin una evaluación de privacidad y autorización apropiada."
// Esta compuerta falla cerrada: sin atestación explícita y sin condiciones
// verificadas, el envío de datos de estudiantes se bloquea.

export interface ProviderDataPolicy {
  /** Identificador del proveedor (sólo para el mensaje de bloqueo). */
  name: string
  /** El proveedor conserva prompts o respuestas más allá del procesamiento. */
  storesContent: boolean
  /** El proveedor puede usar prompts para entrenar modelos. */
  trainsOnPrompts: boolean
  /** Región declarada de procesamiento. */
  region: string
  /**
   * Atestación explícita de que la política de retención, el uso para
   * entrenamiento, el proveedor efectivo y la ubicación de datos fueron
   * revisados para ESTA ruta efectiva (modelo + proveedor concreto).
   */
  policyReviewed: boolean
  /** Autorización del responsable del tratamiento para enviar datos de estudiantes. */
  studentDataApproved: boolean
}

export interface DataPolicyVerdict {
  allowed: boolean
  reasons: string[]
}

export function checkDataPolicy(policy: ProviderDataPolicy): DataPolicyVerdict {
  const reasons: string[] = []

  if (!policy.policyReviewed) {
    reasons.push(
      `la política de retención/entrenamiento/ubicación de ${policy.name} no está marcada como revisada`,
    )
  }
  if (!policy.studentDataApproved) {
    reasons.push('falta la autorización explícita para enviar datos de estudiantes')
  }
  if (policy.storesContent) {
    reasons.push(`${policy.name} almacena el contenido de las solicitudes`)
  }
  if (policy.trainsOnPrompts) {
    reasons.push(`${policy.name} puede usar los prompts para entrenamiento`)
  }

  return { allowed: reasons.length === 0, reasons }
}

/** Regiones aceptadas para datos de estudiantes (política interna). */
export const ALLOWED_REGIONS = ['eu', 'us', 'mx', 'global-zdr'] as const

export function isRegionAllowed(region: string): boolean {
  return (ALLOWED_REGIONS as readonly string[]).includes(region)
}