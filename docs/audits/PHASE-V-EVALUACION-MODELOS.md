# Fase V — Estrategia y arquitectura de evaluación de modelos

| | |
|---|---|
| Referencia | `PHASES.md` §6 (líneas 567–659) |
| Rama | `feat/01-pilot-foundation` |
| HEAD | `20e3291` |
| Fecha | 2026-12-08 |
| Depende de | Fase III (motor pedagógico determinista), Fase IV (capa RAG) |

## 1. Alcance y resultado

Fase V estaba declarada en `PHASES.md` como **estrategia y arquitectura**, con
sustento numérico pendiente. El entregable es la capa de medición del sistema:
un servicio de evaluación determinista que, a partir de muestras etiquetadas por
humanos, calcula métricas de regresión, clasificación y concordancia por criterio
y de forma agregada.

No se ha ejecutado ninguna medición contra modelos reales: no existe clave de API
disponible en este entorno y `PHASES.md` §6.5 exige "tabla comparativa de al
menos 2 modelos con métricas". **Ese resultado numérico queda pendiente** y se
registra como tal en §12; lo que aquí se entrega es el instrumento que lo mide,
verificado.

### 1.1 Cumplimiento de requisitos de PHASES.md §6

| Requisito | Estado | Evidencia |
|---|---|---|
| 6.1 Arquitectura `Axiom Evaluation Service → Model Provider Layer` | Cumplido | `src/lib/evaluation/service.ts` depende de la interfaz `EvaluationProvider`; `src/lib/llm/index.ts` es la única fuente de proveedores. No hay llamada directa a SDK en el servicio. |
| 6.1 Validar supuesto "modelo grande (120B+) es mejor" | **No refutado ni confirmado** — instrumento creado | El instrumento mide precisamente esto (`report.ts`: MAE por criterio, Pearson, Spearman, P/R/F1). Sin ejecución real no hay conclusión. Ver P1. |
| 6.2 Identificadores de modelos verificados | Cumplido (con defecto encontrado) | §3 y P2 de §12: dos identificadores del repo no existen en el catálogo. |
| 6.3 Restricciones operatorias (proveedor, región, retención, entrenamiento) | Cumplido como análisis | §5. |
| 6.4 Métricas objetivo y umbral de decisión | Parcial | Métricas y umbrales implementados (`isPassing`, score ≥ 3). Umbral de aceptación de concordancia pendiente de ratificación (P6). |
| 6.5 Tabla comparativa ≥ 2 modelos | **Pendiente de ejecución** | Ver P1. |
| 6.6 Reporte formal | Cumplido | Este documento. |

## 2. Qué se construyó

### 2.1 `src/lib/evaluation/`

| Archivo | Contenido |
|---|---|
| `rubric.ts` | 8 criterios con escala 1–5 (`COMPETENCE_SCALE`), prompts de sistema deterministas, `parseRubricResponse` (validador estricto) y `normalizeRubricScore`. |
| `agreement.ts` | `krippendorffAlpha` (nominal/ordinal/interval/ratio, datos incompletos, marca `degenerate`), `cohensKappa`, `weightedCohensKappa`. |
| `metrics.ts` | `precisionRecallF1`, `mae`, `mean`, `pearson`, `spearman` (con corrección de empates), `percentile` (interpolación tipo 7), `latencyStats` (p50/p95/min/max/mean), `costStats`, `errorRate`, `groupByReason`. |
| `service.ts` | `buildEvaluationMessages`, `evaluateSample` (proveedor inyectado, temperatura 0.1, sin reintentos ni reparación, reloj inyectable), `isPassing`, tipos `EvaluationSample`/`EvaluationOutcome`/`EvaluationProvider`. |
| `report.ts` | `buildEvaluationReport`: agrega por criterio y global MAE, Pearson, Spearman, clasificación P/R/F1, kappa, α ordinal, latencia, coste, tasa de error y motivos de invalidación. |
| `privacy.ts` | `checkDataPolicy` (**falla cerrada**), `isRegionAllowed`, `ALLOWED_REGIONS`. |
| `index.ts` | Barrel público. |

Decisiones de diseño relevantes:

- **Proveedor inyectado, no importado.** `service.ts` recibe un
  `EvaluationProvider`, así que la suite unitaria no depende de red ni de clave y
  las métricas son reproducibles. El adaptador real se conecta en el borde.
- **Sin reintentos ni reparación.** Una muestra fallida se registra como tal
  (`invalidReason`); reintentar o "arreglar" la salida del modelo contaminaría la
  medición de tasa de error. Esto es deliberado.
