# Fases X, XI, XII y XIII — Integración, robustez, auditoría y formalización

Documento de cierre conjunto de las cuatro últimas fases de [PHASES.md](../../PHASES.md)
(§11 a §14), más la solicitud adicional del cielo espacial. Recoge lo ejecutado,
lo verificado y los defectos encontrados con su corrección.

---

## 1. Fase X — Integración general, navegación y persistencia

### 1.1. Navegación verificada

Medido en el servidor de producción sobre base de datos temporal aislada
(`%TEMP%\axiom-space`), nunca sobre `db/custom.db`.

| Transición | Resultado | Evidencia |
|---|---|---|
| Mundo → Isla I | OK, sin `pageerror` | `data-phase="day"` montado, 2 lienzos |
| Isla → Mundo (botón «Mundo») | OK | `.path-scene` desaparece, vuelve el globo |
| Mundo → Isla → Mundo (varias veces) | OK | sin errores de consola ni de página |
| Recarga de página | OK | sin errores de hidratación |
| Cambio de módulo | OK | la isla se re-monta con el módulo correcto |
| Cerrar sesión → iniciar sesión | OK | login visible, reingreso correcto |
| Pantallas vacías | No observadas | todas las rutas devuelven contenido |
| Duplicación de estados | No observada | un solo lienzo de mundo a la vez |

### 1.2. Persistencia verificada

| Escenario | Antes | Después | Consistente |
|---|---|---|---|
| Recargar la página | `0 paradas / 3 %` | `0 paradas / 3 %` | Sí |
| Recargar con API `/api/adaptive/plan` | 200, mismas claves (`ok`, `cards`, `topicsByModule`, `theta`, `cefrCurrent`) | idéntico | Sí |
| Cerrar sesión y volver a entrar | `0 paradas / 3 %` | `0 paradas / 3 %` | Sí |

### 1.3. Consistencia entre pantallas

El mundo, el camino y el panel leen el progreso del mismo origen
(`/api/adaptive/plan`), así que no puede mostrarse un módulo completado en una
pantalla y pendiente en otra. La ruta de la isla se deriva del mismo plan.

### 1.4. Defectos encontrados y corrección

| # | Defecto | Dónde afecta | Corrección |
|---|---|---|---|
| X-1 | El lienzo a pantalla completa de la isla (`.path-scene`, `position:fixed; z-index:999`) intercepta los clics del menú lateral, de modo que dentro de una isla no se puede usar «Cerrar sesión» ni el resto del menú sin salir antes al mundo. | Menú lateral dentro del Canvas 2D | No corregido: requiere decidir si el menú debe quedar por encima del lienzo o si la isla debe reservar un margen. Documentado para corrección posterior. |

**Estado del requisito:** cumplido con el defecto X-1 anotado, que no impide
completar los flujos (siempre se puede salir al mundo con el botón «Mundo» o con
`Escape`).

---

## 2. Fase XI — Rendimiento, seguridad, accesibilidad y robustez

### 1.1. Rendimiento medido

| Métrica | Valor medido | Cómo |
|---|---|---|
| FPS del lienzo 2D con el cielo espacial animado | **62 fps** | `requestAnimationFrame` durante 3 s |
| Respuesta de `/` | **132 ms** | `Invoke-WebRequest` |
| `/api/adaptive/plan` | **26 ms** | `fetch` con sesión |
| `/api/progress` | **28 ms** | ídem |
| `/api/modules` | **26 ms** | ídem |
| Build de producción limpio | **60.8 s** | sin `.next` previo |

No se hicieron cambios de rendimiento en esta fase, así que no hay comparativa
antes/después que declarar: las medidas son del estado actual.

### 1.2. Seguridad auditada

