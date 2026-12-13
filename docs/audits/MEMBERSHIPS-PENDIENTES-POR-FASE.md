# Pendientes y defectos por fase — Membresías, roles y acceso

Seguimiento de lo que queda por ejecutar o corregir en cada fase de
`MEMBERSHIPS-ROLES-AND-ACCESS.md`. Cada entrada indica dónde afecta la falla y
cómo se corrige. El objetivo es poder revisar todo de una sola vez al final.



## Fase 1 — Auditoría

Completa. Sin pendientes de ejecución.

Defectos encontrados y su corrección:

- `D1.3.1` — Acceso básico gratuito limitado a un periodo de prueba de 14 días.
  Afecta en `src/lib/auth/index.ts` (`registerUser`, suscripción `basico` con
  estado `trialing`) y `src/lib/billing/index.ts:89` (`checkFeatureAccess`
  rechaza cuando `trialing` expiró). Corrige creando la suscripción básica en
  estado `active` sin vencimiento, o añadiendo en `checkFeatureAccess` la rama
  que trata `basico` como gratuito permanente. Requiere decisión comercial
  sobre el sentido del trial.

- `D1.3.2` — Coordinadores y maestros dados de alta sin institución. Afectaba
  en `src/lib/coordinator.ts` (`createUserWithRole` no propagaba institución).
  Corregido en esta fase.

- `D1.3.3` — Listado de grupos sin aislamiento por institución. Afecta en
  `src/lib/coordinator.ts:340` (`listGroupsForUser` filtra sólo por
  `coordinatorId` o pertenencia). Corrige añadiendo filtro por institución
  cuando el actor tenga afiliación. Depende del modelo de la Fase 5.

- `D1.3.4` — Cualquier coordinador ve todas las instituciones verificadas.
  Afecta en `src/lib/coordinator.ts:88` (`listInstitutionsForUser`).
  Corrige restringiendo la consulta a las instituciones vinculadas con el
  actor cuando no sea administrador.

- `D1.3.5` — La base de datos activa está desactualizada. Afecta en `.env`
  (`DATABASE_URL`) que apunta a una copia sin las tablas `Institution`, `Group`
  y `GroupMember`, y por tanto en todas las rutas de coordinación e
  instituciones. Corrige apuntando el valor a la base vigente y sincronizando su
  esquema. Requiere autorización porque afecta datos persistentes.

- `D1.3.6` — Periodicidad trimestral ausente en el tipo de cadence. Afectaba
  en `src/lib/billing/plans.ts`. Parcialmente corregido: la infraestructura de
  periodicidades existe; falta selector, duración de periodo y precios.

- `D1.3.7` — `professionalStudioEnabled` como único representante de derechos.
  Afecta en `src/lib/billing/plans.ts` y en las rutas de `modules`, `premium` y
  `documents`. Corrige con el sistema de entitlements centralizados de la
  Fase 7.



## Fase 2 — Arquitectura objetivo

Completa como documento de decisión. Sin código por implementar.

Pendiente de decidir:

- Si `UserRole` necesita ámbito institucional. Decisión tomada: no, mientras
  no exista un caso real que lo justifique. Revisar si la Fase 5 lo contradice.
- Diseño definitivo de los estados de licencia. Propuesto
  `disponible`, `asignada`, `liberada`, `suspendida`; falta confirmar contra la
  Fase 5.
- Representación del contrato institucional y de su relación con `Plan` y con
  los entitlements. Sin implementar.



## Fase 3 — Roles y permisos

Parcialmente implementada.

Hecho:

- Catálogo de permisos ampliado con `licenses.manage`, `enrollment.request`,
  `enrollment.review` e `institution.members.read` en `src/lib/types.ts`.
- Asignación por rol sin alterar permisos vigentes.
- Afiliación institucional en el alta de usuarios, con pruebas.

Pendiente:

- Rutas que consuman los permisos nuevos. Sin ellas, `licenses.manage` y
  `enrollment.review` no protegen nada todavía. Corresponde a la Fase 5.
- Separación efectiva entre alumno institucional y usuario normal. Hoy
  comparten el catálogo `STUDENT`; la diferencia debe venir de la licencia y la
  matrícula. Corresponde a la Fase 5.
- Panel institucional del alumno: consulta de grupos, progreso y información
  institucional permitida. Sin implementar.
- Autorización de salida por parte del maestro. Depende de las solicitudes de
  baja de la Fase 5.
- Restricción de que el administrador no administre grupos cotidianos. En la
  implementación actual `ADMIN` conserva `groups.manage`, lo que contradice la
  sección 3.1. Decidir si se retira el permiso o se documenta la excepción
  operativa.
