# ITERACIÓN 00.3B — Regeneración controlada de bun.lock

## 1. Estado inicial de Git

| Campo | Valor |
|-------|-------|
| Rama | `audit/00-baseline-inventory` |
| Commit | `cb23ebc0df809a7f531a9f1107c4c4899f782be7` |
| `git diff HEAD -- package.json bun.lock` | Sin cambios (ambos archivos coinciden con el commit base) |
| `git diff --cached -- package.json bun.lock` | Sin cambios en staging |
| `package.json` | Sin modificaciones previas del usuario |
| `bun.lock` | Sin modificaciones previas del usuario |

**Conclusión:** Ambos archivos coinciden con el commit base. No existen modificaciones previas. Se procede con la regeneración.

## 2. Copia de seguridad

| Campo | Valor |
|-------|-------|
| Archivo original | `C:\Users\david\Downloads\Axiom repo v1\bun.lock` |
| Copia de seguridad | `C:\Users\david\Downloads\bun.lock.pre-00-3b.bak` |
| Tamaño original | 292,103 bytes |
| Tamaño de copia | 292,103 bytes |
| SHA-256 original | `64e1a1933e1aea0b5938cbe62480c2b3d4f3237d938017c31c0e6b4558dca481` |
| SHA-256 de copia | `64e1a1933e1aea0b5938cbe62480c2b3d4f3237d938017c31c0e6b4558dca481` |

**Verificación:** Los hashes coinciden. La copia es binariamente idéntica al original.

## 3. Regeneración del lockfile

**Comando ejecutado:** `bun install --lockfile-only`

**Resultado:** Éxito

```
bun install v1.3.13 (bf2e2cec)
Resolving dependencies
Resolved, downloaded and extracted [17]
Saved lockfile
Saved bun.lock (1062 packages) [869.00ms]
```

**Nota:** Este comando actualiza exclusivamente el lockfile sin instalar paquetes en `node_modules`.

## 4. Auditoría del diff

### 4.1 package.json

**Resultado:** Sin cambios. `git diff -- package.json` devolvió salida vacía.

### 4.2 bun.lock — Estadísticas

| Métrica | Valor |
|---------|-------|
| Archivos cambiados | 1 (`bun.lock`) |
| Inserciones | 34 |
| Eliminaciones | 3 |
| Cambios netos | +31 líneas |

### 4.3 Cambios en dependencias directas

| Dependencia | Sección | Cambio | Justificación |
|-------------|---------|--------|---------------|
| `pixi.js` | dependencies | Añadido (`^8.23.0`) | Ya declarada en package.json pero ausente del lockfile anterior |
| `docx` | devDependencies | Añadido (`^9.16.0`) | Ya declarada en package.json pero ausente del lockfile anterior (omisión crítica identificada en 00.3A) |
| `@next/swc-linux-x64-gnu` | devDependencies | Eliminado | Ya no es necesario como entrada directa; es una dependencia transitiva de `next` |

### 4.4 Cambios en dependencias transitivas (nuevas entradas)

| Dependencia | Versión | Tipo | Justificación |
|-------------|---------|------|---------------|
| `@types/earcut` | 3.2.4 | transitiva | Requerida por `pixi.js` |
| `@xmldom/xmldom` | 0.8.15 | transitiva | Requerida por `pixi.js` |
| `colord` | 2.14.1 | transitiva | Requerida por `pixi.js` |
| `earcut` | 3.2.4 | transitiva | Requerida por `pixi.js` |
| `gifuct-js` | 2.1.2 | transitiva | Requerida por `pixi.js` |
| `ismobilejs` | 1.1.1 | transitiva | Requerida por `pixi.js` |
| `js-binary-schema-parser` | 2.0.3 | transitiva | Requerida por `gifuct-js` |
| `parse-svg-path` | 0.2.0 | transitiva | Requerida por `pixi.js` |
| `tiny-lru` | 11.4.7 | transitiva | Requerida por `pixi.js` |
| `docx` | 9.16.2 | directa | Nueva entrada para `docx` (devDependency) |
| `@types/node` (docx scope) | 26.6.11 | transitiva | Requerida por `docx` |

### 4.5 Cambios de versión en dependencias existentes

| Dependencia | Versión anterior | Versión nueva | Justificación |
|-------------|-----------------|---------------|---------------|
| `eventemitter3` | 4.0.7 | 5.0.4 | Requerida por `pixi.js` (peer dependency `^5.0.1`) |
| `nanoid` | 3.3.18 | 6.0.2 | Requerida por `docx` (dependency `^6.0.1`) |

### 4.6 Entradas con scope de paquete (resoluciones específicas)

| Entrada | Paquete | Versión | Justificación |
|---------|---------|---------|---------------|
| `postcss/nanoid` | nanoid | 3.3.18 | Versión específica para postcss (mantiene 3.3.18) |
| `recharts/eventemitter3` | eventemitter3 | 4.0.7 | Versión específica para recharts (mantiene 4.0.7) |
| `next/postcss/nanoid` | nanoid | 3.3.18 | Versión específica para next/postcss (mantiene 3.3.18) |

### 4.7 Verificación de rangos y overrides

- Todas las versiones resueltas satisfacen los rangos declarados en `package.json`.
- Los overrides (`sharp`, `deepmerge-ts`, `js-yaml`) se mantienen sin cambios.
- No se introdujeron versiones `latest` por conveniencia.
- No desapareció ninguna dependencia existente.
- No se introdujeron cambios inexplicables en dependencias transitivas no relacionadas con `docx` o `pixi.js`.

## 5. Validación congelada

**Comando ejecutado:** `bun install --frozen-lockfile --dry-run`

**Resultado:** Éxito. El comando terminó sin errores de discrepancia entre manifiesto y lockfile. No se reportó `lockfile had changes, but lockfile is frozen`.

**Observación:** `docx@9.16.2` aparece correctamente en la lista de dependencias resueltas, confirmando que la omisión crítica fue corregida.

## 6. Estado final de Git

| Comando | Resultado |
|---------|-----------|
| `git status --short --untracked-files=all` | `M bun.lock` + 8 archivos no rastreados (documentos de auditoría) |
| `git diff HEAD` | Solo `bun.lock` modificado (34 inserciones, 3 eliminaciones) |
| `git diff --cached` | Sin cambios en staging |

**Confirmación:** El único archivo funcional modificado es `bun.lock`. Los demás cambios son exclusivamente documentos de auditoría no rastreados.

## 7. Hashes del lockfile regenerado

| Campo | Valor |
|-------|-------|
| SHA-256 | `8253e44031cff8020061dec9a887c9b5bfb2ad2aac84c6773f69944508bd3e90` |
| Tamaño | 292,716 bytes |

## 8. Archivo creado

- `docs/audits/ITERATION_00_3B_LOCKFILE_REGENERATION.md` — Este informe.

## 9. Confirmación de restricciones

Se confirma que **no se modificó** ninguno de los siguientes:

- `package.json`
- Código fuente en `src/`, `prisma/`, `scripts/`, `tests/` o `mini-services/`
- Configuraciones funcionales
- Variables de entorno

No se instalaron dependencias en `node_modules`. No se ejecutaron migraciones ni operaciones sobre bases de datos. No se cambió de rama. No se crearon commits ni se hizo push.

## 10. Siguiente paso

Se espera autorización para pasar a la instalación real de dependencias (`bun install` sin `--lockfile-only`) y continuar con la reproducción del baseline técnico (TypeScript, ESLint, Vitest, Prisma Client, build de producción).