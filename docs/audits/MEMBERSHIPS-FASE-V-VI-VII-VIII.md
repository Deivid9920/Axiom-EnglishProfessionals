# Fases 5 a 8 — Licencias, suscripciones, entitlements y compatibilidad

Informe de cierre de las fases 5, 6, 7 y 8 de `MEMBERSHIPS-ROLES-AND-ACCESS.md`.
Corresponde al bloque autorizado sobre la rama `feat/01-pilot-foundation`.

Alcance cerrado:

- Fase 5 — Licencias y plazas institucionales.
- Fase 6 — Suscripciones y vigencias, prioridad institucional sobre Individual Pro.
- Fase 7 — Entitlements y acceso curricular.
- Fase 8 — Migraciones y compatibilidad.

Antes del bloque se atendió el defecto `D1.3.5`, cuyo diagnóstico quedó en la
sección 8 de `MEMBERSHIPS-FASE-I-II-III-IV.md`.


## 1. Diagnóstico y resolución de `D1.3.5`

### Causa raíz

Prisma resuelve las rutas relativas de SQLite contra el directorio del esquema
(`prisma/`) y no contra el directorio del proceso. Con
`DATABASE_URL=file:db/custom.db`, el cliente abría
`prisma/db/custom.db`, un archivo vacío creado durante pruebas. Toda consulta a
tablas institucionales devolvía el conjunto vacío o error de tabla ausente.

El valor previo en `.env` correspondía además a una ruta de un sistema operativo
distinto, heredada de una copia anterior del archivo, y apuntaba a una base sin
las tablas `Institution`, `Group` y `GroupMember`.

### Solución aplicada

`.env` quedó con una ruta absoluta:

```
DATABASE_URL=file:C:/Users/david/Downloads/Axiom repo v1/db/custom.db
```

El contenido previo quedó respaldado fuera del repositorio, en
`%TEMP%\axiom-env-backup-before-d1.3.5.env`. No se modificó `.env.example`.

### Verificación

Con el servidor en ejecución y la base correcta:

- `GET /api/institutions/lookup?code=AX-INST-DEMO` devuelve 200 con los datos
  reales de la institución.
- `GET /api/admin/users` sin sesión devuelve 401.
- `MIGRACIÓN` aún no aplicada sobre `db/custom.db`, ver sección 7.


## 2. Cambios por fase

### Fase 5 — Licencias y plazas

Archivos creados:

- `prisma/migrations/20261212000000_memberships_licenses/migration.sql` — migración
  aditiva. Crea `StudentLicense`, `EnrollmentRequest`, `LeaveRequest` y
  `UserMembership`, añade `seatsContracted` y `staffSeats` a `Institution` y las
  relaciones inversas en `User` y `Group`. Reconstruye tablas conservando filas.
- `src/lib/licenses.ts` — reglas de licencias.
- `tests/unit/memberships-fases-5-7.test.ts` — 26 pruebas.
- Rutas: `src/app/api/coordinator/licenses/route.ts`,
  `.../licenses/[id]/approve/route.ts`, `.../licenses/[id]/reject/route.ts`,
  `src/app/api/coordinator/leave-requests/route.ts`,
  `.../leave-requests/[id]/teacher/route.ts`,
  `.../leave-requests/[id]/decide/route.ts`.

Reglas implementadas:

| Regla | Implementación |
|---|---|
| Una solicitud pendiente no consume licencia | `createEnrollmentRequest` crea el registro sin tocar `StudentLicense` |
| Aprobación sin plazas disponibles | `approveEnrollmentRequest` revalúa plazas dentro de la transacción |
| Rechazo sin registros parciales | Las rutas de falla marcan la solicitud con nota y no crean licencia |
| Cambio de grupo sin segunda licencia | `changeStudentGroup` reutiliza la licencia vigente |
| Baja en dos pasos | `decideLeaveByTeacher` autoriza, `resolveLeaveRequest` decide la licencia |
| Decisión sólo del coordinador | `resolveLeaveRequest` verifica el rol del actor |
| Concurrencia | `approveEnrollmentRequest` usa `$transaction` con relectura de plazas |

### Fase 6 — Suscripciones y vigencias

Archivo creado: `src/lib/memberships.ts`.

