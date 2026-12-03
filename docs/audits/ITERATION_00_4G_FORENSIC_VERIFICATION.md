# ITERACIÓN 00.4G — Verificación Forense de Aislamiento y Configuración de Pruebas

## 1. Entorno y Git

| Campo | Valor |
|-------|-------|
| Repositorio | `C:\Users\david\Downloads\Axiom repo v1` |
| Rama | `audit/00-baseline-inventory` |
| Commit | `cb23ebc0df809a7f531a9f1107c4c4899f782be7` |
| Sistema operativo | Windows |
| Terminal | CMD / PowerShell |
| Node.js | v24.14.1 |
| Bun | v1.3.13 |
| Vitest instalado | v4.1.11 |
| Tipo de trabajo | Inspección estática de solo lectura |

### 1.1 Estado de Git (verificado)

- Rama: `audit/00-baseline-inventory` (coincide con lo esperado).
- Commit HEAD: `cb23ebc0df809a7f531a9f1107c4c4899f782be7` (coincide).
- `git status --short --untracked-files=all`: `bun.lock` modificado (cambios aprobados 00.3B), archivos de auditoría no rastreados, sin archivos en staging.
- `git diff --cached`: sin archivos en staging.
- `git diff -- package.json`: sin diferencias.
- `git diff -- prisma/schema.prisma`: sin diferencias.

### 1.2 Seguimiento de archivos de entorno y secretos

| Archivo | `git ls-files` | `git check-ignore` | Estado |
|---------|---------------|-------------------|--------|
| `.env` | No aparece | Ignorado | NO rastreado, ignorado por `.env*` |
| `.env.example` | Aparece | No ignorado | Rastreado (documentación sin secretos) |
| `.env.test` | No existe | N/A | No existe |
| `.env.local.example` | No existe | N/A | No existe |

**Conclusión:** `.env` no está versionado. `.env.example` está versionado y documenta variables sin valores secretos.

### 1.3 Archivos de autenticación E2E

| Archivo | `git ls-files` | Estado |
|---------|---------------|--------|
| `tests/e2e/.auth/coordinator-state.json` | No aparece | No rastreado |
| `tests/e2e/.auth/demo-state.json` | No aparece | No rastreado |

Ambos archivos existen en el directorio de trabajo pero no están versionados por Git.

---
## 2. Ciclo de vida real de Vitest

### 2.1 Configuración efectiva (`vitest.config.ts`)

| Opción | Valor | Archivo:línea |
|--------|-------|---------------|
| `environment` | `'node'` | `vitest.config.ts:7` |
| `globals` | `true` | `vitest.config.ts:8` |
| `include` | `['tests/unit/**/*.test.ts']` | `vitest.config.ts:9` |
| `setupFiles` | `['./tests/setup.ts']` | `vitest.config.ts:10` |
| `fileParallelism` | `false` | `vitest.config.ts:13` |
| `coverage.provider` | `'v8'` | `vitest.config.ts:15` |

No se declara `pool`, `poolOptions`, ni `globalSetup` en la configuración.

### 2.2 Archivos incluidos en la suite

25 archivos de prueba unitarios en `tests/unit/` coinciden con el patrón `include`:

1. `adaptive.test.ts`
2. `answer-check.test.ts`
3. `billing.test.ts`
4. `cadence.test.ts`
5. `coordinator.test.ts`
6. `dunning.test.ts`
7. `email-retry.test.ts`
8. `events.test.ts`
9. `fsrs.test.ts`
10. `irt.test.ts`
11. `issued-docs.test.ts`
12. `llm.test.ts`
13. `memory.test.ts`
14. `mp-signature-http.test.ts`
15. `mp-signature.test.ts`
16. `preapproval.test.ts`
17. `r15-engine.test.ts`
18. `rag.test.ts`
19. `rbac.test.ts`
20. `real-payment-webhook.test.ts`
21. `reconcile-repair.test.ts`
22. `reconcile.test.ts`
23. `renewal-cycle.test.ts`
24. `renewal-email.test.ts`
25. `renewal-webhook.test.ts`

Además, 2 archivos en cuarentena (`.archivado`) bajo `tests/unit/_legacy/` que **no** coinciden con el patrón `include` y por tanto no se ejecutan.

### 2.3 Uso de `tests/setup.ts`

Todos los 25 archivos de prueba unitarios importan `from '../setup'` (verificado en inspección estática de los archivos de prueba).

### 2.4 `setupFiles` y alcance de ejecución (CORREGIDO)

`tests/setup.ts` está declarado como `setupFiles` en `vitest.config.ts:10`.

**Comportamiento de Vitest 4.1.11 con `setupFiles` (según documentación oficial):**

- `setupFiles` se ejecuta **antes de cada archivo de prueba**, no una vez por worker ni una vez por suite.
- Con `fileParallelism: false`, los archivos de prueba se ejecutan secuencialmente en un solo worker, pero `setupFiles` aún se ejecuta antes de cada archivo individualmente.
- Por tanto, `tests/setup.ts` se ejecuta **25 veces** (una por cada uno de los 25 archivos de prueba), no una vez por suite completa.

**Distinción importante:**

