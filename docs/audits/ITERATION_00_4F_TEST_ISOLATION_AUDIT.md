# ITERACIÓN 00.4F — Auditoría de aislamiento y seguridad de Vitest

## 1. Configuración de ejecución

| Campo | Valor |
|-------|-------|
| Repositorio | `C:\Users\david\Downloads\Axiom repo v1` |
| Rama | `audit/00-baseline-inventory` |
| Commit | `cb23ebc0df809a7f531a9f1107c4c4899f782be7` |
| Sistema operativo | Windows |
| Terminal | CMD / PowerShell |
| Node.js | v24.14.1 |
| Bun | v1.3.13 |
| Modelo asignado | Nemotron 120B |
| Tipo de auditoría | Estática, de lectura, sin ejecución de pruebas |

## 2. Objetivo

Auditar estáticamente el aislamiento y la seguridad del entorno de pruebas Vitest, sin ejecutar Vitest, Prisma, Next.js ni ningún comando que modifique bases de datos. Determinar:

1. Matriz de destinos de bases de datos por tipo de prueba.
2. Inventario de operaciones destructivas.
3. Evaluación de aislamiento entre pruebas unitarias, E2E y carga.
4. Auditoría de seguridad de las pruebas (credenciales, secretos, webhooks).
5. Dictamen de seguridad y propuesta de corrección.

## 3. Estado inicial de Git (verificado)

- Rama: `audit/00-baseline-inventory` (coincide).
- Commit HEAD: `cb23ebc0df809a7f531a9f1107c4c4899f782be7` (coincide).
- `git status --short --untracked-files=all`: sin cambios rastreados ni no rastreados relevantes.
- `git diff HEAD`: sin diferencias en archivos funcionales.
- `git diff --cached`: sin archivos en staging.
- `package.json`: sin cambios.
- `bun.lock`: conserva exclusivamente los cambios aprobados en 00.3B.
- `prisma/schema.prisma`: sin cambios.

## 4. Inventario de archivos de prueba

| Tipo | Ruta | Cantidad | Framework |
|------|------|----------|-----------|
| Unitarias | `tests/unit/*.test.ts` | 25 | Vitest |
| Cuarentena (legacy) | `tests/quarantine/*.test.ts.archivado` | 2 | Vitest (excluida de tsconfig) |
| E2E | `tests/e2e/*.spec.ts` | 2 | Playwright |
| Carga | `tests/load/api-load.js` | 1 | k6 |
| Setup Vitest | `tests/setup.ts` | 1 | Vitest |

## 5. Matriz de destinos de bases de datos

### 5.1 Pruebas unitarias (Vitest)

**Archivo:** `tests/setup.ts`

| Aspecto | Valor observado |
|---------|-----------------|
| `DATABASE_URL` | Sobrescrito a `file:${path.resolve('db', 'test.db')}` en `beforeAll` |
| Operación `beforeAll` | `prisma db push --skip-generate --accept-data-loss` sobre `db/test.db` |
| Operación `beforeEach` | `deleteMany` en ~24 tablas |
| Operación `afterAll` | `prisma.\$disconnect()` |
| Cliente Prisma | Singleton exportado desde `tests/setup.ts`, usado por todas las pruebas unitarias |
| Archivo de BD | `db/test.db` (relativo al CWD del proceso Vitest) |

**Observación:** `tests/setup.ts` ejecuta `prisma db push` en `beforeAll` (una vez por suite de Vitest). Esto sincroniza el esquema con SQLite y puede afectar la BD de desarrollo si `DATABASE_URL` no se resuelve correctamente al archivo de prueba.

### 5.2 Pruebas E2E (Playwright)

**Archivo:** `tests/e2e/coordinator.spec.ts`

