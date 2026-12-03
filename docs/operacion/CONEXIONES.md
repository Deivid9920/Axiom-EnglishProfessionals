# AXIOM — Guía de Conexiones Externas

**Estado:** Esta guía combina integraciones ya disponibles con propuestas de trabajo futuro. No asumas que una propuesta está implementada ni ejecutes sus pasos de instalación o migración sin comprobar el código actual. `prisma/schema.prisma`, `.env.example` y las implementaciones de `src/lib/` son la referencia vigente.

**Archivo de referencia:** `.env.example` (cópialo a `.env` y rellénalo con tus claves).

## Lo que funciona sin configuración

Sin ninguna clave externa, el proyecto arranca y funciona con:

- **Base de datos:** SQLite local (archivo `db/custom.db`)
- **Auth:** Email + contraseña (Argon2id + JWT)
- **LLM:** Vía `z-ai-web-dev-sdk` (proxy compatible con OpenRouter)
- **Vector Store:** En memoria (se reinicia al cerrar)
- **Object Storage:** Local (`storage/documents/`)
- **Cache:** En memoria
- **TTS:** Fallback a Web Speech API del navegador
- **Billing:** Integración Mercado Pago; el flujo de desarrollo simulado está sujeto a `ENABLE_DEV_BILLING`
- **Email:** Registro local auditable en `EmailLog`; el envío externo requiere `RESEND_API_KEY`
- **Observabilidad:** Logger JSON estructurado + tabla `SystemEvent`

**Credenciales demo:** `admin@axiom.mx` / `axiom12345`

## Integraciones y propuestas

### 1. Base de datos PostgreSQL (Supabase) — Crítica

**Cuándo evaluarlo:** si los requisitos de concurrencia, disponibilidad o escalado superan el despliegue actual.

**Importante:** cambiar `provider` no convierte ni migra los datos SQLite. Requiere un plan probado de esquema, exportación/importación, validación y recuperación; no ejecutes `db push`, migraciones ni seeds contra una base persistente como parte de un cambio de proveedor.

**Cómo:**
1. Crear cuenta en https://supabase.com (free tier)
2. Crear proyecto nuevo
3. En "Settings → Database", obtener `DATABASE_URL`
4. En `.env`:
   ```env
   DATABASE_URL="postgresql://postgres.xxxx:password@db.xxxx.supabase.co:5432/postgres"
   ```
5. En `prisma/schema.prisma`, cambiar:
   ```prisma
   datasource db {
     provider = "postgresql"
     url      = env("DATABASE_URL")
   }
   ```
6. Migrar (los comandos están en la sección "Comandos para activar").

**Esfuerzo estimado:** 0.5 días

### 2. LLM mediante OpenRouter — disponible opcionalmente

**Estado:** `src/lib/llm/index.ts` ya usa OpenRouter cuando existe `OPENROUTER_API_KEY`; sin ella usa `z-ai-web-dev-sdk` como proxy de desarrollo. Configura OpenRouter para las llamadas reales del entorno objetivo.

**Cómo:**
1. Crear cuenta en https://openrouter.ai
2. Añadir créditos (mínimo 10 USD)
3. Crear API key
4. En `.env`:
   ```env
   OPENROUTER_API_KEY="sk-or-..."
   DEFAULT_MODEL="deepseek/deepseek-chat-v4-flash"
   FALLBACK_MODEL="openai/gpt-5.4-mini"
   ```
No es necesario reemplazar el proveedor ni modificar el código para activar esta ruta.

### 3. Vector Store (Qdrant Cloud) — disponible opcionalmente

**Por qué:** El almacenamiento en memoria se pierde al reiniciar. Qdrant persiste los embeddings.

**Cómo:**
1. Crear cuenta en https://cloud.qdrant.io (free tier: 1 GB RAM)
2. Crear cluster
3. Obtener URL y API key
4. En `.env`:
   ```env
   QDRANT_URL="https://xxxx.cloud.qdrant.io:6333"
   QDRANT_API_KEY="xxxx"
   ```
La implementación selecciona Qdrant al configurar `QDRANT_URL`; si no se configura, usa el almacén en memoria. Comprueba el cliente y la configuración vigentes antes de cambiar dependencias.

### 4. Mercado Pago producción — Crítica

**Por qué:** El modo sandbox simula pagos pero no cobra real.

