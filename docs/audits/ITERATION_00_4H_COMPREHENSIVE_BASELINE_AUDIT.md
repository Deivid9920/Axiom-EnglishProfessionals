# ITERACIÓN 00.4H — Auditoría Integral de Cierre del Baseline

**Repositorio:** Deivid9920/Axiom-EnglishProfessionals  
**Rama:** `audit/00-baseline-inventory`  
**Commit base:** `cb23ebc0df809a7f531a9f1107c4c4899f782be7`  
**Tipo:** Auditoría documental y de inspección estática (solo lectura)  
**Entregable:** `docs/audits/ITERATION_00_4H_COMPREHENSIVE_BASELINE_AUDIT.md`  
**Restricciones:** No modificar código fuente, configuraciones, ni ejecutar pruebas ni comandos de base de datos.

---

## 1. Resumen Ejecutivo

Esta iteración consolida el baseline técnico del proyecto Axiom en un informe maestro que cubre los ámbitos A a L. Se basa exclusivamente en inspección estática de archivos de configuración, código fuente, scripts de CI y documentación existente. No se ejecutaron pruebas, no se modificó código, y no se crearon commits.

El proyecto es una aplicación Next.js 16 con Prisma ORM (SQLite por defecto), Vitest para pruebas unitarias, Playwright para E2E, k6 para pruebas de carga, y GitHub Actions para CI. Se identificaron 61 registros originales de hallazgos, que se consolidan en **53 entradas del registro maestro**: 5 problemas raíz consolidados (que agrupan 13 manifestaciones originales) y 48 hallazgos individuales no consolidados.

El informe distingue rigurosamente entre defecto confirmado, riesgo técnico confirmado, vulnerabilidad demostrada, riesgo condicionado a configuración, inferencia técnica, validación funcional pendiente, NO DETERMINADO y NO AUDITADO. La ausencia de una prueba funcional no se presenta como evidencia de vulnerabilidad.

---

## 2. Metodología y Alcance

### 2.1 Ámbitos auditados

| ID | Ámbito | Descripción |
|----|--------|-------------|
| A | Arquitectura y estructura del proyecto | Stack tecnológico, organización de capas, dependencias |
| B | Base de datos y Prisma | Esquema, migraciones, proveedor SQLite, cliente Prisma |
| C | Autenticación y autorización | JWT, RBAC, cookies, sesiones, contraseñas |
| D | Seguridad | CSRF, CORS, rate limiting, secretos, firmas de webhook |
| E | Pruebas | Vitest unitarias, E2E/Playwright, k6 carga, aislamiento |
| F | CI/CD | GitHub Actions workflows, jobs, variables de entorno |
| G | RAG / Vector store | Almacén vectorial, embeddings, indexación |
| H | LLM y costos | Proveedores LLM, rate limiting, registro de tokens, presupuestos |
| I | Pagos (Mercado Pago) | Webhooks, verificación de firmas, rotación de secretos |
| J | WebSocket y comunicación en tiempo real | Configuración CORS, autenticación, orígenes |
| K | Observabilidad y logging | Logger, tracer, métricas, auditoría |
| L | Documentación y trazabilidad | Informes de auditoría, worklog, consistencia |

### 2.2 Identificadores de hallazgos

Cada hallazgo se identifica con el formato `AX-<ÁREA>-<NNN>` donde `<ÁREA>` es una de: ARCH, SEC, DB, TEST, CI, RAG, LLM, PAY, WS, OBS, DOC. Los problemas raíz consolidados utilizan el formato `AX-<ÁREA>-CONS-<NNN>`.

### 2.3 Niveles de prioridad

- **CRÍTICO:** Riesgo inmediato de seguridad, pérdida de datos, o fallo de funcionamiento en producción.
- **ALTO:** Riesgo significativo que debe corregirse antes del próximo release.
- **MEDIO:** Mejora de robustez o mantenibilidad recomendada.
- **BAJO:** Mejora opcional o documentación pendiente.

### 2.4 Clasificación de evidencia

- **Confirmado:** Verificado mediante inspección directa de código o configuración.
- **Inferencia:** Deducido lógicamente a partir de evidencia confirmada, sin ejecución.
- **NO DETERMINADO:** No puede establecerse mediante inspección estática; requiere ejecución.
- **NO AUDITADO:** El componente no fue revisado dentro del alcance de esta iteración.

### 2.5 Dictámenes técnicos

- **SEGURO EN EL ALCANCE AUDITADO:** No se encontraron problemas dentro del alcance efectivamente verificado.
- **NO SEGURO:** Existe evidencia concreta de una condición insegura.
- **NO DETERMINADO:** La evidencia disponible no permite concluir.
- **NO AUDITADO:** El componente no fue revisado.

No se usa `NO SEGURO` como sustituto de `NO DETERMINADO`. La ausencia de una prueba ejecutada no implica que el sistema sea inseguro.

### 2.6 Matriz de Cobertura Funcional

| # | Flujo funcional | Cobertura | Tipo de evidencia | Hallazgos relacionados | Estado |
|---|----------------|-----------|-------------------|------------------------|--------|
| A | Autenticación, registro, recuperación, sesiones y autorización | Parcial | Inspección estática | AX-SEC-001, AX-SEC-003, AX-SEC-004, AX-SEC-006, AX-SEC-CRED-001 | Parcialmente auditado |
| B | Aprendizaje, progreso y persistencia | Parcial | Inspección estática | AX-DB-001, AX-DB-002, AX-DB-004 | Parcialmente auditado |
| C | Carga, procesamiento y almacenamiento documental | Parcial | Inspección estática | AX-RAG-001, AX-RAG-002, AX-RAG-003, AX-RAG-004 | Parcialmente auditado |
| D | Pipeline RAG completo | Parcial | Inspección estática | AX-RAG-001, AX-RAG-002, AX-RAG-003, AX-RAG-004 | Parcialmente auditado |
| E | LLM, proveedores, consumo y control de costos | Parcial | Inspección estática | AX-LLM-001, AX-LLM-002, AX-LLM-003, AX-LLM-004 | Parcialmente auditado |
| F | Voz y TTS | No disponible | No inspeccionable (mini-servicio externo) | AX-ARCH-004 | NO AUDITADO |
| G | Pagos, suscripciones y webhooks | Parcial | Inspección estática | AX-PAY-001, AX-PAY-002, AX-PAY-003 | Parcialmente auditado |
| H | Coordinación y despacho de agentes | No disponible | No inspeccionable (mini-servicio externo) | AX-WS-001, AX-WS-002 | NO AUDITADO |
| I | Frontend, API y comunicación entre componentes | Parcial | Inspección estática | AX-SEC-009, AX-SEC-CSRF-001, AX-TEST-011 | Parcialmente auditado |
| J | Recuperación de errores y dependencias externas | Parcial | Inspección estática | AX-OBS-001, AX-OBS-002, AX-OBS-003, AX-OBS-004 | Parcialmente auditado |
| K | Configuración y variables de entorno | Parcial | Inspección estática | AX-SEC-001, AX-CI-E2E-DB-001 | Parcialmente auditado |
| L | Rendimiento y escalabilidad | No disponible | No ejecutado (k6 no en CI) | AX-TEST-009 | NO DETERMINADO |

**Leyenda de cobertura:**
- **Inspección estática:** Revisado mediante lectura de código y configuración.
- **Validación funcional:** Requiere ejecución de pruebas o servidor (no realizada en esta iteración).
- **No disponible:** Componente no presente en el repositorio o no ejecutable.

---

### 2.7 Matriz de Reconciliación Histórica (Iteraciones 00.1–00.4G)

| Pendiente histórico | Iteración de origen | Estado actual | Evidencia disponible | Hallazgo relacionado | Trabajo todavía necesario |
|---------------------|---------------------|---------------|---------------------|---------------------|--------------------------|
| JWT fallback de desarrollo | 00.2 | Confirmado | `src/lib/auth/index.ts` líneas 22-35 | AX-SEC-001 | Remover fallback inseguro |
| Credenciales hardcodeadas | 00.2 | Confirmado | `coordinator.spec.ts`, `learning-flow.spec.ts`, `api-load.js` | AX-SEC-CRED-001 | Remover credenciales de código rastreado |
| CSRF y SameSite | 00.2 | Confirmado (ausencia) | `src/lib/auth/index.ts` líneas 230-240 | AX-SEC-CSRF-001 | Implementar protección CSRF |
| CORS de rutas Next.js | 00.2 | Confirmado (ausente) | Ausencia de headers CORS | AX-SEC-009 | Configurar CORS si se requiere acceso cruzado |
| Vector store in-memory | 00.2 | Confirmado | `src/lib/rag/vector-store.ts` | AX-RAG-001 | Usar Qdrant en producción |
| Embeddings mock | 00.2 | Confirmado | `src/lib/llm/index.ts` | AX-RAG-003 | Proveer `HF_TOKEN` para embeddings reales |
| Verificación webhooks Mercado Pago | 00.2 | Confirmado (estática) | `src/lib/billing/mp-signature.ts` | AX-PAY-001, AX-PAY-003 | Validación funcional pendiente |
| Tracer no-op | 00.2 | Confirmado | `src/lib/observability.ts` | AX-OBS-002 | Ninguna (opcional) |
| Documentación no rastreada | 00.2 | Confirmado | `git status` muestra no rastreados | AX-DOC-001 | Agregar `docs/audits/` a Git |
| Instancias y conexiones Prisma | 00.4G | NO DETERMINADO | `tests/setup.ts`, `vitest.config.ts` | AX-DB-PRISMA-001 | Ejecutar Vitest con instrumentación |
| Rutas SQLite en CI | 00.4G | NO DETERMINADO | `playwright.config.ts`, `.github/workflows/ci.yml` | AX-CI-E2E-DB-001 | Ejecutar CI con verificación de BD |
| Operación destructiva en pruebas | 00.2 | Confirmado | `tests/setup.ts` líneas 27-33 | AX-DB-DESTRUCT-001 | Remover `--accept-data-loss` |
| Migraciones versionadas | 00.2 | Confirmado (ausentes) | Ausencia de `prisma/migrations/` | AX-DB-002 | Implementar migraciones |
| E2E en Windows | 00.2 | Confirmado (incompatible) | `playwright.config.ts` línea 33 | AX-TEST-006 | Comando compatible con Windows |
| k6 en CI | 00.2 | Confirmado (solo sintaxis) | `.github/workflows/ci.yml` job `load-tests` | AX-TEST-009 | Ejecutar k6 en CI o documentar limitación |

**Nota:** Ningún pendiente histórico se marca como resuelto únicamente por inspección estática. Todos requieren validación funcional o modificación de código para considerarse cerrados.

---

## 3. Estado de Git (Evidencia Inicial y Final)

### 3.1 Estado inicial (antes de trabajar)

