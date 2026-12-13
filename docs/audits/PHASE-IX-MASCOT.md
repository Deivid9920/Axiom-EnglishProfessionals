# Fase IX — Máquina de estados de la mascota (Axi, el lémur)

Documento de cierre de la Fase IX de [PHASES.md](../../PHASES.md) (§10). Recoge lo
ejecutado, lo verificado, las decisiones tomadas y los defectos encontrados con su
corrección, para poder volver a revisarlos sin adivinar.

---

## 1. Alcance de la fase

| Requisito (§10) | Estado | Evidencia |
|---|---|---|
| 10.1 Estados: idle, caminar, correr, saludar | Hecho | `MascotMood` en `src/lib/world/mascot.ts:15` |
| 10.1 Reacción a selección de isla | Hecho | `openIslandWithVine` (`src/app/page.tsx:388`) |
| 10.1 Reacción a entrada en actividad | Hecho | `startLesson` (`src/app/page.tsx:406`) |
| 10.2 Sin animaciones sin control (enfriamiento) | Hecho | `MascotScheduler.accept` (`src/lib/world/mascot.ts:198`) |
| 10.2 Duración acotada → vuelta a idle | Hecho | `MascotScheduler.tick` (`src/lib/world/mascot.ts:233`) |
| 10.3 Movimiento reducido | Hecho | `useReducedMotion` + `vars.__reduced` |
| 10.3 Eficiencia del RAF en segundo plano | Hecho | throttle 60→30 fps y pausa por `document.hidden` |
| 10.4 Expresiones: satisfacción, duda, sorpresa | Hecho | `happy`, `doubt`, `surprise` en SVG y en 3D |
| 10.4 Reacción del sprite 2D junto al nodo | Hecho | `axiReactionOffset` consumido en `overworld2d.tsx` |

---

## 2. Arquitectura aplicada

La regla pedagógica del repo exige que la lógica sea determinista y verificable, y
que la UI **no** decida animaciones. Por eso la fase se dividió en dos capas:

```
evento real del producto ──► MASCOT_EVENT (window) ──┬─► MascotScheduler (puro) ──► mood + mensaje + holdMs ──► .mascota.mood-<ánimo>
                                                     └─► axiReactionFor / axiReactionOffset (puro) ──► sprite 2D del nodo
```

* **Módulo puro** [`src/lib/world/mascot.ts`](../../src/lib/world/mascot.ts): tipos,
  reglas por evento (`RULES`), `mascotCueFor` determinista por día, `MascotScheduler`,
  `axiReactionFor` / `axiReactionOffset` / `AXI_REACTION_MS`, `MASCOT_EVENT` y el
  detalle tipado `MascotEventDetail`. Sin DOM ni three.js: se prueba en Vitest.
* **Consumidores**: `Mascota` en [`src/app/page.tsx`](../../src/app/page.tsx:1477),
  `Mascot3D` en [`src/components/scene3d.tsx`](../../src/components/scene3d.tsx:449) y
  el sprite Axi de [`src/components/overworld2d.tsx`](../../src/components/overworld2d.tsx:1200).
* **Un solo nombre de evento**: `MASCOT_EVENT` vive en el módulo puro y lo importan
  la UI y el mundo 2D, de modo que ambos reaccionan exactamente a los mismos hechos.

### Eventos reales cableados

| Evento | Origen (dato real, no simulado) |
|---|---|
| `greeting` | montaje de la app (una vez por carga, frase del día) |
| `streak` | `chips.streak` (a partir de 3 días) |
| `island-selected` | `openIslandWithVine(code)` al pulsar isla |
| `island-entered` | `handleVineComplete` al terminar la transición de liana |
| `activity-started` | `startLesson(l)` al abrir lección |
| `answer-correct` / `answer-wrong` | `checkAnswer(ok)` en `ExerciseView` |
| `node-completed` | `completeLesson` / `handleSessionDone` |
| `module-completed`, `daily-goal` | existen en la máquina pero **no tienen emisor real aún** (ver §6) |

---

## 3. Verificación ejecutada

Todos los comandos se corrieron en el repo con Bun; los resultados son literales.

| Comprobación | Resultado |
|---|---|
| `bun x tsc --noEmit` | **0 errores** |
| `bun run lint` | **0 errores** (1 aviso preexistente: `no-page-custom-font` en `layout.tsx`) |
| `bun run test:unit` | **348/348** (33 ficheros), incluidos 19 de `tests/unit/mascot.test.ts` |
| `bun x playwright test tests/e2e/learning-flow.spec.ts` | **7/7** |
| `bun x playwright test` (todo) | **17/18** — el fallo es R30, defecto ajeno y ya diagnosticado (§5) |
| `bun run build` | **exitoso** |

