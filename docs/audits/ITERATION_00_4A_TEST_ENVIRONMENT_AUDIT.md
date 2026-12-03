# ITERACIÓN 00.4A — Informe de Inspección Previa del Baseline Técnico

## 1. Estado inicial de Git

| Campo | Valor |
|-------|-------|
| Rama | `audit/00-baseline-inventory` |
| Commit | `cb23ebc0df809a7f531a9f1107c4c4899f782be7` |
| `git status --short --untracked-files=all` | ` M bun.lock` + documentos no rastreados (iters 00.2, 00.3A, 00.3B, 00.3C) |
| `git diff HEAD` | Solo `bun.lock` modificado (cambios aprobados en 00.3B) |
| `git diff --cached` | Vacío |
| `node_modules` | Existe, ignorado por Git |

## 2. Archivos inspeccionados

| Archivo | Ruta | Estado |
|---------|------|--------|
| Vitest config | `vitest.config.ts` | Existe |
| Vitest setup | `tests/setup.ts` | Existe |
| Prisma schema | `prisma/schema.prisma` | Existe (41 KB) |
| TypeScript config | `tsconfig.json` | Existe |
| ESLint config | `eslint.config.mjs` | Existe |
| Next.js config | `next.config.ts` | Existe |
| Env example | `.env.example` | Existe (versionado) |
| Env real | `.env` | Existe (ignorado por Git) |
| next-env.d.ts | `next-env.d.ts` | No existe (generado por Next.js) |
| Prisma Client generado | `node_modules/@prisma/client/` | Sí, existe |
| Directorio db/ | `db/` | Existe, pero `test.db` y `custom.db` no existen |
| .gitignore | `.gitignore` | Existe |

No existen `vitest.config.js`, `vite.config.ts`, ni `.eslintrc*`.

## 3. Configuración de Vitest

**Archivo:** `vitest.config.ts`

```ts
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['./tests/setup.ts'],
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/lib/**/*.ts'],
      exclude: ['**/*.d.ts', '**/index.ts'],
    },
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
})
```

### Evaluación del aislamiento de base de datos (tests/setup.ts)

**`tests/setup.ts` hace lo siguiente:**

1. **Sobreescribe `process.env.DATABASE_URL`** a `file:<cwd>/db/test.db` (SQLite local).
2. **Establece `NODE_ENV = 'test'`** y `JWT_SECRET = 'test-jwt-secret-for-vitest-only-32chars'`.
3. **Crea una instancia de `PrismaClient`** y la exporta para uso por los tests.
4. **`beforeAll`:** Ejecuta `prisma db push --skip-generate --accept-data-loss` contra la BD de prueba, luego `prisma.$connect()`.
5. **`afterAll`:** `prisma.$disconnect()`.
6. **`beforeEach`:** Ejecuta `deleteMany({})` en ~20 tablas en orden de restricciones de clave foránea (AgentToolCall → User). Las tablas que no existen se silencian con try/catch.

**Respuestas a las preguntas de la Fase 2:**

| Pregunta | Respuesta | Clasificación |
|----------|-----------|---------------|
| ¿Qué hace `tests/setup.ts`? | Configura variables de entorno, ejecuta `prisma db push` en BD de prueba, limpia tablas antes de cada test | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Cuándo se ejecuta y cuántas veces? | `beforeAll` una vez por suite de Vitest; `beforeEach` antes de cada test | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Ejecuta `prisma db push`, migraciones, seeds o limpieza? | Sí: `prisma db push --skip-generate --accept-data-loss` en `beforeAll`; `deleteMany` en `beforeEach` | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Qué variable de entorno determina la conexión? | `DATABASE_URL`, sobrescrita por setup.ts a `file:db/test.db` | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Se define, reemplaza o hereda la URL durante pruebas? | Se reemplaza completamente por setup.ts; `.env` tiene `DATABASE_URL=file:../db/custom.db` pero setup.ts tiene precedencia | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Existe BD SQLite temporal o persistente? | `db/test.db` se crea en disco al ejecutar; no existe actualmente | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Varios workers pueden escribir simultáneamente? | `fileParallelism: false` impide paralelismo entre archivos de test | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Pueden conectarse accidentalmente a BD real? | setup.ts sobrescribe DATABASE_URL a `db/test.db`; el E2E test usa `db/custom.db` directamente | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Existen mecanismos de rollback, aislamiento o limpieza? | `beforeEach` hace `deleteMany` en todas las tablas; no hay transacciones ni rollback | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Hay pruebas que requieran servicios externos? | Unit tests: no (usan SQLite local). E2E (`coordinator.spec.ts`): intenta login real contra Next.js | CONFIRMADO POR INSPECCIÓN ESTÁTICA |

