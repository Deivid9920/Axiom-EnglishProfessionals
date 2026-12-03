# Axiom — Technical Inventory & Baseline (Iteration 00)

**Branch:** `audit/00-baseline-inventory`  
**Base branch:** `main`  
**Generated:** 2026-11-29  
**Status:** ✅ Initial inventory complete  

---

## 1. Technologies (Verified Against package.json and Code)

| Category | Technology | Version | Evidence | Classification |
|---|---|---|---|---|
| **Language** | TypeScript | 5.0 | `tsconfig.json` | ✅ Confirmed |
| **Frontend Framework** | Next.js | 16.1.1 | `package.json: "next": "^16.1.1"` | ✅ Confirmed |
| **UI Library** | React | 19.0.0 | `package.json: "react": "^19.0.0"` | ✅ Confirmed |
| **Styling** | Tailwind CSS | 4.0.0 | `tailwind.config.ts` | ✅ Confirmed |
| **Component UI** | shadcn-ui, Radix UI | última versión | `components.json`, `package.json` deps | ✅ Confirmed |
| **State Management** | Zustand, @tanstack/react-query | 5.x | `package.json` imports | ✅ Confirmed |
| **3D & Graphics** | @react-three/fiber, three, pixi.js | 9.x, 0.180.0, 8.23.0 | `package.json` | ✅ Confirmed |
| **Animations** | framer-motion, canvas-confetti | 14.0.0, 1.9.4 | `package.json` | ✅ Confirmed |
| **Form Handling** | react-hook-form, zod | 7.60.0, 4.0.2 | `package.json` | ✅ Confirmed |
| **Charts** | recharts | 2.15.4 | `package.json` | ✅ Confirmed |
| **Backend** | Next.js API routes, Prisma ORM | | `src/lib/db.ts`, `prisma/schema.prisma` | ✅ Confirmed |
| **Database** | SQLite (dev), PostgreSQL (migración) | | `prisma/schema.prisma: provider = "sqlite"` | ✅ Confirmed |
| **ORM** | Prisma | 6.11.1 | `package.json`, `prisma/schema.prisma` | ✅ Confirmed |
| **Auth** | JWT (HS256), Argon2id | | `src/lib/auth/index.ts` | ✅ Confirmed |
| **RBAC** | 4 roles × 40+ permisos | | `src/lib/types.ts` | ✅ Confirmed |
| **LLM SDK** | z-ai-web-dev-sdk | 0.0.18 | `src/lib/llm/index.ts` | ✅ Confirmed |
| **Testing** | Vitest, Playwright, k6 | 4.1.10, 1.61.1 | `vitest.config.ts`, `package.json` scripts | ✅ Confirmed |
| **Linting** | ESLint | 9+ | `eslint .` output | ✅ Confirmed (0 errors) |

### Known Gaps (Not in codebase)

| Item | Classification | Note |
|---|---|---|
| CSRF protection | ⚠️ Probable | No CSRF middleware found in `src/` inspection. Absence of explicit CSRF middleware confirmed; vulnerability not demonstrated. |
| CORS wildcard '*' | ⚠️ Probable | `mini-services/chat-service/index.ts` restricts origins via `ALLOWED_ORIGINS` (no wildcard). `mini-services/tts-service/server.py` uses `Access-Control-Allow-Origin: '*'`. Contradiction between services; not a blanket wildcard across all services. |
| Stripe integration | ⚠️ Probable | `package.json` shows dependency; code inspection needed |
| embla-carousel-react | ✅ Confirmed | Present in `package.json` dependencies (contradicts earlier "not found" claim). |
| tw-animate-css | ✅ Confirmed | Present in `package.json` dev dependencies (contradicts earlier "not found" claim). |

---

## 2. Structure

The repository follows a **full-stack Next.js 16** architecture with the following top-level organization:

```
├── src/                    # Source code (Next.js app router)
│   ├── app/                # Next.js 13+ App Router pages & APIs
│   │   ├── api/           # API routes (auth, billing, modules, agents, documents)
│   │   ├── layout.tsx     # Root layout with Toaster, Lexend font, Material Symbols
│   │   ├── page.tsx       # Home page with auth flow + full app shell
│   │   └── verify/        # Verification pages
│   ├── components/        # React components (UI, 3D, 2D, educational)
│   │   ├── coordinator-view.tsx   # R25: coordination panel
│   │   ├── landscape3d.tsx        # 3D landscape scene
│   │   ├── lemur-vine-transition.tsx # Transition between views
│   │   ├── overworld2d.tsx        # 2D overworld/map navigation
│   │   ├── plans-view.tsx         # Subscription/plans view
│   │   ├── premium-studio.tsx     # Premium studio component
│   │   ├── scene3d.tsx            # 3D scene container
│   │   ├── worldmap2d.tsx         # 2D world map
│   │   ├── ui/                    # shadcn-ui component library
│   │   └── world/                 # World/map related components
│   ├── hooks/             # Custom React hooks
│   ├── lib/               # Core libraries and utilities
│   │   ├── auth/              # Authentication & RBAC (JWT, Argon2id, sessions)
│   │   ├── db.ts              # Prisma client singleton
│   │   ├── rag/               # Retrieval-Augmented Generation system
│   │   ├── agents/            # AI agent orchestration (5 agents)
│   │   ├── pedagogy/          # IRT theta estimation, FSRS scheduler
│   │   ├── llm/               # LLM integration (z-ai-web-dev-sdk)
│   │   ├── security/          # Rate limiting, password validation
│   │   ├── scoring/           # Writing/speaking scoring
│   │   ├── srs/               # Spaced repetition system
│   │   ├── events/            # System event emitter
│   │   ├── types.ts           # Central type definitions
│   │   └── utils.ts           # General utilities
│   ├── hooks/             # React hooks
│   └── proxy.ts           # API proxy/redirect
├── prisma/                # Database schema & migrations
│   ├── schema.prisma        # Full Prisma schema (80+ models)
│   └── migrations/          # Migration files
├── mini-services/         # Microservices (chat-service, tts-service)
├── scripts/               # Utility scripts (seed, generate reports, debugging)
├── tests/                 # Test suite
│   ├── unit/                # 72+ unit tests (Vitest)
│   ├── e2e/                # End-to-end tests (Playwright)
│   ├── load/               # Load tests (k6)
│   └── quarantine/          # Quarantined tests
├── docs/                  # Documentation
│   └── audits/              # Audit reports (this iteration)
│       ├── BASELINE_INVENTORY.md   # This file
│       └── BASELINE_TESTS.md       # Test execution results
├── public/                # Static assets (logo.svg, robots.txt)
├── packages/              # No monorepo packages detected
├── .env.example          # Environment variables template
├── bun.lock              # Bun lockfile (package manifests)
└── package.json           # Project dependencies (Next.js, Tailwind, shadcn-ui, Prisma, etc.)
```

### Key Directories Responsibility

| Directory | Responsibility |
|---|---|
| `src/app` | Next.js App Router: page routing, layout, API routes, metadata |
| `src/components` | React UI components: shadcn-ui wrappers, 3D scenes, 2D maps, educational components |
| `src/lib` | Core business logic: auth, db, RAG, agents, pedagogy, LLM, security |
| `prisma` | Database schema, ORM configuration, migrations |
| `mini-services` | WebSocket chat service, TTS service |
| `scripts` | Automation: seeding, report generation, debugging tools |
| `tests` | Unit tests, E2E tests, load tests |
| `docs` | Project documentation, audit reports |

---

## 3. Frontend

### Point of Entry
- `src/app/page.tsx` — Home/authentication entry point
- `src/app/layout.tsx` — Root HTML layout with Toaster, Lexend font

### Key Components

