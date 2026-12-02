# ITERACIÓN 00.4C — Diagnóstico de Prisma Client y reconciliación de errores TypeScript

## 1. Entorno, rama y commit

| Campo | Valor |
|-------|-------|
| Repositorio | `C:\Users\david\Downloads\Axiom repo v1` |
| Rama | `audit/00-baseline-inventory` |
| Commit | `cb23ebc0df809a7f531a9f1107c4c4899f782be7` |
| Sistema operativo | Windows |
| Terminal | CMD / PowerShell |
| Node.js | v24.14.1 |
| Bun | v1.3.13 |
| Dependencias | Instaladas en Iteración 00.3C con `bun install --frozen-lockfile --ignore-scripts` |

## 2. Evidencia de versiones instaladas

### package.json (declarado)

- `prisma`: `^6.11.1`
- `@prisma/client`: `^6.11.1`

### node_modules (efectivamente instalado)

| Paquete | Versión instalada | Origen |
|---------|-------------------|--------|
| `prisma` | `6.19.3` | `node_modules/prisma/package.json` |
| `@prisma/client` | `6.19.3` | `node_modules/@prisma/client/package.json` |

Ambas versiones son compatibles con el rango `^6.11.1` declarado en `package.json`.

## 3. Estado real de Prisma Client

### Archivos inspeccionados

| Ruta | Existe | Contenido relevante |
|------|--------|---------------------|
| `node_modules/@prisma/client/package.json` | Sí | v6.19.3, script `postinstall`: `node scripts/postinstall.js` |
| `node_modules/@prisma/client/index.d.ts` | Sí | `export * from '.prisma/client/default'` |
| `node_modules/@prisma/client/default.d.ts` | Sí | `export * from '.prisma/client/default'` |
| `node_modules/@prisma/client/scripts/postinstall.js` | Sí | Ejecuta `createDefaultGeneratedThrowFiles()` y luego `prisma generate` |
| `node_modules/.prisma/client` | **No** | `Test-Path` devolvió `False` |
| `node_modules/.prisma/client/index.d.ts` | **No** | No existe |
| `node_modules/@prisma/client/**/*.d.ts` (dentro de `.prisma/client`) | **No archivos** | Glob no encontró coincidencias |

### Conclusión del estado

`@prisma/client` está instalado como paquete npm (v6.19.3), pero **el cliente generado no existe**. El directorio `node_modules/.prisma/client/` está ausente por completo. Los archivos `index.d.ts` y `default.d.ts` del paquete público exportan desde `.prisma/client/default`, que no existe, por lo que TypeScript no puede resolver `PrismaClient`.

## 4. Análisis del generador y esquema

### prisma/schema.prisma

- **Provider**: `sqlite`
- **Datasource**: `url = env("DATABASE_URL")`
- **Generator**: `prisma-client-js` sin `output` explícito
- **Output por defecto**: `node_modules/@prisma/client` (según documentación de Prisma, pero el cliente real se genera en `node_modules/.prisma/client`)

### Flujo normal de generación

1. `npm install` / `bun install` ejecuta el script `postinstall` de `@prisma/client`.
2. Ese script (`scripts/postinstall.js`):
   - Llama a `createDefaultGeneratedThrowFiles()`: copia archivos dummy ("throw") en `node_modules/.prisma/client/` que lanzan un error si se instancian antes de ejecutar `prisma generate`.
   - Ejecuta `prisma generate` (usando el CLI de `prisma` local o global) para generar el cliente real basado en `schema.prisma`.
3. El cliente generado queda en `node_modules/.prisma/client/` con los tipos reales de `PrismaClient` y todos los modelos del esquema.

### ¿Qué ocurrió en esta iteración?

La instalación se ejecutó con `--ignore-scripts`, por lo que el `postinstall` de `@prisma/client` **no se ejecutó**. Como consecuencia:
- No se crearon los archivos dummy en `node_modules/.prisma/client/`.
- No se ejecutó `prisma generate`.
- No existe el cliente generado.

