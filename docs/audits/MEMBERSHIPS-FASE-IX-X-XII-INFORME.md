# Informe de cierre — Fases IX a XII de MEMBERSHIPS-ROLES-AND-ACCESS

Alcance documentado: fases 9 (seguridad, autorizacion y aislamiento), 10 (interfaces
comerciales), 11 (pruebas y validacion integral) y 12 (documentacion, evaluacion y
formalizacion), mas la infraestructura de pruebas sobre PostgreSQL real.

Estado general: fases 9, 10 y 11 completadas y verificadas. Fase 12 completada con este
informe. Pendiente unico bloqueante para produccion: `D8.deploy` (aplicar la migracion
`20261212000000_memberships_licenses` sobre la base persistente), que requiere
autorizacion independiente y no fue ejecutada.

Sin commits, sin push, sin merge y sin operaciones destructivas sobre bases de datos
persistentes.

---

## 1. Fase 9 — Seguridad, autorizacion y aislamiento institucional

### 1.1 Auditoria estatica de todas las rutas de API

Se creyo [scripts/audit-route-guards.ts](/c:/Users/david/Downloads/Axiom repo v1/scripts/audit-route-guards.ts),
un analizador estatico reutilizable que recorre `src/app/api`, extrae cada handler y
comprueba si invoca `requirePermission`, `getAuthContext` o esta declarada como publica
por diseno antes de cualquier acceso a la base de datos.

Resultado de la ejecucion: 93 handlers en 60 archivos.

| Clasificacion | Cantidad |
| --- | --- |
| `requirePermission` | 70 |
| `getAuthContext` | 14 |
| Publicas por diseno (declaradas) | 9 |
| No declaradas | 0 |

Las 9 rutas publicas quedaron declaradas explicitamente con su justificacion, en dos
categorias: `PUBLIC_BY_DESIGN` (login, recuperacion de contrasena, webhook de Mercado
Pago — protegido por `verifyMpSignature` —, consulta publica de folio, captacion de
contacto comercial, salud del servicio) y `ENV_GATED` (`dev-success` de sandbox, que solo
opera con `NODE_ENV` de desarrollo y `ENABLE_DEV_BILLING=true`).

Nota sobre el archivo: contiene caracteres con mojibake heredado del repositorio
(p. ej. `Ã³` error tipografico de codificacion en comentarios previos). No se corrigio
porque queda fuera del alcance y modificar comentarios ajenos al cambio debilita la
revision del diff.

### 1.2 Catalogo de permisos y perfiles efectivos

[tests/unit/fase-9-seguridad.test.ts](/c:/Users/david/Downloads/Axiom repo v1/tests/unit/fase-9-seguridad.test.ts),
9 pruebas:

- No existen permisos duplicados en el catalogo.
- Todo permiso asignado a un rol existe en el catalogo.
- `STUDENT` no posee ningun permiso administrativo.
- `MAESTRO` no posee `licenses.manage`.
- `COORDINADOR` posee `licenses.manage` y `enrollment.review` pero no
  `admin.plans.write` ni `admin.users.write`.
- `ADMIN` conserva alcance global.
- Ningun rol puede otorgarse a si mismo roles ni permisos: el catalogo no contiene
  `roles.grant` ni `permissions.grant`. La concesion de roles no es una operacion
  exponible por API.

### 1.3 Vector de acceso horizontal corregido

`createUserWithRole` en [src/lib/coordinator.ts](/c:/Users/david/Downloads/Axiom repo v1/src/lib/coordinator.ts)
aceptaba cualquier `institutionId` sin verificar que el actor perteneciera a esa
institucion. Un coordinador podia inscribir usuarios en una institucion ajena solo
adivinando el identificador.

Correccion aplicada: los actores que no son `ADMIN` deben tener
`user.institutionId === opts.institutionId`. En caso de negativa se registra el evento de
auditoria `users.create_denied`.

La validacion ocurre en el servicio (`src/lib/`), no en la interfaz, por lo que aplica
tambien a solicitudes directas al backend.

### 1.4 Aislamiento institucional con datos reales

[tests/unit/fase-9-aislamiento.test.ts](/c:/Users/david/Downloads/Axiom repo v1/tests/unit/fase-9-aislamiento.test.ts),
5 pruebas sobre dos instituciones reales creadas en la base de pruebas:

- Un coordinador no puede renombrar el grupo de otra institucion.
- Un coordinador no puede crear usuarios en otra institucion.
- Quien no es miembro no puede leer las metricas del grupo.
- Un coordinador solo lista sus propios grupos.
- Las solicitudes de matricula se bloquean entre instituciones.

### 1.5 Concurrencia en licencias y matriculas

