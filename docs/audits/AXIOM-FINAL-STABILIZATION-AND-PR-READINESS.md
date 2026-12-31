# Auditoría final de estabilización y preparación para PR

Actualización del 24 de diciembre de 2026 para la rama
`0.2-avances-piloto_Antonio`. Resume el estado actual de los pendientes 1–13,
el inventario del cambio y las validaciones ejecutadas para preparar un PR a
`main`. El objetivo es revisión y aprobación; no implica merge ni despliegue.

## 1. Estado y alcance

- La rama se sincronizó por fast-forward con
  `origin/0.2-avances-piloto_Antonio` (`3fd4be3`); `origin/main` no se integró.
- El cambio cubre los pendientes 1–13 acordados: outbox, migraciones SQLite y
  PostgreSQL, liberación institucional, validación de respuestas de Mercado
  Pago, registros y pruebas.
- El respaldo previo al fast-forward se conserva fuera del repositorio en
  `C:\Users\MFcherr\Desktop\Inicio\axiom-pr-backup-20261224-0300`. Incluye los
  cambios locales previos al merge excepto `bun.lock` y archivos de entorno;
  22 archivos tienen hashes SHA-256 verificados.
- `bun.lock` permanece modificado localmente y está excluido del PR. No se leyó
  `.env`; las validaciones se ejecutaron desde una copia aislada sin ese archivo
  y con bases desechables.
- Las pruebas y demás validaciones descritas abajo se ejecutaron antes de esta
  actualización de documentación. No se cambió código después de esas
  validaciones.

## 2. Estado de los pendientes 1–13

| # | Estado actual | Evidencia |
|---|---|---|
| 1 | Reclamos outbox con token único y actualización condicional. | `src/lib/billing/outbox.ts`; pruebas de dos workers en `tests/integration/outbox-postgres.test.ts`. |
| 2 | Escrituras posteriores exigen ID y token; las recuperaciones comparan el `claimedAt` observado y asignan token nuevo. | `src/lib/billing/outbox.ts`; pruebas de worker antiguo y recuperaciones simultáneas en `tests/integration/outbox-postgres.test.ts`. |
| 3 | Liberación institucional transaccional, auditoría estricta y reactivación encolada sin llamada remota dentro de la transacción. Cada failpoint usa un marcador único comprobado por SQLite y PostgreSQL. | `src/lib/memberships.ts`, `tests/membership-release-failpoint.ts`, `tests/unit/memberships-fases-5-7.test.ts`, `tests/integration/memberships-postgres.test.ts`. |
| 4 | Cada migración y su registro se aplican en una transacción con advisory lock y la misma conexión. | `scripts/pg-migrate-core.ts`; pruebas de rollback y concurrencia en `tests/integration/pg-migrate-postgres.test.ts`. |
| 5 | Checksums SHA-256 normalizan CRLF a LF; cambios y filas antiguas sin baseline explícito fallan. | `scripts/pg-migrate-core.ts`; pruebas de checksum y baseline en `tests/integration/pg-migrate-postgres.test.ts`. |
| 6 | El cliente de despliegue PostgreSQL está separado del cliente de pruebas. | `scripts/pg-deploy-client.ts`, `scripts/postgres-client-paths.ts`; `tests/unit/postgres-client-separation.test.ts`. |
| 7 | Un HTTP 2xx solo cuenta como éxito si el estado remoto es exactamente `paused` o `authorized`, según la acción. | `src/lib/billing/suspension-remota.ts`, `src/lib/billing/outbox.ts`; pruebas en `tests/unit/suspension-remota-mp.test.ts` y `tests/unit/outbox-remoto.test.ts`. |
| 8 | Logs y outbox no guardan cuerpos completos ni errores arbitrarios de Mercado Pago. Se conservan identificadores de conciliación documentados en la sección 4. | `src/lib/billing/index.ts`, `src/lib/billing/reconcile.ts`, `src/lib/billing/outbox.ts`; `tests/unit/billing-provider-persistence.test.ts`, `tests/unit/reconcile-repair.test.ts` y `tests/unit/outbox-remoto.test.ts`. |
| 9 | El calendario `[1, 5, 20, 60]` suma 86 minutos. | `src/lib/billing/outbox.ts`; prueba en `tests/unit/outbox-remoto.test.ts`. |
| 10 | El SQL de migración actual funciona con el parser simple, pero `splitSentencias()` no soporta SQL complejo. | `scripts/pg-migrate-core.ts`; las migraciones PostgreSQL actuales se aplicaron en una base desechable. La limitación se conserva explícitamente. |
| 11 | La conversión de rutas Windows usa `pathToFileURL()` y codifica espacios y `#`. | `scripts/aplicar-restricciones-parciales.ts`, `scripts/ruta-importable.ts`; `tests/unit/ruta-importable.test.ts`. |
| 12 | La auditoría `enrollment.approved` incluye `proFrozen: true` al congelar Pro durante la aprobación. | `src/lib/licenses.ts`; prueba en `tests/unit/memberships-fases-5-7.test.ts`. |
| 13 | La creación de preferencia/preaprobación separa fallos de Mercado Pago y de persistencia local; los IDs externos disponibles quedan en logs para conciliación. | `src/lib/billing/index.ts`; pruebas en `tests/unit/billing-provider-persistence.test.ts` y `tests/unit/real-payment-webhook.test.ts`. |

