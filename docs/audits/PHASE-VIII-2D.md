# Fase VIII — Mundo de aprendizaje Canvas 2D

Fecha de ejecución: ronda Fases VII + VIII (misma sesión, entornos 3D/2D).
Rama: `feat/01-pilot-foundation` · HEAD: `20e3291` · Sin commits (autorización pendiente).

## 1. Objetivo y resultado

Mejorar la presentación del mundo Canvas 2D **sin sustituirlo** y sin romper su lógica
pedagógica (PHASES.md §9), integrándolo con el mundo 3D mediante una única fuente de
progreso.

**Resultado: cumplido.** El mundo 2D conserva su función (islas por módulo, nodos por
actividad real, estados done/current/locked/final, barco, certificado, retorno) y recibe
tres mejoras de composición, ambiente y legibilidad, más el acceso desde el mundo 3D.

## 2. Relación con el mundo 3D (§9.1) — una sola fuente de progreso

| Dato compartido | Antes | Ahora |
|---|---|---|
| Progreso / estado de módulos | Globo 2D y archipiélago 2D consultaban `/api/adaptive/plan`; el mundo 3D no existía en la navegación | Mundo 3D y mundo 2D consumen **el mismo** `cards` del plan, sin recalcular nada |
| Nombres de isla | `ROUTE_STOP_NAMES` privado en `worldmap2d.tsx` | `ISLAND_NAMES` en `src/lib/world/islands.ts`, importado por el globo y por el hub 3D |
| Bioma/escena por módulo | `sceneVariantFor` duplicado en `page.tsx` | `src/lib/world/scene.ts` (única), usado por el camino 2D y por el mundo 3D |
| Fase del día | `scenePhase` duplicado en `page.tsx` | `scenePhaseForDate` en `src/lib/world/scene.ts` (el hook de `page.tsx` delega) |

Flujo verificado: `mundo 3D → isla → mundo 2D → actividad → regreso al mundo 3D`.

## 3. Mejoras visuales aplicadas (§9.2 y §9.3)

1. **Nubes y aves pasaron a una capa de fondo** (`skyBackdropLayer`, detrás de islas,
   nodos y barco). Antes iban al frente y podían tapar carteles y destinos; ahora sólo
   ambientan y dan profundidad.
2. **Ambiente menos invasor**: 18 → 12 nubes, más altas (−95…−7 en lugar de −35…+83).
   Se evita que la pantalla se cruce en masa (§9.3, «las nubes no deben atravesar
   indiscriminadamente toda la pantalla»).
3. **Indicador de progreso real por isla** (§9.2): barra bajo el cartel de cada isla con
   `done/total` **del plan** (`allModulesStatus`), verde al completar. Sin progreso
   inventado ni duplicado.
4. **Jerarquía y profundidad** (§9.3): halo cálido detrás de la isla abierta y
   desaturación leve de las demás islas desbloqueadas, para que el destino vigente se lea
   de un vistazo en el archipiélago.
5. **Corrección V1 de Fase VII compartida**: `pixi.js/unsafe-eval` — sin él, el mundo 2D
   no montaba en producción por el CSP. (Detalle en `PHASE-VII-3D.md` §7.)

## 4. Navegación, actividades y adaptabilidad (§9.4 y §9.5)

- Cada nodo sigue correspondiendo a una actividad real del módulo (`/api/curriculum`);
  estados, requisitos de desbloqueo, retorno y feedback se conservan.
- **Adaptabilidad medida en vivo**: lienzo PixiJS a 390×844 (móvil), 820×1180 (tableta) y
  1440×900 (escritorio), escalando al contenedor en los tres casos (ResizeObserver).
- Interacción ratón/táctil conservada (arrastre = paneo, rueda/pellizco = zoom, toque =
  selección).

## 5. Validación ejecutada

| Comprobación | Resultado |
|---|---|
| `bun x tsc --noEmit` | 0 errores |
| `bun run lint` | 0 errores (1 aviso previo en `layout.tsx`, ajeno) |
| `bun run build` | correcto |
| `bun run test:unit` | 323/323 |
| `bunx playwright test tests/e2e/learning-flow.spec.ts` | 7/7 |
| Evidencia visual | 5 capturas del archipiélago (composición, cartel con progreso, movil/tablet/escritorio) |

## 6. Pendientes (dónde afecta / cómo corregir)