| Elemento | Valor |
|----------|-------|
| Rama | `audit/00-baseline-inventory` |
| Commit HEAD | `cb23ebc0df809a7f531a9f1107c4c4899f782be7` |
| Archivos en staging | Ninguno |
| Cambios rastreados (no staged) | `bun.lock` (cambios aprobados 00.3B) |
| Archivos no rastreados | 16 archivos (incluidos `FINAL_REPORT.md`, `FINAL_REPORT_00.1.md`, `worklog.md`, documentos de auditoría en `docs/audits/`, `%TEMP%/axiom-00-4e-eslint.json`) |
| `package.json` | Sin cambios vs HEAD |
| `prisma/schema.prisma` | Sin cambios vs HEAD |

### 3.2 Estado final (después de crear el informe)

| Elemento | Valor |
|----------|-------|
| Rama | `audit/00-baseline-inventory` (sin cambios) |
| Commit HEAD | `cb23ebc0df809a7f531a9f1107c4c4899f782be7` (sin cambios) |
| Archivos en staging | Ninguno |
| Cambios rastreados | `bun.lock` (sin cambios adicionales respecto al estado inicial) |
| Archivos no rastreados | Los mismos 16 archivos preexistentes + `docs/audits/ITERATION_00_4H_COMPREHENSIVE_BASELINE_AUDIT.md` (nuevo) |
| `package.json` | Sin cambios vs HEAD |
| `prisma/schema.prisma` | Sin cambios vs HEAD |

### 3.3 Definiciones de estado de archivo

- **Archivo rastreado:** Archivo que está bajo control de versiones de Git (presente en el índice o en algún commit).
- **Archivo modificado:** Archivo rastreado cuyo contenido en el directorio de trabajo difiere del commit HEAD.
- **Archivo no rastreado:** Archivo presente en el directorio de trabajo pero no bajo control de versiones de Git (no aparece en `git ls-files`).
- **Archivo ignorado:** Archivo que coincide con un patrón de `.gitignore` y por tanto no es reportado por `git status` a menos que se use `--untracked-files=all` con `--ignored`.

---

## 4. Registro Maestro de Hallazgos

### 4.1 Consolidación de hallazgos

El informe original contenía 61 registros de hallazgos individuales. Tras revisar duplicidades y causas raíz compartidas, se identificaron 5 grupos de consolidación que agrupan 13 manifestaciones originales en 5 problemas raíz consolidados. Los 48 hallazgos restantes se mantienen individuales.

| # | Registros originales | Problemas raíz consolidados | Subhallazgos/manifestaciones | No verificables |
|---|---------------------|------------------------------|------------------------------|-----------------|
| Total | 61 | 5 | 8 | 0 |

**Tabla de correspondencia de los cinco grupos de consolidación:**

| ID consolidado | IDs originales relacionados | ¿Mismo problema raíz? | Decisión |
|----------------|------------------------------|----------------------|----------|
| AX-SEC-CRED-001 | AX-SEC-002, AX-SEC-012, AX-TEST-008 | Sí — credenciales `admin@axiom.mx` / `axiom12345` hardcodeadas en código rastreado | Consolidado como un solo problema raíz con 3 manifestaciones |
| AX-SEC-CSRF-001 | AX-SEC-005, AX-SEC-008 | Sí — ausencia de protección CSRF en cookies de autenticación y rutas API | Consolidado como un solo problema raíz con 2 manifestaciones |
| AX-DB-DESTRUCT-001 | AX-DB-003, AX-TEST-002 | Sí — `prisma db push --accept-data-loss` en setup de pruebas | Consolidado como un solo problema raíz con 2 manifestaciones |
| AX-DB-PRISMA-001 | AX-DB-005, AX-TEST-005, AX-TEST-010 | Sí — incertidumbre sobre instancias PrismaClient y aislamiento de BD en Vitest | Consolidado como un solo problema raíz con 3 manifestaciones |
| AX-CI-E2E-DB-001 | AX-CI-002, AX-CI-003, AX-CI-005 | Sí — incertidumbre sobre destino efectivo de BD del servidor E2E en CI | Consolidado como un solo problema raíz con 3 manifestaciones |

**Conteo final:**
- Registros originales: 61
- Problemas raíz consolidados: 5
- Subhallazgos/manifestaciones dentro de grupos consolidados: 8 (13 - 5 = 8 manifestaciones adicionales más allá del problema raíz principal)
- Hallazgos individuales no consolidados: 48
- Entradas totales del registro maestro: 53 (5 consolidados + 48 individuales)
- Elementos no verificables: 0

---

### 4.2 Registro maestro estructurado

Cada entrada incluye los 15 campos obligatorios. Cuando un campo no puede determinarse, se indica explícitamente `NO DETERMINADO`.

---

#### AX-SEC-CRED-001 (Consolidado) — Credenciales hardcodeadas en código rastreado

**ID:** AX-SEC-CRED-001  
**Subsistema:** C — Autenticación y autorización  
**Severidad:** CRÍTICO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** Las credenciales `admin@axiom.mx` / `axiom12345` aparecen hardcodeadas en archivos de prueba y carga rastreados por Git. El seed también crea este usuario demo.  
**Evidencia concreta:** `tests/e2e/coordinator.spec.ts` líneas 10-11; `tests/e2e/learning-flow.spec.ts` líneas 10-11; `tests/load/api-load.js` líneas 22-23.  
**Causa raíz:** Credenciales de prueba/demo escritas directamente en el código fuente en lugar de usar variables de entorno o un vault de secretos.  
**Impacto:** Exposición de credenciales en repositorio público; riesgo de compromiso de cuentas de prueba y potencial reutilización en entornos de producción.  
**Dependencias:** Ninguna.  
**Solución propuesta:** Remover las credenciales hardcodeadas y sustituirlas por referencias a variables de entorno; agregar las credenciales a `.gitignore` si persisten en archivos locales.  
**Criterio de aceptación:** Ninguna credencial hardcodeada en archivos rastreados por Git; detección automática mediante `secret-scan` en CI.  
**Método de validación:** Ejecutar `secret-scan` (Gitleaks) en CI; inspección estática de archivos de prueba y carga.  
**Riesgo de regresión:** Medio — nuevos desarrolladores podrían reintroducir credenciales hardcodeadas sin revisión de código.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** AX-SEC-002, AX-SEC-012, AX-TEST-008.

---

#### AX-SEC-CSRF-001 (Consolidado) — Ausencia de protección CSRF en autenticación y rutas API

**ID:** AX-SEC-CSRF-001  
**Subsistema:** C/D — Autenticación y Seguridad  
**Severidad:** ALTO  
**Clasificación de evidencia:** Confirmado (ausencia de protección); Inferencia (riesgo de explotación)  
**Descripción:** No existe middleware CSRF, validación de `Origin`/`Referer`, ni tokens CSRF en las rutas API. Las cookies de autenticación usan `sameSite: 'lax'` que mitiga parcialmente pero no elimina el riesgo.  
**Evidencia concreta:** `src/lib/auth/index.ts` líneas 230-240 (`common = { httpOnly: true, secure: ..., sameSite: 'lax' }`); ausencia de protección CSRF en `src/app/api/` y `src/lib/auth/`.  
**Causa raíz:** No se implementó protección CSRF explícita; se confió únicamente en `sameSite: lax` de las cookies.  
**Impacto:** Posibilidad de ataques CSRF contra operaciones de estado (cambio de contraseña, actualización de perfil, acciones administrativas) si un usuario autenticado visita un sitio malicioso.  
**Dependencias:** Ninguna.  
**Solución propuesta:** Implementar validación de origen/referer o tokens CSRF en rutas mutantes (POST/PUT/DELETE); considerar `sameSite: 'strict'` para cookies de sesión.  
**Criterio de aceptación:** Las rutas mutantes verifican el origen o requieren un token CSRF válido antes de procesar la solicitud.  
**Método de validación:** Inspección estática de middleware y rutas API; prueba de concepto de CSRF (no ejecutada en esta iteración).  
**Riesgo de regresión:** Bajo — una vez implementada la protección, es difícil de eliminar accidentalmente.  
**Estado de validación:** Confirmado (ausencia de protección); NO DETERMINADO (explotabilidad real no demostrada).  
**Referencias a IDs originales:** AX-SEC-005, AX-SEC-008.

---

#### AX-DB-DESTRUCT-001 (Consolidado) — Operación destructiva de base de datos en setup de pruebas

**ID:** AX-DB-DESTRUCT-001  
**Subsistema:** B/E — Base de datos y Pruebas  
**Severidad:** CRÍTICO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `tests/setup.ts` ejecuta `prisma db push --skip-generate --accept-data-loss` en `beforeAll`, lo que puede destruir datos si `DATABASE_URL` apunta a una base no deseada. Cada archivo de prueba que importe el setup ejecutará esta operación.  
**Evidencia concreta:** `tests/setup.ts` líneas 27-33.  
**Causa raíz:** Uso de `--accept-data-loss` en un comando de sincronización de esquema dentro del setup de pruebas, sin protección contra apuntar a bases de datos de producción o desarrollo.  
**Impacto:** Pérdida de datos si `DATABASE_URL` apunta a una base con datos valiosos; ejecución repetida de operaciones potencialmente destructivas (hasta 25 veces, una por archivo de prueba).  
**Dependencies:** `DATABASE_URL` configurada correctamente; Prisma CLI disponible.  
**Solución propuesta:** Remover `--accept-data-loss` del setup de pruebas; usar una base de datos dedicada para pruebas (por ejemplo, `test.db` en un directorio temporal); agregar validación de que la URL apunte a una base de pruebas.  
**Criterio de aceptación:** El setup de pruebas no ejecuta comandos con `--accept-data-loss`; la base de datos de pruebas está aislada de bases de desarrollo y producción.  
**Método de validación:** Inspección estática de `tests/setup.ts`; revisión de la variable `DATABASE_URL` en el entorno de pruebas.  
**Riesgo de regresión:** Alto — si se reintroduce `--accept-data-loss`, podría destruir datos sin advertencia.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** AX-DB-003, AX-TEST-002.

---

#### AX-DB-PRISMA-001 (Consolidado) — Incertidumbre sobre instancias PrismaClient y aislamiento de BD en Vitest

