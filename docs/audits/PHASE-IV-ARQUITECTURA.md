# Fase IV — Arquitectura técnica de Pilot y servicios externos

**Rama:** `feat/01-pilot-foundation`
**HEAD auditado:** `20e3291` + cambios de Fase IV (ver §8)
**Fecha:** 2026-12-08
**Alcance:** §5 de `PHASES.md` — arquitectura sencilla, modular y económica para validar Pilot.

---

## 1. Veredicto

La arquitectura actual es **adecuada para Pilot y se conserva**: una sola aplicación Next.js con lógica en
`src/lib/`, persistencia transaccional Prisma/SQLite, RAG desacoplado tras una interfaz propia y una capa LLM
única. **No se migró ninguna tecnología.** Coincide con la instrucción de `PHASES.md`: «si el repositorio ya
dispone de una estructura adecuada, consérvala».

La auditoría encontró y **corrigió un defecto de seguridad real** (fuga de documentos privados entre usuarios en
el RAG), documentado en §7 como D1-IV. Ningún otro motor se sustituyó ni se añadió dependencia.

| Decisión | Estado |
|---|---|
| Migrar a PostgreSQL | **No** — sin plan probado ni entorno que lo exija (ver §3) |
| Migrar de Qdrant a pgvector | **No** — sin mediciones; Qdrant ya es Rust y es opcional (ver §4) |
| Añadir Redis / cola de tareas | **No** — el flujo no cumple los requisitos de §5.6 (ver §6) |
| Migrar módulos a Rust/Go/C++/Zig | **No** — sin cuello de botella demostrado (ver §6) |
| Reemplazar la capa LLM | **No** — ya existe una abstracción interna (ver §5) |
| Corregir aislamiento RAG | **Sí — aplicado y probado** (ver §7, §8) |

---

## 2. Arquitectura base (§5.1)

Estructura real verificada en el código:

```
Next.js 16.5 (App Router) + React 19 + TypeScript 5
├── src/app/**              UI y rutas API (53 rutas)
├── src/lib/**
│   ├── auth, types, db     nucleo: JWT propio, Argon2id, Prisma
│   ├── pedagogy, adaptive, session, srs, algorithms, scoring   motor determinista
│   ├── llm                 capa de inferencia (interfaz interna única)
│   ├── rag                 recuperación semántica (vector-store + retrieval)
│   ├── agents, events, observability, billing, security
└── prisma/schema.prisma    54 modelos, 93 índices
```

**Evaluación frente a lo que pide §5.1:**

| Requisito | Estado |
|---|---|
| Frontend e interfaz en TypeScript | Sí |
| Lógica de negocio con tecnologías existentes | Sí (TypeScript/Bun) |
| Python para IA/científico | **No aplica hoy**: no hay pipelines locales; todo el procesamiento va por SDK/API. El único mini-servicio Python es TTS Kokoro, opcional y desacoplado (`mini-services/tts-service`) |
| Persistencia transaccional | Sí (Prisma + SQLite, ACID) |
| Recuperación semántica | Sí (RAG, ver §5) |
| Procesamiento asíncrono | **No necesario** (ver §6) |
| Integraciones externas sustituibles | Sí, ver §5 (proveedor LLM), §4 (vector store) |

**Conclusión:** no se separa frontend y backend en servicios independientes. No hay razón operativa que lo
justifique para un piloto; separarlos añadiría despliegue, autenticación duplicada y coste sin beneficio medible.
Se conserva la estructura.

---

## 3. Persistencia y base de datos (§5.2)

Auditado `prisma/schema.prisma`: 54 modelos, 93 índices/únicos.

**Modelos clave del aprendizaje:** `UserProfile`, `UserTopicProgress`, `PracticeSession`, `ReviewItem`,
`VocabularyItem`, `DocumentChunk`, `UserDocument`, `LearningSession`, `SessionMessage`, `SessionEvaluation`,
`SystemEvent`, `AuditLog`.

**Índices relevantes verificados:** `UserDocument` (`userId+createdAt`, `contentHash`, `status`),
`DocumentChunk` (`documentId+chunkIndex`, `domain`), `ReviewItem` (`userId+dueAt`),
`PracticeSession` (`userId+createdAt`, `userId+topicId`), `UserTopicProgress` (`userId+topicId` único,
`userId+status`). Integridad referencial con `onDelete: Cascade` en las relaciones de usuario.