| Concepto | Alcance | Veces por suite |
|----------|---------|-----------------|
| `setupFiles` (`tests/setup.ts`) | Antes de cada archivo de prueba | 25 veces |
| Registro de hooks `beforeAll`/`beforeEach`/`afterAll` desde setup | Una por ejecución de `setupFiles` | 25 veces |
| Ejecución de `beforeAll` de setup.ts | Una por cada archivo de prueba | 25 veces |
| Ejecución de `beforeEach` de setup.ts | Una por cada prueba individual | Depende del número total de pruebas |
| Ejecución de `afterAll` de setup.ts | Una por cada archivo de prueba | 25 veces |
| Workers | `fileParallelism: false` establece `maxWorkers: 1` según documentación de Vitest v4 | Concurrencia máxima de 1 archivo a la vez; no se afirma que se cree exactamente un proceso worker durante toda la ejecución sin evidencia de la configuración efectiva |

**No confundir:**

- `setupFiles` no es lo mismo que `globalSetup` (no declarado en la configuración).
- Los hooks registrados desde `setupFiles` se aplican a todos los archivos, pero se registran y ejecutan por cada archivo de prueba.
- La importación explícita de `from '../setup'` en cada archivo de prueba es distinta de la ejecución de `setupFiles`. Node.js cachea módulos, pero Vitest ejecuta `setupFiles` antes de cada archivo en su contexto.

### 2.5 Secuencia temporal de Vitest (CORREGIDA)

```
1. Inicialización de Vitest (proceso principal)
2. Carga de configuración (vitest.config.ts)
3. Para cada uno de los 25 archivos de prueba (secuencial por fileParallelism: false):
   3a. Ejecución de setupFiles: tests/setup.ts
       - Asignación de process.env.DATABASE_URL = file:<cwd>/db/test.db
       - Asignación de process.env.NODE_ENV = 'test'
       - Asignación de process.env.JWT_SECRET = 'test-jwt-secret-for-vitest-only-32chars'
       - Import de PrismaClient desde @prisma/client
       - Instanciación de const prisma = new PrismaClient()
       - Registro de hooks: beforeAll, beforeEach, afterAll
   3b. Evaluación de imports del archivo de prueba (importan { prisma } desde '../setup')
   3c. Registro de hooks de prueba (beforeAll, beforeEach, afterAll de cada archivo)
   3d. Ejecución de beforeAll de setup.ts
       - execSync: prisma db push --skip-generate --accept-data-loss
       - await prisma.$connect()
   3e. Para cada prueba en el archivo:
       - Ejecución de beforeEach de setup.ts (deleteMany en ~29 tablas)
       - Ejecución de la prueba
       - Ejecución de afterEach (si existe)
   3f. Ejecución de afterAll de setup.ts
       - await prisma.$disconnect()
```

**Número de ejecuciones esperado:**

| Operación | Veces por suite completa | Base |
|-----------|-------------------------|------|
| Ejecución de `tests/setup.ts` (código de nivel superior) | 25 veces | Una por cada archivo de prueba (`setupFiles`) |
| Ejecución de `beforeAll` de setup.ts | 25 veces | Una por cada archivo de prueba |
| Ejecución de `prisma db push --skip-generate --accept-data-loss` | 25 veces | Dentro de `beforeAll`, una por archivo de prueba |
| Ejecución de `prisma.$connect()` | 25 veces | Dentro de `beforeAll`, una por archivo de prueba |
| Ejecución de `beforeEach` (deleteMany en ~29 tablas) | 1 vez por prueba individual | Depende del número total de pruebas en los 25 archivos |
| Ejecución de `afterAll` de setup.ts | 25 veces | Una por cada archivo de prueba |

**Nota sobre caché de módulos y efectos secundarios:** Aunque Node.js cachea módulos importados, Vitest ejecuta `setupFiles` antes de cada archivo de prueba. El código de nivel superior de `tests/setup.ts` (líneas 1-14, incluida la asignación de `DATABASE_URL` y la instanciación de `PrismaClient`) se re-ejecuta 25 veces. Cada ejecución de `setupFiles` ejecuta `new PrismaClient()` en la línea 14, creando una nueva instancia de `PrismaClient` en el contexto de ese archivo de prueba. Sin embargo, la documentación oficial de Vitest v4 no permite determinar estáticamente si cada ejecución de `setupFiles` produce una instancia PrismaClient completamente independiente o si existe algún mecanismo de reutilización entre archivos dentro del mismo worker. Por tanto, el número exacto de instancias PrismaClient activas simultáneamente se clasifica como **comportamiento esperado (25 creaciones, una por archivo) pendiente de validación en tiempo de ejecución**, no como hecho confirmado.

---
## 3. Orden de inicialización Prisma

### 3.1 Análisis de `tests/setup.ts`

| Línea | Código | Significado | Clasificación |
|-------|--------|-------------|---------------|
| 1-3 | `import path`, `import { execSync }`, `import { beforeAll, afterAll, beforeEach } from 'vitest'` | Imports de Node y Vitest | CONFIRMADO |
| 5-6 | `const TEST_DB = path.resolve(process.cwd(), 'db', 'test.db')` | Ruta de BD de prueba | CONFIRMADO |
| 8 | `process.env.DATABASE_URL = \`file:${TEST_DB.replace(/\\/g, '/')}\`` | Sobrescribe DATABASE_URL | CONFIRMADO |
| 9 | `(process.env as Record<string, string>).NODE_ENV = 'test'` | Asigna NODE_ENV | CONFIRMADO |
| 10 | `process.env.JWT_SECRET = 'test-jwt-secret-for-vitest-only-32chars'` | Asigna JWT_SECRET de prueba | CONFIRMADO |
| 12 | `import { PrismaClient } from '@prisma/client'` | Import estático de PrismaClient | CONFIRMADO (presencia) |
| 14 | `const prisma = new PrismaClient()` | Instancia el cliente | CONFIRMADO (presencia) |
| 16-28 | `beforeAll(async () => { ... prisma db push ... await prisma.\$connect() })` | Hook de inicialización | CONFIRMADO |
| 30-34 | `afterAll(async () => { await prisma.\$disconnect() })` | Hook de limpieza | CONFIRMADO |
| 36-62 | `beforeEach(async () => { ... deleteMany ... })` | Hook de limpieza por prueba | CONFIRMADO |
| 64 | `export { prisma }` | Exporta el singleton | CONFIRMADO |