- **Fallback no permitido.** `privacy.checkDataPolicy` devuelve `allowed: false`
  ante cualquier duda (región desconocida, política ausente). Principio 3
  (honestidad y fallos explícitos) de `AGENTS.md`.
- **Media humana sin redondear.** El redondeo prematuro borra información cuando
  hay varios evaluadores; se redondea sólo para kappa y para el umbral de
  clasificación.

### 2.2 Proveedor NVIDIA NIM en `src/lib/llm/index.ts`

Se añadió NVIDIA NIM como tercer proveedor (`NVIDIA_API_KEY`,
`NVIDIA_NIM_BASE_URL=https://integrate.api.nvidia.com/v1`, compatible con la API
de OpenAI), y se extrajo el lector SSE `openAiCompatibleStream` compartido por
NIM y OpenRouter para no duplicar el parseo de streaming.

## 3. Identificadores verificados (con fuente y fecha)

Verificado el 2026-12-08 contra `build.nvidia.com` y `https://openrouter.ai/api/v1/models`
(476 modelos listados).

| Identificador | Existe | Notas |
|---|---|---|
| `nvidia/nemotron-3.5-lightning-30b-a3b` | Sí | 30B total / 3B activo, MoE Mamba-2, contexto 1M, español soportado. |
| `nvidia/nemotron-3-ultra-550b-a55b` | Sí | 550B total / 55B activo. Candidato a auditor (PHASES.md 6.1). |
| `nvidia/nemotron-3.5-super-vl-120b-a12b` | Sí | 120B total / 12B activo, acceso anticipado. |
| `nvidia/nemotron-3.5-embed-1b` | Sí | **2048 dimensiones** (truncable a 1024/512). |
| `nvidia/nemotron-3.5-embed-8b` | Sí | **4096 dimensiones**. |
| "Nemotron 120B" (sin prefijo `super-vl`) | **No** | `PHASES.md` §6.1 lo menciona; el catálogo real tiene esos tres modelos. Ver P3. |
| `openai/gpt-5.4-mini`, `openai/gpt-5.4` | Sí | Usados en `FALLBACK_MODEL`. |
| `deepseek/deepseek-chat-v4-flash` | **No** | Ver P2. |
| `deepseek/deepseek-chat-v4-pro` | **No** | Ver P2. |
| `deepseek/deepseek-v4-flash`, `deepseek/deepseek-v4-pro` | Sí | Nombres reales equivalentes. |

Corrección a un dato propio de Fase IV: allí documenté 1024 dimensiones para
`nv-embedqa-e5-v5`. Los valores 2048/4096 que citaba `PHASES.md` **sí
corresponden** a `nemotron-3.5-embed-1b` / `-8b`. Queda como nota histórica
verificada; el código de Fase IV no dependía de esa cifra (detección dinámica de
dimensión).

## 4. Verificación de métricas

Las fórmulas estadísticas se validaron contra fuentes canónicas, no sólo contra
resultados propios:

- **Krippendorff α** contra el ejemplo computacional publicado (Wikipedia,
  3 codificadores × 15 unidades): **nominal 0.691**, **interval 0.811**. Mi
  implementación reproduce ambos exactamente. Mi transcripción inicial de la
  tabla de datos era errónea (u6 y u7 tienen 3 valores, u9 tiene 2) y el test lo
  detectó: la validación es útil.
- **`weightedCohensKappa`**: se encontró y corrigió un **bug real** — dividía dos
  veces por n, produciendo κ = −1.667 donde debía ser 0.2. La causa:
  `expectedWeighted` ya está normalizado porque Σ p_A(c)·p_B(d) = 1.
- **κ vs α con marginales disjuntos**: con una sola unidad en desacuerdo los
  marginales resultan disjuntos, `p_e = 0` y **ambas** métricas devuelven 0, no
  −1. Se añadió un caso con marginales solapados donde κ sí da −1, para que la
  prueba no afirme un comportamiento que no tiene.
- **Percentil tipo 7**: p95 de [100,200,300,400,1000] = 880 (0.95·4 = 3.8 →
  400 + 0.8·600).

## 5. Restricciones operatorias de proveedores (§6.3)

| Proveedor | Retención de prompts | Entrenamiento | Ubicación | Control disponible |
|---|---|---|---|---|
| OpenRouter | No almacena prompts/respuestas salvo opt-in explícito | No entrena con datos de API | Enrutado por región del modelo seleccionado | `provider.data_collection: "deny"`, `provider.zdr: true`, subdominios `eu.` / `us.` (planes Business/Enterprise). Metadatos (tokens, latencia) sí se conservan. |
| NVIDIA NIM (build.nvidia.com) | No documentado como retención para entrenamiento en el endpoint de inferencia | No aplicable al endpoint de API | Según endpoint | Endpoint propio con clave aislada. |
| DeepSeek API | Entidad china (Hangzhou DeepSeek AI); el desarrollador es controlador de los datos de usuario final vía open platform | Depende del contrato | China | — |
| `z-ai-web-dev-sdk` (proxy de desarrollo) | Proxy local de desarrollo; sin clave no hay proveedor externo | — | Local | Sólo válido en desarrollo. |

