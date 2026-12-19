# MEMBERSHIPS-ROLES-AND-ACCESS.md

# Membresías, roles, licencias y control de acceso

## Objetivo general

Auditar, estructurar, integrar y formalizar el sistema comercial y de autorización de Axiom English Professionals, estableciendo un modelo coherente de membresías, planes, suscripciones, licencias, roles, permisos y funcionalidades disponibles para cada tipo de usuario.

El trabajo debe aprovechar la infraestructura existente, preservar los datos y comportamientos válidos y evitar reconstrucciones innecesarias. La implementación debe permitir que Axiom opere bajo cuatro modalidades comerciales:

1. Acceso básico gratuito.
2. Individual Pro.
3. Equipos.
4. Institucional / Enterprise.

El resultado debe ser un sistema comercial y de autorización consistente, seguro, extensible y verificable, en el que los permisos efectivos de cada usuario dependan de su modalidad de acceso, suscripción, afiliación institucional, licencias y funcionalidades contratadas.

El agente deberá trabajar mediante las doce fases definidas en este documento, respetando sus dependencias, criterios de aceptación y restricciones.

---

# 1. Reglas generales de ejecución

## 1.1. Preservación de la arquitectura existente

Antes de modificar cualquier componente, inspeccionar su implementación real y determinar si puede reutilizarse, ampliarse o corregirse.

La infraestructura actual contiene o ha contemplado los siguientes componentes, que deben verificarse antes de tomar decisiones arquitectónicas:

- `Role`
- `Permission`
- `RolePermission`
- `UserRole`
- `Institution`
- `Group`
- `GroupMember`
- `Plan`
- `Subscription`
- `Payment`
- `PLAN_CONFIG`
- `checkFeatureAccess`
- `professionalStudioEnabled`
- Integración de Mercado Pago y sus mecanismos de conciliación.
- `lib/coordinator.ts`
- Paneles y funcionalidades de administración institucional.

La presencia de estos elementos no demuestra que sus flujos estén completos o sean correctos. El agente debe verificar su comportamiento, relaciones, dependencias, cobertura de pruebas y uso efectivo.

### Reglas obligatorias

- No crear tablas, servicios, controladores o sistemas paralelos cuando la infraestructura existente pueda ampliarse correctamente.
- No duplicar modelos de roles, membresías, permisos, suscripciones, pagos, grupos o licencias.
- No eliminar componentes funcionales simplemente para sustituirlos por una arquitectura diferente.
- No modificar algoritmos curriculares, sistemas de aprendizaje o funcionalidades ajenas al alcance de este documento, salvo que exista una dependencia demostrable.
- No realizar migraciones destructivas.
- No eliminar usuarios, instituciones, pagos, suscripciones ni información histórica.
- No sustituir Mercado Pago ni introducir otro proveedor de pagos sin un diagnóstico técnico y comercial que justifique expresamente esa decisión.
- No asumir que una funcionalidad está terminada únicamente porque existe su modelo, ruta, componente o bandera de configuración.

## 1.2. Separación conceptual obligatoria

La arquitectura debe distinguir claramente entre:

- Identidad del usuario.
- Rol global o contextual.
- Relación del usuario con una institución.
- Participación del usuario en un grupo.
- Suscripción comercial.
- Licencia institucional.
- Entitlements o funcionalidades contratadas.
- Estado de facturación.
- Vigencia del acceso.
- Historial de operaciones y auditoría.

Estos conceptos pueden relacionarse, pero no deben confundirse ni depender de una única bandera booleana.

## 1.3. Política de cero rastros de autoría de IA

El repositorio debe conservar una presentación profesional y neutral.

No introducir:

- Referencias a que el código fue generado, modificado o asistido por IA.
- Firmas de modelos, asistentes o agentes.
- Coautorías artificiales.
- Comentarios que narren sesiones de trabajo.
- Worklogs, session logs o archivos de seguimiento de ejecución.
- Banners ASCII o decoraciones innecesarias.
- Emojis decorativos en documentación, comentarios o commits.
- Frases de presentación que identifiquen a un agente como autor.

Sí se deben conservar las referencias técnicas legítimas a inteligencia artificial, modelos, proveedores, LLM, RAG y demás tecnologías cuando formen parte de la documentación funcional o técnica del producto.

No eliminar licencias, avisos legales, atribuciones de terceros ni información necesaria para cumplir obligaciones de propiedad intelectual.

La documentación debe describir el funcionamiento del sistema, las decisiones arquitectónicas y los procedimientos de operación, sin narrar quién o qué herramienta los produjo.

## 1.4. Política de ejecución

- Trabajar sobre la rama de trabajo que indique el usuario.
- No realizar `push`, `merge`, publicación de releases ni operaciones remotas sin autorización explícita.
- No realizar operaciones destructivas sobre bases de datos.
- No modificar secretos ni credenciales reales.
- Utilizar únicamente datos de prueba para las validaciones.
- Mantener `.env` y otros archivos sensibles fuera del repositorio.
- No cambiar dependencias sin justificar su necesidad.
- Mantener compatibilidad con el entorno tecnológico y las convenciones existentes.
- Registrar las decisiones técnicas en documentación profesional y verificable.

## 1.5. Alcance negativo

Este documento se concentra exclusivamente en:

- Membresías.
- Planes comerciales.
- Precios y estructura de contratación.
- Roles.
- Permisos.
- Licencias.
- Suscripciones.
- Entitlements.
- Acceso curricular asociado a las membresías.
- Administración institucional.
- Facturación y pagos.
- Migraciones y compatibilidad.
- Seguridad y auditoría.
- Interfaz comercial y administrativa.

No reabrir fases visuales completadas ni realizar rediseños generales del mundo de aprendizaje, mapas, escenarios, personajes o navegación visual del producto.

Tampoco realizar una auditoría general de RAG, motores de inferencia, arquitectura de agentes o algoritmos curriculares, salvo cuando una dependencia concreta afecte directamente los permisos o entitlements de las membresías.

---

# 2. Catálogo comercial objetivo

El sistema debe organizarse alrededor de cuatro modalidades comerciales.

## 2.1. Acceso básico gratuito

Modalidad predeterminada para usuarios independientes que se registran en Axiom.

Características:

- Registro y verificación de cuenta.
- Acceso a las funcionalidades básicas.
- Acceso curricular hasta B1, de acuerdo con el contenido y las funcionalidades que realmente estén implementados.
- Seguimiento del progreso personal.
- Acceso a las herramientas generales permitidas para usuarios gratuitos.
- Posibilidad de contratar Individual Pro.

Restricciones:

- No incluye las funcionalidades profesionales exclusivas de Pro.
- No incluye acceso B2.
- No incluye administración institucional.
- No incluye paneles de Coordinador o Maestro.
- No permite administrar grupos académicos ni matrículas institucionales.

El acceso gratuito debe seguir siendo funcional y no debe depender de una suscripción de pago.

## 2.2. Individual Pro

Modalidad destinada a una persona que desea ampliar su acceso individual.

Características:

- Un único usuario titular.
- Acceso a las funcionalidades profesionales Pro contratadas.
- Acceso curricular B2, una vez que el contenido B2 correspondiente haya sido desarrollado e incorporado oficialmente.
- Conservación del progreso personal.
- Acceso a los servicios y herramientas incluidos en el plan.

Duraciones comerciales:

- Mensual.
- Trimestral.
- Anual.

### Estado actual de Individual Pro

El plan Pro ya existe o está implementado en la infraestructura actual.

Por tanto, el agente debe:

1. Localizar su implementación real.
2. Verificar sus modelos, configuración, permisos, funcionalidades y flujo de suscripción.
3. Identificar qué elementos están terminados y cuáles requieren integración.
4. Reutilizar la implementación existente.
5. Estructurarla correctamente dentro del catálogo comercial definitivo.
6. Evitar crear un segundo plan Pro o duplicar sus funcionalidades.

No asumir que el plan está completamente integrado solo porque ya aparece en la interfaz o en la configuración.

## 2.3. Equipos

Modalidad destinada a pequeños grupos de personas que desean contratar acceso Pro de manera conjunta, sin necesitar administración académica institucional.

Características:

- De 2 a 10 estudiantes.
- Acceso a las funcionalidades Pro incluidas en el contrato.
- Acceso curricular B2 cuando el contenido esté disponible y la modalidad lo contemple.
- Administración de la contratación y de las plazas correspondientes.
- Duraciones mensual, trimestral y anual.

Restricciones:

- No incluye panel institucional.
- No incluye roles de Coordinador o Maestro.
- No incluye administración académica.
- No incluye creación de cursos o grupos institucionales.
- No incluye matrícula institucional.
- No incluye reportes académicos institucionales.
- No incluye administración de constancias institucionales.

El número de integrantes no debe utilizarse como único criterio para conceder funcionalidades institucionales.

Un equipo de hasta 10 estudiantes no adquiere capacidades institucionales por el simple hecho de contratar varias plazas.

## 2.4. Institucional / Enterprise

Modalidad destinada a organizaciones que necesitan administrar académicamente a sus integrantes.

Características:

- Instituciones educativas, empresas y organizaciones.
- Administración de Coordinadores y Maestros.
- Incorporación y administración de alumnos.
- Creación de grupos y cursos.
- Asignación de alumnos y Maestros.
- Seguimiento académico.
- Estadísticas y reportes.
- Evaluaciones y monitoreo.
- Administración de solicitudes de baja.
- Emisión y administración de constancias, cuando el contrato lo contemple.

### Umbral comercial

La modalidad institucional estándar está orientada a organizaciones con más de 10 estudiantes, es decir, 11 o más.

Sin embargo, una organización con 10 estudiantes o menos que necesite administración académica institucional podrá contratar una modalidad institucional personalizada.

La necesidad de administración institucional prevalece sobre el umbral comercial de tamaño.

### Contratación

Duraciones comerciales:

- Mensual.
- Trimestral.
- Anual.

El precio y las condiciones se establecerán mediante cotización y contrato.

### Acceso curricular y funcionalidades

Enterprise no implica automáticamente acceso B2, C1 ni a todas las funcionalidades Pro.

Cada contrato debe especificar expresamente:

- Niveles curriculares incluidos.
- Funcionalidades Pro incluidas.
- Herramientas profesionales contratadas.
- Cantidad de licencias de estudiantes.
- Cantidad o límites de personal administrativo y docente.
- Servicios adicionales.
- Vigencia.
- Condiciones de renovación y terminación.

Los alumnos recibirán los entitlements que correspondan al contrato de su institución.

---

# 3. Política curricular y disponibilidad de niveles

Esta sección es especialmente importante para evitar que el desarrollo comercial se confunda con el desarrollo de contenido académico.

## 3.1. Estado actual de B1

El sistema tiene como referencia curricular actual el nivel B1.

El agente debe conservar y verificar la infraestructura y el contenido existente hasta B1, sin reconstruir el currículo ni modificar arbitrariamente sus módulos, ejercicios, algoritmos o estructura pedagógica.

Cualquier corrección sobre B1 debe justificarse mediante un defecto comprobado o una dependencia indispensable para el sistema de membresías.

## 3.2. Preparación de infraestructura B2

El acceso B2 debe prepararse arquitectónicamente, pero el contenido B2 todavía no debe desarrollarse.

El agente debe preparar los mecanismos necesarios para que B2 pueda incorporarse posteriormente sin reconstruir el sistema de membresías.

Esto incluye, cuando corresponda:

- Identificación curricular del nivel B2.
- Representación del nivel dentro de los modelos o estructuras existentes.
- Entitlements específicos para B2.
- Comprobaciones de acceso.
- Integración con Individual Pro y Equipos.
- Posibilidad de contratar B2 mediante un acuerdo institucional.
- Navegación y estados de disponibilidad.
- Manejo de niveles no publicados.
- Compatibilidad con el progreso del usuario.
- Preparación de pruebas de autorización.
- Documentación de los puntos de integración pendientes.

### Restricción fundamental

**No crear contenido B2 ficticio o provisional para aparentar que el nivel está terminado.**

No desarrollar ni inventar:

- Lecciones B2.
- Ejercicios B2.
- Bancos de preguntas B2.
- Actividades de evaluación B2.
- Material didáctico B2.
- Unidades o módulos académicos B2 que no hayan sido proporcionados oficialmente.