| Aspecto | Valor observado |
|---------|-----------------|
| `DATABASE_URL` | No se lee de `.env`; se construye explícitamente con `path.resolve('db', 'custom.db')` |
| Cliente Prisma | `new PrismaClient({ datasources: { db: { url: `file:${path.resolve('db', 'custom.db')}` } })` |
| Archivo de BD | `db/custom.db` (relativo al CWD del proceso Playwright) |
| Autenticación | Login hardcodeado: `admin@axiom.mx` / `axiom12345` |
| Sesión | `storageState` reutilizable en `tests/e2e/.auth/coordinator-state.json` |
| Operaciones BD | `findUnique`, `create`, `update`, `delete`, `deleteMany` sobre usuarios, suscripciones, pagos, emailLog, auditLog |

**Archivo:** `tests/e2e/learning-flow.spec.ts`

| Aspecto | Valor observado |
|---------|-----------------|
| Archivo de BD | `db/custom.db` (mismo que coordinator.spec.ts) |
| Autenticación | Reutiliza `storageState` de coordinator |

**Observación:** E2E y Vitest usan archivos de BD diferentes (`custom.db` vs `test.db`) pero ambos son relativos al CWD. Si ambos procesos se ejecutan desde el mismo directorio, operan sobre archivos distintos, lo que proporciona aislamiento físico de archivos. Sin embargo, el `.env` real apunta a una ruta absoluta de Linux (`/home/z/my-project/axiom-v7-extracted/db/custom.db`) que no existe en Windows, lo que puede causar que el servidor Next.js (si se ejecuta) use una BD diferente a la de las pruebas.

### 5.3 Pruebas de carga (k6)

**Archivo:** `tests/load/api-load.js`

| Aspecto | Valor observado |
|---------|-----------------|
| `BASE_URL` | Variable de entorno, sin valor por defecto visible |
| Autenticación | Login con credenciales demo |
| Operaciones | Llamadas a API incluyendo endpoints de LLM |
| BD | No accede directamente a SQLite; usa la API HTTP del servidor Next.js |

**Observación:** La prueba de carga depende de que el servidor Next.js esté ejecutándose y accesible. No hay aislamiento de BD explícito; opera sobre la BD que el servidor esté usando.

## 6. Inventario de operaciones destructivas

### 6.1 En `tests/setup.ts` (Vitest)

| Operación | Contexto | Riesgo |
|-----------|----------|--------|
| `prisma db push --skip-generate --accept-data-loss` | `beforeAll` (una vez por suite) | Sincroniza esquema con SQLite; `--accept-data-loss` permite pérdida de datos |
| `deleteMany` | `beforeEach` (antes de cada prueba) | Limpia ~24 tablas entre pruebas |
| `prisma.\$disconnect()` | `afterAll` | Desconecta el cliente |

### 6.2 En `tests/e2e/coordinator.spec.ts` (Playwright)

| Operación | Contexto | Riesgo |
|-----------|----------|--------|
| `deleteMany` | Antes/después de cada escenario de usuario | Limpia suscripciones, pagos, emailLog, auditLog por usuario |
| `delete` | En escenarios específicos | Elimina suscripciones individuales |
| `create` / `update` | En escenarios de usuario | Crea y modifica datos de suscripción, pago, email |

### 6.3 En `tests/unit/` (Vitest)

| Operación | Archivos afectados | Riesgo |
|-----------|-------------------|--------|
| `prisma.user.create` | billing, coordinator, dunning, email-retry, events, issued-docs, memory, preapproval, rbac, real-payment-webhook, reconcile-repair, reconcile, renewal-cycle, renewal-email, renewal-webhook | Crea usuarios en cada prueba |
| `prisma.subscription.create` / `update` / `updateMany` | billing, dunning, renewal-cycle, renewal-webhook | Modifica suscripciones |
| `prisma.payment.create` | dunning, real-payment-webhook, reconcile-repair, renewal-cycle, renewal-webhook | Crea pagos |
| `prisma.emailLog.create` | email-retry, renewal-cycle, renewal-email, renewal-webhook | Crea logs de email |
| `prisma.deleteMany` / `prisma.delete` | reconcile-repair | Limpia datos al final de algunas pruebas |

### 6.4 En scripts de seed

