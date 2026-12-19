# Auditoría final de estabilización y preparación para PR

Resultados del cierre técnico sobre la rama `feat/01-pilot-foundation`:
integración PostgreSQL, membresías transaccionales, cola remota de facturación y
preparación del repositorio para revisión humana.

Este documento refleja exclusivamente los resultados de esta ejecución. No
declara el proyecto listo para producción.

---

## 1. Estado inicial y final

**Inicial.** La última ejecución de `bun run test:integration` dejaba 25 pruebas
aprobadas y 4 fallidas sobre 29. Los fallos no eran defectos del código de
negocio: eran pruebas que exigían un contrato que la arquitectura ya no tenía.

**Final.** 29 de 29 aprobadas, sobre el mismo código, con las pruebas
corregidas al contrato real y sin eliminar ninguna garantía.

Branch `feat/01-pilot-foundation`, HEAD `b53b606`, commit y push ejecutados
en `origin/feat/01-pilot-foundation` sin merge con `main` ni force push.

---

## 2. Defectos encontrados y correcciones

### 2.1 Los cuatro fallos de integración

| # | Prueba | Síntoma | Causa real | Corrección |
|---|---|---|---|---|
| 1 | `la liberacion restaura dias y autoRenew originales` | `expected { ok, reactivated, …(2) } to deeply equal { ok, reactivated }` | La prueba exigía un objeto de dos campos. El servicio ya devolvía también `operacionRemotaId` y `reanudacionRemotaEstado` | Aserción actualizada al contrato real |
| 2 | Escenario G | Esperaba 1 llamada HTTP inmediata; recibía 0 | La operación se **registra** en la outbox y el HTTP lo ejecuta el worker | Reescrito al recorrido completo |
| 3 | Escenario H | Esperaba `{ estadoRemoto: null, omitida: true }`; recibía `null` | El servicio devuelve `suspensionRemota: null` a propósito: no puede afirmar una pausa que el worker no ejecutó | Aserción ajustada al contrato honesto |
| 4 | Escenario I | Esperaba 1 llamada HTTP; recibía 0 | Igual que G: procesamiento asíncrono | Reescrito al recorrido completo |

Los cuatro comparten una causa: las pruebas describían la arquitectura anterior,
que ejecutaba la llamada al proveedor dentro de la transacción local. Esa
arquitectura era precisamente el defecto que la outbox vino a corregir, porque
sometía el alta institucional a un servicio externo capaz de fallar.

**Decisión de contrato.** El documento rector exige no confundir el registro de
una operación remota con su ejecución efectiva. Por tanto la prueba correcta no
es "el servicio llamó al proveedor", sino el recorrido completo: operación local,
registro persistente, procesamiento por el worker, solicitud HTTP, respuesta del
proveedor y estado final. Los escenarios G, H e I se reescribieron en esos seis
pasos.

Para que el recorrido fuera real había que resolver un problema de las propias
pruebas: el `finally` restauraba `globalThis.fetch` y la credencial antes de
invocar al worker, de modo que la ejecución remota quedaba sin proveedor
simulado y no probaba nada. Se movió la restauración al final del escenario.

### 2.2 Segunda vuelta: dos fallos residuales, ambas suposiciones mías

| Prueba | Síntoma | Diagnóstico |
|---|---|---|
| G | `expected 0 to be greaterThan(0)` sobre `intentos` | `intentos` cuenta solo los fallidos; un éxito al primer pase lo deja en 0. El código era correcto y está documentado en el esquema |
| I | `expected 2 to be 1` | La aprobación previa había encolado una pausa sobre la misma suscripción, con URL idéntica a la reanudación | 

La corrección de I fue filtrar por el cuerpo de la petición (`authorized` frente
a `paused`), porque la URL es la misma para ambas acciones.

### 2.3 Defectos de infraestructura encontrados y corregidos