No duplicar contenido B1 y etiquetarlo como B2.

No crear estructuras curriculares vacías que aparenten contener contenido real.

La infraestructura debe distinguir entre:

1. Nivel contemplado arquitectónicamente.
2. Nivel con contenido disponible.
3. Nivel habilitado comercialmente.
4. Nivel autorizado para el usuario.

El acceso comercial a B2 puede quedar contratado o configurado, pero el sistema no debe presentar contenido inexistente como disponible.

Cuando el contenido B2 sea incorporado oficialmente en una etapa posterior, la arquitectura debe permitir habilitarlo mediante la configuración y los entitlements correspondientes, sin reconstruir las membresías.

## 3.3. Tratamiento de C1 y niveles posteriores

No desarrollar contenido ni infraestructura curricular adicional de C1 u otros niveles que no formen parte del alcance actual.

La arquitectura de entitlements debe permitir extensiones futuras, pero no debe convertir esa posibilidad en una implementación curricular no solicitada.

---

# FASES DE IMPLEMENTACIÓN

# Fase 1. Auditoría específica de la infraestructura comercial y de autorización

## Objetivo

Determinar qué componentes del sistema ya existen, cuáles funcionan, cuáles están incompletos y cuáles necesitan adaptación para soportar el nuevo modelo comercial.

## Actividades

1. Inspeccionar el esquema de Prisma y las migraciones existentes.
2. Localizar los modelos relacionados con usuarios, roles, permisos, instituciones, grupos, planes, suscripciones y pagos.
3. Localizar `PLAN_CONFIG` y `checkFeatureAccess`.
4. Inspeccionar `professionalStudioEnabled` y todos sus puntos de utilización.
5. Inspeccionar `lib/coordinator.ts` y los servicios relacionados con la administración institucional.
6. Revisar los paneles y rutas de usuario, Coordinador y Maestro.
7. Inspeccionar el flujo actual de Mercado Pago.
8. Revisar la conciliación de pagos, renovaciones, cancelaciones y estados de suscripción.
9. Identificar cómo se representa actualmente el acceso curricular.
10. Localizar las comprobaciones de permisos en backend y frontend.
11. Revisar las pruebas unitarias, de integración y E2E relacionadas con membresías y roles.
12. Identificar dependencias entre las funcionalidades comerciales y los componentes curriculares.

## Resultado esperado

Un inventario técnico verificable que identifique:

- Componentes existentes y funcionales.
- Componentes existentes pero incompletos.
- Componentes duplicados o redundantes.
- Defectos demostrados.
- Dependencias.
- Riesgos de migración.
- Elementos que pueden reutilizarse.
- Elementos que requieren ampliación.

## Restricciones

No realizar cambios estructurales durante esta fase, salvo los estrictamente necesarios para inspeccionar o ejecutar pruebas.

No asumir que una tabla, ruta o servicio está terminado por su mera existencia.

## Criterio de aceptación

La fase termina cuando existe un diagnóstico documentado que permite tomar decisiones arquitectónicas sin duplicar infraestructura ni modificar componentes funcionales innecesariamente.

---

# Fase 2. Diagnóstico arquitectónico y definición del modelo objetivo

## Objetivo

Traducir las reglas comerciales en una arquitectura técnica coherente, identificando las entidades, relaciones y responsabilidades que deben existir.

## Actividades

1. Separar identidad, afiliación, roles, grupos, licencias, suscripciones y entitlements.
2. Determinar si `UserRole` puede representar correctamente roles contextuales.
3. Verificar si `Institution`, `Group` y `GroupMember` soportan las relaciones requeridas.
4. Determinar cómo representar la matrícula institucional sin confundirla con la pertenencia a un grupo.
5. Determinar cómo representar las licencias de estudiantes.
6. Definir la relación entre contrato institucional, plan y funcionalidades contratadas.
7. Definir la representación de las modalidades Individual Pro y Equipos.
8. Determinar cómo ampliar el sistema de permisos y entitlements existente.
9. Definir los estados de las suscripciones y licencias.
10. Documentar las decisiones y sus justificaciones.

## Modelo conceptual

La solución debe representar, según corresponda, los siguientes conceptos:

- Usuario.
- Institución u organización.
- Relación institucional del usuario.
- Rol y permisos.
- Grupo académico.
- Inscripción a grupo.
- Asignación de Maestro.
- Solicitud de incorporación.
- Solicitud de baja.
- Plan comercial.
- Suscripción.
- Licencia de estudiante.
- Entitlement.
- Pago.
- Registro de facturación.
- Registro de auditoría.

Estos conceptos no implican la obligación de crear una tabla por cada uno.

Se deben reutilizar y ampliar los modelos existentes cuando sea correcto.

## Criterio de aceptación

Debe existir una arquitectura objetivo documentada y compatible con la infraestructura actual, sin duplicaciones injustificadas.

---

# Fase 3. Implementación y formalización de roles y permisos

## Objetivo

Establecer las responsabilidades y límites de acceso de cada tipo de usuario.

Los permisos deben comprobarse en el backend y no depender exclusivamente de la visibilidad de componentes en el frontend.

## 3.1. Administrador Axiom

Rol de administración global de la plataforma.

Responsabilidades:

- Crear instituciones.
- Asignar identificadores o claves alfanuméricas institucionales.
- Registrar información de las instituciones.
- Crear Coordinadores asociados a una institución.
- Gestionar credenciales y procesos de verificación correspondientes.
- Visualizar Coordinadores.
- Visualizar Maestros.
- Visualizar alumnos.
- Visualizar usuarios normales.
- Supervisar el funcionamiento general.
- Consultar métricas y registros de auditoría autorizados.

Restricciones:

- No administra los grupos académicos cotidianos.
- No asigna alumnos a grupos.
- No sustituye al Coordinador.
- No debe acceder a información personal o académica sin una autorización funcional legítima.
- No debe utilizar privilegios globales para omitir controles de auditoría.

## 3.2. Coordinador

Rol de administración académica de una institución.

Responsabilidades:

- Administrar su institución.
- Consultar y gestionar solicitudes de incorporación.
- Aprobar o rechazar solicitudes de alumnos.
- Crear Maestros.
- Crear grupos y cursos.
- Asignar alumnos a grupos.
- Asignar Maestros a grupos.
- Definir fechas de inicio y finalización.
- Consultar métricas académicas.
- Supervisar progreso, evaluaciones y tiempos.
- Consultar reportes.
- Administrar constancias cuando estén incluidas.
- Gestionar solicitudes de baja.
- Decidir si una licencia institucional se conserva o se libera cuando corresponde.
- Configurar la periodicidad de reportes cuando esa funcionalidad esté contratada.

Restricciones:

- Solo puede administrar su institución.
- No puede acceder a instituciones ajenas.
- No puede modificar contratos comerciales fuera de sus permisos.
- No puede conceder funcionalidades que la institución no haya contratado.
- No puede superar la cantidad de licencias contratadas.

## 3.3. Maestro

Rol docente perteneciente a una institución.

Responsabilidades:

- Consultar los grupos a los que ha sido asignado.
- Consultar información académica autorizada de sus alumnos.
- Revisar progreso.
- Consultar estadísticas.
- Consultar evaluaciones.
- Recibir solicitudes de baja de alumnos de sus grupos.
- Autorizar o rechazar la salida de un alumno del grupo, conforme al flujo institucional.
- Consultar los datos de contacto del Coordinador correspondiente.

Restricciones:

- No crea grupos.
- No incorpora alumnos a la institución.
- No asigna alumnos a otros grupos.
- No elimina matrículas institucionales.
- No libera licencias institucionales.
- No gestiona contratos ni suscripciones.
- No administra otros Maestros.
- No consulta información de grupos a los que no ha sido asignado.

**Importante:** autorizar la salida de un grupo no equivale a liberar la licencia institucional del alumno. La decisión sobre conservar o liberar esa licencia corresponde al Coordinador.

## 3.4. Alumno institucional

Usuario incorporado y aprobado por una institución.

Responsabilidades y capacidades:

- Acceder al contenido contratado.
- Consultar sus grupos.
- Consultar su progreso.
- Realizar actividades autorizadas.
- Consultar sus evaluaciones.
- Solicitar su baja de un grupo.
- Consultar información institucional permitida.

Restricciones:

- No puede abandonar unilateralmente una matrícula institucional.
- No puede cambiar de grupo sin autorización.
- No puede consultar datos privados de otros alumnos.
- No puede acceder a funcionalidades no contratadas.
- No puede modificar su propia licencia institucional.

## 3.5. Usuario normal

Usuario independiente que utiliza la modalidad gratuita o contrata Individual Pro.

Capacidades:

- Registro y verificación.
- Acceso gratuito.
- Seguimiento de progreso personal.
- Contratación de Individual Pro.
- Consulta de su suscripción.
- Acceso a las funcionalidades contratadas.

Restricciones:

- No tiene panel institucional.
- No administra grupos académicos.
- No posee permisos de Coordinador o Maestro por el simple hecho de contratar Individual Pro.

## 3.6. Aislamiento y contextualidad

Los permisos deben considerar el contexto de la institución y las relaciones reales del usuario.

Si la arquitectura permite que una persona tenga distintos roles en diferentes organizaciones, no debe ser necesario crear cuentas duplicadas para representarlos.

Sin embargo, las reglas comerciales de acceso personal e institucional definidas en este documento deben seguir siendo respetadas.

## Criterio de aceptación

Cada rol debe tener permisos explícitos, restricciones verificables y aislamiento correcto. Las rutas y operaciones del backend deben denegar por defecto cualquier acción no autorizada.

---

# Fase 4. Estructuración del catálogo comercial y de precios

## Objetivo

Organizar los planes existentes y establecer una estructura comercial que permita mostrar, contratar y administrar las cuatro modalidades.

## Actividades

1. Formalizar el acceso básico gratuito.
2. Auditar y estructurar Individual Pro.
3. Formalizar Equipos.
4. Formalizar Institucional / Enterprise.
5. Definir las duraciones comerciales.
6. Definir las cantidades de estudiantes.
7. Definir las funcionalidades incluidas.
8. Definir las condiciones de contratación.
9. Definir la relación entre el catálogo comercial y los entitlements.
10. Documentar los puntos que requieren cotización o decisiones comerciales posteriores.

## Estructura objetivo

| Modalidad | Usuarios | Duración | Administración institucional |
|---|---:|---|---|
| Básico | 1 | Gratuito | No |
| Individual Pro | 1 | Mensual, trimestral o anual | No |
| Equipos | 2–10 estudiantes | Mensual, trimestral o anual | No |
| Institucional / Enterprise | Estándar de 11 o más; personalizada para organizaciones menores | Mensual, trimestral o anual | Sí |

## Política de precios

No establecer precios monetarios arbitrarios.

El agente debe preparar la estructura técnica para admitir:

- Precio por modalidad.
- Precio por periodo.
- Precio por cantidad de licencias.
- Precio por servicios adicionales.
- Condiciones especiales.
- Cotizaciones institucionales.
- Vigencia de las cotizaciones.
- Renovaciones.
- Descuentos autorizados.
- Moneda y datos fiscales que correspondan.

Los importes finales deberán definirse posteriormente con base en costos, márgenes y decisiones comerciales.

## Criterio de aceptación

El catálogo debe reflejar las cuatro modalidades sin solapamientos ambiguos, y cada modalidad debe tener una representación técnica consistente.

---

# Fase 5. Sistema de licencias y administración de plazas

## Objetivo

Separar las licencias institucionales de las suscripciones individuales y de la pertenencia a grupos académicos.

## 5.1. Licencias de estudiantes

Una licencia representa una plaza de acceso institucional contratada.

Reglas:

- Una solicitud pendiente no consume licencia.
- La licencia se consume cuando el Coordinador aprueba la incorporación del alumno y existe una plaza disponible.
- La aprobación y asignación deben ejecutarse de manera transaccional.
- No se deben permitir sobreasignaciones.
- Si no hay licencias disponibles, la aprobación debe rechazarse sin dejar registros parcialmente asignados.
- Una misma licencia no debe consumirse dos veces por cambios de grupo.

## 5.2. Baja de grupo y liberación de licencia

El flujo debe diferenciar dos operaciones:

1. Salida de un grupo académico.
2. Liberación de una licencia institucional.