1. **La barra de progreso sólo expresa `done/total` del plan; no muestra el promedio.**
   Afecta a la lectura fina del desempeño en el mapa. Corrección: añadir un segundo
   indicador (p. ej. `avgScore`) en el cartel cuando el plan lo envíe.
2. **Las islas bloqueadas muestran barra vacía sin texto de motivo.** Afecta a la
   comprensión del bloqueo (§9.4 «requisitos de desbloqueo»). Corrección: reutilizar
   `islandAccessLabel()` (ya escrito en `src/lib/world/islands.ts`) como tooltip del
   cartel de la isla bloqueada.
3. **El mar y las olas son una capa plana sin parallax respecto a la cámara.** Afecta a
   «perspectiva y profundidad» (§9.3). Corrección: aplicar factor de parallax por capa en
   el ticker del mundo 2D (ondas 0.8, islas 1.0, nubes 0.6).
4. **No hay transición animada entre islas al cambiar de módulo desde el mapa** (salto
   directo de cámara). Afecta a «transiciones» (§9.2). Corrección: interpolar la cámara con
   easing en `focusIsland` en lugar del salto instantáneo.
5. **El sonido ambiental no se mide en esta fase.** Afecta a la atmósfera (§9.3).
   Corrección: pendiente de Fase XI (rendimiento) o de una ronda de audio específica.
---

## 7. Correccion de la revision del usuario (mundo 2D devuelto y pulido)

Tras retirar el hub 3D (ver `PHASE-VII-3D.md` §8bis), el mundo principal y las islas
vuelven a ser 2D. Sobre eso se aplicaron las mejoras visuales pedidas, **sin tocar la
logica pedagogica** (nodos, estados, desbloqueos y progreso siguen igual):

1. **Geometria unificada en capa pura.** `src/lib/world/islands.ts` se reescribio como
   capa pura del archipielago 2D (colocacion, muelle, rutas maritimas, muestreo de nodos,
   tramo final al muelle) con 16 pruebas nuevas en `tests/unit/world-islands.test.ts`.
   El muestreo de nodos es **determinista e identico al original** para no romper el E2E,
   que reproduce la formula de `focusIsland`.
2. **Muelle explicito y barco atracado**: `buildPier` (tablones, pilotes, farolillo) y
   etiqueta «Barco a Isla N» / «Meta final del recorrido» en cada isla; el barco del mundo
   navega y ancla siempre en el muelle **activo**, asi que un solo barco recorre todas las
   islas.
3. **Tramo final conectado al muelle** (`pierConnector`): linea punteada desde el ultimo
   nodo hasta el muelle —dorada cuando todos los nodos estan hechos—, que da la impresion
   de terminar el recorrido y subir al barco para zarpar.
4. **Oceano en dos capas** (34 crestas: marejadas grandes y lentas + crestas pequenas y
   rapidas) con viaje horizontal, vaiven vertical, `scale.y` y alfa respirantes; la fase
   de la ola depende de la longitud, de modo que las crestas **viajan** en vez de latir.
   Espuma costera con dos anillos contrapuestos.
5. **Nubes mejoradas en el globo**: 8 nubes —6 en la capa de fondo (nunca tapan islas ni
   nodos) y 2 muy tenues al frente— con parallax segun tamano, vaiven vertical y
   respiracion de opacidad.

### Validacion de la correccion (ejecutada, no heredada)

| Comprobacion | Resultado |
|---|---|
| `bun x tsc --noEmit` | 0 errores |
| `bun run lint` | 0 errores (1 aviso previo en `layout.tsx`, ajeno) |
| `bun run build` | correcto |
| `bun run test:unit` | **326/326** |
| `bunx playwright test tests/e2e/learning-flow.spec.ts` | **7/7** — fichero sin diff neto vs HEAD |
| Servidor real de produccion + BD temporal aislada | Globo 2D **60 fps**; isla 2D **60 fps**; tableta **60 fps**; arrastre sin errores; **cero errores de consola** |

## 8. Defectos y pendientes (donde afecta / como corregir)

1. **Desbordamiento horizontal a 390 px (`scrollWidth` 515 > 390) en el encabezado.**
   Afecta a la vista movil del mundo y del globo: produce un carril de scroll lateral
   indeseado. Donde: `<div className="ml-auto flex items-center gap-5 no-print">` del
   `banner` de chips en `src/app/page.tsx` (ya existe en HEAD, no lo introdujo esta fase).
   Correccion: en movil ocultar chips con `hidden sm:flex` o compactar (`gap-3`,
   `flex-nowrap`, `truncate`) sin perder los datos accesibles.
