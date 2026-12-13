# Fase III — Auditoría del motor pedagógico y de aprendizaje adaptativo

**Rama:** `feat/01-pilot-foundation`
**HEAD auditado:** `20e3291` (mismo commit que `main`)
**Fecha de la auditoría:** 2026-12-08 (sesión de trabajo local)
**Alcance:** §4 de `PHASES.md` — validar la implementación existente **sin sustituir algoritmos funcionales**.

---

## 1. Veredicto

El motor pedagógico determinista (R14/R15) está **implementado, probado y conectado al progreso del usuario**, y su
integridad se verificó con pruebas nuevas contra la base de datos aislada de tests (15 casos, todos en verde).

Sin embargo, la auditoría destapa **tres defectos reales de integridad pedagógica** que el plan debe corregir antes
de publicar, más **un bloque de código muerto que fabrica datos**. Ninguno de los cuatro se había documentado antes.

| # | Defecto | Gravedad | Evidencia |
|---|---|---|---|
| D1 | El agente «Learning» **fabrica aciertos con `Math.random()`** y con eso modifica `theta` y `cefrCurrent` del estudiante | **Crítica** | `src/lib/agents/agents.ts:270` |
| D2 | El nodo final del módulo se aprueba con **score fijo `1`** sin evaluación algorítmica | **Alta** | `src/app/page.tsx:2545` → `applyAttempt(..., 1)` |
| D3 | La etiqueta `difficulty` de los ítems **amplifica** el desplazamiento de theta en vez de atenuarlo: contradice el comentario del código y la intuición pedagógica documentada | Media | `src/lib/adaptive/index.ts:134` |
| D4 | **Duplicidad de motores SRS**: SM-2 (activo, `src/lib/srs`) y FSRS (`src/lib/pedagogy`, inerte) sobre tablas distintas; `VocabularyItem` nunca se crea | Media (deuda) | ver §5 |

**Ninguno de estos defectos se corrige en esta fase** — son hallazgos para el plan de remediación (§8), ya que la
Fase III es de auditoría y la política del repositorio exige no debilitar controles ni alterar algoritmos
funcionales sin autorización explícita.

---

## 2. Qué se inspeccionó

| Componente | Archivo | Estado |
|---|---|---|
| IRT 3PL + estimación bayesiana de θ | [src/lib/pedagogy/index.ts](/c:/Users/david/Downloads/Axiom repo v1/src/lib/pedagogy/index.ts) | Implementado, correcto |
| FSRS | [src/lib/pedagogy/index.ts](/c:/Users/david/Downloads/Axiom repo v1/src/lib/pedagogy/index.ts) | Implementado, **no conectado** (ver §5) |
| Modelo de retención de Weibull | [src/lib/pedagogy/index.ts](/c:/Users/david/Downloads/Axiom repo v1/src/lib/pedagogy/index.ts) | Implementado, correcto, sin uso funcional |
| SM-2-lite + persistencia | [src/lib/srs/index.ts](/c:/Users/david/Downloads/Axiom repo v1/src/lib/srs/index.ts), [src/lib/srs/server.ts](/c:/Users/david/Downloads/Axiom repo v1/src/lib/srs/server.ts) | Implementado, **activo y persistente** |
| Session Composer (flujo de 6 etapas) | [src/lib/session/index.ts](/c:/Users/david/Downloads/Axiom repo v1/src/lib/session/index.ts) | Implementado, determinista |
| Motor adaptativo (secuenciación, selección, θ, unlock) | [src/lib/adaptive/index.ts](/c:/Users/david/Downloads/Axiom repo v1/src/lib/adaptive/index.ts) | Implementado, ver D3 |
| Evaluación lingüística determinista | [src/lib/algorithms/index.ts](/c:/Users/david/Downloads/Axiom repo v1/src/lib/algorithms/index.ts), [src/lib/scoring/index.ts](/c:/Users/david/Downloads/Axiom repo v1/src/lib/scoring/index.ts), [src/lib/answer-check.ts](/c:/Users/david/Downloads/Axiom repo v1/src/lib/answer-check.ts) | Implementado, verificado |
| Progreso, métricas y CEFR | `src/app/api/session/route.ts`, `src/app/api/curriculum/route.ts` | Implementado |
| Agentes pedagógicos | [src/lib/agents/agents.ts](/c:/Users/david/Downloads/Axiom repo v1/src/lib/agents/agents.ts), [src/lib/agents/tools.ts](/c:/Users/david/Downloads/Axiom repo v1/src/lib/agents/tools.ts) | Ver D1 |
| RAG aplicado al aprendizaje | [src/lib/rag/](/c:/Users/david/Downloads/Axiom repo v1/src/lib/rag) | **Fuera del alcance auditorio de esta fase** → Fase IV |

