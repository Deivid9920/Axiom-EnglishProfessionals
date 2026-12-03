# Axiom Inglés Profesional — Protocolo de Ingeniería

Estas reglas aplican a este repositorio. Axiom Náhuatl es un proyecto hermano con currículo y contenidos propios; no mezcles sus requisitos con los de Inglés Profesional.

## 1. Antes de actuar

- Revisa `README.md`, `docs/operacion/Ejecucion.txt`, `docs/operacion/CONEXIONES.md`, `.env.example`, `CLAUDE.md` y las reglas de `.agents/` pertinentes. Trata los documentos históricos como evidencia de su fecha, no como configuración necesariamente vigente.
- Antes de crear servicios, endpoints o persistencia, inspecciona `package.json`, `prisma/schema.prisma` y el código existente en `src/lib/`.
- Antes de modificar, revisa rama, HEAD, `git status --short`, `git diff` y `git diff --cached`. Distingue cambios propios de cambios preexistentes; no restaures ni descartes archivos por conjetura.
- Audita primero los scripts, migraciones y planes proporcionados: comprueba rutas, runtime/gestor de paquetes y cualquier efecto sobre bases de datos, secretos o reglas pedagógicas. Expón los riesgos antes de ejecutar operaciones destructivas.
- Para cambios de Next.js, consulta la guía correspondiente a la versión instalada en `node_modules/next/dist/docs/` y respeta sus avisos de deprecación.

## 2. Principios de ingeniería

1. **Evaluación determinista.** La lógica pedagógica y los algoritmos existentes son la fuente de verdad para evaluar. Inspecciona `src/lib/pedagogy/` y `src/lib/algorithms/` antes de cambiarla. No sustituyas una evaluación crítica por una decisión exclusiva de un LLM.
2. **Integridad pedagógica.** Respeta las reglas, umbrales y experiencia establecidos por el código, las especificaciones vigentes y sus pruebas. No expongas métricas internas al estudiante si la interfaz ofrece una representación pedagógica. No debilites pruebas para ocultar defectos; corrige pruebas obsoletas solo con justificación y conservando su intención.
3. **Honestidad y fallos explícitos.** Deriva métricas de datos reales. Propaga y registra errores de componentes críticos con el manejo tipado del proyecto. Usa fallbacks solo para servicios diseñados como opcionales y sin presentar resultados simulados como reales.
4. **Seguridad y acceso.** Reutiliza autenticación y autorización existentes (`src/lib/auth/`, `src/lib/types.ts` y los guards de rutas). Valida entradas con los patrones del proyecto, conserva la CSP de `src/proxy.ts` y no introduzcas secretos en código, logs, informes ni pruebas. No presupongas que una ruta está protegida: compruébalo.
5. **Eventos y auditoría.** `src/lib/events/` persiste el evento en `SystemEvent` antes de emitirlo en el bus en proceso. Conserva ese orden y prueba los cambios pertinentes; no atribuyas al bus garantías distribuidas o de entrega que no implementa.
6. **Nuevas capacidades.** Añade pruebas apropiadas, conserva accesibilidad y patrones visuales existentes, y evita dependencias externas obligatorias si el flujo puede seguir siendo opcional. Verifica los modos de ejecución que realmente soporta el proyecto.
7. **Entorno y dependencias.** CI usa Bun; consulta `package.json` y `.github/workflows/` para los comandos vigentes. Conserva los lockfiles existentes y no mezcles ni regeneres gestores de paquetes sin autorización. Mantén `.env` y datos locales fuera de Git; usa `.env.example` como plantilla, sin inventar credenciales o proveedores.
8. **Bases de datos y Git.** El esquema vigente está en `prisma/schema.prisma`; comprueba siempre el destino efectivo de `DATABASE_URL`. No ejecutes reset, seed, migraciones o cambios destructivos sobre datos persistentes sin autorización explícita. Aísla las pruebas en bases temporales. No cambies de rama, alteres historial, crees commits o hagas `git push` sin autorización explícita para esa operación; nunca hagas push sin ella.

## 3. Validación y comunicación

- Usa los scripts reales de `package.json`; ejecuta las comprobaciones pertinentes al cambio y registra el comando, resultado y limitaciones. No informes como ejecutada una prueba que solo inspeccionaste.
- Si algo falla, conserva el código de salida y la evidencia relevante, separa hechos de hipótesis y diagnostica la causa antes de proponer una corrección.
- No elimines documentos, artefactos o datos locales cuya finalidad o procedencia no esté clara. Clasifícalos y pide autorización si su eliminación es necesaria.
- Antes de preparar staging, revisa el estado y el diff completo, excluye secretos, bases de datos, cachés y archivos de usuario, y verifica el diff staged.

Los bloques delimitados por marcadores `nextjs-agent-*` son administrados por la versión instalada de Next.js. Consérvalos; el generador los actualiza.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
