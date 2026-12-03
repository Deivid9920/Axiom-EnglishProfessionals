# ITERACIÓN 00.4I — CONSOLIDACIÓN TÉCNICA, DEFINICIÓN REAL Y BACKLOG DE REMEDIACIÓN

**Repositorio:** Deivid9920/Axiom-EnglishProfessionals
**Rama:** `audit/00-baseline-inventory`
**Commit base:** `cb23ebc0df809a7f531a9f1107c4c4899f782be7`
**Tipo:** Consolidación técnica sobre evidencia obtenida en esta sesión (inspección estática + ejecuciones registradas en iteraciones previas).
**Entregable:** `docs/audits/ITERATION_00_4I_REMEDIATION_BACKLOG.md`

---

## 1. RESUMEN EJECUTIVO

Axiom es una aplicación **full-stack Next.js 16 (App Router) + React 19** que integra en un único despliegue la interfaz, la API REST y la lógica de dominio, con **Prisma 6 sobre SQLite** (`db/custom.db`, migrable a PostgreSQL), dos mini-servicios externos opcionales (chat Socket.IO y TTS) y un pipeline RAG con doble implementación (Qdrant o in-memory).

Esta iteración **no inicia refactorización ni correcciones**. Su propósito es producir una definición técnica coherente del estado real, contrastar la documentación histórica (`docs/audits/`, iteraciones 00.2–00.4H) contra el código actual, y convertir los hallazgos en un **backlog único operativo y priorizado** que permita cerrar la rama de auditoría.

### Conclusiones principales

1. **El código es más maduro que la documentación.** Múltiples hallazgos históricos están ya corregidos en el árbol de trabajo: verificación de firma HMAC en webhooks de Mercado Pago con ventana de rotación, CORS restringido en chat-service, rate limiting por IP/usuario, CSP estricta, credenciales semilla con hash Argon2id, tests unitarios amplios (249 casos en 25 archivos), CI con 6 jobs incluyendo escaneo de secretos y CodeQL.
2. **La documentación README está desactualizada** y sub-dimensiona el sistema: declara 23 grupos de endpoints (reales: 53 archivos `route.ts`, no equivalentes a grupos ni a métodos HTTP), 43 modelos Prisma (reales: 54), 2 roles / 26 permisos (reales: 4 roles / 29 permisos) y 72 pruebas unitarias (reales: 249 casos).
3. **El vector RAG es in-memory por defecto** y los embeddings son *mock* determinista (hash) salvo que se configuren `QDRANT_URL` y `HF_TOKEN`. Esto es una degradación elegante documentada, no un defecto, pero condiciona la funcionalidad RAG real en producción.
4. **Migraciones Prisma incompletas**: el esquema define 54 modelos; la migración init crea 43 tablas y la segunda migración (`20260901000000_drop_typing_translation_modules`) **elimina 4 tablas** (TypingText, TypingResult, TranslationExercise, TranslationResult) y redefine 2 sin crear ninguna nueva. Quedan 39 tablas tras ambas migraciones. 11 modelos faltan solo en la migración init (54 − 43 = 11): Institution, Group, GroupMember, IssuedDocument, EmailLog, SalesLead, PremiumDraft, ReviewItem, PracticeSession, BookSource, BookItem. Sumando las 4 tablas eliminadas por la segunda migración, **15 modelos del esquema no tienen tabla en ninguna migración versionada** (54 − 39 = 15). La BD real se construye con `db push`.
5. **El riesgo de base de datos en tests es real y está presente**: `tests/setup.ts` ejecuta `prisma db push --accept-data-loss` en `beforeAll` (líneas 20-34) apuntando a `db/test.db`; la mitigación existe (ruta explícita de test) pero la operación destructiva permanece.
6. **Endpoints sin protección CSRF** en métodos mutantes; mitigación parcial vía `sameSite: 'lax'`. También se detectó un segundo secreto de desarrollo *hardcodeado* como fallback de JWT en `src/lib/auth/index.ts` y en `mini-services/chat-service/index.ts`, simétrico al problema de credenciales de prueba.

---

## 2. ESTADO GIT OBSERVADO

### 2.1 Verificación inicial (antes de trabajar)

| Elemento | Valor | Método |
|---|---|---|
| Rama | `audit/00-baseline-inventory` | `git branch --show-current` |
| HEAD | `cb23ebc0df809a7f531a9f1107c4c4899f782be7` | `git rev-parse HEAD` |
| Coincidencia con lo esperado | **Sí** (rama y commit exactos) | Comparación |
| Staging (`--cached`) | Vacío | `git diff --cached` |
| Cambios rastreados | `bun.lock` modificado (+34/-3): pixi.js, docx, @types/earcut, @xmldom/xmldom, colord | `git diff` |
| No rastreados | 18 elementos: `%TEMP%/`, `FINAL_REPORT.md`, `FINAL_REPORT_00.1.md`, `worklog.md`, 15 archivos en `docs/audits/` | `git status --short -uall` |

Nota sobre `bun.lock`: el diff introduce dependencias relacionadas con PixiJS v8 (`pixi.js ^8.23.0`) y `docx`. **No se modificó, restauró ni regeneró**; coincide con los cambios aprobados en la iteración 00.3B y se conservan intactos.

### 2.2 Estado final (después de crear este informe)

Solo se ha creado un archivo nuevo: `docs/audits/ITERATION_00_4I_REMEDIATION_BACKLOG.md`. Sin cambios en código fuente, `package.json`, `bun.lock`, `prisma/schema.prisma` ni informes históricos. Sin commits.

---