[tests/unit/fase-9-concurrencia.test.ts](/c:/Users/david/Downloads/Axiom repo v1/tests/unit/fase-9-concurrencia.test.ts),
2 pruebas:

- Con 1 lugar contratado y 5 aprobaciones simultaneas, exactamente 1 licencia queda
  asignada y 0 solicitudes permanecen pendientes. No hay asignacion duplicada.
- Las solicitudes pendientes no consumen lugares: el conteo de disponibles solo baja al
  aprobar.

---

## 2. Fase 10 — Interfaces comerciales y experiencia de usuario

### 2.1 Pagina comercial y entitlements

Se verifico que [src/components/plans-view.tsx](/c:/Users/david/Downloads/Axiom repo v1/src/components/plans-view.tsx)
presenta las cuatro modalidades con los precios reales que ya existen en el sistema
(Basico, Individual Pro, Equipos, Institucional/Enterprise). No se inventaron precios.

Se creo [src/components/entitlements-panel.tsx](/c:/Users/david/Downloads/Axiom repo v1/src/components/entitlements-panel.tsx),
que consume `GET /api/memberships` como fuente unica de verdad. El panel no recalcula
nada en el cliente: muestra origen, niveles accesibles y el aviso de que B2 esta
contratado pero aun no publicado.

Se integro el panel en la vista de planes.

### 2.2 Licencias y matriculas en el panel del coordinador

Se creo [src/components/licenses-section.tsx](/c:/Users/david/Downloads/Axiom repo v1/src/components/licenses-section.tsx),
con resumen de lugares, solicitudes pendientes con aprobacion y rechazo, y el listado de
licencias. Se integro en [src/components/coordinator-view.tsx](/c:/Users/david/Downloads/Axiom repo v1/src/components/coordinator-view.tsx)
antes del bloque de creacion de grupos.

Se verifico que las restricciones comerciales se respetan en la interfaz: Equipos no
ofrece administracion institucional; Coordinadores y Maestros pertenecen exclusivamente
al modelo institucional; Enterprise no concede B2, C1 ni funcionalidades Pro
automaticamente.

Durante el desarrollo se detecto y corrpuso un error de lint introducido:
`react-hooks/set-state-in-effect`, causado por un `setLoading(true)` sincrono dentro de un
efecto. Se refactorizo a un unico estado de union discriminada
(`fase: 'cargando' | 'listo' | 'error'`) para que los indicadores de carga y error sean
resultado de operaciones y no valores inicializados en el efecto.

---

## 3. Infraestructura de pruebas sobre PostgreSQL real

### 3.1 Diagnostico previo

`prisma/schema.prisma` declara `provider = "sqlite"`. PostgreSQL es el motor previsto
para el despliegue definitivo, pero el proyecto sigue operando sobre SQLite y no se
cambio el proveedor: esa decision requiere autorizacion expresa y una evaluacion de
impacto, y no se tomo aqui.

Compatibilidad del esquema con PostgreSQL, verificada sobre el archivo real:

- Los campos `Json` se modelan como `String`, no como tipos nativos. No hay incompatibilidad.
- No existen campos `enum`.
- No se usa `autoincrement` ni `dbgenerated`.
- Los valores por defecto son escalares de texto o booleanos.
- `onDelete: Cascade` es soportado.
- Mas de 100 relaciones con clave foranea declaran su `onDelete`.

Conclusion: el esquema completo es compatible con PostgreSQL sin cambios. Las migraciones
existentes estan generadas para SQLite y **no** se aplican directamente sobre PostgreSQL;
se usa `prisma db push` sobre una copia del esquema en la base de prueba.

### 3.2 Infraestructura aislada

Dependencias agregadas como `devDependencies` (con Bun, conservando `bun.lock`):
`testcontainers@12.2.2` y `@testcontainers/postgresql@12.2.2`. Se actualizo `package.json`
con el script `test:integration`.

Archivos creados:

- [scripts/pg-test-schema.ts](/c:/Users/david/Downloads/Axiom repo v1/scripts/pg-test-schema.ts):
  copia `prisma/` a `node_modules/.prisma-pg-test/schema`, modifica unicamente provider,
  URL y salida del generador, y ejecuta `prisma db push --accept-data-loss`. El esquema
  original nunca se modifica.
- [tests/postgres-container.ts](/c:/Users/david/Downloads/Axiom repo v1/tests/postgres-container.ts):
  ciclo de vida del contenedor (`postgres:16-alpine`) con credenciales exclusivas de
  prueba (`axiom_test`) y `assertDockerAvailable`, que falla con un mensaje accionable en
  lugar de degradar silenciosamente a SQLite.
- [vitest.integration.config.ts](/c:/Users/david/Downloads/Axiom repo v1/vitest.integration.config.ts):
  configuracion separada, porque `vitest.config.ts` solo recoge `tests/unit/**` y levanta
  la base SQLite aislada.