**Cómo:**
1. Crear cuenta business en https://www.mercadopago.com.mx
2. En "Tu negocio → Configuración → Credenciales", copiar el `Access Token` de producción
3. Configurar webhook URL: `https://tu-dominio.com/api/billing/webhook`
4. En `.env`:
   ```env
   MERCADO_PAGO_ACCESS_TOKEN="APP_USR-..."
   MP_WEBHOOK_SECRET="..."
   ```
5. Configurar `PUBLIC_URL` y el secreto de webhook del entorno; no reutilizar credenciales de desarrollo. `ENABLE_DEV_BILLING` solo activa el flujo simulado en desarrollo.
6. Probar el flujo con tarjeta de prueba:
   - Visa: 4509 9535 6623 3704
   - Mastercard: 5031 4332 1540 4016

**Esfuerzo estimado:** 2 días

### 5. Sentry (error tracking) — Alta

**Por qué:** Captura automática de errores en producción.

**Cómo:**
1. Crear cuenta en https://sentry.io
2. Crear proyecto "Next.js"
3. Obtener DSN
4. En `.env`:
   ```env
   SENTRY_DSN="https://xxxx@o12345.ingest.sentry.io/67890"
   ```
5. Instalar y configurar:
   ```bash
   bun add @sentry/nextjs
   bunx @sentry/wizard@latest -i nextjs
   ```

**Esfuerzo estimado:** 0.5 días

### 6. PostHog (product analytics) — Alta

**Por qué:** Funnels, retención y cohorts reales.

**Cómo:**
1. Crear cuenta en https://posthog.com (free tier: 1M eventos/mes)
2. Crear proyecto
3. Obtener API key pública
4. En `.env`:
   ```env
   NEXT_PUBLIC_POSTHOG_KEY="phc_xxx"
   NEXT_PUBLIC_POSTHOG_HOST="https://app.posthog.com"
   ```
5. Inicializar en `src/app/layout.tsx`:
   ```tsx
   import { PostHogProvider } from 'posthog-js/react'
   // envolver children con <PostHogProvider apiKey={...}>
   ```

**Esfuerzo estimado:** 1 día

### 7. Embeddings reales (BGE-M3) — Alta

**Por qué:** El mock actual usa hashing trick (256 dims). BGE-M3 real da 1024 dims y mejor calidad semántica.

**Cómo:**
1. Crear cuenta en https://huggingface.co
2. Obtener token en Settings → Access Tokens
3. En `.env`:
   ```env
   HF_TOKEN="hf_..."
   ```
4. En `src/lib/llm/index.ts`, reemplazar `hashToVector()` con una llamada a:
   `POST https://api-inference.huggingface.co/models/BAAI/bge-m3`
   - Body: `{ inputs: text }`
   - Response: array de 1024 floats

**Esfuerzo estimado:** 1 día

### 8. Cloudflare R2 (object storage) — Alta

**Por qué:** Los documentos de usuarios deben persistirse en almacenamiento escalable, no en filesystem local.

**Cómo:**
1. Crear cuenta en https://dash.cloudflare.com → R2
2. Crear bucket `axiom-documents`
3. Crear API token en "Manage R2 API Tokens"
4. En `.env`:
   ```env
   R2_ACCOUNT_ID="..."
   R2_ACCESS_KEY_ID="..."
   R2_SECRET_ACCESS_KEY="..."
   R2_BUCKET="axiom-documents"
   ```
5. En `src/app/api/documents/route.ts`:
   - Instalar: `bun add @aws-sdk/client-s3`
   - Reemplazar `fs.writeFile` con `S3.putObject`
   - Reemplazar `fs.unlink` con `S3.deleteObject`

**Esfuerzo estimado:** 0.5 días

### 9. Redis (Upstash) — Alta

**Por qué:** Cache distribuido, rate limiting entre instancias, sesiones compartidas.

**Cómo:**
1. Crear cuenta en https://console.upstash.com
2. Crear Redis database (free tier: 10K comandos/día)
3. Obtener URL
4. En `.env`:
   ```env
   REDIS_URL="rediss://default:password@xxxx.upstash.io:6379"
   ```
5. Instalar: `bun add ioredis`
6. Modificar:
   - `src/lib/security/rate-limiter.ts`: usar Redis
   - `src/lib/memory/index.ts`: memoria de corto plazo en Redis
   - `src/lib/events/index.ts`: pub/sub en Redis

**Esfuerzo estimado:** 2 días

### 10. OAuth social login (Google + GitHub) — Alta

**Por qué:** Reduce la fricción de registro.