### Riesgos detectados en Vitest

1. **`prisma db push --skip-generate --accept-data-loss` en `beforeAll`:** Modifica el esquema de la BD de prueba en cada ejecución. Puede causar pérdida de datos si la BD ya existe con datos. Clasificación: **CONFIRMADO POR INSPECCIÓN ESTÁTICA**.
2. **`--accept-data-loss`:** Permite que Prisma elimine tablas/columnas si el esquema ha cambiado. Clasificación: **CONFIRMADO POR INSPECCIÓN ESTÁTICA**.
3. **`beforeEach` con `deleteMany` en ~20 tablas:** Limpieza destructiva sin transacción ni rollback. Si falla a mitad, quedan datos parciales. Clasificación: **CONFIRMADO POR INSPECCIÓN ESTÁTICA**.
4. **Archivo `db/test.db` persistente en disco:** Se crea y modifica durante las pruebas. Está ignorado por Git (`*.db`), pero persiste entre ejecuciones. Clasificación: **CONFIRMADO POR INSPECCIÓN ESTÁTICA**.
5. **E2E test (`coordinator.spec.ts`):** Usa `db/custom.db` directamente, intenta login real con credenciales hardcodeadas (`admin@axiom.mx` / `axiom12345`). Requiere servidor Next.js corriendo. Clasificación: **CONFIRMADO POR INSPECCIÓN ESTÁTICA**.

## 4. Configuración de Prisma

**Archivo:** `prisma/schema.prisma`

| Elemento | Valor |
|----------|-------|
| `prisma` versión | `^6.11.1` (instalado: 6.19.3) |
| `@prisma/client` versión | `^6.11.1` (instalado: 6.19.3) |
| Generador | `prisma-client-js` |
| Directorio de salida | No especificado → por defecto `node_modules/@prisma/client` |
| Proveedor de datos | `sqlite` |
| URL | `env("DATABASE_URL")` |
| Prisma Client generado | Sí (archivos `index.js`, `index.d.ts`, `runtime/`, etc. existen en `node_modules/@prisma/client/`) |

### Respuestas a las preguntas de la Fase 3:

| Pregunta | Respuesta | Clasificación |
|----------|-----------|---------------|
| ¿Versión exacta de prisma y @prisma/client? | 6.19.3 (instalado via bun.lock) | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Tipo de generador configurado? | `prisma-client-js` | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Directorio de salida del cliente? | Por defecto: `node_modules/@prisma/client` | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Está el cliente generado actualmente? | Sí | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿`prisma generate` requiere variables de entorno? | No, solo necesita el schema | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Existen hooks o scripts adicionales? | No hay `preinstall`/`install`/`postinstall`/`prepare` en package.json | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Puede `prisma generate` modificar archivos rastreados? | Escribe en `node_modules/@prisma/client` (ignorado por Git) | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Puede crear archivos nuevos? | Sí, en `node_modules/@prisma/client/` | CONFIRMADO POR INSPECCIÓN ESTÁTICA |

## 5. Evaluación de TypeScript

**Archivo:** `tsconfig.json`

| Configuración | Valor |
|---------------|-------|
| `noEmit` | `true` |
| `strict` | `true` |
| `noImplicitAny` | `false` |
| `skipLibCheck` | `true` |
| `isolatedModules` | `true` |
| `incremental` | `true` |
| Excluye | `node_modules`, `mini-services`, `tests/quarantine`, `tests/unit/_legacy` |
| Incluye | `next-env.d.ts` (no existe), `**/*.ts`, `**/*.tsx`, `.next/types/**` |

