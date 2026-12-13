# Auditoría de membresías, roles y acceso — Fases 1 a 4

Documento rector: `MEMBERSHIPS-ROLES-AND-ACCESS.md`. Este informe cubre la Fase 1
(auditoría), la Fase 2 (modelo arquitectónico objetivo), la Fase 3 (roles y
permisos) y la Fase 4 (catálogo comercial y precios). Las fases 5 a 12 quedan
pendientes de ejecución.

Las restricciones de las fases 1 a 4 no autorizaban migraciones destructivas ni
creación de modelos nuevos, por lo que la Fase 2 se entregó como arquitectura
objetivo documentada y la Fase 3 como ampliación aditiva del catálogo de
permisos más la corrección de los defectos demostrables sin cambio de esquema.



## 1. Fase 1 — Inventario de la infraestructura comercial y de autorización

### 1.1 Componente existente y funcional

Autorización:

- `Role`, `Permission`, `RolePermission` y `UserRole` en `prisma/schema.prisma`
  (líneas 113 a 151). RBAC global, sin contexto institucional.
- `ROLES`, `PERMISSIONS` y `ROLE_PERMISSIONS` en `src/lib/types.ts` (líneas 4 a
  158). Administrador recibe la lista explícita completa, no un comodín.
- `requirePermission` en `src/lib/auth/index.ts` (línea 261) y `hasPermission`
  con denegación por defecto: toda negación queda registrada mediante el evento
  de auditoría `rbac.deny` con `requestId`.

Instituciones y grupos:

- `Institution` (`prisma/schema.prisma:66`) con `verificationCode` único, estado
  `PENDING` o `VERIFIED`, `verifiedAt` y `requestedById`.
- `Group` (`prisma/schema.prisma:1178`) con `coordinatorId` obligatorio e
  `institutionId` opcional.
- `GroupMember` (`prisma/schema.prisma:1195`) con `roleInGroup` y restricción
  `@@unique([groupId, userId])`.
- `createInstitution`, `verifyInstitution`, `listInstitutionsForUser`,
  `lookupInstitutionByCode`, `getGroupMetrics` en `src/lib/coordinator.ts`.
- Seis rutas de API bajo `src/app/api/coordinator/` y
  `src/app/api/admin/institutions/verify`.

Facturación:

- `Plan` (`prisma/schema.prisma:223`), `Subscription` (247), `Payment` (277).
- `PLAN_CONFIG`, `ANNUAL_ANCHORS`, `resolvePlanAndCadence`,
  `computeAnnualBonusDays`, `computeRenewalAnchor`, `computeRenewalNotice` en
  `src/lib/billing/plans.ts`.
- `checkFeatureAccess`, `checkSessionLimit`, `getUserSubscription`,
  `getEffectivePlan` en `src/lib/billing/index.ts`.
- Integración de Mercado Pago completa: preferencia de pago, preaprobación,
  webhooks, conciliación y reintentos con retroceso.

Interfaz:

- `src/components/coordinator-view.tsx`: gestión completa para `COORDINADOR` y
  `ADMIN`, sólo lectura para `MAESTRO`, con segregación efectiva mediante
  `canManage` calculado en el cliente y verificado en el servidor.
- `src/components/admin-users-view.tsx`: alta de usuarios con rol.
- `src/components/plans-view.tsx`: catálogo comercial y cambio de periodicidad.

Pruebas:

- 33 archivos de prueba unitaria, 354 casos en total (352 previos y 2 añadidos
  en esta fase).

### 1.2 Componente ausente

- No existe modelo de licencia de estudiante, matrícula institucional, plaza,
  solicitud de incorporación ni solicitud de baja. Todo el sistema de licencias
  de la Fase 5 está por construir.
- No existen enumeraciones en Prisma: `status`, `cadence`, `roleInGroup` y
  `Plan.code` son cadenas con validación en comentarios y en el código.
- No existen periodicidades `quarterly` ni `semiannual`.
- No existe precio por periodicidad, por licencia ni por servicio adicional.
- No existe aislamiento por institución en el acceso a grupos.
- No existe representación de contrato institucional ni de entitlements por
  contrato.

### 1.3 Defectos detectados

Cada defecto se registra con su ubicación exacta y la forma de corregirlo.

#### 1.3.1 El acceso básico gratuito depende de una prueba de 14 días

