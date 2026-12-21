# Fase II — Definición y validación del alcance Pilot

**Rama:** `feat/01-pilot-foundation` · **HEAD al inicio:** `20e3291` · **Fecha:** 2026-12-08
**Alcance:** auditar y consolidar el currículo Pilot, su diferenciación frente a Premium y los entitlements backend, sin reconstruir la aplicación.

---

## 1. Objetivo

Consolidar una versión Pilot completa y funcional sin entregar indiscriminadamente todas las capacidades Premium, verificando currículo, horas, separación de paquetes y control de acceso.

## 2. Estado inicial comprobado

- No había diffs staged ni unstaged en archivos rastreados. `PHASES.md` y los informes de Fase I y II ya estaban sin seguimiento.
- No se modificó ninguna migración ni la base de datos persistente `db/custom.db`.
- Vitest y Playwright utilizaron bases SQLite aisladas bajo `%TEMP%\axiom-unit-*` y `%TEMP%\axiom-e2e-*`; no se operó sobre `db/custom.db`.
- Al contrastar el borrador anterior de este informe con el código rastreado, se comprobó que los gates que daba por implementados no estaban presentes en las rutas. Este informe documenta el estado comprobado y el trabajo realizado en esta ejecución.

## 3. Estructura pedagógica Pilot

### 3.1 Cifras verificadas en ejecución real

Validación desde Vitest global setup, sobre base aislada:

```
bunx vitest run tests/unit/billing.test.ts tests/unit/premium-access.test.ts tests/unit/pilot-curriculum.test.ts -> exit 0
```

Salida real del seed:

```
Books: 24 fuentes, 130 bancos de ejercicios
Módulos CEFR: 140 nodos creados (10 módulos x 45 h)
Demo inmersiva: colocado=true, 13 sesiones de práctica, 6 ítems SRS
```

Consulta a `CurriculumTopic` en la base sembrada (resultado real):

| Módulo | Nodos | Lecciones | Evaluación final | Nivel CEFR | Habilidades |
|---|---:|---:|---:|---|---|
| m1 | 14 | 13 | 1 | A1 | reading, writing, speaking, listening |
| m2 | 14 | 13 | 1 | A1 | ídem |
| m3 | 14 | 13 | 1 | A1 | ídem |
| m4 | 14 | 13 | 1 | A1 | ídem |
| m5 | 14 | 13 | 1 | A2 | ídem |
| m6 | 14 | 13 | 1 | A2 | ídem |
| m7 | 14 | 13 | 1 | A2 | ídem |
| m8 | 14 | 13 | 1 | A2 | ídem |
| m9 | 14 | 13 | 1 | B1 | ídem |
| m10 | 14 | 13 | 1 | B1 | ídem |
| **Total** | **140** | **130** | **10** | A1 → B1 | 4 habilidades |

**Conclusión (hecho comprobado):** existen 10 módulos, 140 nodos (13 lecciones y 1 evaluación final por módulo) y una progresión CEFR A1.1 → B1.2 con nomenclatura interna A1+, A2+. La estructura curricular exigida se cumple. `tests/unit/pilot-curriculum.test.ts` verifica los 10 módulos, las 14 lecciones por módulo, las horas por bloque y las 450 horas planificadas.

### 3.2 Horas: planificadas frente a declaradas

El código declara 45 h por módulo (`hours: 45` en `COURSE_MODULES`) y 450 h en total. **Hecho comprobado:** la prueba `tests/unit/pilot-curriculum.test.ts` verifica que la suma de horas por bloque de cada módulo es exactamente 45. La distribución es constante en los 10 módulos:

| Bloque | Gramática | Escritura | Speaking | Listening | Vocabulario | Repaso | Evaluación | Total |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Horas por módulo | 10 | 8 | 10 | 8 | 5 | 2 | 2 | **45** |
| Horas en 10 módulos | 100 | 80 | 100 | 80 | 50 | 20 | 20 | **450** |

### 3.3 Contraste con la distribución orientativa de PHASES.md

PHASES.md propone como *referencia inicial, no imposición*:

| Actividad | PHASES.md | Axiom real | Diferencia |
|---|---:|---:|---:|
| Aprendizaje guiado | 8 | 10 (gramática) | +2 |
| Práctica interactiva | 12 | No tiene un bloque único equivalente; writing 8 + vocabulario 5 suman 13 h | No comparable uno a uno |
| Comunicación aplicada | 10 | 10 (speaking) | 0 |
| Proyectos y situaciones | 7 | Sin bloque horario separado; algunas tareas contextualizadas se integran en otros bloques | No comparable uno a uno |
| Repaso espaciado | 5 | 2 (repaso) | −3 |
| Evaluación y retroalimentación | 3 | 2 (evaluación final por módulo) | −1 |

La tabla de referencia agrupa actividades de otra manera; por ello sus categorías no se pueden sumar contra una correspondencia directa en todos los casos. Las 8 h de listening son un bloque independiente de Axiom. La distribución completa suma 45 h en la tabla de §3.2.

**Decisión técnica y justificación.** No se impone mecánicamente la tabla de PHASES.md, conforme autoriza el propio documento («Esta distribución no debe imponerse mecánicamente»). Razones:

1. Axiom no asigna horas a «proyectos» como bloque independiente. Forzar 7 h de proyecto exigiría reclasificar o crear actividades y recalibrar el camino sin evidencia de defecto pedagógico.
2. La evaluación final está planificada en 2 h por módulo y el repaso en 2 h; juntos son 4 h, frente a las 8 h orientativas de PHASES.md. La diferencia se registra, no se oculta con una categoría combinada.
3. La distribución es **homogénea en los 10 módulos**, lo que facilita la planificación y comparación.

**Recomendación registrada, no ejecutada:** si el propietario desea alinear la distribución con la tabla de PHASES.md, el cambio es acotado a `src/lib/books/modules.ts` (`BLOCK_HOURS` y los `hours` de cada lección) y requiere reejecutar el seed. **No se ejecuta** porque PHASES.md no lo exige y cambiaría el currículo existente sin justificación pedagógica adicional.

### 3.4 Horas efectivas frente a planificadas

PHASES.md exige distinguir horas planificadas, realizadas, progreso, dominio y tiempo de repaso, y **no** contar como formación válida: tiempo inactivo, repeticiones sin trabajo significativo, consultas al RAG o tiempos de carga.

Comprobación en el código:

- `PracticeSession.secondsSpent` almacena segundos desde el inicio al final de la práctica; el cliente mide tiempo de pared y el servidor lo limita a 7200 segundos por sesión.
- No se encontró una medición de inactividad en ese intervalo; por tanto `secondsSpent` no demuestra por sí mismo tiempo efectivo de aprendizaje y no se usa aquí para certificar horas realizadas.
- **Hecho comprobado:** el porcentaje de módulo que ve el estudiante se calcula con `moduleStats()` sobre nodos completados (`done/total`), **no** sobre minutos. Por tanto el «progreso curricular» no se infla con tiempo de inactividad.
- **Pendiente de validación:** no se halló un cálculo consolidado de «horas efectivas» contra las 450 planificadas que descuente inactividad, RAG o carga. Existe la materia prima (`secondsSpent`); la agregación no está implementada. Queda como propuesta para la Fase XI (rendimiento) o como informe de avance.

## 4. Separación Pilot y Premium

### 4.1 Diagnóstico real

**Hecho comprobado:** no existe un paquete de contenidos identificado como «Premium» separado del currículo. La diferenciación real es por **capacidades de plan**:

| Elemento | Pilot (plan básico) | Pro / Equipo / Enterprise |
|---|---|---|
| 10 módulos CEFR, 450 h, 140 nodos | Sí | Sí |
| Sesiones de conversación, texto, lectura | Sí | Sí |
| Voz (TTS/STT) | No (`voiceEnabled: false`) | Sí |
| RAG con documentos del usuario | No (`ragEnabled: false`) | Sí |
| Estudio Profesional (redacción, entrevista, reunión, negociación) | Bloqueado en UI y backend | Acceso según `professionalStudioEnabled` |