> BLEU: **sí existe** en el sistema real ([`computeBLEU`](/c:/Users/david/Downloads/Axiom repo v1/src/lib/algorithms/index.ts) dentro de `evaluateTranslation`, BLEU-4 simplificado con penalización por brevedad). No era una mención de documentación vacía.

---

## 3. IRT 3PL — verificado

Formulación implementada en [irtProbability](/c:/Users/david/Downloads/Axiom repo v1/src/lib/pedagogy/index.ts:31):

$$P_j(\theta) = c_j + \frac{1 - c_j}{1 + \exp(-a_j(\theta - b_j))}$$

Con $a_j$ discriminación, $b_j$ dificultad, $c_j$ adivinación. **La formulación corresponde exactamente al modelo 3PL**
y los parámetros se interpretan correctamente (comprobado en las pruebas: $P(\theta=b)=(1+c)/2$,
$P(\theta\to-\infty)=c$, $P(\theta\to+\infty)\to1$).

Estimación de θ: MAP con prior gaussiano $\mathcal{N}(\text{priorMean}, \text{priorSd}^2)$ mediante rejilla
fina ($-3.0 \to 2.5$, paso 0.05) más 5 iteraciones de refinamiento Newton con diferencias finitas ($h=0.01$).
El error estándar se deriva del Hessiano: $SE = \sqrt{-1/\mathcal{L}''(\theta^*)}$. θ queda acotado a $[-3.5, 3.0]$.

**Parámetros de los ítems — hallazgo:** en el único consumo real (`progress.update`, vía agente) los ítems se
construyen con `a = 1.0`, `b = 0.0`, `c = 0.25` **fijos para todos** ([agents.ts:257](/c:/Users/david/Downloads/Axiom repo v1/src/lib/agents/agents.ts:257)).
Es decir: no hay calibración por ítem; la dificultad real de cada pregunta no entra al modelo. La IRT es
matemáticamente correcta, pero **degenera a un modelo de 1 parámetro** tal como se usa hoy.

**Tratamiento de respuestas incorrectas:** correcto (entran por verosimilitud logarítmica con epsilon 1e-10; no hay
división por cero ni log de negativo). **Estabilidad numérica:** correcta.

**Consumo real:** `estimateTheta` sólo se invoca desde la herramienta `progress.update` del orquestador
([tools.ts:117](/c:/Users/david/Downloads/Axiom repo v1/src/lib/agents/tools.ts:117)), que a su vez sólo la ejecuta
el Learning Agent. No está conectada al flujo de lecciones del camino (que usa `thetaShift`, §4).

---

## 4. Evaluación lingüística determinista — verificado

El LLM **no es juez único** de ninguna evaluación crítica:

- **Práctica calibrada** (`mcq`, `gap`, `order`, `translate`, `dialogue`): corrección determinista en cliente
  ([page.tsx:2339-2426](/c:/Users/david/Downloads/Axiom repo v1/src/app/page.tsx:2339)) con
  [`translationMatches`](/c:/Users/david/Downloads/Axiom repo v1/src/lib/answer-check.ts:50) (ratio de Levenshtein ≥ 0.82,
  artículo inicial neutralizado) y [`orderMatches`](/c:/Users/david/Downloads/Axiom repo v1/src/lib/answer-check.ts:60)
  (tolerante a comas). El servidor recalcula el score desde los conteos, sin confiar en un veredicto del modelo.
- **Producción escrita** ([scoreWriting](/c:/Users/david/Downloads/Axiom repo v1/src/lib/scoring/index.ts:60)): rúbrica
  algorítmica de 4 criterios (longitud, uso de estructuras objetivo, variedad léxica TTR, mecánica
  mayúsculas/puntuación). Autoritativa en servidor.
- **Producción oral** ([scoreSpeaking](/c:/Users/david/Downloads/Axiom repo v1/src/lib/scoring/index.ts:130)): F1 de
  tokens con tolerancia de erratas (distancia ≤ 1). Autoritativo en servidor.
- **Traducción** ([evaluateTranslation](/c:/Users/david/Downloads/Axiom repo v1/src/lib/algorithms/index.ts)):
  BLEU-4 + Levenshtein + word accuracy + similitud semántica (coseno) + gramática heurística + vocabulario,
  con pesos explícitos y CEFR inferido.