Ubicación: `src/lib/auth/index.ts`, dentro de `registerUser`, donde la cuenta
nueva recibe una suscripción `basico` con `status` `trialing` y
`currentPeriodEnd` a 14 días; y `src/lib/billing/index.ts`, línea 89, donde
`checkFeatureAccess` rechaza cualquier consulta cuando la suscripción está
`trialing` y el periodo ya venció.

Efecto: un usuario que no paga pierde el acceso a las funciones básicas dos
semanas después de registrarse. Contradice la sección 2.1 del documento rector,
que exige que el acceso gratuito siga siendo funcional y no dependa de una
suscripción de pago.

Corrección posible: crear la suscripción `basico` con estado `active` y sin
fecha de vencimiento, o añadir en `checkFeatureAccess` una rama que trate el
plan `basico` como gratuito permanente. Ambas opciones cambian el sentido
comercial del trial, que no está definido en el documento, por lo que queda
pendiente de decisión y no se modificó.

#### 1.3.2 Los coordinadores y maestros dados de alta quedaban sin institución

Ubicación: `src/lib/coordinator.ts`, `createUserWithRole`, que invocaba
`registerUser` sin código de institución.

Efecto: el panel de administración podía crear un coordinador o un maestro sin
afiliación institucional, dejando sin efecto el aislamiento por institución que
exige la sección 3.6. Corregido en esta fase.

#### 1.3.3 El listado de grupos no aplica aislamiento institucional

Ubicación: `src/lib/coordinator.ts`, `listGroupsForUser`, línea 340, que filtra
únicamente por `coordinatorId` o por pertenencia como maestro.

Efecto: la visibilidad depende de quién creó el grupo, no de la institución. No
se corrige en esta fase porque la correción definitiva depende del modelo de
licencias y matrícula de la Fase 5.

#### 1.3.4 Cualquier coordinador ve todas las instituciones verificadas

Ubicación: `src/lib/coordinator.ts`, `listInstitutionsForUser`, línea 88, que
devuelve todas las instituciones con estado `VERIFIED` a cualquier usuario no
administrador.

Efecto: exposición de nombres y códigos de instituciones ajenas. Corrección:
restringir la consulta a las instituciones vinculadas con el actor cuando el
solicitante no es administrador. No corregido en esta fase por depender de la
definición de la afiliación institucional del coordinador.

#### 1.3.5 La base de datos activa está desactualizada

Ubicación: `.env`, variable `DATABASE_URL`, con el valor
`file:/home/z/my-project/axiom-v7-extracted/db/custom.db`. En Windows esa ruta
resuelve a `C:\home\z\my-project\axiom-v7-extrupted\db\custom.db`, copia con 49
tablas que no incluye `Institution`, `Group` ni `GroupMember`.

Efecto comprobado: `GET /api/institutions/lookup` devuelve 500 con el error
`The table main.Institution does not exist in the current database`, y las
rutas de coordinación fallan igual. La copia del repositorio
(`db/custom.db`, 1212416 bytes) sí contiene las 54 tablas del esquema vigente.

Corrección: apuntar `DATABASE_URL` a la base vigente y sincronizar su esquema.
No ejecutado porque la operación afecta datos persistentes y requiere
autorización expresa.

#### 1.3.6 El archivo de tipo de `plan` no identifica la periodicidad trimestral

Ubicación: `src/lib/billing/plans.ts`, donde las firmas de
`resolvePlanAndCadence` y `computeRenewalAnchor` sólo aceptaban `monthly` y
`annual`.

Efecto: la regla 4.9 exige mensual, trimestral y anual como únicas
periodicidades activas. Parcialmente corregido en esta fase con la
infraestructura de periodicidades; la interfaz y la resolución de importes
trimestrales quedan pendientes de los precios por periodicidad.

#### 1.3.7 `professionalStudioEnabled` funciona como único representante de derechos

Ubicación: `src/lib/billing/plans.ts` (configuración) y las rutas
`src/app/api/modules`, `src/app/api/premium/drafts`,
`src/app/api/premium/report`, `src/app/api/premium/review-item` y
`src/app/api/documents`.

Efecto: la sección 7.1 del documento rector indica que una bandera booleana no
debe ser el único representante de los derechos contratados. El mecanismo se
conserva porque es el vigente y su sustitución corresponde a la Fase 7.