El Maestro puede autorizar o rechazar la salida del grupo.

El Coordinador decide si la licencia institucional se conserva o se libera.

Cambiar de grupo no debe consumir una segunda licencia.

La liberación debe registrar quién tomó la decisión, cuándo ocurrió y cuál fue el resultado.

## 5.3. Personal institucional

Coordinadores y Maestros no consumen licencias de estudiantes.

La cantidad de personal administrativo o docente debe poder configurarse mediante el contrato institucional.

Para Equipos no se debe habilitar el modelo de administración académica institucional. Cualquier límite de colaboradores que se decida comercialmente para esa modalidad debe ser independiente de los roles institucionales.

## 5.4. Estados de licencia

Definir estados explícitos y transiciones controladas.

Como mínimo, evaluar:

- Disponible.
- Reservada, si el flujo realmente la necesita.
- Asignada.
- Suspendida.
- Liberada.
- Vencida.

No introducir estados innecesarios que compliquen la operación.

## Criterio de aceptación

La asignación y liberación de licencias debe ser consistente, transaccional, auditable y resistente a operaciones simultáneas.

---

# Fase 6. Suscripciones, vigencias y prioridad de acceso

## Objetivo

Establecer el ciclo de vida de las suscripciones y la prioridad entre Individual Pro y el acceso institucional.

## 6.1. Regla de exclusividad

Una persona no puede utilizar simultáneamente una membresía Individual Pro y una membresía institucional.

Cuando una incorporación institucional sea aprobada:

1. Se activa el acceso institucional.
2. La suscripción Individual Pro se congela.
3. Se conserva el tiempo restante de Individual Pro.
4. Se detiene el consumo de su vigencia.
5. Se detiene la facturación correspondiente, conforme a la política de integración con el proveedor.
6. El usuario utiliza los entitlements de la institución.

No se debe eliminar la suscripción individual ni perder el tiempo previamente pagado.

## 6.2. Reactivación de Individual Pro

Cuando termina, se revoca o se cancela la afiliación institucional:

- Si Individual Pro continúa vigente y no fue cancelada, debe reactivarse.
- Debe conservar el tiempo restante.
- Debe reanudarse su ciclo de vigencia.
- Si fue cancelada por el usuario mientras estaba congelada, no debe reactivarse.
- Si venció durante una situación en la que no correspondía conservarla, debe aplicarse el acceso gratuito.
- Si no existe una suscripción individual válida, el usuario regresa al acceso básico gratuito.

La lógica debe evitar que el usuario reciba beneficios simultáneos de dos modalidades comerciales incompatibles.

## 6.3. Estados de suscripción

Diseñar estados explícitos y auditables.

Como mínimo, evaluar:

- Pendiente.
- Activa.
- En periodo de gracia, si aplica.
- Suspendida.
- Congelada por acceso institucional.
- Cancelada.
- Vencida.
- Fallida.

La transición entre estados debe estar controlada por reglas de negocio y no depender únicamente de cambios en la interfaz.

## 6.4. Facturación y vigencia

Distinguir expresamente:

- Pausar facturación.
- Pausar una suscripción en el proveedor.
- Congelar la vigencia local.
- Cancelar una suscripción.
- Suspender temporalmente un acceso.

Estas operaciones no son equivalentes.

El agente debe inspeccionar las capacidades reales de Mercado Pago y determinar cómo implementar el comportamiento requerido sin asumir que el proveedor ofrece exactamente las mismas operaciones que el modelo local.

Si una operación no puede automatizarse de manera segura mediante la integración actual, debe documentarse la limitación y proponer una solución compatible.

## 6.5. Independencia del ciclo académico

La duración de un grupo o curso académico no debe confundirse con la vigencia comercial de la suscripción o de la licencia.

Una licencia institucional y la inscripción a un grupo deben tener ciclos de vida diferenciados.

## Criterio de aceptación

Los cambios de modalidad deben conservar correctamente los derechos adquiridos, evitar cobros incompatibles y garantizar que el acceso efectivo corresponda a una sola modalidad comercial.

---

# Fase 7. Sistema centralizado de entitlements y acceso curricular

## Objetivo

Centralizar la determinación de las funcionalidades y niveles curriculares a los que tiene derecho cada usuario.

## 7.1. Entitlements

Ampliar la infraestructura existente para representar derechos de acceso de forma granular.

Los entitlements deben permitir determinar:

- Modalidad comercial.
- Nivel curricular.
- Funcionalidades Pro.
- Herramientas profesionales.
- Servicios adicionales.
- Acceso institucional.
- Vigencia.
- Estado de disponibilidad del contenido.
- Condiciones contractuales.

No utilizar una única bandera como `professionalStudioEnabled` para representar todos los derechos del usuario.

La bandera existente debe auditarse y, si procede, migrarse o integrarse al sistema centralizado.

## 7.2. Fuente de verdad

Mantener una fuente centralizada de autorización.

Si `PLAN_CONFIG` y `checkFeatureAccess` pueden ampliarse correctamente, reutilizarlos.

No crear un segundo motor de permisos o de funcionalidades sin una justificación técnica demostrable.

La decisión de acceso debe realizarse en backend y ser consistente entre:

- API.
- Servicios.
- Rutas.
- Componentes de servidor.
- Interfaz de usuario.
- Procesos automatizados.

## 7.3. Acceso curricular

El sistema debe distinguir entre:

- Nivel incluido en el plan.
- Nivel disponible en el producto.
- Nivel con contenido publicado.
- Nivel autorizado para el usuario.

### B1

Conservar y verificar el acceso existente hasta B1.

### B2

Preparar la infraestructura para B2 sin crear contenido.

La habilitación de B2 deberá depender tanto del derecho comercial del usuario como de la disponibilidad real del contenido.

Si el usuario tiene contratado B2, pero todavía no existe contenido publicado, la interfaz debe mostrar un estado de disponibilidad adecuado y no conceder acceso a contenido inexistente.

Cuando el contenido B2 sea incorporado oficialmente, deberá poder habilitarse sin modificar la arquitectura comercial.

### Individual Pro y Equipos

Estructurar sus entitlements para incluir el derecho a B2 conforme a las condiciones comerciales definidas, manteniendo la restricción de contenido no publicado.