| Script | Operación | Riesgo |
|--------|-----------|--------|
| `scripts/seed.ts` | Seed completo (planes, roles, contenidos, usuario demo) | Inserta datos demo en BD |
| `scripts/seed_r14.ts`, `seed_r15.ts`, `seed_r25.ts` | Seeds por ronda | Inserta datos específicos por ronda |

**Observación:** El CI ejecuta `bun run scripts/seed.ts` (ver `.github/workflows/ci.yml`). Esto inserta datos demo en la BD de CI.

## 7. Evaluación de aislamiento

### 7.1 Aislamiento entre pruebas unitarias

- **fileParallelism: false** en `vitest.config.ts`: las pruebas dentro de un archivo no se ejecutan en paralelo.
- **beforeEach con deleteMany:** Cada prueba comienza con tablas limpias (~24 tablas). Esto proporciona aislamiento lógico entre pruebas dentro del mismo archivo.
- **Sin transacción:** `deleteMany` no está envuelto en transacción. Si una prueba falla a mitad, pueden quedar datos residuales.
- **Singleton Prisma:** Todas las pruebas comparten la misma instancia de `PrismaClient`. Esto es eficiente pero significa que cualquier estado de conexión se comparte.

**Conclusión:** El aislamiento entre pruebas unitarias es **aceptable pero no óptimo**. Falta envoltura en transacción para `beforeEach`.

### 7.2 Aislamiento entre Vitest y E2E

- **Archivos de BD diferentes:** `test.db` (Vitest) vs `custom.db` (E2E). Aislamiento físico de archivos.
- **Ambos relativos al CWD:** Si se ejecutan desde directorios diferentes, apuntan a archivos diferentes. Si desde el mismo, son archivos distintos.
- **Sin coordinación:** No hay mecanismo que impida que Vitest y E2E se ejecuten simultáneamente sobre el mismo archivo si los CWD coinciden y los nombres de archivo se unifican.

**Conclusión:** El aislamiento entre Vitest y E2E es **parcial** (depende de nombres de archivo diferentes y CWD).

### 7.3 Aislamiento entre pruebas de carga y el resto

- **k6 opera sobre HTTP:** No accede directamente a SQLite. Depende del servidor Next.js.
- **Sin aislamiento de BD:** La prueba de carga opera sobre la BD que el servidor esté usando en ese momento.
- **Credenciales demo:** Usa login con credenciales demo, lo que puede interferir con datos de otras pruebas si comparten BD.

**Conclusión:** El aislamiento de pruebas de carga es **insuficiente**. No hay separación de BD ni de datos.

### 7.4 Aislamiento de entorno (`.env`)

- **`.env` real existe** con `DATABASE_URL=file:/home/z/my-project/axiom-v7-extracted/db/custom.db` — ruta absoluta de Linux que no existe en Windows.
- **`vitest.config.ts`** no configura `dotenv` explícitamente; Vitest carga `.env` por defecto si existe.
- **`tests/setup.ts`** sobrescribe `DATABASE_URL` a `file:${path.resolve('db', 'test.db')}`, anulando el `.env` para Vitest.
- **`playwright.config.ts`** usa `env -u DATABASE_URL` para el servidor web, eliminando `DATABASE_URL` del entorno del servidor. El servidor Next.js usaría entonces su propio `.env` o valor por defecto.

**Conclusión:** El `.env` real apunta a una ruta inexistente en Windows. Esto es un riesgo de configuración cruzada entre entornos.

## 8. Auditoría de seguridad de las pruebas

### 8.1 Credenciales hardcodeadas

| Archivo | Credencial | Riesgo |
|---------|------------|--------|
| `tests/e2e/coordinator.spec.ts` | `admin@axiom.mx` / `axiom12345` | Credenciales de admin en código fuente |
| `tests/load/api-load.js` | Credenciales demo | Credenciales en prueba de carga |
| `.env` | `JWT_SECRET=axiom-dev-jwt-secret-0123456789abcdef0123456789abcdef` | Secreto JWT en texto plano |
| `.env` | `CRON_SECRET=dev-cron-secret-axiom` | Secreto de cron en texto plano |

**Conclusión:** Existen credenciales y secretos hardcodeados en archivos de prueba y `.env`. Esto es aceptable para desarrollo local pero no para CI/CD sin variables de entorno seguras.