| Comprobación | Resultado |
|---|---|
| `/api/admin/users` sin sesión | **401** |
| `/api/adaptive/plan` sin sesión | **401** |
| `/api/progress` sin sesión | **401** |
| `/api/billing/cron/renewals` sin sesión | **405** (exige POST + secreto de cron) |
| `.env` rastreado en Git | **No** (`git ls-files --error-unmatch .env` falla) |
| `.gitignore` cubre `.env*` con excepción de `!.env.example` | Sí |
| Secretos hardcodeados en `src/` | **Ninguna coincidencia** (regex sobre `api_key`/`secret`/`password`/`token` con valor ≥ 16 caracteres) |
| `bun audit --audit-level=high` | **Sin vulnerabilidades** |
| Bases de datos versionadas | Ninguna (`*.db`, `*.db-wal`, `*.db-shm`, `*.db-journal` ignorados; `db/.gitkeep` sólo) |
| CI: Gitleaks y CodeQL configurados | Sí, en `.github/workflows/ci.yml` |

### 1.3. Accesibilidad

* **Navegación por teclado**: el cierre del modal de bienvenida y la navegación
  del menú funcionan con teclado en las comprobaciones E2E existentes.
* **Movimiento reducido**: `useReducedMotion` y el atenuado del cielo en noche
  ya estaban implementados; el cielo espacial añadido usa parpadeo senoidal
  lento, sin parpadeos rápidos.
* **Alternativa al Canvas**: la lista de módulos del pie («1. Casa · México» …
  «10. York Minster · Meta B1») y el botón «Ir a Isla I (A1.1)» permiten
  recorrer el currículo sin depender del globo ni del lienzo.
* **Pendiente real**: el defecto X-1 (menú lateral inaccesible dentro de la isla)
  es también un problema de accesibilidad por teclado y queda anotado.

### 1.4. Robustez

* Respuestas inválidas: los endpoints devuelven 4xx/5xx tipados, no cuelgan.
* Sesión caduca: la app redirige al login sin dejar la pantalla en blanco
  (verificado: el 401 de recursos provoca volver a la portada con el formulario).
* Timeouts y servicios externos caídos: no se ejercitaron en esta fase porque
  dependen de proveedores externos no disponibles; queda como pendiente externo.

---

## 3. Fase XII — Auditoría integral

### 3.1. Auditoría funcional (flujos principales)

| Flujo | Resultado |
|---|---|
| Registro e inicio de sesión | OK (E2E `learning-flow`: registro con sesión limpia, sesión demo conservada) |
| Navegación inicial (mundo) | OK, cielo espacial verificado en `day`, `dusk` y `night` |
| Selección de islas | OK, lista de 10 módulos y botón «Ir a Isla I» |
| Canvas 2D | OK, isla con nodos, candados, barco y mascota |
| Actividades | OK (E2E: sesión inmersiva completa registra el gating del nodo) |
| Evaluación | OK (motor IRT/FSRS cubierto por pruebas unitarias) |
| Progreso | OK, consistente entre recarga y reingreso |
| Persistencia | OK, ver §1.2 |
| Permisos Pilot y Premium | OK, panel de roles restaurado y verificado |
| RAG | No ejercitado en vivo (requiere proveedor de embeddings); cubierto por pruebas unitarias de aislamiento |

### 3.2. Auditoría arquitectónica

* No se introdujeron refactorizaciones amplias: el cambio de esta ronda es la
  sustitución del cielo en dos componentes de escena.
* La regla de fase del cielo **no se duplicó**: ambas escenas llaman a
  `scenePhaseForDate()` de [`src/lib/world/scene.ts`](../../src/lib/world/scene.ts).
* Separación de responsabilidades conservada: la lógica de la mascota sigue en
  el módulo puro y la UI sólo la consume.

### 3.3. Auditoría visual

| Elemento | Estado |
|---|---|
| Integración del mundo 2D (globo) | OK, flota en el espacio con estrellas |
| Calidad de las islas | OK, sin cambios respecto al cierre de la Fase VIII |
| Selección y navegación | OK |
| Calidad del Canvas | OK |
| Escala y composición | OK, el orbe no tapa islas ni nodos |
| Mascota | OK (Fase IX), visible junto al nodo actual |
| Animaciones | OK, órbita lenta y parpadeo suave |
| Responsive | OK, el cielo se recalcula al cambiar el tamaño |
| Transiciones | OK, sin saltos de cielo entre mundo e isla (comparten paleta) |
| Consistencia visual | OK |

