# Fase VII — Auditoría e integración del mundo 3D principal

Fecha de ejecución: ronda Fases VII + VIII (misma sesión, entornos 3D).
Rama: `feat/01-pilot-foundation` · HEAD: `20e3291` · Sin commits (autorización pendiente).

## 1. Objetivo y resultado

Convertir el mundo 3D **existente** en el espacio principal de navegación posterior al
inicio de sesión (PHASES.md §8), sin reemplazarlo ni reconstruirlo, consumiendo el
progreso real del usuario.

**Resultado: cumplido.** Tras iniciar sesión, el usuario entra al mundo 3D de islas
(`Landscape3D` con sus 6 biomas, lémur compañero y degradación WebGL intactas); cada
isla es un módulo real del plan adaptativo; la selección abre la ficha contextual con
datos reales y la acción «Entrar» / «Seguir practicando» abre el mundo Canvas 2D del
módulo; al salir de las actividades se vuelve al mundo 3D.

## 2. Reutilización obligatoria (§8.1)

| Elemento | Decisión |
|---|---|
| `src/components/landscape3d.tsx` | **Reutilizado tal cual** como mundo del hub. Sin reescritura, sin assets externos. |
| `src/components/world/*` (terrain, flora, decor, water, waterfall, nodes, lemur, glbLayer, cameraRig, shaders, util, props) | Intactos. |
| `src/lib/world/configs.ts` (`WORLDS`, `PHASE_SKY`) | Intacto; consumido por el hub. |
| `/lab-isla` (laboratorio R38) | Se mantiene como visor de evidencia; **no** es la navegación. |
| Cambios en `landscape3d.tsx` | Dos adiciones acotadas, ambas opcionales y sin efecto por defecto: prop `selectedId` (§8.5, realce de la isla seleccionada) y calidad gráfica adaptable (§8.6). |

## 3. Flujo implementado (§8.2)

`login → mundo 3D de islas → explorar/arrastrar/zoom → isla = módulo → ficha contextual
(nombre, descripción, nivel, progreso, actividades completadas, estado de acceso) →
«Entrar» / «Seguir practicando» → mundo Canvas 2D del módulo (transición lémur existente)
→ al salir, regreso al mundo 3D`.

Verificado en vivo (servidor de producción sobre build real, base temporal aislada):

- Entrada al hub con datos reales del plan (módulo vigente `m1`, 4 de 13 actividades, 31 %).
- Selección de isla bloqueada: la ficha muestra **«Completa todas las lecciones del módulo anterior»**
  (texto real del plan, no inventado) y el botón queda deshabilitado.
- «Seguir practicando» abre el mundo 2D del módulo (Overworld2D) y el botón «Mundo» devuelve al 3D.
- Medición en el hub: **60 fps**, 172 draw calls, 328 318 triángulos, 114 geometrías, 7 texturas.

## 4. Única fuente de verdad (§8.3 y §9.1)

- El hub consume **`/api/adaptive/plan`** (el mismo endpoint que el globo 2D, el
  archipiélago 2D y Métricas). No calcula progreso, desbloqueos ni puntuaciones.
- `src/lib/world/islands.ts` (nuevo, capa pura) traduce tarjeta del plan → nodo 3D y
  ficha contextual; `src/lib/world/scene.ts` (nuevo, capa pura) unifica
  `sceneVariantFor` y el ciclo día/noche, que antes vivían duplicados en `src/app/page.tsx`.
- `src/lib/world/islands.ts` also expone `ISLAND_NAMES`, ahora compartido con
  `worldmap2d.tsx`: la isla 3D y la isla 2D de un módulo se llaman igual.
- Estado visual ≠ progreso: la cámara (`requestFocus`) y el realce (`selectedId`) son
  navegación; el bioma se deriva del **módulo vigente del plan**, con la misma regla que
  el camino 2D (§8.4).

## 5. Accesibilidad y degradación (§8.6)

- El canvas 3D es `aria-hidden` (declarado por `Landscape3D`): toda la navegación existe
  además en DOM — fila de 10 islas con estado (`aria-pressed`), ficha con `aria-live`,
  botones reales y acción por teclado.
