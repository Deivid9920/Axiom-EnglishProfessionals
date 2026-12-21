import { describe, expect, test } from 'vitest'
import { ROLE_PERMISSIONS, PERMISSIONS, type Permission } from '@/lib/types'

/**
 * Fase 9 — Seguridad, autorizacion y aislamiento institucional.
 *
 * Estas pruebas usan el catalogo real de permisos. Lo que se demuestra es lo que
 * de verdad se aplica en el backend, no una reconstruccion del requisito.
 */

const todos = (rol: keyof typeof ROLE_PERMISSIONS) => new Set(ROLE_PERMISSIONS[rol])

describe('Catalogo de permisos: denegacion por defecto', () => {
  test('no hay permisos duplicados en el catalogo', () => {
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length)
  })

  test('todo permiso asignado a un rol existe en el catalogo', () => {
    const catalogo = new Set<string>(PERMISSIONS)
    for (const rol of Object.keys(ROLE_PERMISSIONS) as (keyof typeof ROLE_PERMISSIONS)[]) {
      for (const permiso of ROLE_PERMISSIONS[rol]) {
        expect(catalogo.has(permiso)).toBe(true)
      }
    }
  })

  test('el alumno no obtiene ningun permiso administrativo', () => {
    const deAlumno = todos('STUDENT')
      const prohibidos: Permission[] = [
      'admin.users.read',
      'admin.users.write',
      'groups.manage',
      'licenses.manage',
      'enrollment.review',
      ]
      for (const prohibido of prohibidos) {
      expect(deAlumno.has(prohibido)).toBe(false)
    }
  })
})

describe('Perfiles efectivos por rol', () => {
  test('el maestro no gestiona licencias institucionales', () => {
    expect(todos('MAESTRO').has('licenses.manage')).toBe(false)
  })

  test('el coordinador gestiona licencias y revisa matriculas', () => {
    const deCoordinador = todos('COORDINADOR')
    expect(deCoordinador.has('licenses.manage')).toBe(true)
    expect(deCoordinador.has('enrollment.review')).toBe(true)
  })

  test('el coordinador no administra el catalogo comercial', () => {
    const deCoordinador = todos('COORDINADOR')
    expect(deCoordinador.has('admin.plans.write')).toBe(false)
    expect(deCoordinador.has('admin.users.write')).toBe(false)
  })

  test('el administrador conserva el alcance global', () => {
    const deAdmin = todos('ADMIN')
    expect(deAdmin.has('admin.users.write')).toBe(true)
    expect(deAdmin.has('licenses.manage')).toBe(true)
  })
})

describe('Prevencion de escalamiento de privilegios', () => {
  test('ningun rol puede cambiar su propio conjunto de permisos', () => {
    // Ningun rol otorga escritura sobre si mismo: la asignacion de roles es
    // competencia de otro actor con permiso de escritura de usuarios.
    for (const rol of Object.keys(ROLE_PERMISSIONS) as (keyof typeof ROLE_PERMISSIONS)[]) {
      for (const permiso of ROLE_PERMISSIONS[rol]) {
        expect(permiso).not.toBe('roles.grant')
        expect(permiso).not.toBe('permissions.grant')
      }
    }
    // Y el catalogo no contiene esas capacidades, de modo que no se pueden
    // invocar desde la interfaz ni desde el backend.
    expect(PERMISSIONS).not.toContain('roles.grant')
    expect(PERMISSIONS).not.toContain('permissions.grant')
  })

  test('el maestro no puede aprobarse a si mismo una licencia', () => {
    expect(todos('MAESTRO').has('licenses.manage')).toBe(false)
    expect(todos('MAESTRO').has('enrollment.review')).toBe(true)
    // La revision de matricula permite autorizar la salida de un grupo, pero
    // la decision sobre la licencia institucional es del coordinador.
  })
})
