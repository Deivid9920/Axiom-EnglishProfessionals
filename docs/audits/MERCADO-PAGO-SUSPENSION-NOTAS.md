# Congelación de Individual Pro, restauración y suspensión de cobros

Documento de referencia para las reglas 4.1, 5.2, 6, 7.1 y 7.2. Resume el
comportamiento verificado en el código de esta rama, no la arquitectura prevista.

## 1. Congelación interna en Axiom

Al aprobar una afiliación institucional, `freezeProForInstitution()` actúa sobre
la suscripción y no solo sobre la membresía:

| Campo | Valor al congelar | Propósito |
|---|---|---|
| `status` | `frozen` | Excluye la suscripción del ciclo de renovación |
| `frozenAt` | fecha de congelación | Auditoría de cuándo empezó la afiliación |
| `frozenRemainingDays` | días restantes reales | Base de la restauración |
| `frozenOriginalEnd` | fin del periodo original | Constancia de auditoría; no es la vigencia efectiva |
| `frozenAutoRenew` | preferencia previa | Restaura `autoRenew` exacto al liberar |
| `currentPeriodEnd` | `now + remainingDays` | Evita que un proceso externo lea una fecha vencida |
| `autoRenew` | `false` | Ningún cobro interno mientras dure la afiliación |

`frozenOriginalEnd` conserva el fin original por trazabilidad y no debe usarse
como vigencia efectiva: la vigencia durante la afiliación se deriva de
`frozenRemainingDays`.

La operación se ejecuta con el cliente transaccional de la aprobación, de modo
que licencia, membresía y congelación confirmen o fallen juntas. La auditoría se
emite después del commit, cuando el resultado es definitivo.

## 2. Exclusión del ciclo de renovación

`runRenewalCycle()` acota su barrido a `status in ('active','trialing')`, por lo
que una suscripción `frozen` no se cobra ni se reintenta. Las rutas de dunning y
reintento parten del mismo conjunto de estados.

## 3. Suspensión externa en Mercado Pago

Distinción obligatoria: lo anterior detiene el cobro del sistema, no el del
proveedor. Son dos hechos distintos y el documento los mantiene separados.

### 3.1 Operación oficial utilizada

`src/lib/billing/suspension-remota.ts` implementa la operación documentada por
Mercado Pago para gestionar una preaprobación (sección Subscription management,
developers.mercadopago.com):

```
PUT /preapproval/{id}   body {"status":"paused"}      detiene nuevos cargos
PUT /preapproval/{id}   body {"status":"authorized"} reanuda los cargos
```

Dos condiciones del proveedor condicionan el diseño y quedan registradas en el
código:

- Una preaprobación que permanezca pausada 90 días es cancelada automáticamente
  por el proveedor. Por eso `estadoRemotoCompatibleConCongelacion()` acepta
  `paused` y `authorized`, pero no `cancelled`: una cancelación del proveedor no es
  reversible y la renovación local no debe tratar esa suscripción como vigente.
- Una preaprobación pausada rechaza cambios de importe con HTTP 400. No se alteran
  importes durante la congelación; el fallo se propaga con su código de estado y
  nunca se presenta como éxito.

No se usa `cancel`: el requisito es pausar temporalmente y una cancelación
perdería el periodo restante del usuario.

### 3.2 Cuándo se ejecuta: cola transaccional

La llamada al proveedor no se ejecuta en línea con la operación local. Antes del
commit la preaprobación seguiría autorizada y el proveedor podría ejecutar
cargos; ejecutarla dentro de la transacción sometería la aprobación
institucional a un servicio externo que puede fallar por razones ajenas al
usuario; y ejecutarla después sin persistencia dejaba el resultado en memoria,
de modo que un fallo de red dejaba la suscripción congelada localmente pero
autorizada en el proveedor, sin forma de reintentarla.

Patrón outbox, implementado en `src/lib/billing/outbox.ts`:

| Paso | Dónde | Por qué |
|---|---|---|
| Encolar | dentro de la transacción local | El commit confirma congelación y operación remota juntas |
| Reclamar | worker, `updateMany` condicionado a estado | Dos workers no ejecutan la misma operación dos veces |
| Ejecutar | fuera de la transacción, con `AbortSignal` de 10 s | La aprobación local no depende del proveedor |
| Registrar | estado real del proveedor | El resultado no se inventa |

Estados y calendario: `pendiente` -> `procesando` -> `aplicada`, con la variante
`omitida` (sin credenciales, no consume calendario) y `fallida` (calendario
agotado en `[1, 5, 20, 60]` minutos, visible para reconciliación). Una fila
`procesando` con `claimedAt` vencido a los 5 minutos se recupera: la operación
no se pierde si el worker muere entre el reclamo y la escritura final.

Qué devuelve el llamador, y qué no:

- `freezeProForInstitution()` devuelve `operacionRemotaId` y
  `suspensionRemotaEstado: 'pendiente'`. No devuelve un resultado remoto:
  afirmar una pausa que aún no ocurrió sería un falso positivo.
- `approveEnrollmentRequest()` propaga ambos campos con el mismo criterio.
- `releaseInstitutionMembership()` encola la reanudación con el cliente
  transaccional y devuelve `operacionRemotaId`.
- El worker se invoca desde `POST /api/billing/cron/renewals` e informa
  `outboxRemoto` (procesadas, aplicadas, omitidas, reagendadas, fallidas).

### 3.3 Estado actual: sin credenciales

`MERCADO_PAGO_ACCESS_TOKEN` no está configurado en el `.env` de desarrollo. Sin
credencial el worker no envía nada al proveedor: marca la operación `omitida`,
registra `billing.outbox_omitted` y la deja visible. No consume el calendario de
reintentos porque no es un fallo del proveedor, y no se marca `aplicada` porque
no hay evidencia de que el cobro esté detenido.

Consecuencia para producción: la congelación local funciona hoy, pero la
suspensión en el proveedor queda pendiente hasta configurar la credencial. Es un
bloqueante externo de despliegue, no un defecto del código.

## 4. Webhooks y transiciones

Los webhooks no deben reactivar una suscripción cancelada ni sobrescribir
`frozen` sin validar la transición. La cancelación durante la congelación se
respeta: `releaseInstitutionMembership()` solo reactiva si la suscripción no está
cancelada y conserva días remanentes.

## 5. Política de tiempo restante

Una única política, aplicada en congelación y restauración:

```
dias = max(0, ceil((currentPeriodEnd - ahora) / 24h))
```

La afiliación no consume días comerciales. Al liberar, el periodo restaurado se
cuenta desde la liberación:

```
currentPeriodEnd = ahora + diasCongelados
```

Una afiliación más larga que el periodo congelado no reanuda cobros sobre un
periodo agotado, y no devuelve días que no existían.

## 6. Restricciones parciales de integridad

Prisma 6 no representa índices únicos parciales, así que las siguientes reglas se
instalan en las migraciones formales y, para el camino `db push`, también con
`scripts/aplicar-restricciones-parciales.ts`:

| Regla | Restricción |
|---|---|
| Un alumno no mantiene dos licencias `assigned` en la misma institución | índice único parcial sobre `("institutionId","studentId") WHERE status='assigned'` |
| Un alumno no mantiene dos solicitudes `pending` en la misma institución | índice único parcial sobre `("institutionId","studentId") WHERE status='pending'` |
| Una suscripción no encola dos operaciones remotas activas del mismo tipo | índice único parcial sobre `("referenciaRemota","operacion") WHERE estado IN ('pendiente','procesando')` |

El histórico se conserva: dos licencias `released`, dos solicitudes `rejected` y
volver a solicitar después de un rechazo siguen siendo posibles. Por eso no se
usa una restricción compuesta completa. Lo mismo aplica a la cola remota: una
operación `aplicada` no bloquea la siguiente sobre la misma suscripción.

## 7. Diferencias entre motores

`prisma db push` ignora `prisma/migrations`, de modo que las restricciones
parciales no existen en un entorno aprovisionado solo con `db push`. El script
anterior las instala y verifica su presencia en SQLite y PostgreSQL.

La cadena de migraciones formales estaba incompleta antes de este trabajo:
`Institution`, `Group` y `GroupMember` nunca se formalizaron y entraban por
`db push`, de modo que `prisma migrate deploy` se detenía en
`20261212000000_memberships_licenses` con `no such table: Institution`. La
migración `20261211000000_institutions_groups` cierra ese hueco y la cadena
completa se aplica hoy de principio a fin sobre una base nueva.

La protección del cupo de plazas sí difiere por motor. Es un límite de
cardinalidad, no de identidad, por lo que ningún índice único lo garantiza. En
PostgreSQL, dos transacciones concurrentes pueden leer el mismo conteo y ambas
escribir; por eso `approveEnrollmentRequest()` emite `SELECT ... FOR UPDATE`
sobre `Institution` antes de contar. La emisión está condicionada por
`usingPostgres()` porque `FOR UPDATE` no es válido en SQLite, que serializa
escritores por construcción.

## 8. Aprovisionamiento de pruebas

- SQLite (`tests/vitest-global-setup.ts`): `db push` más restricciones parciales
  con el cliente del esquema.
- PostgreSQL (`scripts/pg-test-schema.ts`): cliente generado para el contenedor
  más restricciones parciales con ese cliente.

Ambos caminos fallan con error si los índices no quedan instalados; una prueba
nunca continúa en silencio sobre un motor distinto del previsto.