**Advertencia de `PHASES.md` atendida:** «no confundas similitud textual con corrección lingüística». La
similitud textual se usa como **una** señal ponderada (25 % BLEU, 25 % word accuracy, 20 % semántica), nunca como
veredicto único; la gramática heurística y el vocabulario objetivo tienen peso propio. El LLM (modo
`professional_writing`) emite una rúbrica estructurada (`===AXIOM_RUBRIC===`) que **complementa**, no sustituye.

---

## 5. FSRS frente a SM-2 — duplicidad real (D4)

Existen **dos** motores de repetición espaciada con persistencia independiente:

| | SM-2-lite | FSRS |
|---|---|---|
| Motor | `src/lib/srs` | `src/lib/pedagogy` (`fsrsUpdate`) |
| Tabla | `ReviewItem` | `VocabularyItem` |
| Consumo | `Session Composer`, `/api/srs`, `RepasoRunner` en `page.tsx` | **sólo** herramienta `vocabulary.review` |
| ¿Crea ítems? | Sí, `commitNewItems` (5 vocab + 2 chunks por nodo) | **Nunca** (0 inserciones en todo el código) |

Consecuencias:

1. `vocabulary.review` (herramienta protegida por `agent.learning.dispatch`) sólo puede operar sobre ítems que
   **ningún código crea**: es funcionalmente inalcanzable en producción.
2. `/api/progress` y `/api/admin/user-stats` reportan `vocabularyItems: 0` como métrica de aprendizaje,
   mostrando un motor que nunca aprendió nada.
3. Dos modelos de memoria distintos sobre poblaciones distintas: el estudiante repasa con SM-2 mientras FSRS
   permanece inerte. No hay «repetición espaciada convertida en temporizador» en SM-2 (se verificó: escalera
   1/3/ease, caída a 1 día tras olvido, ease acotado 1.3–2.8), pero sí **dos fuentes de verdad**.

**Nota de persistencia FSRS (lo que pide §4.2):** el modelo en sí es correcto (estabilidad, dificultad, intervalo
derivado de $t = -S\ln(0.9)$) y **persistiría** todos sus campos en `VocabularyItem`. El defecto no es el modelo,
es que nadie lo alimenta.

---

## 6. Integridad pedagógica (§4.4)

Verificado con pruebas nuevas sobre BD aislada ([tests/unit/pedagogy-progress.test.ts](/c:/Users/david/Downloads/Axiom repo v1/tests/unit/pedagogy-progress.test.ts)):

| Riesgo | Estado | Prueba |
|---|---|---|
| Actualizaciones duplicadas | **Mitigado**: nodo completado rechaza reenvíos (`applySession` devuelve error) y no vuelve a tocar θ ni skills | «no otorga crédito duplicado…» |
| Pérdida de resultados | **Mitigado**: cada sesión queda en `PracticeSession` con `thetaBefore/thetaAfter`, scores por etapa y `completedNode` | «registra la práctica en PracticeSession» |
| Avances sin evidencia | **Mitigado en el camino**: 3 sesiones + checkpoint ≥ 80 obligatorios; checkpoint alto en sesión 1 o 2 **no** completa el nodo | «no completa el nodo sin las 3 sesiones requeridas» |
| Recompensas por actividades incompletas | **Mitigado**: progreso parcial tope 0.95 hasta el checkpoint | «no completa el nodo…» |
| Cambios de nivel sin criterios verificables | **Presente en 2 rutas**: D1 (θ/CEFR por `Math.random()`) y D2 (final aprobado con score 1) | — |

---

## 7. Defectos detallados

### D1 — Crítico: aciertos simulados con `Math.random()`

En [agents.ts:268-272](/c:/Users/david/Downloads/Axiom repo v1/src/lib/agents/agents.ts:268), el Learning Agent
construye las respuestas IRT así:

```ts
const responses = evaluations.length > 0
  ? evaluations.map(...)
  : userMessages.map(() => ({
      itemId: 'placeholder',
      correct: Math.random() > 0.4,  // MVP: simulate
    }))
```

Y `evaluations` proviene de `SessionEvaluation`, tabla que **ningún código del producto escribe**
(0 inserciones verificadas). Por tanto la rama activa es siempre la simulada: cada fin de sesión de conversación
genera entre 0 y N aciertos aleatorios, que `progress.update` convierte en θ nuevo y en `cefrCurrent` nuevo.

