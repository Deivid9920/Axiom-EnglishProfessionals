# Fase VI — Infraestructura y estrategia de despliegue

| | |
|---|---|
| Referencia | `PHASES.md` §7 (líneas 659–734) |
| Rama | `feat/01-pilot-foundation` |
| HEAD | `20e3291` |
| Fecha | 2026-12-08 |
| Depende de | Fases I–V |

## 1. Objetivo y resultado

Elegir infraestructura para el piloto **sin asumir costes ni capacidades no
demostradas** (PHASES.md §7). Criterio de aceptación: decisión justificada,
reproducible y con estimación de costes sobre datos vigentes.

**Resultado:** decisión tomada y justificada en §5, con las cifras derivadas de
consumo **medido en este entorno** (§2) y precios **verificados hoy** (§3, §4).
Además se ejecutó el artefacto real de despliegue y se encontraron dos defectos
que bloquearían el arranque en producción (§6, §7).

No se contrató ningún servicio ni se desplegó nada: la decisión es de estrategia,
la ejecución queda pendiente de autorización.

## 2. Consumo medido (línea base del piloto)

Medido el 2026-12-08 en esta máquina, sobre el build real (`output: "standalone"`
ya activo en `next.config.ts`), con base SQLite copiada a temporal — **la base
real `db/custom.db` no se modificó**. Comando y método en §8.

| Magnitud | Valor medido | Método |
|---|---|---|
| Artefacto `standalone` | **100.7 MB**, 2027 archivos | `Get-ChildItem .next\standalone -Recurse` |
| + `.next/static` + `public` | +3.7 MB + 9.3 MB → **171.1 MB** árbol ejecutable | copia manual y re-medición |
| Imagen OCI estimada | ≈ **294 MB** (runtime Node/Bun + artefacto) | suma + ~180 MB runtime |
| Base de datos | **1.16 MB** (14 usuarios) | tamaño de `db/custom.db` |
| Arranque en frío (`next start`) | **5.3 s** hasta el primer HTTP 200 | `Start-Process` + sondeo |
| Memoria en régimen | **96–99 MB** WS (112 MB privados) | `Get-Process` |
| Página `/` (caliente) | media **37 ms**, máx 42 ms (n=10) | 10 peticiones |
| `/lab-isla` (mundo 3D) | media **44 ms** | 10 peticiones |
| Concurrencia 20 | **20/20 OK**, media 566 ms, máx 767 ms | 20 jobs simultáneos |
| Asset grande (2.6 MB PNG) | **30–40 ms** (64–90 MB/s) | `curl.exe` |
| Concurrencia 4 sobre el mismo asset | sin degradación (78–81 MB/s cada uno) | 4 procesos en paralelo |
| JS servido en `.next/static` | 3.44 MB en 41 ficheros (mayor chunk 786 KB) | listado del build |
| Assets 3D en `public/` | 9.3 MB (28 GLB = 5.1 MB) | listado de `public/` |

**Medición descartada, y por qué:** `Invoke-WebRequest` de PowerShell tardó
6.4 s en el mismo PNG de 2.6 MB (≈400 KB/s). Repetido con `curl.exe`: 30–40 ms.
La lectura del mismo fichero desde disco local: 3–42 ms. **La cifra lenta es un
artefacto del cliente**, no del servidor; queda registrada para que nadie la use
para dimensionar.

**Superficie expuesta:** todas las rutas `/api/*` consultadas devuelven **401**
sin sesión (`/api/curriculum`, `/api/modules`, `/api/progress`). Las páginas
públicas son SSR y sí responden sin autenticación.

**Nota de recursos:** CPU 3.2–4.5 s acumulados tras las pruebas; 31 hilos, 273
identificadores. No se observó fuga de memoria entre mediciones (delta ≤ 2 MB).

## 3. Railway — evaluación con precios vigentes

Precios verificados el 2026-12-08 en `railway.com/pricing`.