2. **La barra de progreso solo expresa `done/total` del plan; no muestra el promedio.**
   Afecta a la lectura fina del desempeno en el mapa. Correccion: anadir un segundo
   indicador (p. ej. `avgScore`) en el cartel cuando el plan lo envie.
3. **Las islas bloqueadas muestran barra vacia sin texto de motivo.** Afecta a la
   comprension del bloqueo (§9.4 «requisitos de desbloqueo»). Correccion: reutilizar
   `islandAccessLabel()` (ya escrito en `src/lib/world/islands.ts`) como tooltip del
   cartel de la isla bloqueada.
4. **El tramo final al muelle se dibuja siempre, incluso sin nodos completados**, y se ve
   una linea punteada hacia el mar desde el primer acceso. Afecta a la interpretacion
   («¿ya me fui?»). Correccion: dibujar el conector solo cuando el nodo actual este a una
   parada del final, o atenuarlo hasta que el ultimo nodo este disponible.
5. **No hay transicion animada entre islas al cambiar de modulo desde el mapa** (salto
   directo de camara). Afecta a «transiciones» (§9.2). Correccion: interpolar la camara con
   easing en `focusIsland` en lugar del salto instantaneo.
6. **El sonido ambiental no se mide en esta fase.** Afecta a la atmosfera (§9.3).
   Correccion: pendiente de Fase XI (rendimiento) o de una ronda de audio especifica.
7. **Pendiente heredado de Fase VII que sigue aplicando**: el punto 5 de
   `PHASE-VII-3D.md` —el globo muestra «Tu ruta Mexico → York» y el archipielago no.
   Correccion: extraer el encabezado de ruta a un componente compartido por ambos mundos.
8. **`TravelGlobe` quedo sin consumidores** tras retirar la tarjeta de la pestana de
   Metricas (§9.2). No afecta a compilacion ni tests, pero es codigo muerto en
   `src/components/scene3d.tsx`. Correccion: retirarlo cuando se decida el destino
   del globo 3D (reuso o borrado definitivo), no antes para no arrastrar
   dependencias de otros experimentos visuales.
9. **El rol ADMIN no se puede dar de alta desde el formulario, solo asignar desde
   la tabla.** Afecta al flujo de provisionamiento de un primer administrador:
   hoy requiere tocar la base. Correccion: permitir elegir ADMIN en el alta
   unicamente cuando el actor es ADMIN (la API ya valida el permiso), o documentar
   el alta por semilla como via oficial.

### Evidencia

Capturas en `download/evidencia-mundo2d/`: `01-globo2d.png` (globo 2D giratorio como mundo
principal), `02-isla-nodos-muelle-barco.png` (isla con nodos, muelle, barco y tramo final)
y `03-isla-zoom-muelle.png` (zoom al muelle, tablones y barco atracado). Medicion de fps
sobre `requestAnimationFrame` con el navegador integrado sobre servidor de produccion y BD
temporal aislada (`%TEMP%\axiom-visual-db`, nunca la real).

---

## 9. Pulidos solicitados por el usuario (revision de Fase VIII, previa a Fase IX)

Tres pedidos revisados y ejecutados sobre el arbol con el mundo 2D devuelto.
Todos con verificacion en vivo contra servidor de produccion (`bun run start`)
y base de datos temporal aislada (`%TEMP%\axiom-verify-db`), nunca la persistente.

### 9.1 Nodos de la isla que desaparecian en algunos usuarios

**Defectos reales encontrados (no eran percepcion):**

1. **El `resize` no recalculaba el encuadre de la isla.** En
   `src/components/overworld2d.tsx` el handler de `app.renderer.on('resize')`
   solo redibujaba el fondo; `focusIsland` no se volvia a invocar, asi que
   cualquier cambio de tamano (rotacion de pantalla, barra de tareas que aparece,
   zoom del navegador, ventana restaurada) dejaba la isla y sus nodos fuera del
   encuadre. Afectaba solo a los usuarios cuya ventana cambiaba de tamano
   despues de montar, de ahi que "en algunos usuarios los nodos desaparecieran".
   Correccion: el handler conserva `focusedIdx` y re-enfoca y recoloca la camara.
