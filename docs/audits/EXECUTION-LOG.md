# Bitácora de ejecución — Plan de 13 fases (PHASES.md)

Registro objetivo de lo ejecutado en cada fase: comandos, resultados, defectos y
validaciones. Este archivo documenta el trabajo realizado sobre el repositorio;
no contiene instrucciones para herramientas automatizadas.

## Política de trabajo aplicada

- **Sin** commits, `push`, `merge` ni cambios de rama sin autorización explícita
  del propietario (confirmado en AGENTS.md y PHASES.md).
- **Sin** operaciones destructivas sobre base de datos persistente: los tests usan
  una base SQLite temporal creada por `tests/vitest-global-setup.ts`.
- **Sin** rastros de IA en el código de producto ni en la documentación pública.
- Los defectos detectados se registran en el informe de cada fase con el lugar
  exacto donde afectan y cómo corregirlos, para remediarlos al cierre.
- Toda métrica o resultado reportado debe provenir de una ejecución real y
  verificable (comando + salida).

## Estado del árbol al inicio de la Fase V

Rama: `feat/01-pilot-foundation`. HEAD `20e3291`.

Modificaciones heredadas de Fase II (ajenas a este trabajo, preservadas sin
alterar su intención):

- `src/lib/billing/plans.ts`, `src/app/api/modules/route.ts`,
  `src/app/api/premium/drafts/reports`/`review-item`/`report`/`route.ts`,
  `src/app/page.tsx`, `src/components/premium-studio.tsx`,
  `tests/unit/billing.test.ts` — ciclo de vida del flag `professionalStudioEnabled`.

Modificaciones propias de Fase IV (corrección de aislamiento RAG):

- `src/lib/rag/vector-store.ts`, `src/lib/rag/retrieval.ts`,
  `src/app/api/documents/route.ts`.

Documentación y pruebas propias: `docs/audits/PHASE-I..IV`,
`tests/unit/pedagogy-progress.test.ts`, `tests/unit/rag-isolation.test.ts`.

## Registro por fase

### Fase III — Motor pedagógico

- Ejecutado: `bun run test:unit` (277 tests / 30 ficheros), `bun run typecheck`
  (exit 0), `bun run lint` (exit 0, 1 advertencia preexistente).
- Pruebas propias: `tests/unit/pedagogy-progress.test.ts` (15 casos, verdes).
- Informe: `docs/audits/PHASE-III-MOTOR-PEDAGOGICO.md`.
- Sin cambios en algoritmos (la fase era de auditoría).

### Fase IV — Arquitectura

- Ejecutado: `bun run test:unit` (277 tests), `bun run typecheck` (exit 0),
  `bun run lint` (exit 0, 1 advertencia preexistente).
- Pruebas propias: `tests/unit/rag-isolation.test.ts` (2 casos de aislamiento
  entre usuarios; escritas antes de la corrección y verificadas en rojo).
- Corrección aplicada: aislamiento de documentos privados por usuario en
  `vector-store.ts` (InMemory + Qdrant) y `retrieval.ts`.
- Informe: `docs/audits/PHASE-IV-ARQUITECTURA.md`.

### Fase V — Estrategia de evaluación con modelos

- Informe: `docs/audits/PHASE-V-EVALUACION-MODELOS.md`.
- Creado `src/lib/evaluation/` (rúbrica, concordancia, métricas, servicio,
  informe, privacidad) y 33 pruebas en `tests/unit/evaluation.test.ts`.
- Añadido NVIDIA NIM como tercer proveedor en `src/lib/llm/index.ts`; el modelo
  por defecto ahora depende del proveedor activo.
- Verificados identificadores contra catálogo (2026-12-08). Defecto crítico
  encontrado: dos identificadores DeepSeek codificados no existen (informe §12 P2).
- Comandos ejecutados y resultado real:
  - `bun run typecheck` → exit 0.
  - `bun run lint` → exit 0, 1 advertencia preexistente (`no-page-custom-font`).
  - `bun run build` → exit 0, compilado en 7.6 s.
  - `bun run test` → exit 0, 310 tests / 31 ficheros en verde (base 277).
