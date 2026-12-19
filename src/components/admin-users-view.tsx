'use client'

// Sección «Usuarios y roles» del panel: alta de alumnos, maestros y coordinadores
// con su rol, listado con el rol vigente y cambio de rol (sólo ADMIN).
//
// Reglas que respeta:
//   - El rol se pide y se muestra explícitamente (no se infiere del correo ni del
//     nombre): la diferenciación de roles es lo que el coordinador necesita ver.
//   - El alta reutiliza POST /api/admin/users, que valida correo y contraseña con
//     las mismas reglas del registro público. No hay contraseñas en el cliente ni
//     en los logs.
//   - Un coordinador sólo puede dar de alta alumno/maestro/coordinador; el rol
//     ADMIN lo asigna un administrador desde esta misma tabla.

import { useCallback, useEffect, useState } from 'react'
import { MS } from './icons'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'

const ALL_ROLES = ['STUDENT', 'MAESTRO', 'COORDINADOR', 'ADMIN'] as const
type RoleName = (typeof ALL_ROLES)[number]

const ROLE_LABEL: Record<RoleName, string> = {
  STUDENT: 'Alumno',
  MAESTRO: 'Maestro',
  COORDINADOR: 'Coordinador',
  ADMIN: 'Administrador',
}

interface AdminUserRow {
  id: string
  email: string
  name: string | null
  roles: string[]
  createdAt: string
  lastLoginAt: string | null
  cefrCurrent?: string | null
}