**¿PostgreSQL para Pilot? No.** Razones:

1. **Entorno de despliegue no lo exige.** Pilot = un grupo acotado. SQLite en el mismo proceso sirve; la
   aplicación se despliega como una sola unidad.
2. **No existe plan probado de migración.** `docs/operacion/CONEXIONES.md` lo deja claro: cambiar `provider`
   no convierte ni migra datos, y prohíbe ejecutar `db push`/migraciones sobre datos persistentes como
   sustituto de exportar y validar.
3. **Coste/riesgo > beneficio en esta etapa.** Migrar aporta vectores (posible con pgvector) y concurrencia,
   pero introduce un servidor, backups y restoring que validar.
4. **La concurrencia real es baja:** el acceso es por usuario, la escritura es transaccional y de grano fino.

**Cuándo sí procedería:** multiusuario concurrente alto, historial que supere el disco local, necesidad de
backups/restore automatizados, o requisitos de vectores integrados. Queda anotado como P4 (§9).

---

## 4. pgvector frente a Qdrant (§5.3)

**No se migra. No hay mediciones que lo justifiquen.** Lo que sí se verificó:

| Aspecto | Estado actual |
|---|---|
| Abstracción | Sí: `src/lib/rag/vector-store.ts` expone `upsert`, `search`, `delete`, `count`, `bulkLoad` |
| Implementaciones | In-memory (defecto) y Qdrant Cloud vía REST, sin SDK |
| Selección | `QDRANT_URL`; sin ella, memoria |
| Dimensiones | 256 (mock) o 1024 (HF), según `HF_TOKEN` |
| Filtros | `domain`, `cefrLevels`, `source`, `sourceIds`, y **ahora `userId`** (ver §7) |

**Sobre Qdrant:** ya está escrito en Rust (`PHASES.md` lo recuerda: no hay que reescribirlo). Es opcional
(`QDRANT_URL` ausente → memoria). Para Pilot basta.

**Sobre pgvector:** sería una simplificación real (relacional + vectores en una infraestructura), pero
**elegirla exige las mediciones de §5.3** (latencia p50/p95/p99, QPS, Recall@K, NDCG@K, RAM, CPU, tiempo de
ingesta, coste). No se han ejecutado y no se inventan. Queda anotado como P5 (§9): comparar con el mismo corpus
y las mismas consultas antes de decidir.

**Decisión honesta:** mantener Qdrant como opcional y memoria como defecto hasta que exista medición.

---

## 5. Capa de inferencia y embeddings (§5.4, §5.8)

### 5.1 Interfaz interna de proveedores — cumple §5.8

`src/lib/llm/index.ts` define `ChatCompletionRequest`/`ChatCompletionResponse`, `EmbeddingRequest`/
`EmbeddingResponse`, con `chatCompletion`, `streamChat`, `embed` y `estimateTokens`. **La lógica de negocio no
conoce la estructura de respuesta de OpenRouter ni de ningún proveedor**: sólo consume esas interfaces.

Verificado: `src/lib/lil`, `src/app/api/voice`, `src/app/api/premium/report`, `src/lib/agents` y
`src/lib/agents/agents.ts` usan únicamente `chatCompletion`. Los detalles de proveedor (URL, headers, forma
del JSON) están **sólo** en `src/lib/llm/index.ts`.

**Lo que la abstracción permite hoy:** seleccionar proveedor por entorno (variable), modelo, trazado de uso
(`span` + métricas), coste estimado (`computeCostMxnCents`, USD→MXN 17.20, tabla de precios por modelo) y
registro de errores. **Lo que permite y no está cableado:** credenciales por proveedor (sólo una key), límites
de tasa por proveedor, `timeout` configurable por proveedor (hoy 60 s/120 s fijos), reintentos y fallback
automático al `FALLBACK_MODEL` (declarado, no usado). Ver P2/P3 (§9).

### 5.2 Hallazgo: nombres de modelo hardcodeados: nombres de modelo hardcodeados en la lógica de negocio