## 3. DEFINICIÓN TÉCNICA REAL DE AXIOM

### 3.1 Arquitectura real (verificada)

```
Navegador (React 19, Tailwind 4, Recharts, PixiJS 8, Three/R3F)
   │  fetch JSON + cookie JWT (ax_access / ax_refresh)
   ▼
Next.js 16 App Router — un solo despliegue
   ├── src/proxy.ts ......... cabeceras de seguridad, CSP, rate limiting (sucesor de middleware en Next 16)
   ├── src/app/api .......... 53 archivos route.ts (REST)
   ├── src/app/page.tsx ..... SPA principal (~4.500 líneas)
   ├── src/app/{lab-isla,lab-r3f,verificar,verificar-inst}/  rutas auxiliares
   └── src/lib .............. dominio (auth, pedagogy, agents, events, rag, billing, llm, security...)
   │
   ├── Prisma 6 ───────────► SQLite db/custom.db (54 modelos)
   ▲
   ├── mini-services/chat-service :3003 ... Socket.IO, JWT, CORS restringido (opcional)
   └── mini-services/tts-service  :3004 ... Kokoro/Python, CORS wildcard (opcional)
```

Puntos verificados que **contradicen o matizan el README**:

| README afirma | Realidad verificada | Evidencia |
|---|---|---|
| 23 grupos de endpoints REST | **53 archivos `route.ts`** | `Get-ChildItem src/app/api -Recurse -Filter route.ts` |
| 43 modelos Prisma | **54 modelos** | `Select-String "^model " prisma/schema.prisma` |
| 2 roles, 26 permisos | **4 roles** (`STUDENT, COORDINADOR, MAESTRO, ADMIN`), **29 permisos** | `src/lib/types.ts:4`, `:7-49` |
| 72 pruebas unitarias | **249 casos en 25 archivos** | Conteo por archivo en `tests/unit/` |
| `src/lib/algorithms` et al. | Existen además: `adaptive`, `books`, `lil`, `memory`, `notifications`, `scoring`, `session`, `srs`, `world` | Listado de `src/lib` |
| "middleware" | Next.js 16 usa **`src/proxy.ts`** | Archivo presente y funcional |

### 3.2 Flujos principales (trazados)

1. **Autenticación**: `POST /api/auth` (login/registro) → Argon2id (`memoryCost 19456, timeCost 2`) → JWT `jose` HS256 (access 15 min, refresh 7 días) en cookies `httpOnly`, `secure` solo en producción, `sameSite: 'lax'` (`src/lib/auth/index.ts:180-189`). Existe `DEV_FALLBACK_SECRET` hardcodeado usado si `JWT_SECRET` no está definido fuera de producción.
2. **Autorización (RBAC)**: `ROLE_PERMISSIONS` (4 roles × 29 permisos) verificado por endpoint vía `hasPermission`; herramientas de agentes verifican permiso antes de ejecutar y auditan denegaciones (`src/lib/agents/orchestrator.ts:44-64`).
3. **Aprendizaje inmersivo**: sesión por etapas → motor IRT (theta) → `SessionEvaluation` con theta antes/después; vocabulario con FSRS (`ReviewSchedule`); gating de dominio por sesiones + checkpoint.
4. **Evaluación algorítmica determinista**: tecleo (WPM/precisión), traducción (BLEU + Levenshtein + similitud) y pronunciación (Web Speech API + token similarity). Funciona sin proveedor LLM.
5. **Agentes (5)**: `ai_tutor`, `learning`, `analytics`, `product`, `engineering`, registrados en `agents.ts` y despachados por `AgentOrchestrator`, que crea `AgentRun`, ejecuta tools con RBAC y audita cada llamada en `AgentToolCall`.
6. **Eventos**: bus in-process que **persiste cada evento en `SystemEvent` antes de emitirlo** (`src/lib/events/index.ts:31`), habilitando auditoría y replay. 15 eventos en `SYSTEM_EVENTS`.
7. **RAG**: ingesta de documentos → chunking → `indexChunk` → vector store (Qdrant si `QDRANT_URL`, si no in-memory). Embeddings: BGE-M3 real si `HF_TOKEN`, si no **hash mock determinista de 256 dims**.
8. **LLM**: `src/lib/llm/index.ts` — OpenRouter si `OPENROUTER_API_KEY` (DeepSeek V4 flash por defecto), si no proxy `z-ai-web-dev-sdk`. Incluye estimación de coste en centavos MXN.
9. **Facturación**: planes, suscripciones, webhook Mercado Pago con verificación HMAC-SHA256 (`src/lib/billing/mp-signature.ts`), tolerancia anti-replay ±300 s y rotación de secreto (`MP_WEBHOOK_SECRET_PREVIOUS`).
10. **Proxy de seguridad** (`src/proxy.ts`): CSP sin `unsafe-eval` en producción, HSTS, `X-Frame-Options: DENY`, rate limiting login 5/15 min y API 60/min **solo en producción**.

---

## 4. INVENTARIO DE MÓDULOS Y RESPONSABILIDADES

### 4.1 `src/lib` (dominio)

