# AXIOM — ITERACIÓN 00.2: MATRIZ DE EVIDENCIA

**Rama:** `audit/00-baseline-inventory`  
**Commit base:** `cb23ebc0df809a7f531a9f1107c4c4899f782be7`  
**Fecha:** 2026-11-29  
**Alcance:** Auditoría de contradicciones, validación de pruebas y corrección documental (Iteración 00.2).  
**Restricción:** No se modificó código funcional (`src/`, `prisma/`, `scripts/`, `tests/`, `mini-services/`, `package.json`, lockfiles).

---

## Leyenda de clasificación

| Clasificación | Significado |
|---|---|
| **CONFIRMADO** | Evidencia directa en código, configuración o ejecución reproducible. |
| **PROBABLE** | Evidencia parcial o indicios razonables, pero falta comprobación funcional. |
| **PENDIENTE** | No existe información suficiente para determinarlo. |

---

## Matriz de hallazgos

| ID | Afirmación original | Evidencia encontrada | Resultado de la revisión | Clasificación final | Archivo y ubicación | Estado de verificación |
|---|---|---|---|---|---|---|
| R1 | JWT fallback inseguro en dev si falta `JWT_SECRET` | `src/lib/auth/index.ts:11-18` — `DEV_FALLBACK_SECRET` hardcodeado; `console.warn` en dev; `throw` en producción si falta `JWT_SECRET` | Confirmado: el fallback existe y se usa en dev; es una advertencia, no una protección. En producción falla rápido. | CONFIRMADO | `src/lib/auth/index.ts:11-18` | Verificado por inspección estática del código |
| R2 | SQLite >50 escrituras/segundo causa `SQLITE_BUSY` | `prisma/schema.prisma: provider = "sqlite"`; `docs/QUALITY-AUDIT.md` (S2) menciona el límite | No hay benchmark reproducible en el repositorio. Es una limitación teórica/documentada, no un resultado medido. | PROBABLE | `prisma/schema.prisma: datasource db` | Pendiente de benchmark reproducible |
| R3 | Vector store: todos los datos se pierden al reiniciar | `src/lib/rag/vector-store.ts` — `InMemoryVectorStore` (Map en memoria, se pierde al reiniciar) vs `QdrantCloud` (persistente si `QDRANT_URL` está set). `bulkLoad` carga chunks desde DB al arranque. Los chunks/embeddings viven en el vector store, no en Prisma (no hay modelos `UserDocument`/`DocumentChunk` en `schema.prisma`). | Parcialmente confirmado: el índice en memoria es volátil, pero los documentos/chunks fuente pueden persistir en DB y recargarse vía `bulkLoad`. No es cierto que "todos los datos se pierdan" si solo el índice es volátil. | CONFIRMADO (parcial) | `src/lib/rag/vector-store.ts`; `prisma/schema.prisma` | Verificado por inspección estática |
| R4 | Ausencia de CSRF = vulnerabilidad general | No hay middleware CSRF en `src/` (búsqueda sin coincidencias). Las cookies de sesión son `httpOnly`, `SameSite=lax`, `secure` en producción (`src/lib/auth/index.ts: setAuthCookies`). No hay validación de origen en rutas API Next.js. | Ausencia de protección CSRF explícita confirmada. Mitigaciones parciales (SameSite=lax, cookies httpOnly). Vulnerabilidad no demostrada funcionalmente (no hay PoE). | PROBABLE | `src/lib/auth/index.ts: setAuthCookies`; ausencia de middleware CSRF en `src/` | Pendiente de análisis de rutas mutantes y PoE |
| R5 | CORS `origin: '*'` en WebSocket | `mini-services/chat-service/index.ts` — `ALLOWED_ORIGINS` desde env, por defecto `['http://localhost:3000', 'http://localhost:81']`, sin wildcard. `cors.origin` es lista, no `'*'`. `mini-services/tts-service/server.py` — `_send_cors_headers` usa `Access-Control-Allow-Origin: '*'`. | Contradicción corregida: chat-service restringe orígenes (no wildcard); tts-service usa wildcard. La afirmación general de "CORS `*`" es falsa para el chat-service. | CONFIRMADO (matizado) | `mini-services/chat-service/index.ts: cors.origin`; `mini-services/tts-service/server.py: _send_cors_headers` | Verificado por inspección estática |
| R6 | No existe rate limiting LLM | `src/lib/llm/index.ts` — `chatCompletion` registra métricas de tokens/costo (`recordMetric`) pero no impide límite de solicitudes por usuario ni presupuesto. No hay middleware de rate limiting en rutas API LLM. | Ausencia de rate limiting efectivo confirmada por inspección. Existe registro de uso, no control. | CONFIRMADO | `src/lib/llm/index.ts: chatCompletion` | Verificado por inspección estática |
| R7 | Contraseñas solo `length >= 8` | `src/lib/auth/index.ts: validatePasswordStrength()` — valida longitud 8-128, mayúscula, minúscula, número, especial, contraseñas comunes, secuencias y repeticiones. | La afirmación original ("solo length>=8") está desactualizada. El código actual aplica múltiples reglas de fortaleza. | CONFIRMADO (corregido) | `src/lib/auth/index.ts: validatePasswordStrength` | Verificado por inspección estática |
| R8 | Migración SQLite→PostgreSQL basta con cambiar una línea | `prisma/schema.prisma: datasource db { provider = "sqlite" }` — comentario dice "change `provider` to "postgresql" + `url` to DATABASE_URL". SQLite usa `cuid()`, `now()`, `@@index`; PostgreSQL requiere tipos compatibles, manejo de secuencias, posibles ajustes de migración. | Cambiar una línea es necesario pero no suficiente sin validar compatibilidad de tipos y migraciones existentes. Es una tarea pendiente de compatibilidad, no una operación validada. | PROBABLE | `prisma/schema.prisma: datasource db` | Pendiente de prueba de migración real |
| R9 | Mercado Pago webhook verificación de firmas | `src/app/api/billing/webhook/route.ts` — verifica `x-signature` HMAC-SHA256 si `MP_WEBHOOK_SECRET` está definido; en producción rechaza si falta el secreto. `src/lib/billing/mp-signature.ts` — implementación pura con tolerancia ±300s, variantes de manifest, rotación de secreto previo. WebSocket chat JWT en `mini-services/chat-service/index.ts` — verifica JWT en conexión, rechaza si no autenticado en 5s. | Confirmado estáticamente: verificación de firma implementada; JWT del WebSocket implementado. No se pudo reproducir una interacción real (no hay entorno de ejecución ni credenciales). | CONFIRMADO (estático) | `src/app/api/billing/webhook/route.ts`; `src/lib/billing/mp-signature.ts`; `mini-services/chat-service/index.ts` | Pendiente de validación funcional con credenciales reales |
| T1 | `tsc --noEmit`: 0 errores | Reportado en `BASELINE_TESTS.md` e `FINAL_REPORT_00.1.md` como ejecutado en iteración 00. `node_modules` no presente en el entorno actual; no reproducible en esta iteración. | Resultado histórico no reproducido. No hay evidencia de ejecución en esta iteración. | PENDIENTE (histórico no reproducido) | `BASELINE_TESTS.md` | No ejecutable sin `node_modules` |
| T2 | `eslint .`: 0 errores, 2 warnings | Reportado en `BASELINE_TESTS.md` e `FINAL_REPORT_00.1.md`. `node_modules` no presente; no reproducible. | Resultado histórico no reproducido. | PENDIENTE (histórico no reproducido) | `BASELINE_TESTS.md` | No ejecutable sin `node_modules` |
| T3 | `vitest run`: 72/72 passing | Reportado en `BASELINE_TESTS.md` e `FINAL_REPORT_00.1.md`. `node_modules` no presente; no reproducible. | Resultado histórico no reproducido. | PENDIENTE (histórico no reproducido) | `BASELINE_TESTS.md` | No ejecutable sin `node_modules` |
| T4 | `next build` ejecutable | No ejecutado en iteración 00 ni 00.1. Requiere `node_modules`, generación de Prisma Client y variables de entorno. No se ejecutó por restricciones del entorno. | No ejecutable en este entorno. | PENDIENTE (no ejecutable) | `package.json: scripts.build` | Pendiente de entorno con dependencias instaladas |