4 sitios fijan `model: 'deepseek/deepseek-chat-v4-flash'` fuera de la capa LLM:
[agents.ts:77](/c:/Users/david/Downloads/Axiom repo v1/src/lib/agents/agents.ts:77),
[lil/index.ts:103](/c:/Users/david/Downloads/Axiom repo v1/src/lib/lil/index.ts:103),
[voice/route.ts:43](/c:/Users/david/Downloads/Axiom repo v1/src/app/api/voice/route.ts:43) y
[voice/route.ts:117](/c:/Users/david/Downloads/Axiom repo v1/src/app/api/voice/route.ts:117),
[premium/report/route.ts:110](/c:/Users/david/Downloads/Axiom repo v1/src/app/api/premium/report/route.ts:110).

No rompe la abstracción (siguen usando `chatCompletion`), pero **acopla el negocio a un modelo concreto**:
cambiar de proveedor obliga a editar 5 archivos. Contradice el espíritu de §5.8. Anotado como P1 (§9); no se
cambió porque altera comportamiento de agentes y requiere decidir la política por defecto.

### 5.3 Embeddings NVIDIA Nemotron (§5.4 de PHASES.md) (§5.4)

Verificado contra la documentación oficial vigente de NVIDIA (build.nvidia.com, modelo
`nv-embedqa-e5-v5`):

- **Dimensión nativa:** 1024. **No** 2048/4096 para este modelo.
- **Arquitectura:** transformer encoder (E5-Large), 335 M parámetros.
- **Entrada:** texto, formato lista de strings. Uso comercial permitido.
- **Rendimiento publicado:** Recall@5 medio 62.07 % en NQ/HotpotQA/FiQA/TechQA (frente a BM25 44.67 %).

`PHASES.md` §5.4 cita «vectores nativos de 2048 para el modelo 1B y 4096 para el 8B, con opciones de reducción
dimensional y renormalización». Esa referencia **no corresponde al modelo verificado** y debe tratarse como
dato histórico del documento, no como especificación vigente. Lo correcto es medir el modelo real antes de
fijar dimensiones.

**Estado actual en Axiom:** `HF_TOKEN` activa BGE-M3 vía HuggingFace (1024 dims); sin token, mock determinista
de 256 dims (`hashToVector`). El mock está aislado tras `EMBEDDING_DIM` y el cambio de dimensión está
documentado en `.env.example` («hay que reindexar los documentos»).

**Recomendación para Pilot:** NVIDIA NIM como servicio externo, sin alojar embeddings en el servidor de la
aplicación — exactamente lo que pide §5.4. Concretar el modelo (E5-v5 vs Nemotron) requiere la comparación de
§5.3 con el corpus propio; anotado como P6 (§9).

---

## 6. Procesamiento asíncrono, Redis y evaluación de lenguajes (§5.6, §5.7)

**No se introduce worker ni Redis.** El flujo de documentos Premium no cumple los umbrales de §5.6:

| Requisito de §5.6 | Situación real |
|---|---|
| Procesamiento prolongado | No: máximo 10 MB; texto .txt/.md se trocea en memoria enmilisegundos |
| Reintentos | Controlado: hay `status: 'failed'` y `processingError` con reintento manual vía UI |
| Control de concurrencia | No requerido: Pilot acotado; cada subida es transaccional |
| Persistencia de trabajos | Existe de forma transaccional en `UserDocument.status` + `DocumentChunk` |
| Recuperación tras fallos | Sí: el estado del documento queda en BD, no en memoria volátil |
| Separación de procesos | No aporta valor en un solo procesoservidor |

Nota honesta: el procesamiento es **sincrónico dentro de la petición** (así está documentado en el código:
«synchronous for MVP; in prod this would be a background job»). Eso es una limitación conocida y aceptable
para Pilot, no una cola durable. `PHASES.md` advierte justo de esto: «una cola en memoria no debe presentarse
como una cola durable». No se presenta como tal.

**Evaluación de lenguajes (§5.7):** ningún módulo se migra. TypeScript cubre frontend y lógica; Python
permanece sólo en el mini-servicio opcional de TTS. No hay cuello de botella medido que justifique Rust/Go/C++/Zig.
Anotado como P7 (§9) sólo si una medición futura lo exige.

---

## 7. RAG (§5.5) — flujo auditado y defecto corregido