- **Sin WebGL verificado en vivo**: al romper `getContext('webgl*')` antes de cargar, el
  hub degrada al globo 2D existente con los mismos datos y las mismas acciones
  (`onFail` → `WorldMap2D`). Sin errores en consola.

## 6. Calidad visual (§8.5) y rendimiento (§8.6)

- `selectedId`: realce sostenido (1.3×) de la isla seleccionada, compatible con el hover;
  no altera la paleta ni la identidad del mundo.
- Calidad adaptable: si el fps real baja de 45 durante 3 s consecutivos, degrada en dos
  escalones (1. densidad de píxeles → 1; 2. sombras desactivadas). Nunca sube, nunca
  sacrifica estabilidad por efectos.

## 7. Defectos encontrados y corregidos en esta fase

| # | Defecto | Dónde afectaba | Corrección aplicada |
|---|---|---|---|
| V1 | El CSP de producción (`script-src` sin `'unsafe-eval') rompía PixiJS v8: el mundo 2D no montaba **solo en producción** (`WorldMap2D init error`) | `src/proxy.ts` + `overworld2d.tsx` + `worldmap2d.tsx` | Entrada oficial `pixi.js/unsafe-eval` importada antes de usar Pixi en ambos mundos. No se debilitó el CSP. Verificado: sin errores y con lienzo montado. |
| V2 | `react-hooks/refs`: lectura de `useRef` durante el render del hub | `src/components/islands3d.tsx` | El foco se pasa como valor derivado (`selectedCode || world.currentCode`), sin ref. |
| V3 | El mundo 3D a pantalla completa (`position: fixed; z-index: 999`) tapaba la barra lateral y el encabezado: dos pruebas E2E fallaban al hacer clic en «Avance» y en el conmutador de tema | `src/components/islands3d.tsx` | El hub usa el mismo contenedor que el mundo 2D (`.path-scene.has-3d-scene`, en flujo). Verificado: E2E 7/7. |

## 8. Validación ejecutada

| Comprobación | Resultado |
|---|---|
| `bun x tsc --noEmit` | 0 errores |
| `bun run lint` | 0 errores (1 aviso previo en `layout.tsx`, ajeno) |
| `bun run build` | correcto |
| `bun run test:unit` | **323/323** (32 ficheros; incluye `tests/unit/islands3d.test.ts`, 13 casos nuevos) |
| `bunx playwright test tests/e2e/learning-flow.spec.ts` | **7/7** (BD aislada temporal, servidor propio del config) |
| Evidencia visual | 6 capturas guardadas en el estado de sesión (ver §10) |

Notas de método: la evidencia se tomó con el **navegador integrado** sobre un servidor de
producción real (`bun run start`) con base temporal aislada; Chromium de Playwright no
arranca en este entorno (limitación del equipo, no del producto), por lo que
`scripts/fase7_evidencia.ts` queda escrito pero **sin ejecutar aquí**: sirve para repetir
la medición automática (capturas + `__d3d.stats()`) en un equipo donde Chromium arranque.
Una primera prueba E2E falló por reutilizar un servidor ajeno con otra BD (artefacto de
medición), no por defecto del código: se restauró el aislamiento del `webServer` y la
suite pasó 7/7.

## 8bis. Revisión del usuario: la integración 3D se retira (decisión de producto)

El usuario revisó en vivo la integración 3D + 2D y la calificó de **no ajustada a las
necesidades** pensadas. Decisión tomada y ejecutada:

- **Se retira el hub 3D como mundo principal.** `DashboardTab` vuelve a renderizar
  `WorldMap2D` (globo 2D giratorio) como espacio posterior al inicio de sesión.
- **Se elimina `src/components/islands3d.tsx`** (hub) y su prueba
  `tests/unit/islands3d.test.ts`.
- **`src/components/landscape3d.tsx` queda revertido a HEAD** (`git checkout HEAD --`):
  sus dos adiciones (`selectedId`, calidad adaptable) sólo tenían sentido dentro del hub
  rechazado; `/lab-isla` conserva su comportamiento validado.
- **Las islas siguen siendo 2D** (`overworld2d.tsx`) con nodos, progreso real y rutas,
  que es el mundo que el usuario reconoce como bueno.

Consecuencia sobre los pendientes de §9: los puntos **1, 2 y 3** (hub multi-isla 3D,
escala del compañero, persistencia de `selectedId`) **pierden su objeto** porque el hub
ya no existe; no se han aplicado y quedan anulados por esta decisión. Los puntos **4 y 5**
se mantienen como aplicables al mundo conservado y se trasladan a `PHASE-VIII-2D.md`.

### Evidencia de la corrección (re-ejecutada, no heredada)

| Comprobación | Resultado |
|---|---|
| `bun x tsc --noEmit` | 0 errores |
| `bun run lint` | 0 errores (1 aviso previo en `layout.tsx`, ajeno) |
| `bun run build` | correcto |
| `bun run test:unit` | **326/326** (32 ficheros; `tests/unit/islands3d.test.ts` eliminado, `tests/unit/world-islands.test.ts` +16) |
| `bunx playwright test tests/e2e/learning-flow.spec.ts` | **7/7** — el fichero quedó **sin diff neto vs HEAD** (aserciones restauradas al flujo del globo) |
| Evidencia visual (servidor real de producción, BD temporal aislada) | Globo 2D con **60 fps** medidos sobre `requestAnimationFrame`; isla 2D con nodos + muelle + barco **60 fps**; tableta 60 fps; arrastre del globo sin errores; **cero errores de consola** |

Capturas: `download/evidencia-mundo2d/01-globo2d.png`,
`02-isla-nodos-muelle-barco.png`, `03-isla-zoom-muelle.png`.

## 9. Pendientes (dónde afecta / cómo corregir)

1. **Hay dos «islas» conceptuales en 3D y 2D con geometrías distintas.** El mundo 3D
   coloca los módulos como estructuras sobre el camino de **una** isla; el mundo 2D dibuja
   una isla por módulo. Afecta a la coherencia visual entre ambos mundos (§8.5
   «distribución de islas»). Corrección: crear un hub 3D multi-isla (una plataforma por
   módulo alrededor del camino) reutilizando `world/terrain.ts` — cambio de gráfico, no de
   datos; requiere decisión de dirección.
2. **El compañero (GLB) llena el encuadre cuando la cámara se posa en el nodo vigente.**
   Afecta a la composición de la escena principal. Corrección: escalar/acotar la distancia
   mínima de la cámara en `world/cameraRig.ts` o reducir la escala del lémur en `world/lemur.ts`.
3. **El hub no persiste la última isla seleccionada** entre recargas. Afecta a
   «conserva el estado de navegación pertinente» (§8.2.10). Corrección: guardar
   `selectedCode` en `localStorage` (no confundir con progreso) y restaurarlo al montar.
4. **La calidad adaptable no se ha podido forzar en la medición** (60 fps estables en el
   equipo de prueba). Afecta a la evidencia de §8.6 en equipos modestos. Corrección:
   medir con perfil de CPU limitado (DevTools/`k6`) o añadir un umbral configurable.
5. **El globo 2D sigue mostrando «Tu ruta México → York» y el hub no.** Afecta a la
   continuidad de Identidad entre vistas. Corrección: mover el encabezado de ruta a un
   componente compartido por ambos mundos.
### Nota de método sobre los scripts de evidencia

Se intentó escribir un script propio (`scripts/mundo2d_evidencia.ts`) equivalente a
`scripts/fase7_evidencia.ts` y **se retiró sin ejecutar**: en un proceso suelto, el
lanzador de Chromium de Playwright se cuelga en este equipo (probado con el headless shell
bundled, con `channel: 'chrome'` y con `--no-sandbox`/`--disable-gpu`: `TimeoutError: launch
180000ms exceeded`), mientras que el **runner** de Playwright sí arranca (7/7). La
evidencia visual de esta corrección se tomó por tanto con el navegador integrado,
como se documenta arriba, y `scripts/fase7_evidencia.ts` queda como único script
listo para repetir la medición automática en un equipo donde el lanzador funcione.