| Módulo | Archivos | Responsabilidad verificada |
|---|---|---|
| `auth/` | 1 | Argon2id, JWT, cookies, RBAC (`hasPermission`) |
| `pedagogy/` | varios | IRT theta, CEFR, umbrales |
| `algorithms/` | 1 (508 lín.) | BLEU, Levenshtein, similitud fonética |
| `agents/` | 3 (1.315 lín.) | 5 agentes, orquestador, capa de tools con RBAC y auditoría |
| `events/` | 1 (167 lín.) | Bus + persistencia `SystemEvent`, 15 eventos |
| `rag/` | 2 (561 lín.) | Ingesta/retrieval + vector store dual (Qdrant/in-memory) |
| `llm/` | 1 (381 lín.) | Abstracción OpenRouter/z-ai, costeo, embeddings |
| `billing/` | 5 (1.693 lín.) | Planes, suscripciones, dunning, renovación, conciliación, webhook MP |
| `security/` | 1 (133 lín.) | Rate limiting in-memory (token bucket por IP/usuario) |
| `books/` | 12 (2.129 lín.) | Bancos de contenido curricular (`banks_a/b/c.ts`) |
| `observability.ts` | 1 | Logger JSON, auditoría, tracer (Noop por defecto, OTLP por env) |
| `world/`, `srs/`, `session/`, `memory/`, `adaptive/`, `lil/`, `notifications/`, `coordinator.ts`, `issued-docs.ts`, `error-capture.ts`, `answer-check.ts`, `brand.ts`, `utils.ts`, `types.ts`, `db.ts` | — | Mundo 2D, repaso espaciado, sesiones, memoria de agente, ejercicios adaptativos, etc. |

### 4.2 `src/app/api` — 53 archivos `route.ts`

`auth`, `modules`, `reading`, `typing`, `translation`, `voice`, `tts`, `progress`, `curriculum`, `placement`, `session`, `srs`, `learning-mode`, `agents`, `documents`, `knowledge/vocab`, `profile`, `billing` (+ `auto-renew`, `preapproval`, `webhook`, `dev-success`, `cron/renewals`), `admin/*` (users, audit, errors, flags, metrics, user-stats, billing-metrics, emails, emails/[id]/retry, issued-docs, issued-docs/revoke, issued-docs/reinstate, institutions/verify, billing/reconcile), `coordinator/*` (groups, groups/[id], members, members/bulk, metrics, institutions), `institutions/lookup`, `issued-docs/issue`, `premium/*` (drafts, report, review-item), `sales-lead`, `adaptive/*` (exercise, plan), `verify/[folio]`.

Nota: 53 es el conteo de archivos `route.ts`, no de grupos de endpoints ni de métodos HTTP; un solo `route.ts` puede exponer varios métodos (GET, POST, PUT, DELETE, etc.).

### 4.3 Frontend

`src/app/page.tsx` (~4.536 líneas) como SPA monolítica; componentes de mundo: `overworld2d.tsx` (1.256), `worldmap2d.tsx` (993), `scene3d.tsx` (859), `landscape3d.tsx` (635), `premium-studio.tsx` (1.001), `coordinator-view.tsx` (581), `ui/` (48 componentes shadcn/Radix), `world/` (14). Rutas auxiliares: `lab-isla`, `lab-r3f`, `verificar/[folio]`, `verificar-inst`.

---

## 5. INVENTARIO DE TECNOLOGÍAS (relevante para decisiones)

| Categoría | Tecnología | Versión verificada | Nota |
|---|---|---|---|
| Framework | Next.js | ^16.1.1 | Proxy en lugar de middleware |
| UI | React 19, Tailwind 4, shadcn/Radix | — | Sistema de diseño propio `--ax-*` |
| 3D/2D | three 0.180.0, @react-three/fiber 9, pixi.js 8.23.0 | — | Añadidos en `bun.lock` modificado |
| ORM/DB | Prisma ^6.11.1 (package.json), cliente generado 6.19.3, SQLite | — | 54 modelos, 2 migraciones; versión declarada ≠ versión instalada/generada |
| Auth | argon2 0.44, jose 6.2 | — | Argon2id + JWT HS256 |
| Validación | zod 4.0.2 | — | En endpoints |
| Estado | zustand 5, @tanstack/react-query 5 | — | — |
| Tests | vitest 4.1.10, playwright 1.61.1, k6 | — | 249 unitarios, 18 e2e |
| LLM | z-ai-web-dev-sdk 0.0.18, OpenRouter (fetch) | — | Híbrido por variable de entorno |
| Runtime | Bun 1.3.x (principal), Node 24 (alternativo) | — | Lockfile bun + package-lock residual |
| CI | GitHub Actions, Bun 1.3.14 | — | 6 jobs: lint, unit, e2e, dependency-audit, secret-scan, codeql, forbidden-artifacts, load-tests |

---

## 6. ESTADO DE IMPLEMENTACIÓN POR DOMINIO

Clasificación: **COMPLETA** (verificada y funcional), **PARCIAL** (implementada con limitaciones/degradación), **SIMULADA** (mock/determinista sin proveedor real), **AUSENTE** (no encontrada).