**Cómo:**
1. Google:
   - https://console.cloud.google.com/apis/credentials
   - Crear OAuth 2.0 Client ID
   - Redirect URI: `https://tu-dominio.com/api/auth/oauth/google/callback`
2. GitHub:
   - https://github.com/settings/developers
   - Crear OAuth App
3. En `.env`:
   ```env
   GOOGLE_CLIENT_ID="..."
   GOOGLE_CLIENT_SECRET="..."
   GITHUB_CLIENT_ID="..."
   GITHUB_CLIENT_SECRET="..."
   ```
4. `next-auth` ya está en `package.json`. Configurar los providers.

**Esfuerzo estimado:** 2 días

### 11. Email (Resend) — disponible opcionalmente

**Por qué:** Bienvenida, recibos de pago, recordatorios.

**Cómo:**
1. Crear cuenta en https://resend.com (free tier: 100/día)
2. Verificar dominio (o usar `onboarding@resend.dev` para pruebas)
3. Obtener API key
4. En `.env`:
   ```env
   RESEND_API_KEY="re_..."
   EMAIL_FROM="Axiom <noreply@axiom.mx>"
   ```
El servicio actual está en `src/lib/notifications/email.ts`: configura `RESEND_API_KEY` y, si hace falta, `EMAIL_FROM`. Sin clave, registra el mensaje en `EmailLog`; no crees otro servicio paralelo.

### 12. Langfuse (observabilidad LLM) — Media

**Por qué:** Trazabilidad detallada de llamadas LLM (prompt, response, tokens, costo).

**Cómo:**
1. Crear cuenta en https://langfuse.com (free tier: 100K observaciones/mes)
2. Crear proyecto
3. Obtener public key y secret key
4. En `.env`:
   ```env
   LANGFUSE_PUBLIC_KEY="pk-lf-..."
   LANGFUSE_SECRET_KEY="sk-lf-..."
   LANGFUSE_HOST="https://cloud.langfuse.com"
   ```
5. En `src/lib/llm/index.ts`:
   - Crear un trace de Langfuse por cada `chatCompletion`
   - Registrar prompt, response, model, tokens, costo, latencia

**Esfuerzo estimado:** 1 día

### 13. Extracción PDF/DOCX — Alta

**Por qué:** El pipeline RAG actual solo extrae texto de .txt y .md.

**Cómo (recomendado, worker en Python):**
1. Crear `mini-services/document-worker/` (Python/FastAPI)
2. `pip install pdfplumber python-docx pytesseract pillow`
3. Endpoint `POST /extract` que recibe un archivo y devuelve texto
4. En `src/app/api/documents/route.ts`, llamar al worker en lugar de leer el texto directamente

**Cómo (alternativa simple, JS):**
```bash
bun add pdf-parse mammoth
```
Modificar `documents/route.ts` para usar estas librerías.

**Esfuerzo estimado:** 2 días

### 14. Re-ranking con Cohere — Media

**Por qué:** Mejora la precisión del retrieval RAG con un modelo especializado.

**Cómo:**
1. Crear cuenta en https://cohere.com
2. Obtener API key
3. En `.env`:
   ```env
   COHERE_API_KEY="..."
   ```
4. Instalar: `bun add cohere-ai`
5. En `src/lib/rag/retrieval.ts`:
   - Tras la búsqueda vectorial, enviar los top-20 chunks a la API de Cohere Rerank
   - Recibir los top-8 re-ordenados

**Esfuerzo estimado:** 0.5 días

### 15. Streaming LLM (SSE) — parcialmente implementado

**Estado:** La rama OpenRouter de `src/lib/llm/index.ts` usa SSE; el proxy `z-ai-web-dev-sdk` entrega streaming simulado. No trates la propuesta siguiente como una tarea pendiente sin verificar el proveedor y el comportamiento actuales.

No requiere implementación adicional para OpenRouter; cualquier mejora del proxy de desarrollo debe verificarse por separado.

## Roadmap histórico de integraciones

La priorización y los tiempos de los sprints siguientes son una propuesta histórica, no una indicación del estado actual ni una autorización para cambiar proveedores o esquema.

### Sprint 1: Lanzamiento público (2 semanas)

1. PostgreSQL (Supabase) — 0.5 días
2. Qdrant Cloud — 1 día
3. DeepSeek V4 real vía OpenRouter — 0.5 días
4. Mercado Pago producción — 2 días
5. Sentry + PostHog — 1.5 días
6. OAuth social login — 2 días
7. Extracción PDF/DOCX — 2 días