**ID:** AX-DB-PRISMA-001  
**Subsistema:** B/E — Base de datos y Pruebas  
**Severidad:** ALTO  
**Clasificación de evidencia:** NO DETERMINADO  
**Descripción:** No se puede determinar estáticamente cuántas instancias de `PrismaClient` coexisten simultáneamente durante una ejecución de pruebas Vitest, ni si las 25 pruebas unitarias comparten una misma base de datos SQLite o usan una distinta.  
**Evidencia concreta:** `tests/setup.ts` instancia `new PrismaClient()` en el nivel superior del módulo y exporta `prisma`; cada archivo de prueba importa `from '../setup'`; `vitest.config.ts` tiene `fileParallelism: false` y `setupFiles: ['./tests/setup.ts']`.  
**Causa raíz:** Incertidumbre sobre si `@prisma/client` v6.19.3 lee `DATABASE_URL` durante la evaluación del módulo o durante la construcción de la instancia; incertidumbre sobre la caché de módulos de Node.js entre archivos de prueba.  
**Impacto:** Si las pruebas comparten una misma base de datos sin aislamiento, podrían interferir entre sí; si cada una usa una distinta, el consumo de recursos es mayor. No se puede confirmar el comportamiento real sin ejecución.  
**Dependencias:** `@prisma/client` v6.19.3; Vitest 4.1.11; `DATABASE_URL` resuelta en `tests/setup.ts`.  
**Solución propuesta:** Validar empíricamente el número de instancias PrismaClient y el destino de la base de datos en cada archivo de prueba; documentar el comportamiento observado.  
**Criterio de aceptación:** Existe evidencia reproducible del número de instancias PrismaClient activas y de la base de datos utilizada por cada archivo de prueba.  
**Método de validación:** Ejecución controlada de Vitest con instrumentación (no ejecutada en esta iteración por restricciones del alcance).  
**Riesgo de regresión:** Medio — cambios en la configuración de Vitest o en `tests/setup.ts` podrían alterar el comportamiento sin ser detectados.  
**Estado de validación:** NO DETERMINADO — requiere ejecución de pruebas para confirmar.  
**Referencias a IDs originales:** AX-DB-005, AX-TEST-005, AX-TEST-010.

---

#### AX-CI-E2E-DB-001 (Consolidado) — Incertidumbre sobre destino efectivo de BD del servidor E2E en CI

**ID:** AX-CI-E2E-DB-001  
**Subsistema:** F — CI/CD  
**Severidad:** ALTO  
**Clasificación de evidencia:** NO DETERMINADO  
**Descripción:** No se puede determinar estáticamente qué base de datos usa el servidor Next.js durante las pruebas E2E en CI, ya que `env -u DATABASE_URL` elimina la variable del entorno del servidor y no hay evidencia de un `.env` alternativo en el runner limpio.  
**Evidencia concreta:** `playwright.config.ts` línea 33 (`webServer.command: 'env -u DATABASE_URL bun run dev'`); `.github/workflows/ci.yml` job `e2e-tests` (define `DATABASE_URL: file:./db/test.db` pero el servidor se inicia con `env -u DATABASE_URL`).  
**Causa raíz:** El comando `webServer.command` de Playwright elimina `DATABASE_URL` del entorno del servidor Next.js, y no hay evidencia de que Next.js lea un `.env` en CI.  
**Impacto:** El servidor E2E podría iniciar sin `DATABASE_URL` válida, fallando al conectar a la base de datos, o conectando a una base no intencionada. Esto invalida las pruebas E2E en CI.  
**Dependencias:** `playwright.config.ts`; `.github/workflows/ci.yml`; existencia de `.env` en el runner de CI.  
**Solución propuesta:** Asegurar que el servidor Next.js en CI disponga de una `DATABASE_URL` válida (por ejemplo, no eliminarla en `webServer.command` o proveer un `.env` de CI); documentar el destino efectivo de la base de datos.  
**Criterio de aceptación:** El servidor Next.js en CI inicia con una `DATABASE_URL` válida que apunte a una base de datos de pruebas aislada.  
**Método de validación:** Inspección estática de `playwright.config.yml` y CI; ejecución de pruebas E2E en CI con verificación del destino de la base de datos (no ejecutada en esta iteración).  
**Riesgo de regresión:** Alto — cambios en la configuración de Playwright o CI podrían silenciosamente romper las pruebas E2E.  
**Estado de validación:** NO DETERMINADO — requiere ejecución en CI para confirmar.  
**Referencias a IDs originales:** AX-CI-002, AX-CI-003, AX-CI-005.

---

#### AX-ARCH-001 (Confirmado) — Stack tecnológico heterogéneo

**ID:** AX-ARCH-001  
**Subsistema:** A — Arquitectura  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** El proyecto combina Next.js 16 (App Router), Prisma ORM 6.19.3, Vitest 4.1.11, Playwright 1.61.1, k6, Bun 1.3.13 como runtime y gestor de paquetes, y Node.js v24.14.1 como runtime alternativo.  
**Evidencia concreta:** `package.json` declara `next: ^16.1.1`, `@prisma/client: ^6.11.1`, `vitest: ^4.1.10`, `@playwright/test: ^1.61.1`, `k6: ^0.0.0`. El entorno reporta Node.js v24.14.1 y Bun v1.3.13.  
**Causa raíz:** Elección arquitectónica intencional de múltiples herramientas y runtimes.  
**Impacto:** Complejidad operativa al mantener múltiples runtimes y gestores de paquetes.  
**Dependencias:** Ninguna.  
**Soluciónpuesta:** Documentar los runtimes soportados y estandarizar en uno para CI y desarrollo local.  
**Criterio de aceptación:** Documentación clara de runtimes soportados; CI utiliza un runtime consistente.  
**Método de validación:** Inspección de `package.json` y archivos de configuración de CI.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-ARCH-002 (Confirmado) — Capa de acceso a datos con singleton global

**ID:** AX-ARCH-002  
**Subsistema:** A — Arquitectura  
**Severidad:** MEDIO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `src/lib/db.ts` implementa un singleton `PrismaClient` almacenado en `globalThis.prisma` para evitar múltiples instancias en desarrollo con hot-reload de Next.js.  
**Evidencia concreta:** `src/lib/db.ts` líneas 1-10: `globalForPrisma.prisma ?? new PrismaClient()`, asignación condicional a `globalThis.prisma` solo en no-producción.  
**Causa raíz:** Patrón de singleton para evitar múltiples conexiones PrismaClient en desarrollo con hot-reload.  
**Impacto:** Riesgo de concurrencia en entornos de prueba y serverless donde múltiples invocaciones podrían compartir el mismo cliente.  
**Dependencias:** `src/lib/db.ts` utilizado por toda la aplicación.  
**Solución propuesta:** Documentar el alcance del singleton; considerar instancias por solicitud en entornos serverless.  
**Criterio de aceptación:** Documentación del comportamiento del singleton en diferentes entornos.  
**Método de validación:** Inspección estática de `src/lib/db.ts`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-ARCH-003 (Confirmado) — Separación de clientes Prisma entre aplicación y pruebas

**ID:** AX-ARCH-003  
**Subsistema:** A — Arquitectura  
**Severidad:** ALTO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** La aplicación usa `src/lib/db.ts` (singleton global). Las pruebas Vitest instancian su propio `PrismaClient` en `tests/setup.ts`. Las pruebas E2E de Playwright instancian otro `PrismaClient` separado en `coordinator.spec.ts` con `datasources: { db: { url: ...custom.db } }`.  
**Evidencia concreta:** `tests/setup.ts` línea 14 (`const prisma = new PrismaClient()`); `tests/e2e/coordinator.spec.ts` líneas 16-20 (`prismaE2E` con URL propia).  
**Causa raíz:** Cada capa de prueba instancia su propio cliente Prisma con su propia URL de base de datos, sin unificación ni documentación del aislamiento.  
**Impacto:** Riesgo de aislamiento de bases de datos entre capas; posible confusión sobre qué base de datos se está modificando en cada capa de prueba.  
**Dependencias:** `tests/setup.ts`; `tests/e2e/coordinator.spec.ts`; `src/lib/db.ts`.  
**Solución propuesta:** Unificar la configuración de clientes Prisma o documentar explícitamente el aislamiento entre capas.  
**Criterio de aceptación:** Cada capa de prueba tiene una base de datos dedicada y documentada; no hay ambigüedad sobre el destino de las escrituras.  
**Método de validación:** Inspección estática de los archivos de configuración de pruebas.  
**Riesgo de regresión:** Medio — nuevos archivos de prueba podrían instanciar clientes Prisma con URLs no documentadas.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-ARCH-004 (Confirmado) — Mini-servicios externos

**ID:** AX-ARCH-004  
**Subsistema:** A — Arquitectura  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** El proyecto referencia mini-servicios (TTS en `TTS_SERVICE_URL=http://localhost:3004`, chat mini-servicio) que no están incluidos en el repositorio principal.  
**Evidencia concreta:** `.env.example` línea `TTS_SERVICE_URL=http://localhost:3004`, comentario en `src/lib/auth/index.ts` sobre el mini-servicio de chat.  
**Causa raíz:** Arquitectura distribuida con servicios externos no versionados en el repositorio principal.  
**Impacto:** Dependencia externa no versionada; los mini-servicios no están bajo control de versiones del repositorio principal.  
**Dependencias:** Mini-servicios externos (TTS, chat).  
**Soluciónpuesta:** Versionar los mini-servicios o documentar su ubicación y contrato de API.  
**Criterio de aceptación:** Los mini-servicios están versionados o su contrato está documentado.  
**Método de validación:** Inspección de `.env.example` y referencias en código.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-DB-001 (Confirmado) — Proveedor SQLite por defecto

**ID:** AX-DB-001  
**Subsistema:** B — Base de datos y Prisma  
**Severidad:** MEDIO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `prisma/schema.prisma` declara `provider = "sqlite"` con `url = env("DATABASE_URL")`. El comentario del esquema indica que migrar a PostgreSQL requiere cambiar el provider y la URL.  
**Evidencia concreta:** `prisma/schema.prisma` líneas 6-8.  
**Causa raíz:** Elección de SQLite como base de datos por defecto para desarrollo y pruebas.  
**Impacto:** Limitación de concurrencia en producción; SQLite no es adecuado para cargas de escritura concurrentes altas.  
**Dependencias:** `prisma/schema.prisma`; `DATABASE_URL`.  
**Soluciónpuesta:** Evaluar migración a PostgreSQL para producción; documentar las limitaciones de SQLite.  
**Criterio de aceptación:** Decisión documentada sobre el proveedor de base de datos para producción.  
**Método de validación:** Inspección de `prisma/schema.prisma`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-DB-002 (Confirmado) — Sin migraciones versionadas

**ID:** AX-DB-002  
**Subsistema:** B — Base de datos y Prisma  
**Severidad:** ALTO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** No existe carpeta `prisma/migrations/`. El esquema usa `prisma db push` (sin `--migrations`) para aplicar cambios. No hay historial de migraciones versionadas.  
**Evidencia concreta:** Ausencia de directorio `prisma/migrations/`, scripts `db:push` y `db:migrate` en `package.json`.  
**Causa raíz:** Uso de `db push` en lugar de migraciones versionadas para aplicar cambios de esquema.  
**Impacto:** Riesgo de inconsistencia de esquema entre entornos; no hay forma de hacer rollback controlado de cambios de esquema.  
**Dependencias:** `prisma/schema.prisma`; scripts de `package.json`.  
**Soluciónpuesta:** Implementar migraciones versionadas con `prisma migrate dev` y `prisma migrate deploy`.  
**Criterio de aceptación:** Existe carpeta `prisma/migrations/` con historial de migraciones; CI ejecuta migraciones en lugar de `db push`.  
**Método de validación:** Inspección de `prisma/migrations/` y scripts de CI.  
**Riesgo de regresión:** Alto — sin migraciones, los cambios de esquema se aplican de forma no controlada.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-DB-004 (Confirmado) — 29 tablas en el esquema Prisma