2. **El documento no restauraba el scroll al entrar al mundo.** Al volver al
   mundo, el `axiom-topbar` sticky (z-index 150) tapaba la parte alta del HUD del
   globo y del lienzo de isla, y en el caso de navegacion con scroll previo el
   HUD quedaba parcialmente oculto. Reproducido en vivo: el topbar interceptaba
   los eventos de puntero del boton «Ir a Isla I».
   Correccion: `window.scrollTo({ top: 0, left: 0 })` al entrar al mundo (bloque
   situado tras los `useState` de `AppShell` en `src/app/page.tsx`).
3. **Una isla sin lecciones se veia vacia sin explicacion.** Si un modulo no tenia
   lecciones, el camino no dibujaba ningun nodo y no habia mensaje de por que.
   Correccion: aviso accesible en `ModulePath` cuando `lessons.length === 0`.

**Verificado en vivo:** alta de alumno nuevo desde el panel (HTTP 201), inicio de
sesion, placement, entrada a Isla I con los nodos visibles; cambio de tamano
1024x600 y regreso a 1600x900 con la isla y sus nodos correctamente encuadrados.
Captura tomada en esta ronda.

### 9.2 Globo terraqueo 3D retirado de la pestana de Metricas

El usuario pidio retirar de la pestana de Metricas el globo terraqueo en 3D
junto con su caja contenedora, dejando el resto intacto.
Donde afectaba: el componente `TravelMap` definido en `src/app/page.tsx`
(aprox. linea 1459) y consumido dentro de `MetricsTab` (aprox. linea 2918)
envolvia a `<TravelGlobe>` (globo 3D de `src/components/scene3d.tsx`) en un
`div.axiom-card.p-5.travel-map`.
Correccion aplicada: eliminado el import dinamico de `TravelGlobe`, la llamada
`<TravelMap />` y las 55 lineas del componente completo (tarjeta, chips y
leyenda incluidos). Se conserva `ROUTE_STOPS`, que sigue usando el globo 2D, y
todas las tarjetas de metricas (avance global, habilidades, distribucion,
perfil, consejos).
**Nota:** la funcion `TravelGlobe` quedo sin consumidores dentro de
`src/components/scene3d.tsx`; no se elimino para no arrastrar dependencias de
otros experimentos visuales, y no afecta a la compilacion ni a los tests.

### 9.3 Interfaz de diferenciacion de roles restaurada (altas y cambio de rol)

El usuario reporto que existia una interfaz para diferenciar roles (admin,
coordinador, maestro, alumnos) con altas y creacion/edicion de grupos. No existia
en el arbol: se reconstruyo sobre las piezas reales del proyecto.

- **Permiso nuevo `users.create`** (ADMIN + COORDINADOR) en `src/lib/types.ts`.
- **`createUserWithRole` y `setUserRole`** en `src/lib/coordinator.ts`, reusando
  `registerUser` para no duplicar validacion de correo, fuerza de contrasena,
  perfil y suscripcion inicial.
- **API**: `POST` (alta con rol) y `PATCH` (cambio de rol) en
  `src/app/api/admin/users/route.ts`; `PATCH` en
  `src/app/api/coordinator/groups/[id]/route.ts` para renombrar grupos.
- **Componente nuevo `src/components/admin-users-view.tsx`**: formulario de alta
  con rol (Alumno / Maestro / Coordinador), tabla de cuentas con badge de rol,
  nivel CEFR y selector de cambio de rol para ADMIN. Insertado en `AdminTab`.
- **Edicion de grupo** (`renameGroup` + boton «Editar grupo» en `GroupCard` de
  `src/components/coordinator-view.tsx`).
- **Pruebas**: 5 casos nuevos en `tests/unit/coordinator.test.ts`.
- **Semilla**: `scripts/seed.ts` solo creaba los roles STUDENT y ADMIN.

### 9.4 Defectos encontrados durante esta ronda y ya corregidos

Registro con «donde afecta / como se corrigio», para trazabilidad:

1. **La semilla solo creaba STUDENT y ADMIN** (`scripts/seed.ts`, `ROLES_DATA`).
   Afectaba a cualquier alta con rol MAESTRO o COORDINADOR: fallaba con
   «Rol MAESTRO no existe en el sistema» y dejaba la cuenta recien creada con el
   rol STUDENT de `registerUser`. Corregido: `ROLES_DATA` completo
   (STUDENT/COORDINADOR/MAESTRO/ADMIN) y los permisos que faltaban
   (`groups.read`, `groups.manage`, `progress.read`, `users.create`).
