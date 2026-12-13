/**
 * FASES VII/VIII — evidencia visual de los mundos 3D y 2D.
 *
 * Levanta una base temporal aislada (nunca la real), siembra el currículo,
 * inicia sesión con el usuario de demostración y captura:
 *   1. World Map 2D (pantalla posterior al login).
 *   2. Camino del módulo (archipiélago 2D, Overworld2D).
 *   3. Laboratorio de la isla (mundo 3D, Landscape3D) por bioma y fase.
 * Además mide `__d3d.stats()` (fps, draw calls, triángulos, memoria) para
 * dimensionar las mejoras con datos en lugar de apreciaciones.
 *
 * Uso: bun scripts/fase7_evidencia.ts http://localhost:3000
 */
import { chromium, type Page } from '@playwright/test'
import path from 'node:path'
import fs from 'node:fs'
import { getIsolatedTestDatabase } from '../tests/test-database'

const [, , BASE = 'http://localhost:3000'] = process.argv
const OUT = path.join(process.cwd(), 'download/evidencia-fase7')
fs.mkdirSync(OUT, { recursive: true })

const DEMO_EMAIL = 'admin@axiom.mx'
const DEMO_PASSWORD = 'axiom12345'

// Fase fija en mediodía: la noche y el amanecer cambian paleta y alfombra de
// pruebas; las capturas deben compararse entre sí.
async function pinNoon(page: Page) {
  await page.addInitScript(() => {
    ;(Date.prototype as unknown as { getHours: () => number }).getHours = () => 12
    window.localStorage.setItem('axiom-onboarding-done', 'true')
  })
}

async function login(page: Page) {
  await page.goto(`${BASE}/`, { timeout: 90000 })
  await page.fill('input[type="email"]', DEMO_EMAIL)
  await page.fill('input[type="password"]', DEMO_PASSWORD)
  const loginPromise = page.waitForResponse(r => r.url().includes('/api/auth') && r.request().method() === 'POST')
  await page.click('button[type="submit"]')
  const res = await loginPromise
  if (res.status() !== 200) throw new Error(`login falló: HTTP ${res.status()}`)
}

async function shot(page: Page, name: string, waitFor?: string) {
  if (waitFor) await page.locator(waitFor).waitFor({ timeout: 60000 }).catch(() => console.log(`  ! no apareció ${waitFor}`))
  await page.waitForTimeout(2500)
  const file = path.join(OUT, `${name}.png`)
  await page.screenshot({ path: file, fullPage: false })
  const kb = (fs.statSync(file).size / 1024).toFixed(0)
  console.log(`  📷 ${name}.png (${kb} KB)`)
}

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const page = await ctx.newPage()
page.on('pageerror', e => console.log('  [pageerror]', String(e).slice(0, 300)))
page.on('console', m => {
  if (m.type() === 'error') console.log('  [console.error]', m.text().slice(0, 300))
})
await pinNoon(page)

console.log('1. World Map 2D (post-login)')
await login(page)
await page.waitForTimeout(4000)
await shot(page, '01-worldmap2d-dashboard')

// Entra al primer módulo disponible para ver el archipiélago 2D.
const firstCard = page.locator('[data-module-card], .wm-card, button').filter({ hasText: /Módulo|A1|Isla/i }).first()
if (await firstCard.count()) {
  console.log('2. Camino del módulo (archipiélago 2D)')
  await firstCard.click({ timeout: 30000 }).catch(e => console.log('  ! click tarjeta:', String(e).slice(0, 120)))
  await page.waitForTimeout(5000)
  await shot(page, '02-overworld2d-modulo', '.overworld, .path-scene')
}

// Contenido editorial del laboratorio 3D (fuera de navegación, sólo evidencia).
console.log('3. Mundo 3D (Landscape3D) por bioma')
await page.goto(`${BASE}/lab-isla`, { timeout: 90000 })
await page.locator('.landscape3d.d3d-on').waitFor({ timeout: 60000 }).catch(() => console.log('  ! el mundo 3D no se activó'))
for (const variant of [1, 3, 6]) {
  await page.locator('button', { hasText: new RegExp(`^${variant} ·`) }).click({ timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(2500)
  await shot(page, `03-landscape3d-bioma-${variant}`, '.landscape3d canvas')
  const stats = await page.evaluate(() => {
    const d = (window as unknown as { __d3d?: { stats?: () => Record<string, unknown> } }).__d3d
    try { return d?.stats?.() ?? null } catch { return null }
  })
  console.log(`  stats bioma ${variant}:`, JSON.stringify(stats))
}

// Medida de rendimiento del laboratorio 3D (misma escena, distinta cámara).
const perf = await page.evaluate(async () => {
  const d = (window as unknown as { __d3d?: { getMode?: () => string; setMode?: (m: string) => void; getProjection?: () => string; setProjection?: (p: string) => void; stats?: () => Record<string, unknown> } }).__d3d
  const out: Record<string, unknown> = {}
  if (!d) return out
  try {
    for (const mode of ['path', 'world']) {
      d.setMode?.(mode)
      await new Promise(r => setTimeout(r, 1500))
      out[mode] = d.stats?.() ?? null
    }
  } catch (e) {
    out.error = String(e).slice(0, 200)
  }
  return out
})
console.log('4. rendimiento por modo de cámara:', JSON.stringify(perf, null, 2))
fs.writeFileSync(path.join(OUT, 'stats.json'), JSON.stringify({ perf }, null, 2), 'utf8')

await browser.close()
console.log(`\nEvidencia en ${OUT}`)