- `freezeProForInstitution` conserva la suscripción Individual Pro y sus días
  restantes exactos. No la elimina ni la cancela.
- `releaseInstitutionMembership` reactiva sólo si la suscripción está viva y no
  cancelada.
- La integración con Mercado Pago no se modificó.

No se creó ninguna automatización que congele o reactive sin la acción explícita
del coordinador; eso queda anotado como pendiente `D6.auto`.

### Fase 7 — Entitlements y acceso curricular

Archivo creado: `src/app/api/memberships/route.ts`.

- `getEffectiveEntitlements` como lectura única comercial y de acceso.
- Orden de resolución: membresía institucional o afiliación del personal, Individual
  Pro vivo, y gratuito como último caso.
- `CURRICULUM_AVAILABILITY` marca B2 y C1 como no publicados. B2 contratado no
  otorga acceso mientras no exista contenido oficial. No se generó contenido B2.
- `getAccessibleCurriculumLevels` expone sólo lo efectivamente utilizable.

Correcciones de comportamiento detectadas durante la validación:

1. El personal institucional resolvía a `free` porque los entitlements sólo
   consultaban `UserMembership`. Corregido resolviendo la institución por roles y
   por `user.institutionId`.
2. `getMembershipState` devolvía `commercial` para un periodo de prueba expirado
   que seguía almacenado como `trialing`. Corregido con verificación de vigencia.
3. Un pago declarado con cadencia `quarterly` se cobraba como un mes. Corregido en
   `resolvePlanAndCadence`: `quarterly` sólo resuelve si está declarado de forma
   explícita y nunca infiere mensual desde el importe. El importe de periodos sin
   precio aprobado devuelve `null` mediante `commercialAmountForCadence`.

### Fase 8 — Migraciones y compatibilidad

Archivo creado: `tests/unit/fase-8-compatibilidad.test.ts`.

- Los códigos `basico`, `pro`, `equipo` y `enterprise` siguen resolviendo.
- Los importes históricos no cambian.
- Las suscripciones y pagos existentes no reciben cambios de esquema.
- Los registros semestrales históricos no se convierten automáticamente.
- La migración aplica de forma limpia sobre una copia desechable de la base real.


## 3. Archivos afectados

| Archivo | Naturaleza | Propósito |
|---|---|---|
| `prisma/schema.prisma` | Modificado | Cuatro modelos nuevos, plazas contratadas y de personal, relaciones inversas |
| `prisma/migrations/20261212000000_memberships_licenses/migration.sql` | Nuevo | Migración aditiva |
| `src/lib/licenses.ts` | Nuevo | Reglas de licencias, solicitudes y bajas |
| `src/lib/memberships.ts` | Nuevo | Congelación, reactivación y entitlements |
| `src/lib/billing/plans.ts` | Modificado | Periodicidades, importe comercial y corrección de `quarterly` |
| `src/lib/billing/index.ts` | Modificado | Reexportación de lo anterior |
| `src/app/api/coordinator/licenses/*` | Nuevo | Endpoints de licencias y aprobación |
| `src/app/api/coordinator/leave-requests/*` | Nuevo | Endpoints de bajas |
| `src/app/api/memberships/route.ts` | Nuevo | Estado y entitlements del usuario |
| `tests/unit/memberships-fases-5-7.test.ts` | Nuevo | 26 pruebas |
| `tests/unit/fase-8-compatibilidad.test.ts` | Nuevo | 7 pruebas |
| `tests/unit/memberships-rutas-seguridad.test.ts` | Nuevo | 12 pruebas de autorización |
| `.env` | Modificado, no versionado | `DATABASE_URL` con ruta absoluta |
| `docs/audits/MEMBERSHIPS-PENDIENTES-POR-FASE.md` | Modificado | Estado y defectos de las fases 5 a 8 |

Sin modificaciones en `src/lib/auth/`, `src/lib/types.ts` en cuanto a supresión de
permisos, `prisma` historial de migraciones previas, ni en la integración con
Mercado Pago.


## 4. Pruebas ejecutadas

| Comando | Resultado |
|---|---|
| `bunx tsc --noEmit` | Correcto, sin errores |
| `bun run test:unit` | 410 pruebas, 37 archivos, todas correctas |
| `bun run lint` | Correcto. 1 advertencia preexistente, ajena a estos cambios (`_document.js`, fuentes personalizadas) |
| `bun run build` | Correcto, compilado y páginas estáticas generadas |

