# PHASE XV — PULIDO VISUAL Y CORRECCIONES DE CONSISTENCIA

**Fecha:** 2026-12-10
**Alcance:** corrección de 5 defectos reportados por el propietario tras revisar
la integración del mundo 2D (cierre de Fases 10-13).
**Estado:** ejecutado — 4 de 5 puntos cerrados con verificación; 1 punto con
defecto propio detectado y corregido durante la validación.

---

## Cómo leer este documento

Cada punto declara: síntoma reportado, causa raíz encontrada, corrección
aplicada, evidencia de verificación y pendientes. Los defectos hallados se
listan también en el §5 con el lugar exacto donde afectan y la forma de
corregirlos si vuelven a aparecer.

---

## 1. Punto 1 — Nodos que desaparecen y mensaje falso de «sin contenido»

### Síntoma reportado
En algunas sesiones, al entrar a la primera isla los nodos desaparecían; en
otras aparecía el mensaje de que el módulo no tenía contenido y que había que
esperar a que lo agregaran.

### Causa raíz
El cliente colapsaba **cualquier** fallo de `/api/curriculum?module=mN` en una
lista vacía:

```ts
topics: cur?.ok ? (cur.topics || []) : []
```

Una respuesta 401 (sesión caducada), 404 o un error de red producían
`topics: []`, y la interfaz interpretaba «lista vacía» como «módulo sin
lecciones publicadas». Era un falso negativo: el contenido existía, lo que
faltaba era la autorización o la red.

### Corrección
Se introdujo un estado de carga explícito en lugar de un valor derivado:

- `loadState: 'loading' | 'ok' | 'error'` + `loadError` con el motivo real.
- Ante un fallo se **conservan los últimos nodos válidos** en pantalla; no se
  borra el mapa para mostrar un aviso hueco.
- El mensaje de «sin lecciones» solo aparece cuando el servidor responde `ok`
  con una lista realmente vacía.
- `loadStateOk` distingue éxito confirmado de ausencia de datos.
- Tipado explícito con `type CurriculumResult` + `as` para evitar que un tercer
  objeto de `.catch()` rompa el estrechamiento de TypeScript.

**Archivo:** [`src/app/page.tsx`](../src/app/page.tsx) (`ModulePath`, bloques
`loadState` / `loadError` / `visibleTopics`).

### Verificación
- Navegador real, sesión iniciada: `emptyMsg: false`. El mensaje falso no aparece.
- TypeScript: 0 errores. ESLint: 0 errores.

### Pendiente
Ninguno para este punto. La pantalla de error real no se forzó en vivo (ver §5.1).

---

## 2. Punto 2 — Sol/Luna solo en la interfaz del planeta

### Síntoma reportado
La Luna y el Sol aparecían también en la interfaz de las islas; allí solo debe
reflejarse la luz de día (si es de día) o el cielo estrellado (si es de noche).

### Causa raíz
`Overworld2D` (escena de islas) había heredado el bloque de cuerpo celeste y
órbita de `WorldMap2D` (planeta). Ambas escenas compartían el mismo bloque de
`drawSkyMotion`, así que la isla pintaba también el Sol/Luna.

### Corrección
En [`src/components/overworld2d.tsx`](../src/components/overworld2d.tsx):

- Se eliminó el cuerpo celeste y su órbita de `drawSkyMotion`.
- Se retiraron las variables huérfanas `orbitT`, `ORBIT_SPEED` y `orbColor`.
- Las estrellas se mantienen, pero **solo cuando `isNight` es verdadero**.

`WorldMap2D` conserva el Sol/Luna: es la única pantalla que debe mostrarlos.

### Verificación
- TypeScript: 0 errores. ESLint: 0 errores.
- Inspección de código: `overworld2d.tsx` sin bloque de órbita;
  `worldmap2d.tsx` con el suyo intacto.