### 1.4 Dependencias

- La Fase 5 (licencias y plazas) no tiene ningún modelo sobre el que apoyarse.
- Las Fases 6 y 7 (suscripciones y entitlements) dependen de la Fase 5.
- La corrección de los defectos 1.3.1, 1.3.3 y 1.3.4 requiere decisiones
  comerciales y de modelo que exceden el alcance de las fases 1 a 4.
- La Fase 8 (migraciones) debe absorber el historial sin periodo semestral, ya
  que no existen registros con esa periodicidad.

### 1.5 Reutilizable y ampliable

- Todo el RBAC existente se reutiliza: los permisos nuevos se añadieron al
  catálogo sin alterar los vigentes.
- `lib/coordinator.ts` se amplió en lugar de duplicarse.
- `Plan`, `Subscription` y `Payment` no se modificaron.
- Mercado Pago no se sustituyó.
- `PLAN_CONFIG` se amplió sólo con constantes de periodicidad.



## 2. Fase 2 — Arquitectura objetivo

### 2.1 Separación de conceptos

| Concepto | Representación actual | Estado |
|---|---|---|
| Identidad del usuario | `User` | Correcto |
| Rol global | `UserRole` + `Role` | Correcto, sin contexto institucional |
| Relación con institución | `User.institutionId` y `Institution.requestedById` | Parcial: cubre alumnos; coordinadores y maestros sin vinculación explícita |
| Participación en grupo | `GroupMember.roleInGroup` | Correcto |
| Grupo académico | `Group.coordinatorId` + `institutionId` | Correcto, con aislamiento por creador |
| Plan comercial | `Plan` + `PLAN_CONFIG` | Correcto |
| Suscripción | `Subscription` con `cadence` y `status` | Correcto |
| Pago | `Payment` + Mercado Pago | Correcto |
| Licencia de estudiante | No existe | Ausente, Fase 5 |
| Matrícula institucional | No existe | Ausente, Fase 5 |
| Solicitud de incorporación o baja | No existe | Ausente, Fase 5 |
| Entitlement | `checkFeatureAccess` sobre banderas del plan | Parcial, Fase 7 |
| Contrato institucional | No existe | Ausente |

### 2.2 Decisión sobre `UserRole` contextual

La sección 3.6 pide que una persona pueda tener roles distintos en
organizaciones diferentes sin duplicar cuentas. `UserRole` hoy es global y sin
ámbito.

Decisión tomada: mantener `UserRole` como rol global de plataforma y representar
el contexto institucional mediante la relación del usuario con la institución,
no mediante duplicación de roles. El documento exige un único rol efectivo por
cuenta en las reglas transversales (los coordinadores y maestros no consumen
licencias de estudiante y sus límites se definen por contratación), de modo que
un modelo de roles con ámbito múltiple introduciría ambigüedad comercial sin un
requisito real demostrado. Un usuario que necesite roles distintos en
instituciones distintas usa cuentas separadas.

No se modifica `UserRole` en esta fase. Si la Fase 5 detecta un caso real que
lo justifique, se reevaluará con evidencia.

### 2.3 Representación de matrícula frente a pertenencia a grupo

`GroupMember` representa pertenencia a un grupo académico y no consumirá
licencia. La matrícula institucional se representará en la relación del
alumno con la institución, y la licencia como entidad propia asociada a esa
relación, de forma que cambiar de grupo no implique nueva licencia y la salida
de un grupo no implique su liberación automática (reglas 4.3 y 4.4). Este
diseño queda registrado para la Fase 5 y no se implementa todavía.

### 2.4 Relación entre contrato, plan y funcionalidades

`Plan` describe la modalidad comercial y sus banderas de funcionalidad. El
contrato institucional añadirá cantidad de licencias, niveles curriculares
incluidos y servicios adicionales sin modificar `Plan`. Los entitlements se
resolverán combinando plan y contrato, con prioridad del contrato institucional
sobre el plan individual cuando existan ambos (regla 4.1).

### 2.5 Estados

Suscripción: `active`, `past_due`, `canceled`, `trialing`. Se conservan los
cuatro. No se introduce estado semestral.

Licencia: por definir en la Fase 5. El diseño propuesto es
`disponible`, `asignada`, `liberada`, `suspendida`, con la restricción de que
una solicitud pendiente nunca consuma plaza.