### 3.2 Orden de inicialización (hechos vs inferencias)

**Hechos confirmados por inspección estática:**

1. `process.env.DATABASE_URL` se asigna en la línea 8 de `tests/setup.ts`.
2. `process.env.NODE_ENV` se asigna en la línea 9.
3. `process.env.JWT_SECRET` se asigna en la línea 10.
4. `import { PrismaClient } from '@prisma/client'` aparece en la línea 12.
5. `new PrismaClient()` se instancia en la línea 14.
6. Los hooks `beforeAll`, `beforeEach`, `afterAll` se registran en las líneas 16-62.
7. Cada archivo de prueba importa `{ prisma }` desde `'../setup'`.

**Inferencias (NO confirmadas estáticamente):**

- En ES modules, los imports estáticos se resuelven antes de que se ejecute el código del módulo. Por tanto, la resolución del módulo `@prisma/client` (línea 12) ocurre antes de la asignación de `DATABASE_URL` en la línea 8. Sin embargo, no se puede determinar estáticamente si el módulo `@prisma/client` lee `DATABASE_URL` durante su propia evaluación de nivel superior o durante la construcción de la instancia `new PrismaClient()`.
- Si `@prisma/client` captura `DATABASE_URL` durante la evaluación del módulo, usaría el valor de entorno **antes** de la sobrescritura en la línea 8. Si lo captura durante `new PrismaClient()`, usaría el valor ya sobrescrito.
- **Clasificación: NO DETERMINADO** — requiere inspección del código interno de `@prisma/client` v6.19.3 o validación en tiempo de ejecución.

### 3.3 Proceso hijo de `prisma db push`

En `beforeAll` (línea 27 de setup.ts):

```typescript
execSync(`"${prismaBin}" db push --skip-generate --accept-data-loss`, {
  env: { ...process.env },
  stdio: 'pipe',
})
```

**Hecho confirmado:** El proceso hijo recibe una copia de `process.env` mediante `env: { ...process.env }`. Como `process.env.DATABASE_URL` se asigna en la línea 8 de `tests/setup.ts` antes del registro del hook `beforeAll` (línea 16), cada ejecución de `setupFiles` sobrescribe `DATABASE_URL` antes de que `beforeAll` invoque `execSync`. Por tanto, el proceso hijo de `prisma db push` recibe el `DATABASE_URL` sobrescrito a `file:<cwd>/db/test.db` en cada una de las 25 ejecuciones.

**Clasificación:** Hecho confirmado por inspección estática del código (líneas 8 y 27 de `tests/setup.ts`).

### 3.4 Clientes Prisma adicionales

| Archivo | Instanciación | Observación |
|---------|--------------|-------------|
| `tests/setup.ts` | `new PrismaClient()` (línea 14) | Se ejecuta `new PrismaClient()` por cada ejecución de `setupFiles` (25 veces por suite); el número exacto de instancias independientes pendiente de validación en tiempo de ejecución |
| `src/lib/db.ts` | `new PrismaClient({ log: ['query'] })` (línea 7) | Singleton global con `globalThis.prisma`, usado por la aplicación |
| `tests/e2e/coordinator.spec.ts` | `new PrismaClient({ datasources: { db: { url: \`file:${path.resolve('db', 'custom.db')}\` } })` | Cliente separado para E2E, BD `custom.db` |
| `scripts/seed.ts` | `new PrismaClient()` | Usa `DATABASE_URL` del entorno |
| `scripts/r22_verify_gating.ts` | `new PrismaClient()` con `process.env.DATABASE_URL = 'file:/home/z/...'` | Sobrescribe `DATABASE_URL` internamente |

---
## 4. Matriz de bases de datos reconciliada

### 4.1 Ejecución local en Windows

| Proceso | Variable `DATABASE_URL` | Origen de la variable | Sobrescrituras | Directorio de trabajo | URL SQLite efectiva esperada | Archivo SQLite resultante | ¿Comparte BD con otro proceso? |
|---------|------------------------|----------------------|----------------|----------------------|----------------------------|--------------------------|-------------------------------|
| Vitest (setup.ts) | `file:<cwd>/db/test.db` | Asignado en código (línea 8) | Sí (línea 8) | CWD del proceso Vitest | `file:C:\...\db\test.db` | `db/test.db` | NO DETERMINADO (requiere validación de resolución de ruta) |
| Servidor Next.js (`next dev`) | Valor de `.env` | Archivo `.env` (no versionado) | No (a menos que se exporte en shell) | CWD del proceso Next.js | `file:/home/z/my-project/axiom-v7-extracted/db/custom.db` | NO DETERMINADO (ruta Linux, no validada en Windows) | N/A |
| Cliente Prisma E2E (coordinator.spec.ts) | `file:<cwd>/db/custom.db` | Hardcodeado en código | No | CWD del proceso Playwright | `file:C:\...\db\custom.db` | `db/custom.db` | NO DETERMINADO (requiere validación de resolución de ruta) |
| Cliente Prisma E2E (learning-flow.spec.ts) | N/A | No usa Prisma directamente | N/A | CWD del proceso Playwright | N/A | N/A | Solo HTTP |