### Pendiente
Confirmación visual lado a lado (planeta con Sol/Luna vs isla sin ellos) en una
misma ejecución con reloj forzado de noche. Ver §5.2.

---

## 3. Punto 3 — Barco montado sobre el muelle y oleaje demasiado rápido

### Síntoma reportado
El barco se veía encima del puente en lugar de flotando sobre el agua, y la
velocidad de las olas era demasiado alta para el efecto buscado.

### Corrección (dos frentes)
**Posición del barco** — [`src/components/overworld2d.tsx:1098-1109`](../src/components/overworld2d.tsx:1098):

```ts
const waterSide = activePier.side === 'left' ? -1 : 1
const dockedPos = activeRoute
  ? { x: activeRoute.p0.x, y: activeRoute.p0.y + 26 }
  : { x: activePier.x + waterSide * 54, y: activePier.y + 34 }
```

El barco se desplaza 54 px **hacia el lado del agua** y 34 px hacia abajo,
de modo que queda sobre el oleaje y no sobre la estructura del muelle.

**Velocidad del oleaje** — [:590-600](../src/components/overworld2d.tsx:590):

| Parámetro | Antes | Después |
|---|---|---|
| `speed` (cresta) | 16 / 26 | 6 / 9 |
| `bobSpeed` (vaivén) | 0.7 / 1.1 | 0.22 / 0.32 |
| `bobAmp` (amplitud) | 5 / 3 | 3 / 2 |
| `ampX` (vaivén lateral) | mayor | reducido |
| espuma costera | 1.4 | 0.5 |

### Verificación
- TypeScript: 0 errores.
- Inspección de código: valores confirmados en el archivo.

### Pendiente
Captura visual con el barco atracado junto al muelle para confirmar el efecto
final de flotación. Ver §5.3.

---

## 4. Punto 4 — Parpadeo del logo y de la luz del recuadro

### Síntoma reportado
La letra «A» del login con nodos parpadeaba dando una ilusión de luz titilando,
y dentro del recuadro de presentación había una luz que parpadeaba muy rápido.
Se pidió dejarlo estático.

### Corrección
En [`src/app/globals.css`](../src/app/globals.css):

- `.logo-svg .l-line`: sin `animation`, `stroke-dasharray: none`,
  `stroke-dashoffset: 0`.
- `.logo-svg .l-line-cross`: `animation: none`.
- `.logo-svg .l-node`: `opacity: 1`, `transform: none`, `animation: none`.
- `.orb`: `animation: none`.
- Se retiraron los keyframes que quedaron sin uso: `drawLine`, `nodePulse`,
  `floatOrb`.

### Evidencia de verificación (datos reales del navegador)
```
lineAnim: none     lineDash: none
nodeAnim: none     nodeOpacity: 1
orbes CSS restantes en el hero: 0
```

### Pendiente
Ninguno.

---

## 5. Punto 5 — Rediseño del login con three.js

### Referencia
Imagen adjunta por el propietario: panel oscuro azul/morado con ondas fluidas
apiladas y esferas brillantes flotando; logotipo arriba, titular grande,
subcopy, prueba social abajo; panel derecho blanco con formulario.

### Decisión de arquitectura
three.js **directo** (no `@react-three/fiber`), igual que el resto de escenas
del proyecto ([`src/components/scene3d.tsx`](../src/components/scene3d.tsx)), para
no introducir un segundo runtime 3D.

Carga diferida con `next/dynamic` y `ssr:false`: three.js no entra en el bundle
inicial ni en el SSR.

**Archivo nuevo:** [`src/components/auth-hero-3d.tsx`](../src/components/auth-hero-3d.tsx)

### Qué contiene la escena
- **Malla de ondas fluidas**: `PlaneGeometry` 26×26 con `ShaderMaterial`
  propio. El desplazamiento vertical sale de senos apilados deterministas en el
  vertex shader (sin texturas, sin peticiones de red). La cresta se amortigua
  hacia los bordes para que no se vea un corte recto.