## 3. Fase 3 — Roles y permisos

### 3.1 Permisos añadidos

Cuatro permisos nuevos, calculados a partir de las responsabilidades descritas
en las secciones 3.1 a 3.4 del documento rector:

| Permiso | Administrador | Coordinador | Maestro | Alumno institucional |
|---|---|---|---|---|
| `licenses.manage` | Sí | Sí | No | No |
| `enrollment.request` | No | Sí | No | Sí (pendiente de ruta) |
| `enrollment.review` | Sí | Sí | Sí | No |
| `institution.members.read` | Sí | Sí | Sí | No |

Ubicación: `src/lib/types.ts`. Los permisos vigentes no se modificaron, de modo
que ninguna ruta existente cambia de comportamiento. La denegación por defecto
se mantiene: un permiso que no esté en la lista del rol se rechaza en el
servidor y se audita.

Todavía no existen rutas que consuman los permisos nuevos; las rutas
correspondientes pertenecen a la Fase 5. Catálogo y asignación quedan listos
para esa fase.

### 3.2 Delimitación verificada

- Administrador: conserva `institutions.verify`, `admin.users.read`,
  `admin.users.write` y el resto de permisos administrativos. No recibe
  `groups.manage` por defecto en el catálogo conceptual del documento, pero sí
  lo mantiene en la implementación para no retirar una capacidad operativa
  existente. Diferencia registrada.
- Coordinador: `groups.read`, `groups.manage`, `groups.progress.read`,
  `users.create`, más los tres permisos nuevos. No recibe `admin.*`.
- Maestro: `groups.read`, `groups.progress.read` y `institution.members.read`
  y `enrollment.review` para autorizar salidas. Sigue sin `groups.manage`.
- Alumno institucional y usuario normal: comparten el catálogo de `STUDENT`,
  que no incluye permisos de grupos ni de institución. La separación entre
  alumno institucional y usuario normal se hará efectiva por la relación con la
  institución y la licencia, no por permisos distintos.

### 3.3 Corrección aplicada: afiliación institucional en el alta

`createUserWithRole` en `src/lib/coordinator.ts` acepta ahora `institutionId` y
lo propaga a `registerUser` mediante el código de verificación, rechazando
instituciones inexistentes o pendientes antes de crear la cuenta. La ruta
`src/app/api/admin/users/route.ts` envía la institución del actor que realiza
el alta. La auditoría `users.created` registra la institución aplicada.

Pruebas añadidas en `tests/unit/coordinator.test.ts`:

- El usuario creado hereda la institución del actor.
- El alta sin institución sigue siendo válida y deja la cuenta sin afiliación.
- Institución inexistente o no verificada: error antes de crear la cuenta, sin
  cuentas parciales.
- Aislamiento entre instituciones: un coordinador ajeno no lee métricas, no
  renombra ni elimina grupos de otra institución.

### 3.4 Restricciones no cubiertas

- No hay solicitudes de incorporación ni de bajas, por lo que las
  responsabilidades de aprobación del coordinador y de autorización de salida
  del maestro no tienen ruta todavía.
- No hay panel institucional diferenciado para el alumno institucional.



## 4. Fase 4 — Catálogo comercial y estructura de precios

### 4.1 Modalidades formalizadas

| Modalidad | Usuarios | Periodicidades | Administración institucional | Estado de implementación |
|---|---|---|---|---|
| Básico | 1 | Gratuito | No | Implementado con defecto 1.3.1 |
| Individual Pro | 1 | Mensual, trimestral, anual | No | Implementado; trimestral sin precio |
| Equipos | 2 a 10 estudiantes | Mensual, trimestral, anual | No | Implementado; umbral sin verificación de plazas |
| Institucional / Enterprise | Estándar desde 11; personalizada para menos | Mensual, trimestral, anual | Sí | Modalidad y panel implementados; licencias y contrato ausentes |

Códigos de plan vigentes en `PLAN_CONFIG`: `basico`, `pro`, `equipo`,
`enterprise`. No se creó un segundo plan Pro.

### 4.2 Periodicidades comerciales

Se añadió en `src/lib/billing/plans.ts` la infraestructura de periodicidades:

- `COMMERCIAL_CADENCES` con `monthly`, `quarterly` y `annual`.
- `CommercialCadence` como tipo de las periodicidades activas.
- `BillingCadence` como tipo persistido, que admite además la variante
  `semiannual` con fines de compatibilidad histórica.
- `CADENCE_LENGTH_DAYS` con 30, 90 y 365 días.
- `isCommercialCadence` e `isSelectableCadence` para impedir que un periodo no
  vigente se ofrezca o se derive por accidente.

No existen registros con periodicidad semestral en el sistema: la búsqueda de
`semestral` y `semester` en el código y enlas semillas sólo aparece como
vocabulario pedagógico de inglés en `scripts/seed.ts`. Por tanto, la estrategia
de compatibilidad de la Fase 8 queda sin material histórico que preservar.

Queda pendiente: selector de periodicidad en `src/components/plans-view.tsx`
(hoy sólo mensual y anual), duración del periodo en la creación de
suscripciones y resolución de importes trimestrales. Los tres dependen de los
precios por periodicidad.

### 4.3 Cantidades de estudiantes

- Equipos: de 2 a 10. No existe verificación del número de plazas porque no
  hay modelo de licencia.
- Institucional: umbral estándar de 11 o más; personalizada para 10 o menos
  cuando se requiera administración académica. No hay umbral técnico
  implementado.

### 4.4 Funcionalidades por modalidad

| Funcionalidad | Básico | Pro | Equipos | Enterprise |
|---|---|---|---|---|
| Sesiones mensuales | 30 | Ilimitado | Ilimitado | Ilimitado |
| Documentos RAG | 0 | 50 | 500 | Ilimitado |
| Voz | No | Sí | Sí | Sí |
| Estudio profesional | No | Sí | Sí | Sí |
| Equipo | No | No | Sí | Sí |
| Soporte prioritario | No | No | Sí | Sí |

No se modificó ninguna bandera.

### 4.5 Puntos que requieren cotización o decisión comercial

Sin resolver, y por tanto sin implementar:

- Importes de cada modalidad y periodicidad.
- Precio por licencia adicional y por servicios adicionales.
- Condiciones especiales, descuentos autorizados y vigencia de cotizaciones.
- Moneda y datos fiscales.
- Cantidad de personal administrativo y docente incluida por contrato.
- Sentido comercial del periodo de prueba de 14 días del plan básico.
- Umbral mínimo de contratación institucional personalizada.
- Si Enterprise incluye voz y documentos RAG sin límite o con topes por
  contrato.



## 5. Resultado de las validaciones

| Comprobación | Comando | Resultado |
|---|---|---|
| Tipos | `bunx tsc --noEmit` | 0 errores |
| Pruebas unitarias | `bun run test:unit` | 354 aprobadas, 33 archivos |
| Pruebas de los archivos modificados | `bunx vitest run tests/unit/coordinator.test.ts tests/unit/billing.test.ts` | 40 aprobadas |
| Lint de los archivos modificados | `bunx eslint src/lib/types.ts src/lib/billing/plans.ts src/lib/billing/index.ts src/lib/coordinator.ts src/app/api/admin/users/route.ts tests/unit/coordinator.test.ts` | 0 errores |
| Compilación | `bun run build` | Correcta, 52 páginas generadas |
| Servidor de desarrollo | `bun run dev` | `GET /` responde 200 |

Limitación de la validación: el servidor de desarrollo se ejecutó con el
`DATABASE_URL` vigente, que apunta a la copia de base descrita en el defecto
1.3.5. Por ese motivo las rutas institucionales no se probaron en ejecución
real y sólo se validaron mediante pruebas unitarias con base aislada. Las
pruebas unitarias usan base temporal y no tocan datos persistentes.



## 6. Pendiente para las fases siguientes

Fase 5: modelos de licencia, matrícula, plaza y solicitudes de incorporación y
baja, junto con las rutas que consumen los permisos nuevos.

Fase 6: suscripciones, vigencias, exclusividad entre Individual Pro e
Institucional, congelación y reactivación de Individual Pro.

Fase 7: entitlements centralizados que sustituyan el uso de
`professionalStudioEnabled` como único representante de derechos.

Fase 8: migraciones y compatibilidad.

Fase 9 en adelante: interfaz comercial y administrativa, pruebas y
formalización.

