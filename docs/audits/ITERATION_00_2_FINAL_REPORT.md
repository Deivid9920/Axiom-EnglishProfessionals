# AXIOM — ITERACIÓN 00.2: INFORME FINAL DE AUDITORÍA

**Rama:** `audit/00-baseline-inventory`  
**Commit base:** `cb23ebc0df809a7f531a9f1107c4c4899f782be7`  
**Fecha:** 2026-11-29  
**Alcance:** Auditoría de evidencia, consistencia y corrección de baseline (Iteración 00.2).  
**Restricción cumplida:** No se modificó ningún archivo funcional (`src/`, `prisma/`, `scripts/`, `tests/`, `mini-services/`, `package.json`, lockfiles).

---

## 1. Resumen ejecutivo

Esta iteración fue exclusivamente de auditoría y documentación. Se validaron las afirmaciones de las iteraciones 00 y 00.1 contra el código real del repositorio, se identificaron y corrigieron contradicciones documentales, se creó la matriz de evidencia y se clasificaron hallazgos bajo las categorías CONFIRMADO / PROBABLE / PENDIENTE.

**Resultado principal:** varias afirmaciones de `FINAL_REPORT_00.1.md` y `BASELINE_INVENTORY.md` resultaron incorrectas al inspeccionar el código fuente (ej. `embla-carousel-react` y `tw-animate-css` SÍ están en `package.json`; `validatePasswordStrength` aplica más reglas que solo `length >= 8`; CORS wildcard existe solo en `tts-service`, no en `chat-service`). Los resultados de pruebas (`tsc`, `eslint`, `vitest`) no pudieron reproducirse en esta iteración porque `node_modules` no está instalado y su instalación está prohibida por las restricciones de auditoría.

No se modificó código funcional. Todos los cambios se limitaron a documentos de auditoría.

---

## 2. Estado de Git

| Verificación | Resultado |
|---|---|
| Rama actual | `audit/00-baseline-inventory` (coincide con lo esperado) |
| Commit base | `cb23ebc0df809a7f531a9f1107c4c4899f782be7` (coincide con lo esperado) |
| `git status --short --untracked-files=all` | 5 archivos no rastreados (`??`): `FINAL_REPORT.md`, `FINAL_REPORT_00.1.md`, `docs/audits/BASELINE_INVENTORY.md`, `docs/audits/BASELINE_TESTS.md`, `worklog.md` |
| `git diff HEAD` | Sin diferencias (ningún archivo rastreado modificado) |
| `git diff --cached` | Sin diferencias (ningún archivo staged) |
| Archivos ignorados relevantes | `.env*` (en `.gitignore`); no hay otros ignorados relevantes para el inventario |

### Definiciones (trazabilidad)

- **Archivo rastreado:** archivo que forma parte del índice de Git y del último commit (está versionado).
- **Archivo modificado:** archivo rastreado cuyo contenido en el directorio de trabajo difiere del commit HEAD (aparece en `git diff` o `git diff --cached`).
- **Archivo no rastreado:** archivo presente en el directorio de trabajo pero que no está bajo control de versiones de Git (aparece con `??` en `git status`). Su presencia no implica que esté versionado.
- **Archivo ignorado:** archivo excluido intencionalmente por Git mediante `.gitignore` (no aparece en `git status` salvo `--ignored`).

---

## 3. Contradicciones encontradas