Los 11 pasos de §5.5, verificados en código:

| # | Paso | Dónde | Estado |
|---|---|---|---|
| 1 | Entrada de documentos | `POST /api/documents` | Sí |
| 2 | Extracción de texto | `documents/route.ts` | Parcial: sólo `.txt`/`.md`; PDF/DOCX guardan marcador |
| 3 | Limpieza | `chunkText` | Básica (trim, normalización de espacios) |
| 4 | Segmentación | `chunkText` (recursivo: párrafo → frase → palabra, overlap 50) | Sí |
| 5 | Embeddings | `embed` | Sí (HF o mock) |
| 6 | Almacenamiento | `DocumentChunk` + vector store | Sí |
| 7 | Recuperación | `retrieve` | Sí |
| 8 | Filtrado | dominio, CEFR ±1, `userId` | Sí (ver D1-IV) |
| 9 | Construcción de contexto | `buildSystemPrompt` (LIL) | Sí, con fuente y nivel por chunk |
| 10 | Integración con inferencia | `chatCompletion` | Sí |
| 11 | Evaluación de relevancia | `retrieve` (re-rank por dificultad + error boost) | Parcial: heurístico, sin métricas de recall |

### 7.1 Distinción RAG curricular vs documentos Premium

`VectorPoint['payload']['source']` distingue `user_document` (subido por el usuario) de `knowledge_base`,
`vocabulary`, `grammar_rule` y `exercise` (corpus del curso). **El aislamiento debe aplicarse al primero**;
el corpus compartido debe seguir siendo visible para todos. La corrección de D1-IV respeta esa distinción.

### 7.2 D1-IV — Fuga de documentos privados entre usuarios (CRÍTICA, corregida)

**Defecto:** `retrieve()` buscaba filtrando sólo por `domain` y `cefrLevels`. El filtro `userId` existía en la
interfaz `SearchParams` pero **nunca se aplicaba**:

- En `InMemoryVectorStore.search` el bloque `if (f.userId && point.payload.documentId)` sólo contenía
  comentarios: no ejecutaba ninguna comprobación.
- En `QdrantVectorStore.buildFilter` no se traducía `userId` a ningún filtro de Qdrant, y además el CEFR
  hacía `return { must, should }` descartando condiciones ya acumuladas.

Consecuencia: **el contenido de un documento privado de un usuario podía recuperarse en la sesión de otro**
si coincidía dominio y nivel CEFR, e inyectarse en su contexto de conversación. Viola la instrucción explícita
de `PHASES.md` §5.5: «no permitas que documentos de un usuario se mezclen con los de otro».

**Corrección aplicada** (8 cambios, todos verificados):

1. `VectorPoint.payload.userId?: string` — propietario persistido en cada chunk.
2. `indexChunk` acepta y propaga `userId`.
3. `POST /api/documents` envía `userId: ctx.userId` al indexar (único sitio que indexa documentos de usuario).
4. `InMemoryVectorStore.search` aplica el filtro: chunk de usuario sin `userId` coincidente → excluido.
5. `QdrantVectorStore.buildFilter` traduce `userId` a `should: [userId = solicitante, userId ausente]` (el
   corpus compartido no lleva `userId`, así que no se filtra ni se pierde).
6. `buildFilter` ya no descarta condiciones: CEFR y `sourceIds` se acumulan en `must`.
7. `retrieve()` pasa `userId: req.userId` en el filtro (el eslabón que faltaba).
8. Prueba de regresión: [tests/unit/rag-isolation.test.ts](/c:/Users/david/Downloads/Axiom repo v1/tests/unit/rag-isolation.test.ts).

**Prueba:** la prueba se escribió **antes** de corregir y **falló** (`AssertionError: expected [ 'a1' ] to not
include 'a1'`) reproduciendo la fuga. Tras la corrección pasa. No se ocultó el fallo ni se ajustó el algoritmo
para que la prueba quedara verde sin arreglar el defecto.

### 7.3 RAG aplicado al aprendizaje — hallazgo pendiente

`retrieve` re-rankea con `useErrorBoost` contra `SessionEvaluation` (`errorsJson`). Como se documentó en la
Fase III, **`SessionEvaluation` nunca se escribe en el código de producto**, por lo que `useErrorBoost` no
tiene efecto real. No es un defecto nuevo: es la misma raíz que P1 de Fase III. Queda referenciado como P8 (§9).