Defectos abiertos que deben corregirse antes del cierre, con su ubicación:
1.3.1, 1.3.3, 1.3.4 y 1.3.5. Los tres primeros dependen de decisiones de las
fases 5 a 7; el 1.3.5 depende de autorización para sincronizar la base activa.


## 7. Cierre formal del bloque de fases 1 a 4

### 7.1 Revision de Git

Rama de trabajo `feat/01-pilot-foundation`, HEAD `20e3291`. Sin operaciones de
commit, push, merge ni etapas preparadas.

Recuento de cambios:

- 26 archivos modificados, 0 eliminados.
- Nada en el indice de Git (`git diff --cached` vacio), por lo que el diff
  corresponde integramente al arbol de trabajo sin preparar.
- Sin archivos temporales ni scripts auxiliares: todo lo creado para la
  verificacion se borro.

Archivos del alcance de estas fases:

| Archivo | Naturaleza del cambio | Proposito |
|---|---|---|
| `src/lib/types.ts` | Exclusivamente aditivo | Cuatro permisos nuevos para licencias e inscripciones, con asignacion por rol |
| `src/lib/billing/plans.ts` | Aditivo salvo ampliacion de dos firmas | Periodicidades mensual, trimestral y anual; exclusion del semestral; guarda de importe por periodo |
| `src/lib/billing/index.ts` | Aditivo | Reexportar las constantes y el tipo de periodicidad |
| `src/lib/coordinator.ts` | Aditivo sobre trabajo previo + propagacion de institucion | `createUserWithRole` acepta y propaga `institutionId` |
| `src/app/api/admin/users/route.ts` | Restauracion de handlers previos + propagacion de institucion | `POST` envia la institucion del actor al dar de alta |
| `tests/unit/coordinator.test.ts` | Aditivo | Pruebas de afiliacion institucional y aislamiento |
| `tests/unit/cierre-permisos-fases-1-4.test.ts` | Nuevo | Denegacion por defecto, conservacion de permisos y politica de periodicidades |
| `docs/audits/MEMBERSHIPS-FASE-I-II-III-IV.md` | Nuevo | Este informe |
| `docs/audits/MEMBERSHIPS-PENDIENTES-POR-FASE.md` | Nuevo | Seguimiento de pendientes por fase |

Hallazgo de la revision: `src/lib/coordinator.ts` (`renameGroup`,
`createUserWithRole`, `setUserRole`) y los handlers `POST` y `PATCH` de
`src/app/api/admin/users/route.ts` no existian en HEAD y estaban ausentes del
arbol al comenzar esta fase, con los imports sin resolver. Se restauraron
completos y con pruebas. Su pertenencia corresponde a fases previas del otro
documento rector; se documentan aqui porque forman parte del diff revisado.

### 7.2 Revision de seguridad

Denegacion por defecto, comprobada sobre el servidor real sin sesion:

| Verbo y ruta | Estado devuelto | Esperado |
|---|---|---|
| `POST /api/admin/users` | 401 | 401 |
| `GET /api/admin/users` | 401 | 401 |
| `PATCH /api/admin/users` | 401 | 401 |

La autorizacion se valida en el backend: 41 rutas de API usan `requirePermission`,
que exige sesion valida y permiso explicito, y registra cada negacion con el
evento de auditoria `rbac.deny` junto al `requestId`. No existe un segundo
mecanismo de autorizacion: `hasPermission` y `requirePermission` son las unicas
funciones de comprobacion en `src/lib/auth/index.ts`. El uso de `roles` en
`page.tsx` solo decide que pestanas se muestran y no sustituye la comprobacion
del servidor.

Conservacion de los permisos preexistentes: el diff de `src/lib/types.ts` no
contiene ninguna linea eliminada. Los casos cubiertos por
`tests/unit/cierre-permisos-fases-1-4.test.ts` comprueban los valores previos
de cada rol, de modo que una regresion en la matriz seria detectada.

Ausencia de escalamiento de privilegios: la alta con rol solo admite
`STUDENT`, `MAESTRO` y `COORDINADOR`; el rol `ADMIN` no se puede otorgar desde
ese flujo ni desde `createUserWithRole`. El cambio de rol rechaza que un
usuario altere su propio rol, evitando que un administrador se degrade y pierda
el panel. El rol destino debe existir antes de crear la cuenta, de forma que no
quedan cuentas a medias con el rol `STUDENT` asignado por defecto.