| Dominio | Estado | Evidencia |
|---|---|---|
| Auth email/password + JWT + cookies | COMPLETA | `src/lib/auth/index.ts` |
| RBAC granular (4 roles × 29 permisos) | COMPLETA | `src/lib/types.ts`, `orchestrator.ts` |
| Motor pedagógico IRT + CEFR + FSRS | COMPLETA | `src/lib/pedagogy`, `srs/`; tests `irt.test.ts` (9), `fsrs.test.ts` (11) |
| Evaluación tipificación/traducción/pronunciación | COMPLETA (determinista) | `src/lib/algorithms`, tests `answer-check` (12) |
| Chat IA conversacional con LLM real | PARCIAL | Requiere `OPENROUTER_API_KEY`; si no, proxy dev / respuestas de respaldo |
| RAG con vectores reales | PARCIAL / SIMULADA | Qdrant real si `QDRANT_URL`; si no, in-memory; embeddings mock hash si no `HF_TOKEN` |
| Agentes (5) con orquestación y auditoría | COMPLETA | `agents.ts` (5 `registerAgent`), `orchestrator.ts`, tests `coordinator.test.ts` (20) |
| Bus de eventos persistente | COMPLETA | `events/index.ts`, `events.test.ts` (6) |
| Facturación, planes, suscripciones | COMPLETA | `billing/`, tests `billing` (10), `dunning` (4), `renewal-*` (22) |
| Webhook Mercado Pago con firma HMAC | COMPLETA | `mp-signature.ts`, tests `mp-signature` (12) + `-http` (6) |
| Verificación institucional / documentos emitidos | COMPLETA | `issued-docs`, `admin/institutions/verify` |
| Mini-servicio chat (Socket.IO, JWT, CORS restringido) | COMPLETA | `chat-service/index.ts` |
| Mini-servicio TTS (Kokoro) | PARCIAL | CORS wildcard `*`; fallback a Web Speech API |
| Observabilidad / trazas | PARCIAL | Tracer Noop por defecto; OTLP solo si `OTEL_EXPORTER_OTLP_ENDPOINT` |
| Migraciones Prisma completas | AUSENTE/PARCIAL | 54 modelos, 43 tablas en migración init |
| Tests de carga ejecutados en CI | PARCIAL | Solo validación de sintaxis (esbuild), no ejecución real |

---

## 7. HALLAZGOS HISTÓRICOS: CONFIRMADOS, DESCARTADOS Y NO DETERMINADOS

Metodología: cada pendiente histórico de las iteraciones 00.2–00.4H se contrastó contra el árbol de trabajo actual. "Histórico" = afirmación de un informe previo; "actual" = verificación en código.

### 7.1 Pendientes históricos resueltos (DESCARTADOS como problemas vigentes)

| Pendiente histórico | Origen | Estado actual | Evidencia |
|---|---|---|---|
| Base de datos NO se versiona | 00.2 | **DESCARTADO** | `git ls-files db` → solo `db/.gitkeep`; `git check-ignore db/custom.db` → `.gitignore:58 *.db` |
| Documentos de usuario NO versionados | 00.2 | **DESCARTADO** | Job `forbidden-artifacts` en CI verifica `^db/`, `*.db`, `^storage/` |
| Migraciones versionadas | 00.2 (afirmaba "ausentes") | **Parcialmente descartado** | Existen 2 migraciones (`20260817220625_init`, `20260901000000_drop_typing_translation_modules`) pero **incompletas** (ver 7.2) |
| CORS wildcard en chat-service | 00.2 | **DESCARTADO** | `chat-service/index.ts:15-16` restringe por `ALLOWED_ORIGINS` |
| Credenciales semilla en claro | 00.2 | **DESCARTADO (como defecto)** | `scripts/seed.ts:234` usa `hashPassword('axiom12345')` → hash Argon2id. El valor en claro persiste como **dato de demo**, ver AX-CRED-01 |
| Rate limiting inexistente | 00.2 | **DESCARTADO** | `src/proxy.ts` (login 5/15 min, API 60/min en producción) + `security/rate-limiter.ts` |
| CSP permisiva | 00.2 | **DESCARTADO** | `src/proxy.ts`: `unsafe-eval` solo en desarrollo |
| Webhook MP sin verificación | 00.2 | **DESCARTADO** | `src/lib/billing/mp-signature.ts` (HMAC-SHA256, anti-replay ±300 s, rotación) |
| Contraseña en texto plano en tests unitarios | 00.4F | **DESCARTADO** | Tests crean `passwordHash`; solo E2E y k6 usan credenciales de demo |

### 7.2 Hallazgos CONFIRMADOS vigentes

