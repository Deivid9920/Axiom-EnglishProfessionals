# Fase II — Verificación del trabajo recibido

**Rama:** `feat/01-pilot-foundation` · **HEAD:** `20e3291` (sin commits nuevos)
**Fecha:** 2026-12-08 · **Estado:** revisión independiente de los cambios en el árbol de trabajo, sin commits.

---

## 1. Alcance de esta revisión

La Fase II se recibió con modificaciones sin versionar en el árbol de trabajo. Se verifican una por una contra el alcance de PHASES.md §3, sin rehacer lo que ya estaba correcto.

## 2. Cambios recibidos (hecho comprobado: `git diff`)

| Archivo | Naturaleza del cambio |
|---|---|
| `src/lib/billing/plans.ts` | Añade la capacidad `professionalStudioEnabled` a `PLAN_CONFIG` y a las features de los 4 planes (`basico: false`, `pro`/`equipo`/`enterprise`: `true`) |
| `src/app/api/premium/report/route.ts` | Verifica `professionalStudioEnabled` antes de generar el informe (403 si no aplica) |
| `src/app/api/premium/review-item/route.ts` | ídem |
| `src/app/api/premium/drafts/route.ts` | ídem en GET, POST y DELETE (helper `checkStudioAccess`) |
| `src/app/api/modules/route.ts` | `PROFESSIONAL_STUDIO_MODES` (`professional_writing`, `interview_sim`, `meeting_sim`) verificado en POST **y en PUT** |
| `src/app/page.tsx`, `src/components/premium-studio.tsx` | Tipos y condición de visibilidad alineados con `professionalStudioEnabled` |
| `tests/unit/billing.test.ts` | Casos para la nueva capacidad |
| `tests/unit/premium-access.test.ts` (nuevo) | Prueba de denegación 403 en las 6 rutas |
| `tests/unit/pilot-curriculum.test.ts` (nuevo) | Blinda 10 módulos, 140 nodos, 45 h por módulo y 450 h totales |
| `.github/copilot-instructions.md`, `.github/instructions/mermaid.instructions.md` (nuevos) | Instrucciones del asistente para diagramas Mermaid |

## 3. Veredicto por criterio de PHASES.md §3.4

| Criterio | Resultado | Evidencia |
|---|---|---|
| Fuente de verdad única para capacidades | **Cumplido** | `checkFeatureAccess` reutilizada; las 6 rutas leen `PLAN_CONFIG` |
| Sin duplicar currículo por plan | **Cumplido** | No se duplicó contenido; la capacidad es booleana |
| Control en backend, no solo en UI | **Cumplido** | PUT de `/api/modules` también verifica (evita continuar una sesión tras una baja de plan) |
| Sin condiciones de interfaz como único control | **Cumplido** | La UI (`isPremium`) y el backend coinciden en la misma flag |
| Sin motores pedagógicos duplicados | **Cumplido** | `src/lib/books`, `session`, `adaptive` intactos |

## 4. Observaciones técnicas

1. **No requiere migración de esquema.** `checkFeatureAccess` resuelve desde `PLAN_CONFIG` en memoria (`src/lib/billing/index.ts:83`), no desde columnas de `Plan`. `featuresJson` ya persiste el objeto completo. Por tanto la ausencia de una columna `professionalStudioEnabled` en `prisma/schema.prisma` **no es un defecto**: cambiar el esquema habría exigido migración destructiva sin necesidad.
2. **Patrón coherente.** El `PROFESSIONAL_STUDIO_MODES` centraliza los tres modos Premium, evitando la condición parcial anterior (`module === 'text' && mode === 'professional_writing'`) que dejaba fuera `interview_sim` y `meeting_sim`.
3. **Riesgo residual (bajo, documentado):** los tests nuevos usan `vi.mock('@/lib/auth')` con un usuario fijo. No prueban la ruta con credenciales reales; la comprobación de sesión real está cubierta por los E2E existentes.

## 5. Validaciones ejecutadas sobre el trabajo recibido

| Comando | Resultado |
|---|---|
| `bunx vitest run tests/unit/pilot-curriculum.test.ts tests/unit/premium-access.test.ts tests/unit/billing.test.ts` | **PASA** — 19 pruebas, 3 archivos (exit 0) |
| `bun run typecheck` | **PASA** (exit 0) |

## 6. Conclusión

La Fase II queda **aceptada**: el alcance Pilot conserva 10 módulos y 450 h, Premium está diferenciado por capacidad verificada en backend, y no se duplicaron motores ni fuentes de verdad. Sin bloqueos para continuar.

**Pendiente externo sin cambios:** estado de GitHub Actions no comprobado.