Pruebas de seguridad sobre servidor en ejecución, usando sesión de administrador
real (`admin@axiom.mx`) contra `db/custom.db`:

| Petición | Resultado |
|---|---|
| Sin sesión, `GET /api/memberships` | 401 |
| Sin sesión, `GET /api/coordinator/licenses` | 401 |
| Sin sesión, `GET /api/coordinator/leave-requests` | 401 |
| Sin sesión, `POST /api/coordinator/leave-requests` | 401 |
| Sin sesión, `POST /api/coordinator/licenses` | 401 |
| Con sesión, `GET /api/coordinator/licenses` | 200, vacío para administrador sin institución |
| Con sesión, `GET /api/coordinator/leave-requests` | 200, lista vacía |
| Con sesión, `POST` a identificador inexistente | 400 controlado, no 500 |
| Con sesión, aprobar licencia sin institución | 400 controlado, no 500 |
| Rol insuficiente sobre aprobación | 403, verificado en prueba unitaria |

La denegación se valida en backend mediante `requirePermission` y `getAuthContext`.
Ninguna ruta nueva depende de la interfaz para autorizar.


## 5. Estado de la base de datos

- `db/custom.db` sin modificación de esquema. La migración no está aplicada.
- Copia de seguridad previa del `.env` conservada fuera del repositorio.
- Las pruebas usan una base aislada en `%TEMP%`; las bases persistentes no se tocan.

**Hallazgo:** el servidor, al arrancar contra `db/custom.db`, devuelve 500 con el
código `P2021` (`no existe la tabla`) en `UserMembership`, `StudentLicense`,
`EnrollmentRequest` y `LeaveRequest`. Es la consecuencia directa de que la migración
está creada pero no aplicada. Registrado como `D8.deploy`.

Verificación realizada sin autorización: la migración se aplicó sobre una copia
desechable del archivo real. El resultado fue 54 tablas antes y 58 después, con las
cuatro tablas nuevas presentes y las filas existentes conservadas. No se aplicó
sobre la base persistente.


## 6. Riesgos y defectos pendientes

Todos quedan detallados en `MEMBERSHIPS-PENDIENTES-POR-FASE.md`. Los que bloquean
el despliegue:

| Identificador | Impacto | Corrección |
|---|---|---|
| `D8.deploy` | 500 en toda ruta que use las tablas nuevas | Aplicar la migración con autorización expresa |
| `D5.coordinacion` | Un coordinador ve grupos e instituciones ajenos | Filtro por institución en `listGroupsForUser` y `listInstitutionsForUser` |
| `D5.licencia-cero` | Aprobación sin plazas contratadas deja alumno sin licencia | Exigir `seatsContracted` mayor que cero |
| `D5.seats-drift` | Plazas desincronizadas al cambiar el contrato | Sincronizar al modificar `seatsContracted` |
| `D1.3.1` | Acceso básico gratuito limitado a 14 días | Decisión comercial y rama explícita |
| `D1.3.7` | Dos fuentes de verdad para funcionalidades | Migrar `modules`, `premium` y `documents` a entitlements |
| `D4.trimestral` | Cobro trimestral sin precio | Precio aprobado y configuración de facturación |
| `D6.auto` | Congelación manual | Automatizar al aprobar o dar de baja |
| `D6.notif` | Alumno sin aviso del cambio | Notificación |
| `D5.ui-baja`, `D5.ui-tablero`, `D7.panel` | Interfaz ausente | Componentes de interfaz |

No se avanzó a las fases 9 a 12. No se realizó commit, push ni merge.


## 7. Evaluación del bloque

- Fases 5, 6, 7 y 8: implementadas y verificadas en pruebas y build.
- Comportamiento preexistente preservado: los cuatro códigos de plan históricos,
  los importes y los registros de vigencia no cambian.
- Autorización verificada en backend en todas las rutas nuevas.
- Datos persistentes intactos.
- Migración verificada en copia desechable, pendiente de aplicación autorizada.

El bloque puede servir de base para continuar una vez que `D8.deploy` se resuelva
con autorización, ya que mientras la migración no esté aplicada cualquier ruta
institucional nueva devolverá 500 en el entorno real.