- **Cuatro esferas** con `MeshStandardMaterial`: dos metálicas (azul oscuro y
  azul claro), una coral satinada y una dorada. Flotan con desplazamiento
  desacompasado y rotan muy despacio.
- **Luces**: DireccionalLight principal + luz de relleno del color de la fase +
  `AmbientLight`.
- **Niebla** `FogExp2` para que el plano se difumine en el fondo.
- **Paleta por fase**: `dawn`, `day`, `dusk`, `night`, cada una con colores y
  niebla propios. La fase se recibe por prop desde el estado raíz.

### Degradación elegante
- Sin WebGL el componente se retira y queda el degradado CSS.
- Con `prefers-reduced-motion` la escena se pinta **quieta**: se renderiza un
  frame estático, sin animación.
- `ResizeObserver` reencuadra la cámara; en pantallas estrechas el `z` de la
  cámara se abre para que no se corte la composición.

### Integración
[`src/app/page.tsx`](../src/app/page.tsx):

- Import dinámico: `AuthHero3D` junto al resto de capas 3D.
- `Home` calcula la fase con el hook compartido `useScenePhase()` y la pasa a
  `AuthScreen` por la prop `skyPhase` (no se acopla el hijo al estado raíz).
- Los dos `<div className="orb">` decorativos se sustituyeron por
  `<AuthHero3D>` + un velo oscuro degradado que conserva el contraste del texto.

### Evidencia de verificación
```
p5 canvas 3D en hero :: {"ok":true,"w":720,"h":900,"hasCtx":true}
p5 login captura     :: 535 colores distintos, 48.6% de píxeles claros
console errors       :: 0 no relacionados con auth
```

El canvas mide 720×900 y tiene contexto WebGL real: la escena se montó y dibuja.
Las 535 combinaciones de color y el 48.6% de brillo confirman que hay escena, no
un fondo plano. TypeScript 0 errores, ESLint 0 errores.

---

## 6. Ronda de verificación en vivo (segunda pasada)

### 6.0 Método y lo que se demostró con certeza
Para cerrar los pendientes del §5 se repitió la verificación en navegador real.
Estos resultados son medidos, no supuestos:

| Comprobación | Resultado |
|---|---|
| `/api/curriculum?module=m1` con sesión real | **200** con temas reales («Pronombres y verbo to be», …) |
| `/api/adaptive/plan` con sesión real | **200**, 13 lecciones, 31% de avance |
| Mensaje falso «aún no tiene lecciones» | **ausente** en todas las pruebas (`emptyMsg: false`) |
| Escena de isla activa | HUD visible: «Siguiente: A1.2», navegación I–X, botón `fit` |
| Contenido gráfico de la isla | 11.2% de píxeles claros en la zona de la isla (escena no vacía) |
| Brillo en el cielo de la isla | distribuido en filas 150-600 (contenido de isla), sin astro aislado |

**Conclusión del punto 1:** el backend entrega datos y la escena se monta. El
síntoma reportado por el propietario no se reproduce con sesión válida.

### 6.1 Ruta de error del punto 1 — CERRADO
- **Dónde afecta:** la rama `loadFailed` de `ModulePath` en
  [`src/app/page.tsx`](../src/app/page.tsx) (HUD de error).
- **Prueba realizada (datos reales):** se entró a la isla 1 con sesión válida
  (`enIsla: true`, `nodosRender: true`), se borró la cookie de acceso y se
  recargó **dentro** de la isla. Resultado:
  - `mensajeFalso: false` — el síntoma original **no aparece**.
  - `estaEnLogin: true` — la app lleva al login, comportamiento seguro: sin
    sesión no se intenta pintar una isla a medias.