### Verificación en vivo (servidor de producción + BD temporal aislada)

Servidor `bun run start` con `DATABASE_URL` apuntando a
`%TEMP%\axiom-p9-live/dev.db` (base temporal, nunca la persistente) y semilla
completa. Sesión iniciada con `admin@axiom.mx`. Resultados observados:

1. La mascota 3D se monta y el **saludo** aparece a los ~1,2 s
   (`mascota mood-wave`, «¡Hola! Soy Axi, tu lémur guía…»).
2. Pulsar **«Ir a Isla I»**: emite `island-selected` con `island: "Casa"` y luego
   `island-entered` al completar la liana; la clase pasa a `mood-surprise` con
   «¡Casa! Suena a paraíso… Axi se cuelga de la liana.»
3. `answer-correct` → `mascota mood-happy`, «¡Muy bien! Esa iba con cola de lémur.»
4. `answer-wrong` → `mascota mood-doubt`, «Casi. Axi también se enreda con los
   phrasal verbs.»
5. `node-completed` → `mascota mood-party`, «¡Nodo dominado! Así se salta.»
6. **Ruta de respaldo SVG** (WebGL invalidado a propósito): las tres expresiones
   nuevas se renderizan como `<g class="mascot-mood">` con ojos cerrados en arco y
   sonrisa (happy), ceja alzada y signo «?» (doubt) y ojos grandes con boca abierta
   (surprise).
7. La isla abre correctamente con el sprite de Axi junto al nodo actual y el barco
   en el muelle final (evidencia visual conservada).

---

## 4. Decisiones de diseño (y por qué)

1. **Determinismo por día, no aleatorio.** `mascotCueFor` elige el mensaje con
   `dayIndex() % pool.length`. La misma persona ve el mismo mensaje todo el día y los
   cambios son predecibles; evita el «animaleatorio» que distrae.
2. **Un solo planificador por mascota.** Antes cada animación traía su temporizador
   en el componente; ahora `MascotScheduler` concentra enfriamientos, prioridades y
   duración. Esto es lo que hace cumplible §10.2 y lo que se puede probar sin navegador.
3. **El enfriamiento se aplica a todos los eventos, celebraciones incluidas.**
   Corrección propia: al principio las celebraciones quedaban exentas y podían
   repetirse sin límite. Se documenta aquí como defecto corregido (§5).
4. **La UI sólo informa hechos.** `page.tsx` ya no construye frases ni decide
   duraciones: emite `{ event, island, n }` y la máquina resuelve el resto. Es la única
   forma de que la regla pedagógica no dependa de la capa de presentación.
5. **`islandName(code)` derivado del índice compartido.** `COURSE_MODULES` e
   `ISLAND_NAMES` comparten índice (la misma parada de la ruta México → York), así que
   el código del módulo basta para nombrar la isla. Se descartó indexar `ISLAND_NAMES`
   por código de módulo (no es un mapa) y también una regex con doble escape que
   habría que mantener a mano.
6. **Los clips 3D existentes se reutilizan.** El GLB sólo trae `idle`, `run` y
   `AttackMelee`; `happy`/`surprise`/`doubt` se mapean a esos clips cambiando tempo y
   gesticulación, en lugar de inventar animaciones que el recurso no tiene.
7. **El sprite 2D consume la misma reacción pura.** `axiReactionOffset` es envolvente
   senoidal acotada a [0,1]: arranca y acaba en cero, así el sprite no «salta» de
   posición al terminar la reacción.

---

## 5. Defectos encontrados y corregidos

### 5.1 Propios de esta fase (corregidos y verificados)

| # | Dónde afecta | Síntoma | Cómo se corrigió |
|---|---|---|---|
| A | `src/lib/world/mascot.ts:198` | Las celebraciones (`cooldownMs: 0`) podían repetirse sin límite, justo lo que prohíbe §10.2 | El enfriamiento se evalúa para **todos** los eventos por igual; las celebraciones usan enfriamiento 0 sólo porque su evento de origen ya es poco frecuente |
| B | `src/app/page.tsx:1477` (`Mascota`) | Refs escritas durante el render y `setState` sincrónico dentro de efectos: lint fallaba con 4 errores | Scheduler creado con `useState(() => …)`, `reducedRef` sincronizado en un `useEffect`, y el reset por cambio de movimiento reducido dentro de un temporizador |
| C | `src/app/page.tsx:406` | Al abrir una lección la mascota no reaccionaba: faltaba emisor de `activity-started` | `setLesson` se envolvió en `startLesson`, que emite el evento real antes de cambiar el estado |
| D | `src/app/page.tsx` (`Mascota`) | `vars` tipado como `string | number`: el booleano de movimiento reducido no casaba | `vars` acepta `string | number | boolean` y `__reduced` acepta `true`, `1`, `'true'`, `'1'` |
| E | `src/components/overworld2d.tsx:1200` | El listener del sprite vivía dentro de `init()` y no se podía retirar (fuga al desmontar) | El listener se registra en el ámbito del efecto y se retira junto al resto de recursos de Pixi |
| F | `src/app/page.tsx` | Los mensajes de isla usaban un nombre inexistente (`ISLAND_NAMES` indexado por código) | `islandName(code)` derivado del índice compartido con `COURSE_MODULES` |