### 4.2 CI — unit-tests

| Proceso | Variable `DATABASE_URL` | Origen de la variable | Sobrescrituras | Directorio de trabajo | URL SQLite efectiva esperada | Archivo SQLite resultante | ¿Comparte BD con otro proceso? |
|---------|------------------------|----------------------|----------------|----------------------|----------------------------|--------------------------|-------------------------------|
| `bun run db:push` | `file:./db/test.db` | GitHub Actions env | No | Workspace del runner | `file:./db/test.db` | `db/test.db` | NO DETERMINADO |
| `bun run scripts/seed.ts` | `file:./db/test.db` | GitHub Actions env | No | Workspace del runner | `file:./db/test.db` | `db/test.db` | NO DETERMINADO |
| Vitest (setup.ts) | `file:./db/test.db` (env) → sobrescrito por código | GitHub Actions env + código | Sí (línea 8 de setup.ts) | Workspace del runner | `file:<cwd>/db/test.db` | `db/test.db` | NO DETERMINADO |

**Nota:** En un runner limpio de GitHub Actions, no se asume la existencia de un archivo `.env` local. Las variables provienen exclusivamente del entorno de GitHub Actions (`env:` en el workflow).

### 4.3 CI — e2e-tests

| Proceso | Variable `DATABASE_URL` | Origen de la variable | Sobrescrituras | Directorio de trabajo | URL SQLite efectiva esperada | Archivo SQLite resultante | ¿Comparte BD con otro proceso? |
|---------|------------------------|----------------------|----------------|----------------------|----------------------------|--------------------------|-------------------------------|
| `bun run db:push` | `file:./db/test.db` | GitHub Actions env | No | Workspace del runner | `file:./db/test.db` | `db/test.db` | NO DETERMINADO |
| `bun run scripts/seed.ts` | `file:./db/test.db` | GitHub Actions env | No | Workspace del runner | `file:./db/test.db` | `db/test.db` | NO DETERMINADO |
| Servidor Next.js (webServer) | Eliminado por `env -u DATABASE_URL` | GitHub Actions env (eliminado) | Sí, eliminado por `env -u` | Workspace del runner | No definido tras eliminación; Next.js cargaría `.env` si existe | No determinado | NO DETERMINADO |
| Cliente Prisma E2E (coordinator.spec.ts) | `file:<cwd>/db/custom.db` | Hardcodeado en código | No | CWD del proceso Playwright | `file:<cwd>/db/custom.db` | `db/custom.db` | NO DETERMINADO |

**Nota crítica:** El workflow de CI define `DATABASE_URL: file:./db/test.db` para el job `e2e-tests`, pero `playwright.config.ts` ejecuta `env -u DATABASE_URL bun run dev`, que elimina la variable del entorno del servidor Next.js. Si no existe un `.env` en el runner de CI, el servidor Next.js no tendría `DATABASE_URL` definido. No se puede afirmar que el servidor Next.js y el cliente Prisma de E2E compartan la misma base de datos.

### 4.4 Scripts de seed

| Proceso | Variable `DATABASE_URL` | Origen de la variable | Sobrescrituras | Directorio de trabajo | URL SQLite efectiva esperada | Archivo SQLite resultante |
|---------|------------------------|----------------------|----------------|----------------------|----------------------------|--------------------------|
| `bun run scripts/seed.ts` | `process.env.DATABASE_URL` | Entorno o `.env` | No | CWD del script | Depende de `DATABASE_URL` | Depende de `DATABASE_URL` |

### 4.5 Análisis de rutas relativas vs absolutas en Windows

| Origen | Ruta en Windows | ¿Válida en Windows? | Comentario |
|--------|----------------|---------------------|------------|
| `.env` | `file:/home/z/my-project/axiom-v7-extracted/db/custom.db` | **NO** | Ruta absoluta de Linux, no existe en Windows |
| `tests/setup.ts` | `file:C:\Users\david\Downloads\Axiom repo v1\db\test.db` | Sí | Resuelta por `path.resolve` con `process.cwd()` |
| `tests/e2e/coordinator.spec.ts` | `file:C:\Users\david\Downloads\Axiom repo v1\db\custom.db` | Sí | Resuelta por `path.resolve('db', 'custom.db')` |
| CI (Linux) | `file:./db/test.db` | Sí (Linux) | Relativa al workspace del runner |

**Conclusión:** El `.env` real apunta a una ruta de Linux que no existe en Windows. Si el servidor Next.js se ejecuta en Windows sin sobrescribir `DATABASE_URL`, apuntará a una ruta inexistente. Tanto `tests/setup.ts` como `coordinator.spec.ts` sobrescriben esta variable con rutas relativas válidas en Windows, pero apuntan a archivos diferentes (`test.db` vs `custom.db`).

### 4.6 Divergencia de BD entre E2E y servidor Next.js

