// Sección de licencias y solicitudes del panel de coordinación.
//
// Fases 5 y 10: muestra plazas contratadas, licencias asignadas y solicitudes
// de incorporación, y permite aprobar o rechazar. Toda decisión se ejecuta
// en el backend; la sección solo presenta el estado que devuelven las rutas
// de `/api/coordinator/licenses`.

'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { MS, Loader2 } from '@/components/icons'

interface LicenseRow {
  id: string
  studentId: string | null
  status: 'available' | 'assigned' | 'suspended' | 'released' | 'expired'
  currentGroupId: string | null
}

interface PendingRequest {
  id: string
  studentId: string
  status: string
  requestedAt: string
  student: { id: string; email: string; name: string | null }
}

interface SeatsInfo {
  seatsContracted: number
  staffSeats: number
  assigned: number
  available: number
  pendingRequests: number
}

interface Props {
  /** El coordinador sólo puede operar sobre la institución donde participa. */
  hasInstitution: boolean
  onNeedsReload?: () => void
}

const ETIQUETA: Record<string, string> = {
  available: 'Disponible',
  assigned: 'Asignada',
  suspended: 'Suspendida',
  released: 'Liberada',
  expired: 'Vencida',
}

export default function LicensesSection({ hasInstitution, onNeedsReload }: Props) {
    // El estado unificado evita combinaciones incoherentes entre banderas
    // sueltas. Las fases de carga y error son resultado de la operacion: un
    // efecto no necesita inicializarlas, lo que evita renders en cascada.
  const [estado, setEstado] = useState<
    | { fase: 'cargando' }
    | { fase: 'listo'; seats: SeatsInfo | null; licenses: LicenseRow[]; pending: PendingRequest[] }
    | { fase: 'error' }
  >({ fase: 'cargando' })
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/coordinator/licenses')
      const data = await res.json()
      if (res.ok && data.ok) {
        setEstado({ fase: 'listo', seats: data.seats ?? null, licenses: data.licenses ?? [], pending: data.pending ?? [] })
      } else {
        setEstado({ fase: 'error' })
      }
    } catch {
      setEstado({ fase: 'error' })
    }
  }, [])

  useEffect(() => {
    if (!hasInstitution) return
    let vigente = true
    // La primera carga de la pagina no necesita una bandera intermedia: basta
    // con dejar el estado de carga que ya tiene el componente.
    void (async () => {
      await load()
      if (!vigente) return
    })()
    return () => { vigente = false }
  }, [hasInstitution, load])

  if (!hasInstitution) {
    return (
      <div className="axiom-card p-5">
        <h3 className="font-bold text-[#2D2A26] text-sm flex items-center gap-2">
          <MS name="confirmation_number" className="!text-[18px] text-[#0A6B60]" /> Licencias y plazas
        </h3>
        <p className="text-[11px] text-[var(--color-muted-navy)] mt-2">
          Tu cuenta no está vinculada a una institución verificada. Las licencias
          institucionales se administran desde la institución a la que perteneces.
        </p>
      </div>
    )
  }

  if (!hasInstitution) {
    return (
      <div className="axiom-card p-5 flex items-center gap-2 text-sm text-[var(--color-muted-navy)]">
        <Loader2 className="w-4 h-4 animate-spin" /> Cargando licencias…
      </div>
    )
  }

  async function resolve(id: string, action: 'approve' | 'reject') {
    setBusyId(id)
    try {
      const res = await fetch(`/api/coordinator/licenses/${id}/${action}`, { method: 'POST' })
      const data = await res.json()
      if (res.ok && data.ok) {
        toast.success(action === 'approve' ? 'Solicitud aprobada' : 'Solicitud rechazada')
        await load()
        onNeedsReload?.()
      } else {
        toast.error(data.error || 'No se pudo resolver la solicitud')
      }
    } catch { toast.error('Error de red') } finally { setBusyId(null) }
  }

  const asignadas = estado.fase === 'listo' ? estado.licenses.filter((l) => l.status === 'assigned') : []
  const seats = estado.fase === 'listo' ? estado.seats : null
  const licenses = estado.fase === 'listo' ? estado.licenses : []
  const pending = estado.fase === 'listo' ? estado.pending : []

  return (
    <div className="axiom-card p-5 space-y-5">
      <div>
        <h3 className="font-bold text-[#2D2A26] text-sm flex items-center gap-2">
          <MS name="confirmation_number" className="!text-[18px] text-[#0A6B60]" /> Licencias y plazas
        </h3>
        <p className="text-[11px] text-[var(--color-muted-navy)] mt-0.5">
          Una licencia es una plaza de acceso institucional. Cambiar de grupo no
          consume una plaza nueva y las solicitudes pendientes no ocupan cupo hasta
          que se aprueban.
        </p>
      </div>

      {seats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Stat label="Contratadas" value={seats.seatsContracted} />
          <Stat label="Asignadas" value={seats.assigned} />
          <Stat label="Disponibles" value={seats.available} />
          <Stat label="Solicitudes" value={seats.pendingRequests} />
        </div>
      )}

      <div>
        <h4 className="text-xs font-extrabold uppercase tracking-[0.12em] text-[var(--color-muted-navy)] mb-2">
          Solicitudes de incorporación
        </h4>
        {pending.length === 0 ? (
          <p className="text-[11px] text-[var(--color-muted-navy)]">
            No hay solicitudes pendientes.
          </p>
        ) : (
          <ul className="space-y-2">
            {pending.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 rounded-lg border border-[var(--color-border)] bg-white px-3 py-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#2D2A26] truncate">
                    {r.student.name || r.student.email}
                  </div>
                  <div className="text-[10px] text-[var(--color-muted-navy)] truncate">
                    {r.student.email}
                  </div>
                  <div className="text-[10px] text-[var(--color-muted-navy)]">
                    Pendiente · {new Date(r.requestedAt).toLocaleDateString('es-MX')}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => resolve(r.id, 'approve')}
                    disabled={busyId === r.id || (seats?.available ?? 0) <= 0}
                    className="r25-add-btn !w-auto !py-1 !px-2.5 !text-[11px]"
                    title={(seats?.available ?? 0) <= 0 ? 'Sin plazas disponibles' : 'Asignar licencia'}
                  >
                    {busyId === r.id ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Aprobar'}
                  </button>
                  <button
                    onClick={() => resolve(r.id, 'reject')}
                    disabled={busyId === r.id}
                    className="r26-tool-btn !py-1 !px-2.5 !text-[11px]"
                  >
                    Rechazar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {pending.length > 0 && (seats?.available ?? 0) <= 0 && (
          <p className="mt-2 text-[11px] text-amber-700">
            No quedan plazas disponibles. Ampliar el contrato requiere autorización comercial.
          </p>
        )}
      </div>

      <div>
        <h4 className="text-xs font-extrabold uppercase tracking-[0.12em] text-[var(--color-muted-navy)] mb-2">
          Licencias ({asignadas.length} de {licenses.length})
        </h4>
        {licenses.length === 0 ? (
          <p className="text-[11px] text-[var(--color-muted-navy)]">
            Aún no hay licencias emitidas.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {licenses.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 rounded-lg border border-[var(--color-border)] bg-white px-3 py-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#2D2A26] truncate">
                    {l.studentId ? 'Plaza asignada' : 'Plaza sin titular'}
                  </div>
                  <div className="text-[10px] text-[var(--color-muted-navy)] truncate">
                    {l.currentGroupId ? 'Con grupo asignado' : 'Sin grupo'}
                  </div>
                </div>
                <span className="flex-shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-[var(--color-muted-navy)]">
                  {ETIQUETA[l.status] ?? l.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-2">
      <div className="text-lg font-extrabold text-[#2D2A26] leading-none">{value}</div>
      <div className="text-[10px] text-[var(--color-muted-navy)] mt-1">{label}</div>
    </div>
  )
}