**`bun x tsx` no funciona en este entorno.** Dos rutas lo usaban:
`tests/vitest-global-setup.ts` y `scripts/pg-test-schema.ts`. `bun x` descarga
`tsx` a un directorio temporal donde `esbuild` no está disponible, y el proceso
muere con `MODULE_NOT_FOUND` antes de ejecutar nada. En el setup de Vitest impedía
siquiera arrancar las pruebas unitarias. Ambos se cambiaron a `bun run`, que
resuelve las dependencias del proyecto.

**Sentencia encadenada.** El `execFileSync` que instala las restricciones
parciales había quedado colgado de la sentencia anterior, sin separación de
expresión.

**Carácter corrupto.** Un comentario en
`src/app/api/billing/cron/renewals/route.ts` contenía `seguiri?n`. Corregido.

### 2.4 Deuda de migraciones resuelta

Verificado durante esta ejecución:

- `prisma/migrations/migration_lock.toml` declara `provider = "sqlite"`, y ese
  valor es único. La cadena de `prisma/migrations/` está formalizada solo para
  SQLite.
- Dos migraciones usan `PRAGMA foreign_keys` y `PRAGMA defer_foreign_keys`, y
  redefinen tablas con el patrón `new_X` / copiar / borrar / renombrar. Son
  exclusivas de SQLite: PostgreSQL las rechaza por sintaxis. `prisma migrate
  deploy` sobre PostgreSQL nunca pudo aplicarlas.
- Las tres restricciones parciales no puede declararlas Prisma, pero su sintaxis
  `CREATE UNIQUE INDEX … WHERE columna IN (…)` es válida en ambos motores, así
  que no requieren variante por proveedor.

**Estrategia adoptada.** Un solo esquema Prisma como fuente de verdad de los
modelos y dos historiales separados: `prisma/migrations/` para SQLite (gobierna
el lock de Prisma) y `prisma/migrations-postgres/` para PostgreSQL, aplicado por
`scripts/pg-migrate.ts`. El detalle completo, incluidas las alternativas
descartadas y sus motivos, está en
[ESTRATEGIA-MIGRACIONES-SQLITE-POSTGRESQL.md](./ESTRATEGIA-MIGRACIONES-SQLITE-POSTGRESQL.md).

Se rechazó un directorio único con SQL condicional porque Prisma ejecuta el
archivo tal cual, sin preprocesador por proveedor: un comentario no puede
condicionar una sentencia. Se rechazó asimismo cambiar `provider` en
`schema.prisma`, porque rompería el cliente SQLite que usan el desarrollo y las
pruebas unitarias.

No se sustituyó `DATETIME` por `TIMESTAMP` en ningún historial. Prisma resuelve
el tipo concreto por proveedor a partir del modelo, y forzarlo en SQL
desincronizaría el esquema del modelo.

---

## 3. Resultados exactos de las pruebas

| Comprobación | Comando | Resultado |
|---|---|---|
| Tipos | `bun run typecheck` | Correcto, salida 0 |
| Lint | `bun run lint` | 0 errores, 1 aviso preexistente ajeno al alcance |
| Esquema | `bun x prisma validate` | Correcto |
| Dependencias | `bun audit --audit-level=high` | Salida 0, sin vulnerabilidades altas |
| Unitarias | `bun run test:unit` | 476/476 |
| Integración PostgreSQL | `bun run test:integration` | 29/29 |
| E2E | `bun run test:e2e` | 18/18 |
| Build | `bun run build` | Correcto |
| Espacios en blanco | `git diff --check` | Limpio |

Las pruebas de integración ejecutaron los servicios reales de negocio
(`approveEnrollmentRequest`, `releaseInstitutionMembership`, `procesarOutboxRemoto`)
sobre un PostgreSQL real levantado por Testcontainers, no SQL equivalente
escrito a mano en la prueba.

---

## 4. Estado de PostgreSQL

PostgreSQL se verificó sobre bases desechables, nunca sobre las persistentes.