- **Servidor Next.js (webServer en playwright.config.ts):** `env -u DATABASE_URL bun run dev` — elimina `DATABASE_URL` del entorno. El servidor Next.js usaría entonces el valor de `.env` (ruta Linux inexistente en Windows) o no tendría `DATABASE_URL` definido en CI si no existe `.env`.
- **Cliente Prisma de E2E (coordinator.spec.ts):** `file:<cwd>/db/custom.db` — ruta explícita y válida en Windows.

**No se puede afirmar** que el servidor Next.js y el cliente Prisma de E2E utilicen bases de datos diferentes sin evidencia de la resolución efectiva de rutas en tiempo de ejecución. El servidor Next.js usaría el valor de `DATABASE_URL` tras `env -u DATABASE_URL` (probablemente `.env` con ruta Linux inexistente en Windows, o no definido en CI sin `.env`), mientras que el cliente Prisma de E2E usa `file:<cwd>/db/custom.db`. La comparación de rutas físicas requiere validación en tiempo de ejecución.

**No se afirma** que dos procesos compartan una base de datos solo porque utilicen el mismo nombre de archivo. Tampoco se afirma que utilicen bases diferentes sin evidencia de la resolución efectiva de rutas.

---
## 5. Auditoría de Playwright en Windows

### 5.1 Configuración del servidor web (`playwright.config.ts`)

| Campo | Valor | Archivo:línea |
|-------|-------|---------------|
| `webServer.command` | `'env -u DATABASE_URL bun run dev'` | `playwright.config.ts:33` |
| `webServer.url` | `'http://localhost:3000'` | `playwright.config.ts:34` |
| `webServer.reuseExistingServer` | `!process.env.CI` | `playwright.config.ts:35` |
| `webServer.timeout` | `60 * 1000` | `playwright.config.ts:36` |

### 5.2 Compatibilidad con Windows

**Problema crítico:** El comando `env -u DATABASE_URL` es sintaxis de Unix (coreutils).

| Entorno | ¿Compatible? | Comentario |
|---------|-------------|------------|
| Windows CMD | **NO** | No reconoce `env` como comando nativo |
| Windows PowerShell | **NO** | No tiene `env -u` nativo |
| CI Linux (GitHub Actions) | Sí | `env` es comando nativo de Unix |
| WSL / Git Bash en Windows | Sí | Proporciona entorno Unix-like |

**Conclusión:** `playwright.config.ts` **no es compatible con Windows CMD/PowerShell nativo** sin WSL o un entorno Unix-like. El comando `webServer.command` fallaría al intentar iniciar el servidor Next.js en Windows local.

### 5.3 Carga de variables `.env`

- `playwright.config.ts` no configura `dotenv` explícitamente.
- Next.js carga `.env` automáticamente al iniciar `next dev`.
- `env -u DATABASE_URL` elimina la variable del entorno antes de pasar el control a `bun run dev`.
- Si `DATABASE_URL` está exportado en la shell, se elimina. Si no, Next.js usa el valor de `.env` (si existe).

### 5.4 Base de datos del servidor Next.js vs cliente Prisma de E2E

| Componente | BD utilizada | ¿Coinciden con cliente E2E? |
|------------|-------------|------------------------------|
| Servidor Next.js (via `next dev`) | Valor de `DATABASE_URL` tras `env -u` (probablemente `.env`: ruta Linux inexistente en Windows) | NO DETERMINADO |
| Cliente Prisma de E2E (`coordinator.spec.ts`) | `file:<cwd>/db/custom.db` | NO DETERMINADO |

**Conclusión:** No se puede afirmar que las bases de datos divergen sin evidencia de la resolución efectiva de rutas en tiempo de ejecución. El servidor Next.js usaría el valor de `DATABASE_URL` tras `env -u DATABASE_URL` (probablemente `.env` con ruta Linux inexistente en Windows, o no definido en CI sin `.env`), mientras que el cliente Prisma de E2E usa `file:<cwd>/db/custom.db`. La comparación de rutas físicas requiere validación en tiempo de ejecución.

---
## 6. Estado de seguimiento de secretos

### 6.1 Archivos de entorno

| Archivo | Rastreado por Git | Ignorado por .gitignore | Contiene secretos |
|---------|------------------|------------------------|-------------------|
| `.env` | No | Sí (`.env*`) | Sí (JWT_SECRET, DATABASE_URL, etc.) |
| `.env.example` | Sí | No (`!.env.example`) | No (valores vacíos o placeholders) |

### 6.2 Credenciales en código rastreado

| Archivo | Credencial | Línea | Estado |
|---------|-----------|-------|--------|
| `tests/e2e/coordinator.spec.ts` | `DEMO_EMAIL = 'admin@axiom.mx'` | Línea 10 | Rastreado |
| `tests/e2e/coordinator.spec.ts` | `DEMO_PASSWORD = 'axiom12345'` | Línea 11 | Rastreado |
| `tests/e2e/learning-flow.spec.ts` | `DEMO_EMAIL = 'admin@axiom.mx'` | Línea 10 | Rastreado |
| `tests/e2e/learning-flow.spec.ts` | `DEMO_PASSWORD = 'axiom12345'` | Línea 11 | Rastreado |
| `tests/load/api-load.js` | `DEMO_EMAIL = 'admin@axiom.mx'` | Línea ~20 | Rastreado |
| `tests/load/api-load.js` | `DEMO_PASSWORD = 'axiom12345'` | Línea ~21 | Rastreado |

**Conclusión:** Las credenciales de E2E y carga están en código fuente rastreado por Git. Esto constituye un riesgo de seguridad, pero no se afirma que sean credenciales funcionales sin evidencia de ejecución.