| Category | Components |
|---|---|
| **3D Scenes** | `scene3d.tsx` (container), `Leaves3D`, `Water3D`, `Mascot3D` (dynamic, ssr:false), `TravelGlobe`, `landscape3d.tsx` |
| **2D Maps** | `overworld2d.tsx` (dynamic, CEFR-based module path), `worldmap2d.tsx`, `landscape3d.tsx` |
| **UI Library** | shadcn-ui components: button, input, card, tabs, select, progress, badge, scroll-area, switch, textarea, slider, toast, toggle, tooltip, accordion, alert-dialog, aspect-ratio, avatar, collapsible, context-menu, dropdown-menu, hover-card, label, menubar, navigation-menu, popover, radio-group, separator, slot, switch, tabs, tooltip |
| **Educational** | `coordinator-view.tsx` (R25: groups & institutions), `premium-studio.tsx` |
| **Visual/Interactive** | `AxiomLogo` (animated SVG "A"), `animations` via framer-motion, `confetti` via canvas-confetti |
| **Gamification** | Confetti on achievements, progress bars, skill radial display |

### Navigation & Routing
- Next.js App Router with file-based routing
- Dynamic imports for 3D components (code-splitting)
- Auth-gated routes: `/` → login → `/dashboard` (protected)
- Module navigation: conversation → text → voice → typing → translation → reading

### State Management
- **Zustand**: global user state, auth cookies, notification state
- **TanStack Query**: server data fetching, caching, invalidation
- **URL SearchParams**: module selection, view mode toggling

### API Clients
- `fetch()` calls to `/api/*` routes
- Authentication via JWT cookies (`ax_access`, `ax_refresh`)
- Automatic token refresh on 401

### Resources & Styles
- **Globals**: `globals.css` with Tailwind directives, Lexend font, CSS variables for theming (crema/peach/amber/sage/clay palette)
- **Responsive**: Mobile-first Tailwind, collapsible sidebar, adaptive grid
- **Design Tokens**: CSS variables for colors, spacing, typography

### Map Components (Current Visual Design)
- **Previous**: 3D island exploration (referenced in `ImagenesReferenciaIslasModelos3D/`)
- **Current**: 2D illustrated design inspired by classic video game animation
- **Overworld2D**: CEFR-based module path visualization
- **WorldMap2D**: Global map view
- **LemurVineTransition**: Animated transition between states

---

## 4. Backend

### Point of Entry
- `src/app/api/` — All Next.js API routes
- `src/lib/db.ts` — Prisma client singleton

### Key Components

| Category | Details |
|---|---|
| **Routes** | `/api/auth` (register/login), `/api/modules`, `/api/messages`, `/api/agents`, `/api/documents`, `/api/billing/webhook`, `/api/coordinator` |
| **Controllers** | Implemented as Next.js route handlers (GET/POST/PUT/DELETE) |
| **Services** | Auth service (JWT + Argon2id), RAG retrieval, agent orchestration, billing (Mercado Pago) |
| **Models** | Prisma schemas (80+ models in `prisma/schema.prisma`) |
| **Middleware** | Security headers (via `next.config.ts`), rate limiting (in development) |
| **Authentication** | JWT access tokens (15 min TTL), refresh tokens (7 day TTL), Argon2id password hashing |
| **Authorisation** | RBAC: 4 roles (STUDENT, COORDINADOR, MAESTRO, ADMIN), 40+ permissions, per-route `requirePermission` guard |
| **Error Handling** | Global error boundaries, structured error responses, detailed logging to OTel |
| **Integration External** | Mercado Pago payment gateway, OpenRouter/LLM via z-ai-web-dev-sdk, WebSocket chat-service |

### Database Access
- Prisma ORM with SQLite (development) → PostgreSQL (production migration)
- 80+ Prisma models covering: users, profiles, subscriptions, learning sessions, vocabulary, RAG documents, agents, events, evaluations, progress

### Sessions & Progress
- `LearningSession`: tracks active learning sessions with IRT theta updates
- `UserProgress`: daily/weekly progress summaries (sessions count, minutes, vocabulary learned)
- `VocabularyItem` + `ReviewSchedule`: FSRS-based spaced repetition
- `SessionMessage` + `SessionEvaluation`: conversation history + pedagogical assessment

---

## 5. Data