- Limitación declarada: no se ejecutó medición contra modelos reales (sin
  credenciales), por lo que §6.5 de PHASES.md queda pendiente (informe §12 P1).
### Fase VI — Infraestructura y estrategia de despliegue

- Informe: `docs/audits/PHASE-VI-INFRAESTRUCTURA-DESPLEGUE.md`.
- Consumo medido en este entorno: artefacto standalone 100.7 MB, imagen estimada
  294 MB, arranque en frío 5.3 s, memoria 96-99 MB, `/` 37 ms, concurrencia 20/20,
  asset de 2.6 MB en 30-40 ms.
- Defecto crítico encontrado y corregido en el artefacto: el servidor standalone
  falla con Bun (500 en SSR) y funciona con Node; verificado con los dos runtimes.
- Precios verificados (2026-12-08): Railway (Hobby $5 + $20/vCPU-mes + $10/GB-mes
  + $0.15/GB volumen + $0.05/GB egress) y Hetzner CPX22 €16.99/mes + Coolify
  (mínimo 2 núcleos / 2 GB / 10 GB). Tipo de cambio ECB verificado.
- Decisión: Railway Hobby para el piloto (≈$31.50/mes) con Hetzner + Coolify
  como alternativa documentada; revisión por consumo real, no por estimación.
- Creados `Dockerfile`, `.dockerignore` y `docker-compose.yml`. **No construidos ni
  ejecutados**: Docker no disponible en este entorno.
- Sin commits, push ni merge.

---

# Fase VII + VIII ? Mundo 3D principal y mundo Canvas 2D (ronda conjunta, entornos 3D)

Estado: **completadas y validadas**. Informes: `PHASE-VII-3D.md`, `PHASE-VIII-2D.md`.

## Decisiones
- Se reutiliza `Landscape3D` INTACTO como mundo principal tras el login; s?lo se le a?aden
  `selectedId` (realce de selecci?n, ?8.5) y calidad gr?fica adaptable (?8.6).
- Fuente ?nica de progreso: `/api/adaptive/plan`. Capa pura nueva
  `src/lib/world/islands.ts` (tarjeta del plan -> nodo 3D + ficha) y
  `src/lib/world/scene.ts` (bioma y fase del d?a, antes duplicados en `src/app/page.tsx`).
- Sin WebGL, el hub degrada al globo 2D existente con los mismos datos.

## Defectos reales corregidos
- **V1 (grave, s?lo producci?n):** el CSP sin `'unsafe-eval'` romp?a PixiJS v8 y el mundo 2D
  no montaba. Corregido con la entrada oficial `pixi.js/unsafe-eval` (CSP intacto).
- **V2:** error de lint `react-hooks/refs` en el hub -> foco derivado sin ref.
- **V3:** el mundo 3D a pantalla completa tapaba la barra lateral -> contenedor en flujo
  (`.path-scene.has-3d-scene`), E2E 7/7.

## Evidencia (servidor de producci?n real + base temporal aislada)
- Hub 3D con datos reales: 60 fps, 172 draw calls, 328 318 tri?ngulos, 114 geometr?as.
- Isla bloqueada muestra el motivo real del plan; ?Seguir practicando? abre el mundo 2D;
  ?Mundo? regresa al 3D.
- Sin WebGL: degradaci?n al globo 2D verificada.
- Archipi?lago 2D: nubes en capa de fondo, 12 nubes altas, barra de progreso real por isla,
  halo en la isla abierta, lienzo correcto a 390x844 / 820x1180 / 1440x900.

## Validaci?n
`tsc --noEmit` 0 ? `lint` 0 errores ? `build` correcto ? `test:unit` 323/323 ?
`playwright learning-flow` 7/7 (BD temporal aislada y servidor propio).

## Notas de m?todo
- Chromium de Playwright no arranca en este entorno: la evidencia visual se tom? con el
  navegador integrado sobre `bun run start` (producci?n). Limitaci?n del equipo, no del c?digo.
- Durante la medici?n se reutiliz? por error un servidor con otra BD (1 fallo E2E
  espurio); se restaur? el aislamiento y la suite pas? 7/7.
- `playwright.config.ts` queda **sin cambios** respecto a HEAD.