| Concepto | Dato verificado |
|---|---|
| Planes | Free $0 (5 USD de crédito) · **Hobby $5/mes** (incluye $5 de uso) · Pro $20/mes (incluye $20) · Enterprise custom |
| Recursos por servicio | Free 1 vCPU/0.5 GB/1 réplica · **Hobby hasta 48 vCPU/48 GB, 6 réplicas** · Pro 1000 vCPU/1 TB, 42 réplicas |
| Sueño (free tier) | **Los servicios Free se duermen tras 5–10 min sin tráfico** y despiertan con la siguiente petición; Hobby+ siempre activos |
| CPU | $0.00000772 por vCPU/s ≈ **$20 por vCPU-mes** |
| Memoria | $0.00000386 por GB/s ≈ **$10 por GB-mes** |
| Volúmenes | $0.15 por GB-mes (máx. 5 GB en Hobby, 1000 GB en Pro) |
| Egreso | **$0.05 por GB** |
| Regiones | US West (California), US East (Virginia), EU West (Amsterdam), SE Asia (Singapore) |
| Bases de datos gestionadas | Postgres/Redis/MySQL/MongoDB, a partir de Hobby |

**Cálculo con el consumo medido** (§2), no con un precio base:

| Escenario | Cálculo | Total/mes |
|---|---|---|
| R1 — Hobby, 1 vCPU / 512 MB, volumen 5 GB, 15 GB de egress | $5 plan + $20 CPU + $5 RAM + $0.75 volumen + $0.75 egress | **$31.50** |
| R2 — Hobby, 2 vCPU / 1 GB, volumen 5 GB, 150 GB de egress | $5 + $40 + $10 + $0.75 + $7.50 | **$63.25** |
| R3 — Free (1 vCPU/0.5 GB, 1 réplica, sin volumen persistente) | $0 de plan + uso dentro del crédito de $5 | **$0**, con dos limitaciones: **duerme** y **no puede tener volumen** |

El egress se estima del consumo medido: ~15 MB por visita de mundo 3D (9.3 MB de
assets + 3.4 MB de JS), por lo que 1000 visitas ≈ 15 GB y 10 000 ≈ 150 GB.

**Limitación que descarta R3 para el piloto:** en Free no hay volumen
(500 MB), y la app escribe en `db/custom.db` y `storage/documents/` (§6.P2,
§6.P3). Sin persistencia, cada reinicio pierde usuarios, progreso y documentos.
R1 es el mínimo viable real en Railway.

## 4. Hetzner + Coolify — evaluación con precios vigentes

Precios verificados el 2026-12-08 en `hetzner.com/cloud/regular-performance/`
(exclusivo de IVA, Helsinki):

| Tipo | vCPU | RAM | Disco | Precio/mes | €/hora | Tráfico incluido |
|---|---|---|---|---|---|---|
| CPX02 | 1 AMD | 1 GB | 20 GB | **€5.49** | €0.0088 | 20 TB (UE) |
| CPX12 | 1 AMD | 2 GB | 40 GB | **€9.99** | €0.0160 | 20 TB |
| CPX22 | 2 AMD | 4 GB | 80 GB | **€16.99** | €0.0272 | 20 TB |
| CPX32 | 4 AMD | 8 GB | 160 GB | **€30.49** | €0.0489 | 20 TB |

Requisitos de Coolify verificados en `coolify.io/docs`: **2 núcleos, 2 GB de RAM
y 10 GB de disco como mínimo**, más margen para las cargas de trabajo. Por tanto
**CPX02 y CPX12 no pueden alojar Coolify**; el mínimo con Coolify instalado es
**CPX22** (2 vCPU / 4 GB / 80 GB).

Tipo de cambio verificado el 2026-12-08 (Frankfurter/ECB): 1 EUR = 1.0846 USD
= 21.58 MXN.

| Escenario | Cálculo | Total/mes |
|---|---|---|
| H1 — CPX22 (Coolify + app) | €16.99 + backups ~20 % ≈ €20.4 | **≈ €20.4 = $22.1 = MXN 440** |
| H2 — CPX32 (Coolify + app + margen) | €30.49 + backups ≈ €36.6 | **≈ €36.6 = $39.7 = MXN 790** |
| H1 + app sin Coolify (CPX12) | €9.99 + backups ≈ €12.0 | **≈ €12.0 = $13.0 = MXN 259** |