`releaseInstitutionMembership()` no tiene llamadores de producción en el código
revisado; sus pruebas ejercitan el contrato y la atomicidad.

## 3. Validaciones

Todas se ejecutaron desde una copia sin `.env`, con variables de prueba y datos
temporales. Las bases PostgreSQL de integración y de la comprobación CLI fueron
desechables. No se modificaron bases persistentes.

| Validación | Resultado |
|---|---|
| `bun run test:unit` | 49 archivos; 511/511 pruebas aprobadas. |
| `bun run test:integration` | 4 archivos; 44/44 pruebas aprobadas sobre PostgreSQL desechable. |
| `bun run typecheck` | Correcto. |
| `bun run lint` | 0 errores; 1 warning preexistente sobre fuentes en `src/app/layout.tsx`. |
| `bun x prisma validate` | Esquema válido; aviso de obsolescencia de `package.json#prisma` para Prisma 7. |
| `bun run build` | Correcto. |
| `bun run test:e2e` | 18/18 pruebas aprobadas. Chromium se instaló dentro de la copia temporal. |
| `git diff --check` | Limpio en la copia aislada. |
| Cliente y migrador de despliegue PostgreSQL | Generación correcta; `pg-migrate.ts` aplicó las dos migraciones en un contenedor temporal. |

Las unitarias incluyen los cinco failpoints de liberación y comprueban que cada
fallo tiene el marcador específico del punto inyectado; la integración
PostgreSQL repite esas garantías. Las pruebas remotas de Mercado Pago simulan
`fetch`: no hacen llamadas al sandbox ni al servicio real.

## 4. Registros e identificadores de conciliación

Los identificadores no se eliminaron: permiten correlacionar el registro local
con eventos, respuestas asíncronas y recursos del proveedor.

| Identificador conservado | Propósito |
|---|---|
| `payment_id` / `paymentId` | Relacionar logs y eventos con la fila local `Payment`; también resolver `external_reference`. |
| `subscription_id` | Correlacionar cambios y ciclos de facturación con la fila local `Subscription`. |
| `user_id` / `userId` | Identificar internamente al titular sin registrar correo o nombre. |
| `provider_payment_id`, `preapproval_id` y `external_id` | Localizar el pago, preferencia o preaprobación en Mercado Pago y conciliar una respuesta incluso si falla la escritura local. |
| `event_id` | Identificar la fila `SystemEvent` para diagnóstico y replay. |
| `operacion_id` / `operation_id` | Identificar la fila local de outbox; la referencia remota permanece en la fila para que el worker haga la llamada. |

Los eventos de pago conservan `paymentId` y `userId`. Los logs de outbox
conservan también acción, intento, estado HTTP y código controlado. No se
registran tokens, datos del pagador ni cuerpos completos de Mercado Pago. La
política y el detalle se mantienen en
`docs/audits/MERCADO-PAGO-SUSPENSION-NOTAS.md`.

## 5. Limitaciones operativas y técnicas

- **Mercado Pago no se probó en sandbox.** La validación fue con `fetch`
  simulado; faltan credenciales de sandbox y una corrida manual en ese entorno.
- **No hay conciliación periódica del estado de suscripciones** entre Mercado
  Pago y la base local. La conciliación existente cubre pagos; divergencias de
  preaprobación requieren revisión manual.
- **Las operaciones outbox `fallida` no se reencolan automáticamente.** No
  bloquean las operaciones posteriores; se debe revisar manualmente el estado
  actual en Mercado Pago antes de reparar.
- **Un claim token protege la base local, no deshace una llamada remota ya
  iniciada.** Si un worker pierde su lease después de iniciar el HTTP, Mercado
  Pago aún podría aplicar la operación; la escritura tardía del worker se
  descarta.
- **Detener los workers de la versión antigua antes de migrar el claim token.**
  Los workers viejos no verifican la propiedad mediante token y no deben
  ejecutarse contra el esquema nuevo.
- **Bases con historial PostgreSQL ya registrado y checksum `NULL` requieren
  baseline explícito.** Revisar la correspondencia de migraciones antes de usar
  `--baseline`; esa opción lista el historial y no ejecuta SQL de migraciones.