### 6.3 Archivos de estado de autenticación

| Archivo | Rastreado | Ignorado explícitamente |
|---------|-----------|------------------------|
| `tests/e2e/.auth/coordinator-state.json` | No | No |
| `tests/e2e/.auth/demo-state.json` | No | No |

**Conclusión:** Los archivos `.auth/` no están rastreados pero tampoco están explícitamente ignorados en `.gitignore`.

---
## 7. Análisis de transacciones y aislamiento

### 7.1 Distinción de conceptos

| Concepto | Definición | ¿Lo proporciona `$transaction` en `beforeEach`? |
|----------|------------|--------------------------------------------------|
| Atomicidad de limpieza | Todos los `deleteMany` se ejecutan como una unidad | ✅ Sí |
| Rollback de prueba completa | Revertir datos creados durante la prueba | ❌ No |
| Aislamiento entre pruebas | Una prueba no afecta a otra | ❌ No (comparten la misma BD) |
| Aislamiento entre procesos | Procesos no interfieren entre sí | ❌ No |
| Aislamiento entre bases de datos | BDs separadas por tipo de prueba | ❌ No (todas usan `test.db` o `custom.db`) |

### 7.2 Corrección de la recomendación de 00.4F

La propuesta de 00.4F sugería envolver `beforeEach` en transacción para revertir operaciones de la prueba. **Esta recomendación es incorrecta.**

Envolver solo los `deleteMany` en `$transaction` garantiza atomicidad de la **limpieza**, pero no proporciona rollback de la prueba completa ni aislamiento entre pruebas concurrentes. Para rollback completo de cada prueba se necesitaría iniciar una transacción al inicio de cada prueba y hacer rollback en `afterEach`, o usar savepoints de SQLite.

**No se recomienda** envolver únicamente los `deleteMany` en una transacción como solución de aislamiento integral.

### 7.3 Alternativas de aislamiento evaluadas (no implementadas)

| Alternativa | Compatible | Ventajas | Desventajas |
|-------------|-----------|----------|-------------|
| Limpieza transaccional (`$transaction` en `beforeEach`) | Sí | Atomicidad de limpieza, simple | No revierte datos de prueba, no aísla concurrentes |
| Base de datos temporal por ejecución | Sí (requiere cambio en setup.ts) | Aislamiento completo por ejecución | Overhead de crear/destruir BD |
| Base de datos por worker | Sí (Vitest soporta workers) | Aislamiento entre workers | SQLite no soporta escrituras concurrentes bien |
| Fixtures y factories | Sí | Datos de prueba controlados | No resuelve aislamiento de BD |
| Rollback por prueba con cliente transaccional compartido | Parcial | Revierte cambios de cada prueba | Complejo con Prisma, requiere savepoint |
| Separación de procesos para E2E y unitarias | Sí (ya están separados) | No hay interferencia de procesos | No resuelve aislamiento dentro de cada tipo |

---
## 8. Dictámenes por ámbito (ÚNICO DICTAMEN VIGENTE)

| Ámbito | Dictamen | Evidencia | Qué cambiaría la clasificación |
|--------|----------|-----------|-------------------------------|
| **Vitest (unitarias)** | **NO SEGURO** | `setupFiles` se ejecuta 25 veces (una por archivo de prueba). `beforeAll` ejecuta `prisma db push --skip-generate --accept-data-loss` 25 veces. Cada ejecución modifica el esquema de `test.db`. `beforeEach` ejecuta `deleteMany` en ~29 tablas por prueba individual. Riesgo de colisión si `test.db` coincide con la BD de desarrollo. | Ejecutar Vitest y verificar que `test.db` es una BD separada de la de desarrollo y que `db push` no afecta datos de producción/desarrollo. |
| **E2E (Playwright)** | **NO SEGURO en Windows** | `webServer.command: 'env -u DATABASE_URL bun run dev'` no es compatible con Windows CMD/PowerShell. No se puede afirmar divergencia de BD entre servidor y cliente sin validación de rutas en tiempo de ejecución. | Corregir comando para Windows, validar destino de BD. |
| **k6 (carga)** | **NO DETERMINADO** | No se ejecutó. Depende de servidor Next.js en ejecución. Credenciales hardcodeadas. | Ejecutar sintaxis de k6, verificar servidor. |
| **CI** | **NO DETERMINADO** | CI define `DATABASE_URL: file:./db/test.db` para ambos jobs, pero `playwright.config.ts` ejecuta `env -u DATABASE_URL` para el servidor Next.js, eliminando la variable. No se puede determinar si el servidor Next.js y el cliente Prisma de E2E comparten la misma base de datos en CI. | Verificar el destino efectivo de la BD del servidor E2E y su relación con el cliente de pruebas. |
| **Variables de entorno** | **NO SEGURO** | `.env` real tiene `DATABASE_URL` con ruta Linux absoluta inexistente en Windows. `JWT_SECRET` y `CRON_SECRET` en texto plano. | Reemplazar `.env` con valores válidos para Windows, usar variables de entorno de CI. |
| **Secretos** | **NO SEGURO** | Credenciales de E2E y carga hardcodeadas en código rastreado. `.env` no versionado (correcto) pero contiene secretos reales. | Mover credenciales a variables de entorno, no commitear secretos. |