---

## 8. Cambios realizados en esta fase

| Archivo | Cambio | Motivo |
|---|---|---|
| `src/lib/rag/vector-store.ts` | `payload.userId`; filtro en memoria; filtro en Qdrant; corrección del `return` prematuro; `indexChunk(userId)` | Aislamiento entre usuarios (§5.5) |
| `src/lib/rag/retrieval.ts` | pasa `userId: req.userId` al filtro de búsqueda | Aislamiento entre usuarios (§5.5) |
| `src/app/api/documents/route.ts` | indexa con `userId: ctx.userId` | Aislamiento entre usuarios (§5.5) |
| `tests/unit/rag-isolation.test.ts` | nuevo: 2 pruebas de aislamiento | Regresión del defecto corregido |

No se añadieron dependencias. No se modificó `prisma/schema.prisma` (el propietario se guarda en el payload del
vector store, no en base relacional: no requiere migración y no incrementa el coste de escritura).

---

## 9. Pruebas ejecutadas (resultados reales)

| Comando | Resultado |
|---|---|
| `bunx vitest run tests/unit/rag-isolation.test.ts` | **PASS** — 2/2 (fallaba antes de la corrección: reproducido y documentado) |
| `bunx vitest run tests/unit/rag.test.ts` | **PASS** — 8/8 |
| `bunx vitest run` (suite completa) | **PASS** — 277 tests / 30 ficheros (56.5 s) |
| `bun run typecheck` | **PASS** — exit 0, 0 errores |
| `bun run lint` | **PASS** — exit 0, 1 advertencia preexistente (`no-page-custom-font` en `src/app/layout.tsx:46`) |

**No ejecutado:** `bun run build` y E2E Playwright. Esta fase no cambia UI ni rutas servidas; las comprobaciones
de compilación quedaron verdes en Fase I. Las mediciones de rendimiento de §5.3 (latencia, QPS, Recall@K) **no
se ejecutaron**: no hay cluster Qdrant ni corpus etiquetado disponible en este entorno, y no se inventan cifras.

---

## 10. Decisiones tomadas

1. **Conservar la arquitectura.** Cumple §5.1 y separar servicios no aportaría nada medible en Pilot.
2. **No migrar a PostgreSQL.** Justificación en §3; la migración queda condicionada a un plan probado.
3. **No migrar a pgvector.** Sin mediciones que lo justifiquen; Qdrant ya es Rust y la interfaz ya abstrae ambos.
4. **Sí corregir la fuga de aislamiento.** Es un defecto de seguridad que contradice §5.5 de forma explícita.
5. **No tocar los nombres de modelo hardcodeados.** Se documenta como P1 para no alterar comportamiento de
   agentes sin autorización.
6. **El modelo NVIDIA de §5.4 se verificó contra la documentación oficial**, y se registró que las dimensiones
   citadas en `PHASES.md` (2048/4096) no corresponden al modelo consultado (1024). No se asumen como vigentes.

---

## 11. Estado de la fase

- [x] Arquitectura base evaluada y conservada (§5.1)
- [x] Persistencia auditada; decisión PostgreSQL documentada (§5.2)
- [x] pgvector vs Qdrant comparada a nivel de arquitectura, sin mediciones inventadas (§5.3)
- [x] Embeddings NVIDIA Nemotron evaluados contra documentación oficial (§5.4)
- [x] RAG auditado en 11 pasos; aislamiento curricular/Premium verificado (§5.5)
- [x] Aislamiento entre usuarios **corregido y probado**
- [x] Redis/cola evaluado y descartado con justificación (§5.6)
- [x] Evaluación de lenguajes: sin migraciones (§5.7)
- [x] Interfaz de proveedores verificada (§5.8)
- [x] Informe documentado (`docs/audits/PHASE-IV-ARQUITECTURA.md`)

---

## 12. Pendientes de ejecución (para cierre final)