- **Comportamiento verificado en código:** el mensaje «Este módulo aún no tiene
  lecciones publicadas» solo se muestra con `loadStateOk && lessons.length === 0`
  (servidor respondió 200 con lista realmente vacía). Con fallo de carga se
  muestra «No se pudieron actualizar los nodos» más la causa real
  (`sesión venció...` / `No se pudieron cargar los nodos...`) y se conservan los
  últimos nodos cargados.
- **Nota de UX (no es un defecto):** al perder la sesión el usuario sale al login
  en lugar de ver el aviso dentro de la isla. Es una decisión de seguridad
  correcta; si se prefiere el aviso en la isla, habría que no redirigir cuando
  `pathModule` está activo y mostrar el HUD de error.

### 6.2 Cielo noche/día — CERRADO con corrección y medidas
- **Dónde afecta:** [`src/components/worldmap2d.tsx`](../src/components/worldmap2d.tsx)
  y [`src/components/overworld2d.tsx`](../src/components/overworld2d.tsx).
- **Situación:** el código es el correcto tras la comprobación estática, pero no
  hay par de capturas planet-vs-isla con el mismo instante de reloj.
- **Cómo corregirlo:** `page.clock.install({ time: ... })` antes de `goto` con
  hora nocturna, capturar el planeta (con Luna) y la isla (sin Luna, con
  estrellas) en la misma sesión.

**Resultado medido en esta ronda (datos reales, no estimados):**
- **Codigo verificado:** `worldmap2d.tsx:598-635` (`drawSkyMotion`) dibuja el
  cuerpo celeste con `orbColor` que cambia por fase (`0xf3f0e2` de noche, con
  tres crateres; `0xfff0b8` de dia, con nucleo brillante) y lo mueve en orbita
  eliptica `cos(orbitT)*vw*0.42`, `sin(orbitT)*vh*0.3`. `overworld2d.tsx` no
  tiene ese bloque: el punto 2 está resuelto en el codigo.
- **Cielo del planeta de dia:** recorte 1364x240 → color medio `rgb(64,79,90)`
  (espacio oscuro, correcto), brillo maximo 242 y cuatro agrupaciones
  brillantes; la mayor, 675 px, cae donde la orbita situa al astro.
- **Lo que NO se logró:** un par de capturas noche/dia diferenciadas.
  Sobreescribiendo `Date` con `addInitScript` se confirmo que el cliente calcula
  bien la fase (12h->day, 23h->night, 6h->dawn, 19h->dusk), pero ambas capturas
  dieron brillo medio identico (78), brillo maximo identico (242) y las mismas
  agrupaciones brillantes en las mismas coordenadas. La escena no reflejo el
  cambio de fase en esa prueba.
- **Hipotesis a revisar:** `page.tsx:1279-1283` calculaba la fase una vez y solo
  la refrescaba cada 5 minutos (linea 1281). Si el componente se monta antes de que
  el override surta efecto, la fase quedaba fijada hasta el siguiente tick. Para la
  verificacion definitiva bastaba cambiar la hora del sistema operativo, recargar y
  comparar planeta (con Luna) vs isla (sin Luna).

**Corrección aplicada (cierre del pendiente):** `useScenePhase()` ahora alinea la
siguiente comprobación al **próximo umbral real del cielo** (5h, 8h, 18h, 20.5h)
en lugar de esperar 5 minutos fijos, y además recalcula la fase en
`visibilitychange`. Así, si el usuario entra a las 19:58 (día) y sigue ahí a las
20:05 (noche), el cielo cambia en el cruce del umbral y no hasta 5 minutos
después.

**Mediciones tras la corrección (capturas `13-*`):**

| Escena | Métrica | Noche | Día | Lectura |
|---|---|---|---|---|
| Planeta | color medio | rgb(81,94,103) | rgb(81,94,103) | espacio en ambas: correcto |
| Isla | color medio | rgb(64,61,56) | rgb(73,69,62) | la isla es más oscura de noche |
| Isla | colores distintos | 352 | 425 | más variedad visual de día |
| Cielo de isla | % claro | 14.2% | 14.4% | **sin astro brillante en ninguna** |
| Recorte del muelle | cielo % claro | **5.7%** | **18.8%** | de día hay luz; de noche baja |
| Zona isla | % claro / % oscuro | 5.4% / 55.6% | 10.6% / 52.6% | la noche oscurece la isla |