## 5. Investigación del efecto de `--ignore-scripts`

### Evidencia del script postinstall

El archivo `node_modules/@prisma/client/scripts/postinstall.js` contiene:

```javascript
async function main() {
  await createDefaultGeneratedThrowFiles()
  // ...
  await run('node', [localPath, 'generate', '--postinstall', ...])
  // ...
}
```

La función `createDefaultGeneratedThrowFiles()` copia archivos dummy en `node_modules/.prisma/client/`. La función `run('node', [..., 'generate', ...])` ejecuta `prisma generate`.

### Efecto de `--ignore-scripts` en Bun

Con `--ignore-scripts`, Bun no ejecuta ningún script de ciclo de vida (`preinstall`, `install`, `postinstall`, `prepare`). Por tanto:

- El `postinstall` de `@prisma/client` no se ejecutó.
- `prisma generate` no se disparó automáticamente.
- `node_modules/.prisma/client/` no fue creado ni poblado.

### Hipótesis verificada

**Confirmado**: La ausencia de `node_modules/.prisma/client/` es consecuencia directa de `--ignore-scripts`. Esto no es un bug del paquete ni del esquema; es el comportamiento esperado cuando se omite la ejecución de scripts de instalación.

## 6. Análisis de TS2305 y TS2339

### Archivos inspeccionados

| Archivo | Importación de Prisma | Errores reportados en 00.4B |
|---------|----------------------|------------------------------|
| `src/lib/db.ts` | `import { PrismaClient } from '@prisma/client'` | TS2305 |
| `src/app/api/admin/billing-metrics/route.ts` | `import { db } from '@/lib/db'` | TS2339 (propiedades `code`, `name` en tipo `{}`, etc.) |
| `src/app/api/curriculum/route.ts` | `import { db } from '@/lib/db'` | TS2339 (propiedades `status`, `progress`, `score`, `sessionsCount` en tipo `{}`, etc.) |
| `src/lib/adaptive/index.ts` | `import { db } from '@/lib/db'` | TS2339 |
| `tests/setup.ts` | `import { PrismaClient } from '@prisma/client'` | TS2305 |

### Análisis causal

**TS2305** (`@prisma/client` no exporta `PrismaClient`):
- Causa directa: `node_modules/.prisma/client/default` no existe.
- `index.d.ts` y `default.d.ts` de `@prisma/client` hacen `export * from '.prisma/client/default'`, pero ese módulo no está presente.
- TypeScript no puede resolver el tipo `PrismaClient` → TS2305 en todos los archivos que lo importan.

**TS2339** (propiedades en tipo `{}`):
- Causa indirecta: como `PrismaClient` no se resuelve, el tipo de `db` (instancia de `PrismaClient`) se infiere como `{}` o `unknown`.
- Al acceder a propiedades como `db.subscription`, `db.plan`, `db.payment`, `db.emailLog`, `db.userProfile`, `db.curriculumTopic`, `db.userTopicProgress`, TypeScript reporta que esas propiedades no existen en tipo `{}`.
- No son errores independientes de inferencia o tipado; son consecuencia en cascada de la ausencia de tipos generados.

### Archivos afectados y propiedades

| Archivo | Propiedades reportadas en 00.4B |
|---------|--------------------------------|
| `src/app/api/admin/billing-metrics/route.ts` | `code`, `name`, `status`, `progress`, `score`, `sessionsCount` (en tipo `{}`) |
| `src/app/api/curriculum/route.ts` | `status`, `progress`, `score`, `sessionsCount` (en tipo `{}`) |
| `src/lib/adaptive/index.ts` | Propiedades de `userTopicProgress`, `userProfile`, etc. (en tipo `{}`) |

## 7. Reconciliación de los conteos de errores (informe 00.4B)

### Declarado vs enumerado

