/**
 * Carga `.env` en el proceso de Playwright.
 *
 * El servidor web que lanza Playwright recibe sus variables desde el `webServer`
 * de la configuracion, pero el proceso que ejecuta las pruebas lee `process.env`
 * directamente. Bun inyecta `.env` en `bun run dev`, no en `playwright test`, de
 * modo que una prueba que necesite una variable del proyecto (por ejemplo
 * `CRON_SECRET`) fallaria por ausencia de configuracion y no por un defecto real.
 *
 * Solo se cargan las variables que no esten ya definidas: el entorno explícito
 * siempre gana, para poder sobreescribirlas en CI sin editar el archivo.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export function loadDotEnv(): void {
  const envPath = join(process.cwd(), '.env')
  if (!existsSync(envPath)) return

  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue

    const separator = trimmed.indexOf('=')
    if (separator === -1) continue

    const key = trimmed.slice(0, separator).trim()
    if (!key) continue

    let value = trimmed.slice(separator + 1).trim()
    // Comillas envolventes: se quitan sin interpretar escapes, igual que Bun.
    if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
      value = value.slice(1, -1)
    }

    if (process.env[key] === undefined) {
      process.env[key] = value
    }
  }
}