### Database Engine
- **SQLite** (development, via Prisma)
- Migration path: change `provider` to `postgresql` in `prisma/schema.prisma` + update `DATABASE_URL`

### Schema Overview (key models)

| Model | Purpose |
|---|---|
| `User` | Core user record with email, passwordHash, name, roles, profiles |
| `UserProfile` | CEFR level, theta IRT ability, 4 skill scores (reading/writing/listening/speaking), learning mode, professional domain |
| `AuthSession` | JWT session management with revocation |
| `Subscription` / `Plan` | Billing cycles, Mercado Pago integration, feature flags |
| `LearningSession` | Active learning sessions with module, mode, scenario |
| `SessionMessage` | Conversation history within a session |
| `SessionEvaluation` | IRT theta updates, skill scores, error analysis per session |
| `VocabularyItem` | Personal vocabulary with FSRS parameters (stability, difficulty, retrievability) |
| `ReviewSchedule` | FSRS-scheduled review dates with priority scores |
| `UserDocument` | RAG user-uploaded documents (PDF, DOCX, TXT, MD, PNG, JPG) |
| `DomainContent` | Global knowledge base corpus by professional domain |
| `AgentMemory` / `AgentRun` | AI agent execution tracking and audit trail |
| `SystemEvent` | Event bus events (15 event types) with producer/consumer tracking |

### Relationships (simplified)
- `User → UserProfile` (1:1, required)
- `User → AuthSession` (1:N)
- `User → Subscription` (1:N)
- `User → LearningSession` (1:N)
- `User → VocabularyItem` (1:N)
- `LearningSession → SessionMessage` (1:N)
- `LearningSession → SessionEvaluation` (1:N)
- `UserDocument → DocumentChunk` (1:N)
- `DomainContent → VocabularyEntry/GrammarRule/Exercise/Pitfall` (1:N)

### Persistence of Progress
- Daily snapshots in `UserProgress` (denormalized from `LearningSession` data)
- FSRS review schedules in `ReviewSchedule` for vocabulary retention
- Theta IRT updates in `SessionEvaluation` → applied to `UserProfile.theta`
- Skill scores updated in `UserProfile` after each session

### Key Data Flows
1. **User onboarding**: Register → create `User` + `UserProfile` + `basico` subscription
2. **Session start**: Create `LearningSession` → user interacts via messages
3. **Session end**: Generate `SessionEvaluation` → update `UserProfile.theta` + `UserProgress`
4. **Vocabulary learning**: New terms added to `VocabularyItem` → scheduled in `ReviewSchedule`
5. **RAG document processing**: Upload → `UserDocument` → chunks in `DocumentChunk` → embeddings → `DomainContent`

---

## 6. Resources & Configuration

### Development Configuration
- **Environment variables**: `.env` (required: `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV`)
- **`.env.example`**: Template with all expected variables (without secret values)
- **Bun** as package manager and runtime
- **Prisma** with SQLite for local development

### Production Configuration
- **Vercel** for Next.js hosting (Pro plan)
- **Supabase** or managed PostgreSQL for production database
- **Sentry** for error tracking (Team plan)
- **Cloudflare Workers** for edge functions
- **Railway** for Hobby-grade infrastructure

### Scripts (from `package.json`)
| Script | Purpose |
|---|---|
| `dev` | `next dev -p 3000` — development server |
| `build` | `next build` — production build |
| `start` | `next start -p 3000` — production start |
| `lint` | `eslint .` — lint all files |
| `typecheck` | `tsc --noEmit` — TypeScript type checking |
| `test:unit` | `vitest run` — unit tests |
| `test:unit:watch` | `vitest` — interactive watch mode |
| `test:e2e` | `playwright test` — end-to-end tests |
| `test:load` | `k6 run tests/load/api-load.js` — load testing |
| `seed` | `bun run scripts/seed.ts` — seed database with demo data |
| `db:push` | `prisma db push` — push schema changes |
| `db:generate` | `prisma generate` — generate Prisma client |
| `db:migrate` | `prisma migrate dev` — create migrations |
| `db:reset` | `prisma migrate reset` — reset migrations |

