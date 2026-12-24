import { describe, expect, test } from 'vitest'
import { rutaImportable } from '../../scripts/ruta-importable'

describe('rutaImportable', () => {
  test('deja sin cambios las rutas que no son absolutas de Windows', () => {
    expect(rutaImportable('./client.js')).toBe('./client.js')
  })

  test.skipIf(process.platform !== 'win32')('codifica espacios y # en rutas absolutas de Windows', () => {
    const ruta = String.raw`C:\Users\Axiom User\client #1\index.js`
    expect(rutaImportable(ruta)).toBe('file:///C:/Users/Axiom%20User/client%20%231/index.js')
  })
})