| Categoría | Declarado en informe | Entradas enumeradas | Diferencia |
|-----------|---------------------|---------------------|------------|
| TS2305 | 17 | 19 | +2 |
| TS2339 | 9 | 10 | +1 |
| Total | 26 | 29 | +3 |

### Evidencia disponible

No existe un archivo de log bruto de TypeScript conservado en el repositorio ni en el historial de ejecución. El único artefacto generado es `tsconfig.tsbuildinfo` (616 KB, binario, no legible como texto de errores).

### Conclusión de la reconciliación

**No es posible reconciliar el conteo sin una nueva ejecución de TypeScript.** No se pueden afirmar errores duplicados ni entradas erróneas sin evidencia bruta. La discrepancia entre los totales declarados (26) y las entradas enumeradas (29) permanece sin resolver.

### Corrección de atribución

El informe 00.4B atribuía erróneamente las versiones `3.3.18` y `6.0.2` a `@prisma/client`. Según el diff de `bun.lock` (Iteración 00.3B), esas versiones corresponden a **`nanoid`** (3.3.18 → 6.0.2), no a `@prisma/client`. `@prisma/client` se instaló en v6.19.3 tanto en package.json como en el lockfile.

## 8. Evidencia y limitaciones

### Evidencia confirmada

1. `node_modules/@prisma/client` existe (v6.19.3) — confirmado por `package.json`.
2. `node_modules/.prisma/client` **no existe** — confirmado por `Test-Path` (False).
3. `node_modules/@prisma/client/index.d.ts` y `default.d.ts` exportan desde `.prisma/client/default` — confirmado por lectura de archivos.
4. El script `postinstall` de `@prisma/client` ejecuta `prisma generate` — confirmado por lectura de `scripts/postinstall.js`.
5. La instalación se hizo con `--ignore-scripts` — confirmado por el comando ejecutado en 00.3C.
6. `package.json` y `bun.lock` están intactos respecto al estado aprobado — confirmado por `git diff`.

### Limitaciones

1. No se ejecutó `prisma generate` (prohibido por restricciones de esta iteración).
2. No existe log bruto de TypeScript para reconciliar conteos de 00.4B.
3. No se verificó el contenido completo de `prisma/schema.prisma` (41 KB, solo se inspeccionaron secciones clave mediante grep).
4. No se ejecutaron pruebas de runtime ni de compilación Next.js.

## 9. Diagnóstico causal

### Causa raíz (CONFIRMADO)

**Prisma Client no está generado** porque la instalación de dependencias se ejecutó con `--ignore-scripts`, lo que omitió el script `postinstall` de `@prisma/client` que normalmente ejecuta `prisma generate`. Como resultado, `node_modules/.prisma/client/` no existe y TypeScript no puede resolver `PrismaClient` desde `@prisma/client`.

### Cadena causal

1. `bun install --frozen-lockfile --ignore-scripts` → se omite `postinstall` de `@prisma/client`.
2. `postinstall` no ejecuta `createDefaultGeneratedThrowFiles()` ni `prisma generate`.
3. `node_modules/.prisma/client/` no se crea.
4. `@prisma/client/index.d.ts` → `export * from '.prisma/client/default'` → módulo inexistente.
5. TypeScript reporta TS2305: `@prisma/client` no exporta `PrismaClient`.
6. El tipo de `db` (instancia de `PrismaClient`) no se resuelve → se infiere como `{}`.
7. Accesos a propiedades de `db` reportan TS2339: propiedad no existe en tipo `{}`.

### Clasificación

| Hallazgo | Clasificación |
|----------|---------------|
| `node_modules/.prisma/client` ausente | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| `@prisma/client/index.d.ts` apunta a `.prisma/client/default` inexistente | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| `--ignore-scripts` omitió `postinstall` de `@prisma/client` | CONFIRMADO POR EVIDENCIA DE COMANDO |
| TS2305 causado por ausencia de tipos generados | CONFIRMADO POR CAUSA EFECTO |
| TS2339 causado en cascada por TS2305 | CONFIRMADO POR CAUSA EFECTO |
| Versiones 3.3.18/6.0.2 son de `nanoid`, no `@prisma/client` | CONFIRMADO POR DIFF DE `bun.lock` |
| Discrepancia 17 vs 19 TS2305, 9 vs 10 TS2339, 26 vs 29 totales | NO DETERMINADO (sin log bruto) |

