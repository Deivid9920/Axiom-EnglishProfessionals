import { defineConfig, devices } from '@playwright/test'
import path from 'node:path'
import { getOrCreateIsolatedTestDatabase } from './tests/test-database'
import { loadDotEnv } from './tests/e2e/load-dot-env'

// `playwright test` no inyecta `.env` (solo lo hace `bun run dev` dentro del servidor
// que lanza el webServer). Sin esta carga, una variable necesaria para el servidor de
// pruebas llegaria vacia y la suite mediria un comportamiento que no es el real.
loadDotEnv()

const testDatabase = getOrCreateIsolatedTestDatabase('e2e')

export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  outputDir: path.join(testDatabase.root, 'test-results'),
  reporter: [['html', { outputFolder: path.join(process.cwd(), 'playwright-report'), open: 'never' }]],
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    // Pin the same absolute test DB URL for Next.js and the Playwright workers.
    command: 'bun run dev',
    env: {
      DATABASE_URL: testDatabase.databaseUrl,
      JWT_SECRET: 'test-jwt-secret-for-vitest-only-32chars',
      CRON_SECRET: process.env.CRON_SECRET ?? '',
      HF_TOKEN: '',
      QDRANT_URL: '',
    },
    url: 'http://localhost:3000',
    reuseExistingServer: false,
    timeout: 60 * 1000,
  },
})