- [docker-compose.test.yml](/c:/Users/david/Downloads/Axiom repo v1/docker-compose.test.yml):
  instancia de depuracion manual en el puerto 5433 (para no colisionar con un 5432 local),
  con credenciales dedicadas, healthcheck, perfil `manual` y limpieza con `down -v`.

### 3.3 Hallazgo sobre el cliente generado

El cliente de Prisma generado para SQLite rechaza en el motor cualquier URL que no
empiece por `file:`, y esa restriccion no se puede sobreescribir en tiempo de ejecucion:
`error validating datasource db: the URL must start with the protocol file:`.

Solucion: generar un cliente dedicado para PostgreSQL en una ruta estable
(`node_modules/.prisma-pg-test/client`) e importarlo dinamicamente en las pruebas de
integracion. El cliente de desarrollo sigue siendo el de SQLite.

### 3.4 Validacion del esquema real

[tests/integration/postgres-schema.test.ts](/c:/Users/david/Downloads/Axiom repo v1/tests/integration/postgres-schema.test.ts),
7 pruebas ejecutadas sobre PostgreSQL real:

- Creacion de tablas, incluidas las cuatro tablas de membresias.
- Claves foranea.
- Restricciones UNIQUE, verificadas mediante `pg_indexes`: Prisma emite
  `CREATE UNIQUE INDEX`, y ese tipo de restriccion **no** aparece como `UNIQUE` en
  `information_schema.table_constraints`. Verificarlo por ahi habria dado un falso
  negativo.
- Valores por defecto.
- Inserciones reales de filas.
- Transaccion con rollback.
- Violacion de UNIQUE al insertar un correo duplicado.

Resultado: 7 de 7 aprobadas.

### 3.5 Confirmacion de bases persistentes intactas

Verificado despues de todas las ejecuciones: `db/custom.db` conserva 54 tablas, 1
institucion, 14 usuarios, 6 suscripciones y 1 pago. No quedaron contenedores de
Testcontainers residuales. La migracion `20261212000000_memberships_licenses` no fue
aplicada sobre ninguna base persistente.

---

## 4. Fase 11 — Pruebas y validacion integral

Comandos ejecutados y resultados reales:

| Comando | Resultado |
| --- | --- |
| `bunx tsc --noEmit` | Correcto, sin errores |
| `bun run lint` | Codigo 0; 1 advertencia preexistente en `_document.js` no relacionada |
| `bun run test:unit` | 426 pruebas aprobadas |
| `bun run test:integration` | 7 pruebas aprobadas sobre PostgreSQL real |
| `bun run build` | Compilacion correcta |
| `bunx playwright test` | 18 pruebas aprobadas |

### 4.1 Defecto del entorno de pruebas detectado durante la validacion

La prueba `R30: cobro automatico de la renovacion` fallaba con un mensaje enganoso:
`Expected value: 200 / Received array: [401, 403]`.

Diagnostico: el spec usa la sesion de administrador del `storageState`, y
[playwright.config.ts](/c:/Users/david/Downloads/Axiom repo v1/playwright.config.ts) pasaba
al servidor `CRON_SECRET: process.env.CRON_SECRET ?? ''`. Bun inyecta `.env` en
`bun run dev`, pero no en el proceso que ejecuta `playwright test`, de modo que la
variable llegaba vacia.

Con el secreto vacio, la ruta `/api/billing/cron/renewals` omite la validacion de cron y
cae en `requirePermission('admin.plans.write')`. Como la peticion llevaba la cookie de
administrador, quedaba autorizada y devolvia 200 en lugar de 401 o 403.

Clasificacion: defecto del entorno de pruebas, **no** una regresion del sistema. La
logica de la ruta es correcta — con secreto incorrecto devuelve 401 antes de evaluar
cualquier sesion — y en CI el secreto si se genera
(`openssl rand -hex 32 >> $GITHUB_ENV`), por lo que el comportamiento medido localmente
no correspondia al que se mide en la integracion continua.

Correccion: se creyo [tests/e2e/load-dot-env.ts](/c:/Users/david/Downloads/Axiom repo v1/tests/e2e/load-dot-env.ts),
que carga `.env` en el proceso de Playwright sin sobreescribir variables ya definidas, y
se invoco tanto desde la configuracion como desde el spec. No se altero la logica de
autorizacion ni el valor de ningun secreto.

Con la correccion la suite completa queda en 18 de 18.

### 4.2 Cobertura y entornos

- Unitarias: sin dependencia de base de datos persistente; usan base temporal aislada.
- Integracion: sobre PostgreSQL real mediante contenedores desechables.
- E2E: sobre la base temporal del entorno E2E, con el esquema real aplicado.
- La compatibilidad con SQLite se conserva: no se cambio el proveedor de Prisma y las
  pruebas unitarias siguen ejecutandose sobre SQLite.