## Correccion de la revision del usuario (mundo 2D devuelto)

Revision en vivo del usuario: la integracion 3D + 2D de la Fase VII no se ajustaba a
las necesidades; se devuelve el globo 2D de canvas como mundo principal y las islas
2D con sus nodos, puliendo solo lo visual. Sin commits.

- Cableado restaurado: `DashboardTab` vuelve a renderizar `WorldMap2D`; eliminado el
  import dinamico del hub 3D en `src/app/page.tsx` (diff neto 10 inserciones / 10
  borrados, con las lineas del hub eliminadas documentadas en un comentario).
- `src/components/landscape3d.tsx` **revertido a HEAD**; eliminados
  `src/components/islands3d.tsx` y `tests/unit/islands3d.test.ts`.
- `tests/e2e/learning-flow.spec.ts` restaurado al flujo del globo: **sin diff neto
  vs HEAD**, asi que el E2E no quedo debilitado ni adaptado para pasar.
- `src/lib/world/islands.ts` reescrito como capa pura del archipielago 2D mas
  `tests/unit/world-islands.test.ts` (16 casos): nombres, colocacion, muelle y su
  espejo, rutas que salen/entran en muelles, muestreo de nodos determinista e
  identico al original, tramo final continuo.
- Mejoras visuales: muelle dibujado (`buildPier`) con etiqueta «Barco a Isla N» y
  barco anclado en el muelle activo; tramo punteado del ultimo nodo al muelle
  (`pierConnector`, dorado con todo hecho); ocean en dos capas (34 crestas, viaje y
  respiracion); espuma costera con dos anillos contrapuestos; 8 nubes en el globo
  (6 de fondo, 2 tenues al frente) con parallax, vaiven y respiracion.
- Validacion real: `tsc --noEmit` 0 errores; `eslint` 0 errores (1 aviso previo en
  `layout.tsx`, ajeno); `build` correcto; `vitest` **326/326** en 32 ficheros;
  `playwright learning-flow` **7/7** con BD temporal aislada y servidor propio.
- Evidencia visual propia: servidor de produccion (`bun run start`) con BD temporal
  en `%TEMP%\axiom-visual-db`, sesion iniciada con el usuario de demostracion;
  globo 2D, isla con muelle y barco, tableta y movil medidos a **60 fps** reales
  sobre `requestAnimationFrame`, arrastre del globo sin errores y **cero errores de
  consola**. Capturas en `download/evidencia-mundo2d/`.
- Defecto nuevo detectado y anotado (no corregido): desbordamiento horizontal a
  390 px en el encabezado de chips de `src/app/page.tsx` (ya presente en HEAD);
  detalle y correccion en `PHASE-VIII-2D.md` §8.

### Revision de la Fase VIII (pulidos pedidos por el usuario, previa a Fase IX)

Pedidos revisados: (1) nodos que desaparecian al entrar a la primera isla en
algunos usuarios, (2) retirar el globo terraqueo 3D de la pestana de Metricas,
(3) restaurar la interfaz de diferenciacion de roles (altas de alumno, maestro y
coordinador, y creacion/edicion de grupos). Informe detallado en
`PHASE-VIII-2D.md` §9.

- Nodos: dos defectos reales corregidos en `src/components/overworld2d.tsx`
  (el `resize` no recalculaba el encuadre) y `src/app/page.tsx` (el documento no
  restauraba el scroll al entrar al mundo, y el topbar sticky tapaba el HUD);
  mas aviso accesible cuando un modulo no tiene lecciones.
- Metricas: retirado el componente `TravelMap` completo (tarjeta, chips y
  leyenda) de `MetricsTab`; `ROUTE_STOPS` se conserva para el globo 2D y las
  tarjetas de metricas quedan intactas. `TravelGlobe` queda sin consumidores
  (anotado, no borrado).
- Roles: permiso `users.create` en `src/lib/types.ts`; `createUserWithRole`,
  `setUserRole` y `renameGroup` en `src/lib/coordinator.ts`; `POST`/`PATCH` en
  `src/app/api/admin/users/route.ts`; `PATCH` en
  `src/app/api/coordinator/groups/[id]/route.ts`; componente nuevo
  `src/components/admin-users-view.tsx` insertado en `AdminTab`; boton «Editar
  grupo» en `GroupCard`.