### Respuestas a las preguntas de la Fase 4:

| Pregunta | Respuesta | Clasificación |
|----------|-----------|---------------|
| ¿`tsc --noEmit` puede generar archivos? | No, `noEmit: true` | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Tiene efectos secundarios? | No, es de solo lectura | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿ESLint modifica archivos automáticamente? | No, el script es `eslint .` sin `--fix` | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Hay reglas desactivadas? | Sí, muchas (ver eslint.config.mjs) | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Hay exclusiones importantes? | `tests/quarantine`, `tests/unit/_legacy`, `node_modules`, `mini-services` | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿El análisis abarca todo el código relevante? | Incluye `src/`, `tests/unit/` (excepto `_legacy`), excluye `mini-services/` | CONFIRMADO POR INSPECCIÓN ESTÁTICA |

**Nota:** `next-env.d.ts` está en el `include` de tsconfig pero no existe en disco. Es generado automáticamente por Next.js durante el build o dev. `tsc --noEmit` puede fallar si este archivo es requerido pero no existe.

## 6. Evaluación de ESLint

**Archivo:** `eslint.config.mjs`

| Elemento | Valor |
|----------|-------|
| Extends | `eslint-config-next/core-web-vitals`, `eslint-config-next/typescript` |
| Ignores | `node_modules/**`, `.next/**`, `out/**`, `build/**`, `next-env.d.ts`, `examples/**`, `skills` |
| Reglas desactivadas | `@typescript-eslint/no-explicit-any`, `@typescript-eslint/no-unused-vars`, `@typescript-eslint/no-non-null-assertion`, `@typescript-eslint/ban-ts-comment`, `@typescript-eslint/prefer-as-const`, `@typescript-eslint/no-unused-disable-directive`, `react-hooks/exhaustive-deps`, `react-hooks/purity`, `react/no-unescaped-entities`, `react/display-name`, `react/prop-types`, `react-compiler/react-compiler`, `@next/next/no-img-element`, `@next/next/no-html-link-for-pages`, `prefer-const`, `no-unused-vars`, `no-console`, `no-debugger`, `no-empty`, `no-irregular-whitespace`, `no-case-declarations`, `no-fallthrough`, `no-mixed-spaces-and-tabs`, `no-redeclare`, `no-undef`, `no-unreachable`, `no-useless-escape` |
| Script | `eslint .` (sin `--fix`) |

### Respuestas a las preguntas de la Fase 4:

| Pregunta | Respuesta | Clasificación |
|----------|-----------|---------------|
| ¿ESLint modifica archivos automáticamente? | No, sin flag `--fix` | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Hay reglas desactivadas? | Sí, 30+ reglas desactivadas | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Hay exclusiones importantes? | Sí: `node_modules`, `.next`, `out`, `build`, `next-env.d.ts`, `examples`, `skills` | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿El análisis abarca todo el código relevante? | Sí, desde raíz (`.`) con las exclusiones listadas | CONFIRMADO POR INSPECCIÓN ESTÁTICA |

## 7. Evaluación de Next.js Build

**Archivo:** `next.config.ts`

| Configuración | Valor |
|---------------|-------|
| `output` | `"standalone"` |
| `typescript.ignoreBuildErrors` | `false` |
| `reactStrictMode` | `true` |
| `poweredByHeader` | `false` |
| `compress` | `true` |
| `ignoreBuildErrors` / `ignoreDuringBuilds` | No configurados |

### Respuestas a las preguntas de la Fase 5:

| Pregunta | Respuesta | Clasificación |
|----------|-----------|---------------|
| ¿Qué variables de entorno requiere el build? | `DATABASE_URL` (para Prisma en runtime), `JWT_SECRET`, `OPENROUTER_API_KEY` (opcional), `HF_TOKEN` (opcional), `QDRANT_URL` (opcional), `MERCADO_PAGO_ACCESS_TOKEN` (opcional), `MP_WEBHOOK_SECRET` (opcional), `NEXT_PUBLIC_APP_URL`, `ALLOWED_ORIGINS`, `TTS_SERVICE_URL` | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿El build intenta conectarse a BD? | No directamente durante el build, pero las rutas de API y páginas pueden consultar BD durante prerenderizado | PROBABLE |
| ¿Ejecuta llamadas HTTP externas? | No durante el build en sí; las llamadas a LLM/OpenRouter ocurren en runtime | PROBABLE |
| ¿Genera archivos o modifica código fuente? | Genera `.next/` y posiblemente `next-env.d.ts`; no modifica código fuente | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Utiliza `ignoreBuildErrors` o equivalente? | `typescript.ignoreBuildErrors: false` (errores de TS detienen el build) | CONFIRMADO POR INSPECCIÓN ESTÁTICA |
| ¿Diferencias entre dev y producción? | `output: "standalone"` es para producción; `reactStrictMode` solo afecta dev | CONFIRMADO POR INSPECCIÓN ESTÁTICA |

**Nota:** `next-env.d.ts` no existe en disco. Es generado por Next.js durante el build. `tsc --noEmit` puede fallar si este archivo es requerido por tsconfig pero no existe.

## 8. Variables de entorno necesarias (sin revelar valores)

| Variable | Propósito | ¿Requerida para pruebas? | ¿Requerida para build? |
|----------|-----------|--------------------------|------------------------|
| `DATABASE_URL` | Conexión a base de datos | Sí (setup.ts la sobrescribe a `db/test.db`) | Sí (para Prisma Client en runtime) |
| `JWT_SECRET` | Firma de tokens JWT | Sí (setup.ts usa valor de prueba) | Sí (en producción) |
| `OPENROUTER_API_KEY` | Proveedor de inferencia LLM | No (fallback a proxy de desarrollo) | No (opcional) |
| `HF_TOKEN` | Embeddings de HuggingFace | No (sustituto local determinista) | No (opcional) |
| `QDRANT_URL` | Almacén vectorial | No (almacén en memoria por defecto) | No (opcional) |
| `MERCADO_PAGO_ACCESS_TOKEN` | Pagos Mercado Pago | No | No (opcional) |
| `MP_WEBHOOK_SECRET` | Verificación de webhooks | No | No (opcional) |
| `NEXT_PUBLIC_APP_URL` | URL de la aplicación | No | Sí (usado en build) |
| `ALLOWED_ORIGINS` | Orígenes WebSocket autorizados | No | No (opcional) |
| `TTS_SERVICE_URL` | Servicio de texto a voz | No | No (opcional) |
| `CRON_SECRET` | Secret para tareas cron | No | No (opcional) |
| `DEFAULT_MODEL` / `FALLBACK_MODEL` | Modelos LLM por defecto | No | No (opcional) |
| `ENABLE_DEV_BILLING` | Modo de pruebas de facturación | No | No (opcional) |
| `MP_WEBHOOK_SECRET_PREVIOUS` | Clave anterior de webhook (rotación) | No | No (opcional) |
| `PUBLIC_URL` | URLs de retorno Mercado Pago | No | No (opcional) |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Observabilidad | No | No (opcional) |

## 9. Riesgos detectados

