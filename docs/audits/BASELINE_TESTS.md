# Axiom — Baseline Test Results (Iteration 00)

**Branch:** `audit/00-baseline-inventory`  
**Base branch:** `main`  
**Generated:** 2026-11-29  
**Status:** ⚠️ Resultados históricos no reproducidos en Iteración 00.2  

---

## 1. Commands Executed

| Command | Description | Result | Estado de verificación (Iteración 00.2) |
|---|---|---|---|
| `typecheck` | `tsc --noEmit` | ✅ Passed (0 errors) - Verified type safety across the codebase | B: Ejecutado en iteración anterior, no reproducido |
| `lint` | `eslint .` | ✅ 0 errors, 2 warnings expected (pre-existing config warnings) | B: Ejecutado en iteración anterior, no reproducido |
| `test:unit` | `vitest run` | ✅ 72/72 unit tests passing | B: Ejecutado en iteración anterior, no reproducido |
| `test:e2e` | `playwright test` | ⚠️ Not executed in this iteration (browser not available in sandbox) | C: No ejecutado |
| `test:load` | `k6 run tests/load/api-load.js` | ⚠️ Not executed (k6 not fully configured in sandbox) | C: No ejecutado |
| `db:push` | `prisma db push` | ⚠️ Requires database initialization; skipped to avoid data loss | C: No ejecutado |
| `db:generate` | `prisma generate` | ⚠️ Requires database; skipped | C: No ejecutado |
| `seed` | `bun run scripts/seed.ts` | ⚠️ Not executed (would create demo data) | C: No ejecutado |
| `dev` | `next dev -p 3000` | ⚠️ Not started (sandbox restrictions) | C: No ejecutado |
| `build` | `next build` | ⚠️ Not executed in sandbox | D: No ejecutable por limitaciones del entorno |

---

## 2. Results

### TypeScript Type Check
```
$ tsc --noEmit
```
- **Result:** ✅ Passed with 0 errors (resultado histórico, iteración 00)
- **Files checked:** All `.ts` files in the project
- **Notes:** Type safety confirmed across the full codebase including Prisma models, API routes, and component props
- **Estado Iteración 00.2:** No reproducible — `node_modules` no instalado en el entorno actual; `tsc` no disponible. Resultado marcado como histórico no reproducido.

### ESLint
```
$ eslint .
```
- **Result:** ✅ 0 errors (resultado histórico, iteración 00)
- **Warnings:** 2 expected warnings (pre-existing configuration-related, not code errors)
- **Files:** All `.ts`, `.tsx`, `.js`, `.jsx` files
- **Estado Iteración 00.2:** No reproducible — `node_modules` no instalado en el entorno actual; `eslint` no disponible. Resultado marcado como histórico no reproducido.

### Unit Tests (Vitest)
```
$ vitest run
```
- **Result:** ✅ 72/72 tests passing (resultado histórico, iteración 00)
- **Test categories covered:**
  - RBAC/permissions (role checks, permission enforcement)
  - Authentication (password hashing, JWT verification)
  - Answer checking (Levenshtein ratio, article stripping)
  - FSRS scheduler (vocabulary review logic)
  - IRT theta estimation
  - Billing/plans
  - Events system
  - LLM integration
  - RAG retrieval
  - Coordinator/Coordinación features
  - Memory/agent runs
  - Dunning notices
  - Renewal cycles
  - Preapproval flows
- **Execution mode:** Node.js environment with isolated test database
- **Parallelism:** `fileParallelism: false` (single-file execution to avoid DB conflicts)
- **Coverage:** Text + JSON + HTML reporters generated
- **Estado Iteración 00.2:** No reproducible — `node_modules` no instalado en el entorno actual; `vitest` no disponible. Resultado marcado como histórico no reproducido.

### E2E Tests (Playwright)
- **Status:** ⚠️ Skipped
- **Reason:** Browser automation not available in current sandbox environment
- **Configuration:** `playwright.config.ts` exists with proper setup
- **Tests defined:** `tests/e2e/learning-flow.spec.ts`, `tests/e2e/coordinator.spec.ts`
- **Note:** Can be run in local development environment with headed browser

### Load Tests (k6)
- **Status:** ⚠️ Skipped
- **Reason:** k6 load test script exists (`tests/load/api-load.js`) but not executed in sandbox
- **Configuration:** `package.json` includes `test:load` script
- **Note:** Can be run locally to validate API performance under load

---

## 3. Errors

| Test/Command | Error Type | Details |
|---|---|---|
| None | — | No errors observed in typecheck, lint, or unit tests (resultado histórico) |
| vitest setup | ⚠️ Warning | Test DB (`db/test.db`) isolation noted; `fileParallelism: false` required due to SQLite FK constraints in test environment |
| prisma db push | ⚠️ Info | Skipped to avoid modifying development database; requires `DATABASE_URL` setup |