Horas valle/pico de DeepSeek: pico 01:00–04:00 y 06:00–10:00 UTC de lun–vie. En
horario nocturno de México (UTC−6) eso significa 19:00–22:00 y 00:00–04:00
locales: **aplican tarifas pico**. Más barato no implica permitido: la región manda
(ver P5).

Precios reales verificados (2026-12-08) para `deepseek/deepseek-v4-flash` en
OpenRouter: **$0.09/M entrada, $0.18/M salida**. La tabla `USD_PER_M_TOKENS` del
repo indica 0.14/0.28: **sobreestima ~1.5×**. Ver P4.

## 6. Validación ejecutada

Comandos reales, sobre la rama `feat/01-pilot-foundation`, con `$LASTEXITCODE`
como criterio (Bun escribe en stderr y PowerShell marca `NativeCommandError`
aunque el proceso termine bien):

| Comando | Resultado |
|---|---|
| `bun run typecheck` | exit 0 |
| `bun run lint` | exit 0 — 1 advertencia preexistente (`@next/next/no-page-custom-font` en `pages/_document.js:46`), anterior a este cambio |
| `bun run build` | exit 0 — `✓ Compiled successfully in 7.6s` |
| `bun run test` | **310 tests / 31 ficheros en verde**, exit 0 (línea base 277) |

Nuevas pruebas en `tests/unit/evaluation.test.ts`: **33**. Cubren α en los cuatro
niveles de medición con datos incompletos, el caso degenerado, kappa simple y
ponderado, P/R/F1, MAE, Pearson, Spearman, percentiles, estadísticas de latencia y
coste, validación estricta de respuesta de rúbrica, umbral de aprobado y la
política de datos con fallo cerrado. Aislamiento de BD confirmado: las pruebas
usan una SQLite temporal (`C:/Users/david/AppData/Local/Temp/axiom-unit-*/test.db`),
nunca la base real.

No se ejecutó E2E (`PHASES.md` Fase IV lo dejó pendiente como P7); no aplica a
esta fase y no se ejecuta sin instrucción.

## 7. Defectos y decisiones

1. **Bugs corregidos en código propio antes de darlo por bueno**: doble división
   por n en `weightedCohensKappa` (§4). El test lo detectó.
2. **Defecto de diseño corregido**: MAE redondeaba la media humana antes de
   comparar (4.333 → 4), borrando información con varios evaluadores.
3. **Modelo por defecto dependiente del proveedor**: el mismo identificador no
   existe en todos los catálogos, así que `DEFAULT_MODEL` pasó a resolverse según
   `ACTIVE_PROVIDER` (`zai-default` en desarrollo). Quedaba documentado un modelo
   que no existía en el proveedor configurado.
4. **Cero rastros de IA**: no se añadieron comentarios, metadatos ni atribución a
   asistentes en el código ni en la documentación de los módulos.

## 8. Hallazgo crítico para las próximas fases

`deepseek/deepseek-chat-v4-flash` y `deepseek/deepseek-chat-v4-pro` **no existen**
en OpenRouter. Los nombres están codificados en cinco sitios del producto, más la
variable de entorno: toda llamada real de inferencia fallaría con 404. Detalle y
remediación en §12 P2. **No se corrigió en este tramo** porque el cambio toca
código de ejecución en caliente y debe validarse contra el proveedor activo; se
registra para la correción final que el usuario solicitó.

---

## 12. Pendientes

Cada fila indica dónde afecta y cómo corregirla. Estas tareas quedan **pendientes
de ejecución** a propósito: se concentran para la correción final.