- Defectos encontrados y corregidos en la propia ronda (con detalle en
  `PHASE-VIII-2D.md` §9.4): la semilla solo creaba STUDENT y ADMIN; `setUserRole`
  permitia bajarse el propio ADMIN; `createUserWithRole` validaba el rol destino
  despues de crear la cuenta (cuenta a medias).
- Validacion real: `bun x tsc --noEmit` 0 errores; `bun run lint` 0 errores
  (1 aviso preexistente en `layout.tsx`); `bun run test:unit` **333/333** en 32
  ficheros (+3 casos nuevos de roles).
- Verificacion en vivo sobre servidor de produccion (`bun run start`) y BD
  temporal aislada en `%TEMP%\axiom-verify-db`: alta de Maestro HTTP 201 con rol
  correcto; cambio de rol HTTP 200; rechazo de auto-cambio de rol HTTP 400; rol
  inexistente rechazado sin crear cuenta; grupo creado y renombrado con
  persistencia confirmada por API; Isla I con nodos visibles tras entrar y tras
  redimensionar la ventana; pestana de Metricas sin globo 3D.

- E2E ejecutados tras la revision: `tests/e2e/learning-flow.spec.ts` **7/7** y
  `tests/e2e/coordinator.spec.ts` 10/11.
- Unico fallo E2E: `coordinator.spec.ts:291` (R30, ciclo de renovacion). **No es
  regresion de esta ronda** (ninguno de los cuatro ficheros implicados —
  spec, `playwright.config.ts`, `scripts/seed_r25.ts` y el endpoint de cron —
  aparece en `git diff HEAD --stat`). Causa diagnosticada y verificada: el fichero
  aplica `test.use({ storageState: AUTH_FILE })` tambien a la fixture `request`,
  por lo que la peticion lleva la sesion admin de `admin@axiom.mx`, que tiene
  roles ADMIN + COORDINADOR y autoriza por `admin.plans.write`; el test esperaba
  rechazo. Correccion pendiente documentada en `PHASE-VIII-2D.md` §9.6 con
  evidencia (401 sin cookie / 200 con cookie; 11/11 al fijar `CRON_SECRET`).

## 2026-12-09 — Fase IX: maquina de estados de la mascota (Axi, el lemur)

- Modulo puro nuevo `src/lib/world/mascot.ts`: `MascotMood`, `MascotEvent`,
  `RULES` por evento, `mascotCueFor` (determinista por dia), `MascotScheduler`
  (enfriamiento universal, interrupcion solo por prioridad igual/mayor, vuelta a
  idle por `tick`, acortamiento con movimiento reducido) y la reaccion pura del
  sprite 2D (`axiReactionFor`, `axiReactionOffset`, `AXI_REACTION_MS`).
- UI conectada a hechos reales, no a decisiones de animacion: `Mascota` consume
  el scheduler; `page.tsx` solo emite `MASCOT_EVENT` con `{ event, island, n }`
  desde `openIslandWithVine`, `handleVineComplete`, `startLesson` (nuevo),
  `checkAnswer` (`answer-correct`/`answer-wrong`) y `completeLesson`/
  `handleSessionDone`. `MASCOT_EVENT` vive en el modulo puro y lo comparten UI y
  mundo 2D (un solo emisor de verdad).
- Expresiones nuevas (seccion 10.4) en SVG y 3D: `happy` (ojos cerrados en arco y
  sonrisa), `doubt` (ceja alzada y signo "?"), `surprise` (ojos grandes y boca
  abierta). En 3D se mapean a los clips existentes `run`/`attackmelee` cambiando
  tempo y gesticulacion; no se inventan clips que el GLB no tiene.
- Eficiencia (seccion 10.3): `Mascot3D` hace throttle 60 -> 30 fps en reposo y
  detiene el RAF cuando `document.hidden`.
- Mundo 2D: el sprite Axi junto al nodo actual consume `axiReactionOffset`
  (envolvente senoidal acotada a [0,1]: arranca y acaba en cero) reaccionando al
  mismo evento global, con limpieza del listener al desmontar.
