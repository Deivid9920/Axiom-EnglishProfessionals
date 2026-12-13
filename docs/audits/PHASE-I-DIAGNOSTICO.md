# Fase I — Diagnóstico integral e inventario del proyecto

**Repo:** `Deivid9920/Axiom-EnglishProfessionals` · **Rama:** `feat/01-pilot-foundation`
**HEAD:** `20e3291` (Merge PR #1 desde `audit/00-baseline-inventory`) · **Rama base remota:** `main` = mismo commit
**Fecha de la auditoría:** 2026-12-08 · **Alcance:** solo lectura y ejecución de validaciones. Sin cambios de código, rama o base de datos.

---

## 1. Objetivo

Comprender el estado real de Axiom antes de implementar cambios: inventario estructural, diagnóstico funcional, diagnóstico arquitectónico y plan de correcciones priorizado.

## 2. Estado de Git (línea base)

| Hecho comprobado | Valor |
|---|---|
| Rama actual | `feat/01-pilot-foundation` (no es `main`; `main` está en el mismo commit) |
| HEAD | `20e3291` |
| Árbol de trabajo | **Limpio**. Únicos elementos sin seguimiento: `PHASES.md` (documento rector aportado por el propietario) y este informe |
| Cambios preexistentes que preservar | Ninguno modificado. `worklog.md`, `session-files-iso.log` y `.env` existen en disco pero **no están versionados** |
| Remoto | `origin` → `https://github.com/Deivid9920/Axiom-EnglishProfessionals.git` |
| Archivos versionados | 494 |

**Decisión:** no se toca `worklog.md`, `session-files-iso.log`, `.env`, ni nada del árbol de trabajo preexistente. Todo el trabajo quedará diferenciado de modificaciones preexistentes.

## 3. Inventario estructural

### 3.1 Stack real (verificado en `package.json`)

- **Runtime y gestor:** Bun 1.3.13 local; CI fija Bun 1.3.14. Node v24.14.1 disponible.
- **Framework:** Next.js `^16.5.0` con React 19, TypeScript 5, Tailwind 4 (`@tailwindcss/postcss`), shadcn/Radix (48 componentes en `src/components/ui/`).
- **3D:** `three` 0.180.0 + `@react-three/fiber` 9 (solo usados en la ruta de laboratorio `/lab-r3f`).
- **2D:** `pixi.js` 8.23 (mundo 2D), `framer-motion`.
- **Persistencia:** Prisma 6.11 + SQLite (`prisma/schema.prisma`, provider `sqlite`). Existen 2 migraciones.
- **Auth:** `argon2` + `jose` (JWT propio, cookies `ax_access` / `ax_refresh`). `next-auth` está en dependencias pero **no se usa** (0 referencias en `src/`).
- **IA:** `z-ai-web-dev-sdk` (proxy de desarrollo) + OpenRouter por `fetch` directo. Sin SDK de NVIDIA NIM.
- **Estado:** `zustand` en dependencias; el estado real de la SPA es `useState` local en `src/app/page.tsx` (256 540 B, unas 5 300 líneas).
- **Pruebas:** Vitest 4 (`tests/unit`, 26 archivos) + Playwright 1.61 (`tests/e2e`, 2 specs) + k6 (`tests/load`).

### 3.2 Mapa de código

| Área | Ubicación | Observación |
|---|---|---|
| SPA principal (monolítica) | `src/app/page.tsx` | 256 540 B; contiene auth, dashboard, módulos, sesión inmersiva, SRS, métricas y admin |
| API | `src/app/api/**` — 53 archivos `route.ts` | auth, adaptive, admin, billing, coordinator, curriculum, documents, knowledge, learning-mode, modules, placement, premium, profile, progress, reading, srs, translation, tts, typing, verify, voice, issued-docs |
| Páginas | `/` (SPA), `/lab-isla`, `/lab-r3f`, `/verificar/[folio]`, `/verificar-inst` | Las tres últimas son auxiliares o de laboratorio |
| Librerías de negocio | `src/lib/` — 24 módulos | auth, billing, books (corpus), pedagogy (IRT/FSRS), srs (SM-2), algorithms, adaptive, session, scoring, answer-check, rag, llm, agents, memory, events, notifications, issued-docs, coordinator, observability, security, world |
| Componentes de mundo | `src/components/world/` (14) + `scene3d.tsx`, `landscape3d.tsx`, `overworld2d.tsx`, `worldmap2d.tsx`, `lemur-vine-transition.tsx` | Ver Fases VII y VIII: conviven un mundo 3D completo y dos caminos 2D |
| Scripts | `scripts/` — unos 110 archivos | `seed*.ts` (4), evidencia y depuración `r17`…`r43` (unos 95), `latex/`, `isla-src/` |
| Docs | `docs/audits` (15), `docs/operacion`, `docs/tecnicos`, `docs/curriculo`, `docs/historico`, `docs/referencias`, `docs/reportes`, `docs/QUALITY-AUDIT.md`, `docs/SECURITY-AUDIT.md`, `docs/TDD.md` | además `README.md` (15 260 B) y `download/` (40 archivos, ver sección 5.3) |
| Mini-servicios | `mini-services/chat-service`, `mini-services/tts-service` | WebSocket (chat) y TTS Python (Kokoro); ambos opcionales |
| Reglas de agente | `.agents/rules/axiom_guidelines.md`, `.agents/skills/axiom-rag-pipeline/SKILL.md`, `.agents/mcp_config.json`, `AGENTS.md`, `CLAUDE.md` | Versionados; `CLAUDE.md` solo contiene `@AGENTS.md` |

### 3.3 Modelo de datos (54 modelos, `prisma/schema.prisma`)

Agrupados en: usuarios y RBAC (`User`, `Role`, `Permission`, `RolePermission`, `UserRole`, `AuthSession`, `PasswordResetToken`, `Institution`), perfil y aprendizaje (`UserProfile`, `LearningSession`, `SessionMessage`, `SessionEvaluation`, `UserProgress`, `PracticeSession`), currículo (`CurriculumTopic`, `UserTopicProgress`, `ReviewItem`, `BookSource`, `BookItem`, `DomainContent`, `VocabularyEntry`, `GrammarRule`, `Exercise`, `Pitfall`, `ReadingText`, `TypingText`, `TranslationExercise`), repaso espaciado (`VocabularyItem`, `ReviewSchedule`), RAG (`UserDocument`, `DocumentChunk`), facturación (`Plan`, `Subscription`, `Payment`, `PremiumDraft`, `EmailLog`, `SalesLead`), coordinación (`Group`, `GroupMember`, `IssuedDocument`) y agentes/eventos (`AgentMemory`, `AgentRun`, `AgentToolCall`, `SystemEvent`, `FeatureFlag`, `Experiment`, `AuditLog`, `MetricPoint`, `ErrorEvent`).

## 4. Diagnóstico funcional

### 4.1 Validaciones ejecutadas (evidencia real, 2026-12-08)

| Comando | Resultado | Detalle |
|---|---|---|
| `bun run typecheck` (`tsc --noEmit`) | **PASA** (exit 0) | sin errores |
| `bun run lint` (`eslint .`) | **PASA** (exit 0) | 1 advertencia: `no-page-custom-font` en `src/app/layout.tsx:46` |
| `bunx vitest run` | **PASA** (exit 0) | **251 pruebas en 26 archivos**, 71,2 s. Cubren irt, fsrs, adaptive, answer-check, r15-engine, rag, rbac, events, billing, cadence, coordinator, dunning, email-retry, mp-signature, reconcile, renewal, issued-docs, llm, memory, preapproval, real-payment-webhook |
| `bunx playwright test` | **PASA** (exit 0) | **18 pruebas**, 3,9 min, 1 worker. Cubren login persistente, registro, RBAC, barra lateral, apertura de isla y módulo, avance y perfil, tema día/noche, sesión inmersiva completa con gating de nodo, coordinación (grupos, instituciones, métricas, importación masiva), verificación pública, avisos de vencimiento, ciclo de renovación, dunning, preaprobación MP, cola de correos, conciliación, auditoría, exportación CSV y puerta de firma HTTP |
| `bun run build` | **PASA** (exit 0) | 52 páginas generadas; `output: standalone`; sin errores TypeScript ignorados (`ignoreBuildErrors: false`) |
| `bun audit --audit-level=high` | **PASA** | «No vulnerabilities found» |
| Check de CI «artefactos prohibidos» reproducido local | **PASA** | `git ls-files` no contiene `db/`, `*.db`, `*.sqlite3` ni `storage/`, salvo `db/.gitkeep` |

**Nota de honestidad:** todas las ejecuciones anteriores son reales y locales. **No** se ha comprobado el estado de GitHub Actions (no se consultó la API de GitHub); por tanto el estado de CI queda como *pendiente de validación externa*.

### 4.2 Matriz de funcionalidades

| Flujo | Estado | Evidencia |
|---|---|---|
| Registro, inicio de sesión y sesión | **Funcional** | `src/lib/auth/index.ts` completo (Argon2id, JWT access 15 min y refresh 7 días, revocación, RBAC); E2E `learning-flow.spec.ts` |
| Acceso al dashboard | **Funcional** | E2E «la sesión demo conservada entra al panel con permisos de administración» |
| Selección de módulos e islas | **Funcional (2D)** | `DashboardTab` con `WorldMap2D`; E2E «el botón de Isla I abre el camino del módulo» |
| Camino de módulo y actividades | **Funcional** | `ModulePath` + `SessionRunner`; E2E de sesión inmersiva completa con gating |
| Evaluación final por módulo | **Funcional** | `FinalEvalTab`, nodos `mN-f1` (10) |
| Progreso y persistencia | **Funcional** | `UserTopicProgress`, `PracticeSession`, `api/progress`, `api/adaptive`; E2E verifica gating persistente |
| Repaso espaciado | **Funcional, con dos motores** | `src/lib/srs` (SM-2 sobre `ReviewItem`) y `src/lib/pedagogy` (FSRS sobre `VocabularyItem`); ver 5.3 |
| Premium Studio (redacción, entrevista, reunión, negociación) | **Funcional en UI; sin gate de plan en 3 de 4 rutas** | `api/premium/report`, `api/premium/review-item` y `api/premium/drafts` solo exigen `module.conversation.use` |
| Voz (TTS y STT) | **Funcional y con gate** | `api/voice` y `api/tts` comprueban `checkFeatureAccess('voiceEnabled')` |
| RAG con documentos de usuario | **Funcional, valorado como premium** | `api/documents` exige `ragEnabled`; store en memoria o Qdrant; embeddings HF BGE-M3 o vector hash local determinista |
| Pagos, facturación y conciliación | **Funcional (sandbox y MP real con firma HMAC)** | `lib/billing/*`, `mp-signature.ts`, E2E R29–R35 |
| Coordinación escolar (grupos, instituciones, métricas) | **Funcional** | `lib/coordinator.ts`, `tests/e2e/coordinator.spec.ts` |
| Documentos emitidos y verificación pública | **Funcional** | `lib/issued-docs.ts`, `/verificar/[folio]` |
| Agentes (5 tipos y 9 herramientas) | **Funcional, con gate por permiso** | `lib/agents/*`, `api/agents` |
| Mundo 3D explorable en la experiencia principal | **NO integrado** | Solo existe en `/lab-isla` (`landscape3d.tsx`); la SPA usa el mundo 2D. Corresponde a la Fase VII |
| Observabilidad | **Funcional** | `logger` y `tracer` JSON, `SystemEvent`, métricas, OTLP opcional |

### 4.3 Rutas API sin verificación de sesión (verificado por lectura de los 53 route.ts)

| Ruta | Métodos | Motivo | ¿Riesgo real? |
|---|---|---|---|
| `api/route.ts` | GET | Andamio: devuelve un mensaje de salud | No, pero es residuo. Candidata a eliminación en Fase XIII |
| `api/billing/dev-success` | GET, POST | Facturación simulada en desarrollo | **No**: `isDevMode()` exige `NODE_ENV !== 'production'` y `ENABLE_DEV_BILLING === 'true'`; en producción responde 403 |
| `api/billing/webhook` | GET, POST | Webhook de Mercado Pago: no hay cookie de usuario; se autentica por firma HMAC (`src/lib/billing/mp-signature.ts`, tolerancia 300 s, con clave anterior en rotación) | No, siempre que `MP_WEBHOOK_SECRET` esté definido en producción |
| `api/institutions/lookup` | GET | Consulta pública por código de institución para el registro | Bajo: expone solo existencia y nombre de instituciones verificadas. Revisar umbral de tasa en Fase XI |
| `api/verify/[folio]` | GET | Verificación pública de documentos emitidos (folio más hash SHA-256) | Bajo por diseño: es una función de transparencia |

**Conclusión del apartado:** no se detectó ninguna ruta que exponga datos de usuario sin control. El hallazgo real de permisos está en las rutas Premium (5.3), no en la ausencia de autenticación.

De los 53 archivos `route.ts`, **42 usan `requirePermission`**, 6 resuelven la sesión con `getAuthContext` o `verifyToken`, y 5 no verifican sesión (tabla anterior).

## 5. Diagnóstico arquitectónico

### 5.1 Arquitectura real (dependencias)

```mermaid
flowchart TD
    subgraph cliente["Cliente: SPA monolítica (src/app/page.tsx, 256 KB)"]
        UI["DashboardTab · WorldMap2D · ModulePath · SessionRunner · PremiumStudio · PlansView"]
    end

    subgraph nextjs["Next.js 16 (App Router, output standalone)"]
        PROXY["src/proxy.ts<br/>CSP, HSTS, rate limit por IP"]
        API["53 rutas /api/**<br/>42 con requirePermission"]
    end

    subgraph librerias["src/lib (motores compartidos)"]
        AUTH["auth: Argon2 + JWT + RBAC"]
        PED["pedagogy: IRT 3PL + FSRS"]
        SRS["srs: SM-2 sobre ReviewItem"]
        ALG["algorithms: typing / translation"]
        ADAPT["adaptive: theta, gating, plan"]
        SESS["session: Session Composer determinista"]
        BOOKS["books: 10 módulos, 130 bancos, 140 nodos"]
        RAG["rag: retrieval + vector-store"]
        LLM["llm: OpenRouter o proxy dev"]
        AGENTS["agents: orquestador + 9 tools"]
        BILL["billing: planes, MP, conciliación"]
        EV["events: SystemEvent + bus en proceso"]
    end

    DB[("SQLite vía Prisma<br/>db/custom.db")]
    EXT1["OpenRouter (inferencia)"]
    EXT2["HF Inference (embeddings BGE-M3)"]
    EXT3["Qdrant (opcional)"]
    EXT4["Mercado Pago"]
    EXT5["mini-services: chat WS + TTS"]

    UI --> API
    API --> PROXY
    API --> AUTH
    API --> PED
    API --> SESS
    API --> ADAPT
    API --> RAG
    API --> AGENTS
    API --> BILL
    SESS --> BOOKS
    SESS --> SRS
    ADAPT --> ALG
    AGENTS --> PED
    AGENTS --> RAG
    RAG --> LLM
    LLM --> EXT1
    LLM --> EXT2
    RAG --> EXT3
    BILL --> EXT4
    API --> EXT5
    AUTH --> DB
    PED --> DB
    SRS --> DB
    EV --> DB
    BILL --> DB
    RAG --> DB
```

### 5.2 Observaciones arquitectónicas

1. **SPA monolítica.** `src/app/page.tsx` concentra unas 5 300 líneas: estado de auth, dashboard, módulos, sesión inmersiva, SRS, métricas y admin. Consecuencia: acoplamiento fuerte y coste de mantenimiento elevado, pero **funciona y está probada**. No se propone reescribirla; la Fase X valorá extraer piezas por riesgo.
2. **Frontera de seguridad correcta.** `src/proxy.ts` aplica CSP, HSTS en producción y *rate limiting* por IP; 42 rutas verifican permisos con `requirePermission` y 6 resuelven sesión directamente. **Inferencia (no comprobado en runtime):** la CSP en producción no incluye `unsafe-eval`, por lo que librerías que dependan de `eval` fallarían; la documentación ya lo advierte.
3. **Motor de evaluación compartido y determinista.** `src/lib/books`, `src/lib/session` y `src/lib/adaptive` construyen sesiones sin LLM; el LLM solo aporta retroalimentación y las evaluaciones finales. Esto cumple el principio de evaluación determinista.
4. **Separación de persistencia.** SQLite transaccional vía Prisma; almacén vectorial como capacidad independiente (en memoria o Qdrant). Coherente con las reglas de `.agents/rules`.

### 5.3 Duplicaciones y deuda identificadas

| Hallazgo | Evidencia | Impacto |
|---|---|---|
| **Dos motores de repaso espaciado** | `src/lib/srs` (SM-2 sobre `ReviewItem`) y `src/lib/pedagogy` (FSRS sobre `VocabularyItem`). `pedagogy` solo se consume desde `agents/tools.ts` | Dos fuentes de verdad para programar repasos. Riesgo de progreso inconsistente. Fase III |
| **Dos caminos 2D de módulos** | `src/components/worldmap2d.tsx` (42 790 B) y `src/components/overworld2d.tsx` (54 706 B), ambos con islas y temas (`src/lib/world/overworld2d-themes.ts`) | Riesgo de duplicar el sistema de progreso. La Fase VIII debe fijar una sola fuente |
| **Rutas API Premium sin verificación de plan** | `api/premium/report`, `api/premium/review-item`, `api/premium/drafts` solo exigen `module.conversation.use` (permiso base de estudiante) | Un usuario del plan básico podría consumir generación de informes por LLM por ruta directa. Fases II y XI |
| **Dependencias sin uso encontrado** | `next-auth`, `zustand`, `qrcode`, `embla-carousel-react`, `cmdk`, `@dnd-kit/*`, `react-day-picker`, `recharts`, `@mdxeditor/editor` | Inflan el bundle y la superficie de auditoría. Fases IV y XIII |
| **`api/route.ts` devuelve un mensaje de salud** | `src/app/api/route.ts` | Residuo de andamio. Candidata a eliminación en Fase XIII |
| **Rutas de laboratorio compiladas** | `/lab-r3f` y `/lab-isla` aparecen en el build (52 páginas) | Aumentan el bundle. Decisión en Fase XIII |
| **Scripts de evidencia versionados** | Unos 95 archivos `scripts/r17…r43*.ts`, más `scripts/isla-src/` y `scripts/latex/` | Ruido para publicación. Clasificar en Fase XIII |
| **Cobertura de bancos de ejercicios** | 140 nodos declarados y 130 con banco; las 10 evaluaciones finales (`mN-f1`) no tienen banco porque se evalúan con IA | Correcto por diseño; conviene documentarlo |
| **Historias y textos CLIL** | 120 de 140 nodos con historia; los 10 de repaso usan texto CLIL y los 10 finales usan `STORY_FALLBACK` | Correcto por diseño; documentar |
| **`download/` con 40 archivos versionados** | Evidencia de rondas R40 y R41, referenciada por scripts de evidencia y por la ruta `/lab-r3f` | No eliminable sin analysed de referencias. Fase XIII |

### 5.4 Acoplamientos y riesgos

- **Sin dependencias circulares detectadas** en los motores revisados (`books` ← `session` ← `adaptive`; `pedagogy` ← `agents/tools`; `rag` ← `llm`).
- **LLM acoplado a componentes**: `PremiumStudio` llama a `api/modules` y a `api/premium/*`; la abstracción de proveedor vive solo en `src/lib/llm` (OpenRouter o proxy de desarrollo). No existe una capa de proveedor configurable por modelo, límites, reintentos y registro de coste como pide la Fase V.
- **Embeddings**: HF BGE-M3 o vector hash determinista de 256 dimensiones. **No** se usa NVIDIA NIM/Nemotron ni pgvector; es una decisión de las Fases IV y V.
- **`output: standalone` con SQLite**: adecuado para un proceso único. Cualquier escalado horizontal requiere persistencia externa. Fase VI.

## 6. Riesgos y bloqueos

| # | Riesgo | Severidad | Mitigación |
|---|---|---|---|
| R1 | API Premium sin gate de plan (informes por LLM por ruta directa) | **Alta** (coste y acceso) | Añadir `checkFeatureAccess` en Fase II |
| R2 | Dos motores de repaso espaciado | **Media** (integridad pedagógica) | Unificar o documentar roles en Fase III |
| R3 | Mundo 3D desconectado de la experiencia principal | **Alta** (objetivo del proyecto) | Fase VII |
| R4 | Sin trabajos de `typecheck` ni `build` en CI | **Media** (regresiones) | Añadir en Fase XIII |
| R5 | `worklog.md` y `docs/audits/` versionados describen procesos por rondas | Baja (política de cero rastros) | Revisar en Fases XII y XIII |
| R6 | Mención a herramientas de IA en `scripts/latex/axiom-doc.tex:2164` | Baja | Decidir en Fases XII y XIII |
| R7 | `.env` real en disco con claves (no versionado) | Informativa | Confirmado fuera de Git; no publicar |
| R8 | Estado de GitHub Actions no comprobado | Externa | Verificar en Fase XIII |

**Bloqueos para avanzar:** ninguno. Ninguna decisión del propietario es imprescindible para la Fase II.

## 7. Plan de correcciones priorizado (para fases siguientes)

| Prioridad | Acción | Fase |
|---|---|---|
| P1 | Integrar el mundo 3D existente (`landscape3d.tsx` más `world/*`) como navegación posterior al login | VII |
| P2 | Gate de plan en rutas Premium, en backend | II y XI |
| P3 | Unificar la fuente de progreso entre el mundo 2D y el 3D; documentar o unificar los motores de repaso | X y III |
| P4 | Mejoras visuales del mundo 2D y del 3D sin cambiar su identidad | VIII y VII |
| P5 | Capa de proveedor de inferencia configurable (modelo, límites, coste) | V |
| P6 | Añadir `typecheck` y `build` a CI; limpiar scripts de evidencia y rutas de laboratorio | XIII |
| P7 | Endurecer accesibilidad, movimiento reducido y robustez | XI y IX |
| P8 | Decidir y documentar la estrategia de despliegue con coste medido | VI |

## 8. Limitaciones de esta fase

- No se inspeccionó el contenido íntegro de los 95 scripts de evidencia ni de los 15 documentos de `docs/audits/`; su clasificación queda pendiente para la Fase XIII.
- No se ejecutaron pruebas de carga (k6) ni se midió rendimiento en ejecución: corresponde a la Fase XI.
- No se comprobó el estado de GitHub Actions ni de los *checks* de la rama: requiere acceso externo.
- No se realizó una auditoría de seguridad ofensiva: corresponde a la Fase XI.

## 9. Criterios de aceptación de la Fase I

| Criterio | Estado |
|---|---|
| Existe un diagnóstico sustentado en archivos, rutas, dependencias y pruebas reales | **Cumplido**: 251 pruebas unitarias, 18 E2E, typecheck, lint, build y auditoría de dependencias ejecutados y documentados |
| No se han realizado modificaciones estructurales sin autorización | **Cumplido**: el árbol de trabajo preexistente queda intacto; el único cambio es la adición de este informe |