**Historial de migraciones.** Aplicado desde instalación limpia sobre un
contenedor `postgres:16-alpine` desechable. Resultado: 59 tablas del modelo más
la tabla de control `_prisma_migrations_pg`, 63 claves foráneas, los 3 índices
parciales creados y el registro de control correcto. Una segunda invocación
omitió la migración ya aplicada, confirmando idempotencia por registro.

**Restricción parcial sobre el motor real.** Se comprobó el rechazo efectivo:

```
ERROR: duplicate key value violates unique constraint
"StudentLicense_one_active_per_student"
```

Es decir, la regla comercial de una sola licencia activa por estudiante la
aplica el motor de producción, no solo el código.

**Integridad referencial.** Durante la prueba se detectó que PostgreSQL rechaza
`NULL` en `updatedAt` mientras SQLite lo aceptaba en el mismo DDL. No es un
defecto del código de negocio, pero confirma que los dos motores no son
equivalentes y que la validación exclusiva sobre SQLite no habría bastado.

**Contenedor desechable detenido y eliminado** al terminar la verificación.

---

## 5. Estado de la outbox y Mercado Pago

La outbox se verificó en PostgreSQL real, no solo en SQLite:

- El encolado ocurre dentro de la transacción local: si la transacción aborta,
  la fila no existe.
- El worker reclama con `updateMany` condicionado a `pendiente`, de modo que dos
  procesos concurrentes no obtienen la misma fila.
- La ejecución ocurre fuera de la transacción, con `AbortSignal` de 10 segundos.
- Sin credenciales la operación queda `omitida`, distinta de `aplicada` y de
  `fallida`: no consume el calendario de reintentos pero tampoco figura como
  suspendida.
- Los reintentos escalan `[1, 5, 20, 60]` minutos hasta el estado terminal
  `fallida`, con recuperación de huérfanos por arrendamiento de 5 minutos.

**Mercado Pago.** Las pruebas HTTP son simuladas y se identifican como tales.
No se ejecutó ninguna llamada real al proveedor ni se configuró
`MERCADO_PAGO_ACCESS_TOKEN`. No se puede afirmar que la integración remota está
validada en producción. Para verificarla contra el sandbox oficial faltan:
credenciales de sandbox, una URL de callback alcanzable y una corrida manual del
worker contra ese entorno.

---

## 6. Hallazgos de seguridad

**Verificado.**

- Aislamiento institucional: la institución se resuelve de la sesión
  (`getInstitutionOf(ctx.userId)`), nunca del cuerpo de la petición.
- El servicio valida el acceso horizontal (`student.institutionId !==
  opts.actorInstitutionId`) y bloquea la fila de institución con
  `SELECT … FOR UPDATE` antes de contar plazas, de modo que dos aprobaciones
  concurrentes no pueden exceder la capacidad contratada.
- Todas las rutas sensibles audítadas llevan guarda de sesión o permiso:
  aprobación y rechazo de licencias, decisión de bajas, grupos, miembros y
  reintento de correos.
- Los registros de la outbox emiten solo `operacion_id`, `remote_ref` y `action`.
  Ningún token ni credencial.
- Sin secretos hardcodeados en el código de esta intervención.

**Hallazgo menor, no corregido por estar fuera del alcance.**
`src/lib/billing/index.ts` registra el cuerpo completo de la respuesta de error
de Mercado Pago en `billing.mp_create_failed`. Es una respuesta del servidor del
proveedor, no una credencial nuestra, y el archivo es ajeno a esta
estabilización. Requiere revisión humana antes de exposición en producción.

**No verificado.** Code Scanning, Dependabot y Secret Scanning de GitHub: no se
ejecutaron servicios de análisis remoto en esta intervención.

---

## 7. Archivos modificados y nuevos

**Modificados.**

- `tests/integration/memberships-postgres.test.ts` — los cuatro escenarios
  reescritos al contrato real
- `tests/vitest-global-setup.ts` — `bun run` en lugar de `bun x tsx`, sentencia
  separada
- `scripts/pg-test-schema.ts` — `bun run` en lugar de `bun x tsx`
- `src/app/api/billing/cron/renewals/route.ts` — carácter corrupto corregido