- Corrección de `D1.3.3` y `D1.3.4`, que son la parte de aislamiento que esta
  fase debe cerrar y quedó abierta.



## Fase 4 — Catálogo comercial y precios

Parcialmente implementada.

Hecho:

- Infraestructura de periodicidades mensual, trimestral y anual en
  `src/lib/billing/plans.ts`, con exclusión explícita del periodo semestral y
  compatibilidad de lectura para registros históricos.
- Verificación de que no existen registros históricos semestrales.
- Tabla de funcionalidades por modalidad confirmada contra `PLAN_CONFIG`, sin
  modificaciones.

Pendiente:

- Selector de periodicidad trimestral en `src/components/plans-view.tsx`
  (hoy sólo mensual y anual). Requiere precios por periodicidad.
- Duración real del periodo en la creación y renovación de suscripciones, con
  `CADENCE_LENGTH_DAYS` aún sin uso.
- Resolución de importes trimestrales en `resolvePlanAndCadence`, que hoy sólo
  reconoce mensual y anual.
- Verificación de plazas de Equipos entre 2 y 10, dependiente de la Fase 5.
- Umbral comercial de Institucional (11 o más) y modalidad personalizada para
  10 o menos, sin representación técnica.
- Corrección de `D1.3.1`, que es la condición para que el acceso básico gratuito
  cumpla la sección 2.1.
- `D4.trimestral` — La duración trimestral sigue sin precio ni flujo de cobro.
  Afecta en `src/lib/billing/index.ts`, funciones `createPaymentPreference`
  (`cadence: 'monthly' | 'annual'`, línea 131) y `createPreapproval` (línea 409),
  que calculan el importe y la frecuencia con una rama de dos valores. Si hoy se
  enviara `quarterly`, el cobro sería por un mes y la frecuencia mensual.
  Corrección: ampliar esas firmas a `CommercialCadence`, fijar el importe cuando
  el comercial lo defina y mapear `quarterly` a `frequency_type: 'months'` con
  `frequency: 3`. Queda mitigado por `commercialAmountForCadence`, que devuelve
  `null` para periodos sin precio aprobado en vez de inventar un importe.
- `D4.historico` — El umbral comercial de Institucional (11 o más) y la
  modalidad personalizada para 10 o menos no tienen representación técnica, ni
  siquiera como dato de configuración.



## Fase 5 — Licencias y plazas

Implementada en `src/lib/licenses.ts` con rutas en `src/app/api/coordinator/`.

Hecho:

- Modelos `StudentLicense`, `EnrollmentRequest`, `LeaveRequest` y `UserMembership`
  en `prisma/schema.prisma`, con `seatsContracted` y `staffSeats` en `Institution`.
- Migración aditiva `20261212000000_memberships_licenses`, verificada sobre copia
  desechable (54 → 58 tablas, sin pérdida de datos).
- Las solicitudes pendientes no consumen licencia.
- Aprobación transaccional que revalúa las plazas dentro de la transacción.
- Rechazo sin registros parciales.
- Cambio de grupo sin consumir una segunda licencia.
- Baja en dos pasos: autoriza el docente, decide el coordinador.

Pendiente:

- Interfaz del alumno para solicitar su propia baja (`D5.ui-baja`).
- Interfaz del coordinador para el tablero de solicitudes y plazas (`D5.ui-tablero`).
- Sincronización de plazas con la cantidad real de alumnos cuando `seatsContracted`
  se modifique después de emitidas las licencias (`D5.seats-drift`).
- `D5.coordinacion` — `D1.3.3` y `D1.3.4` siguen abiertos: `listGroupsForUser` no
  filtra por institución y `listInstitutionsForUser` muestra todas las instituciones
  verificadas a cualquier coordinador. La corrección pertenece a esta fase y no se
  aplicó porque requiere decidir el tratamiento del administrador sin afiliación.
  Corrige añadiendo filtro por `institutionId` del actor cuando no sea administrador,
  y dejando al administrador sin afiliación el alcance total documentado como excepción.
- `D5.licencia-cero` — un alumno aprobado cuando el contrato no declara plazas queda
  sin licencia y sin error. Afecta en `approveEnrollmentRequest`. Corrige exigiendo
  `seatsContracted` mayor que cero y devolviendo `CONTRACT_NOT_CONFIGURED`.
- `D5.semestre` — los registros semestrales históricos no se convierten, conforme a la
  fase 8; su vigencia se mantiene tal como está almacenada.