### Docker
- No Dockerfile at root level
- Docker may be used in CI/CD pipeline (not explicitly configured in repo)

### CI/CD
- GitHub Actions configured (`.github` directory exists)
- Configuration may be in workflow files not fully inspected

### Graphics & Multimedia
- `assets/` folder under `public/` (referenced but not fully inspected)
- `ImagenesReferenciaIslasModelos3D/` — reference images for the old 3D island models
- SVG logo (`public/logo.svg`)
- Material Symbols Outlined font (Google Fonts in `layout.tsx`)

---

## 7. Architecture Map

```mermaid
flowchart TD
    subgraph Frontend [Frontend (Next.js App Router)]
        UI[React Components & UI Lib]
        State[Zustand + TanStack Query]
        Routes[Next.js File-Based Routing]
        3D[3D Scenes (three.js, react-three-fiber, dynamic ssr:false)]
        2D[2D Maps (overworld2d, worldmap2d)]
        AxiomLogo[Axiom Animated Logo SVG]
    end

    subgraph Backend [Backend (Next.js API Routes)]
        Auth[Auth: JWT, Argon2id, Sessions]
        RBAC[RBAC: 4 Roles × 40+ Permissions]
        API[API Route Handlers]
        Prisma[Prisma ORM ≤ SQLite / PostgreSQL]
        LLM[LLM: z-ai-web-dev-sdk → OpenRouter]
        Events[Event Bus: in-process EventEmitter]
    end

    subgraph Data [Data Layer]
        DB[(SQLite → PostgreSQL)]
        RAG[(RAG: Vector Store + Chunks)]
        KB[(Knowledge Base: DomainContent)]
    end

    %% Connections
    UI -->|fetches| API
    State -->|subscribes| API
    Routes -->|mounts| UI
    3D -->|renders| UI
    2D -->|navigates| UI
    AxiomLogo -->|displays| UI

    API -->|authenticates| Auth
    API -->|authorizes| RBAC
    API -->|queries| Prisma
    API -->|calls| LLM
    API -->|emits| Events

    Prisma -->|reads/writes| DB
    RAG -->|stores/retrieves| KB
    Events -->|event propagation| API

    style Frontend fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style Backend fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style Data fill:#fff3e0,stroke:#f57c00,stroke-width:2px
```

### Communication Flow Verification Status

| Path | Status | Evidence |
|---|---|---|
| Frontend → API (fetch) | ✅ Confirmed | `src/app/page.tsx` uses `fetch('/api/auth')`, `fetch('/api/modules')`, etc. |
| API → Prisma | ✅ Confirmed | `src/lib/db.ts` exports `db` Prisma client; all routes use `db.*` |
| API → LLM | ✅ Confirmed | `src/lib/llm/index.ts` wraps z-ai-web-dev-sdk; routes call LLM via API |
| Auth → JWT | ✅ Confirmed | `src/lib/auth/index.ts` issues/verifies JWTs with Argon2id password hashing |
| RBAC checks | ✅ Confirmed | `src/lib/auth/requirePermission` middleware enforces role-based access |
| Events (in-process) | ✅ Confirmed | `src/lib/events/index.ts` uses EventEmitter; events persisted to `SystemEvent` table |
| WebSocket chat | ⚠️ Partially verified | Mini-service exists but JWT verification was added recently (see security audit) |
| RAG retrieval | ✅ Confirmed | `src/lib/rag/` vector store + retrieval with CEFR filtering |
| Billing webhook | ✅ Confirmed | Mercado Pago webhook with signature verification (security audit) |

### Connections Not Verified in Code
- Direct database schema introspection (assumed from Prisma models)
- Real-time WebSocket event delivery across instances (known limitation: in-process EventEmitter)
- CSRF protection on API routes (known gap from security audit)
- OAuth social login flows (not implemented)

---

## 8. Risks Preliminary