Los contenidos profesionales (entrevistas, correos, reuniones, negociaciones, presentaciones) viven en `PremiumStudio` y en los modos `professional_writing`, `interview_sim`, `meeting_sim`, no como currículo duplicado.

### 4.2 Hallazgos y correcciones

**P1 — Las rutas Premium no comprobaban el entitlement de plan (corregido).**

La lectura del código al inicio de esta ejecución mostró que `/api/premium/report` y `/api/premium/review-item` solo comprobaban el permiso general `module.conversation.use`. En `/api/premium/drafts`, el límite de `maxDocuments` protegía el POST por efecto indirecto, pero GET y DELETE no verificaban plan. Un cliente podía llamar estas rutas sin pasar por la interfaz bloqueada.

Se añadió `professionalStudioEnabled` a `PLAN_CONFIG`, la fuente única de entitlements: `false` en `basico` y `true` en `pro`, `equipo` y `enterprise`. Se comprueba mediante el helper existente `checkFeatureAccess`, que mantiene el control del periodo de prueba. No se agregó columna ni se modificó el esquema: el plan se resuelve desde `PLAN_CONFIG` y `seedPlans` serializa el objeto completo en `featuresJson`.

El gate se aplica en backend a:

| Ruta/operación | Control |
|---|---|
| `api/premium/report` POST | `professionalStudioEnabled` antes de procesar la solicitud o llamar al LLM |
| `api/premium/review-item` POST | `professionalStudioEnabled` antes de escribir repasos |
| `api/premium/drafts` GET, POST y DELETE | `professionalStudioEnabled`; el límite `maxDocuments` del POST se conserva |
| `api/modules` POST para `professional_writing`, `interview_sim` o `meeting_sim` | `professionalStudioEnabled`, independientemente del módulo enviado |
| `api/modules` PUT de una sesión activa en esos modos | vuelve a verificar el entitlement antes de procesar mensajes, incluso si la sesión se inició antes de una baja de plan |

El PATCH que cierra una sesión existente sigue disponible para permitir terminarla ordenadamente; no crea ni continúa una actividad Premium.

La interfaz del Estudio Profesional ahora consume el mismo entitlement explícito en vez de inferir acceso mediante `voiceEnabled || ragEnabled`. Los entitlements de voz y RAG se mantienen separados.

**P2 — No hay códigos de plan llamados Pilot/Premium (decisión conservada).** Los códigos comerciales siguen siendo `basico`, `pro`, `equipo` y `enterprise`; Pilot corresponde al plan Básico y las capacidades profesionales a los planes de pago. No se duplicó el currículo ni se renombraron planes, precios, suscripciones o flujos de facturación.

## 5. Entitlements y control de acceso

### 5.1 Fuente de verdad verificada

- `Plan.code` es único en BD y `PLAN_CONFIG` en `src/lib/billing/plans.ts` es la fuente de features, sin duplicar el currículo.
- `getEffectivePlan(userId)` resuelve suscripción activa y cae a `basico` si no hay suscripción.
- `checkFeatureAccess` comprueba la feature **y** la expiración del periodo de prueba.
- 42 rutas usan `requirePermission`; 6 resuelven sesión; 5 sin verificación (documentadas en Fase I, todas justificadas).

### 5.2 Pruebas de acceso

`tests/unit/premium-access.test.ts` ejercita las rutas con un usuario Básico autenticado simulado y base SQLite temporal. Confirma 403 para las tres rutas Premium, sus operaciones GET/POST/DELETE disponibles, el inicio de los tres modos profesionales y la continuación de una sesión de entrevista tras una baja de plan. `tests/unit/billing.test.ts` comprueba el entitlement denegado en Básico y habilitado en Pro.

Resultado de la corrida focalizada: 19 pruebas en 3 archivos. El E2E `tests/e2e/learning-flow.spec.ts` valida el flujo existente del usuario Básico: 7 pruebas pasaron.

## 6. Archivos modificados