### 5.2 Ajenos (no tocar; ya diagnosticados)

| # | Dónde afecta | Síntoma | Cómo corregir (no aplicado) |
|---|---|---|---|
| G | `tests/e2e/coordinator.spec.ts:291` (R30) | Espera 401/403 y recibe 200 en `/api/billing/cron/renewals` | El spec aplica `test.use({ storageState: AUTH_FILE })` también a la fixture `request`, y `admin@axiom.mx` tiene roles ADMIN+COORDINADOR (`seed_r25.ts` hace upsert sin retirar ADMIN), por lo que la petición autoriza por `admin.plans.write`. Evidencia: 401 sin cookie, 200 con cookie (`authorizedVia: "admin"`); 11/11 al fijar `CRON_SECRET` explícito. Corrección: usar una fixture `request` sin `storageState` o un usuario sin `admin.plans.write`. **No es regresión** (ninguno de los 4 ficheros implicados aparece en `git diff HEAD --stat`) |
| H | `src/components/scene3d.tsx` (`TravelGlobe`) | Quedó sin consumidores al retirar el globo 3D de Métricas (pulido previo) | Si se quiere limpieza total: borrar `TravelGlobe` y sus tipos. No se borró para no tocar código ajeno al alcance de esta fase |

---

## 6. Pendientes con emisor real (cómo corregir)

| Evento sin emisor | Dónde falta | Cómo corregirlo |
|---|---|---|
| `module-completed` | No hay todavía un hecho real de «isla terminada»; `isCurrentCompleted` existe en `PathScene` pero sólo alimenta métricas | Emitirlo desde el sitio que detecta que el último nodo del módulo quedó dominado (hoy el barco zarpa sin notificar a la mascota) |
| `daily-goal` | La meta diaria se calcula en el panel (`todayMinutes`/`targetMinutes`) pero no se emite al alcanzarse | Emitir cuando `todayMinutes` cruza `targetMinutes`, una vez por sesión |

No se inventaron emisores: la máquina tiene la regla, pero sin dato real no se
dispara. Quedan anotados aquí para no perderlos.

**Regresión conocida de los clips 3D:** `Mascot3D` selecciona clip con
`(m === 'wave' && acts.wave) || (m === 'party' && acts.party) || …`, donde `acts.wave`
y `acts.party` sólo existen si el GLB trae `attackmelee` y `run`. Si el GLB cambia de
nombre de clip, la mascota cae silenciosamente a `idle`. Detección posible: comprobar
`acts.wave`/`acts.party` al cargar y registrarlo; no se implementó para no ampliar el
alcance.

---

## 7. Archivos tocados en esta fase

| Archivo | Cambio |
|---|---|
| `src/lib/world/mascot.ts` | **nuevo** — máquina de estados pura, eventos, reacciones 2D |
| `tests/unit/mascot.test.ts` | **nuevo** — 19 pruebas (determinismo, enfriamientos, prioridades, reducido, contrato UI, sprite) |
| `src/app/page.tsx` | `Mascota` reescrita sobre el scheduler; `useReducedMotion`; `islandName`; `startLesson`; emisiones de `answer-*`; importa `MASCOT_EVENT` |
| `src/components/scene3d.tsx` | `Mascot3D`: mapeo de `happy`/`surprise`/`doubt` a clips existentes, gestos nuevos, throttle 60→30 fps y pausa por `document.hidden` |
| `src/components/overworld2d.tsx` | sprite Axi: reacción real al mismo evento global, con limpieza del listener |
| `src/app/globals.css` | `.mascota.mood-happy|surprise|doubt`, `.mascot-doubt-mark` y `@keyframes axiomDoubt` |

---

## 8. Sobre los rastros de IA

No se añadió ninguna atribución de IA en código, comentarios, documentación ni
pruebas. Los únicos marcadores son los comentarios de fase (`Fase IX (§10.x)`),
coherentes con los que ya usaba el repo para fases anteriores.