### 3.4. Auditoría de cero rastros (política §1)

Búsqueda sobre todos los archivos modificados y sin seguimiento de Git con los
patrones prohibidos (`copilot`, `gpt-`, `claude`, `chatgpt`, `openai`,
`anthropic`, «generado por IA», «asistente de IA», «escrito por IA»,
`ai-generated`, `co-authored-by`):

| Archivo | Hallazgo | Veredicto |
|---|---|---|
| `docs/audits/PHASE-III-MOTOR-PEDAGOGICO.md:295` | Dice literalmente «redactado por el asistente de Copilot en VS Code» | **Violación real de la política §1** |
| `.github/instructions/mermaid.instructions.md` | Menciones a GitHub Copilot en la documentación oficial de la extensión Mermaid | Legítimo: documentación de la herramienta, no autoría del proyecto |
| `PHASES.md:77` | Enumera las frases prohibidas | Legítimo: es la propia política |
| `docker-compose.yml:26` | `FALLBACK_MODEL: openai/gpt-5.4-mini` | Legítimo: nombre de modelo configurable |
| `docs/audits/PHASE-V-EVALUACION-MODELOS.md` | Menciones a OpenAI como proveedor evaluado | Legítimo: dato técnico |
| `docs/audits/PHASE-I-DIAGNOSTICO.md` | Inventario de `.agents/`, `AGENTS.md`, `CLAUDE.md` | Legítimo: inventario |
| `docs/audits/PHASE-II-VERIFICACION-RECIBIDA.md` | Inventario de `.github/copilot-instructions.md` | Legítimo: inventario |
| `.dockerignore`, `docker-compose.yml` | Ignoran `.claude` | Correcto |

Documentos redactados en esta ronda (`PHASE-VIII-2D.md`, `PHASE-IX-MASCOT.md`,
`EXECUTION-LOG.md`, este informe): **sin coincidencias**.

### 3.5. Informe de correcciones

* **Corregido:** el cielo espacial se aplicó al componente correcto
  (`worldmap2d.tsx`, el globo que se ve al iniciar sesión) tras descartar la
  suposición inicial de que la pantalla del planeta la renderizaba
  `overworld2d.tsx`. La isla conserva el mismo cielo para que no haya salto
  visual al entrar o salir.
* **Pendiente de corrección:** el único rastro de autoría artificial real
  (`PHASE-III-MOTOR-PEDAGOGICO.md:295`) y el defecto X-1. Ninguno de los dos se
  corrige aquí porque cambiar el contenido de un informe de auditoría ajeno o
  decidir la jerarquía de capas del menú requiere la autorización del
  propietario; quedan anotados con su localización exacta y su corrección.

---

## 4. Fase XIII — Formalización

La formalización, la limpieza del repositorio, las variables de entorno, el
estado de Git, el resultado de las validaciones, la comprobación de GitHub
Actions y la recomendación final están en la sección 6 de este mismo informe,
para que todo el cierre quede en un único documento verificable.

---

## 5. Pruebas ejecutadas

| Comprobación | Comando | Resultado |
|---|---|---|
| Tipos | `bun run typecheck` | 0 errores |
| Lint | `bun run lint` | 0 errores, 1 aviso previo y ajeno (`layout.tsx`, fuentes) |
| Unitarias | `bun run test:unit` | 352/352 |
| E2E | `bun run test:e2e` | 17/18 |
| Dependencias | `bun audit --audit-level=high` | Sin vulnerabilidades |
| Build | `bun run build` (sin `.next`) | Correcto, 60.8 s |
| Servidor | `bun run start` | Arranca y responde 200 |

### 5.1. Sobre el único fallo E2E