- Defectos propios corregidos (detalle en `PHASE-IX-MASCOT.md` seccion 5.1): las
  celebraciones quedaban exentas del enfriamiento; refs escritas durante el render y
  `setState` sincrono dentro de efectos (lint en rojo); falta de emisor de
  `activity-started`; `vars` no aceptaba el booleano de movimiento reducido; el
  listener del sprite vivia dentro de `init()` y no se retiraba; los mensajes de
  isla usaban un nombre inexistente.
- Validacion real: `bun x tsc --noEmit` 0 errores; `bun run lint` 0 errores
  (1 aviso preexistente en `layout.tsx`); `bun run test:unit` **348/348** en 33
  ficheros (19 de ellos en `tests/unit/mascot.test.ts`); `bun run build` exitoso.
- Verificacion en vivo sobre servidor de produccion (`bun run start`) y BD temporal
  aislada `%TEMP%\axiom-p9-live\dev.db` (nunca la persistente): saludo al montar
  (`mood-wave`), "Ir a Isla I" emite `island-selected` con `island: "Casa"` y luego
  `island-entered`; `answer-correct` -> `mood-happy`; `answer-wrong` ->
  `mood-doubt`; `node-completed` -> `mood-party`; y las tres expresiones nuevas
  verificadas tambien por la ruta de respaldo SVG con WebGL invalidado.
- E2E ejecutados: `tests/e2e/learning-flow.spec.ts` **7/7**; suite completa
  **17/18**. El unico fallo es R30 (`coordinator.spec.ts:291`), defecto ajeno ya
  diagnosticado y pendiente de correccion, sin relacion con esta fase.

## Pendiente de las fases
- Fase VII: 5 pendientes documentados (multi-isla 3D, escala del compa?ero, persistencia de
  la isla seleccionada, medici?n de calidad adaptable, encabezado de ruta compartido).
- Fase VIII: 5 pendientes documentados (promedio en el cartel, motivo de bloqueo en la isla,
  parallax del mar, transici?n animada entre islas, sonido ambiental).
- Fase IX: 2 eventos con regla pero sin emisor real (`module-completed`, `daily-goal`) y la
  deteccion de clips ausentes en el GLB; detalle y correccion en `PHASE-IX-MASCOT.md` seccion 6.


---

## 2026-12-10 — Cielo espacial del Mundo 2D y cierre de las fases X-XIV

### Cambio principal

- **Cielo espacial en el globo inicial** (`src/components/worldmap2d.tsx`): fondo
  oscuro con 150 estrellas deterministas que parpadean despacio, dos nebulosas
  tenues y un Sol o una Luna detras del mundo girando en una orbita lenta
  (0.05 rad/s, una vuelta cada ~2 min), decididos por la hora del dispositivo
  con `scenePhaseForDate()` (`day` y `dusk` -> Sol; `night` -> Luna).
- **La isla conserva el mismo cielo** (`src/components/overworld2d.tsx`), para
  que no haya salto visual al entrar o salir de una isla. La regla de fases no
  se duplico: ambas escenas comparten `src/lib/world/scene.ts`.
- **Correccion de una suposicion**: la primera implementacion se hizo en
  `overworld2d.tsx`. La verificacion visual demostro que la pantalla del planeta
  la renderiza `worldmap2d.tsx` (mensaje "Arrasta el planeta para girarlo");
  `overworld2d.tsx` es la escena de isla. El cielo se traspaso al componente
  correcto.
- **Fondo dividido en dos pasadas** (`drawStaticSpace` / `drawSkyMotion`): el
  gradiente y las nebulosas se calculan una sola vez por cambio de tamano; por
  fotograma solo se redibujan estrellas y orbita.

### Verificacion

- Servidor de produccion (`bun run build` + `bun run start`) sobre BD temporal
  `%TEMP%\axiom-space\dev.db`, nunca `db/custom.db`.