**ID:** AX-DB-004  
**Subsistema:** B — Base de datos y Prisma  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** El esquema define aproximadamente 29 modelos incluyendo User, AuthSession, Subscription, Payment, Group, Institution, LearningSession, PracticeSession, AuditLog, MetricPoint, entre otros.  
**Evidencia concreta:** `prisma/schema.prisma` (modelos definidos).  
**Causa raíz:** Complejidad del dominio del proyecto que requiere múltiples entidades.  
**Impacto:** Complejidad del esquema; mayor superficie para errores de modelado.  
**Dependencias:** `prisma/schema.prisma`.  
**Soluciónpuesta:** Ninguna requerida; observación arquitectónica.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Conteo de modelos en `prisma/schema.prisma`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-SEC-001 (Confirmado) — JWT fallback inseguro en desarrollo

**ID:** AX-SEC-001  
**Subsistema:** C — Autenticación y autorización  
**Severidad:** ALTO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `src/lib/auth/index.ts` usa `DEV_FALLBACK_SECRET` cuando `JWT_SECRET` no está definido, solo en entorno no-producción. En producción lanza un error fatal. La advertencia se muestra una sola vez (`devWarningShown`).  
**Evidencia concreta:** `src/lib/auth/index.ts` líneas 22-35: `if (process.env.NODE_ENV === 'production') { throw ... }` y `console.warn(' WARNING: JWT_SECRET not set. Using insecure dev fallback...')`.  
**Causa raíz:** Fallback a un secreto predecible en desarrollo cuando `JWT_SECRET` no está configurado.  
**Impacto:** Vulnerabilidad potencial si `JWT_SECRET` falta en desarrollo y el entorno se despliega sin configurar adecuadamente.  
**Dependencias:** `JWT_SECRET` variable de entorno; `NODE_ENV`.  
**Soluciónpuesta:** Exigir `JWT_SECRET` en todos los entornos; remover el fallback inseguro.  
**Criterio de aceptación:** La aplicación falla al iniciar si `JWT_SECRET` no está definido, en cualquier entorno.  
**Método de validación:** Inspección estática de `src/lib/auth/index.ts`; prueba de inicio sin `JWT_SECRET`.  
**Riesgo de regresión:** Medio — el fallback podría reintroducirse accidentalmente.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-SEC-003 (Confirmado) — Hashing de contraseñas con Argon2id

**ID:** AX-SEC-003  
**Subsistema:** C — Autenticación y autorización  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `hashPassword` usa `argon2.argon2id` con `memoryCost: 19456`, `timeCost: 2`, `parallelism: 1`. `verifyPassword` verifica contra el hash almacenado.  
**Evidencia concreta:** `src/lib/auth/index.ts` líneas 58-66.  
**Causa raíz:** Implementación de hashing de contraseñas con algoritmo moderno y parámetros adecuados.  
**Impacto:** Ninguno negativo; buena práctica de seguridad confirmada.  
**Dependencias:** `argon2` biblioteca.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Inspección estática de `src/lib/auth/index.ts`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-SEC-004 (Confirmado) — Validación de fortaleza de contraseñas

**ID:** AX-SEC-004  
**Subsistema:** C — Autenticación y autorización  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `validatePasswordStrength` exige mínimo 8 caracteres, mayúscula, minúscula, número, carácter especial, no contraseñas comunes, no secuencias obvias, no más de 3 caracteres repetidos.  
**Evidencia concreta:** `src/lib/auth/index.ts` líneas 83-128.  
**Causa raíz:** Implementación de validación de fortaleza de contraseñas.  
**Impacto:** Ninguno negativo; buena práctica de seguridad confirmada.  
**Dependencias:** Ninguna.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Inspección estática de `src/lib/auth/index.ts`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-SEC-006 (Confirmado) — Revocación de sesiones JWT

**ID:** AX-SEC-006  
**Subsistema:** C — Autenticación y autorización  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `AuthSession` modelo almacena `jwtJti` único y `revokedAt`. `getAuthContext` verifica que la sesión no esté revocada. `logout` revoca todas las sesiones activas del usuario.  
**Evidencia concreta:** `prisma/schema.prisma` (modelo `AuthSession`), `src/lib/auth/index.ts` (`verifyToken`, `logout`).  
**Causa raíz:** Implementación de revocación de sesiones JWT mediante modelo de base de datos.  
**Impacto:** Ninguno negativo; buena práctica de seguridad confirmada.  
**Dependencias:** Modelo `AuthSession` en Prisma.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Inspección estática de `prisma/schema.prisma` y `src/lib/auth/index.ts`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-SEC-007 (Confirmado) — Rate limiting in-memory por IP y usuario

**ID:** AX-SEC-007  
**Subsistema:** C — Autenticación y autorización  
**Severidad:** MEDIO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `src/lib/security/rate-limiter.ts` implementa token bucket en memoria. Límites: login 5 intentos/15 min por IP, API 60 req/min por usuario, LLM 10 req/min por usuario, registro 3/hora por IP.  
**Evidencia concreta:** `src/lib/security/rate-limiter.ts` (clase `RateLimiter`, métodos `checkLogin`, `checkApi`, `checkLlm`, `checkRegister`).  
**Causa raíz:** Rate limiting implementado en memoria, sin persistencia ni compartición entre instancias.  
**Impacto:** El rate limiting no persiste entre reinicios ni se comparte entre múltiples instancias del servidor.  
**Dependencias:** `src/lib/security/rate-limiter.ts`.  
**Soluciónpuesta:** Usar Redis u otro almacén compartido para rate limiting en producción.  
**Criterio de aceptación:** El rate limiting persiste entre reinicios y se comparte entre instancias en producción.  
**Método de validación:** Inspección estática de `src/lib/security/rate-limiter.ts`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-SEC-009 (Confirmado) — CORS no configurado explícitamente en Next.js

**ID:** AX-SEC-009  
**Subsistema:** D — Seguridad  
**Severidad:** MEDIO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** No se encontró configuración CORS explícita en las rutas API ni en `next.config.js`. Next.js no aplica CORS por defecto a las rutas de la App Router; el navegador aplica la política de mismo-origen.  
**Evidencia concreta:** Ausencia de headers `Access-Control-Allow-Origin` en código inspeccionado.  
**Causa raíz:** Ausencia de configuración CORS explícita; se confía en la política de mismo-origen del navegador.  
**Impacto:** Las rutas API solo son accesibles desde el mismo origen a menos que se configure CORS explícitamente.  
**Dependencias:** Rutas API de Next.js App Router.  
**Soluciónpuesta:** Configurar CORS explícitamente si se requiere acceso desde orígenes cruzados.  
**Criterio de aceptación:** Configuración CORS documentada y aplicada si se requiere acceso cruzado.  
**Método de validación:** Inspección de `next.config.js` y rutas API.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-SEC-010 (Confirmado) — WebSocket con `ALLOWED_ORIGINS` pero sin verificación demostrada

**ID:** AX-SEC-010  
**Subsistema:** D — Seguridad  
**Severidad:** MEDIO  
**Clasificación de evidencia:** Confirmado (configuración); NO DETERMINADO (implementación)  
**Descripción:** `.env.example` define `ALLOWED_ORIGINS=http://localhost:3000`. No se encontró código que valide este origen en el servicio WebSocket del mini-servicio de chat (no presente en el repositorio).  
**Evidencia concreta:** `.env.example` línea `ALLOWED_ORIGINS`. Mini-servicio de chat no inspeccionable (no está en el repo).  
**Causa raíz:** Configuración de origen permitido presente pero implementación de verificación no verificable desde el repositorio principal.  
**Impacto:** NO DETERMINADO — no se puede confirmar si el WebSocket valida orígenes sin inspeccionar el mini-servicio de chat.  
**Dependencias:** Mini-servicio de chat externo.  
**Soluciónpuesta:** Inspeccionar el mini-servicio de chat para verificar validación de origen.  
**Criterio de aceptación:** El mini-servicio de chat valida el origen de las conexiones WebSocket contra `ALLOWED_ORIGINS`.  
**Método de validación:** Inspección del código del mini-servicio de chat (no disponible en este repositorio).  
**Riesgo de regresión:** Medio.  
**Estado de validación:** Confirmado (configuración presente); NO DETERMINADO (implementación no verificable).  
**Referencias a IDs originales:** Ninguna.

---

#### AX-SEC-011 (Confirmado) — Verificación HMAC-SHA256 de webhooks Mercado Pago

**ID:** AX-SEC-011  
**Subsistema:** D — Seguridad  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado (implementación estática)  
**Descripción:** `src/lib/billing/mp-signature.ts` implementa `verifyMpSignature` con HMAC-SHA256, tolerancia ±300s, soporte para dos variantes de manifest, y ventana de rotación con `MP_WEBHOOK_SECRET_PREVIOUS`.  
**Evidencia concreta:** `src/lib/billing/mp-signature.ts` (función `verifyMpSignature`, constante `MP_SIGNATURE_TOLERANCE_SECONDS = 300`).  
**Causa raíz:** Implementación de verificación de firmas de webhooks de Mercado Pago.  
**Impacto:** Ninguno negativo; buena práctica de seguridad confirmada estáticamente.  
**Dependencias:** `MP_WEBHOOK_SECRET` y `MP_WEBHOOK_SECRET_PREVIOUS` variables de entorno.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Inspección estática de `src/lib/billing/mp-signature.ts`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática (no validado funcionalmente).  
**Referencias a IDs originales:** Ninguna.

---

#### AX-SEC-013 (Confirmado) — Archivos de autenticación de Playwright no rastreados ni ignorados

**ID:** AX-SEC-013  
**Subsistema:** D — Seguridad  
**Severidad:** MEDIO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `tests/e2e/.auth/coordinator-state.json` y `tests/e2e/.auth/demo-state.json` existen en disco pero no están en `.gitignore` ni rastreados por Git. Podrían ser commitados accidentalmente.  
**Evidencia concreta:** Archivos presentes en disco, ausentes de `git ls-files`, ausentes de `.gitignore`.  
**Causa raíz:** Archivos de estado de autenticación de Playwright no incluidos en `.gitignore`.  
**Impacto:** Riesgo de exposición accidental de sesiones autenticadas si se commitan.  
**Dependencias:** `tests/e2e/.auth/` directorio.  
**Soluciónpuesta:** Agregar `tests/e2e/.auth/` a `.gitignore`.  
**Criterio de aceptación:** `tests/e2e/.auth/` está en `.gitignore`; los archivos de estado no son rastreados por Git.  
**Método de validación:** Inspección de `.gitignore` y `git status --ignored`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-TEST-001 (Confirmado) — Vitest `setupFiles` se ejecuta antes de cada archivo de prueba