| ID | Dominio | Archivo:línea | Evidencia | Impacto |
|---|---|---|---|---|
| AX-CRED-01 | Seguridad | `tests/e2e/coordinator.spec.ts:11-12`, `learning-flow.spec.ts:9-10`, `tests/load/api-load.js:49-50` | `admin@axiom.mx` / `axiom12345` hardcodeados en 3 archivos rastreados | Credenciales admin conocidas en repo; reutilizables si el usuario demo existe en producción |
| AX-SEC-JWT-02 | Seguridad | `src/lib/auth/index.ts:10,29`; `mini-services/chat-service/index.ts:21` | Segundo secreto *hardcodeado* `axiom-dev-secret-DO-NOT-USE-IN-PRODUCTION-32chars-min` como fallback | Riesgo crítico **solo** cuando se dan simultáneamente: (1) entorno no producción, (2) `JWT_SECRET` no definido, (3) atacante conoce el secreto hardcodeado. En producción el código lanza error fatal si falta `JWT_SECRET`. |
| AX-CSRF-03 | Seguridad | `src/lib/auth/index.ts:185`; ausencia en `src/app/api/` | Cookies `sameSite: 'lax'`, sin tokens CSRF ni validación `Origin`/`Referer` en mutantes | CSRF posible en cambio de contraseña/perfil/acciones admin |
| AX-CORS-04 | Seguridad | `mini-services/tts-service/server.py:152` | `Access-Control-Allow-Origin: *` en TTS, frente a CORS restringido en chat | Inconsistencia entre servicios; TTS accesible desde cualquier origen. **No calificado como vulnerabilidad**: no se verificó exposición de datos, autenticación ni uso de credenciales en el servicio TTS. |
| AX-DB-PUSH-05 | Persistencia/Tests | `tests/setup.ts:20-34` | `execSync("... db push --skip-generate --accept-data-loss")` en `beforeAll` sobre `db/test.db` | Operación destructiva repetida por archivo de prueba; riesgo mitigado por ruta explícita, pero frágil |
| AX-DB-MIG-06 | Persistencia | `prisma/migrations/20260817220625_init/migration.sql` (43 tablas) vs `schema.prisma` (54 modelos) | Faltan 11 tablas solo en la migración init (54 − 43 = 11): Institution, ReviewItem, PracticeSession, BookSource, BookItem, SalesLead, PremiumDraft, Group, GroupMember, IssuedDocument, EmailLog. Sumando las 4 tablas eliminadas por la segunda migración, 15 modelos no tienen tabla en ninguna migración versionada (54 − 39 = 15). | `prisma migrate deploy` en limpio no crea el esquema completo; solo `db push` funciona |
| AX-PRISMA-07 | Persistencia | `src/lib/db.ts:1-15` | `new PrismaClient({ log: ['query'] })` + singleton en `globalThis` | El cliente generado lee `DATABASE_URL` desde `fromEnvVar` al cargar el módulo: si el entorno cambia después, la instancia mantiene la URL original (causa raíz probable de 00.4G/4H) |
| AX-ENV-DB-08 | Config | `.env` (no versionado) | `DATABASE_URL=file:/home/z/my-project/axiom-v7-extracted/db/custom.db` ruta Linux inexistente en Windows | Cualquier proceso que lea `.env` falla o apunta a ruta fantasma |
| AX-ENV-SET-09 | Config | `.env`, `.env.example` | Faltan en `.env`: `OPENROUTER_API_KEY`, `HF_TOKEN`, `QDRANT_URL/API_KEY`, `MERCADO_PAGO_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET*`, `ENABLE_DEV_BILLING`, `OTEL_*` | Sin estas variables LLM/RAG/pagos degradan a modo dev |
| AX-E2E-DB-10 | Tests/CI | `playwright.config.ts:33` (`env -u DATABASE_URL bun run dev`), `.github/workflows/ci.yml` (job e2e define `DATABASE_URL: file:./db/test.db`) | El servidor E2E arranca sin `DATABASE_URL` explícita; el e2e escribe en `db/custom.db` (`coordinator.spec.ts:18-19`) | Destino efectivo de BD en CI **NO DETERMINADO**; divergencia test.db (workflow) vs custom.db (spec) |
| AX-K6-11 | Tests | `.github/workflows/ci.yml` (job `load-tests`: solo esbuild), `tests/load/api-load.js` | Nunca se ejecuta contra servidor; usa credenciales demo | Rendimiento real **NO DETERMINADO** |
| AX-LINT-13 | Calidad | Resultado histórico 00.4E: 2 errores (`react-hooks/set-state-in-effect` en `page.tsx:1695`, `overworld2d.tsx:329`) + 9 advertencias | Persistente entre 00.4B y 00.4E | No rompe build (errores de lint no bloquean `next build`) pero indica renders en cascada |
| AX-ARCH-14 | Arquitectura | `src/app/page.tsx` (~4.536 líneas); `overworld2d.tsx` (1.256) | Monolito SPA | Mantenibilidad y testeabilidad de UI muy reducidas |
| AX-LAB-15 | Arquitectura | `src/app/lab-isla/page.tsx`, `src/app/lab-r3f/page.tsx` | Sin enlaces desde la UI (solo se referencian entre sí) | Rutas huérfanas accesibles públicamente |
| AX-RATE-16 | Escalabilidad | `src/lib/security/rate-limiter.ts:12` (`new Map`) | Rate limiting in-memory | En despliegue multi-instancia el límite es por proceso; no compartido |
| AX-TRACE-17 | Observabilidad | `src/lib/observability.ts:93,152` | `NoopSpan` por defecto | Sin trazas distribuidas salvo `OTEL_EXPORCER_OTLP_ENDPOINT` |

### 7.3 Pendientes NO DETERMINADOS

- **AX-TSC-12**: los 26 errores de TypeScript provienen de 00.4B y podrían estar ya resueltos si el fallo fue de generación de cliente Prisma. **No reejecutado**: requiere `prisma generate` + `tsc --noEmit` para confirmar o descartar.
- **AX-E2E-DB-10**: destino real de la BD del servidor E2E en CI. Requiere ejecución en CI.
- **AX-DB-PUSH-05**: si `db push` afecta realmente `custom.db` depende de la resolución de `DATABASE_URL` y del CWD; el código fuerza `db/test.db`, lo que sugiere aislamiento, pero no se verificó empíricamente.
- **Rendimiento/escalabilidad** (AX-K6-11, AX-RATE-16): sin datos medidos.
- **Cobertura de pruebas**: sin informe de cobertura ejecutado.

---

## 8. CAUSAS RAÍZ CONSOLIDADAS

| CR | Descripción | Tareas derivadas |
|---|---|---|
| CR-1 | **Secretos y credenciales gestionados como constantes de código** en lugar de variables de entorno obligatorias | AX-CRED-01, AX-SEC-JWT-02 |
| CR-2 | **Las migraciones no se mantienen sincronizadas con el esquema**; el flujo real es `db push` | AX-DB-MIG-06 |
| CR-3 | **La configuración de tests depende del CWD y del entorno de shell** en lugar de valores explícitos y aislados | AX-DB-PUSH-05, AX-E2E-DB-10, AX-ENV-DB-08 |
| CR-4 | **Sin verificación de origen en endpoints mutantes** (se confía en `sameSite` como única barrera) | AX-CSRF-03 |
| CR-5 | **Degradación elegante sin señalización explícita**: RAG/LLM/TTS funcionan en modo reducido y el usuario no siempre percibe la diferencia | AX-ENV-SET-09 (relacionado con estado PARCIAL del RAG) |
| CR-6 | **Crecimiento orgánico del frontend** sin extracción de módulos | AX-ARCH-14, AX-LAB-15 |