---

## Notas sobre el estado de Git

- Rama actual: `audit/00-baseline-inventory` (coincide con lo esperado).
- Commit base: `cb23ebc0df809a7f531a9f1107c4c4899f782be7` (coincide con lo esperado).
- `git status --short --untracked-files=all`: cinco archivos no rastreados (`??`): `FINAL_REPORT.md`, `FINAL_REPORT_00.1.md`, `docs/audits/BASELINE_INVENTORY.md`, `docs/audits/BASELINE_TESTS.md`, `worklog.md`.
- `git diff HEAD` y `git diff --cached`: sin diferencias (ningún archivo rastreado modificado).
- No hay archivos ignorados relevantes para el inventario más allá de `.env*` (en `.gitignore`).

---

## Definiciones (trazabilidad)

- **Archivo rastreado:** archivo que forma parte del índice de Git y del último commit (está versionado).
- **Archivo modificado:** archivo rastreado cuyo contenido en el directorio de trabajo difiere del commit HEAD (aparece en `git diff` o `git diff --cached`).
- **Archivo no rastreado:** archivo presente en el directorio de trabajo pero que no está bajo control de versiones de Git (aparece con `??` en `git status`). Su presencia no implica que esté versionado.
- **Archivo ignorado:** archivo excluido intencionalmente por Git mediante `.gitignore` (no aparece en `git status` salvo `--ignored`).