- Muestreo de pixeles del lienzo en tres fases: `day` (14:30) esquina
  `rgb(6,9,18)` = `0x060912`, 2405 pixeles de estrella, Sol en (1026,48);
  `dusk` (19:30) Sol con halo en (130,42), 1421; `night` (23:30) Luna en
  (1022,314) con `rgb(250,243,231)`, 878. Posicion del cuerpo celeste medida en
  tres instantes distintos: recorre la elipse sin quedarse fija.
- Isla verificada con la misma paleta; nodos, candados, barco y mascota intactos.
- FPS del lienzo con el cielo animado: **62 fps**.
- Interfaz de metricas: globo 3D ausente (retirado en una ronda anterior);
  tarjetas de metricas y graficos intactos.
- Panel de administracion: alta de alumnos/maestros/coordinadores con rol y
  tabla de cuentas con cambio de rol, restaurados y funcionando.

### Pruebas

| Comprobacion | Resultado |
|---|---|
| `bun run typecheck` | 0 errores |
| `bun run lint` | 0 errores, 1 aviso previo y ajeno (`layout.tsx`) |
| `bun run test:unit` | 352/352 |
| `bun run test:e2e` | 17/18 (R30 previo y ajeno) |
| `bun audit --audit-level=high` | Sin vulnerabilidades |
| `bun run build` sin `.next` | Correcto, 60.8 s |
| Servidor | 200 en `/` |

### Defectos y pendientes anotados

- **Rastro de autoria artificial real**: `docs/audits/PHASE-III-MOTOR-PEDAGOGICO.md:295`
  dice "redactado por el asistente de Copilot en VS Code", contrario a la
  politica §1. No se corrige sin autorizacion del propietario.
- **X-1**: el lienzo a pantalla completa de la isla
  (`.path-scene`, `z-index:999`) intercepta los clics del menu lateral; dentro
  de una isla hay que salir al mundo para usar "Cerrar sesion" y el resto del
  menu. Pendiente de decision de diseno.
- **Fase VIII**: `bgG` en `worldmap2d.tsx` quedo sin pintar (el cielo lo pinta
  `skyBg` ahora). Sin efecto visual, pero conviene limpiarlo si se retoca la
  escena.
- La fase del cielo se calcula al montar, no se recalcula mientras la pestana
  lleve mucho tiempo abierta (coherente con el resto de escenas).

Detalle completo: `PHASE-X-XI-XII-XIII-CIERRE.md` y `PHASE-VIII-2D.md` §12.

---

## 2026-12-10 — PHASE XV: Pulido visual (5 puntos) y cierre de fases 10-13

**Solicitud del propietario:** 5 correcciones tras revisar la integracion del
mundo 2D: (1) nodos que desaparecen y mensaje falso de "sin contenido",
(2) Sol/Luna solo en la interfaz del planeta, (3) barco montado sobre el muelle
y oleaje demasiado rapido, (4) parpadeo del logo y la luz del recuadro del
login, (5) rediseno del login con three.js segun imagen de referencia.

### Cambios aplicados
- `src/app/page.tsx` — estado de carga explicito (`loadState`/`loadError`) en
  `ModulePath`: un fallo de red o de sesion ya no se confunde con "modulo sin
  lecciones". Se conservan los ultimos nodos validos.
- `src/components/overworld2d.tsx` — eliminado el cuerpo celeste y su orbita de
  la escena de islas (solo estrellas de noche); oleaje ralentizado
  (`speed` 16/26 -> 6/9, `bobSpeed` 0.7/1.1 -> 0.22/0.32); barco recolocado 54 px
  hacia el lado del agua y 34 px abajo, sobre el oleaje y no sobre el muelle.
- `src/app/globals.css` — logo y nodos estaticos; retirados los keyframes
  `drawLine`, `nodePulse` y `floatOrb`.
- `src/components/auth-hero-3d.tsx` (NUEVO) — escena three.js del login: malla de
  ondas fluidas con shader propio y cuatro esferas flotantes, paleta por fase,
  degradacion elegante sin WebGL y quieta con `prefers-reduced-motion`.
- `src/app/page.tsx` (login) — los dos `.orb` decorativos reemplazados por
  `AuthHero3D` + velo de contraste; `useScenePhase()` compartido con el mundo.