Nuevo comportamiento del endpoint de creacion de usuarios: resuelve
`institutionId` del actor con `select` minimo y lo transmite al servicio, que a
su vez exige que la institucion exista y este `VERIFIED` antes de crear la
cuenta. La institucion aplicada queda registrada en la auditoria `users.created`
y en el registro estructurado. La afiliacion institucional no altera el rol ni
los permisos: es un dato adicional, y sin el el alta sigue siendo valido.

### 7.3 Integridad de los datos y de las migraciones

- `prisma/schema.prisma` no fue modificado: el diff contra HEAD esta vacio.
- Migraciones en disco: `20260817220625_init` y
  `20260901000000_drop_typing_translation_modules`. No se creo ninguna nueva.
- Las pruebas usan base aislada temporal mediante `getIsolatedTestDatabase` en
  `tests/setup.ts`, no las bases persistentes.
- Hashes SHA-256 de las tres bases persistentes antes y despues de toda la
  validacion:

| Base | SHA-256 (16) | Tamano |
|---|---|---|
| `%TEMP%/axiom-space/dev.db` | `0f8f7fd8dca60ed3` | 1134592 |
| `db/custom.db` | `b57d5366c0b98457` | 1212416 |
| `C:/home/z/my-project/axiom-v7-extracted/db/custom.db` | `d7d2be7eb2872e8c` | 1003520 |

- Sin operaciones destructivas, sin reinicio de semillas y sin sincronizacion de
  esquema sobre datos persistentes.

### 7.4 Pruebas ejecutadas

| Prueba | Comando | Resultado |
|---|---|---|
| Tipos | `bunx tsc --noEmit` | 0 errores |
| Suite unitaria completa | `bun run test:unit` | 365 aprobadas, 34 archivos |
| Pruebas de cierre | `bunx vitest run tests/unit/cierre-permisos-fases-1-4.test.ts` | 11 aprobadas |
| Facturacion | `bunx vitest run tests/unit/billing.test.ts` | 11 aprobadas |
| Coordinacion | `bunx vitest run tests/unit/coordinator.test.ts` | 29 aprobadas |
| Lint completo | `bun run lint` | 0 errores, 1 aviso previo de fuentes |
| Compilacion | `bun run build` | Correcta |
| Servidor de desarrollo | `bun run dev` + `curl` | `GET /` responde 200; las tres rutas de `admin/users` responden 401 sin sesion |

Cobertura ausente: no hay pruebas de extremo a extremo para licencias,
inscripciones, contratos institucionales ni entitlements, porque esas
capacidades no estan implementadas. No hay pruebas de integracion con Mercado
Pago para la duracion trimestral, por la misma razon.

### 7.5 Compatibilidad arquitectonica

- Reutilizacion: se ampliaron `UserRole`/`Role`/`RolePermission`, `Institution`,
  `Group`, `GroupMember`, `Plan`, `Subscription`, `Payment`, `PLAN_CONFIG`,
  `checkFeatureAccess` y `lib/coordinator.ts`. No se creo ningun modelo,
  servicio, controlador ni sistema paralelo.
- Duplicacion: `registerUser` se reutiliza en lugar de reimplementarse; solo
  existe una implementacion de `hasPermission` y `requirePermission`; solo
  existe un modelo `Role`, `UserRole` y `RolePermission`. No hay duplicidad de
  permisos: cada identificador aparece una sola vez en el catalogo.
- Planes y usuarios existentes: las once pruebas de facturacion, que crean
  suscripciones reales de los cuatro planes sobre base aislada, aprueban sin
  cambios. Los identificadores de permiso existentes conservan su asignacion.
- Mercado Pago no fue sustituido ni modificado.

### 7.6 Dictamen

Las fases 1 a 4 estan terminadas dentro de su alcance:

- Fase 1: auditoria completa y defectos documentados con ubicacion y correccion.
- Fase 2: arquitectura objetivo documentada, sin codigo, conforme a su criterio
  de aceptacion.
- Fase 3: catalogo de permisos formalizado, delimitacion por rol verificada en
  backend y correccion de la afiliacion institucional aplicada con pruebas.