**Justificación del dictamen de Vitest:** No se clasifica como seguro solo porque el nombre de la BD contenga `test.db`. El riesgo de ejecutar `prisma db push --accept-data-loss` 25 veces sobre un destino potencialmente incorrecto no ha sido descartado.

---
## 9. Correcciones recomendadas y orden de implementación (no implementadas en esta iteración)

| Prioridad | Corrección | Archivo(s) | Riesgo si no se hace |
|-----------|-----------|------------|---------------------|
| 1 | Corregir `webServer.command` en `playwright.config.ts` para Windows | `playwright.config.ts:33` | E2E no ejecutable en Windows |
| 2 | Alinear BD de servidor Next.js y cliente Prisma de E2E | `playwright.config.ts`, `tests/e2e/coordinator.spec.ts` | Datos de E2E no visibles para el servidor |
| 3 | Mover credenciales de E2E a variables de entorno | `tests/e2e/coordinator.spec.ts`, `tests/e2e/learning-flow.spec.ts`, `tests/load/api-load.js` | Credenciales expuestas en código rastreado |
| 4 | Envolver `deleteMany` en `$transaction` en `beforeEach` (solo atomicidad de limpieza) | `tests/setup.ts:36-62` | Limpieza parcial si falla un `deleteMany` |
| 5 | Corregir `.env` para Windows (ruta válida) | `.env` | Next.js no puede conectar a BD en Windows |
| 6 | Agregar `tests/e2e/.auth/` a `.gitignore` | `.gitignore` | Archivos de estado de autenticación podrían versionarse accidentalmente |
| 7 | Verificar destino efectivo de BD en CI (no asumir interferencia) | `.github/workflows/ci.yml` | No se puede afirmar interferencia entre jobs sin validar rutas físicas |

---
## 10. Limitaciones

1. Esta es una auditoría estática de solo lectura. No se ejecutaron Vitest, Playwright, k6, Prisma ni Next.js.
2. No se verificó el comportamiento en tiempo de ejecución de `prisma db push` en `beforeAll`.
3. No se verificó si las credenciales hardcodeadas funcionan realmente.
4. No se midió el impacto real de `deleteMany` sin transacción.
5. El `.env` real contiene rutas de Linux que no se pueden validar en este entorno Windows.
6. El comando `env -u DATABASE_URL` no se probó en Windows (se determinó por inspección de sintaxis).
7. No se revisó el historial de Git para secretos comprometidos en commits anteriores (restricción de la iteración).
8. No se puede determinar estáticamente si `@prisma/client` v6.19.3 lee `DATABASE_URL` durante la evaluación del módulo o durante la construcción de la instancia.

---
## 11. Estado final de Git

Verificado antes de finalizar esta iteración:

- Rama actual: `audit/00-baseline-inventory`
- Commit HEAD: `cb23ebc0df809a7f531a9f1107c4c4899f782be7`
- Archivos en staging: ninguno
- Archivos modificados vs HEAD: `bun.lock` (cambios aprobados en 00.3B únicamente)
- Archivos no rastreados: `docs/audits/ITERATION_00_4G_FORENSIC_VERIFICATION.md` (único archivo autorizado para esta iteración)
- `package.json`: sin cambios
- `prisma/schema.prisma`: sin cambios
- `bun.lock`: conserva únicamente los cambios aprobados en 00.3B
- No se ejecutaron pruebas ni comandos de bases de datos
- No se crearon commits ni se realizó push

---
## 12. Clasificación de resultados

### Hechos confirmados (evidencia por archivo y línea)

| # | Hecho | Evidencia |
|---|-------|-----------|
| 1 | `setupFiles` se ejecuta antes de cada archivo de prueba | `vitest.config.ts:10`, documentación Vitest 4 |
| 2 | `fileParallelism: false` está configurado | `vitest.config.ts:13` |
| 3 | 25 archivos de prueba en `tests/unit/` | `vitest.config.ts:9` |
| 4 | `tests/setup.ts` sobrescribe `DATABASE_URL` | `tests/setup.ts:8` |
| 5 | `tests/setup.ts` instancia `PrismaClient` | `tests/setup.ts:14` |
| 6 | `tests/setup.ts` ejecuta `prisma db push` en `beforeAll` | `tests/setup.ts:27` |
| 7 | `tests/setup.ts` hace `deleteMany` en `beforeEach` | `tests/setup.ts:36-62` |
| 8 | `playwright.config.ts` usa `env -u DATABASE_URL` | `playwright.config.ts:33` |
| 9 | `coordinator.spec.ts` usa `custom.db` | `tests/e2e/coordinator.spec.ts` |
| 10 | Credenciales hardcodeadas en E2E | `tests/e2e/coordinator.spec.ts:10-11`, `tests/e2e/learning-flow.spec.ts:10-11` |
| 11 | `.env` no está rastreado por Git | `git ls-files`, `.gitignore` |
| 12 | `tests/e2e/.auth/` no está ignorado explícitamente | `.gitignore` |

### Inferencias (no verificadas en tiempo de ejecución)

| # | Inferencia | Base |
|---|-----------|------|
| 1 | `setupFiles` se ejecuta 25 veces | 25 archivos × 1 ejecución por archivo |
| 2 | `beforeAll` se ejecuta 25 veces | 1 por cada archivo de prueba |
| 3 | `prisma db push` se ejecuta 25 veces | 1 por cada `beforeAll` |
| 4 | `beforeEach` se ejecuta N veces (una por prueba) | 1 por cada prueba individual |
| 5 | `afterAll` se ejecuta 25 veces | 1 por cada archivo de prueba |
| 6 | El servidor Next.js y el cliente Prisma de E2E usan BDs diferentes | `custom.db` vs `test.db` — NO DETERMINADO sin validación de rutas en tiempo de ejecución |