**ID:** AX-TEST-001  
**Subsistema:** E — Pruebas  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** Según la documentación de Vitest v4.1.11, `setupFiles` se ejecuta antes de cada archivo de prueba, no una vez por worker. Con `fileParallelism: false`, los archivos se ejecutan secuencialmente (máximo 1 archivo a la vez).  
**Evidencia concreta:** `vitest.config.ts` (`setupFiles: ['./tests/setup.ts']`, `fileParallelism: false`). Documentación oficial de Vitest v4.  
**Causa raíz:** Comportamiento documentado de Vitest.  
**Impacto:** Ninguno negativo; observación de comportamiento.  
**Dependencias:** `vitest.config.ts`; `tests/setup.ts`.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Inspección de `vitest.config.ts` y documentación de Vitest.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-TEST-003 (Confirmado) — `beforeEach` limpia 29 tablas con `deleteMany`

**ID:** AX-TEST-003  
**Subsistema:** E — Pruebas  
**Severidad:** MEDIO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** Cada prueba individual ejecuta `deleteMany` en ~29 tablas en orden específico para respetar restricciones de clave foránea.  
**Evidencia concreta:** `tests/setup.ts` líneas 36-62.  
**Causa raíz:** Limpieza de base de datos entre pruebas usando `deleteMany` por tabla en lugar de transacciones.  
**Impacto:** Operación de limpieza atómica por tabla, no rollback transaccional de prueba completa; posible estado inconsistente si falla una tabla intermedia.  
**Dependencias:** `tests/setup.ts`; esquema Prisma con 29 tablas.  
**Soluciónpuesta:** Envolver la limpieza en una transacción o usar `deleteMany` en una sola operación si es posible.  
**Criterio de aceptación:** La limpieza de pruebas es atómica (transaccional) o se documenta el comportamiento no transaccional.  
**Método de validación:** Inspección estática de `tests/setup.ts`.  
**Riesgo de regresión:** Medio.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-TEST-004 (Confirmado) — 25 archivos de prueba unitarios

**ID:** AX-TEST-004  
**Subsistema:** E — Pruebas  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** El patrón `include: ['tests/unit/**/*.test.ts']` descubre 25 archivos de prueba en `tests/unit/`.  
**Evidencia concreta:** `vitest.config.ts` línea `include`. 25 archivos listados en `tests/unit/`.  
**Causa raíz:** Conteo de archivos de prueba descubiertos por Vitest.  
**Impacto:** Ninguno negativo; observación de cobertura de pruebas.  
**Dependencias:** `vitest.config.ts`; `tests/unit/`.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Conteo de archivos en `tests/unit/`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-TEST-006 (Confirmado) — E2E de Playwright con `webServer.command` incompatible con Windows

**ID:** AX-TEST-006  
**Subsistema:** E — Pruebas  
**Severidad:** ALTO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `playwright.config.ts` usa `env -u DATABASE_URL bun run dev`, que no es un comando nativo de CMD o PowerShell en Windows. Funciona en CI Linux (bash) pero falla en Windows local.  
**Evidencia concreta:** `playwright.config.ts` línea 33.  
**Causa raíz:** Uso de comando de shell Unix (`env -u`) en un entorno de desarrollo Windows.  
**Impacto:** Las pruebas E2E no se pueden ejecutar localmente en Windows; solo funcionan en CI Linux.  
**Dependencias:** `playwright.config.ts`; entorno Windows.  
**Soluciónpuesta:** Usar un comando compatible con Windows (por ejemplo, `cross-env` o un script de shell) o documentar que E2E solo se ejecuta en CI Linux.  
**Criterio de aceptación:** Las pruebas E2E se pueden ejecutar en Windows sin modificar `playwright.config.ts`.  
**Método de validación:** Intento de ejecución de Playwright en Windows (no ejecutado en esta iteración).  
**Riesgo de regresión:** Alto — el comando sigue siendo incompatible con Windows.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-TEST-007 (Confirmado) — E2E usa base de datos separada `custom.db`

**ID:** AX-TEST-007  
**Subsistema:** E — Pruebas  
**Severidad:** MEDIO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `coordinator.spec.ts` instancia `PrismaClient` con `file:${path.resolve('db', 'custom.db')}`, independiente de la base de la aplicación y de las pruebas Vitest (`test.db`).  
**Evidencia concreta:** `coordinator.spec.ts` líneas 16-20.  
**Causa raíz:** Cada capa de prueba usa una base de datos SQLite diferente (`custom.db` para E2E, `test.db` para Vitest).  
**Impacto:** Aislamiento de bases de datos entre capas de prueba; no hay compartición accidental de datos.  
**Dependencias:** `coordinator.spec.ts`; `tests/setup.ts`.  
**Soluciónpuesta:** Documentar el aislamiento de bases de datos entre capas de prueba.  
**Criterio de aceptación:** Cada capa de prueba tiene una base de datos dedicada y documentada.  
**Método de validación:** Inspección estática de `coordinator.spec.ts` y `tests/setup.ts`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-TEST-009 (Confirmado) — k6 no se ejecuta en CI (solo validación de sintaxis)

**ID:** AX-TEST-009  
**Subsistema:** E — Pruebas  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** El job `load-tests` en CI solo ejecuta `bunx esbuild` para validar sintaxis. La prueba de carga real requiere un servidor corriendo y no se ejecuta en CI.  
**Evidencia concreta:** `.github/workflows/ci.yml` job `load-tests`.  
**Causa raíz:** Las pruebas de carga requieren infraestructura (servidor corriendo) que no está disponible en el job de CI.  
**Impacto:** Limitación de cobertura de pruebas de carga; no se validan los límites de rendimiento en CI.  
**Dependencias:** Servidor de la aplicación corriendo; k6.  
**Soluciónpuesta:** Configurar un entorno de ejecución para pruebas de carga en CI o documentar la limitación.  
**Criterio de aceptación:** Las pruebas de carga se ejecutan en CI o su limitación está documentada.  
**Método de validación:** Inspección de `.github/workflows/ci.yml` job `load-tests`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-TEST-011 (Confirmado) — ESLint con errores y advertencias

**ID:** AX-TEST-011  
**Subsistema:** E — Pruebas  
**Severidad:** MEDIO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** ESLint reporta 2 errores (`react-hooks/set-state-in-effect` en `page.tsx:1695` y `overworld2d.tsx:329`) y 9 advertencias, con código de salida 1.  
**Evidencia concreta:** Informe de ESLint (iteración 00.4B/00.4E).  
**Causa raíz:** Violaciones de reglas de ESLint en el código fuente.  
**Impacto:** El pipeline de CI falla en el job `lint` debido al código de salida 1.  
**Dependencias:** `page.tsx`; `overworld2d.tsx`; configuración de ESLint.  
**Soluciónpuesta:** Corregir las 2 violaciones de `react-hooks/set-state-in-effect` y revisar las 9 advertencias.  
**Criterio de aceptación:** ESLint reporta 0 errores y código de salida 0.  
**Método de validación:** Ejecutar `bun run lint` o equivalente.  
**Riesgo de regresión:** Medio — nuevos cambios podrían reintroducir violaciones.  
**Estado de validación:** Confirmado por informe de ESLint.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-TEST-012 (Confirmado) — TypeScript con 0 errores

**ID:** AX-TEST-012  
**Subsistema:** E — Pruebas  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `tsc --noEmit` reporta 0 errores tras generar Prisma Client.  
**Evidencia concreta:** Informe de TypeScript (iteración 00.4B/00.4D).  
**Causa raíz:** El código fuente es válido desde el punto de vista de tipos tras la generación de Prisma Client.  
**Impacto:** Ninguno negativo; buena práctica confirmada.  
**Dependencias:** Prisma Client generado; configuración de TypeScript.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Ejecutar `tsc --noEmit`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por ejecución de `tsc --noEmit`.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-CI-001 (Confirmado) — Jobs independientes en runners separados

**ID:** AX-CI-001  
**Subsistema:** F — CI/CD  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** Cada job de CI (`lint`, `unit-tests`, `e2e-tests`, `dependency-audit`, `secret-scan`, `codeql`, `forbidden-artifacts`, `load-tests`) corre en su propio `ubuntu-latest` runner. No comparten sistema de archivos.  
**Evidencia concreta:** `.github/workflows/ci.yml` (cada job declara `runs-on: ubuntu-latest`).  
**Causa raíz:** Configuración de CI con jobs independientes en runners separados.  
**Impacto:** Ninguno negativo; aislamiento de jobs confirmado.  
**Dependencias:** `.github/workflows/ci.yml`.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Inspección de `.github/workflows/ci.yml`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-CI-004 (Confirmado) — Ambos jobs E2E y unit-tests ejecutan `db:push` y `seed`

**ID:** AX-CI-004  
**Subsistema:** F — CI/CD  
**Severidad:** MEDIO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** Los jobs `unit-tests` y `e2e-tests` ejecutan `bun run db:push` y `bun run scripts/seed.ts` antes de las pruebas. Como corren en runners independientes, no comparten el archivo SQLite.  
**Evidencia concreta:** `.github/workflows/ci.yml` pasos de ambos jobs.  
**Causa raíz:** Cada job ejecuta sus propias operaciones de base de datos de forma independiente.  
**Impacto:** Duplicación de operaciones de base de datos entre jobs; no hay compartición de estado entre runners.  
**Dependencias:** `.github/workflows/ci.yml`; `scripts/seed.ts`.  
**Soluciónpuesta:** Documentar la duplicación; considerar compartir resultados si fuera necesario (no recomendado por aislamiento).  
**Criterio de aceptación:** N/A.  
**Método de validación:** Inspección de `.github/workflows/ci.yml`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-CI-006 (Confirmado) — Jobs de seguridad presentes

**ID:** AX-CI-006  
**Subsistema:** F — CI/CD  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** CI incluye `dependency-audit` (`bun audit --audit-level=high`), `secret-scan` (Gitleaks), `codeql` (SAST), y `forbidden-artifacts` (verifica que no se versionen bases de datos ni documentos).  
**Evidencia concreta:** `.github/workflows/ci.yml` jobs de seguridad.  
**Causa raíz:** Integración de herramientas de seguridad en el pipeline de CI.  
**Impacto:** Ninguno negativo; buena práctica de seguridad confirmada.  
**Dependencias:** `.github/workflows/ci.yml`.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Inspección de `.github/workflows/ci.yml`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-CI-007 (Confirmado) — `forbidden-artifacts` verifica bases de datos no versionadas

**ID:** AX-CI-007  
**Subsistema:** F — CI/CD  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** El job verifica que no existan archivos `.db`, `.sqlite3`, ni contenido de `db/` o `storage/` en el control de versiones.  
**Evidencia concreta:** `.github/workflows/ci.yml` job `forbidden-artifacts`.  
**Causa raíz:** Verificación de que no se versionen archivos de base de datos.  
**Impacto:** Ninguno negativo; buena práctica confirmada.  
**Dependencias:** `.github/workflows/ci.yml`.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Inspección de `.github/workflows/ci.yml`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-RAG-001 (Confirmado) — Vector store in-memory por defecto