| ID | Afirmación original | Evidencia real | Corrección aplicada |
|---|---|---|---|
| C1 | `embla-carousel-react` no encontrado en `package.json` | Presente como dependencia de runtime en `package.json` | Corregido en `BASELINE_INVENTORY.md` y `FINAL_REPORT_00.1.md` |
| C2 | `tw-animate-css` no encontrado en `package.json` | Presente como dev dependency en `package.json` | Corregido en `BASELINE_INVENTORY.md` y `FINAL_REPORT_00.1.md` |
| C3 | `validatePasswordStrength` solo valida `length >= 8` | Valida longitud 8-128, mayúscula, minúscula, número, especial, contraseñas comunes, secuencias y repeticiones | Corregido en `BASELINE_INVENTORY.md` (R7) y `FINAL_REPORT_00.1.md` |
| C4 | CORS `origin: '*'` en todos los servicios | `chat-service` restringe orígenes vía `ALLOWED_ORIGINS` (sin wildcard); solo `tts-service` usa `Access-Control-Allow-Origin: '*'` | Corregido en `BASELINE_INVENTORY.md` (R5) y `FINAL_REPORT_00.1.md` |
| C5 | "No CSRF protection = vulnerabilidad confirmada" | No hay middleware CSRF, pero cookies son `httpOnly`, `SameSite=lax`, `secure` en prod; vulnerabilidad no demostrada sin PoE | Reclasificado de CONFIRMADO a PROBABLE en `BASELINE_INVENTORY.md` y `FINAL_REPORT_00.1.md` |
| C6 | SQLite >50 escrituras/seg = límite demostrado | Citado en quality audit S2, pero no hay benchmark reproducible en el repositorio | Reclasificado de CONFIRMADO a PROBABLE en `BASELINE_INVENTORY.md` (R2) |
| C7 | "Todos los datos del vector store se pierden al reiniciar" | `InMemoryVectorStore` es volátil, pero Qdrant Cloud persiste si `QDRANT_URL` está set; `bulkLoad` recarga chunks desde DB | Matizado en `BASELINE_INVENTORY.md` (R3) |
| C8 | Migración SQLite→PostgreSQL basta con cambiar 1 línea | Cambiar `provider` es necesario pero no suficiente sin validar tipos y migraciones existentes | Clasificado como tarea pendiente de compatibilidad en `BASELINE_INVENTORY.md` (R8) |

---

## 4. Hallazgos corregidos

| ID | Hallazgo | Clasificación | Archivo y ubicación | Evidencia concreta |
|---|---|---|---|---|
| R1 | JWT fallback inseguro en dev | CONFIRMADO | `src/lib/auth/index.ts:11-18` | `DEV_FALLBACK_SECRET` hardcodeado; `console.warn` en dev; `throw` en producción si falta `JWT_SECRET` |
| R2 | SQLite concurrencia >50 escrituras/seg | PROBABLE | `prisma/schema.prisma: datasource db` | Proveedor SQLite; límite citado en quality audit S2 sin benchmark reproducible |
| R3 | Vector store in-memory volátil | CONFIRMADO (parcial) | `src/lib/rag/vector-store.ts` | `Map` en memoria se pierde al reiniciar; Qdrant Cloud alternativa persistente; `bulkLoad` recarga desde DB |
| R4 | Ausencia de CSRF middleware | PROBABLE | `src/lib/auth/index.ts: setAuthCookies`; ausencia de middleware CSRF en `src/` | Cookies `httpOnly`, `SameSite=lax`, `secure` en prod; no hay middleware CSRF; vulnerabilidad no demostrada sin PoE |
| R5 | CORS configuración | CONFIRMADO (matizado) | `mini-services/chat-service/index.ts: cors.origin`; `mini-services/tts-service/server.py: _send_cors_headers` | Chat-service restringe orígenes (sin wildcard); tts-service usa `Access-Control-Allow-Origin: '*'` |
| R6 | LLM rate limiting por usuario | CONFIRMADO (ausencia) | `src/lib/llm/index.ts: chatCompletion` | `recordMetric` trackea tokens/costo pero no impide límites de solicitud ni presupuesto por usuario |
| R7 | Validación de contraseñas | CONFIRMADO (corregido) | `src/lib/auth/index.ts: validatePasswordStrength` | Valida longitud 8-128, mayúscula, minúscula, número, especial, contraseñas comunes, secuencias, repeticiones |
| R8 | Migración SQLite→PostgreSQL | PROBABLE | `prisma/schema.prisma: datasource db` | Comentario documenta cambio de 1 línea; 80+ modelos pueden tener tipos SQLite-specificos; migración no validada |
| R9 | Mercado Pago webhook + WebSocket JWT | CONFIRMADO (estático) | `src/app/api/billing/webhook/route.ts`; `src/lib/billing/mp-signature.ts`; `mini-services/chat-service/index.ts` | HMAC-SHA256 verificación con rotación y tolerancia ±300s; JWT verify en WebSocket; sin validación funcional con credenciales reales |

---

## 5. Hallazgos que permanecen pendientes