export default function AdminUsersView({ actorRoles }: { actorRoles: string[] }) {
  const isAdmin = actorRoles.includes('ADMIN')
  const canCreate = actorRoles.includes('ADMIN') || actorRoles.includes('COORDINADOR')
  // El alta nunca incluye ADMIN: lo valida el servidor (POST rechaza ese rol) y
    // el ascenso a ADMIN se hace desde la tabla con el selector de «Cambiar rol».
    const creatableRoles: RoleName[] = ['STUDENT', 'MAESTRO', 'COORDINADOR']

  const [users, setUsers] = useState<AdminUserRow[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState<{ name: string; email: string; password: string; role: RoleName }>({
    name: '',
    email: '',
    password: '',
    role: 'STUDENT',
  })

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const r = await fetch('/api/admin/users')
      const d = await r.json()
      if (r.ok && d.ok) setUsers(d.users || [])
      else toast.error(d.error || 'No se pudo cargar el listado de usuarios')
    } catch {
      toast.error('Error de red al cargar usuarios')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(() => { load() }, 0)
    return () => clearTimeout(t)
  }, [load])

  async function createUser() {
    if (form.name.trim().length < 2) { toast.error('Escribe el nombre completo'); return }
    if (form.password.length < 8) { toast.error('La contraseña debe tener al menos 8 caracteres'); return }
    setBusy(true)
    try {
      const r = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const d = await r.json()
      if (r.ok && d.ok) {
        toast.success(`${ROLE_LABEL[form.role]} dado de alta`)
        setForm({ name: '', email: '', password: '', role: 'STUDENT' })
        load()
      } else {
        toast.error(d.error || 'No se pudo crear el usuario')
      }
    } catch {
      toast.error('Error de red al crear el usuario')
    } finally {
      setBusy(false)
    }
  }

  async function changeRole(userId: string, role: RoleName) {
    setBusy(true)
    try {
      const r = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, role }),
      })
      const d = await r.json()
      if (r.ok && d.ok) {
        toast.success(`Rol actualizado a ${ROLE_LABEL[role]}`)
        load()
      } else {
        toast.error(d.error || 'No se pudo cambiar el rol')
      }
    } catch {
      toast.error('Error de red al cambiar el rol')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-[#2D2A26] flex items-center gap-2">
            <MS name="manage_accounts" className="!text-[20px] text-[#14A085]" /> Usuarios y roles
          </h3>
          <p className="text-xs text-[var(--color-muted-navy)] mt-0.5">
            Da de alta alumnos, maestros y coordinadores con su rol, y revisa el rol vigente de cada cuenta.
          </p>
        </div>
        <button onClick={load} className="chip-toggle" disabled={loading}>
          <MS name="refresh" className="!text-[14px]" /> Actualizar
        </button>
      </div>

      {canCreate && (
        <div className="bg-white rounded-2xl border border-[var(--color-border-soft)] p-5 space-y-3">
          <div className="font-bold text-[#2D2A26] text-sm flex items-center gap-2">
            <MS name="person_add" className="!text-[18px] text-[#14A085]" /> Nueva cuenta
          </div>
          <div className="grid md:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-[10px] font-extrabold tracking-[0.14em] uppercase text-[var(--color-muted-navy)]">Nombre completo</span>
              <input
                className="r20-input mt-1"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="Ana Ruiz"
                maxLength={80}
                autoComplete="off"
              />
            </label>
            <label className="block">
              <span className="text-[10px] font-extrabold tracking-[0.14em] uppercase text-[var(--color-muted-navy)]">Correo</span>
              <input
                className="r20-input mt-1"
                type="email"
                value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                placeholder="ana.ruiz@empresa.mx"
                maxLength={200}
                autoComplete="off"
              />
            </label>
            <label className="block">
              <span className="text-[10px] font-extrabold tracking-[0.14em] uppercase text-[var(--color-muted-navy)]">Contraseña inicial</span>
              <input
                className="r20-input mt-1"
                type="password"
                value={form.password}
                onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                placeholder="Mínimo 8 caracteres"
                maxLength={200}
                autoComplete="new-password"
              />
              <span className="mt-1 block text-[10px] text-[var(--color-muted-navy)]">
                Entrégala por un canal privado; la persona debe cambiarla al entrar.
              </span>
            </label>
            <label className="block">
              <span className="text-[10px] font-extrabold tracking-[0.14em] uppercase text-[var(--color-muted-navy)]">Rol</span>
              <select
                className="r20-input mt-1"
                value={form.role}
                onChange={e => setForm(f => ({ ...f, role: e.target.value as RoleName }))}
              >
                {creatableRoles.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
              <span className="mt-1 block text-[10px] text-[var(--color-muted-navy)]">
                El rol decide lo que la persona puede ver y hacer en Axiom.
              </span>
            </label>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={createUser}
              disabled={busy || form.name.trim().length < 2 || form.password.length < 8 || !form.email}
              className="r25-primary-btn"
            >
              {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <MS name="check" className="!text-[14px]" />} Crear cuenta
            </button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[var(--color-border-soft)] p-5">
        <div className="font-bold text-[#2D2A26] text-sm mb-3 flex items-center gap-2">
          <MS name="groups" className="!text-[18px] text-[#6B8E6A]" /> Cuentas registradas
        </div>
        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-[#14A085]" /></div>
        ) : (users || []).length === 0 ? (
          <p className="text-xs text-[var(--color-muted-navy)] py-6 text-center">Sin usuarios registrados.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-[var(--color-muted-navy)]">
                  <th className="py-2 pr-3">Nombre</th>
                  <th className="py-2 pr-3">Correo</th>
                  <th className="py-2 pr-3">Rol</th>
                  <th className="py-2 pr-3">Nivel</th>
                  {isAdmin && <th className="py-2 pr-3">Cambiar rol</th>}
                </tr>
              </thead>
              <tbody>
                {(users || []).map(u => {
                  const current = (u.roles[0] || 'STUDENT') as RoleName
                  return (
                    <tr key={u.id} className="border-t border-[var(--color-border-soft)]">
                      <td className="py-2 pr-3 font-semibold text-[#2D2A26]">{u.name || '—'}</td>
                      <td className="py-2 pr-3 text-[var(--color-muted-navy)]">{u.email}</td>
                      <td className="py-2 pr-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          current === 'ADMIN' ? 'bg-[#D7F1EA] text-[#0C7E71]'
                            : current === 'COORDINADOR' ? 'bg-[#F3E8FF] text-[#6D28D9]'
                              : current === 'MAESTRO' ? 'bg-[#E8EFE3] text-[#4E6B4D]'
                                : 'bg-[var(--color-crema)] text-grafito'
                        }`}>
                          {ROLE_LABEL[current]}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-[var(--color-muted-navy)]">{u.cefrCurrent || '—'}</td>
                      {isAdmin && (
                        <td className="py-2 pr-3">
                          <select
                            className="r20-input !py-1 !text-xs"
                            value={current}
                            disabled={busy}
                            onChange={e => changeRole(u.id, e.target.value as RoleName)}
                            aria-label={`Cambiar rol de ${u.email}`}
                          >
                            {ALL_ROLES.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                          </select>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}