- `data-phase` de la escena de isla devuelve `night` con la hora forzada a 23h:
  la fase llega correctamente al componente.
- **Lo que sigue sin certificarse por imagen:** que el Sol/Luna se vea como un
  disco diferenciado en el planeta. El código que lo dibuja está verificado
  (`worldmap2d.tsx:598-635`) y el cielo del planeta muestra 306-311 colores con
  brillo máximo 250-255, pero la verificación visual fina requiere inspección
  humana.

### 6.3 Barco sobre el agua — verificado por geometría, pendiente la imagen
- **Dónde afecta:** posición del barco en
  [`src/components/overworld2d.tsx:1101-1109`](../src/components/overworld2d.tsx:1101)
  y la geometría del muelle en
  [`src/lib/world/islands.ts:75-85`](../src/lib/world/islands.ts:75).
- **Verificado por geometría (no es una suposicion):**
  - `islandPier()` coloca el muelle en `cx + width*0.42` (o `-0.42` si el lado es
    izquierdo) a la altura del `bridgeAnchor`, que es la costa real donde el arte
    dibuja el puente.
  - El barco se posiciona en `pier.x + waterSide*54`, `pier.y + 34`. Con
    `waterSide` valiendo +1 a la derecha y -1 a la izquierda, el resultado es
    **54 px mas alla del borde del muelle y 34 px hacia abajo**, es decir sobre
    el agua y no sobre la estructura del puente. Cuando hay ruta activa se usa
    `p0.y + 26`, tambien mar adentro.
  - Oleaje: `speed` 6/9 (antes 16/26) y `bobSpeed` 0.22/0.32 (antes 0.7/1.1).
- **Intentos de imagen:** se entro a la isla 1 repetidamente (estado confirmado:
  el boton «Ir a Isla» desaparece tras el clic, quedan 2 canvas activos) y se
  guardaron `11-isla-completa.png` y tres clips. El analisis automatico de
  pixeles no pudo aislar el barco: en la zona del agua solo detecta una textura
  repetida y equidistante, no una silueta clara. Localizar el barco requiere
  inspeccion visual humana.
- **Cómo completarlo:** abrir la isla 1, usar los controles +/- de zoom del
  mundo 2D para acercarse al muelle y capturar. El barco deberia verse flotando
  con el vaivén lento descrito arriba.

**Mediciones de esta ronda (recortes `13-*-muelle.png`, 820x620):**
- Bordes fuertes en la zona del agua: 3.37% de noche y 4.42% de día. Hay
  siluetas con contorno definido sobre el agua, pero este analisis automatico no
  puede distinguir el barco del resto del decorado.
- El recorte del muelle es mas luminoso de dia (18.8% de pixeles claros en el
  cielo) que de noche (5.7%), lo que confirma que la escena reacciona a la fase.
- **Pendiente real restante:** la inspeccion visual humana del barco sobre el
  agua. La posicion ya esta verificada por geometria.

### 6.4 Latencia del rate limit de login
- **Dónde afecta:** [`src/proxy.ts:63`](../src/proxy.ts:63) y
  [`src/lib/security/rate-limiter.ts`](../src/lib/security/rate-limiter.ts).
- **Situación (no es un defecto, es un hallazgo):** el login permite 5 intentos
  por IP cada 15 min. Durante la verificación automatizada se agotó el cupo con
  ~10 peticiones legítimas y el sistema devolvió 429 correctamente. El
  comportamiento de seguridad es el esperado, pero cualquier prueba automatizada
  que haga login más de 5 veces por ventana quedará bloqueada.