## Fase 6 — Suscripciones y vigencias

Implementada en `src/lib/memberships.ts`.

Hecho:

- `freezeProForInstitution` conserva la suscripción Individual Pro y sus días
  restantes exactos; no la elimina ni la cancela.
- `releaseInstitutionMembership` reactiva sólo si la suscripción está viva y no
  cancelada.
- Integración con Mercado Pago conservada, sin cambios de esquema.

Pendiente:

- Congelación automática al aprobar la matrícula y al darse de baja (`D6.auto`): hoy
  el congelamiento se invoca de forma manual desde la biblioteca.
- Notificación al alumno del cambio de estado de su suscripción Individual Pro
  (`D6.notif`).
- `D1.3.1` sigue abierto y condiciona el sentido del acceso básico gratuito.

## Fase 7 — Entitlements y acceso curricular

Implementada en `src/lib/memberships.ts` y expuesta en `GET /api/memberships`.

Hecho:

- `getEffectiveEntitlements` como lectura única comercial y de acceso.
- Orden de resolución: membresía institucional o afiliación del personal, Individual
  Pro vivo, y gratuito como último caso.
- `CURRICULUM_AVAILABILITY` marca B2 y C1 como no publicados, de modo que B2 nunca
  otorga acceso aunque esté contratado.
- Pruebas de denegación 401 sin sesión y 403 con rol insuficiente sobre todas las
  rutas nuevas, en `tests/unit/memberships-rutas-seguridad.test.ts`.

Pendiente:

- Migración de las rutas `modules`, `premium` y `documents` desde
  `professionalStudioEnabled` hacia los entitlements centralizados (`D1.3.7`). El
  sistema central existe y está probado; falta cambiar cada punto de lectura para
  que no queden dos fuentes de verdad.
- Panel institucional del alumno (`D7.panel`).
- `D7.b2` — B2 sigue sin contenido didáctico. Cualquier acceso comercial a B2 queda
  bloqueado por `CURRICULUM_AVAILABILITY` hasta que el contenido se incorpore de
  forma oficial; no se generó contenido.

## Fase 8 — Migraciones y compatibilidad

Verificada en `tests/unit/fase-8-compatibilidad.test.ts`.

Hecho:

- Los códigos históricos `basico`, `pro`, `equipo` y `enterprise` siguen resolviendo.
- Importes históricos sin alteración.
- Suscripciones y pagos existentes sin cambios de esquema.
- Registros semestrales históricos conservados sin conversión automática.
- Migración aditiva verificada sobre copia desechable.

Pendiente:

- `D8.deploy` — la migración no está aplicada en la base de datos de desarrollo
  `db/custom.db`. El servidor devuelve 500 con `P2021` en `UserMembership`,
  `StudentLicense`, `EnrollmentRequest` y `LeaveRequest`. Corrige ejecutando
  `bunx prisma migrate deploy` sobre esa base con autorización expresa, o
  `bunx prisma db push` si se acepta prescindir del historial. Verificado: la
  migración aplica limpiamente sobre una copia de la base real (54 → 58 tablas).
- `D4.trimestral` — el cobro trimestral sigue bloqueado a la espera de precio
  aprobado y configuración de facturación; `commercialAmountForCadence` devuelve
  `null` para el periodo sin precio en lugar de inventar un importe.
- `D4.historico` — sin representación técnica del umbral de Institucional.

## Defectos abiertos que deben corregirse antes del cierre