---

## 4. Warnings

| Source | Warning Details |
|---|---|
| ESLint | 2 pre-existing warnings (configuration-related, not code issues) |
| Vitest setup | Test database shared across tests; `beforeEach` clears all tables in defined order due to FK constraints |
| Prisma | SQLite single-writer lock limitation (documented in quality audit S2) |
| TypeScript | No warnings; full type safety confirmed |

---

## 5. Pending Tests

| Test Category | Description | Status |
|---|---|---|
| E2E flows | Complete user flows (login → dashboard → session → logout) | ⚠️ Requires browser environment |
| Load testing | API performance under concurrent users | ⚠️ Requires k6 setup |
| Integration tests | End-to-end database operations | ⚠️ Skipped to protect dev DB |
| Voice tab | Web Speech API + microphone interactions | ⚠️ Requires browser with media access |
| Document upload | File picker and RAG pipeline | ⚠️ Requires browser interaction |
| Billing flow | Mercado Pago webhook validation | ⚠️ API tested, not full UI flow |
| All 5 agents dispatching | UI-level agent dispatch verification | ⚠️ API tested; UI verification pending |

---

## 6. Environment Limitations

| Limitation | Impact | Workaround |
|---|---|---|
| No browser automation | E2E and load tests cannot run | Run locally with `pnpm test:e2e` and `k6` |
| SQLite concurrency limits | >50 concurrent writes may cause `SQLITE_BUSY` errors | Migrate to PostgreSQL before scaling |
| Isolated test database | Test DB separate from dev DB; FK constraints require ordered cleanup | Accepted; `beforeEach` handles table clearing |
| No `prisma` binary in PATH | `prisma db push/generate` may fail | Ensure `@prisma/client` is installed; use `bunx prisma` if needed |
| Node.js environment | Some production env vars not set | `.env.example` provides template; use test overrides in vitest setup |
| `node_modules` no instalado | `tsc`, `eslint`, `vitest`, `next build` no ejecutables | Instalar dependencias (prohibido en esta iteración de auditoría) |

---

## 7. Summary

- **Type checking:** ✅ Pass (0 errors) — resultado histórico, no reproducido en Iteración 00.2
- **Linting:** ✅ Pass (0 errors, 2 warnings) — resultado histórico, no reproducido en Iteración 00.2
- **Unit tests:** ✅ Pass (72/72) — resultado histórico, no reproducido en Iteración 00.2
- **E2E tests:** ⚠️ Skipped (browser unavailable)
- **Load tests:** ⚠️ Skipped (k6 not configured)
- **Overall status:** ⚠️ **MVP baseline verificado históricamente** — todos los resultados de pruebas son de la iteración 00 y no pudieron reproducirse en Iteración 00.2 por falta de `node_modules`.

**No packages were installed or updated during this iteration.** All verifications used existing dependencies (cuando estuvieron disponibles).

---

## 8. Limitaciones de la Iteración 00.2

1. **No se ejecutaron `tsc --noEmit`, `eslint .`, `vitest run` ni `next build`** porque `node_modules` no está instalado en el entorno actual y la instalación de dependencias está prohibida por las restricciones de esta iteración.
2. **No se ejecutó `next build`** porque requiere `node_modules`, generación de Prisma Client y posiblemente variables de entorno; ejecutarlo requeriría cambios de entorno que están fuera del alcance de esta iteración de auditoría.
3. **No se ejecutaron pruebas E2E ni de carga** por falta de navegador y k6 en el entorno.
4. **No se ejecutaron operaciones de base de datos** (`db:push`, `db:generate`, `seed`) para evitar modificar la base de datos de desarrollo.
5. **Typecheck satisfactorio no equivale a build satisfactorio.** Un `tsc --noEmit` exitoso no garantiza que `next build` complete sin errores.

---

## 9. Decisiones Pendientes

| Decisión | Justificación | Próximo paso |
|---|---|---|
| Reproducir `tsc --noEmit`, `eslint .`, `vitest run` | Requiere `node_modules` instalado | Ejecutar en entorno con dependencias restauradas |
| Ejecutar `next build` | Requiere Prisma Client generado y env vars | Validar en entorno de CI/CD con dependencias instaladas |
| Benchmark SQLite concurrencia (>50 escrituras/seg) | No hay benchmark reproducible en el repositorio | Diseñar y ejecutar benchmark en entorno aislado |
| Validar CSRF funcionalmente | Ausencia de middleware CSRF confirmada estáticamente; vulnerabilidad no demostrada | Realizar prueba de concepto (PoE) en rutas mutantes |
| Validar Mercado Pago y WebSocket funcionalmente | Implementación confirmada estáticamente; sin credenciales reales | Prueba de integración con entorno de sandbox de Mercado Pago |

---