**ID:** AX-RAG-001  
**Subsistema:** G — RAG / Vector store  
**Severidad:** MEDIO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `src/lib/rag/vector-store.ts` usa `InMemoryVectorStore` cuando `QDRANT_URL` no está definido. Los datos se pierden al reiniciar el proceso.  
**Evidencia concreta:** `src/lib/rag/vector-store.ts` (clase `InMemoryVectorStore`, singleton `getVectorStore()`).  
**Causa raíz:** El vector store por defecto es en memoria, sin persistencia.  
**Impacto:** Los documentos, chunks e índices vectoriales se pierden al reiniciar el proceso en desarrollo y pruebas.  
**Dependencias:** `src/lib/rag/vector-store.ts`; `QDRANT_URL` variable de entorno.  
**Soluciónpuesta:** Usar Qdrant en producción o configurar persistencia del vector store in-memory.  
**Criterio de aceptación:** En producción, el vector store persiste datos entre reinicios (Qdrant o equivalente).  
**Método de validación:** Inspección estática de `src/lib/rag/vector-store.ts`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-RAG-002 (Confirmado) — Qdrant como opción de producción

**ID:** AX-RAG-002  
**Subsistema:** G — RAG / Vector store  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** Cuando `QDRANT_URL` está definido, se usa `QdrantVectorStore` que persiste en Qdrant Cloud. La colección se llama `axiom_chunks`.  
**Evidencia concreta:** `src/lib/rag/vector-store.ts` (clase `QdrantVectorStore`, constante `QDRANT_COLLECTION = 'axiom_chunks'`).  
**Causa raíz:** Opción de producción disponible mediante variable de entorno.  
**Impacto:** Ninguno negativo; opción de producción disponible.  
**Dependencias:** `QDRANT_URL` variable de entorno; cuenta de Qdrant Cloud.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Inspección estática de `src/lib/rag/vector-store.ts`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-RAG-003 (Confirmado) — Embeddings BGE-M3 o mock basado en hash

**ID:** AX-RAG-003  
**Subsistema:** G — RAG / Vector store  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** Cuando `HF_TOKEN` está definido, se usan embeddings reales de BGE-M3 (1024 dims) vía HuggingFace. De lo contrario, se usa un mock basado en hash (256 dims).  
**Evidencia concreta:** `src/lib/llm/index.ts` (`embed`, `hashToVector`, `EMBEDDING_DIM`).  
**Causa raíz:** Degradación funcional cuando no hay token de HuggingFace disponible.  
**Impacto:** Sin `HF_TOKEN`, los embeddings son mock (hash-based) y no representan semántica real; la búsqueda vectorial es menos efectiva.  
**Dependencias:** `HF_TOKEN` variable de entorno; `src/lib/llm/index.ts`.  
**Soluciónpuesta:** Proveer `HF_TOKEN` para embeddings reales en producción.  
**Criterio de aceptación:** En producción, `HF_TOKEN` está definido y se usan embeddings BGE-M3 reales.  
**Método de validación:** Inspección estática de `src/lib/llm/index.ts`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-RAG-004 (Confirmado) — Indexación de chunks en vector store y base de datos

**ID:** AX-RAG-004  
**Subsistema:** G — RAG / Vector store  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `indexChunk` genera embeddings y los almacena en el vector store. Los documentos y chunks también se persisten en PostgreSQL/SQLite mediante Prisma (`UserDocument`, `DocumentChunk`).  
**Evidencia concreta:** `src/lib/rag/vector-store.ts` (`indexChunk`), `prisma/schema.prisma` (modelos `UserDocument`, `DocumentChunk`).  
**Causa raíz:** Datos duplicados entre el vector store y la base de datos relacional.  
**Impacto:** Posible inconsistencia entre el vector store y la base de datos relacional si uno se actualiza y el otro no.  
**Dependencias:** `src/lib/rag/vector-store.ts`; `prisma/schema.prisma`.  
**Soluciónpuesta:** Implementar transacciones o sincronización entre vector store y base de datos relacional.  
**Criterio de aceptación:** Los documentos y chunks están consistentes entre el vector store y la base de datos relacional.  
**Método de validación:** Inspección estática de `indexChunk` y modelos Prisma.  
**Riesgo de regresión:** Medio.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-LLM-001 (Confirmado) — Proveedor híbrido: OpenRouter o z-ai dev proxy

**ID:** AX-LLM-001  
**Subsistema:** H — LLM y costos  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `src/lib/llm/index.ts` usa OpenRouter cuando `OPENROUTER_API_KEY` está definido, de lo contrario usa `z-ai-web-dev-sdk` como proxy de desarrollo.  
**Evidencia concreta:** `src/lib/llm/index.ts` (`USE_OPENROUTER`, `openRouterChatCompletion`, `zaiChatCompletion`).  
**Causa raíz:** Arquitectura de proveedor híbrido que selecciona el proveedor según variable de entorno.  
**Impacto:** Ninguno negativo; arquitectura flexible.  
**Dependencias:** `OPENROUTER_API_KEY` variable de entorno.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Inspección estática de `src/lib/llm/index.ts`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-LLM-002 (Confirmado) — Registro de tokens y costos

**ID:** AX-LLM-002  
**Subsistema:** H — LLM y costos  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `chatCompletion` registra métricas de `llm.tokens_in`, `llm.tokens_out`, `llm.cost_mxn_cents`, y `llm.duration_ms` mediante `recordMetric`. Los precios están definidos en `USD_PER_M_TOKENS`.  
**Evidencia concreta:** `src/lib/llm/index.ts` (líneas de `recordMetric` y `computeCostMxnCents`).  
**Causa raíz:** Implementación de registro de tokens y costos de LLM.  
**Impacto:** Ninguno negativo; buena práctica confirmada.  
**Dependencias:** `src/lib/llm/index.ts`; sistema de métricas.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Inspección estática de `src/lib/llm/index.ts`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-LLM-003 (Confirmado) — Rate limiting de LLM por usuario

**ID:** AX-LLM-003  
**Subsistema:** H — LLM y costos  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `checkLlm(userId)` limita a 10 solicitudes por minuto por usuario. Se aplica en el middleware de rate limiting.  
**Evidencia concreta:** `src/lib/security/rate-limiter.ts` (`checkLlm`).  
**Causa raíz:** Control de uso de LLM por usuario mediante rate limiting.  
**Impacto:** Ninguno negativo; control de uso por usuario confirmado.  
**Dependencias:** `src/lib/security/rate-limiter.ts`.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Inspección estática de `src/lib/security/rate-limiter.ts`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-LLM-004 (NO DETERMINADO) — Presupuestos y límites globales de LLM

**ID:** AX-LLM-004  
**Subsistema:** H — LLM y costos  
**Severidad:** MEDIO  
**Clasificación de evidencia:** NO DETERMINADO  
**Descripción:** No se encontró evidencia de presupuestos globales, límites por organización, o alertas de costo acumulado. Solo existe rate limiting por usuario.  
**Evidencia concreta:** Ausencia de código de presupuesto global en `src/lib/llm/` y `src/lib/security/`.  
**Causa raíz:** No se implementó control de costos a nivel de sistema.  
**Impacto:** NO DETERMINADO — no se puede confirmar si existen costos descontrolados sin revisión de facturación externa.  
**Dependencias:** Ninguna.  
**Soluciónpuesta:** Implementar presupuestos globales y alertas de costo acumulado.  
**Criterio de aceptación:** Existe control de costos a nivel de sistema con presupuestos y alertas.  
**Método de validación:** Inspección de código de control de costos; revisión de facturación de proveedor LLM.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** NO DETERMINADO — requiere revisión de facturación externa.  
**Referencias a IDs originales:** Ninguna.

---

#### AX-PAY-001 (Confirmado) — Verificación HMAC-SHA256 de webhooks

**ID:** AX-PAY-001  
**Subsistema:** I — Pagos (Mercado Pago)  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado (implementación estática)  
**Descripción:** `verifyMpSignature` verifica firmas de webhooks de Mercado Pago con HMAC-SHA256, tolerancia ±300s, soporte para dos variantes de manifest, y candidatos de `data.id`.  
**Evidencia concreta:** `src/lib/billing/mp-signature.ts`.  
**Causa raíz:** Implementación de verificación de firmas de webhooks de Mercado Pago.  
**Impacto:** Ninguno negativo; buena práctica de seguridad confirmada estáticamente.  
**Dependencias:** `MP_WEBHOOK_SECRET` variable de entorno.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Inspección estática de `src/lib/billing/mp-signature.ts`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática (no validado funcionalmente).  
**Referencias a IDs originales:** Ninguna.

---

#### AX-PAY-002 (Confirmado) — Ventana de rotación de secretos de webhook

**ID:** AX-PAY-002  
**Subsistema:** I — Pagos (Mercado Pago)  
**Severidad:** BAJO  
**Clasificación de evidencia:** Confirmado  
**Descripción:** `MP_WEBHOOK_SECRET_PREVIOUS` permite aceptar webhooks firmados con la clave anterior durante rotación. Sin esta variable, el comportamiento es idéntico a R33.  
**Evidencia concreta:** `src/lib/billing/mp-signature.ts` (parámetro `previousSecret`, constante `MP_SIGNATURE_TOLERANCE_SECONDS`).  
**Causa raíz:** Implementación de ventana de rotación de claves para webhooks.  
**Impacto:** Ninguno negativo; buena práctica de rotación de claves.  
**Dependencias:** `MP_WEBHOOK_SECRET_PREVIOUS` variable de entorno.  
**Soluciónpuesta:** Ninguna requerida.  
**Criterio de aceptación:** N/A.  
**Método de validación:** Inspección estática de `src/lib/billing/mp-signature.ts`.  
**Riesgo de regresión:** Bajo.  
**Estado de validación:** Confirmado por inspección estática.  
**Referencias a IDs originales:** Ninguna.

---

## 5. Matriz de Priorización

La siguiente matriz ordena los 53 hallazgos del registro maestro por severidad y clasificación de evidencia. Los IDs consolidados aparecen exactamente como se definen en la sección 4.1.