Alcance real: `USER_COMPLETED_LESSON` se emite desde `PATCH /api/modules` (con `sessionId` válido → el agente
**sí** corre, porque `STUDENT` tiene `agent.learning.dispatch`) y desde `/api/typing` y `/api/translation`
(allí el `sessionId` es un `TypingResult.id`/`TranslationResult.id`, no una `LearningSession`: el agente
devuelve `skipped: session_not_found`, no hay daño).

**Impacto:** el nivel CEFR del estudiante puede subir o bajar por azar, sin ninguna evidencia de aprendizaje.
Viola §4.4 («cambios de nivel sin criterios verificables») y la política de honestidad del repositorio.

### D2 — Alta: el nodo final se aprueba con score fijo

[FinalEvalTab](/c:/Users/david/Downloads/Axiom repo v1/src/app/page.tsx:2545) envía
`onComplete(lesson.topicId, 1)` tras 4 turnos de chat, sin derivar puntuación alguna. `applyAttempt`
([adaptive/index.ts:300](/c:/Users/david/Downloads/Axiom repo v1/src/lib/adaptive/index.ts:300)) recibe `score01 = 1`,
marca el tema `completed`, fija `progress: 1` y empuja la EMA de habilidad con 100 puntos.

Impacto: cualquier conversación de 4 mensajes completa la evaluación final del módulo y, con ello,
desbloquea el módulo siguiente (la regla `canAdvance` sólo exige `finalDone`, promedio ≥ 70 y θ ≥ piso).
La rúbrica del LLM (`===AXIOM_RUBRIC===`) existe en el prompt pero **no se parsea ni se persiste**.

### D3 — Media: la `difficulty` amplifica el error en vez de atenuarlo

```ts
const raw = (p - 0.6) * (0.3 + difficulty * 0.4)   // difficulty ∈ [0,1]
```

Con `p = 0` (todo mal): `difficulty = 0.1` → −0.204; `difficulty = 0.9` → −0.300 → recortado a −0.25.
El comentario del código dice «el fallo en uno fácil resta más», que es lo pedagógicamente esperado, pero la
fórmula hace lo contrario. No es un error numérico — es una semántica invertida respecto a su propia
documentación. (Las pruebas nuevas fijan el comportamiento actual y documentan la discrepancia; no se
modifica el algoritmo en esta fase.)

### D4 — Duplicidad SRS (ver §5)

---

## 8. Plan de remediación propuesto (requiere autorización)

Orden sugerido, cada uno aislado y verificable:

1. **D1** — Eliminar la rama simulada. Opción A (mínima, honesta): si ` SessionEvaluation` está vacío,
   `progress.update` no debe escribir θ ni CEFR: devolver `skipped: 'sin evidencia'`. Opción B (completa):
   crear las evaluaciones desde conteos ya deterministas (mensajes del usuario + correcciones extraídas).
   Recomiendo A para cerrar el agujero de integridad de inmediato.
2. **D2** — Parsear `===AXIOM_RUBRIC===` de la respuesta del evaluador, mapear las 4 dimensiones a 0-1,
   exigir un mínimo (p. ej. 60) para aprobar y persistir la rúbrica; sin rúbrica válida, no completar el nodo.
3. **D3** — Corregir la semántica: `(p - 0.6) * (0.7 - difficulty * 0.4)` (el fallo en ítem fácil pesa más),
   con prueba que fije la dirección. Requiere decisión explícita: cambia métricas existentes.
4. **D4** — Decidir un único motor. Recomendación: conservar SM-2 (activo, probado, conectado al progreso)
   y hacer que `commitNewItems` alimente también `VocabularyItem` con sus campos FSRS, de modo que
   `vocabulary.review` y las métricas de `/api/progress` dejen de estar inertes. Alternativa: retirar FSRS.
5. **Ítems IRT calibrados** — Asignar `a/b/c` por ítem desde `difficulty` del banco
   (`bank.difficulty` ∈ [0,1] → `b = -2 + 4*d`, `a = 0.5 + d`, `c = 0.2` para MCQ). Sin esto, la IRT
   seguirá siendo un modelo de un parámetro.

---

## 9. Pruebas ejecutadas (resultados reales)

| Comando | Resultado |
|---|---|
| `bunx vitest run tests/unit/pedagogy-progress.test.ts` | **PASS** — 15/15 tests (8.3 s) |
| `bunx vitest run` (suite completa) | **PASS** — 275 tests / 29 ficheros (29.4 s) |
| `bun run typecheck` | **PASS** — exit 0 |
| `bun run lint` | **PASS** — exit 0, 1 advertencia preexistente (`no-page-custom-font` en `src/app/layout.tsx:46`, ajena a esta fase) |