| ID | Hallazgo | Clasificación | Próxima comprobación necesaria |
|---|---|---|---|
| R2 | SQLite concurrencia >50 escrituras/seg | PROBABLE | Ejecutar benchmark reproducible en entorno aislado |
| R4 | CSRF vulnerabilidad demostrada | PROBABLE | Realizar prueba de concepto (PoE) en rutas mutantes (POST/PUT/PATCH) |
| R8 | Migración SQLite→PostgreSQL | PROBABLE | Ejecutar prueba de migración real con `prisma migrate` y validar tipos |
| R9 | Mercado Pago y WebSocket validación funcional | CONFIRMADO (estático) | Prueba de integración con entorno de sandbox de Mercado Pago y credenciales reales |
| T1-T3 | `tsc --noEmit`, `eslint .`, `vitest run` | PENDIENTE (histórico no reproducido) | Ejecutar en entorno con `node_modules` instalado |
| T4 | `next build` | PENDIENTE (no ejecutable) | Validar en entorno de CI/CD con dependencias instaladas y Prisma Client generado |

---

## 6. Resultados de pruebas reproducidas

**Ninguna prueba fue reproducida en esta iteración.**

| Comando | Directorio | Runtime/herramienta | Resultado | Código de salida | Fecha | Limitación |
|---|---|---|---|---|---|---|
| `tsc --noEmit` | — | — | No ejecutado | N/A | N/A | `node_modules` no instalado; instalación prohibida |
| `eslint .` | — | — | No ejecutado | N/A | N/A | `node_modules` no instalado; instalación prohibida |
| `vitest run` | — | — | No ejecutado | N/A | N/A | `node_modules` no instalado; instalación prohibida |
| `next build` | — | — | No ejecutado | N/A | N/A | Requiere `node_modules`, Prisma Client generado, env vars; no ejecutable sin cambios de entorno |

**Evaluación de seguridad para reejecución:**
- `tsc --noEmit`: seguro de ejecutar (solo lectura), pero requiere `node_modules`.
- `eslint .`: seguro de ejecutar (solo lectura), pero requiere `node_modules`.
- `vitest run`: seguro de ejecutar (usa DB de test aislada), pero requiere `node_modules`.
- `next build`: **no ejecutar** en esta iteración. Requiere generación de Prisma Client y posiblemente variables de entorno; ejecutarlo requeriría cambios de entorno fuera del alcance de auditoría.

**Nota:** Typecheck satisfactorio no equivale a build satisfactorio. Un `tsc --noEmit` exitoso no garantiza que `next build` complete sin errores.

---

## 7. Diferencias entre pruebas reproducidas y resultados históricos

| Comando | Resultado histórico (iteración 00) | Resultado Iteración 00.2 | Diferencia |
|---|---|---|---|
| `tsc --noEmit` | 0 errores (pasó) | No reproducido | Resultado marcado como histórico no reproducido (clase B) |
| `eslint .` | 0 errores, 2 warnings (pasó) | No reproducido | Resultado marcado como histórico no reproducido (clase B) |
| `vitest run` | 72/72 passing (pasó) | No reproducido | Resultado marcado como histórico no reproducido (clase B) |
| `next build` | No ejecutado | No ejecutable | Sin cambio; permanece como no ejecutable (clase D) |

**Clasificación de estados de verificación:**
- **A:** Ejecutado y reproducido en esta iteración — Ninguno.
- **B:** Ejecutado en iteración anterior, no reproducido — `tsc --noEmit`, `eslint .`, `vitest run`.
- **C:** No ejecutado — `playwright test`, `k6 run`, `prisma db push`, `prisma generate`, `seed`, `next dev`.
- **D:** No ejecutable por limitaciones del entorno — `next build`.

---

## 8. Archivos documentales modificados o creados