## 10. Recomendación para la siguiente iteración

### Escenario A: Prisma Client ausente o incompleto (CASO ACTUAL — CONFIRMADO)

**Evidencia**: `node_modules/.prisma/client/` no existe. `@prisma/client/index.d.ts` exporta desde `.prisma/client/default` que no está presente.

**Comando necesario**:
```
npx prisma generate
```
o equivalentemente:
```
bun run db:generate
```
(según el script definido en `package.json`: `db:generate` = `prisma generate`)

**Archivos que cambiarían**:
- `node_modules/.prisma/client/` se crearía/poblaría con los tipos y código generados.
- `tsconfig.tsbuildinfo` podría regenerarse al volver a ejecutar TypeScript.

**Riesgos**:
- Requiere que `DATABASE_URL` esté definida (el generador puede necesitarla para validar el datasource).
- `prisma generate` puede modificar archivos en `node_modules/` (no rastreados por Git, aceptable).
- No modifica código fuente ni configuraciones.

### Escenario B: Prisma Client existe y está correctamente generado

No aplica en este caso. Si se diera, se investigarían problemas de resolución de módulos (tsconfig paths, `moduleResolution`, `baseUrl`) o incompatibilidad de versiones entre `prisma` y `@prisma/client`.

### Escenario C: Prisma Client generado desde esquema diferente o desactualizado

No aplica en este caso. Si se diera, se compararía el DMMF generado con `prisma/schema.prisma` actual. El procedimiento seguro sería ejecutar `prisma generate` nuevamente tras verificar que el esquema no ha cambiado.

### Recomendación prioritaria

Ejecutar `bun run db:generate` (o `npx prisma generate`) para generar Prisma Client, luego reejecutar `bun run tsc --noEmit` para verificar si los errores TS2305 y TS2339 desaparecen. Esto no viola las restricciones de la iteración actual porque es un procedimiento correctivo que requiere autorización explícita.

## 11. Estado final de Git

```
Rama: audit/00-baseline-inventory
Commit: cb23ebc0df809a7f531a9f1107c4c4899f782be7

git status --short --untracked-files=all:
 M bun.lock
?? FINAL_REPORT.md
?? FINAL_REPORT_00.1.md
?? docs/audits/BASELINE_INVENTORY.md
?? docs/audits/BASELINE_TESTS.md
?? docs/audits/ITERATION_00_2_EVIDENCE_MATRIX.md
?? docs/audits/ITERATION_00_2_FINAL_REPORT.md
?? docs/audits/ITERATION_00_3A_LOCKFILE_DIAGNOSTIC.md
?? docs/audits/ITERATION_00_3B_LOCKFILE_REGENERATION.md
?? docs/audits/ITERATION_00_3C_DEPENDENCY_INSTALLATION.md
?? docs/audits/ITERATION_00_4A_TEST_ENVIRONMENT_AUDIT.md
?? docs/audits/ITERATION_00_4B_LINT_TYPESCRIPT_RESULTS.md
?? worklog.md
?? docs/audits/ITERATION_00_4C_PRISMA_CLIENT_DIAGNOSTIC.md (este informe)

git diff -- package.json: (sin cambios)
git diff -- bun.lock: (solo cambios aprobados de 00.3B)
git diff --cached: (sin archivos en staging)
```

No se crearon commits. No se realizó push. No se cambió de rama. No se modificó código fuente. El único archivo modificado vs HEAD es `bun.lock` (cambios aprobados en Iteración 00.3B).

---

**Estado del diagnóstico**: COMPLETADO. Se espera autorización antes de ejecutar `prisma generate` o cualquier procedimiento correctivo.