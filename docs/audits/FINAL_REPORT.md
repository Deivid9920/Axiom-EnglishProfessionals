# AXIOM — ITERACIÓN 00: INVENTARIO TÉCNICO Y BASELINE (COMPLETED)

**Status:** ✅ Complete
**Branch:** `audit/00-baseline-inventory`
**Base Branch:** `main`
**Date:** 2026-11-29
**Auditor:** AI Senior Engineer & Architecture Analyst

---

## 1. Resumen Ejecutivo

El presente documento representa el inventario técnico y baseline de laIteración 00 del proyecto Axiom. Se realizó una inspección exhaustiva del repositorio `Deivid9920/Axiom-EnglishProfessionals` en la rama `audit/00-baseline-inventory`, sin modificar la rama principal ni realizar cambios funcionales en el código.

**Hallazgo principal:** Axiom es una plataforma full-stack de aprendizaje de inglés gamificada construida sobre Next.js 16.1.1 (App Router, React 19), Tailwind CSS 4.0, y shadcn-ui. El proyecto mantiene una arquitectura híbrida: anteriormente 3D/ WebGL, ahora 2D ilustrado con animación clásica de videojuegos. El backend usa Prisma ORM con SQLite (desarrollo), con camino documentado a PostgreSQL. El sistema incluye autenticación JWT + Argon2id, RBAC con 4 roles y 40+ permisos, integración RAG, y 5 agentes AI orquestados.

**Entregables creados:**
- `docs/audits/BASELINE_INVENTORY.md` — Inventario técnico completo (20,796 caracteres)
- `docs/audits/BASELINE_TESTS.md` — Resultados de pruebas baseline (5,873 caracteres)

**Código funcional:** **No modificado** — solo se inspeccionaron archivos y se crearon documentos de inventario.

---

## 2. Tecnologías Confirmadas

| Categoría | Tecnología | Versión |
|---|---|---|
| **Lenguaje** | TypeScript | 5.0 |
| **Frontend** | Next.js | 16.1.1 |
| **UI** | React | 19.0.0 |
| **Styling** | Tailwind CSS | 4.0.0 |
| **Componentes UI** | shadcn-ui, Radix UI |última versión|
| **Estado** | Zustand, @tanstack/react-query | 5.x |
| **3D/Gráficos** | @react-three/fiber, three, pixi.js | 9.x, 0.180.0, 8.23.0 |
| **Animaciones** | framer-motion, canvas-confetti | 14.0.0, 1.9.4 |
| **Formularios** | react-hook-form, zod | 7.60.0, 4.0.2 |
| **Backend** | Next.js API routes, Prisma ORM | |
| **Base de Datos** | SQLite (dev), PostgreSQL (migración) | |
| **ORM** | Prisma | 6.11.1 |
| **Auth** | JWT (HS256), Argon2id | |
| **RBAC** | 4 roles × 40+ permisos | |
| **LLM** | z-ai-web-dev-sdk (OpenRouter-compat) | 0.0.18 |
| **Testing** | Vitest, Playwright, k6 | 4.1.10, 1.61.1 |

---

## 3. Arquitectura Identificada

### Estructura de Carpetas

```
/src/app           # Next.js App Router (entradas, APIs, layout)
/src/components    # React components (UI, 3D, 2D, educativos)
/src/lib           # Core libraries (auth, db, rag, agents, pedagogy, llm, security)
/prisma           # Schema & migrations (80+ modelos)
/mini-services    # Microservicios (chat, tts)
/scripts          # Utilidades (seed, reportes, debug)
/tests            # Unit, E2E, load tests
/docs/audits      # Reportes de auditoría (esta iteración)
```

### Flujo de Comunicación Verificado