| # | Defecto | DÓNDE AFECTA | CÓMO CORREGIR | Fase objetivo | Bloquea publicación |
|---|---|---|---|---|---|
| P1 | Nombres de modelo hardcodeados fuera de la capa LLM | `src/lib/agents/agents.ts:77`, `src/lib/lil/index.ts:103`, `src/app/api/voice/route.ts:43` y `:117`, `src/app/api/premium/report/route.ts:110` fijan `'deepseek/deepseek-chat-v4-flash'`. **Afecta a:** cambiar de proveedor o modelo obliga a editar 5 archivos de negocio; contradice §5.8 (la lógica no debe conocer detalles del proveedor). | Mover el modelo por defecto a la capa LLM (`DEFAULT_MODEL` ya existe) y que el negocio llame `chatCompletion` sin `model`, o con un identificador semántico (`'evaluator'`, `'tutor'`) resuelto en `src/lib/llm`. | Fase XI | No |
| P2 | `FALLBACK_MODEL` declarado pero sin uso | `src/lib/llm/index.ts:66` — la constante se lee de entorno y nunca se usa; `ChatCompletionRequest.route` acepta `'fallback'` sin efecto. **Afecta a:** si el proveedor principal falla o se agota la cuota, la llamada falla en vez de degradar; no hay reintentos. | Implementar reintentos con backoff exponencial y caída a `FALLBACK_MODEL` dentro de `chatCompletion`, con métrica de proveedor usado. | Fase XI | No |
| P3 | Timeouts fijos por proveedor | `src/lib/llm/index.ts:95` (60 s) y `:136` (120 s) hardcodeados. **Afecta a:** tareas largas (p. ej. `professional_writing`) no pueden pedir más tiempo; un proveedor lento bloquea la petición. | Exponer `LLM_TIMEOUT_MS` / `LLM_STREAM_TIMEOUT_MS` por proveedor en la capa LLM. | Fase XI | No |
| P4 | Decidir PostgreSQL solo con plan probado (exportar, importar, validar, restore) | Fase VI | No | No ejecutar migraciones sobre datos persistentes |
| P5 | Medir pgvector vs Qdrant (p50/p95/p99, QPS, Recall@K, NDCG@K, RAM, CPU, ingesta, coste) con el mismo corpus | Fase VI | No | Requiere cluster o pgvector local y corpus etiquetado |
| P6 | Fijar el modelo de embeddings de Pilot y sus dimensiones reales (1024), y documentar la reindexación | Fase V/VI | No | Verificar dimensionalidad nativa; `PHASES.md` cita 2048/4096 que no corresponde al modelo verificado |
| P7 | Revisar si un cuello de botella medido justifica migrar algún módulo a Rust/Go/C++/Zig | Fase XII | No | Hoy no hay ninguno |
| P8 | `useErrorBoost` del RAG sin efecto real | `src/lib/rag/retrieval.ts:70-88` lee `db.sessionEvaluation.errorsJson`. **Afecta a:** el refuerzo por errores históricos nunca se activa porque `SessionEvaluation` no se escribe (raíz común con D1 de Fase III); la recomendación del Learning Agent también queda sin datos. | Corregir junto con D1 de Fase III: al poblar `SessionEvaluation`, incluir `errorsJson` con la tipología de errores para que el boost y las recomendaciones funcionen. | Fase IV/XI | No |
| P9 | PDF/DOCX sin extracción de texto | `src/app/api/documents/route.ts:~130` — para extensiones no textuales guarda `[Binary file: ...Text extraction not available in MVP sandbox.]` como contenido del chunk. **Afecta a:** quien sube un PDF obtiene RAG sin contenido real; los chunks indexados sólo contienen el marcador, con riesgo de falsos positívos en recuperación. | Añadir extracción real (worker Python con `pdfplumber`/`python-docx`, o librería JS). Mientras tanto, dejar constancia explícita en la respuesta de la API para no inducir a error. | Fase XI | No |
| P10 | Métricas de calidad del retrieval (Recall@K, NDCG@K sobre corpus etiquetado) | Fase V | No | Requiere ground truth |
| P11 | Verificar estado de GitHub Actions / jobs remotos | Fase VI | No | Igual que P9 de Fase III |
| P12 | Revisar `scripts/latex/axiom-doc.tex:2164` (riesgo R6, cero rastros de IA) | Fase XII/XIII | **Sí** | Pendiente desde Fase I |