---

## 9. BACKLOG CONSOLIDADO Y PRIORIZADO

**21 tareas.** Severidad: CRÍTICA / ALTA / MEDIA / BAJA. Prioridad: P1 (bloqueante de release) … P4 (higiene).

### P1 — Seguridad y secretos

**T-01 · Eliminar fallback de JWT hardcodeado** *(AX-SEC-JWT-02, CR-1)*
Severidad: **CRÍTICA**. Causa raíz: CR-1. Archivos: `src/lib/auth/index.ts`, `mini-services/chat-service/index.ts`.
Acción: en ausencia de `JWT_SECRET`, **fallar el arranque** en todos los entornos (no solo producción) o exigir valor obligatorio.
Criterio de aceptación: no existe ninguna constante de secreto en el código; el servicio se niega a arrancar sin `JWT_SECRET`.
Validación: `git grep` del valor conocido + prueba de arranque sin variable.

**T-02 · Mover credenciales de demo fuera del código rastreado** *(AX-CRED-01, CR-1)*
Severidad: **ALTA**. Archivos: `tests/e2e/coordinator.spec.ts`, `learning-flow.spec.ts`, `tests/load/api-load.js`.
Acción: leer de variables de entorno (`E2E_ADMIN_EMAIL/PASSWORD`, `LOAD_ADMIN_*`) con fallback documentado solo en desarrollo.
Criterio de aceptación: ninguna credencial literal en archivos rastreados; `secret-scan` en CI limpio.
Validación: Gitleaks sobre historial + árbol.

**T-03 · Protección CSRF en endpoints mutantes** *(AX-CSRF-03, CR-4)*
Severidad: **ALTA**. Archivos: `src/app/api/**` (POST/PUT/DELETE), `src/proxy.ts`.
Acción: validar `Origin`/`Referer` contra lista blanca, o doble cookie + token; evaluar `sameSite: 'strict'`.
Criterio de aceptación: toda ruta mutante rechaza solicitudes sin origen válido.
Validación: prueba de concepto CSRF + tests de regresión.

**T-04 · Unificar CORS de mini-servicios** *(AX-CORS-04)*
Severidad: **MEDIA-ALTA**. Archivos: `mini-services/tts-service/server.py`, `mini-services/chat-service/index.ts`.
Acción: restringir orígenes por `ALLOWED_ORIGINS` en ambos.
Criterio de aceptación: ningún `Access-Control-Allow-Origin: *` en servicios.

### P1 — Persistencia

**T-05 · Completar las migraciones Prisma** *(AX-DB-MIG-06, CR-2)*
Severidad: **ALTA**. Archivos: `prisma/schema.prisma`, `prisma/migrations/`.
Acción: generar una migración que cree las 11 tablas ausentes de la migración init (y considere las 4 eliminadas por la segunda migración) y verificar `migrate reset` sobre BD limpia.
Criterio de aceptación: `prisma migrate deploy` desde cero produce las 54 tablas.
Validación: restaurar esquema en `db/migrate-check.db` temporal.

**T-06 · Aislar la BD de pruebas unitarias** *(AX-DB-PUSH-05, CR-3)*
Severidad: **ALTA**. Archivos: `tests/setup.ts`.
Acción: eliminar `--accept-data-loss`; usar `db/test-${pid}.db` o directorio temporal; validar que la URL esté dentro del árbol de pruebas antes de cualquier operación.
Criterio de aceptación: el setup no ejecuta nunca un comando destructivo y no puede apuntar fuera del sandbox de pruebas.

### P2 — Pruebas, CI/CD y configuración

**T-07 · Hacer determinista la BD del servidor E2E** *(AX-E2E-DB-10, CR-3)*
Severidad: **ALTA**. Archivos: `playwright.config.ts`, `.github/workflows/ci.yml`, `tests/e2e/*.spec.ts`.
Acción: pasar `DATABASE_URL` explícita al `webServer` y usar la misma ruta en specs y workflow (o BD dedicada por worker).
Criterio de aceptación: el servidor E2E y los specs comparten una única ruta documentada.

**T-08 · Sincronizar `.env` de desarrollo** *(AX-ENV-DB-08, AX-ENV-SET-09, CR-3)*
Severidad: **MEDIA**. Archivos: `.env` (local, no versionado), `.env.example`.
Acción: `DATABASE_URL` relativa (`file:../db/custom.db` según convención del proyecto) y declarar el resto de variables.
Nota: `.env` está ignorado por git; el cambio es local y no rompe el lockfile ni el schema.

**T-09 · Resolver el baseline de `tsc --noEmit`** *(AX-TSC-12)*
Severidad: **ALTA** si persiste. Archivo: informe 00.4B.
Acción: ejecutar `prisma generate` y `tsc --noEmit`; confirmar si los 26 errores persisten o eran artefactos de generación.
Criterio de aceptación: `bun run typecheck` con 0 errores, registrado como ejecutado.

**T-10 · Cerrar los diagnósticos ESLint** *(AX-LINT-13)*
Severidad: **BAJA-MEDIA**. Archivos: `src/app/page.tsx:1695`, `src/components/overworld2d.tsx:329`, 6 directivas obsoletas.
Acción: corregir `set-state-in-effect` y limpiar directivas sin efecto.