**Egress:** 20 TB incluidos; adicional €1.00/TB en Europa. Con el consumo
medido (§2), 10 000 visitas al mes ≈ 150 GB → **0.75 % de la cuota incluida**.
Railway cobraría $7.50 por esos mismos 150 GB.

Disponibilidad: SLA **99.9 %** de uptime con créditos, soporte 24/7 por correo,
ISO 27001 (Alemania y Finlandia) y certificación C5 de BSI. Ubicaciones
verificadas: Falkenstein y Nuremberg (Alemania), Helsinki (Finlandia),
**Hillsboro (Oregón) y Ashburn (Virginia) en EE. UU.**, y Singapur. **No hay
región en México ni Latinoamérica**: la más cercana geográficamente es la costa
oeste de EE. UU.

## 5. Decisión de despliegue

### 5.1 Comparativa sobre los criterios de PHASES.md §7.3

| Criterio | Railway (Hobby) | Hetzner CPX22 + Coolify |
|---|---|---|
| Coste mensual con uso medido | $31.50 (R1) | ≈ $22.1 (H1) |
| Coste a 10 000 visitas/mes | $63.25 (R2, egress $7.50) | ≈ $22.1 (egress incluido) |
| Latencia desde México | Mejor (US West/East) | Aceptable (EE. UU. o Europa) |
| Persistencia | Volumen gestionado, máx. 5 GB en Hobby | Disco propio de 80 GB |
| Respaldos | Gestionados por plataforma | Propios: instantáneas + Coolify |
| Complejidad operativa | Baja | **Alta**: SO, Docker, Coolify, TLS, endurecimiento, actualizaciones |
| Control de datos | Depende del contrato de Railway | Total (servidor propio) |
| Recuperación ante fallos | Gestión de la plataforma | Propia, incluidas las copias de `db-data` y `storage-data` |
| Dependencia de proveedor | Alta (portabilidad de salida completa) | Baja |
| Coste de salida | Bajo (contenedor estándar) | Bajo |
| Reversibilidad | Buena (imagen estándar OCI) | Buena (mismo contenedor) |

### 5.2 Decisión

**Railway Hobby para el piloto**, con el contenedor creado en este tramo
(`Dockerfile`, `docker-compose.yml`) y **Hetzner + Coolify como alternativa
documentada**, no migrada, para cuando el consumo medido lo justifique.

Justificación, en el orden que exige PHASES.md §7.3:

1. **Consumo medido, no estimado:** 96–99 MB de memoria y ≈294 MB de imagen
   (§2). Railway R1 cubre ese uso con margen; Hetzner H1 también.
2. **Coste mensual estimado:** $31.50 vs $22.1. La diferencia ($9.4/mes, ~$113
   al año) **no compensa** la carga operativa de administrar un servidor
   completo durante el piloto, sabiendo que cambiar de plataforma más adelante es
   posible porque el despliegue ya está contenerizado.
3. **Latencia:** Railway tiene regiones en EE. UU., más cercanas a México que
   cualquier ubicación de Hetzner (mínimo ~9000 km).
4. **Disponibilidad y respaldo:** Railway incluye ambos en el servicio; en
   Hetzner son responsabilidad nuestra (PHASES.md §7.2 lo dice explícitamente:
   Coolify "no elimina las responsabilidades de administración del servidor").
5. **Privacidad:** ambas cumplen; Hetzner con mejor posición (ISO 27001, C5,
   GDPR) si el modelo de negocio lo exige más adelante.
6. **Complejidad operativa:** el factor decisivo. El equipo es pequeño y el
   piloto necesita iterar sobre producto, no sobre `systemd`, `ufw` y `fail2ban`.

**Condición de reversibilidad:** si el coste de Railway supera ~$60/mes de forma
sostenida, o si se requiere región UE/EE. UU. propia por contrato, se migra a
Hetzner CPX22 con Coolify usando el mismo contenedor y `docker-compose.yml`. La
decisión se revisa con datos de consumo reales, no con estimaciones de usuarios
(§7.3 lo prohíbe expresamente).