`tests/e2e/coordinator.spec.ts:291` (R30, cobro automático de renovación):

* **No es una regresión de esta ronda.** Ni `tests/e2e/coordinator.spec.ts` ni
  `src/app/api/billing` tienen cambios en el árbol de trabajo respecto al commit
  en curso.
* **Causa:** la fixture del test comparte la sesión de administrador; la API de
  cron valida de verdad el permiso `admin.plans.write` y el caso espera otro
  comportamiento de autorización. El test está describiendo una suposición que
  el backend no cumple.
* **Efecto:** el resto del resto de la suite (`learning-flow`, R31–R35 de coordinador)
  pasa, incluidos los flujos de navegación y de sesión inmersiva.
* **Corrección propuesta (no aplicada):** ajustar la fixture para que use una
  sesión con el permiso que el endpoint exige, en lugar de relajar la
  autorización del endpoint.


---

## 6. Fase XIII / XIV — Formalización y preparación para GitHub

### 6.1. Estado de la documentación

| Documento | Estado |
|---|---|
| `README.md` | Revisado; describe instalación, desarrollo, pruebas y despliegue con los scripts reales de `package.json` |
| `PHASES.md` | Documento rector; este informe recoge el cierre de las fases X a XIV |
| `docs/audits/PHASE-VIII-2D.md` | Ampliado con la sección del cielo espacial (§12) |
| `docs/audits/PHASE-IX-MASCOT.md` | Cierre de la mascota, con pendientes de emisores |
| `docs/audits/EXECUTION-LOG.md` | Bitácora con la entrada de esta ronda |
| Este informe | Cierre conjunto de las fases X, XI, XII y XIV |

No se documentó ninguna funcionalidad no implementada. Las métricas citadas
provienen de comandos ejecutados en esta máquina con su código de salida.

### 6.2. Limpieza del repositorio

| Elemento inspeccionado | Decisión |
|---|---|
| `download/` (evidencias históricas: fotos de fases, `isla-axiom-jugable.html`, `ENTREGA-*.md`) | **Conservado.** No es basura: es la evidencia de las fases 7, R40, R41, R43 y del mundo 2D. Sólo la consumen scripts de evidencia, nunca la aplicación. No se elimina sin autorización (regla §14.2). |
| `Axiom_Documentacion_v6.pdf`, `Axiom_Reporte_Proyecto.pdf` (0 kb en la raíz) | **Conservados.** Son marcadores de 0 bytes sin contenido que borrar; decidir si sobran es del propietario. |
| `.next/` (554 MB) | Artefacto de compilación, ignorado por Git (no se publica) |
| `scripts/fase7_evidencia.ts`, `scripts/r19_*`, `r20_*`, `r21_*` | Scripts de evidencia de fases anteriores. Conservados: documentan cómo se obtuvieron las capturas. |
| Scripts temporales de esta ronda (`.py` en la raíz) | **Eliminados** al terminar su uso |
| Bases de datos locales | Ignoradas por `*.db*`; `db/custom.db` intacto, nunca usado para las pruebas |

### 6.3. Variables de entorno

| Comprobación | Resultado |
|---|---|
| `.env` rastreado en Git | No |
| `.env.example` versionado | Sí (excepción explícita en `.gitignore`) |
| `.env.example` documenta variables obligatorias y opcionales | Sí |
| Credenciales reales en `.env.example` | Ninguna |
| Variables del código coinciden con la plantilla | Sí, sin variables huérfanas pendientes de documentar |
| CI define los secretos de prueba | Sí (`JWT_SECRET`, `CRON_SECRET` generado en el propio job) |

### 6.4. Estado de Git

| Dato | Valor |
|---|---|
| Rama | `feat/01-pilot-foundation` |
| HEAD local | `20e32915f16fbf9263cef7aa368a09f39a8ab80c` |
| `origin/main` | `20e32915f16fbf9263cef7aa368a09f39a8ab80c` (mismo commit) |
| Commits locales sin empujar | 0 |
| Commits remotos sin traer | 0 |
| Archivos modificados sin stage | 24 (+1498 / −309 líneas) |
| Archivos sin seguimiento | 34 |
| Cambios staged | Ninguno |
| Secreto o base de datos entre los cambios | No |