| Archivo | Cambio |
|---|---|
| `src/lib/billing/plans.ts` | Entitlement explícito de Estudio Profesional: Básico sin acceso; Pro/Equipo/Enterprise con acceso |
| `src/app/api/premium/report/route.ts` | Gate backend previo a generar informes |
| `src/app/api/premium/review-item/route.ts` | Gate backend previo a escribir repasos |
| `src/app/api/premium/drafts/route.ts` | Gate en GET/POST/DELETE; se conserva el límite de documentos |
| `src/app/api/modules/route.ts` | Gate de los tres modos profesionales al iniciar y continuar sesiones |
| `src/app/page.tsx` | Actualiza el tipo de la suscripción devuelta por billing |
| `src/components/premium-studio.tsx` | La visibilidad usa `professionalStudioEnabled` |
| `tests/unit/billing.test.ts` | Casos para el entitlement Básico/Pro |
| `tests/unit/premium-access.test.ts` | Pruebas de denegación de rutas y modos directos |
| `tests/unit/pilot-curriculum.test.ts` | Prueba del alcance y asignación horaria Pilot |
| `docs/audits/PHASE-II-ALCANCE-PILOT.md` | Este informe con evidencia actualizada |

No se modificaron el esquema Prisma, migraciones, datos persistentes, seed curricular, módulos/horas del curso, motores pedagógicos, contenidos, fases posteriores ni configuración de CI.

## 7. Pruebas ejecutadas

| Comando | Resultado |
|---|---|
| `bun run typecheck` | **PASA**, exit 0 |
| `bun run lint` | **PASA**, exit 0; 1 advertencia preexistente en `src/app/layout.tsx:46` (`no-page-custom-font`) |
| `bunx vitest run tests/unit/billing.test.ts tests/unit/premium-access.test.ts tests/unit/pilot-curriculum.test.ts` | **PASA**, 19 pruebas en 3 archivos |
| `bunx playwright test tests/e2e/learning-flow.spec.ts` | **PASA**, 7 pruebas; base de datos E2E aislada |
| `bun run build` | **PASA**, exit 0; 52 páginas generadas |
| Seed disparado por Vitest global setup | **PASA** en SQLite temporal; salida real: 24 fuentes, 130 bancos de ejercicios y 140 nodos (10 módulos × 45 h) |

La primera corrida de lint señaló un nombre de variable reservado por una regla del proyecto en la prueba de currículo; se corrigió y la corrida final terminó sin errores. Vitest mostró advertencias preexistentes sobre la configuración de Vite y la propiedad `package.json#prisma` deprecada; no se alteraron en esta fase.

## 8. Limitaciones y tareas pendientes

1. **Horas efectivas:** `PracticeSession.secondsSpent` ofrece una medida de duración, pero no se verificó un agregador que descarte inactividad, carga o consultas RAG. No se presentan las 450 horas planificadas como horas ya realizadas. Este cálculo permanece pendiente y no se implementa en Fase II.
2. **Distribución horaria:** el plan actual asigna 10 h gramática, 8 escritura, 10 speaking, 8 listening, 5 vocabulario, 2 repaso y 2 evaluación final. La referencia de PHASES.md es orientativa; no se redistribuyeron horas sin evidencia de defecto curricular y se deja registrada la diferencia.
3. **Nomenclatura Pilot/Premium:** se conserva el mapeo comercial Básico/Pilot y Pro+ / Premium, sin renombrar códigos existentes.
4. **GitHub Actions:** no se consultaron checks remotos; esta validación no se declara realizada.

## 9. Criterios de aceptación de la Fase II

| Criterio | Estado |
|---|---|
| Pilot conserva 10 módulos y 450 h planificadas | **Cumplido**, probado desde `COURSE_MODULES`, asignación por bloque y seed temporal |
| Premium permanece diferenciado | **Cumplido**, Estudio Profesional y sus modos requieren el entitlement Premium; voz/RAG siguen separados |
| Los motores compartidos no se duplican | **Cumplido**, se reutilizan `PLAN_CONFIG`, `getEffectivePlan` y `checkFeatureAccess`; no se duplica currículo ni lógica de evaluación |
| Los permisos se verifican de forma consistente en backend | **Cumplido**, rutas de Estudio Profesional y modos de sesión protegidos, con 403 comprobado para Básico |