### Institucional / Enterprise

El acceso curricular debe depender del contrato.

No conceder automáticamente B2, C1 ni funcionalidades Pro por contratar Enterprise.

## Criterio de aceptación

Todos los accesos deben resolverse mediante reglas centralizadas y verificables. No debe existir una discrepancia entre lo contratado, lo autorizado y lo que realmente está disponible.

---

# Fase 8. Migraciones y compatibilidad con los planes existentes

## Objetivo

Integrar el nuevo catálogo sin perder información ni romper suscripciones o funcionalidades existentes.

## Planes heredados

El agente debe localizar y evaluar las representaciones actuales de:

- `basico`
- `pro`
- `equipo`
- `enterprise`

Definir una estrategia de compatibilidad para relacionarlos con las nuevas modalidades.

No asumir que los identificadores actuales pueden cambiarse directamente sin afectar usuarios, pagos o integraciones.

## Actividades

1. Inspeccionar los registros reales de planes.
2. Identificar suscripciones activas.
3. Identificar pagos históricos.
4. Identificar usuarios con derechos asociados a planes anteriores.
5. Definir correspondencias entre planes antiguos y nuevos.
6. Diseñar migraciones reversibles cuando sea viable.
7. Preservar identificadores y relaciones históricas cuando sea necesario.
8. Preparar valores por defecto seguros.
9. Verificar el comportamiento de los usuarios existentes después de la migración.
10. Documentar cualquier intervención manual necesaria.

## Restricciones

- No eliminar registros históricos.
- No borrar suscripciones para volver a crearlas.
- No reiniciar ciclos de facturación.
- No cambiar fechas de vencimiento sin justificación.
- No alterar importes históricos.
- No eliminar pagos o registros de conciliación.
- No ejecutar migraciones destructivas.
- No utilizar una base de datos real de producción para pruebas.

## Criterio de aceptación

La nueva estructura debe coexistir con los datos heredados y preservar la continuidad de los usuarios, las suscripciones y los pagos.

---

# Fase 9. Seguridad, autorización y aislamiento institucional

## Objetivo

Garantizar que las reglas comerciales y académicas estén protegidas en todos los puntos de entrada del sistema.

## Actividades

1. Revisar las comprobaciones de permisos del backend.
2. Revisar las rutas protegidas.
3. Revisar los endpoints de administración.
4. Verificar el aislamiento entre instituciones.
5. Verificar el acceso a grupos asignados.
6. Verificar la autorización de Maestros y Coordinadores.
7. Verificar el control de licencias.
8. Verificar los entitlements.
9. Revisar la manipulación de identificadores.
10. Revisar operaciones simultáneas.
11. Revisar procesos de cancelación y reactivación.
12. Revisar la protección de información personal y académica.
13. Revisar los registros de auditoría.

## Reglas de seguridad

- Denegar por defecto.
- Validar permisos en backend en cada operación protegida.
- No confiar en los datos enviados por el frontend.
- No permitir que un usuario se asigne permisos a sí mismo.
- No permitir que un Coordinador acceda a otra institución.
- No permitir que un Maestro consulte grupos no asignados.
- No permitir que un alumno modifique su matrícula.
- No permitir que una solicitud pendiente consuma una licencia.
- Evitar sobreasignaciones mediante transacciones y controles de concurrencia.
- Registrar operaciones administrativas relevantes.
- Evitar exposición de información sensible en logs o respuestas.

## Criterio de aceptación

Las reglas de autorización deben resistir intentos de acceso no permitido y mantener el aislamiento institucional en operaciones normales y concurrentes.

---

# Fase 10. Interfaz comercial, paneles y experiencia de usuario

## Objetivo

Representar correctamente el nuevo catálogo y los permisos efectivos de cada usuario en las interfaces existentes.

## 10.1. Página comercial

La página de membresías debe presentar claramente:

- Básico.
- Individual Pro.
- Equipos.
- Institucional / Enterprise.

Debe explicar la diferencia entre contratar funcionalidades Pro individualmente, contratar varias plazas para un equipo y contratar administración académica institucional.

La interfaz debe evitar que los usuarios interpreten Equipos como una modalidad institucional.

## 10.2. Individual Pro

Mostrar:

- Funcionalidades incluidas.
- Periodos disponibles.
- Estado de suscripción.
- Fecha de renovación o vencimiento.
- Estado de facturación.
- Funcionalidades contratadas.
- Información de acceso B2 y su disponibilidad real.

No mostrar B2 como contenido disponible si todavía no se ha incorporado oficialmente.

## 10.3. Equipos

Mostrar:

- Cantidad de plazas.
- Usuarios asociados.
- Estado de cada plaza.
- Periodo contratado.
- Funcionalidades incluidas.
- Condiciones de renovación.

No mostrar paneles institucionales ni controles académicos.

## 10.4. Institucional / Enterprise

Mantener o ampliar los paneles existentes para:

- Administrador Axiom.
- Coordinador.
- Maestro.
- Alumno institucional.

Cada panel debe mostrar exclusivamente las operaciones permitidas al rol y al contexto correspondientes.

## 10.5. Estados y transiciones

La interfaz debe reflejar estados reales del backend.

Considerar:

- Solicitud pendiente.
- Acceso aprobado.
- Acceso rechazado.
- Licencia disponible.
- Licencia asignada.
- Licencia suspendida.
- Suscripción activa.
- Suscripción congelada.
- Suscripción cancelada.
- Suscripción vencida.
- Contenido curricular pendiente de publicación.

## Criterio de aceptación

La interfaz debe representar correctamente las reglas comerciales sin sustituir ni debilitar la autorización del backend.

---

# Fase 11. Pruebas, validación integral y regresiones

## Objetivo

Demostrar mediante pruebas que el nuevo modelo funciona y que no rompe las funcionalidades existentes.

## 11.1. Pruebas de planes

Verificar:

- Acceso gratuito.
- Individual Pro.
- Equipos de 2 estudiantes.
- Equipos de 10 estudiantes.
- Rechazo de configuraciones que excedan los límites comerciales de Equipos.
- Institucional estándar con 11 o más estudiantes.
- Institucional personalizado con 10 o menos estudiantes.
- Restricción de funcionalidades institucionales en Equipos.
- Diferencias entre funcionalidades Pro y funcionalidades institucionales.