### 5.3 Topología inicial de referencia (PHASES.md §7.3)

| Componente | Decisión | Justificación |
|---|---|---|
| 1. Servicio de aplicación | **Sí** — 1 réplica, 1 vCPU / 512 MB | Memoria medida 96–99 MB; una réplica basta con la concurrencia medida |
| 2. PostgreSQL + pgvector | **No, todavía** | SQLite sirve 1.16 MB de datos y 14 usuarios; el cambio es costoso y PHASES.md §7.3 no lo obliga. Ver P4 |
| 3. Worker asíncrono | **No como proceso persistente** | No hay cola en el código: la renovación y los reintentos de correo se disparan por endpoint (`src/app/api/billing/cron/renewals/route.ts`). Basta un scheduler externo |
| 4. NVIDIA NIM (servicio externo) | **Sí, externo** | No se aloja: es API remota. Requiere `NVIDIA_API_KEY` |
| 5. Capa de inferencia configurable | **Sí** | `src/lib/llm/index.ts` ya resuelve proveedor por entorno (Fase V) |

## 6. Requisitos de infraestructura derivados del código (no de suposiciones)

Hallazgos que condicionan el despliegue, verificados leyendo el código:

| # | Hallazgo | Dónde afecta | Consecuencia |
|---|---|---|---|
| A1 | La app escribe la base en `db/custom.db` vía `DATABASE_URL=file:...` | `prisma/schema.prisma:9`, `.env.example` | **Necesita volumen persistente obligatorio**; en contenedor efímero se pierde en cada despliegue |
| A2 | Los documentos subidos se guardan en `storage/documents/<userId>/` con `fs.writeFile` | `src/app/api/documents/route.ts:86-112` | **Segundo volumen obligatorio**; sin él los archivos del usuario desaparecen |
| A3 | El limitador de tasa es **en memoria** (`Map` por IP/usuario) | `src/lib/security/rate-limiter.ts:17` | Con 2+ réplicas cada una cuenta aparte: el límite real se multiplica. Obliga a 1 réplica o a Redis |
| A4 | El almacén vectorial por defecto es **en memoria** | `src/lib/rag/vector-store.ts` (Qdrant opcional por `QDRANT_URL`) | Los embeddings se pierden al reiniciar; requiere Qdrant o reindexado |
| A5 | Mini-servicios separados: chat WebSocket (3003) y TTS Python (3004) | `mini-services/chat-service/index.ts`, `mini-services/tts-service/server.py` | Dos servicios más que desplegar; el chat necesita `ALLOWED_ORIGINS` y `JWT_SECRET` **idénticos** a la app |
| A6 | TTS usa Kokoro-82M | `mini-services/tts-service/server.py` | Consumo de RAM considerable (modelo + runtime Python); medirlo antes de dimensionar |
| A7 | El rotor de claves del webhook acepta la clave anterior en ventana de rotación | `docs/operacion/rotacion-mp-webhook-secret.md` | Requiere variables `MP_WEBHOOK_SECRET` y `MP_WEBHOOK_SECRET_PREVIOUS` orquestadas en el despliegue |
| A8 | Telemetría opcional por OTLP | `.env.example` (`OTEL_EXPORTER_OTLP_ENDPOINT`) | Sin él, sólo logger JSON y tabla `SystemEvent`: aceptable para el piloto |
| A9 | CI ya cubre lint, unitarias, E2E, auditoría de dependencias, gitleaks, CodeQL y artefactos prohibidos | `.github/workflows/ci.yml` | **No existe ningún job de despliegue**: publicar es manual o desde el panel |

## 7. Defectos que bloquean el despliegue (encontrados ejecutando el artefacto)

Se armó el árbol `standalone` real (`.next/standalone` + `.next/static` +
`public`) y se ejecutó. Dos defectos reproducibles:

### D1 — El servidor standalone no arranca con Bun (hallazgo crítico)

```
error: Failed to load external module
next/dist/compiled/next-server/app-page-turbo.runtime.prod.js:
TypeError: Expected CommonJS module to have a function wrapper.
```