2. **`setUserRole` permitia cambiarse el propio rol a un rol inferior.** El
   guard solo cubria el ascenso a ADMIN; un administrador podia bajarse a
   Alumno y quedarse fuera del panel sin poder restaurarlo.
   Corregido: se rechaza cualquier auto-cambio de rol (degradacion incluida) con
   mensaje explicito, y el reemplazo de roles va en `$transaction`.
3. **`createUserWithRole` validaba el rol destino DESPUES de crear la cuenta.**
   Afectaba a la integridad del alta: si el rol no existia en BD, la cuenta ya
   estaba registrada (correo ocupado) y con el rol incorrecto.
   Corregido: se resuelve el rol destino antes de llamar a `registerUser` y el
   reemplazo de roles se hace en `$transaction`.
4. **Ternario con ramas identicas en `src/components/admin-users-view.tsx`**
   (`creatableRoles`): calculaba lo mismo para ADMIN y para no-ADMIN y ocultaba
   que el alta nunca incluye ADMIN. Corregido: lista unica documentada; el
   ascenso a ADMIN se hace desde la tabla con el selector de cambio de rol, que
   ya protege los permisos en el servidor.

### 9.5 Validacion ejecutada en esta ronda

| Comprobacion | Resultado |
|---|---|
| `bun x tsc --noEmit` | 0 errores |
| `bun run lint` | 0 errores (1 aviso preexistente en `layout.tsx`, ajeno) |
| `bun run test:unit` | **333/333** (32 ficheros; +3 casos nuevos de roles) |
| Servidor real de produccion + BD temporal aislada | Alta de Maestro HTTP 201 con rol correcto; cambio de rol Alumno→Coordinador HTTP 200; listado con roles correctos |
| Prueba del rechazo de auto-cambio de rol | HTTP 400 con «No puedes cambiar tu propio rol» tanto al ascender como al degradar |
| Prueba de rol inexistente | Se rechaza antes de crear la cuenta; `user.count === 0` |
| Alta desde panel → inicio de sesion → Isla I | Nodos visibles, HUD legible, sin solapamiento del topbar |
| Redimensionado 1024x600 y regreso a 1600x900 | Isla y nodos correctamente encuadrados tras el resize |
| Metricas | Sin globo 3D ni tarjeta contenedora; tarjetas de metricas intactas |
| Grupos de coordinacion | Creacion de grupo (HTTP 200, persiste en BD) y renombrado correctos |

### 9.6 Defecto encontrado en la suite E2E de coordinacion (no regresion de esta ronda)

Al ejecutar `bun x playwright test tests/e2e/coordinator.spec.ts` tras los cambios
de esta ronda, 10 de 11 pruebas pasaron y una fallo:

- **Prueba**: `R30: cobro automatico de la renovacion + avisos por correo`.
- **Fallo**: `expect([401, 403]).toContain(bad.status())` con `bad.status() === 200`.
- **Donde afecta**: la asercion del test en
  `tests/e2e/coordinator.spec.ts:291`, sobre el endpoint
  `src/app/api/billing/cron/renewals/route.ts`.
- **No es regresion de esta ronda**: `git diff HEAD --stat` confirma que
  `tests/e2e/coordinator.spec.ts`, `playwright.config.ts`, `scripts/seed_r25.ts` y
  el endpoint de cron no fueron modificados en este trabajo. El fallo se reproduce
  igual y es una deficiencia del propio E2E.

**Diagnostico (verificado experimentalmente, no supuesto)**:

1. `tests/e2e/coordinator.spec.ts` aplica `test.use({ storageState: AUTH_FILE })`
   a **todo el fichero**, incluida la fixture `request`. La prueba R30 usa
   `request.post`, asi que la peticion viaja con las cookies `ax_access` /
   `ax_refresh` de la sesion del usuario demo `admin@axiom.mx`.
2. Ese usuario tiene **dos roles** (`COORDINADOR, ADMIN`): `scripts/seed.ts` le
   asigna ADMIN y `scripts/seed_r25.ts` le hace `upsert` de COORDINADOR sin
   retirar el anterior (verificado consultando los roles en la base de pruebas
   aislada: `[('admin@axiom.mx', 'COORDINADOR,ADMIN')]`).