## 11.2. Pruebas de roles

Verificar:

- Administrador Axiom.
- Coordinador.
- Maestro.
- Alumno institucional.
- Usuario normal.

Probar tanto las operaciones permitidas como los intentos de acceso no autorizado.

## 11.3. Pruebas de licencias

Verificar:

- Solicitud pendiente sin consumo de licencia.
- Aprobación con licencia disponible.
- Rechazo por falta de licencias.
- Prevención de sobreasignaciones.
- Cambio de grupo sin consumo adicional.
- Baja de grupo sin liberación automática indebida.
- Liberación por decisión del Coordinador.
- Auditoría de asignaciones y liberaciones.

## 11.4. Pruebas de suscripciones

Verificar:

- Activación de Individual Pro.
- Congelación al aprobarse la incorporación institucional.
- Conservación del tiempo restante.
- Ausencia de doble acceso comercial.
- Cancelación de Individual Pro durante el periodo congelado.
- Finalización de acceso institucional.
- Reactivación cuando corresponda.
- Regreso al acceso gratuito cuando no exista una suscripción individual válida.

Las pruebas deben distinguir entre estados locales y estados del proveedor de pagos.

## 11.5. Pruebas de entitlements

Verificar:

- Acceso B1 según las condiciones actuales.
- Preparación de permisos B2.
- Bloqueo de contenido B2 no publicado.
- Acceso B2 únicamente cuando exista contenido disponible y el entitlement lo permita.
- Acceso a funcionalidades Pro.
- Restricciones de acceso institucional.
- Funcionalidades contratadas mediante acuerdos personalizados.

## 11.6. Pruebas de migración

Verificar:

- Correspondencia de planes heredados.
- Preservación de suscripciones.
- Preservación de pagos.
- Conservación de vigencias.
- Conservación de usuarios.
- Conservación de relaciones institucionales.
- Ausencia de duplicaciones.
- Compatibilidad con registros históricos.

## 11.7. Pruebas de integración y E2E

Ejecutar los flujos completos de usuario, administración y contratación.

Los defectos heredados del CI deben distinguirse de las regresiones introducidas por esta implementación.

No atribuir automáticamente un fallo preexistente a los cambios actuales.

## 11.8. Validaciones técnicas

Ejecutar las comprobaciones disponibles en el proyecto, incluyendo cuando corresponda:

- Instalación reproducible de dependencias.
- Typecheck.
- Lint.
- Pruebas unitarias.
- Pruebas de integración.
- Pruebas E2E.
- Auditorías de dependencias.
- Validación de migraciones.
- `git diff --check`.
- Verificación de build de producción.

No declarar una validación exitosa si no se ejecutó realmente.

## Criterio de aceptación

Todos los flujos críticos deben estar cubiertos por pruebas y las validaciones deben producir resultados reproducibles.

---

# Fase 12. Documentación, evaluación final y formalización

## Objetivo

Dejar el sistema de membresías, roles, licencias y accesos completamente documentado, evaluado y preparado para una revisión final antes de su publicación.

## 12.1. Documentación técnica

Actualizar o crear únicamente la documentación necesaria para explicar:

- Catálogo comercial.
- Modelo de roles.
- Modelo de permisos.
- Relación institucional.
- Licencias.
- Inscripción a grupos.
- Suscripciones.
- Congelación y reactivación.
- Entitlements.
- Acceso curricular.
- Integración de Mercado Pago.
- Migraciones.
- Operaciones administrativas.
- Procedimientos de mantenimiento.

No crear documentación redundante ni archivos que narren el proceso de trabajo.

## 12.2. Documentación comercial

Dejar claramente establecidos:

- Modalidades.
- Usuarios objetivo.
- Funcionalidades incluidas.
- Restricciones.
- Periodos de contratación.
- Condiciones institucionales.
- Diferencias entre Equipos y Enterprise.
- Reglas de acceso curricular.
- Elementos sujetos a cotización.
- Elementos pendientes de definición comercial.

Los importes no deben inventarse. Si todavía no se han aprobado, deben permanecer pendientes de definición.

## 12.3. Evaluación arquitectónica

Revisar el resultado completo y comprobar:

- Que no existan modelos duplicados innecesariamente.
- Que los permisos estén centralizados.
- Que los entitlements sean coherentes.
- Que las licencias no se confundan con grupos.
- Que las suscripciones no se confundan con licencias.
- Que la prioridad entre Individual Pro e Institucional funcione.
- Que Mercado Pago conserve una integración consistente.
- Que los planes heredados sigan siendo compatibles.
- Que B1 se conserve.
- Que B2 esté preparado sin contenido inventado.
- Que Individual Pro esté estructurado y reutilice la implementación existente.
- Que no existan rutas o funcionalidades institucionales accesibles desde Equipos.
- Que la seguridad y el aislamiento institucional sean efectivos.

## 12.4. Evaluación de calidad

Realizar una revisión final de:

- Integridad del código.
- Consistencia de los modelos.
- Calidad de las migraciones.
- Cobertura de pruebas.
- Manejo de errores.
- Seguridad.
- Documentación.
- Configuración.
- Variables de entorno.
- Dependencias.
- Estado de Git.

## 12.5. Formalización del proyecto

Una vez terminadas las fases:

1. Ejecutar las validaciones finales.
2. Corregir los defectos atribuibles a los cambios realizados.
3. Confirmar que no se introdujeron secretos o datos sensibles.
4. Confirmar que no se incluyeron archivos temporales o artefactos innecesarios.
5. Confirmar que la documentación coincide con la implementación real.
6. Verificar el estado de la rama y el historial de cambios.
7. Verificar que los archivos modificados pertenecen al alcance autorizado.
8. Revisar los resultados de CI disponibles.
9. Verificar que los controles de seguridad no presentan alertas nuevas atribuibles a la implementación.
10. Preparar un informe técnico final con resultados y limitaciones.

No realizar commit, push, merge ni publicación sin autorización explícita del usuario.

## Criterio de aceptación final

El proyecto debe quedar técnicamente consistente, validado, documentado y preparado para revisión y publicación.