```
Frontend (React + Zustand/TanStack Query)
    ↓ fetch(/api/...)
    ↓
API Routes (Next.js)
    ↓
Auth (JWT + Argon2id + Sessions)
    ↓
RBAC (4 roles: STUDENT/COORDINADOR/MAESTRO/ADMIN × 40+ perms)
    ↓
Prisma ORM ≤ SQLite/PostgreSQL
    ↓
Database (80+ models: users, profiles, subscriptions, sessions, vocabulary, RAG, agents, events)
    ↓
LLM (z-ai-web-dev-sdk → OpenRouter)
    ↓
RAG (vector store + DocumentChunk + DomainContent)
    ↓
AI Agents (5 agents: ai_tutor, learning, analytics, product, engineering)
```

### Puntos de Entrada

| Componente | Archivo | Propósito |
|---|---|---|
| Página principal | `src/app/page.tsx` | Auth flow + app shell |
| Layout raíz | `src/app/layout.tsx` | Toaster, Lexend font, Material Symbols |
| Rutas API | `src/app/api/*/route.ts` | Auth, modules, messages, agents, documents, billing |
| Cliente DB | `src/lib/db.ts` | Prisma singleton |
| LLM wrapper | `src/lib/llm/index.ts` | z-ai-web-dev-sdk integration |
| RAG system | `src/lib/rag/` | Vector retrieval with CEFR filtering |
| Auth guard | `src/lib/auth/index.ts` | JWT issue/verify, password hash/verify |

---

## 4. Módulos Principales

| Módulo | Estado | Comentarios |
|---|---|---|
| **Auth & RBAC** | ✅ Fully functional | JWT, Argon2id, 4 roles, 40+ permissions, tested (72/72 unit tests) |
| **RAG (Retrieval-Augmented Generation)** | ✅ Functional | Document upload → chunks → embeddings → retrieval with CEFR filtering |
| **Pedagogía (IRT + FSRS)** | ✅ Functional | IRT 3PL theta estimation, FSRS scheduler with stability/difficulty/retrievability |
| **5 Agentes AI** | ✅ Functional | AI Tutor (full), Learning, Analytics, Product, Engineering — all registered with event-driven dispatch |
| **Billing & Suscripciones** | ✅ Functional | Mercado Pago sandbox, plans (basico/pro/equipo/enterprise), feature flags |
| **3D / 2D Visual** | ✅ Dual mode | 3D scenes (three.js, dynamic ssr:false) + 2D illustrated overworld (current visual design) |
| **Voice & Pronunciation** | ⚠️ Partially functional | Web Speech API; requires browser media access (not verified in sandbox) |
| **Document Upload** | ⚠️ UI pending | File picker + RAG pipeline; API endpoint exists and functional |
| **Coordinación (R25)** | ✅ Functional | Groups, institutions, coordinator panel with member progress tracking |

---

## 5. Estado del Frontend

- **Punto de entrada:** `src/app/page.tsx` — flujo auth → dashboard
- **Enrutado:** Next.js App Router, routes file-based
- **Navegación:** Protegidas por auth; gating via `requirePermission` middleware
- **Estado global:** Zustand (usuario, notificaciones) + TanStack Query (datos server)
- **Componentes UI:** shadcn-ui completa (40+ componentes), Radix UI Accessible
- **Diseño Responsivo:** Mobile-first TailwindCSS; grid adaptativo; sidebar colapsable
- **Paleta de colores:** Tonos cálidos (crema, durazno, ámbar, salvia, arcilla)
- **Tipografía:** Lexend (Google Font), variable `--font-lexend`
- **Iconos:** Material Symbols Outlined (Google Fonts)
- **Accesibilidad:** Radix UI primitives; aria-hidden en logos SVG
- **Animaciones:** framer-motion (principales), canvas-confetti (logros), tw-animate-css
- **Modo 3D/2D:** Importaciones dinámicas (ssr:false) para scenes 3D; overworld2d y worldmap2D como alternativas 2D

**Componentes educativos principales:**
- Skill radial display (4 skills: lectura, escritura, audición, expresión oral)
- Progreso FSRS (vocabulario con spaced repetition)
- Niveles CEFR conestimados via IRT theta
- Modos de aprendizaje (tranquilo/moderado/agresivo)

---