### 8.2 Webhooks y firmas

| Archivo | Aspecto | Observación |
|---------|---------|-------------|
| `tests/unit/mp-signature.test.ts` | Verificación de firma Mercado Pago | Usa `crypto.createHmac('sha256', ...)` — implementación correcta estáticamente |
| `tests/unit/mp-signature-http.test.ts` | Verificación HTTP | Similar a lo anterior |
| `tests/unit/renewal-webhook.test.ts` | Webhook de renovación | Prueba lógica de webhook sin servidor real |
| `tests/unit/real-payment-webhook.test.ts` | Webhook de pago real | Prueba con datos simulados |

**Conclusión:** Las pruebas de firma de webhook están implementadas estáticamente pero no se ejecutaron en esta iteración (auditoría de solo lectura).

### 8.3 Exposición de datos sensibles

- Las pruebas crean usuarios con `passwordHash` (no contraseñas en texto plano en las pruebas unitarias).
- E2E usa credenciales de admin reales/demo para login.
- Los logs de email (`emailLog`) contienen destinatarios y contenido.

## 9. Dictamen de seguridad

### 9.1 Hallazgos confirmados por inspección estática

1. **`tests/setup.ts` ejecuta `prisma db push --skip-generate --accept-data-loss` en `beforeAll`.** Esto modifica el esquema de SQLite y puede afectar la BD de desarrollo si `DATABASE_URL` no apunta al archivo de prueba correcto. **Riesgo: Medio.**

2. **`.env` real contiene `DATABASE_URL` con ruta absoluta de Linux** (`/home/z/my-project/axiom-v7-extracted/db/custom.db`) que no existe en Windows. Si el servidor Next.js se ejecuta en Windows sin sobrescribir esta variable, apuntará a una ruta inexistente. **Riesgo: Medio.**

3. **Credenciales de admin hardcodeadas** en `tests/e2e/coordinator.spec.ts` (`admin@axiom.mx` / `axiom12345`). **Riesgo: Bajo (solo entorno de desarrollo).**

4. **Secretos JWT y CRON en `.env` en texto plano.** **Riesgo: Bajo (solo entorno de desarrollo).**

5. **`beforeEach` usa `deleteMany` sin transacción.** Si una prueba falla a mitad, pueden quedar datos residuales. **Riesgo: Bajo.**

6. **Pruebas de carga (k6) sin aislamiento de BD.** Operan sobre la BD del servidor Next.js en ejecución. **Riesgo: Medio.**

### 9.2 Hallazgos NO determinados (requieren ejecución)

- Si `prisma db push` en `beforeAll` afecta realmente la BD de desarrollo en este entorno Windows.
- Si las pruebas unitarias pasan o fallan.
- Si E2E puede autenticarse con las credenciales hardcodeadas.
- Si la prueba de carga k6 se ejecuta correctamente.

## 10. Propuesta de corrección (para siguiente iteración)

### 10.1 Aislamiento de BD de pruebas unitarias

1. **Envolver `beforeEach` en transacción:** Usar `prisma.\$transaction()` para las operaciones de `deleteMany` para garantizar atomicidad.
2. **Usar nombre de archivo de BD único por suite:** Por ejemplo, `test-${process.pid}.db` o `test-${Date.now()}.db` para evitar colisiones si se ejecutan múltiples suites.
3. **Validar `DATABASE_URL` antes de `db push`:** Verificar que la URL apunte a un archivo dentro del directorio del proyecto, no a una ruta absoluta externa.

### 10.2 Aislamiento entre Vitest y E2E

1. **Documentar que Vitest y E2E no deben ejecutarse simultáneamente** desde el mismo CWD sin verificar los archivos de BD.
2. **Considerar usar variables de entorno distintas** para cada tipo de prueba (por ejemplo, `TEST_DATABASE_URL` para Vitest, `E2E_DATABASE_URL` para Playwright).

### 10.3 Seguridad