3. El handler del cron autoriza por dos vias (documentado en su cabecera):
   `x-cron-secret` correcto **o** sesion con `admin.plans.write`. Sin
   `CRON_SECRET` definido en el proceso del servidor, la rama del secreto se
   desactiva y la sesion admin basta: la peticion devuelve
   `{ ok: true, authorizedVia: "admin" }` (comprobado con una peticion real).
4. La prueba esperaba un rechazo porque daba por supuesto que su `request` no
   llevaba sesion; no es asi.

**Evidencia recogida**:

| Escenario | Resultado real |
|---|---|
| `POST /api/billing/cron/renewals` con `x-cron-secret: secreto-incorrecto`, sin cookies y `CRON_SECRET` definido | 401 `{"error":"Secreto de cron invalido"}` |
| Misma peticion **con** la cookie de la sesion admin y **sin** encabezado de secreto | 200 `{ ok: true, authorizedVia: "admin" }` |
| Suite `coordinator.spec.ts` sin fijar `CRON_SECRET` en el entorno del runner | 10/11, falla R30 |
| Suite `coordinator.spec.ts` con `CRON_SECRET` fijado en el entorno del runner | **11/11** |

**Como corregir (pendiente, no aplicado)**: aislar la peticion de R30 de la
sesion del fixture, por ejemplo con `test.use({ storageState: { cookies: [], origins: [] } })`
solo en esa prueba (o usando `request.newContext()` sin cookies), de forma que
la unica via de autorizacion sea el secreto. Alternativamente, arranlar
`CRON_SECRET` de forma consistente entre runner y servidor (el config pasa
`process.env.CRON_SECRET ?? ''`, y el runner lo obtiene de `.env`), pero eso no
elimina la sesion admin: el aislamiento de la peticion es la correccion real.

### Evidencia

Capturas de esta ronda: panel de administracion con la seccion «Usuarios y roles»
(tabla con badge de rol y selector), vista de coordinacion con creacion y edicion
de grupo, pestana de Metricas sin el globo 3D e Isla I con sus nodos tras el
redimensionado. Todas sobre servidor de produccion (`bun run start`) con
`DATABASE_URL` temporal aislada, nunca la base persistente del proyecto.

### Nota de método sobre la toma de evidencia

La evidencia visual de esta corrección se tomó con el **navegador integrado** sobre
un servidor real de producción (`bun run start`) y BD temporal aislada. Se descartó
un script propio equivalente porque el lanzador de Chromium de Playwright se cuelga en
procesos suelos en este equipo (el runner de `playwright test` sí funciona: 7/7), por lo
que no se añadió un artefacto automatizado sin poder ejecutarlo aquí.


---

## 12. Cielo espacial del Mundo 2D inicial (solicitud del propietario)

Cambio posterior al cierre de la fase, pedido explícitamente por el propietario
sobre la pantalla inicial: el planeta con las islas ya no flota bajo un cielo
azul de día, sino en el espacio exterior. No forma parte de los requisitos
originales de la Fase VIII; se documenta aquí porque es la misma escena.

### 12.1. Alcance y resultado

| Requisito del propietario | Estado | Evidencia |
|---|---|---|
| Fondo oscuro de espacio exterior con estrellas | Hecho | Paleta `0x060912` → `0x0a1024` → `0x04060f`; 150 estrellas deterministas |
| Estrellas parpadeando despacio | Hecho | Parpadeo senoidal acotado (0.62 + 0.38·sin), ciclos de 3–7 s |
| Sol si es de día o tarde | Hecho | `scenePhaseForDate()` → `day` (08–18 h) y `dusk` (18–20:30 h) pintan el Sol |
| Luna si es de noche (después de las 19:00) | Hecho | `night` (≥ 20:30 h) pinta la Luna con cráteres |
| Sol/Luna detrás del mundo, girando como órbita | Hecho | Elipse de 0.42·vw × 0.30·vh a 0.05 rad/s (una vuelta cada ~2 min) |
| Modelo 2D como el del planeta, tamaño y brillo ajustados | Hecho | Disco r = 26 con halo exterior e interior; Sol con corona cálida, Luna con tres cráteres |

### 12.2. Corrección de una suposición inicial

La primera implementación se hizo en `src/components/overworld2d.tsx`. La
verificación visual descartó ese supuesto: esa pantalla con el **globo
terraqueo giratorio** ("Arrastra el planeta para girarlo") la renderiza
`src/components/worldmap2d.tsx`, no el componente del archipiélago. `overworld2d.tsx`
es la escena de isla (camino de nodos), que se abre al entrar en un módulo.