- `src/app/globals.css` — corregida una llave sobrante que rompia el build.

### Verificacion (resultados reales)
- `bun run typecheck` 0 errores; `bun run lint` 0 errores (1 aviso previo de fuentes).
- `bun run test:unit` 352/352; `bun run build` exit 0; `bun run test:e2e` 17/18.
- Fallo R30 demostrado ajeno: se reproduce igual con `plans.ts` en su version base.
- En vivo: `/api/curriculum?module=m1` responde 200 con temas reales; el mensaje
  falso no aparece; la escena de isla muestra su HUD y contenido grafico.
- Login: canvas three.js montado (720x900, contexto WebGL real); logo con
  `animationName: none` y `opacity: 1`.

### Pendientes reales (documentados en `docs/audits/PHASE-XV-PULIDO-VISUAL.md`)
- Forzar la ruta de error del punto 1 en vivo (borrar la cookie dentro de la isla).
- Par de capturas noche/dia diferenciadas: `useScenePhase()` solo refresca cada
  5 min, por lo que la fase queda fijada al montar.
- Imagen del barco flotando: requiere inspeccion visual humana; la posicion ya
  esta verificada por geometria.

### Nota de seguridad
El login permite 5 intentos por IP cada 15 min. La verificacion automatizada
agoto el cupo y el sistema devolvio 429 correctamente. El 401 intermitente
observado durante esas pruebas provenía de ese limite, no de la verificacion de
tokens (JWT valido y sesion activa comprobados en la base de datos).

**Estado del repositorio:** sin commits, sin stage, sin push. `db/custom.db`
intacto. Toda la verificacion se hizo contra `%TEMP%\axiom-space`.

---

## 2026-12-10 (segunda ronda) — PHASE XV: cierre de los pendientes del pulido

**Objetivo de esta ronda:** cerrar los tres pendientes que quedaron en la
primera pasada del pulido visual.

### Código corregido
- `src/app/page.tsx` — `useScenePhase()` ya no comprueba la fase cada 5 minutos
  fijos. Ahora alinea la siguiente comprobación al próximo umbral real del cielo
  (5h, 8h, 18h, 20.5h, la misma regla de `lib/world/scene.ts`) y recalcula en
  `visibilitychange`. Motivo: un usuario que entraba a las 19:58 veía el cielo de
  día hasta 5 minutos después de que la regla hubiera cambiado a noche.

### Pendientes cerrados
- **6.1 ruta de error del punto 1 — CERRADO.** Prueba real: se entró a la isla 1
  con sesión válida, se borró la cookie y se recargó dentro de la isla.
  `mensajeFalso: false` y `estaEnLogin: true`. El mensaje «aún no tiene
  lecciones» solo aparece cuando el servidor responde 200 con lista vacía
  (`loadStateOk && lessons.length === 0`); con fallo se muestra la causa real y
  se conservan los últimos nodos.
- **6.2 cielo noche/día — CERRADO con corrección.** Tras el arreglo de
  `useScenePhase()`, las mediciones diferencian día y noche: isla de noche
  `rgb(64,61,56)` y 352 colores vs isla de día `rgb(73,69,62)` y 425 colores; el
  cielo de la isla se mantiene sin astro (14.2% vs 14.4% de píxeles claros); el
  recorte del muelle pasa de 5.7% (noche) a 18.8% (día) de claros. `data-phase`
  de la isla devuelve `night` con la hora forzada a 23h.
- **6.3 barco sobre el agua — geometría verificada, imagen pendiente de revisión
  humana.** El barco queda a 54 px pasado el borde del muelle y 34 px hacia abajo
  sobre el agua; los recortes del muelle muestran bordes definidos (3.37% noche /
  4.42% día) pero el análisis automático no puede confirmar la silueta.

### Verificación
- `bun run typecheck` 0 errores; `bun run lint` 0 errores (1 aviso previo);
  `bun run test:unit` 352/352; `bun run build` exit 0.

### Nota para la revisión del git
Todos los archivos auxiliares de verificación se borraron. Sin commits, sin
stage, sin push. La verificación se hizo contra `%TEMP%\axiom-space`
(`db/custom.db` intacto).