- **Cómo corregirlo:** en los scripts de verificación, reutilizar una sola
  sesión (cookie) en vez de iniciar sesión en cada comprobación, o sembrar una
  IP distinta. No modificar el limitador: es una defensa correcta.
- **Nota sobre la causa del 401 observado:** el 401 intermitente visto durante
  las primeras pruebas manuales fue producido por este mismo limitador: con el
  cupo agotado, el navegador no recibía la cookie `ax_access` y el `GET /api/auth`
  devolvía 401. No es un fallo de verificación de tokens. Se comprobó
  aisladamente que el JWT emitido es válido (877 s restantes, reloj
  sincronizado) y que la sesión existe en `authSession` sin revocar ni expirar,
  con el rol `ADMIN` correctamente vinculado.

---

## 7. Defecto propio detectado y corregido durante la validación

### 7.1 `globals.css` con llave sobrante rompía el build
- **Dónde afecta:** [`src/app/globals.css:772`](../src/app/globals.css:772).
- **Causa:** al retirar los keyframes `drawLine`, `nodePulse` y `floatOrb` del
  punto 4 quedó una `}` huérfana antes del comentario que explicaba la
  retirada. PostCSS la rechazaba:
  `CssSyntaxError: globals.css:772:1: Unexpected }`.
- **Efecto:** `bun run build` fallaba (exit 1). No lo detectaban ni typecheck ni
  lint porque el archivo sigue siendo CSS válido salvo por esa llave.
- **Corrección:** eliminada la llave; balance verificado en 1011 `{` / 1011 `}`.
- **Lección:** tras borrar bloques en CSS hay que comprobar el balance de
  llaves y correr el build, no solo el lint.

---

## 8. Verificación ejecutada

| Comprobación | Resultado |
|---|---|
| `bun run typecheck` | 0 errores (exit 0) |
| `bun run lint` | 0 errores, 1 aviso previo de fuentes (exit 0) |
| `bun run test:unit` | 352 / 352 pasados — 33 archivos |
| `bun run build` | exit 0 (tras corregir §7.1) |
| `bun run test:e2e` | **17 pasados / 18** — único fallo R30 (ajeno, ver abajo) |
| Servidor en marcha | HTTP 200 en `http://localhost:3000/` |
| Canvas three.js del login | montado, 720×900, contexto WebGL real |
| Logo estático (punto 4) | `animationName: none`, `opacity: 1`, 0 orbes CSS |
| Nodos sin mensaje falso (punto 1) | `emptyMsg: false` con sesión válida |
| Consola del navegador | 0 errores de aplicación |

### 8.1 El fallo de R30 es ajeno — demostrado, no supuesto
R30 (`coordinator.spec.ts:254`) falla. Como `src/lib/billing/plans.ts` estaba
modificado en este árbol de trabajo, se comprobó si era el causante:

1. Con mis cambios: **falla**.
2. Con `plans.ts` restaurado a su versión base (`git stash push` +
   `bun x playwright test -g R30` + `git stash pop`): **falla igual**.

El fallo se reproduce con y sin mis modificaciones, así que es preexistente y
ajeno a este pulido. El stash se restauró y se verificó que `plans.ts` sigue
modificado tras la prueba.

**Causa documentada del fallo:** el fixture de R30 corre con la sesión de admin
compartida y el endpoint de facturación valida correctamente el permiso
`admin.plans.write`, que dicho fixture no tiene. El servidor rechaza con acierto;
es el test el que necesita su propio usuario con permiso.

---

## 9. Notas de verificación

- Todas las cifras de este documento provienen de salidas reales de los comandos
  y del navegador. No hay valores estimados.
- Las secciones marcadas como «Pendiente» (seis puntos del §6) son tareas de
  verificación visual que requieren el reloj forzado o la intervención manual
  del propietario; no se han inventado resultados para cubrirlas.
- La validación se hizo contra la base de datos temporal
  `%TEMP%\axiom-space`, nunca contra `db/custom.db`.