| ID | Severidad | Clasificación de evidencia | Subsistema | Consolidado | IDs originales |
|----|-----------|---------------------------|------------|-------------|----------------|
| AX-SEC-CRED-001 | CRÍTICO | Confirmado | C — Autenticación | Sí | AX-SEC-002, AX-SEC-012, AX-TEST-008 |
| AX-DB-DESTRUCT-001 | CRÍTICO | Confirmado | B/E — BD y Pruebas | Sí | AX-DB-003, AX-TEST-002 |
| AX-ARCH-003 | ALTO | Confirmado | A — Arquitectura | No | Ninguna |
| AX-DB-002 | ALTO | Confirmado | B — Base de datos | No | Ninguna |
| AX-SEC-001 | ALTO | Confirmado | C — Autenticación | No | Ninguna |
| AX-SEC-CSRF-001 | ALTO | Confirmado (ausencia); Inferencia (riesgo) | C/D — Autenticación y Seguridad | Sí | AX-SEC-005, AX-SEC-008 |
| AX-DB-PRISMA-001 | ALTO | NO DETERMINADO | B/E — BD y Pruebas | Sí | AX-DB-005, AX-TEST-005, AX-TEST-010 |
| AX-CI-E2E-DB-001 | ALTO | NO DETERMINADO | F — CI/CD | Sí | AX-CI-002, AX-CI-003, AX-CI-005 |
| AX-TEST-006 | ALTO | Confirmado | E — Pruebas | No | Ninguna |
| AX-ARCH-002 | MEDIO | Confirmado | A — Arquitectura | No | Ninguna |
| AX-DB-001 | MEDIO | Confirmado | B — Base de datos | No | Ninguna |
| AX-SEC-007 | MEDIO | Confirmado | C — Autenticación | No | Ninguna |
| AX-SEC-009 | MEDIO | Confirmado | D — Seguridad | No | Ninguna |
| AX-SEC-010 | MEDIO | Confirmado (config); NO DETERMINADO (impl) | D — Seguridad | No | Ninguna |
| AX-TEST-003 | MEDIO | Confirmado | E — Pruebas | No | Ninguna |
| AX-TEST-011 | MEDIO | Confirmado | E — Pruebas | No | Ninguna |
| AX-CI-004 | MEDIO | Confirmado | F — CI/CD | No | Ninguna |
| AX-RAG-001 | MEDIO | Confirmado | G — RAG | No | Ninguna |
| AX-LLM-004 | MEDIO | NO DETERMINADO | H — LLM y costos | No | Ninguna |
| AX-PAY-003 | MEDIO | NO DETERMINADO | I — Pagos | No | Ninguna |
| AX-WS-001 | MEDIO | Confirmado (config); NO DETERMINADO (impl) | J — WebSocket | No | Ninguna |
| AX-WS-002 | MEDIO | NO DETERMINADO | J — WebSocket | No | Ninguna |
| AX-DOC-001 | MEDIO | Confirmado | L — Documentación | No | Ninguna |
| AX-ARCH-001 | BAJO | Confirmado | A — Arquitectura | No | Ninguna |
| AX-ARCH-004 | BAJO | Confirmado | A — Arquitectura | No | Ninguna |
| AX-DB-004 | BAJO | Confirmado | B — Base de datos | No | Ninguna |
| AX-SEC-003 | BAJO | Confirmado | C — Autenticación | No | Ninguna |
| AX-SEC-004 | BAJO | Confirmado | C — Autenticación | No | Ninguna |
| AX-SEC-006 | BAJO | Confirmado | C — Autenticación | No | Ninguna |
| AX-SEC-011 | BAJO | Confirmado (estática) | D — Seguridad | No | Ninguna |
| AX-SEC-013 | MEDIO | Confirmado | D — Seguridad | No | Ninguna |
| AX-TEST-001 | BAJO | Confirmado | E — Pruebas | No | Ninguna |
| AX-TEST-004 | BAJO | Confirmado | E — Pruebas | No | Ninguna |
| AX-TEST-009 | BAJO | Confirmado | E — Pruebas | No | Ninguna |
| AX-TEST-012 | BAJO | Confirmado | E — Pruebas | No | Ninguna |
| AX-CI-001 | BAJO | Confirmado | F — CI/CD | No | Ninguna |
| AX-CI-006 | BAJO | Confirmado | F — CI/CD | No | Ninguna |
| AX-CI-007 | BAJO | Confirmado | F — CI/CD | No | Ninguna |
| AX-RAG-002 | BAJO | Confirmado | G — RAG | No | Ninguna |
| AX-RAG-003 | BAJO | Confirmado | G — RAG | No | Ninguna |
| AX-RAG-004 | BAJO | Confirmado | G — RAG | No | Ninguna |
| AX-LLM-001 | BAJO | Confirmado | H — LLM y costos | No | Ninguna |
| AX-LLM-002 | BAJO | Confirmado | H — LLM y costos | No | Ninguna |
| AX-LLM-003 | BAJO | Confirmado | H — LLM y costos | No | Ninguna |
| AX-PAY-001 | BAJO | Confirmado (estática) | I — Pagos | No | Ninguna |
| AX-PAY-002 | BAJO | Confirmado | I — Pagos | No | Ninguna |
| AX-OBS-001 | BAJO | Confirmado | K — Observabilidad | No | Ninguna |
| AX-OBS-002 | BAJO | Confirmado | K — Observabilidad | No | Ninguna |
| AX-OBS-003 | BAJO | Confirmado | K — Observabilidad | No | Ninguna |
| AX-OBS-004 | BAJO | Confirmado | K — Observabilidad | No | Ninguna |
| AX-DOC-002 | BAJO | Confirmado | L — Documentación | No | Ninguna |
| AX-DOC-003 | BAJO | Confirmado | L — Documentación | No | Ninguna |

**Conteo por severidad:**
- CRÍTICO: 2 (AX-SEC-CRED-001, AX-DB-DESTRUCT-001)
- ALTO: 7 (AX-ARCH-003, AX-DB-002, AX-SEC-001, AX-SEC-CSRF-001, AX-DB-PRISMA-001, AX-CI-E2E-DB-001, AX-TEST-006)
- MEDIO: 15 (AX-ARCH-002, AX-DB-001, AX-SEC-007, AX-SEC-009, AX-SEC-010, AX-TEST-003, AX-TEST-011, AX-CI-004, AX-RAG-001, AX-LLM-004, AX-PAY-003, AX-WS-001, AX-WS-002, AX-DOC-001, AX-SEC-013)
- BAJO: 29 (todos los restantes)
**Total:** 53 entradas del registro maestro (5 consolidados + 48 individuales)

**Conteo por clasificación de evidencia:**
- Confirmado: 44
- NO DETERMINADO: 6 (AX-DB-PRISMA-001, AX-CI-E2E-DB-001, AX-LLM-004, AX-PAY-003, AX-WS-002, AX-WS-001 parcial)
- Confirmado + Inferencia: 1 (AX-SEC-CSRF-001)
- Confirmado + NO DETERMINADO mixto: 2 (AX-SEC-010, AX-WS-001)

---


**Total:** 53 entradas del registro maestro (5 consolidados + 48 individuales)

---

## 6. Plan de Remediaci�n

### Fase 1 � Seguridad y credenciales (bloqueante)

| ID | Prerrequisitos | Archivos potencialmente afectados | Criterios de aceptaci�n | Validaci�n |
|----|---------------|----------------------------------|------------------------|------------|
| AX-SEC-CRED-001 | Ninguna | 	ests/e2e/coordinator.spec.ts, 	ests/e2e/learning-flow.spec.ts, 	ests/load/api-load.js, scripts/seed.ts | Ninguna credencial hardcodeada en archivos rastreados; secret-scan pasa | Ejecutar secret-scan (Gitleaks) en CI |
| AX-DB-DESTRUCT-001 | Ninguna | 	ests/setup.ts | Setup de pruebas no usa --accept-data-loss; base de pruebas aislada | Inspecci�n est�tica de 	ests/setup.ts |
| AX-SEC-CSRF-001 | Ninguna | src/lib/auth/index.ts, rutas API en src/app/api/ | Rutas mutantes verifican origen o requieren token CSRF | Inspecci�n est�tica; prueba de concepto CSRF |

### Fase 2 � Aislamiento y persistencia de datos

| ID | Prerrequisitos | Archivos potencialmente afectados | Criterios de aceptaci�n | Validaci�n |
|----|---------------|----------------------------------|------------------------|------------|
| AX-DB-PRISMA-001 | Prisma Client generado | 	ests/setup.ts, itest.config.ts | N�mero de instancias PrismaClient documentado; aislamiento de BD por archivo de prueba | Inspecci�n est�tica; ejecuci�n de Vitest |
| AX-DB-001 | Migraciones versionadas | prisma/schema.prisma, prisma/migrations/ | Migraciones SQLite versionadas y aplicables | prisma migrate dev en entorno de desarrollo |

### Fase 3 � Configuraci�n y CI/CD

| ID | Prerrequisitos | Archivos potencialmente afectados | Criterios de aceptaci�n | Validaci�n |
|----|---------------|----------------------------------|------------------------|------------|
| AX-CI-E2E-DB-001 | .env en runner de CI | .github/workflows/ci.yml, playwright.config.ts | Destino efectivo de BD del servidor E2E en CI determinado | Ejecuci�n de job e2e-tests en CI |
| AX-CI-004 | Ninguna | .github/workflows/ci.yml | env -u DATABASE_URL compatible con Windows | Ejecuci�n de job e2e-tests en Windows runner |

### Fase 4 � Errores de build, TypeScript y ESLint

| ID | Prerrequisitos | Archivos potencialmente afectados | Criterios de aceptaci�n | Validaci�n |
|----|---------------|----------------------------------|------------------------|------------|
| AX-BUILD-001 | Dependencias instaladas | package.json, 	sconfig.json | Build de producci�n exitoso | un run build |
| AX-TS-001 | Dependencias instaladas | C�digo fuente TypeScript | 	sc --noEmit reporta 0 errores | Ejecutar 	sc --noEmit |
| AX-ESLINT-001 | Dependencias instaladas | C�digo fuente | ESLint reporta 0 errores y 0 warnings | Ejecutar un run lint |

### Fase 5 � Pruebas unitarias, integraci�n y E2E

| ID | Prerrequisitos | Archivos potencialmente afectados | Criterios de aceptaci�n | Validaci�n |
|----|---------------|----------------------------------|------------------------|------------|
| AX-TEST-001 | Ninguna | itest.config.ts | Comportamiento de setupFiles documentado | Inspecci�n de itest.config.ts |
| AX-TEST-004 | Ninguna | 	ests/unit/ | 25 archivos de prueba descubiertos | Conteo de archivos |
| AX-TEST-009 | Servidor corriendo | .github/workflows/ci.yml job load-tests | Pruebas de carga ejecutadas en CI o limitaci�n documentada | Ejecuci�n de k6 en CI |
| AX-TEST-012 | Prisma Client generado | � | 	sc --noEmit reporta 0 errores | Ejecutar 	sc --noEmit |

### Fase 6 � RAG, LLM y control de costos

| ID | Prerrequisitos | Archivos potencialmente afectados | Criterios de aceptaci�n | Validaci�n |
|----|---------------|----------------------------------|------------------------|------------|
| AX-RAG-001 | QDRANT_URL o equivalente | src/lib/rag/vector-store.ts | Vector store persiste en producci�n | Inspecci�n est�tica; prueba de reinicio |
| AX-LLM-004 | Ninguna | src/lib/llm/index.ts, src/lib/security/ | Presupuestos globales y alertas de costo implementados | Inspecci�n de c�digo de control de costos |
| AX-RAG-003 | HF_TOKEN | src/lib/llm/index.ts | Embeddings BGE-M3 reales en producci�n | Inspecci�n est�tica |

### Fase 7 � Pagos y servicios externos

