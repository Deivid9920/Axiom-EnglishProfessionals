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
| Reclamar | worker, `updateMany` condicionado a estado, lease y `claimToken` | Un solo worker conserva la propiedad de cada reclamo |
| Ejecutar | fuera de la transacción, con `AbortSignal` de 10 s | La aprobación local no depende del proveedor |
| Registrar | actualización condicionada a id y `claimToken` | Un worker antiguo no puede sobrescribir al dueño actual |

Estados y calendario: `pendiente` -> `procesando` -> `aplicada`, con la variante
`omitida` (sin credenciales, no consume calendario) y `fallida` (calendario
agotado en `[1, 5, 20, 60]` minutos, visible para reconciliación). Una fila
`procesando` con `claimedAt` vencido a los 5 minutos se recupera con un token
nuevo, condicionando la recuperación al `claimedAt` que se leyó. El timeout de
Mercado Pago es de 10 segundos, menor que el lease. Antes de enviar la llamada,
el worker vuelve a comprobar que conserva el token.

Las operaciones activas de una misma preaprobación se procesan en orden: una
operación posterior no se reclama mientras una anterior siga `pendiente` o
`procesando`.

El token protege la base local, no puede revertir una llamada remota ya iniciada.
Si el lease vence mientras esa llamada sigue en curso, el proveedor podría
aplicarla aunque el worker pierda la propiedad; la actualización local del worker
antiguo se descarta.

Antes de aplicar la migración `20261224000000_outbox_claim_token`, detener todos
los workers de la versión anterior y esperar a que terminen. Esos workers no
validan `claimToken`; mantenerlos activos durante el despliegue permitiría que
escribieran resultados sin comprobar la propiedad. Aplicar las migraciones
aditivas de SQLite y PostgreSQL antes de iniciar los workers nuevos.

No existe una conciliación periódica que consulte el estado de la preaprobación
en Mercado Pago y lo compare con la suscripción local o la outbox. `reconcileMpPayments()`
concilia pagos contra `Payment`; el webhook de preaprobación consulta el estado
remoto para procesar ese evento, pero no es una conciliación de estados. La
detección y reparación de divergencias de suscripción sigue siendo manual y
queda fuera de este bloque.

Una operación `fallida` es terminal para el worker: no bloquea operaciones
posteriores de la misma preaprobación y no se reencola automáticamente. Se
muestra en el listado de operaciones pendientes de resolución, pero no hay una
acción de reencolado implementada. Antes de cualquier reparación manual hay que
consultar el estado actual en Mercado Pago; un fallo de red puede haber ocurrido
después de que el proveedor aplicara la operación.

Qué devuelve el llamador, y qué no:

- `freezeProForInstitution()` devuelve `operacionRemotaId` y
  `suspensionRemotaEstado: 'pendiente'`. No devuelve un resultado remoto:
  afirmar una pausa que aún no ocurrió sería un falso positivo.
- `approveEnrollmentRequest()` propaga ambos campos con el mismo criterio.
- `releaseInstitutionMembership()` encola la reanudación con el cliente
  transaccional y devuelve `operacionRemotaId`.
- En la revisión del código de esta PR no hay llamadores de producción de
  `releaseInstitutionMembership()`; las referencias existentes son pruebas.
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

## 9. Identificadores de conciliación en eventos y logs

Se conservan identificadores internos y del proveedor para poder relacionar
eventos, filas locales y recursos de Mercado Pago sin almacenar cuerpos de
respuesta ni errores arbitrarios:

| Identificador | Dónde aparece | Motivo |
|---|---|---|
| `event_id` | Fallos de emisión/consumo de eventos | Ubica el registro `SystemEvent` para reintento o diagnóstico. |
| `payment_id` / `paymentId` | Logs y eventos de facturación | Identifica el `Payment` local; también permite resolver `external_reference`. |
| `subscription_id` | Logs de renovación y preaprobación | Relaciona el ciclo local de suscripción con pagos y cambios de estado. |
| `user_id` / `userId` | Logs y payloads de eventos de facturación | Identifica internamente al titular para soporte y procesamiento; no es correo ni nombre. |
| `provider_payment_id` | Webhook, conciliación y reparación | Identifica el pago de Mercado Pago para resolverlo cuando falta `external_reference`; el mismo campo local también conserva el ID de preferencia al crear el checkout. |
| `preapproval_id` | Alta, webhook y conciliación de preaprobaciones | Identifica el recurso recurrente remoto que debe vincularse con la suscripción local. |
| `external_id` | Respuesta inválida o fallo de persistencia tras respuesta válida | Permite buscar y conciliar en Mercado Pago un recurso que pudo crearse aunque fallara la escritura local. |
| `operacion_id` / `operation_id` | Logs de outbox y suspensión remota | Identifica la fila local exacta sin exponer la referencia remota almacenada en la outbox. |

Los logs de outbox conservan además `remote_action`, `attempt`, `http_status` y
`error_code`: describen el intento sin guardar el cuerpo HTTP ni mensajes libres
del proveedor. La fila de outbox conserva `referenciaRemota` porque el worker
necesita el identificador de preaprobación para construir la llamada remota.
Los eventos persistidos `PAYMENT_SUCCEEDED` y `PAYMENT_FAILED` conservan
`paymentId` y `userId` para correlacionar el evento con su pago y titular;
`event_id` identifica la fila `SystemEvent` para diagnóstico y replay. En el
flujo real de Mercado Pago, la razón de rechazo se reduce a un código permitido.
Los identificadores no son credenciales; el acceso y la retención de logs deben
seguir restringidos. No se registran tokens, datos del pagador ni respuestas
completas de Mercado Pago.