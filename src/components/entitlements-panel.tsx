// Estado comercial efectivo del usuario.
//
// Los datos provienen de `GET /api/memberships`, que es la fuente unica de
// entitlements. Este componente no recalcula nada: mostrar una autorizacion
// distinta a la del backend seria una segunda fuente de verdad y un riesgo de
// seguridad. La interfaz solo representa lo que el backend autoriza.

'use client'

import { useEffect, useState } from 'react'

interface EntitlementsResponse {
  entitlements: {
    planCode: string
    source: 'plan' | 'institution' | 'free'
    curriculumLevels: string[]
    b2Commercial: boolean
    b2ContentAvailable: boolean
  }
  curriculum: {
    included: string[]
    accessible: string[]
    b2: { contracted: boolean; contentAvailable: boolean }
  }
}

const ETIQUETA_ORIGEN: Record<string, string> = {
  free: 'Acceso gratuito',
  plan: 'Plan individual',
  institution: 'Institucional / Enterprise',
}

const NOMBRE_NIVEL: Record<string, string> = {
  A1: 'A1 — Inglés profesional básico',
  A2: 'A2 — Inglés profesional elemental',
  B1: 'B1 — Inglés profesional intermedio',
  B2: 'B2 — Inglés profesional avanzado',
  C1: 'C1 — Inglés profesional superior',
}

export default function EntitlementsPanel() {
  const [data, setData] = useState<EntitlementsResponse | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let vigente = true
    fetch('/api/memberships')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: EntitlementsResponse) => { if (vigente) setData(d) })
      .catch(() => { if (vigente) setError(true) })
    return () => { vigente = false }
  }, [])

  if (error) {
    return (
      <div className="rounded-xl border border-[var(--color-border)] bg-white p-4 text-sm text-[var(--color-muted-navy)]">
        No se pudo cargar tu estado de acceso. Vuelve a intentarlo en unos momentos.
      </div>
    )
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-[var(--color-border)] bg-white p-4 text-sm text-[var(--color-muted-navy)]">
        Cargando tu acceso…
      </div>
    )
  }

  const { entitlements, curriculum } = data
  // Derecho comercial y disponibilidad real son condiciones distintas (7.3):
  // B2 contratado no se anuncia como contenido disponible.
  const contratadoSinContenido = curriculum.b2.contracted && !curriculum.b2.contentAvailable

  return (
    <section className="rounded-2xl border border-[var(--color-border)] bg-white p-5">
      <h3 className="text-sm font-extrabold uppercase tracking-[0.12em] text-[var(--color-muted-navy)]">
        Tu acceso actual
      </h3>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-[var(--color-accent)] px-3 py-1 text-xs font-bold text-white">
          {ETIQUETA_ORIGEN[entitlements.source] ?? entitlements.source}
        </span>
        <span className="text-xs text-[var(--color-muted-navy)]">
          Niveles disponibles: {curriculum.accessible.length}
        </span>
        {entitlements.source === 'institution' && (
          <span className="rounded-full bg-[var(--color-muted-navy)] px-3 py-1 text-xs font-bold text-white">
            Administración institucional
          </span>
        )}
      </div>

      <ul className="mt-4 space-y-1.5 text-sm">
        {curriculum.accessible.map((nivel) => (
          <li key={nivel} className="flex items-center gap-2">
            <span className="text-[var(--color-accent)]" aria-hidden="true">✓</span>
            <span>{NOMBRE_NIVEL[nivel] ?? nivel}</span>
          </li>
        ))}
      </ul>

      {contratadoSinContenido && (
        <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          Tu contrato incluye B2. El contenido aún no está publicado, por lo que el
          acceso se habilitará en cuanto esté disponible oficialmente.
        </p>
      )}
    </section>
  )
}