| # | Pendiente | Dónde afecta | Cómo corregir | Estado |
|---|---|---|---|---|
| P1 | **Sin tabla comparativa real.** `PHASES.md` §6.5 exige ≥ 2 modelos con métricas y §6.1 pide validar el supuesto "120B+ es mejor". El instrumento existe; la ejecución no. | Todo el valor de Fase V. Sin dato real, la decisión de modelo es opinión. | Con `NVIDIA_API_KEY` u `OPENROUTER_API_KEY` en `.env` y 20–30 muestras etiquetadas por ≥2 humanos, ejecutar el servicio con `nvidia/nemotron-3.5-lightning-30b-a3b` (candidato) y `nvidia/nemotron-3-ultra-550b-a55b` (auditor). Registrar MAE, κ, α, P/R/F1, latencia p95 y coste por criterio. | Pendiente de credenciales |
| P2 | **Identificadores inexistentes en OpenRouter**: `deepseek/deepseek-chat-v4-flash` y `deepseek/deepseek-chat-v4-pro` no están en el catálogo. | `src/lib/agents/agents.ts:77`, `src/lib/lil/index.ts:103`, `src/app/api/voice/route.ts:43` y `:117`, `src/app/api/premium/report/route.ts:110`, `.env.example`, `DEFAULT_MODEL` en `src/lib/llm/index.ts`. **Fallo 404 en toda llamada real de inferencia** (agentes, voz, informes premium). | Sustituir por `deepseek/deepseek-v4-flash` / `deepseek/deepseek-v4-pro` (existen). Idealmente sacarlos a configuración para no repetir el problema: un único punto de definición por proveedor. Verificar contra el catálogo antes de cada cambio. | Pendiente |
| P3 | `PHASES.md` §6.1 menciona "Nemotron 120B" sin matiz; no existe como tal. Sólo existen `nemotron-3.5-super-vl-120b-a12b`, `nemotron-3.5-lightning-30b-a3b`, `nemotron-3-ultra-550b-a55b`. | Documento rector y cualquier planificación que asuma un modelo de 120B puro (mayoría de activación). | Corregir la mención en `PHASES.md` para usar identificadores exactos del catálogo, o dejar constancia de que "120B" se refiere a `super-vl-120b-a12b` (12B activos). | Pendiente |
| P4 | Tabla de precios desalineada: `USD_PER_M_TOKENS` declara 0.14/0.28 para `deepseek-v4-flash`; el precio real es 0.09/0.18 (sobreestima ~1.5×). | Coste reportado en informes de evaluación y control de gasto: **inflado un 50 %**, lo que lleva a rechazar opciones viables o a presupuestar de más. | Actualizar la tabla con fuente y fecha de verificación, y añadir prueba que falle si el precio cambia de orden de magnitud respecto al documentado. | Pendiente |
| P5 | `ALLOWED_REGIONS` es una política interna inventada, no ratificada. Si México no está en la lista, el fallo cerrado bloquea el sistema en producción. | `src/lib/evaluation/privacy.ts`; toda inferencia por la ruta de evaluación. Fallo cerrado → negación de servicio si la región real no está listada. | Ratificar la lista con el propietario del producto (regiones contractualmente permitidas) y añadir prueba con las regiones aprobadas reales. | Pendiente |
| P6 | Umbral de concordancia aceptable (κ / α mínimo para promoción de modelo) no está definido en `PHASES.md` ni en código. | Decisión de promoción: sin umbral, cualquier valor se interpreta "suficiente". | Definir umbral explícito (p. ej. α ordinal ≥ 0.80 para uso pedagógico, ≥ 0.67 para conclusiones tentativas) y registrarlo como constante documentada, no como número mágico. | Pendiente |
| P7 | Precios de modelos Nemotron en la tabla de costes son placeholders no verificados. | Cálculo de coste del candidato principal de evaluación. | Verificar precios en `build.nvidia.com` antes de reportar coste de NVIDIA NIM. | Pendiente |
| P8 | `FALLBACK_MODEL` se declara y **nunca se usa**: no hay ruta de fallback real. | Disponibilidad: si el proveedor principal cae, no hay segundo intento pese a la variable de entorno. | Implementar el fallback explícito (o eliminar la variable si no se desea). Si se implementa, debe respetar la política de región/datos de `privacy.ts`. | Pendiente (heredado Fase IV) |
| P9 | Timeouts fijos (60 s / 120 s) y sin reintentos en ninguna ruta. | Latencias largas legítimas (modelos grandes, contextos de 1M tokens) se cortan en seco y se cuentan como error. | Hacer timeouts configurables por modelo, con reloj inyectado para poder probarlos. | Pendiente (heredado Fase IV) |
| P10 | Sin colchón de coste en evaluación: nada impide medir contra el modelo más caro sin límite. | Factura. | Añadir tope de gasto por ejecución de evaluación con aborto explícito y contabilidad real. | Pendiente |
| P11 | El α se calcula con media humana redondeada; con ≥3 evaluadores se pierde precisión en el acuerdo. | Concordancia reportada en evaluaciones multi-evaluador. | Usar media humana sin redondear para regresión y redondear sólo para α/κ y umbral de clasificación (ya resuelto en código; falta extender la prueba a 3 evaluadores). | Resuelto en código |