Pendiente de cobertura en entorno integrado real: todo lo que dependa de las tablas de
membresias sobre la base persistente de desarrollo. Es el defecto `D8.deploy`.

---

## 5. Fase 12 — Evaluacion final

### 5.1 Implementado y verificado

- Auditoria estatica de las 93 rutas de API con todas las publicas declaradas.
- Catalogo de permisos sin duplicados y asignado solo a roles existentes.
- Prevencion de escalamiento de privilegios por el catalogo, sin operacion de concesion
  de roles expuesta.
- Correccion del acceso horizontal en la creacion de usuarios por coordinador.
- Aislamiento institucional verificado entre dos instituciones reales.
- Concurrencia en aprobacion de licencias: sin asignacion duplicada.
- Asignacion, disponibilidad, liberacion y control de licencias (fases 5-8, verificadas
  en su propio informe).
- Panel de entitlements consumido desde el backend sin recalculo en cliente.
- Seccion de licencias y matriculas en el panel del coordinador.
- Infraestructura de pruebas sobre PostgreSQL real, aislada y reproducible.
- Esquema validado sobre PostgreSQL: tablas, claves foraneas, UNIQUE, valores por
  defecto, transacciones, violaciones de unicidad.

### 5.2 Pendiente de configuracion o despliegue

- `D8.deploy`: aplicar la migracion `20261212000000_memberships_licenses` sobre
  `db/custom.db`. Mientras no se aplique, las rutas institucionales que leen
  `UserMembership`, `StudentLicense`, `EnrollmentRequest` y `LeaveRequest` devuelven 500
  con `P2021` sobre la base de desarrollo persistente. Requiere autorizacion expresa.
- Migraciones de PostgreSQL para despliegue: el esquema es compatible, pero las
  migraciones existentes estan generadas para SQLite y deben regenerarse para PostgreSQL
  como paso propio del despliegue.

### 5.3 Pendiente de decision comercial

- Precio del periodo trimestral: sigue bloqueado para cobros. No se habilito ninguna
  configuracion de facturacion trimestral ni se invento un importe.

### 5.4 Pendiente de contenido curricular

- B2 y C1: preparados en arquitectura y entitlements, sin contenido didactico. No se
  genero material ni se habilito el nivel.

### 5.5 Defectos corregidos en este bloque

- Vector de acceso horizontal en `createUserWithRole`.
- Aislamiento incompleto en la limpieza de la base de pruebas (faltaban las cuatro
  tablas de membresias), que permitia fuga de datos entre pruebas.
- Error de lint `react-hooks/set-state-in-effect` en la seccion de licencias.
- Configuracion del entorno E2E que impedia medir correctamente la autorizacion del cron.

### 5.6 Riesgos residuales

- La autorizacion se aplica en el backend, pero la verificacion de pertenencia a
  institucion se apoya en `user.institutionId`. Si un coordinador pudiera cambiar su
  propia institucion por otra via, la barrera se perderia. No se encontro esa via, pero
  conviene una prueba dedicada antes de produccion.
- El cliente de Prisma para PostgreSQL se genera en una ruta dentro de `node_modules`, de
  modo que es un artefacto reproducibles por script pero no versionado: un entorno nuevo
  debe ejecutar el script antes de las pruebas de integracion.
- La validacion de concurrencia cubre aprobacion de licencias; queda pendiente el mismo
  rigor sobre bajas y cambios de grupo simultaneos.

---

## 6. Requisitos para habilitar produccion

1. Autorizacion y aplicacion controlada de `D8.deploy` sobre la base objetivo, con copia
   de seguridad previa.
2. Regeneracion de las migraciones para PostgreSQL y verificacion desde esquema vacio y
   desde estados historicos compatibles.
3. `CRON_SECRET` configurado en el entorno de produccion.
4. Regeneracion del cliente de PostgreSQL de pruebas en cualquier entorno nuevo.
5. Prueba dedicada contra el cambio de institucion de un coordinador.
6. Prueba de concurrencia sobre bajas y cambios de grupo.

---

## 7. Estado de Git y bases de datos

- Sin commits, sin push y sin merge.
- Sin operaciones destructivas. Ninguna base persistente fue modificada, migrada ni
  sembrada.
- Las pruebas que requieren modificar el esquema o los datos usan bases temporales
  aisladas bajo `%TEMP%` o contenedores desechables.
- `db/custom.db` intacta: 54 tablas, 1 institucion, 14 usuarios, 6 suscripciones, 1 pago.
- Sin secretos introducidos en codigo, pruebas, documentos ni registros.
- Sin rastros de autoria automizada en codigo, documentacion ni mensajes de commit.