### Incertidumbres (NO DETERMINADO)

| # | Incertidumbre | Razón |
|---|--------------|-------|
| 1 | Número exacto de workers de Vitest | No se ejecutó Vitest (aunque `fileParallelism: false` implica `maxWorkers: 1` según documentación) |
| 3 | Si `@prisma/client` lee `DATABASE_URL` en import o en construcción | No se ejecutó código |
| 5 | Si las credenciales hardcodeadas son funcionales | No se ejecutó código |
| 6 | Si `.env` local existe en runner de GitHub Actions | No se verificó el runner |
| 7 | Si `env -u DATABASE_URL` funciona en Windows CMD | No se ejecutó el comando |

---
## 13. Correcciones pendientes para futuras iteraciones

| # | Corrección pendiente | Ámbito | Justificación |
|---|---------------------|--------|---------------|
| 1 | Corregir `webServer.command` en `playwright.config.ts` para Windows | E2E | `env -u DATABASE_URL` no es nativo de CMD/PowerShell |
| 2 | Verificar destino de BD de servidor Next.js y cliente Prisma de E2E | E2E | No se puede afirmar divergencia sin validar rutas físicas en tiempo de ejecución |
| 3 | Mover credenciales de E2E a variables de entorno | Seguridad | Credenciales hardcodeadas en código rastreado |
| 4 | Envolver `deleteMany` en `$transaction` en `beforeEach` | Vitest | Atomicidad de limpieza, no rollback de prueba |
| 5 | Corregir `.env` para Windows (ruta válida) | Local | Ruta Linux absoluta no resuelve en Windows |
| 6 | Agregar `tests/e2e/.auth/` a `.gitignore` | Git | Archivos de estado de autenticación sin ignorar explícitamente |
| 7 | Separar BDs en CI para unit-tests y e2e-tests | CI | Posible interferencia entre jobs |

---
## 14. Corrección 00.4G-R1 — Ciclo de vida de Vitest y reconciliación (integrada)

### Hallazgo original (00.4G, corregido)

El informe 00.4G afirmaba que `setupFiles` se ejecuta una sola vez por worker y que, debido a `fileParallelism: false`, el `beforeAll` definido en `tests/setup.ts` se ejecuta una sola vez por toda la suite.

### Corrección aplicada

Según la documentación oficial de Vitest 4:

- `setupFiles` se ejecuta antes de **cada archivo de prueba**, incluso cuando los archivos comparten un mismo proceso.
- `fileParallelism: false` implica ejecución secuencial de archivos, no una única ejecución global del setup.
- `beforeAll` y `afterAll` registrados desde el setup se ejecutan por cada suite/archivo correspondiente.
- `beforeEach` se ejecuta por cada prueba individual.

### Evidencia por archivo y línea

| Elemento | Archivo | Línea | Comportamiento corregido |
|----------|---------|-------|-------------------------|
| `setupFiles` | `vitest.config.ts` | 10 | Se ejecuta antes de cada archivo de prueba |
| `fileParallelism` | `vitest.config.ts` | 13 | Ejecución secuencial de archivos |
| `include` | `vitest.config.ts` | 9 | 25 archivos en `tests/unit/` |
| `DATABASE_URL` override | `tests/setup.ts` | 8 | Se ejecuta 25 veces (una por archivo) |
| `PrismaClient` instantiation | `tests/setup.ts` | 14 | Se ejecuta 25 veces (una por archivo) |
| `prisma db push` | `tests/setup.ts` | 27 | Se ejecuta 25 veces (una por `beforeAll`) |
| `deleteMany` | `tests/setup.ts` | 36-62 | Se ejecuta N veces (una por prueba) |
| `prisma` export | `tests/setup.ts` | 64 | Exportado como singleton por módulo |

### Número de ejecuciones esperado

| Operación | Veces | Justificación |
|-----------|-------|---------------|
| `setupFiles` ejecución | 25 | Una por cada uno de los 25 archivos de prueba |
| `beforeAll` registro y ejecución | 25 | Una por cada suite/archivo |
| `prisma db push` | 25 | Una por cada `beforeAll` |
| `beforeEach` | N (una por prueba) | Una por cada prueba individual en cada archivo |
| `afterAll` | 25 | Una por cada suite/archivo |

### Dictamen revisado de Vitest

**NO SEGURO** — mientras no se demuestre el aislamiento de su base de datos y no se elimine el riesgo de ejecutar `prisma db push --accept-data-loss` sobre un destino incorrecto.

### Incertidumbres que requieren validación posterior

1. Si `@prisma/client` v6.19.3 lee `DATABASE_URL` durante la evaluación del módulo o durante la construcción de la instancia.
2. Si las credenciales hardcodeadas son funcionales.
3. Si `.env` local existe en runner de GitHub Actions.
4. Si `env -u DATABASE_URL` funciona en Windows CMD.

---
## Fin del informe

Este documento fue producido exclusivamente como inspección estática de solo lectura durante la Iteración 00.4G-R2. No se ejecutaron pruebas, no se modificó código fuente, no se crearon commits, y no se revelaron secretos.

**Ruta del informe:** `docs/audits/ITERATION_00_4G_FORENSIC_VERIFICATION.md`

---