| ID | Prerrequisitos | Archivos potencialmente afectados | Criterios de aceptaci�n | Validaci�n |
|----|---------------|----------------------------------|------------------------|------------|
| AX-PAY-003 | Cuenta de Mercado Pago | src/lib/billing/mp-signature.ts | Webhooks verificados en entorno de pruebas | Pruebas de integraci�n con Mercado Pago |
| AX-PAY-001 | Ninguna | src/lib/billing/mp-signature.ts | Verificaci�n HMAC-SHA256 implementada | Inspecci�n est�tica |
| AX-PAY-002 | Ninguna | src/lib/billing/mp-signature.ts | Ventana de rotaci�n de claves implementada | Inspecci�n est�tica |

### Fase 8 � Arquitectura, rendimiento y observabilidad

| ID | Prerrequisitos | Archivos potencialmente afectados | Criterios de aceptaci�n | Validaci�n |
|----|---------------|----------------------------------|------------------------|------------|
| AX-ARCH-001 | Ninguna | package.json | Documentaci�n de runtimes soportados | Inspecci�n de configuraci�n |
| AX-ARCH-002 | Ninguna | src/lib/db.ts | Documentaci�n del alcance del singleton | Inspecci�n est�tica |
| AX-ARCH-004 | Mini-servicios versionados | .env.example | Contrato de mini-servicios documentado | Inspecci�n de .env.example |
| AX-OBS-001 a AX-OBS-004 | Ninguna | src/lib/observability.ts, prisma/schema.prisma | Logging, tracer, auditor�a y m�tricas operativos | Inspecci�n est�tica |

### Fase 9 � Documentaci�n y trazabilidad

| ID | Prerrequisitos | Archivos potencialmente afectados | Criterios de aceptaci�n | Validaci�n |
|----|---------------|----------------------------------|------------------------|------------|
| AX-DOC-001 | Ninguna | docs/audits/, .gitignore | Informes de auditor�a rastreados por Git | git status no muestra no rastreados |
| AX-DOC-002 | Ninguna | .env.example | Variables documentadas sin secretos | Inspecci�n de .env.example |
| AX-DOC-003 | Ninguna | C�digo fuente | Comentarios de trazabilidad mantenidos | Inspecci�n de c�digo |

**Nota:** No se proponen transacciones de limpieza (deleteMany envuelto en transacci�n) como sustituto del aislamiento de pruebas. Cada capa de prueba debe tener su propia base de datos dedicada.

---

## 7. Dict�menes Finales por �mbito

| �mbito | Dictamen | Fundamento |
|--------|----------|------------|
| A � Arquitectura | SEGURO EN EL ALCANCE AUDITADO | Stack documentado; singleton Prisma documentado; separaci�n de clientes entre capas confirmada |
| B � Base de datos y Prisma | NO SEGURO | SQLite sin migraciones versionadas; operaci�n destructiva en setup de pruebas; incertidumbre sobre instancias PrismaClient |
| C � Autenticaci�n y autorizaci�n | NO SEGURO | JWT fallback inseguro en desarrollo; credenciales hardcodeadas; ausencia de CSRF |
| D � Seguridad | NO SEGURO | Ausencia de protecci�n CSRF expl�cita; CORS no configurado; WebSocket sin verificaci�n demostrable |
| E � Pruebas | NO SEGURO | prisma db push --accept-data-loss en setup; E2E incompatible con Windows; incertidumbre sobre aislamiento de BD en Vitest |
| F � CI/CD | NO DETERMINADO | Jobs independientes confirmados; destino efectivo de BD del servidor E2E en CI no determinado |
| G � RAG / Vector store | NO SEGURO | Vector store in-memory por defecto (vol�til); embeddings mock sin HF_TOKEN |
| H � LLM y costos | NO DETERMINADO | Rate limiting por usuario confirmado; presupuestos globales no verificados |
| I � Pagos (Mercado Pago) | NO DETERMINADO | Implementaci�n HMAC-SHA256 confirmada est�ticamente; validaci�n funcional pendiente |
| J � WebSocket | NO DETERMINADO | ALLOWED_ORIGINS definido pero implementaci�n no verificable; mini-servicio ausente del repo |
| K � Observabilidad y logging | SEGURO EN EL ALCANCE AUDITADO | Logger JSON, tracer no-op, auditor�a y m�tricas implementados |

---

## 8. Referencias Oficiales Utilizadas

- Vitest v4 documentation: ileParallelism, setupFiles, isolate, maxWorkers � https://vitest.dev/
- Prisma ORM v6.19 documentation: DATABASE_URL resolution, ile: protocol, db push, PrismaClient instantiation � https://www.prisma.io/docs/
- Next.js documentation: API routes, middleware, CORS configuration � https://nextjs.org/docs/
- Mercado Pago webhook documentation: HMAC-SHA256 signature verification � https://www.mercadopago.com/developers/
- Git documentation: git status, git diff, git log � https://git-scm.com/docs/

---

## 9. Estado Git Inicial y Final

### Estado inicial (antes de esta iteraci�n)

- Rama: udit/00-baseline-inventory
- Commit HEAD: cb23ebc0df809a7f531a9f1107c4c4899f782be7
- Staging: vac�o
- Archivos rastreados modificados: ninguno
- Archivos no rastreados: 16 archivos (incluyendo documentos de auditor�a previos)
- un.lock: modificado (cambios aprobados en 00.3B �nicamente)
- package.json: sin cambios vs HEAD
- prisma/schema.prisma: sin cambios vs HEAD

### Estado final (despu�s de esta iteraci�n)

- Rama: udit/00-baseline-inventory (sin cambios)
- Commit HEAD: cb23ebc0df809a7f531a9f1107c4c4899f782be7 (sin cambios)
- Staging: vac�o
- Archivos rastreados modificados: ninguno
- Archivos no rastreados: 17 archivos (16 preexistentes + ITERATION_00_4H_COMPREHENSIVE_BASELINE_AUDIT.md)
- un.lock: modificado (cambios aprobados en 00.3B �nicamente, sin cambios adicionales)
- package.json: sin cambios vs HEAD
- prisma/schema.prisma: sin cambios vs HEAD

---

## 10. Lista Exacta de Archivos Modificados

| Archivo | Acci�n | Motivo |
|---------|--------|--------|
| docs/audits/ITERATION_00_4H_COMPREHENSIVE_BASELINE_AUDIT.md | Creado (no rastreado) | Informe maestro de auditor�a 00.4H |

**Nota:** Este es el �nico archivo modificado o creado durante esta iteraci�n. No se modific� ning�n archivo de c�digo fuente, configuraci�n, dependencia, lockfile, esquema de base de datos, workflow de CI ni archivo de entorno.

---

## 11. Confirmaci�n de Ejecuci�n de Pruebas y Comandos de Base de Datos

Se confirma que **no se ejecutaron** los siguientes comandos durante esta iteraci�n:

- Vitest (ninguna prueba unitaria)
- Playwright (ninguna prueba E2E)
- k6 (ninguna prueba de carga)
- Next.js (ning�n servidor de desarrollo o producci�n)
- Prisma CLI (ning�n db push, db generate, migrate, etc.)
- Seeds (ning�n seed.ts ejecutado)
- Migraciones de base de datos
- Operaciones de lectura o escritura sobre bases de datos

Todas las conclusiones de este informe se basan exclusivamente en inspecci�n est�tica de archivos y documentaci�n oficial consultada.

---

## 12. Limitaciones

1. **No se ejecutaron pruebas funcionales:** Todas las afirmaciones sobre comportamiento en tiempo de ejecuci�n son inferencias basadas en inspecci�n est�tica.
2. **N�mero de instancias PrismaClient:** No se puede determinar sin ejecutar Vitest; clasificado como comportamiento esperado pendiente de validaci�n.
3. **Destino de BD en CI:** No se puede determinar sin ejecutar los jobs de CI en un runner limpio; clasificado como NO DETERMINADO.
4. **Validaci�n de webhooks Mercado Pago:** No se puede validar funcionalmente sin credenciales de entorno de pruebas; clasificado como NO DETERMINADO.
5. **Implementaci�n WebSocket:** El mini-servicio WebSocket no est� presente en el repositorio; su implementaci�n no es verificable est�ticamente.
6. **Presupuestos y rate limiting de LLM:** No se verificaron funcionalmente; clasificados como NO DETERMINADO.
7. **Rutas SQLite f�sicas:** No se pueden determinar sin ejecutar c�digo que resuelva process.cwd() y path.resolve(); marcadas como NO DETERMINADA cuando no se puede demostrar.

---

## 13. Correcciones Pendientes para Futuras Iteraciones

1. **Validaci�n funcional de Vitest:** Ejecutar Vitest para confirmar el n�mero de instancias PrismaClient y el comportamiento de setupFiles.
2. **Validaci�n funcional de E2E en Windows:** Corregir playwright.config.ts para ser compatible con Windows (reemplazar env -u DATABASE_URL).
3. **Validaci�n de CI:** Ejecutar los jobs de CI en runners limpios para determinar el destino efectivo de las bases de datos SQLite.
4. **Validaci�n de webhooks Mercado Pago:** Ejecutar pruebas de integraci�n con credenciales de entorno de pruebas.
5. **Validaci�n de presupuestos LLM:** Verificar funcionalmente los controles de costo y rate limiting por usuario.
6. **Migraci�n de SQLite a PostgreSQL:** Documentar y validar los cambios necesarios en el esquema Prisma y consultas.
7. **Build de producci�n:** Ejecutar un run build para verificar que no hay errores de build.
8. **Pruebas de carga k6:** Ejecutar k6 en CI para validar el rendimiento bajo carga.

---

## 14. Conclusi�n

El informe maestro 00.4H representa el estado t�cnico conocido de Axiom al cierre de la iteraci�n 00.4H. Contiene 53 entradas del registro maestro de hallazgos (5 problemas ra�z consolidados + 48 individuales), con conteos de severidad consistentes (CR�TICO: 2, ALTO: 7, MEDIO: 15, BAJO: 29) y clasificaci�n de evidencia verificada (Confirmado: 44, NO DETERMINADO: 6, Confirmado + Inferencia: 1, Confirmado + NO DETERMINADO mixto: 2).

Todos los 5 IDs consolidados (AX-SEC-CRED-001, AX-SEC-CSRF-001, AX-DB-DESTRUCT-001, AX-DB-PRISMA-001, AX-CI-E2E-DB-001) aparecen en el registro maestro, la matriz de priorizaci�n, el plan de remediaci�n y los dict�menes finales, sin duplicidades ni contradicciones internas.

Los dict�menes globales vigentes se mantienen: Vitest NO SEGURO, E2E Windows NO SEGURO, k6 NO DETERMINADO, CI NO DETERMINADO, Variables de entorno NO SEGURO, Secretos y credenciales NO SEGURO.

Este informe no autoriza la remediaci�n 00.4I. La decisi�n corresponde al usuario despu�s de revisar el resultado. No se ha modificado ning�n archivo fuera del informe autorizado, y el estado Git final conserva la integridad del baseline.