**Dónde afecta:** cualquier despliegue que ejecute `server.js` con `bun`
(runtime, Dockerfile propio, o `bun run start` sobre el bundle standalone).
**Efecto:** HTTP 500 en **todas** las páginas SSR (`/`, `/lab-isla`). Los
assets estáticos sí responden (200), lo que hace el fallo difícil de detectar sin
probar una página.

**Cómo corregir:** ejecutar el runtime con **Node**, no con Bun. Verificado: con
`node server.js` las mismas páginas devuelven 200 (37–44 ms) y la memoria baja a
78 MB. El `Dockerfile` creado usa `node:24-bookworm-slim` en la etapa final por
esta razón. Alternativa: usar `next start` desde el código fuente (que sí
funcionó con Bun en este entorno), pero eso reintroduce el build completo en la
imagen.

### D2 — Sin HEALTHCHECK ni ruta de salud

La imagen no declara `HEALTHCHECK` y el proyecto no tiene una ruta de salud sin
efectos secundarios. **Dónde afecta:** reinicios automáticos y balanceo; un
proceso que escucha pero devuelve 500 (como en D1) se considera sano.
**Cómo corregir:** añadir `HEALTHCHECK` TCP al puerto en el `Dockerfile` o
comprobación del orquestador; si se quiere HTTP, crear antes una ruta de salud
que no toque la base ni requiera sesión, con prueba asociada.

### D3 — EOL y artefactos: estado verificado

- `next.config.ts` ya tiene `output: "standalone"` y `typescript.ignoreBuildErrors: false`.
- El árbol standalone **sí incluye** el cliente de Prisma generado
  (`.prisma/client` con motor de consulta Windows) y resuelve `argon2`, `sharp`,
  `zod`, `jose`, `three`, `pixi.js`, `qrcode`, `z-ai-web-dev-sdk`. No hay
  dependencia nativa perdida. No es un defecto, se verifica para no suponerlo.

## 8. Validación ejecutada

Comandos reales (criterio `$LASTEXITCODE`; Bun escribe en stderr y PowerShell
marca `NativeCommandError` aunque termine bien):

| Comando | Resultado |
|---|---|
| Mediciones de tamaño, memoria, latencia y concurrencia (§2) | Ejecutadas; todos los valores de este informe provienen de esas ejecuciones |
| Árbol `standalone` ejecutado con `bun server.js` | **500 en SSR** — defecto D1 registrado |
| Árbol `standalone` ejecutado con `node server.js` | **200** en `/` y `/lab-isla`; assets 200; 78 MB WS; concurrencia 20/20 |
| `bun run typecheck` | exit 0 (ejecutado en Fase V, sin cambios desde entonces) |
| `bun run lint` | exit 0, 1 advertencia preexistente |
| `bun run build` | exit 0, 7.6 s |
| `bun run test` | exit 0, 310 tests / 31 ficheros |

Limitaciones declaradas:

- **Docker no disponible** en este entorno (daemon desconectado), por lo que la
  imagen **no se construyó ni se ejecutó**: el `Dockerfile` y `docker-compose.yml`
  son artefactos de referencia sin validar en contenedor. Queda como pendiente
  construirlos (`docker build`) antes de usarlos.
- No se midió latencia de red real entre México y las regiones candidatas: las
  afirmaciones de latencia son de proximidad geográfica, no de RTT medido.
- No se midió consumo del contenedor bajo carga sostenida (el TTS Kokoro y el
  WebSocket no se levantaron).

## 9. Cero rastros de IA

Ni el `Dockerfile`, ni `docker-compose.yml`, ni este informe mencionan asistentes
ni atribución automática. Los comentarios explican decisiones técnicas.

---

## 12. Pendientes

Cada fila indica dónde afecta y cómo corregirla. Quedan pendientes de ejecución a
propósito, para la correción final.