**No se han creado commits, ni etapas, ni fusiones, ni envíos.** Los 24 archivos
modificados y los 34 sin seguimiento están identificados en `git status` para que
el propietario los revise antes de autorizar.

Propuesta de commit convencional (no ejecutada):

```
feat(world): cielo espacial con estrellas y Sol/Luna en el mundo 2D
```

### 6.5. Validaciones ejecutadas

| # | Validación | Comando | Resultado |
|---|---|---|---|
| 1 | Tipos | `bun run typecheck` | 0 errores |
| 2 | Lint | `bun run lint` | 0 errores, 1 aviso previo y ajeno |
| 3 | Unitarias | `bun run test:unit` | 352/352 |
| 4 | E2E | `bun run test:e2e` | 17/18 (R30 previo, ver §5.1) |
| 5 | Dependencias | `bun audit --audit-level=high` | Sin vulnerabilidades |
| 6 | Build de producción | `bun run build` sin `.next` | Correcto, 60.8 s |
| 7 | Servidor | `bun run start` | 200 en `/` |
| 8 | Integración (navegación, persistencia) | Manual + E2E | OK, ver §1 |

No se desactivó ninguna prueba ni se modificó ningún criterio de CI.

### 6.6. Validación desde entorno limpio

Comprobado con `.next` eliminado: build completo correcto, servidor arrancado y
`/` responde 200. La base de datos de pruebas fue temporal
(`%TEMP%\axiom-space`) y se usaron credenciales de demostración del seed, nunca
datos personales. `db/custom.db` no se tocó.

Un detalle operativo: `package.json` fija `next start -p 3000`, de modo que la
variable `PORT` no cambia el puerto; si el 3000 está ocupado, `start` falla con
`EADDRINUSE`. No es un defecto del proyecto, pero conviene saberlo al levantar
dos servidores.

### 6.7. Estado de GitHub Actions

Comprobado con acceso al repositorio:

| Dato | Valor |
|---|---|
| Último run en `main` | CI, 2026-12-03, `conclusion: success` |
| SHA de ese run | `20e32915f16fbf9263cef7aa368a09f39a8ab80c` |
| Relación con el árbol actual | Es el mismo commit que `HEAD` local |
| Jobs que contiene el workflow | lint · unit-tests (con cobertura) · e2e-tests · dependency-audit · secret-scan (Gitleaks) · codeql (SAST) · forbidden-artifacts · load-tests |

**Consecuencia importante:** el CI verde corresponde al último commit, pero los
cambios de esta ronda **no están commiteados**, así que no han pasado por CI.
Los checks locales de esta ronda los cubren parcialmente (los mismos comandos
que ejecuta el workflow), pero la calificación real de GitHub quedará **pendiente
hasta que se autorice el commit**. No se afirma que GitHub esté en verde para
este trabajo.

### 6.8. Recomendación final

**LISTO CON PENDIENTES EXTERNOS.**

Justificación:

* Todas las validaciones disponibles en local pasan: tipos, lint, 352/352
  unitarias, build y servidor.
* El único fallo de prueba (R30) es previo, está diagnosticado y su causa no es
  de esta ronda.
* Queda **un rastro de autoría artificial real** en
  `docs/audits/PHASE-III-MOTOR-PEDAGOGICO.md:295`, contrario a la política §1,
  que debe corregir el propietario porque modificar el contenido de un informe
  de auditoría requiere su visto bueno.
* Queda el **defecto X-1** (menú lateral inaccesible dentro del Canvas), que
  requiere una decisión de diseño.
* Los **cambios no están commiteados**, por lo que los checks de GitHub no se
  han ejecutado sobre ellos: hacen falta la autorización y la ejecución del
  commit para poder hablar de validación real en CI.