### Sprint 2: MVP comercial (3 semanas)

8. Cloudflare R2 — 0.5 días
9. Redis (Upstash) — 2 días
10. Embeddings BGE-M3 — 1 día
11. Streaming LLM SSE — 0.5 días
12. Email (Resend) — 2 días
13. Langfuse — 1 día
14. Re-ranking Cohere — 0.5 días

## Estado actual por componente

| Componente | Estado | Configuración requerida |
|------------|--------|--------------------------|
| Base de datos | Prisma con SQLite (`prisma/schema.prisma`) | PostgreSQL requiere una migración planificada; no es un cambio automático |
| Auth | Funciona (Argon2id + JWT) | Definir JWT_SECRET |
| LLM | OpenRouter con clave; proxy `z-ai-web-dev-sdk` sin ella | `OPENROUTER_API_KEY` para OpenRouter |
| Vector Store | Qdrant con URL; en memoria sin ella | `QDRANT_URL` y, si corresponde, `QDRANT_API_KEY` |
| Object Storage | Parcial: filesystem local | Credenciales R2 |
| Cache | Parcial: en memoria | Upstash Redis URL |
| Billing | Integración Mercado Pago y modo de desarrollo | `MERCADO_PAGO_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET` según el entorno |
| TTS | Parcial: fallback Web Speech | Iniciar servicio Kokoro |
| Observabilidad | Logger JSON, `SystemEvent` y exportación OTLP opcional | `OTEL_EXPORTER_OTLP_ENDPOINT` para OTLP |
| Email | Servicio implementado; registro local sin clave | `RESEND_API_KEY` para envío externo |
| OAuth | No implementado | Apps OAuth de Google y GitHub |
| Extracción PDF/DOCX | Solo .txt/.md | Worker Python o librerías JS |
| Re-ranking | Heurístico | Cohere API key |

## Comandos para activar

Los comandos son los mismos en todos los sistemas operativos salvo la copia del template, el editor y el intérprete de Python.

Linux y macOS (bash):

```bash
# 1. Crear .env solo si todavía no existe; no sobrescribir una configuración existente
test -e .env || cp .env.example .env

# 2. Si .env ya existe, conserva sus valores y agrega manualmente solo las claves necesarias
nano .env

# 3. PostgreSQL requiere un plan de migración de esquema y datos aprobado.
#    No ejecutes db push, migrate ni seed sobre una base persistente como
#    sustituto de exportar y validar los datos SQLite.

# 4. Si activaste TTS Kokoro (opcional):
cd mini-services/tts-service
pip install kokoro soundfile numpy
python3 server.py  # puerto 3004

# 5. Iniciar el proyecto (regresa a la raíz)
cd ../..
bun run dev

# 6. Acceder
# http://localhost:3000
# admin@axiom.mx / axiom12345
```

Windows (PowerShell):

```powershell
# 1. Crear .env solo si todavía no existe; no sobrescribir una configuración existente
if (-not (Test-Path .env)) { Copy-Item .env.example .env }

# 2. Si .env ya existe, conserva sus valores y agrega manualmente solo las claves necesarias
notepad .env

# 3. PostgreSQL requiere un plan de migración de esquema y datos aprobado.
#    No ejecutes db push, migrate ni seed sobre una base persistente como
#    sustituto de exportar y validar los datos SQLite.

# 4. Si activaste TTS Kokoro (opcional):
cd mini-services\tts-service
pip install kokoro soundfile numpy
python server.py  # puerto 3004

# 5. Iniciar el proyecto (regresa a la raíz)
cd ..\..
bun run dev

# 6. Acceder
# http://localhost:3000
# admin@axiom.mx / axiom12345
```

Notas para Windows:

- Los comandos de Bun, Prisma y pip son idénticos en PowerShell.
- En Windows el intérprete se invoca como `python` (no `python3`).
- Si PowerShell bloquea scripts, ejecuta antes: `Set-ExecutionPolicy -Scope Process RemoteSigned`.
- Usa rutas con barra invertida (`mini-services\tts-service`) al cambiar de directorio.

## Referencias

- `docs/TDD.md` — Technical Design Document
- `docs/QUALITY-AUDIT.md` — Auditoría de calidad
- `docs/SECURITY-AUDIT.md` — Auditoría de seguridad
- `scripts/latex/axiom-doc.pdf` — Documentación técnica integral (PDF)

*Preparado por Equipo Axiom — Agosto 2026*