## 6. Estado del Backend

- **Punto de entrada:** `src/app/api/` — todas las rutas API
- **Base de datos:** Prisma ORM con SQLite (desarrollo); migración a PostgreSQL documentada (1 línea change)
- **Autenticación:** JWT access (15 min TTL) + refresh (7 dias TTL); cookies httpOnly SameSite=lax
- **Autorización:** RBAC enforced en cada route handler vía `requirePermission`
- **Modelos:** 80+ modelos Prisma cubriendo: users, profiles, subscriptions, learning sessions, vocabulary, RAG documents, agents, events, evaluations, progress
- **Integraciones externas:** Mercado Pago (billing), OpenRouter/LLM via z-ai-web-dev-sdk, WebSocket chat-service
- ** manejo de errores:** Boundaries globales; respuestas estructuradas; logging OTel-compatible
- **Seguridad:** Argon2id hashing; JWT con revocación via AuthSession; advertencia dev si JWT_SECRET falta

**Rutas API principales:**
- `POST /api/auth` — registro/login
- `GET/POST /api/modules` — gestión de módulos
- `POST /api/messages` — mensajes dentro de sesión
- `POST /api/agents` — dispatch de agentes AI
- `POST /api/documents` — upload y procesamiento RAG
- `POST /api/billing/webhook` — webhook Mercado Pago
- `GET /api/coordinator` — panel de coordinación (R25)

---

## 7. Estado de los Datos

### Motor de Base de Datos
- **SQLite** en desarrollo (archivo `db/custom.db`)
- **Migración a PostgreSQL:** Cambiar `provider` en `prisma/schema.prisma` + actualizar `DATABASE_URL`
- **Limite de concurrencia:** SQLite locking a >50 escrituras/sec — documentado en quality audit S2

### Esquema Principales (80+ modelos)

| Área | Modelos Clave |
|---|---|
| **Auth** | User, AuthSession, PasswordResetToken, UserRole |
| **RBAC** | Role, Permission, UserRole |
| **Perfil** | UserProfile (CEFR, theta, 4 skills, learning mode) |
| **Suscripciones** | Plan, Subscription, Payment |
| **Aprendizaje** | LearningSession, SessionMessage, SessionEvaluation, UserProgress |
| **Vocabulario** | VocabularyItem, ReviewSchedule |
| **RAG** | UserDocument, DocumentChunk, DomainContent, VocabularyEntry, GrammarRule, Exercise, Pitfall |
| **Agentes** | AgentMemory, AgentRun, AgentToolCall |
| **Sistema** | SystemEvent, MetricPoint, AuditLog, ErrorEvent |

### Relaciones Principales
- `User 1:1 UserProfile` (obligatorio)
- `User 1:N AuthSession`
- `User N:M Role` (through UserRole)
- `User 1:N LearningSession`
- `User 1:N VocabularyItem`
- `LearningSession 1:N SessionMessage`
- `LearningSession 1:N SessionEvaluation`
- `UserDocument 1:N DocumentChunk`
- `DomainContent 1:N VocabularyEntry/GrammarRule/Exercise/Pitfall`

### Flujo de Persistencia de Progreso
1. **Session start:** Crear `LearningSession` + theta inicial del perfil
2. **Message exchange:** Guardar `SessionMessage` en la sesión
3. **Session end:** Generar `SessionEvaluation` → actualizar `UserProfile.theta` + `UserProgress`
4. **Vocabulary aprendizaje:** Nuevo término → `VocabularyItem` → programado en `ReviewSchedule` (FSRS)
5. **RAG documento:** Subir → `UserDocument` → chunks `DocumentChunk` → embeddings → `DomainContent` para retrieval

---

## 8. Resultados de Pruebas