**T-11 · Ejecutar k6 contra entorno de staging** *(AX-K6-11)*
Severidad: **BAJA**. Acción: ejecutar la prueba real y fijar umbrales; documentar por qué sigue fuera de CI.

### P3 — Arquitectura y mantenibilidad

**T-12 · Extraer vistas de `page.tsx`** *(AX-ARCH-14, CR-6)*
Severidad: **MEDIA**. Archivos: `src/app/page.tsx`.
Acción: extraer a componentes por pestaña/vista con tests de regresión incremental.
Criterio: `page.tsx` por debajo de ~1.000 líneas con cobertura preservada (249 casos).

**T-13 · Decidir el destino de las rutas lab** *(AX-LAB-15)*
Severidad: **BAJA**. Archivos: `src/app/lab-isla`, `src/app/lab-r3f`.
Acción: enlazar, proteger o eliminar; documentar la decisión.

### P3 — Escalabilidad y observabilidad

**T-14 · Rate limiting compartido** *(AX-RATE-16)*
Severidad: **MEDIA** (solo multi-instancia). Opciones: Redis/Upstash o límite por usuario en BD.

**T-15 · Activar tracer OTLP** *(AX-TRACE-17)*
Severidad: **BAJA**. Documentar endpoint o mantener Noop conscientemente.

### P4 — Documentación

**T-16 · Corregir el README** *(desactualizaciones §3.1)*
Severidad: **MEDIA** (impacto en incorporación). Acción: 53 endpoints, 54 modelos, 4 roles/29 permisos, 249 casos; añadir rutas `/verificar*` y roles COORDINADOR/MAESTRO.

**T-17 · Registrar el estado real de RAG/LLM/TTS** *(CR-5)*
Severidad: **MEDIA**. Documentar qué ocurre sin `HF_TOKEN`/`QDRANT_URL`/`OPENROUTER_API_KEY` y cómo se advierte al usuario.

**T-18 · Publicar guía de runtimes** (Bun vs Node, Bun 1.3.14 en CI vs lockfile)
Severidad: **BAJA**.

**T-19 · Limpieza del repositorio: binarios y doble lockfile**
Severidad: **BAJA**. Revisar `package-lock.json` (duplica `bun.lock`), artefactos versionados y scripts de evidencia R17-R43.

**T-20 · Publicar el baseline en git**
Severidad: **BAJA**. `docs/audits/` está sin trackear: añadir los informes al control de versiones.

**T-21 · Registrar en git la bitácora de sesión**
Severidad: **BAJA**. `worklog.md` sin trackear.

### 9.1 Distribución por prioridad y severidad

| Prioridad | Tareas | Severidad predominante |
|---|---|---|
| P1 | T-01…T-06 (6) | CRÍTICA/ALTA |
| P2 | T-07…T-11 (5) | ALTA/MEDIA |
| P3 | T-12…T-15 (4) | MEDIA |
| P4 | T-16…T-21 (6) | MEDIA/BAJA |
| **Total** | **21** | |

### 9.2 Dependencias entre tareas

```
T-01, T-02  ──► (independientes, ambas de CR-1)
T-05 ──► T-09   (prisma generate resuelve el error PrismaClient de tsc)
T-06 ──► T-07   (mismo patrón de aislamiento de BD)
T-03 (independiente)
T-04 (independiente)
T-09 ──► T-16   (el README debe reflejar el typecheck real)
T-12 ──► T-10   (al extraer componentes reaparecen/limpiean directivas eslint)
```

---

## 10. PRUEBAS: EJECUTADAS, NO EJECUTADAS Y BLOQUEADAS

### 10.1 Ejecutadas por esta iteración

**Ninguna prueba automatizada.** Esta iteración se restringió a inspección estática y comandos Git de solo lectura. Los conteos de tests (249 casos en 25 archivos unitarios; 18 casos e2e) provienen de **conteo estático de sentencias `it(/test(`**, no de ejecución.

### 10.2 Resultados históricos (NO reejecutados aquí)

| Prueba | Resultado histórico | Fuente |
|---|---|---|
| ESLint | 2 errores, 9 advertencias, exit 1 (55.6 s, 309 archivos) | 00.4E |
| `tsc --noEmit` | 26 errores (17 × PrismaClient, 9 × propiedades inexistentes) | 00.4B |
| Prisma client | 54 modelos generados correctamente | 00.4D |
| Aislamiento de BD | Análisis estático, sin ejecución | 00.4F |

### 10.3 Bloqueadas y motivo

| Prueba | Motivo | Qué se necesita |
|---|---|---|
| `bun run test:unit` | Escribe en `db/test.db` y ejecuta `db push` | Autorización explícita + BD aislada (T-06) |
| `bun run test:e2e` | Escribe en `db/custom.db`, arranca servidor | Autorización + destino de BD determinista (T-07) |
| `k6` | requiere servidor + BD de staging | Entorno de staging |
| `prisma db push` / `migrate` | Modifica datos persistentes | Prohibido en esta iteración |
| `bun run typecheck` | Podría requerir `prisma generate` (modifica `node_modules`) | Ejecutar en iteración de remediación |

---

## 11. RIESGOS CRÍTICOS ABIERTOS

1. **AX-SEC-JWT-02 (CR-1)** — forge de tokens posible si `JWT_SECRET` falta. Bloqueante de despliegue.
2. **AX-DB-MIG-06 (CR-2)** — un `prisma migrate deploy` en limpio no construye el esquema; solo `db push` lo hace. Bloqueante de cualquier flujo de despliegue basado en migraciones.
3. **AX-TSC-12 (estado desconocido)** — si los 26 errores persisten, `bun run build` falla (`next.config.ts` tiene `ignoreBuildErrors: false`).