- **Pendiente 10 (parser): cerrado con guarda activa.** `splitSentencias()` no se
  modificó; en su lugar, `pg-migrate-core.ts` valida cada migración contra
  construcciones no soportadas antes de aplicarla. Función de guarda:
  `detectarConstruccionesNoSoportadas()` en `scripts/pg-migrate-core.ts`, línea
  55. Se invoca desde `leerMigraciones()` antes de `splitSentencias()`; si
  detecta `DO $$`, `$$`, `CREATE FUNCTION`, `CREATE PROCEDURE`, `BEGIN` en
  contexto PL/pgSQL o `/*`, lanza un error que impide la ejecución de la
  migración sin escribir en el historial.
- **`releaseInstitutionMembership()` (Caso A):** definición en
  `src/lib/memberships.ts:495`. 18 llamadas exclusivamente en pruebas, en 5
  archivos: `tests/integration/memberships-postgres.test.ts` (6 llamadas),
  `tests/unit/estabilizacion-fases-3-5.test.ts` (3), `tests/unit/estabilizacion-integridad-y-transacciones.test.ts` (6),
  `tests/unit/memberships-fases-5-7.test.ts` (12) y `tests/unit/estabilizacion-fases-3-5.test.ts` (recuento incluido arriba). Sin llamadores en `src`, `scripts` ni `prisma`. Función preparada para uso futuro, sin integración de producción en este PR.
- **`freezeProForInstitution()` y auditoría delegada:** la auditoría
  (`membership.institutional_activated`) se emite solo cuando la función es
  dueña de la transacción (sin `opts.cliente`). Cuando el llamador pasa un
  cliente transaccional, la auditoría se delega al llamador. Contrato explícito:
  el llamador transaccional emite la auditoría. `approveEnrollmentRequest` emite
  `enrollment.approved` con `proFrozen: true` tras el commit.
- **`approveEnrollmentRequest` y errores de infraestructura:** intencional.
  Distingue errores de dominio (devuelve `{ok:false}`) de errores de
  infraestructura (re-lanza con `throw e`). Documentado como contrato en el
  código.
- **Las operaciones outbox `fallida` no se reencolan automáticamente.** No
  bloquean las operaciones posteriores; se debe revisar manualmente el estado
  actual en Mercado Pago antes de reparar. `listarOperacionesRemotasPendientes`
  disponible para reconciliación externa.
- **`docker-compose.yml` con SQLite:** `DATABASE_URL: file:/data/custom.db`.
  Producción requiere PostgreSQL. La mitigación de contención
  (`socket_timeout`, `connection_limit=1`) solo está validada en CI con
  PostgreSQL.
- Los identificadores de conciliación se conservan en logs por los motivos de
  la sección 4; no son credenciales y deben mantenerse bajo controles de acceso
  y retención apropiados.
- No se ha desplegado ni fusionado este trabajo.

## 6. Inventario preparado para el commit y PR

Los 29 archivos autorizados para el commit son los siguientes. `bun.lock` queda
fuera de esta lista y del staging.

**Modificados (19, incluido este documento):**

- `.github/workflows/ci.yml`
- `docs/audits/AXIOM-FINAL-STABILIZATION-AND-PR-READINESS.md`
- `docs/audits/MERCADO-PAGO-SUSPENSION-NOTAS.md`
- `package.json`
- `prisma/schema.prisma`
- `scripts/aplicar-restricciones-parciales.ts`
- `scripts/pg-migrate.ts`
- `scripts/pg-test-schema.ts`
- `src/lib/billing/outbox.ts`
- `src/lib/billing/reconcile.ts`
- `src/lib/memberships.ts`
- `src/lib/observability.ts`
- `tests/integration/memberships-postgres.test.ts`
- `tests/integration/outbox-postgres.test.ts`
- `tests/integration/postgres-schema.test.ts`
- `tests/postgres-container.ts`
- `tests/unit/memberships-fases-5-7.test.ts`
- `tests/unit/outbox-remoto.test.ts`
- `tests/unit/reconcile-repair.test.ts`

**Nuevos (10):**

- `prisma/migrations-postgres/20261224000000_outbox_claim_token/migration.sql`
- `prisma/migrations/20261224000000_outbox_claim_token/migration.sql`
- `scripts/pg-deploy-client.ts`
- `scripts/pg-migrate-core.ts`
- `scripts/postgres-client-paths.ts`
- `scripts/ruta-importable.ts`
- `tests/integration/pg-migrate-postgres.test.ts`
- `tests/membership-release-failpoint.ts`
- `tests/unit/postgres-client-separation.test.ts`
- `tests/unit/ruta-importable.test.ts`

Los resultados de la sección 3 son anteriores a esta modificación de
documentación; no se modificó código después de ejecutarlos.