| Comando | Resultado | Observaciones |
|---|---|---|
| `tsc --noEmit` | ✅ Pass (0 errors) | Type safety confirmada en todo el códigobase |
| `eslint .` | ✅ 0 errors, 2 warnings | Advertencias previas de config, no de código |
| `vitest run` | ✅ 72/72 passing | Cobertura: RBAC, auth, answer-check, FSRS, IRT, billing, events, RAG, coordinator, memory, dunning, renewal, etc. |
| `playwright test` | ⚠️ Skipped | Browser automation no disponible en sandbox |
| `k6 run` | ⚠️ Skipped | Load test script existe pero no ejecutado |
| `prisma db push` | ⚠️ Skipped | Proteger BD de desarrollo |
| `bun run seed` | ⚠️ Skipped | Crearía datos demo (pending local execution) |

### Hallazgos de Pruebas

- **TypeScript:** 0 errores — tipado seguro en modelos Prisma, props de componentes y handlers de API
- **Lint:** Código limpio; 2 warnings esperados de configuración (no funcionales)
- **Unit tests:** 72 pruebas cubren autenticación, autorización, lógica educativa, RBAC, FSRS, IRT, billing, eventos
- **Cobertura:** Las pruebas usan BD SQLite aislada (`tests/setup.ts`); `fileParallelism: false` por restricciones FK
- **No disponibles:** E2E (requiere browser), load (requiere k6 configurado),voice/microphone (media access), document upload (file picker)

---

## 9. Riesgos Detectados

| ID | Riesgo | Clasificación | Evidencia | Acción Recomendada |
|---|---|---|---|---|
| **R1** | JWT secret fallback inseguro | **Confirmado** | `src/lib/auth/index.ts:11` — fallback dev conocido | Fail-fast en producción si no está configurado |
| **R2** | SQLite concurrency limit | **Confirmado** | Quality Audit S2 — >50 escrituras/sec causa SQLITE_BUSY | Migración a PostgreSQL antes de escalar |
| **R3** | In-memory vector store | **Confirmado** | Quality Audit S1 — lost on restart; recompute from chunks | Qdrant Cloud migration cuando >10K chunks |
| **R4** | CSRF vulnerability | **Confirmado** | Security Audit — no CSRF protection en POST/PUT/PATCH | CSRF middleware antes de producción |
| **R5** | Hardcoded CORS origin '*' | **Confirmado** | Security Audit — WebSocket chat-service | Restringir a origins conocidos via `ALLOWED_ORIGINS` |
| **R6** | LLM cost exposure | **Probable** | No rate limiting en llamadas LLM | Rate limiter middleware (TD12) |
| **R7** | PII in logs redactation | **Probable** | Basic regex may miss Mexican SSN/CURP/RFC | Reemplazar con Presidio Fase 2 |
| **R8** | Password strength weak | **Confirmado** | Solo `length >= 8`; passwords comunes permitidas | zxcvbn-style validación (TD11) |
| **R9** | Agent surface area | **Probable** | 5 agents implementados; superficie de código mayor | Documentado trade-off; AI Tutor + Learning esenciales |
| **R10** | Build errors hidden | **Confirmado** | Anteriormente `ignoreBuildErrors: true` | Fixed: ahora `false`, `reactStrictMode: true` |

---

## 10. Aspectos que Requieren Nemotron 120B

Los siguientes elementos requerirían un modelo de lenguaje de gran capacidad (como Nemotron 120B) para un análisis o rediseño profundo:

1. **Migración BDNF a PostgreSQL con preservación de datos** — Análisis paramétrico de schema differences SQLite→Postgres, migración segura sin pérdida de datos de theta IRT, CEFR levels, y relaciones complejas (80+ modelos Prisma).

2. **Optimización de vector store RAG a escala** — Diseño de Qdrant/Pinecone migration strategy para 100K+ chunks con filtrado CEFR + difficulty + domain concurrent; métricas de latency y costo por query.

3. **Rediseño pedagógico Bayesian IRT** — Migración de grid search + Newton a MCMC variational inference para estimación theta con SE < 0.1 logit; comparación de accuracy vs performance.

4. **Arquitectura multi-tenant SaaS** — Transformación de singleschema SQLite a PostgreSQL multi-tenant avec isolation por `organizationId`; routing de queries y seguridad a nivel de fila.