---

## 12. CONDICIONES PARA CERRAR EL BASELINE

La rama `audit/00-baseline-inventory` puede declararse **baseline consolidado** cuando:

1. Este documento esté versionado en git.
2. Las contradicciones internas estén corregidas o explícitamente clasificadas como no determinadas.
3. El inventario y el backlog estén revisados.
4. El documento esté listo para versionarse.

Las tareas de remediación (T-01…T-21) son criterios de aceptación de las **etapas posteriores** (E1–E4), no condiciones para cerrar la rama de auditoría. La rama **no se declara cerrada automáticamente** por este informe.

---

## 13. PROPUESTA DE SIGUIENTES ETAPAS

| Etapa | Contenido | Requisito |
|---|---|---|
| **E1 — Endurecimiento inmediato** | T-01, T-02, T-04 | Bajo riesgo; sin migración de datos |
| **E2 — Esquema y tests** | T-05, T-06, T-07, T-09, T-10 | Requiere BD aislada y ejecución controlada |
| **E3 — Arquitectura** | T-03, T-12, T-13, T-14, T-15 | Cambios mayores; pruebas de regresión |
| **E4 — Documentación y operación** | T-08, T-11, T-16…T-21 | Paralelizable |

---

## 14. LIMITACIONES DE EVIDENCIA

- **Ninguna prueba automatizada se ejecutó en esta iteración.** Todos los resultados de test provienen de informes históricos.
- Los 26 errores de `tsc` provienen de 00.4B y **podrían estar ya resueltos**; no se verificó sin `prisma generate`.
- El destino efectivo de la BD del servidor E2E en CI es **NO DETERMINADO** (T-07).
- El rendimiento (k6) y la cobertura son **NO DETERMINADOS**.
- El comportamiento multi-instancia del rate limiter es **inferencia** arquitectónica.
- No se inspeccionaron: `mini-services/tts-service/server.py` completo, `src/lib/pedagogy/*` línea a línea, ni los 65 scripts de evidencia `rNN_*`. Se clasifican como fuera del alcance de esta iteración.

---

## 15. ESTADO FINAL RECOMENDADO DE LA RAMA

| Elemento | Valor |
|---|---|
| Rama | `audit/00-baseline-inventory` (sin cambios de código) |
| HEAD | `cb23ebc0df809a7f531a9f1107c4c4899f782be7` (sin cambios) |
| Archivos creados | Solo `docs/audits/ITERATION_00_4I_REMEDIATION_BACKLOG.md` |
| `bun.lock` | Conserva exclusivamente los cambios aprobados en 00.3B |
| `package.json`, `prisma/schema.prisma` | Sin cambios |
| Recomendación | Versionar este documento + los informes de `docs/audits/`, luego abrir etapa E1 |

---

## 16. VERIFICACIÓN FINAL DEL ENTREGABLE

### 16.1 Comprobaciones de integridad

| Comprobación | Resultado |
|---|---|
| Archivo creado en la ruta exigida | ✅ `docs/audits/ITERATION_00_4I_REMEDIATION_BACKLOG.md` |
| Bloques A, B y C presentes | ✅ §1-§6 (A), §7-§9 (B), §10-§15 (C) |
| Documento no vacío ni truncado | ✅ Secciones 1-16 completas y encadenadas |
| Legible de principio a fin | ✅ Sin marcadores de posición ni texto pendiente |
| Único archivo creado | ✅ Ningún otro archivo creado, modificado ni eliminado |
| Código fuente intacto | ✅ `src/` sin cambios |
| `package.json` / `bun.lock` / `schema.prisma` intactos | ✅ `bun.lock` conserva los cambios aprobados de 00.3B |
| Informes históricos intactos | ✅ `docs/audits/` previos sin modificar |
| Sin commits ni push | ✅ |

### 16.2 Estado Git final (verificado tras la escritura)

Solo se ha creado el archivo del entregable. `bun.lock` sigue modificado exactamente con los cambios aprobados en 00.3B. Sin archivos en staging. Rama y HEAD sin cambios.

### 16.3 Resumen de tareas consolidadas

**Total: 21 tareas** — P1: 6 · P2: 5 · P3: 4 · P4: 6

Severidades: 1 CRÍTICA (T-01) · 6 ALTA (T-02, T-03, T-05, T-06, T-07, T-09) · 7 MEDIA (T-04, T-08, T-10, T-12, T-14, T-16, T-17) · 7 BAJA (T-11, T-13, T-15, T-18, T-19, T-20, T-21).

### 16.4 Limitaciones de evidencia que permanecen

1. Ninguna prueba automatizada ejecutada en esta iteración: todos los resultados de test son históricos (00.4B/00.4E/00.4F).
2. El estado real de `tsc --noEmit` es **NO DETERMINADO**: no se reejecutó para no invocar `prisma generate`.
3. El destino efectivo de la BD del servidor E2E en CI es **NO DETERMINADO** (T-07).
4. Rendimiento (k6) y cobertura de código: **NO DETERMINADOS**.
5. Los hallazgos de 00.4H clasificados como NO DETERMINADO permanecen como tales; esta iteración **no los cierra por inspección estática**.

### 16.5 Advertencia explícita

Este informe **no cierra la rama de auditoría** ni declara ninguna tarea resuelta. Proporciona el backlog y las condiciones de cierre (§12) para que el propietario del proyecto autorice la siguiente etapa.