| ID | Risk | Classification | Description | Mitigation Status |
|---|---|---|---|---|
| R1 | JWT secret fallback | **Confirmed** | Dev fallback secret (`DEV_FALLBACK_SECRET`) in `src/lib/auth/index.ts` when `JWT_SECRET` unset; throws at startup in production. Warning is not a protection. | Partially addressed: warning added, production fail-fast present |
| R2 | SQLite concurrency | **Probable** | SQLite file-level locking may limit concurrent writes (>50/sec cited in quality audit S2). No reproducible benchmark in repository. | Migration path to PostgreSQL documented; benchmark pending |
| R3 | In-memory vector store | **Confirmed** | `InMemoryVectorStore` (Map in memory) lost on restart; embeddings recomputed from chunks. Qdrant Cloud alternative persists if `QDRANT_URL` set. Not all data is lost if chunks persist in DB and are reloaded via `bulkLoad`. | Qdrant Cloud migration planned when >10K chunks |
| R4 | CSRF protection absence | **Probable** | No CSRF middleware found in `src/`. Cookies are `httpOnly`, `SameSite=lax`, `secure` in production. Absence of explicit CSRF confirmed; vulnerability not demonstrated without PoE. | CSRF middleware needed before production |
| R5 | CORS configuration | **Confirmed (matizado)** | `mini-services/chat-service/index.ts` restricts origins via `ALLOWED_ORIGINS` (no wildcard). `mini-services/tts-service/server.py` uses `Access-Control-Allow-Origin: '*'`. Not a blanket wildcard across all services. | Restrict tts-service origins; chat-service already restricted |
| R6 | LLM cost exposure | **Probable** | No per-user rate limiting on LLM API calls found. Token/cost tracking exists (`recordMetric`) but no enforcement. | Rate limiter middleware planned (TD12) |
| R7 | Password strength | **Confirmed (corregido)** | `validatePasswordStrength()` validates length 8-128, uppercase, lowercase, digit, special char, common passwords, sequences, and repetitions. Not only `length >= 8`. | Additional rules present; no zxcvbn-style library yet |
| R8 | Agent surface area | **Probable** | 5 agents implemented; larger code surface = more attack surface | Documented trade-off; AI Tutor + Learning are essential |
| R9 | Build errors hidden | **Confirmed** | `next.config.ts` previously had `ignoreBuildErrors: true` | Fixed: now `ignoreBuildErrors: false`, `reactStrictMode: true` |
| R10 | PII in logs | **Probable** | Basic regex redaction may miss Mexican SSN/CURP/RFC | Replace with Presidio for Fase 2 |

---

## 9. Dependencies (Selected)

Key runtime dependencies (from `package.json`):

| Package | Version | Purpose |
|---|---|---|
| `next` | `^16.1.1` | React framework |
| `react` | `^19.0.0` | UI library |
| `react-dom` | `^19.0.0` | DOM rendering |
| `@radix-ui/react-*` | `^1.x.x` | Accessible UI primitives |
| `tailwindcss` | `^4.0.0` | Utility-first CSS |
| `prisma` | `^6.11.1` | ORM |
| `@prisma/client` | `^6.11.1` | Prisma client |
| `zod` | `^4.0.2` | Schema validation |
| `zod-to-openapi` | `^8.5.0` | OpenAPI spec generation |
| `argon2` | `^0.44.0` | Password hashing |
| `jose` | `^6.2.3` | JWT implementation |
| `tanstack/react-query` | `^5.82.0` | Data fetching & caching |
| `zustand` | `^5.0.6` | Global state |
| `recharts` | `^2.15.4` | Charts |
| `framer-motion` | `^14.0.0` | Animations |
| `three` | `0.180.0` | 3D graphics |
| `@react-three/fiber` | `^9` | React renderer for three.js |
| `playwright` | `^1.61.1` | E2E testing |
| `vitest` | `^4.1.10` | Unit testing |
| `k6` | `^0.0.0` | Load testing |

Dev dependencies include: `@types/react`, `@types/three`, `eslint`, `eslint-config-next`, `typescript`, `@tailwindcss/postcss`, `tw-animate-css`. `embla-carousel-react` is also present as a runtime dependency (contradicts earlier "not found" claim in this document).

---