| Archivo | Acción | Cambios principales |
|---|---|---|
| `docs/audits/ITERATION_00_2_EVIDENCE_MATRIX.md` | Creado | Matriz completa: hallazgo → afirmación original → evidencia → resultado → clasificación → archivo/ubicación → estado de verificación |
| `docs/audits/BASELINE_INVENTORY.md` | Modificado | Corregidas C1-C2 (embla-carousel-react, tw-animate-css confirman presencia); matizado R2 (SQLite concurrencia → PROBABLE); matizado R3 (vector store no pierde todos los datos); matizado R4 (CSRF → PROBABLE, no vulnerabilidad demostrada); matizado R5 (CORS wildcard solo en tts-service); corregido R7 (validatePasswordStrength tiene más reglas); añadida nota sobre embla-carousel-react en dependencias |
| `docs/audits/BASELINE_TESTS.md` | Modificado | Añadida columna "Estado de verificación (Iteración 00.2)" con clases A/B/C/D; resultados de tsc/eslint/vitest marcados como históricos no reproducidos; añadidas secciones 8 (Limitaciones de la Iteración 00.2) y 9 (Decisiones Pendientes) |
| `FINAL_REPORT_00.1.md` | Modificado | Corregidas C1-C2 (embla-carousel-react, tw-animate-css); corregido R7 (validatePasswordStrength); matizado R4 (CSRF → Probable); matizado R5 (CORS); actualizada descripción de `src/lib/auth/index.ts`; añadidas secciones 8 (Limitaciones) y 9 (Decisiones Pendientes) |
| `FINAL_REPORT.md` | No modificado | Conservado intacto (restricción de la iteración) |
| `worklog.md` | No modificado | Conservado intacto (restricción de la iteración) |

---

## 9. Confirmación explícita de no modificación de código funcional

**Se confirma que NO se modificó ningún archivo funcional durante esta iteración.**

Los siguientes directorios y archivos permanecen sin cambios:
- `src/` — sin modificaciones
- `prisma/` — sin modificaciones
- `scripts/` — sin modificaciones
- `tests/` — sin modificaciones
- `mini-services/` — sin modificaciones
- `package.json` — sin modificaciones
- Lockfiles (`bun.lock`) — sin modificaciones
- Configuraciones funcionales — sin modificaciones

Todas las modificaciones se limitaron exclusivamente a:
- `docs/audits/BASELINE_INVENTORY.md`
- `docs/audits/BASELINE_TESTS.md`
- `FINAL_REPORT_00.1.md`
- `docs/audits/ITERATION_00_2_EVIDENCE_MATRIX.md` (nuevo)

No se crearon commits, no se hizo push, no se cambió de rama, no se fusionaron ramas, no se ejecutaron migraciones ni operaciones destructivas sobre bases de datos, no se modificaron variables de entorno, no se revelaron secretos, no se instalaron ni eliminaron dependencias.

---

## 10. Lista de requisitos para cerrar el baseline

| Requisito | Descripción | Estado |
|---|---|---|
| Reproducir `tsc --noEmit` | Ejecutar en entorno con `node_modules` instalado | Pendiente |
| Reproducir `eslint .` | Ejecutar en entorno con `node_modules` instalado | Pendiente |
| Reproducir `vitest run` | Ejecutar en entorno con `node_modules` instalado | Pendiente |
| Ejecutar `next build` | Validar en entorno de CI/CD con dependencias instaladas y Prisma Client generado | Pendiente |
| Benchmark SQLite concurrencia | Diseñar y ejecutar benchmark reproducible (>50 escrituras/seg) | Pendiente |
| Validar CSRF funcionalmente | Prueba de concepto (PoE) en rutas mutantes POST/PUT/PATCH | Pendiente |
| Validar migración SQLite→PostgreSQL | Ejecutar `prisma migrate` y validar compatibilidad de tipos en 80+ modelos | Pendiente |
| Validar Mercado Pago webhook funcionalmente | Prueba de integración con sandbox de Mercado Pago y credenciales reales | Pendiente |
| Validar WebSocket JWT funcionalmente | Prueba de integración con chat-service y credenciales reales | Pendiente |
| Documentar limitaciones finales | Incluir en documentos de auditoría las limitaciones de entorno encontradas | Completado (esta iteración) |

---

**Criterio de finalización:** La iteración se considera completada en lo que respecta a documentación y auditoría. Los hallazgos tienen evidencia verificable, las contradicciones están documentadas y corregidas, los resultados históricos están diferenciados de los reproducidos, el estado de Git está descrito correctamente, y no se modificó ningún archivo funcional. Sin embargo, varios requisitos de cierre del baseline permanecen pendientes de ejecución en un entorno con dependencias instaladas.

**No se declara la iteración aprobada por el simple hecho de haber generado los documentos.** La aprobación final requerirá la reproducción de las pruebas y la validación funcional de los hallazgos pendientes.