Estado previo de la suite: 251 tests. Ahora: 275 (+24: 15 nuevos de esta fase, 9 heredados de Fase II).

**Pruebas nuevas** ([tests/unit/pedagogy-progress.test.ts](/c:/Users/david/Downloads/Axiom repo v1/tests/unit/pedagogy-progress.test.ts)):
gating de dominio (4), SRS persistente e idempotente (2), IRT 3PL (5), FSRS estabilidad (4).
Todas se ejecutan contra la base de datos SQLite aislada que crea `tests/vitest-global-setup.ts`
(`prisma db push` + `scripts/seed.ts`); no tocan la base real.

**No ejecutado:** E2E Playwright (la Fase III no cambiaUI servida; la suite E2E quedó verificada en Fase I) ni
`bun run build`. No se ejecutó `next build` porque esta fase no introduce cambios de rutas ni de compilación.

---

## 10. Decisiones tomadas

1. **No se modificó ningún algoritmo pedagógico.** La Fase III es de auditoría; sustituir motores aquí
   violaría el objetivo explícito de `PHASES.md` §4 y las reglas del repositorio.
2. **No se ocultó ningún defecto.** Los tests nuevos fijan el comportamiento *actual* (incluido el de D3) y
   documentan la discrepancia en el informe, en lugar de «ajustar» el algoritmo para que la prueba pase.
3. **Las pruebas se añadieron sólo para comportamiento que esta fase valora** (integridad del progreso,
   persistencia SRS, corrección de IRT/FSRS), no para inflar cobertura.
4. **D1 se documenta como crítico pero no se corrige** porque altera el cálculo de θ/CEFR de todos los
   usuarios y la decisión de remediación (opción A vs B) corresponde al propietario del proyecto.

---

## 11. Estado de la fase

- [x] IRT inspeccionado (formulación, parámetros, estimación, estabilidad, inicialización/actualización)
- [x] FSRS inspeccionado (memoria, estabilidad, intervalos, persistencia, recuperación)
- [x] Levenshtein / BLEU / evaluación de respuestas verificados
- [x] Retroalimentación y progresión de niveles revisadas
- [x] Persistencia de resultados verificada
- [x] Recomendación de actividades revisada (Learning Agent + `canAdvance`)
- [x] Agentes pedagógicos auditados (defecto D1)
- [ ] RAG aplicado al aprendizaje → **Fase IV**
- [x] Integridad pedagógica verificada con pruebas
- [x] Informe documentado (`docs/audits/PHASE-III-MOTOR-PEDAGOGICO.md`)

**Criterio de aceptación de `PHASES.md` §4 («los motores existentes están documentados, probados y conectados
correctamente con el progreso del usuario»): cumplido en el motor determinista del camino (R14/R15) y
documentado con defectos accionables en el camino de agentes.** La remediación de D1/D2 es un bloqueo de
integridad que debe resolverse antes de la publicación (Fase XIII), no un impedimento para continuar con la Fase IV.

---

## 12. Pendientes de ejecución (para cierre final)

Cosas **no ejecutadas** en esta fase, deliberadamente pendientes para fases siguientes o para decisión del propietario:

| # | Defecto | DÓNDE AFECTA | CÓMO CORREGIR | Fase objetivo | Bloquea publicación |
|---|---|---|---|---|---|
| P1 | **D1 crítico** — `Math.random() > 0.4` fabrica aciertos IRT | `src/lib/agents/agents.ts:270` (rama `else` del cálculo de `responses`). Propaga vía herramienta `progress.update` (`src/lib/agents/tools.ts:117`) que escribe `userProfile.theta`, `cefrCurrent`. **Afecta a:** el nivel CEFR y b8 de cada estudiante al terminar cualquier sesión de conversación; `canAdvance` desbloquea módulos con θ falseado. | Eliminar la rama simulada: si `SessionEvaluation` está vacío, devolver `skipped: 'sin evidencia'` y no escribir b8/CEFR. Alternativa completa: poblar `SessionEvaluation` desde conteos deterministas. Añadir prueba que falle sin datos reales. | Fase IV o XI | **Sí** |
| P2 | **D2 alta** — nodo final aprobado con score fijo `1` | `src/app/page.tsx:2545` (`onComplete(lesson.topicId, 1)` en `FinalEvalTab`) → `POST /api/curriculum` → `applyAttempt` en `src/lib/adaptive/index.ts:300`. **Afecta a:** el nodo final de cada módulo y, por `canAdvance` (`src/lib/adaptive/index.ts:41`), el desbloqueo del módulo siguiente. El LLM sí emite `===AXIOM_RUBRIC===` pero nadie lo lee. | Parsear el bloque `===AXIOM_RUBRIC===` ( estructura/gramatica/tono/precision, cefrOriginal/cefrMejorado), mapear a 0-1, exigir mínimo aprobatorio (p. ej. 60) y persistir en `SessionEvaluation`. Sin rúbrica válida no completar el nodo. | Fase IV o XI | **Sí** |
| P3 | **D3 media** — semántica invertida de `difficulty` | `src/lib/adaptive/index.ts:134` (`thetaShift`): `(p - 0.6) * (0.3 + difficulty * 0.4)`. **Afecta a:** la dirección del ajuste de b8 en `applyAttempt` y en `applySession` (`src/lib/session/index.ts`), y por tanto al re-rankeo de RAG (`src/lib/rag/retrieval.ts`, `thetaToDifficulty`). | Corregir a `(p - 0.6) * (0.7 - difficulty * 0.4)` para que el fallo en ítem fábil pese más (como documenta el comentario) y actualizar la prueba de `tests/unit/pedagogy-progress.test.ts`. Requiere decisión: cambia valores de b8 existentes. | Fase XII | No |
| P4 | **D4 media** — duplicidad de motores SRS | Motor SM-2 en `src/lib/srs/index.ts` + `src/lib/srs/server.ts` (tabla `ReviewItem`); motor FSRS en `src/lib/pedagogy/index.ts:149` (tabla `VocabularyItem`). **Afecta a:** `vocabulary.review` (`src/lib/agents/tools.ts:145`) opera sobre ítems que ningún código crea → inalcanzable; `GET /api/progress` y `/api/admin/user-stats` reportan `vocabularyItems: 0`; dos fuentes de verdad de memoria. | Decidir un motor. Recomendado: conservar SM-2 y hacer que `commitNewItems` (`src/lib/srs/server.ts:55`) alimente también `VocabularyItem` con sus campos FSRS, de modo que `vocabulary.review` y las métricas dejen de estar inertes. Alternativa: retirar FSRS. | Fase IV o X | No |
| P5 | Ítems IRT sin calibrar (modelo de 1 parámetro) | `src/lib/agents/agents.ts:257`: `a=1.0`, `b=0.0`, `c=0.25` fijos para todos los ítems. **Afecta a:** la IRT es correcta pero no discrimina por dificultad real; θ se estima sólo por acierto/fallo global. | Derivar `a/b/c` por ítem desde `bank.difficulty` (`src/lib/books/`), p. ej. `b = -2 + 4*d`, `a = 0.5 + d`, `c = 0.2` en MCQ. Calibrar con datos reales antes de fijar valores. | Fase V | No |
| P6 | Auditoría de RAG aplicado al aprendizaje (retrieval, chunks, embeddings, error boost) | **Fase IV** | No | Explícitamente fuera del alcance de esta fase. |
| P7 | Ejecutar `bun run build` y E2E Playwright tras cambios de Fase IV | Fase IV | No | No aplica aquí: esta fase no cambió UI ni rutas. |
| P8 | Trazo de autoría previa en documentación LaTeX | `scripts/latex/axiom-doc.tex:2164` menciona una herramienta de IA. **Afecta a:** la política de cero rastros de IA y la imagen del proyecto al publicar. | Revisar la línea, neutralizar la mención o reescribir el pasaje conservando el contenido técnico. Riesgo R6 heredado de Fase I. | Fase XII/XIII | **Sí** |
| P9 | Verificar estado de GitHub Actions / jobs remotos (nunca comprobado, sólo local) | Fase VI | No | Requiere acceso externo al repo. |
| P10 | Decidir si `docs/audits/*.md` se versionan o se excluyen del release | Fase XIII | No | Son informe de auditoría, no documentación de producto. |

---

## 13. Trazabilidad de IA

Siguiendo la política de cero rastros de IA: este informe fue redactado por el asistente de Copilot en VS Code
durante la sesión de auditoría y **no contiene marcadores de autoría automatizada**. Todos los resultados
numéricos provienen de comandos ejecutados localmente con código de salida capturado. Ningún archivo de
código fuente fue modificado en esta fase; el único cambio es la adición del fichero de pruebas.