- Fase 4: catalogo de cuatro modalidades formalizado, infraestructura de
  periodicidades mensual, trimestral y anual implementada, y precios sin
  establecer por decision explicita del documento.

La base es segura para continuar con las fases 5 a 8, con la salvedad de que el
defecto `D1.3.5` (base activa desactualizada, que produce 500 en rutas
institucionales) debe resolverse antes de ejecutar el proyecto completo, y de
que los defectos `D1.3.1`, `D1.3.3` y `D1.3.4` siguen abiertos y corresponden a
las fases 5 a 7.

## 8. Defecto D1.3.5: diagnostico causa raiz y solucion

### 8.1 Sintoma

Las rutas institucionales devolvian 500 con
`The table main.Institution does not exist in the current database`, y el inicio
de sesion devolvia 503 con `La base de datos no esta inicializada`.

### 8.2 Causa raiz

No era un problema de esquema desactualizado, sino de resolucion de ruta.

Prisma resuelve las rutas SQLite relativas AL DIRECTORIO DEL ESQUEMA
(`prisma/`), no al directorio de trabajo del proceso. La prueba que lo demuestra
es directa: con `DATABASE_URL=file:db/custom.db`, ejecutado desde la raiz del
repositorio, `PRAGMA database_list` y el listado de tablas devolvian cero
tablas, porque Prisma abria `prisma/db/custom.db`, un archivo nuevo y vacio,
en lugar de `db/custom.db`.

El valor previo de `.env` (`file:/home/z/my-project/axiom-v7-extracted/db/custom.db`)
era una ruta heredada de un entorno Linux ajeno. En Windows resuelve a
`C:/home/z/my-project/axiom-v7-extracted/db/custom.db`, archivo que si existe
pero contiene una copia congelada del esquema anterior a la incorporacion de
instituciones: sin tablas `Institution`, `GroupMember` ni `Group`, con un
usuario, dos roles y ocho registros de auditoria.

Comparacion de las tres copias:

| Base | Instituciones | Usuarios | Roles | Suscripciones | Auditoria |
|---|---|---|---|---|---|
| Ruta Linux heredada | sin tabla | 1 | 2 | 1 | 8 |
| `db/custom.db` (repo) | 1 | 14 | 4 | 6 | 113 |
| `prisma/db/custom.db` (creada por resolucion incorrecta) | vacia | 0 | 0 | 0 | 0 |

El `.env.example` ya declaraba `file:../db/custom.db`, que por la misma regla de
resolucion tampoco habria funcionado. La documentacion de operacion declara
`db/custom.db` como base local, que es la correcta para el desarrollo.

### 8.3 Solucion aplicada

Se cambio unicamente la linea `DATABASE_URL` del archivo `.env` (no versionado)
a una ruta absoluta:

```
DATABASE_URL=file:C:/Users/david/Downloads/Axiom repo v1/db/custom.db
```

No se sobrescribio, elimino, inicializo, migro ni sembro ninguna base de datos
persistente. Los hashes SHA-256 de `db/custom.db` y de la copia de la ruta Linux
se registraron antes y despues y son identicos.

Nota para la configuracion del proyecto: cuando la ruta sea relativa, debe
escribirse como `file:../db/custom.db` unicamente si el consumidor se ejecuta
desde `prisma/`; en procesos ejecutados desde la raiz, toda ruta relativa
`file:...` se resolvera contra `prisma/`. La forma inequivoca es la ruta
absoluta, como la aplicada.

### 8.4 Verificacion

Con `bun run dev` y el `.env` corregido:

- `GET /` responde 200.
- `GET /api/institutions/lookup?code=AX-INST-DEMO` responde 200 con
  `{"ok":true,"found":true,"name":"Academia Axiom Nearshoring","status":"VERIFIED"}`.
- `POST /api/admin/users` sin sesion responde 401, no 500.
- Consulta directa con Prisma sobre la URL corregida: 54 tablas visibles,
  `Institution` presente.

### 8.5 Archivos residuales

La resolucion incorrecta dejo `prisma/db/custom.db` (0 bytes) y
`prisma/db/test.db` (1134592 bytes, con datos) en el arbol de trabajo. Ambos
quedan ignorados por Git, que no los lista. No se borran porque la restriccion
de esta fase prohibe operaciones destructivas sobre archivos de base de datos
sin autorizacion expresa; queda anotado para que el usuario los revise.