La fase no se considera terminada si existen errores críticos, migraciones inseguras, pruebas omitidas o discrepancias entre la documentación y el comportamiento real.

---

# 4. Reglas transversales de negocio

Estas reglas prevalecen durante todas las fases y deben reflejarse tanto en la arquitectura como en las pruebas.

## 4.1. Exclusividad de acceso comercial

Una cuenta no puede utilizar simultáneamente Individual Pro e Institucional.

La afiliación institucional aprobada tiene prioridad sobre Individual Pro, que debe congelarse conservando sus derechos restantes.

## 4.2. Equipos no equivale a Institucional

La contratación de varias plazas individuales no concede permisos de administración académica.

El acceso institucional depende de una contratación institucional, no de la cantidad de usuarios que tenga un equipo.

## 4.3. Licencia y grupo son entidades diferentes

Una persona puede cambiar de grupo sin consumir una nueva licencia.

La salida de un grupo no implica necesariamente la liberación de la licencia.

## 4.4. Solicitudes pendientes

Las solicitudes de incorporación no consumen licencias.

La aprobación debe verificar la disponibilidad de una plaza y asignarla de manera atómica.

## 4.5. Coordinadores y Maestros

No consumen licencias de estudiantes.

Sus límites y condiciones deben definirse mediante la contratación institucional.

## 4.6. Enterprise no implica acceso curricular ilimitado

Los niveles y servicios deben estar expresamente incluidos en el contrato.

## 4.7. B2 pendiente de contenido

El derecho comercial y la disponibilidad curricular son condiciones distintas.

La infraestructura debe estar preparada para B2, pero no se debe inventar contenido ni habilitar material inexistente.

## 4.8. Individual Pro existente

Debe aprovecharse la implementación actual y estructurarse dentro del catálogo definitivo.

No reconstruir el plan si sus componentes ya funcionan.

## 4.9. Periodos comerciales oficiales

Las modalidades de pago de Individual Pro, Equipos e Institucional / Enterprise deben utilizar exclusivamente estos periodos:

- Mensual.
- Trimestral.
- Anual.

No ofrecer ni mantener el periodo semestral como opción comercial activa.

Si existen registros, identificadores, precios o suscripciones históricas asociados a periodos semestrales, deben conservarse para garantizar la integridad de los datos y la continuidad de los usuarios. Su tratamiento debe definirse dentro de la estrategia de compatibilidad y migración de la Fase 8.

No convertir automáticamente una suscripción semestral existente en trimestral o anual, ni modificar sus condiciones contractuales sin autorización y una estrategia explícita.

---

# 5. Condiciones de cierre

El trabajo podrá considerarse completado cuando se cumplan las siguientes condiciones:

- [ ] Las cuatro modalidades comerciales están correctamente representadas.
- [ ] Individual Pro reutiliza y formaliza la implementación existente.
- [ ] Equipos admite de 2 a 10 estudiantes sin administración institucional.
- [ ] Enterprise contempla el umbral estándar de 11 o más estudiantes y contratación personalizada para organizaciones menores.
- [ ] Los periodos comerciales disponibles son mensual, trimestral y anual.
- [ ] No se ofrece el periodo semestral como modalidad comercial activa.
- [ ] Los registros históricos semestrales se preservan y reciben un tratamiento de compatibilidad adecuado.
- [ ] Los roles institucionales están correctamente delimitados.
- [ ] El aislamiento entre instituciones está validado.
- [ ] La asignación y liberación de licencias es consistente.
- [ ] Las solicitudes pendientes no consumen licencias.
- [ ] La pertenencia a grupos está separada de la matrícula institucional.
- [ ] Individual Pro se congela y reactiva según las reglas definidas.
- [ ] Los entitlements están centralizados.
- [ ] B1 conserva su estructura y funcionamiento existente.
- [ ] B2 cuenta con infraestructura preparada, pero no con contenido inventado.
- [ ] Los planes heredados siguen siendo compatibles.
- [ ] Mercado Pago mantiene una integración coherente.
- [ ] Las migraciones preservan datos históricos.
- [ ] Las pruebas críticas están ejecutadas y documentadas.
- [ ] No existen regresiones críticas atribuibles a los cambios.
- [ ] La documentación coincide con el sistema implementado.
- [ ] No se introdujeron rastros de autoría de IA.
- [ ] No se realizaron operaciones Git remotas sin autorización.
- [ ] El proyecto está preparado para revisión y publicación.

---

# 6. Instrucción final al agente

Ejecuta las doce fases en el orden establecido.

No interpretes este documento como una autorización para reconstruir todo el sistema. El objetivo es adaptar y completar la infraestructura existente con el menor nivel de duplicación y riesgo posible.

La prioridad es obtener un sistema comercial y de autorización sólido, con reglas claras, datos preservados, permisos seguros y una arquitectura extensible.

Antes de modificar componentes importantes, comprueba su implementación real y documenta cualquier decisión que implique cambiar modelos, relaciones o flujos existentes.

No desarrolles contenido curricular B2. Prepara únicamente su infraestructura de acceso e integración futura hasta que el contenido sea proporcionado oficialmente.

No reconstruyas Individual Pro. Audita la implementación disponible y estructúrala dentro del nuevo catálogo.

Las únicas duraciones comerciales activas serán mensual, trimestral y anual. Trata los registros semestrales históricos mediante compatibilidad, sin alterar sus contratos o vigencias existentes de forma automática.

No introduzcas precios ficticios ni condiciones comerciales que no hayan sido aprobadas.

No reabras trabajos visuales ajenos al alcance.

Si una decisión requiere información comercial, contractual o funcional que no está disponible, documenta el bloqueo y evita inventar una solución que pueda comprometer el producto.

Al finalizar, entrega una evaluación integral que distinga claramente:

- Implementado y validado.
- Implementado con limitaciones.
- Pendiente de decisiones comerciales.
- Pendiente de contenido curricular.
- Pendiente de integraciones externas.
- No implementado.
- Bloqueado por dependencias.

La evaluación debe contener evidencia técnica verificable y resultados reales de las pruebas.

El resultado final debe quedar profesionalmente documentado, técnicamente consistente y preparado para que el usuario pueda revisarlo y autorizar posteriormente su publicación en GitHub.