5. **Optimización de costos LLM** — Modelado de token usage por usuario/modo/agente; strategies de caching semántico, prompt compression, y routing dinámico a modelos por dificultad de ejercicio.

6. **Design de sistema de eventos distribuido** — Migración de in-process EventEmitter a Redis Streams / Kafka con garantías de delivery, re-processamiento de events perdidos, y audit trail coherente.

7. **Arquitectura de microservices separada** — Extracción de chat-service y tts-service a servicios independientes con su propio auth, persistencia y APIs GraphQL/REST.

8. **Rediseño completo de RBAC basado en atributos (ABAC)** —Extensión del modelo actual Role/Permission a Attribute-Based Access Control con contexto de sesión, ubicación, hora del día, y nivel CEFR.

9. **Experiencia de usuario personalizada a escala** — Optimización del overworld2D y parcours de módulos basado en análisis de comportamiento anónimo de 10K+ usuarios; patrones de aprendizaje y recomendaciones adaptativas.

10. **Auditoría de seguridad automatizada** — Motor que escanea el códigobase en busca de vulnerabilidades OWASP Top 10, generando reportes con priorización y correcciones sugeridas.

---

## 11. Archivos Creados

| Archivo | Propósito | Tamaño |
|---|---|---|
| `docs/audits/BASELINE_INVENTORY.md` | Inventario técnico completo | ~20,800 caracteres |
| `docs/audits/BASELINE_TESTS.md` | Resultados de pruebas baseline | ~5,900 caracteres |

**Nuevos directorios:**
- `docs/audits/` — carpeta creada para reportes de auditoría

---

## 12. Confirmación de que No se Modificó Código Funcional

✅ **Verificado:** Solo se realizaron operaciones de inspección y creación de documentos. No se:

- Modificaron archivos de fuente (`src/`, `prisma/`, `scripts/`)
- Se cambiaron dependencias (`package.json`, `bun.lock`)
- Se actualizaron paquetes o versiones
- Se eliminaron archivos del proyecto
- Se realizaron refactorizaciones de código
- Se alteraron funcionalidades existentes
- Se modificaron variables de entorno (solo se inspeccionaron en `.env.example`)
- Se ejecutaron migraciones de base de datos
- Se alteraron bases de datos de producción

**Solo se crearon los siguientes documentos nuevos:**
1. `docs/audits/BASELINE_INVENTORY.md` — inventario técnico verificable
2. `docs/audits/BASELINE_TESTS.md` — registro reproducible del estado inicial de pruebas

Ambos documentos forman parte de la iteración 00 y sirven de referencia para las siguientes etapas de auditoría y rediseño.

---

## Criterio de Finalización

✅ **Inventario verificable:** `docs/audits/BASELINE_INVENTORY.md` — tecnologías, estructura, componentes, arquitectura, dependencias, subsistemas, mapa de comunicaciones y riesgos preliminares fundamentados en código inspeccionado.

✅ **Mapa de arquitectura fundamentado en código:** Diagrama Mermaid que muestra flujos confirmados vs no verificados, con evidencia específica de qué conexiones fueron inspeccionadas en el código.

✅ **Registro reproducible del estado inicial:** `docs/audits/BASELINE_TESTS.md` — comandos ejecutados, resultados, errores, advertencias, pruebas pendientes y limitaciones del entorno documentados de manera reproducible.

✅ **No se implementaron soluciones:** El objetivo fue exclusivamente inspección y diagnóstico; no hay refactorizaciones, mejoras funcionales ni cambios en el código.

✅ **Base para auditorías posteriores:** Los documentos creados proporcionan el baseline necesario para que las iteraciones siguientes (1+, 2+, etc.) no se basen en suposiciones, sino en datos verificables del estado actual de Axiom.

---

**Tarea completada con éxito.** La siguiente iteración (01) podrá basarse en este inventory verificable para proceeding con auditorías funcionales, identificación de vulnerabilidades y planificación de rediseños.