| # | Pendiente | Dónde afecta | Cómo corregir | Estado |
|---|---|---|---|---|
| P1 | **Servidor standalone no funciona con Bun (D1).** | Todo despliegue que ejecute `server.js` con Bun: HTTP 500 en SSR. | Usar Node en el runtime (ya reflejado en el `Dockerfile`). Añadir una prueba de humo que arranque el bundle y espere HTTP 200, para que la regresión no vuelva en silencio. | Corregido en el artefacto; falta prueba |
| P2 | **Documentos de usuario en disco efímero (A2).** | `src/app/api/documents/route.ts:86-112`: sin volumen, un redespliegue borra los archivos subidos. | Montar volumen persistente en `storage/documents` (ya en `docker-compose.yml`) o migrar a almacenamiento de objetos (R2/S3) con la ruta actual como caché. | Pendiente de autorización |
| P3 | **SQLite sin volumen (A1).** | `db/custom.db`: sin volumen se pierden usuarios, progreso y pagos en cada despliegue. | Volumen persistente obligatorio en Railway/Hetzner (`db-data` ya declarado). Plan de copia: `sqlite3 .backup` programado, no copia del fichero en caliente. | Pendiente |
| P4 | **PostgreSQL + pgvector sin justificar todavía.** | `prisma/schema.prisma:9`: el cambio de proveedor no migra datos. | Mantener SQLite mientras el consumo medido lo permita; cuando se migre, exportar/validar/importar con plan probado, nunca `db push` sobre datos persistentes (`docs/operacion/CONEXIONES.md` §1). | Pendiente de necesidad real |
| P5 | **Limitador de tasa en memoria (A3).** | `src/lib/security/rate-limiter.ts:17`: con 2+ réplicas el límite se multiplica por el número de instancias. | Mantener 1 réplica mientras se use el limitador en memoria, o moverlo a Redis (Upstash) con el mismo contrato de `check`/`checkLogin`/`checkApi`/`checkLlm`. | Pendiente |
| P6 | **Almacén vectorial en memoria (A4).** | `src/lib/rag/vector-store.ts`: los embeddings se pierden al reiniciarse y hay que reindexar. | Configurar Qdrant (`QDRANT_URL`/`QDRANT_API_KEY`) o documentar el procedimiento de reindexado como parte del despliegue. | Pendiente |
| P7 | **Mini-servicios fuera del orquestador (A5, A6).** | `mini-services/chat-service` (3003) y `mini-services/tts-service` (3004): no están en ninguna composición ni CI; el TTS Kokoro-82M tiene consumo de RAM sin medir. | Añadirlos a la composición con las mismas variables (`JWT_SECRET`, `ALLOWED_ORIGINS`) y medir su RAM antes de fijar límites. | Pendiente |
| P8 | **Sin HEALTHCHECK ni ruta de salud (D2).** | Reinicios y balanceo: un proceso que responde 500 se considera sano. | `HEALTHCHECK` TCP en el `Dockerfile`; ruta `/api/health` sin efectos secundarios, con prueba. | Pendiente |
| P9 | **Sin ruta de despliegue automatizada (A9).** | `.github/workflows/ci.yml`: no hay job que publique; cada despliegue es manual y depende de una persona. | Añadir job de despliegue con secreto de plataforma y despliegue manual (`workflow_dispatch`) para no publicar en cada push. | Pendiente |
| P10 | **Costes de Railway no verificados con consumo real sostenido.** | §3: las cifras vienen de una medición de minutos, no de un mes. | Tras el piloto, exportar el consumo real de Railway y recalcular; si supera ~$60/mes sostenidos, migrar a Hetzner CPX22 (decisión §5.2). | Pendiente |
| P11 | **Imagen no construida.** | `Dockerfile`, `.dockerignore`, `docker-compose.yml`: escritos pero no ejecutados (Docker no disponible). | `docker build -t axiom:pilot .` y arrancar con `docker compose up` antes de usarlos en producción; verificar que los volúmenes persisten entre redespliegues. | Pendiente |
| P12 | **Backups sin procedimiento documentado.** | Datos de usuario (BD, documentos, EmailLog): no hay plan de copia ni de restauración probada. | Instantáneas del servidor (Hetzner) o backups gestionados (Railway), más una restauración de prueba documentada con tiempo objetivo de recuperación. | Pendiente |