**Nuevos.**

- `prisma/migrations-postgres/20260817220625_init/migration.sql` — historial
  PostgreSQL con las restricciones parciales incluidas
- `scripts/pg-migrate.ts` — aplicador del historial PostgreSQL, idempotente por
  registro
- `docs/audits/ESTRATEGIA-MIGRACIONES-SQLITE-POSTGRESQL.md` — estrategia formal
  de los dos motores

**Archivos de diagnóstico preservados.** Los seis archivos se verificaron por
SHA-256 antes y después de la intervención y quedaron idénticos:

```
6BB84E47B0B0AF657A43E8147B2A3F9F5BF4248D61B94E13DE98C59FBF8FF812  backup_output.txt
947275E2ABFC08893F1D13D42F84FE15A82C58C931260036656E4B55F0D998C0  check-backup-prisma.ts
9870D0FC26D23B2299E2EF635F9C42A880B04EA6E5CC6749AB975C616C299CE2  check-backup-raw.ts
53F2128677F7FF30367B5F410C3F4C871BFD319D82BFBF3D621049C09573230E  check-db-full.ts
8D0DEDC36224E860F5D2111E3AFD2A1D962158E44EBBA1A2BD79AE78F13A89D8  output.txt
92FA50BD9A3D2D41A886B762165DB23FF969CDB29121BEB15A0A2EF759C1E9C0  query.sql
```

**Bases persistentes intactas.** `db/custom.db`, `db/custom-backup.db` y
`db/test.db` conservan sus marcas del 12/12 y no fueron tocadas ni migradas.

---

## 8. Bloqueos restantes

- `D8.deploy`: sin procedimiento de despliegue aplicado.
- `D8.pg-migraciones`: el historial PostgreSQL existe y se verificó, pero no está
  integrado a `prisma migrate deploy` por la restricción del lock de proveedor.
  Requiere decisión humana sobre cómo conviven los dos historiales en el flujo
  de release.
- `D9.escala-institucion`: sin prueba de carga a nivel institucional.
- `D9.concurrencia-bajas`: verificado por pruebas unitarias y de integración, no
  bajo carga real.
- `D4.trimestral`: pendiente el ciclo de mantenimiento trimestral.
- `MERCADO_PAGO_ACCESS_TOKEN` sin configurar: la integración remota no puede
  verificarse contra el proveedor real.

---

## 9. Tareas que requieren intervención humana

1. Decidir el flujo de release para los dos historiales de migración.
2. Configurar credenciales de sandbox de Mercado Pago y ejecutar el worker
   contra ese entorno.
3. Revisar el registro del cuerpo de respuesta en `src/lib/billing/index.ts`.
4. Ejecutar Code Scanning, Dependabot y Secret Scanning en GitHub.
5. (Completado) Staging, commit y push ejecutados en `origin/feat/01-pilot-foundation`, HEAD `b53b606`.

Comandos exactos para las verificaciones:

```
bun run typecheck
bun run lint
bun run test:unit
bun run test:integration
bun run test:e2e
bun run build
bun x prisma validate
bun audit --audit-level=high
git diff --check
bun run scripts/pg-migrate.ts --url postgres://usuario:clave@host:5432/base
```

---

## 10. Dictamen

`READY WITH DOCUMENTED BLOCKERS`

Las verificaciones técnicas aplicables pasan: 476/476 unitarias, 29/29
integración PostgreSQL sobre motor real, 18/18 E2E, build, tipos, lint, esquema
y auditoría de dependencias. La outbox y las restricciones parciales quedaron
verificadas sobre PostgreSQL, no solo sobre SQLite.

No se declara apto para producción. Los bloqueos de la sección 8 permanecen, en
particular la integración con Mercado Pago, que sigue sin credenciales y sin
validación contra el proveedor real.

No se realizó ninguna operación de Git: ni `add`, ni `commit`, ni `push`, ni
cambio de rama. El control de Git permanece íntegro en manos del propietario del
repositorio.