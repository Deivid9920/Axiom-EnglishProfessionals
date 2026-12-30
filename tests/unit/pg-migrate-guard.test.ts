import { describe, expect, test } from 'vitest'
import { detectarConstruccionesNoSoportadas } from '../../scripts/pg-migrate-core'

describe('detectarConstruccionesNoSoportadas', () => {
  test('migracion limpia con statements separados por ; retorna array vacio', () => {
    const sql = `CREATE TABLE "Foo" ("id" TEXT PRIMARY KEY);\nINSERT INTO "Foo" ("id") VALUES ('bar');\n`
    expect(detectarConstruccionesNoSoportadas(sql)).toEqual([])
  })

  test('DO $$ BEGIN NULL; END $$; retorna coincidencias para DO $$ y $$', () => {
    const sql = `DO $$\nBEGIN\nNULL;\nEND\n$$;\n`
    const hallazgos = detectarConstruccionesNoSoportadas(sql)
    const patrones = hallazgos.map(h => h.patron)
    expect(patrones).toContain('DO $$')
    expect(patrones).toContain('$$')
  })

  test('CREATE FUNCTION retorna coincidencias para CREATE FUNCTION y $$', () => {
    const sql = `CREATE FUNCTION foo() RETURNS void AS $$ BEGIN NULL; END; $$ LANGUAGE plpgsql;\n`
    const hallazgos = detectarConstruccionesNoSoportadas(sql)
    const patrones = hallazgos.map(h => h.patron)
    expect(patrones).toContain('CREATE FUNCTION')
    expect(patrones).toContain('$$')
  })

  test('CREATE PROCEDURE retorna coincidencias para CREATE PROCEDURE y $$', () => {
    const sql = `CREATE PROCEDURE bar() AS $$ BEGIN NULL; END; $$ LANGUAGE plpgsql;\n`
    const hallazgos = detectarConstruccionesNoSoportadas(sql)
    const patrones = hallazgos.map(h => h.patron)
    expect(patrones).toContain('CREATE PROCEDURE')
    expect(patrones).toContain('$$')
  })

  test('/* comentario */ SELECT 1; retorna coincidencia para /*', () => {
    const sql = `/* comentario */ SELECT 1;\n`
    const hallazgos = detectarConstruccionesNoSoportadas(sql)
    const patrones = hallazgos.map(h => h.patron)
    expect(patrones).toContain('/*')
  })

  test("SELECT '$$'; no retorna coincidencias para $$ (dentro de comilla simple)", () => {
    const sql = `SELECT '$$';\n`
    expect(detectarConstruccionesNoSoportadas(sql)).toEqual([])
  })

  test('-- DO $$ no retorna coincidencias (dentro de comentario de linea)', () => {
    const sql = `-- DO $$\nSELECT 1;\n`
    expect(detectarConstruccionesNoSoportadas(sql)).toEqual([])
  })

  test('linea y extracto son correctos para DO $$', () => {
    const sql = `SELECT 1;\nDO $$\nBEGIN NULL; END $$;\n`
    const hallazgos = detectarConstruccionesNoSoportadas(sql)
    const doHallazgo = hallazgos.find(h => h.patron === 'DO $$')
    expect(doHallazgo).toBeDefined()
    expect(doHallazgo!.linea).toBe(2)
    expect(doHallazgo!.extracto).toBe('DO $$')
  })
})