| Identificador | Afecta en | Corrección | Fase que lo resuelve |
|---|---|---|---|
| `D1.3.1` | `src/lib/auth/index.ts`, `src/lib/billing/index.ts:89` | Suscripción básica gratuita permanente o rama explícita en `checkFeatureAccess` | 6 |
| `D1.3.3` | `src/lib/coordinator.ts:340` | Filtro por institución en `listGroupsForUser` | 5 |
| `D1.3.4` | `src/lib/coordinator.ts:88` | Restringir instituciones visibles al actor no administrador | 5 |
| `D1.3.5` | `.env` y todas las rutas institucionales | Apuntar `DATABASE_URL` a la base vigente y sincronizar esquema | Requiere autorización |
| `D1.3.6` | `src/lib/billing/plans.ts`, `src/components/plans-view.tsx` | Selector, duración e importes trimestrales | 4 y 8 |
| `D1.3.7` | `src/lib/billing/plans.ts`, rutas `modules`, `premium`, `documents` | Entitlements centralizados | 7 |
| `D4.trimestral` | `src/lib/billing/index.ts` líneas 131 y 409 | Firmas a `CommercialCadence`, importe trimestral y `frequency_type` | 4, 6 y 8 |
| `D3.admin` | `src/lib/types.ts` | Decidir si `ADMIN` conserva `groups.manage` | 3 |
| `D5.seats-drift` | `src/lib/licenses.ts`, `src/app/api/coordinator/licenses/route.ts` | Sincronizar plazas al cambiar `seatsContracted` | 5 |
| `D5.licencia-cero` | `src/lib/licenses.ts` (`approveEnrollmentRequest`) | Exigir contrato con plazas y devolver `CONTRACT_NOT_CONFIGURED` | 5 |
| `D5.coordinacion` | `src/lib/coordinator.ts:340` y `:88` | Filtro por institución en grupos e instituciones visibles | 5 |
| `D5.ui-baja` | sin implementar | Interfaz para que el alumno solicite su baja | 5 |
| `D5.ui-tablero` | sin implementar | Tablero de solicitudes y plazas del coordinador | 5 |
| `D6.auto` | `src/lib/licenses.ts`, `src/lib/memberships.ts` | Congelar o reactivar al aprobar o dar de baja | 6 |
| `D6.notif` | sin implementar | Notificar al alumno el cambio de su suscripción | 6 |
| `D7.panel` | sin implementar | Panel institucional del alumno | 7 |
| `D8.deploy` | `db/custom.db` y `.env` | Aplicar la migración con autorización expresa | 8 |
  | `D9.escala-vert` | `src/lib/coordinator.ts` (`createUserWithRole`) | **Corregido.** El actor no administrador ya no puede usar un `institutionId` ajeno; negativa auditada como `users.create_denied` | 9 |
  | `D9.escala-institucion` | `src/lib/coordinator.ts`, filtros por `user.institutionId` | Pendiente de prueba dedicada: todavia no se verifica que pasa si un coordinador pudiera cambiar su propia institucion por otra via | Requiere autorizacion |
  | `D9.concurrencia-bajas` | `src/lib/licenses.ts` | Probar concurrencia tambien en bajas y cambios de grupo; solo se valido en aprobaciones | 9-11 |
  | `D10.lint-setstate` | `src/components/licenses-section.tsx` | **Corregido.** `react-hooks/set-state-in-effect` resuelto con estado de union discriminada | 10 |
  | `D11.entorno-cron` | `playwright.config.ts`, `tests/e2e/load-dot-env.ts` | **Corregido.** `.env` ahora se carga en el proceso de Playwright; sin eso `CRON_SECRET` llegaba vacio y el cron se autorizaba con sesion admin | 11 |
  | `D11.pg-client` | `node_modules/.prisma-pg-test/client` | El cliente de PostgreSQL para pruebas es artefacto de script, no versionado: un entorno nuevo debe ejecutar `scripts/pg-test-schema.ts` antes de las pruebas de integracion | 11 |
  | `D8.pg-migraciones` | `prisma/migrations/` | Las migraciones existentes son de SQLite; deben regenerarse para PostgreSQL como paso del despliegue. El esquema ya se verifico compatible sin cambios | Requiere autorizacion |

## Estado de las fases 9 a 12

Verificado en `tests/unit/fase-9-*.test.ts`, `tests/integration/postgres-schema.test.ts`
y `bunx playwright test`. Informe completo en
`docs/audits/MEMBERSHIPS-FASE-IX-X-XII-INFORME.md`.

Hecho:

- Auditoria estatica de los 93 handlers de API: 70 con `requirePermission`,
  14 con `getAuthContext`, 9 publicas declaradas por diseno, 0 sin declarar.
- Catalogo de permisos sin duplicados y sin operacion de concesion de roles.
- Aislamiento institucional demostrado con dos instituciones reales.
- Concurrencia en aprobacion de licencias: sin asignacion duplicada.
- Panel de entitlements consumido desde el backend, sin recalculo en cliente.
- Infraestructura de pruebas sobre PostgreSQL real, aislada y reproducible.
- Esquema validado sobre PostgreSQL: tablas, claves foraneas, UNIQUE por
  `pg_indexes`, valores por defecto, transacciones y violaciones de unicidad.
- Suite E2E completa en 18 de 18 tras corregir el entorno, no la logica.

Pendiente:

- `D8.deploy` se mantiene sin aplicar sobre ninguna base persistente, a la espera de
  autorizacion independiente.
- `D8.pg-migraciones`: regenerar migraciones para PostgreSQL al desplegar.
- `D9.escala-institucion` y `D9.concurrencia-bajas`: cobertura pendiente.