| # | Riesgo | Clasificación | Descripción |
|---|--------|---------------|-------------|
| R1 | `prisma db push --accept-data-loss` en `tests/setup.ts` | CONFIRMADO POR INSPECCIÓN ESTÁTICA | Modifica esquema de BD de prueba y puede causar pérdida de datos |
| R2 | `beforeEach` con `deleteMany` en ~20 tablas | CONFIRMADO POR INSPECCIÓN ESTÁTICA | Limpieza destructiva sin transacción ni rollback |
| R3 | Archivo `db/test.db` persistente en disco | CONFIRMADO POR INSPECCIÓN ESTÁTICA | Se crea y modifica durante pruebas; persiste entre ejecuciones |
| R4 | E2E test con login real y credenciales hardcodeadas | CONFIRMADO POR INSPECCIÓN ESTÁTICA | `coordinator.spec.ts` intenta autenticación real contra servidor Next.js |
| R5 | `next-env.d.ts` no existe | CONFIRMADO POR INSPECCIÓN ESTÁTICA | Referenciado en tsconfig pero no generado; `tsc --noEmit` puede fallar |
| R6 | Prisma Client ya generado en `node_modules` | CONFIRMADO POR INSPECCIÓN ESTÁTICA | `prisma generate` sobrescribiría archivos en `node_modules/@prisma/client` (ignorados por Git) |
| R7 | `.env` existe con `DATABASE_URL=file:../db/custom.db` | CONFIRMADO POR INSPECCIÓN ESTÁTICA | setup.ts lo sobrescribe, pero si setup.ts falla, se usaría `custom.db` |
| R8 | `tests/unit/_legacy` excluido de tsconfig y ESLint | CONFIRMADO POR INSPECCIÓN ESTÁTICA | Código legacy no analizado; puede contener problemas no detectados |

## 10. Comandos que podrían ejecutarse de forma segura

| Comando | Clasificación | Justificación |
|---------|---------------|---------------|
| `bun run tsc --noEmit` | REQUIERE PRUEBA CONTROLADA | No genera archivos, pero puede fallar por `next-env.d.ts` ausente |
| `bun run eslint .` | CONFIRMADO POR INSPECCIÓN ESTÁTICA | Solo lectura, sin `--fix`, no modifica archivos |
| `bun install --frozen-lockfile --dry-run` | CONFIRMADO POR EJECUCIÓN | Ya validado en 00.3C |
| `prisma generate` | REQUIERE PRUEBA CONTROLADA | Escribe en `node_modules/@prisma/client` (ignorado por Git, pero modifica archivos generados) |

## 11. Comandos que requieren aislamiento adicional

| Comando | Riesgo | Medida de aislamiento requerida |
|---------|--------|--------------------------------|
| `bun run vitest run` | Ejecuta `prisma db push --accept-data-loss` y `deleteMany` en `db/test.db` | Verificar que `db/test.db` no contiene datos importantes; aceptar que se creará/modificará en disco |
| `bun run db:generate` | Ejecuta `prisma generate` | Escribe en `node_modules/@prisma/client` (ignorado por Git) |
| `bun run build` | Ejecuta `next build` | Puede requerir variables de entorno; genera `.next/` y `next-env.d.ts` |
| `bun run test:e2e` | Intenta login real contra servidor Next.js | Requiere servidor corriendo; usa `db/custom.db` |

## 12. Recomendación de orden para reproducir el baseline

1. **`bun run eslint .`** — Solo lectura, sin riesgos. Ejecutar primero.
2. **`bun run tsc --noEmit`** — Solo lectura, pero verificar si `next-env.d.ts` ausente causa fallo. Si falla, documentar como limitación conocida.
3. **`prisma generate`** — Genera Prisma Client en `node_modules` (ignorado por Git). Requerido antes de Vitest.
4. **`bun run vitest run`** — Ejecuta pruebas unitarias con BD de prueba aislada (`db/test.db`). Aceptar que se creará/modificará archivo en disco.
5. **`bun run build`** — Compilación de producción. Requiere variables de entorno; puede fallar si faltan secretos.

**No ejecutar `test:e2e` ni `test:load`** en esta iteración: requieren servidor Next.js corriendo y servicios externos.

## 13. Confirmación de restricciones

Se confirma que no se ejecutó:
- Ninguna prueba (Vitest, Playwright, k6)
- `prisma generate`, `prisma db push`, `prisma migrate`
- `next build`
- Comandos de base de datos destructivos

Se confirma que no se modificó:
- Código fuente de `src/`
- `prisma/schema.prisma`
- `package.json`
- `bun.lock`
- Configuraciones funcionales
- Variables de entorno

No se crearon commits ni se realizó push. No se cambió de rama.