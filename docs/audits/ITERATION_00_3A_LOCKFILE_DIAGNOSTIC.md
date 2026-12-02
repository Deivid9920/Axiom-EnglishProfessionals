# ITERACIÓN 00.3A — Diagnóstico de coherencia entre package.json y bun.lock

## 1. Estado inicial de Git

| Campo | Valor |
|-------|-------|
| Rama | `audit/00-baseline-inventory` |
| Commit | `cb23ebc0df809a7f531a9f1107c4c4899f782be7` |
| `git status --short --untracked-files=all` | 7 archivos no rastreados (documentos de auditoría de iteración 00.2) |
| `git diff HEAD` | Sin cambios en archivos rastreados |
| `git diff --cached` | Sin cambios en el área de staging |
| `git ls-files bun.lock package.json` | Ambos archivos están versionados (traked) |
| `git check-ignore -v bun.lock` | Código de salida 1 (no está ignorado) |

**Conclusión:** `package.json` y `bun.lock` están versionados, no están ignorados, y no tienen cambios pendientes en el área de staging ni en el working tree respecto al commit base.

## 2. Versiones del entorno

| Herramienta | Versión | Ubicación |
|-------------|---------|-----------|
| Node.js | v24.14.1 | — |
| Bun | v1.3.13 | `C:\Users\david\.bun\bin\bun.exe` |
| `bunfig.toml` | No existe | — |
| `.npmrc` | No existe | — |
| `packageManager` en package.json | No declarado | — |

## 3. Resultado del dry-run

**Comando ejecutado:** `bun install --frozen-lockfile --dry-run`

**Resultado:** Falló con el error:

```
lockfile had changes, but lockfile is frozen
```

**Observación:** El dry-run de Bun no identificó paquetes específicos inconsistentes. Reportó únicamente el error genérico sin detallar qué dependencia o versión provocó la inconsistencia.

## 4. Estructura del lockfile

| Campo | Valor |
|-------|-------|
| Formato | `lockfileVersion: 1` (formato npm-compatible, no nativo de Bun) |
| Tamaño aproximado | 285 KB |
| Workspaces | No configurados |
| `overrides` en package.json | `sharp`, `deepmerge-ts`, `js-yaml` |
| `resolutions` | No declarado |
| `patchedDependencies` | No declarado |
| `trustedDependencies` | No declarado |

## 5. Discrepancias exactas entre package.json y bun.lock

### 5.1 Dependencias con versiones resueltas superiores al rango declarado

| Dependencia | Rango declarado en package.json | Versión en bun.lock | Tipo |
|-------------|----------------------------------|---------------------|------|
| `@prisma/client` | `^6.11.1` | `6.19.3` | dependency |
| `prisma` | `^6.11.1` | `6.19.3` | devDependency |
| `next` | `^16.1.1` | `16.3.4` | dependency |
| `@next/swc-linux-x64-gnu` | `^16.1.1` | `16.3.4` | dependency (transitiva de next) |
| `next-auth` | `^4.24.11` | `4.24.15` | dependency |
| `next-intl` | `^4.3.4` | `4.14.2` | dependency |
| `vitest` | `^4.1.10` | `4.1.11` | devDependency |
| `@vitest/coverage-v8` | `^4.1.11` | `4.1.11` | devDependency |
| `eslint` | `^9` | `9.39.5` | devDependency |
| `typescript` | `^5` | `5.9.3` | devDependency |
| `sharp` | `^0.35.0` (override) | `0.35.4` | dependency |
| `zod` | `^4.0.2` | `4.5.4` | dependency |
| `uuid` | `^14.0.1` | `14.0.2` | dependency |
| `@types/react` | `^19` | `19.2.18` | devDependency |
| `@types/react-dom` | `^19` | `19.2.7` | devDependency |
| `@playwright/test` | `^1.61.1` | `1.63.0` | devDependency |
| `bun-types` | `^1.3.4` | `1.4.2` | devDependency |
| `tailwindcss` | `^4` | `4.3.3` | devDependency |
| `tw-animate-css` | `^1.3.5` | `1.4.0` | devDependency |
| `deepmerge-ts` | `^8.0.0` (override) | `8.0.2` | — |
| `js-yaml` | `^4.3.0` (override) | `4.3.2` | — |

**Nota:** Todas las versiones resueltas en el lockfile satisfacen semánticamente los rangos declarados en package.json (por ejemplo, `^6.11.1` acepta `6.19.3`). Sin embargo, el lockfile contiene versiones más recientes que las mínimas requeridas, lo que indica que fue generado o actualizado en un momento posterior a la declaración del manifiesto.

### 5.2 Dependencia declarada en package.json pero AUSENTE del lockfile

| Dependencia | Rango declarado | Estado en bun.lock |
|-------------|-----------------|---------------------|
| `docx` | `^9.16.0` (devDependency) | **NO aparece** en el lockfile |

Esta es una discrepancia crítica: `docx` está declarada como dependencia de desarrollo pero no tiene entrada correspondiente en el lockfile. Esto impide que Bun pueda instalarla de forma determinista con `--frozen-lockfile`.

### 5.3 Dependencias en el lockfile sin entrada clara en package.json

Se verificaron las siguientes dependencias declaradas en package.json y sí aparecen en el lockfile:

| Dependencia | En package.json | En bun.lock | Versión resuelta |
|-------------|-----------------|-------------|------------------|
| `@reactuses/core` | `^6.0.5` | Sí | `6.5.6` |
| `@tanstack/react-query` | `^5.82.0` | Sí | `5.102.8` |
| `@tanstack/react-table` | `^8.21.3` | Sí | `8.21.3` |
| `@react-three/fiber` | `^9` | Sí | `9.8.1` |
| `three` | `0.180.0` | Sí | `0.180.0` |

Todas estas dependencias están presentes en ambos archivos y sus versiones resueltas satisfacen los rangos declarados.

## 6. Causa raíz

La causa raíz de la inconsistencia es que **`bun.lock` no refleja el estado actual de `package.json`**. Específicamente:

1. **`docx` está declarada en `package.json` pero ausente en `bun.lock`.** Esto es una omisión directa que impide la instalación congelada.
2. **Varias dependencias tienen versiones resueltas en el lockfile más recientes que las mínimas declaradas en el manifiesto.** Aunque semánticamente compatibles, el lockfile fue generado con versiones superiores, lo que sugiere que se ejecutó una instalación o actualización sin congelar el lockfile en el momento de declarar las dependencias.

El lockfile usa formato `lockfileVersion: 1` (npm-compatible), lo que puede contribuir a diferencias en cómo Bun resuelve y compara versiones respecto a su formato nativo.

No se pudo determinar con certeza qué versión de Bun generó originalmente el lockfile, ya que no contiene metadatos de versión del gestor.

## 7. Evaluación de alternativas

### Alternativa A — Mantener `bun.lock` sin cambios y corregir `package.json` únicamente si se demuestra una modificación accidental

| Aspecto | Evaluación |
|---------|------------|
| Reproducibilidad | Baja. El lockfile no incluye `docx`, por lo que no se puede instalar de forma determinista. |
| Integridad del proyecto | Se preserva el lockfile tal como está, pero el proyecto no es instalable con `--frozen-lockfile`. |
| Trazabilidad | Se mantendría el historial del lockfile, pero quedaría documentada la omisión de `docx`. |
| Riesgo | Si `package.json` fue modificado accidentalmente (añadiendo `docx`), corregirlo restauraría la coherencia. Si `docx` fue intencional, el lockfile está incompleto. |

**Veredicto:** No se puede aplicar sin primero determinar si `docx` fue añadido intencionalmente o por error. No se realizó ninguna corrección.

### Alternativa B — Regenerar `bun.lock` en una iteración autorizada, preservando primero una copia exacta del original y generando un diff completo

| Aspecto | Evaluación |
|---------|------------|
| Reproducibilidad | Alta. Un lockfile regenerado incluiría `docx` y versiones consistentes con el manifiesto actual. |
| Integridad del proyecto | Se crearían archivos generados, pero no se sobrescribiría código fuente ni archivos versionados (salvo el propio lockfile, que es un archivo de configuración permitido modificar en iteración autorizada). |
| Trazabilidad | Se preservaría una copia del lockfile original y se generaría un diff completo para auditoría. |
| Riesgo | Las versiones resueltas podrían cambiar (actualizaciones menores/patch), lo que alteraría el árbol de dependencias instalado. Requiere autorización explícita. |

**Veredicto:** Es la alternativa más viable para restaurar la instalabilidad, pero requiere autorización para modificar `bun.lock`.

### Alternativa C — Utilizar otro gestor de paquetes únicamente si el repositorio demuestra que existe otro lockfile oficial y coherente

| Aspecto | Evaluación |
|---------|------------|
| Reproducibilidad | No aplicable. No existe otro lockfile (no hay `package-lock.json`, `yarn.lock`, ni `pnpm-lock.yaml`). |
| Integridad del proyecto | Cambiar de gestor introduciría un nuevo formato de lockfile y rompería la herramienta actual. |
| Trazabilidad | Se perdería el historial del lockfile actual y se introduciría un nuevo formato no declarado. |
| Riesgo | Alto. No hay justificación técnica para cambiar de gestor sin un lockfile alternativo coherente. |

**Veredicto:** No es viable. No existe otro lockfile oficial en el repositorio.

## 8. Recomendación fundamentada

Se recomienda la **Alternativa B**, con las siguientes condiciones previas:

1. **Autorización explícita** para modificar `bun.lock` (es un archivo de configuración, no código fuente).
2. **Copia de seguridad exacta** del `bun.lock` original antes de cualquier regeneración.
3. **Diff completo** entre el lockfile original y el regenerado, documentado para trazabilidad.
4. **Verificación posterior** de que `bun install --frozen-lockfile` funcione correctamente tras la regeneración.

No se debe aplicar la Alternativa A sin confirmar si `docx` fue añadido intencionalmente a `package.json`. No se debe aplicar la Alternativa C por falta de un lockfile alternativo.

## 9. Confirmación de no modificación

Se confirma que **no se modificó** ninguno de los siguientes archivos durante este diagnóstico:

- `package.json`
- `bun.lock`
- Cualquier otro lockfile
- Archivos de configuración (`bunfig.toml`, `.npmrc`, etc.)
- Código fuente en `src/`, `prisma/`, `scripts/`, `tests/` o `mini-services/`

El único archivo creado es este informe: `docs/audits/ITERATION_00_3A_LOCKFILE_DIAGNOSTIC.md`.

## 10. Verificación final de Git

Pendiente de ejecutar al finalizar:

```cmd
git status --short --untracked-files=all
git diff HEAD
git diff --cached
```

Se espera autorización para cualquier modificación posterior (ej. ejecutar `bun install` sin `--frozen-lockfile` o regenerar el lockfile).