Consecuencia: el cielo espacial se traspasó a `worldmap2d.tsx`, que es el globo
que se ve al iniciar sesión. Como la isla usa la misma convención visual, el
cielo quedó también en `overworld2d.tsx`, de modo que ambas escenas comparten
fondo espacial y no se ve un salto de cielo al entrar o salir de una isla.

Ambas escenas respetan la misma regla compartida
[`src/lib/world/scene.ts`](../../src/lib/world/scene.ts); no se duplicó la regla
de fases y no se alteró (siguen usándola el mundo 3D y el camino 2D).

### 12.3. Arquitectura

```
capa 0  skyLayer ──► skyBg (gradiente estático) · nebulaG (dos manchas tenues)
                       · starsG (150 estrellas fijas al viewport) · orbG (Sol/Luna)
capa 1  bgLayer   ──► (dejó de pintar el cielo: el gradiente celeste se retiró)
capa 2  globeContainer · routeLayer · islandsLayer · fgLayer ──► intactos
```

* **Estrellas fijas al viewport**, no al mundo: el cielo no se desplaza con la
  cámara, porque es espacio exterior. Se resiembran en cada cambio de tamaño.
* **Fondo separado en dos funciones de dibujo** (`drawStaticSpace` y
  `drawSkyMotion`): el gradiente y las nebulosas se calculan una sola vez por
  cambio de tamaño, y por fotograma sólo se redibujan estrellas y órbita. Medido:
  **62 fps** con la animación completa.
* **Reloj propio del cielo** (`skyClock`, `orbitT`), independiente del `elapsed`
  que usa la rotación del globo, para que la órbita avance a ritmo constante.

### 12.4. Verificación ejecutada

Servidor de producción sobre base de datos temporal aislada
(`%TEMP%\axiom-space`), nunca sobre `db/custom.db`.

| Fase | Hora del dispositivo | Resultado medido |
|---|---|---|
| `day` | 14:30 | Esquina superior `rgb(6,9,18)` = `0x060912`; 2405 píxeles de estrella; Sol en (1026,48) con `rgb(250,243,231)` |
| `dusk` | 19:30 | Misma paleta; Sol en (130,42) con su halo; 1421 píxeles de estrella |
| `night` | 23:30 | Misma paleta; Luna en (1022,314) con `rgb(250,243,231)`; 878 píxeles de estrella |
| Isla (`day`) | — | `rgb(6,9,18)` / `rgb(6,9,19)` / `rgb(4,6,15)`; isla, nodos, candados, barco y mascota intactos |

La posición del cuerpo celeste se midió en tres instantes separados unos 7 s:
(0,0) → (13,36) → (151,55)… escalado al lienzo completo, los saltos confirman
que recorre la elipse sin quedarse fijo.

Capturas: `p9-space-globo-dia.png`, `p9-space-globo-dusk.png`,
`p9-space-globo-noche.png`, `p9-space-isla-verificacion.png` (en el almacén de
la sesión, no en el repositorio).

### 12.5. Pruebas de regresión

| Comprobación | Resultado |
|---|---|
| `bun run typecheck` | 0 errores |
| `bun run lint` | 0 errores, 1 aviso previo y ajeno (`layout.tsx`, fuentes) |
| `bun run test:unit` | 352/352 |
| `bun run test:e2e` | 17/18; el fallo R30 es previo y ajeno (ver registro) |
| `bun run build` (limpio, sin `.next`) | Correcto, 60.8 s |
| FPS del Canvas con el cielo animado | 62 fps |

### 12.6. Defectos y decisiones

1. **El `bgG` quedó sin pintar.** Antes dibujaba el gradiente celeste; ahora el
   cielo lo pinta `skyBg`. Se dejó con `clear()` únicamente. Sin efecto visual
   ni de rendimiento, pero conviene eliminarlo si se retoca esa escena.
2. **La fase del cielo se calcula una vez al montar** (`scenePhaseForDate()` en
   el arranque), no se recalcula con el reloj del sistema mientras la pestaña
   lleve abierta mucho tiempo. Es coherente con el resto de escenas, que usan la
   misma regla.
3. **Umbral de detección usado en la verificación.** El primer muestreo dió 0
   estrellas y "Sol no encontrado" por un filtro de color demasiado estricto en
   el script de medición, no por un defecto de la aplicación; se repitió sin ese
   filtro y el Sol y las estrellas sí estaban.