1. **Mover credenciales de E2E a variables de entorno:** `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD` en lugar de hardcodear.
2. **No commitear `.env` con secretos reales:** Asegurar que `.env` esté en `.gitignore` y usar `.env.example` con valores placeholder.
3. **Usar secretos de CI/CD para JWT_SECRET y CRON_SECRET** en entornos de integración.

### 10.4 Pruebas de carga

1. **Separar BD para pruebas de carga:** Configurar el servidor Next.js para pruebas de carga con una BD dedicada.
2. **No usar credenciales de admin en pruebas de carga:** Crear usuarios de prueba dedicados con permisos limitados.

## 11. Limitaciones

- Esta es una auditoría estática de solo lectura. No se ejecutaron Vitest, Playwright, k6, Prisma ni Next.js.
- No se verificó el comportamiento en tiempo de ejecución de `prisma db push` en `beforeAll`.
- No se verificó si las credenciales hardcodeadas funcionan realmente.
- No se midió el impacto real de `deleteMany` sin transacción.
- El `.env` real contiene rutas de Linux que no se pueden validar en este entorno Windows.

## 12. Estado final de Git

- Rama: `audit/00-baseline-inventory` (sin cambios).
- Commit: `cb23ebc0df809a7f531a9f1107c4c4899f782be7` (sin cambios).
- `git status --short --untracked-files=all`: sin cambios no autorizados.
- `git diff HEAD`: sin diferencias en archivos funcionales.
- `git diff --cached`: sin archivos en staging.
- `package.json`: sin cambios.
- `bun.lock`: conserva exclusivamente los cambios aprobados en 00.3B.
- `prisma/schema.prisma`: sin cambios.
- Archivo creado: `docs/audits/ITERATION_00_4F_TEST_ISOLATION_AUDIT.md` (informe de auditoría, no código funcional).

## 13. Clasificación de resultados

| Hallazgo | Clasificación | Base |
|----------|--------------|------|
| `tests/setup.ts` ejecuta `prisma db push` en `beforeAll` | CONFIRMADO POR INSPECCIÓN ESTÁTICA | Código fuente leído |
| `beforeEach` usa `deleteMany` sin transacción | CONFIRMADO POR INSPECCIÓN ESTÁTICA | Código fuente leído |
| `.env` con `DATABASE_URL` ruta Linux absoluta | CONFIRMADO POR INSPECCIÓN ESTÁTICA | Archivo `.env` leído |
| Credenciales admin hardcodeadas en E2E | CONFIRMADO POR INSPECCIÓN ESTÁTICA | `coordinator.spec.ts` leído |
| Secretos JWT/CRON en `.env` | CONFIRMADO POR INSPECCIÓN ESTÁTICA | Archivo `.env` leído |
| E2E y Vitest usan BD diferentes (`custom.db` vs `test.db`) | CONFIRMADO POR INSPECCIÓN ESTÁTICA | Código fuente leído |
| Pruebas de carga sin aislamiento de BD | CONFIRMADO POR INSPECCIÓN ESTÁTICA | `api-load.js` leído |
| `fileParallelism: false` en Vitest | CONFIRMADO POR INSPECCIÓN ESTÁTICA | `vitest.config.ts` leído |
| Impacto real de `db push` en BD de desarrollo | NO DETERMINADO | Requiere ejecución |
| Éxito/fallo de pruebas unitarias | NO DETERMINADO | Requiere ejecución |
| Éxito/fallo de E2E | NO DETERMINADO | Requiere ejecución |

## 14. Recomendaciones para la siguiente iteración

1. Ejecutar Vitest en modo aislado (solo unitarias) para verificar que `tests/setup.ts` no afecta la BD de desarrollo.
2. Ejecutar E2E por separado para verificar aislamiento con Vitest.
3. Implementar envoltura en transacción para `beforeEach` en `tests/setup.ts`.
4. Mover credenciales de E2E a variables de entorno.
5. Asegurar que `.env` no se commitee con secretos reales.
6. Documentar procedimiento para ejecutar pruebas de carga con BD dedicada.

---

**Fin del informe. Esperando autorización para la siguiente iteración.**