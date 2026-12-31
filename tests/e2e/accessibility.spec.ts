import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import argon2 from 'argon2'
import { prismaE2E } from './e2e-database'

const DEMO_PASSWORD = 'axiom12345'

async function login(page: Page, email: string, ip: string) {
  const user = await prismaE2E.user.findUnique({ where: { email }, select: { id: true } })
  if (!user) throw new Error(`Falta el usuario E2E ${email}`)
  await prismaE2E.userProfile.update({ where: { userId: user.id }, data: { placedAt: new Date() } })

  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': ip })
  await page.addInitScript(() => {
    window.localStorage.setItem('axiom-onboarding-done', 'true')
  })
  await page.goto('/', { timeout: 60000 })
  await page.getByLabel('Correo').fill(email)
  await page.locator('#password').fill(DEMO_PASSWORD)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await expect(page.getByText('Tu ruta México → York')).toBeVisible({ timeout: 30000 })
}

async function expectNoSeriousAxeViolations(page: Page) {
  await page.evaluate(async () => {
    const finiteAnimations = document.getAnimations().filter(animation => {
      return animation.playState === 'running' && animation.effect?.getTiming().iterations !== Infinity
    })
    await Promise.all(finiteAnimations.map(animation => animation.finished.catch(() => undefined)))
  })

  const { violations } = await new AxeBuilder({ page }).analyze()
  const failures = violations
    .filter(violation => violation.impact === 'critical' || violation.impact === 'serious')
    .map(violation => [
      `${violation.impact}: ${violation.id} — ${violation.help}`,
      ...violation.nodes.map(node => `  ${node.target.join(', ')}\n${node.failureSummary || ''}`),
    ].join('\n'))

  expect(failures, 'axe serious/critical accessibility violations').toEqual([])
}

async function enableDarkAuthTheme(page: Page) {
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark')
  await expect.poll(() => page.locator('.bg-papel').first().evaluate(element => getComputedStyle(element).backgroundColor))
    .toBe('rgb(45, 42, 38)')
}

async function switchAppToDarkTheme(page: Page) {
  await page.getByRole('button', { name: 'Cambiar a modo noche' }).click()
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(true)
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark')
  await expect.poll(() => page.locator('.bg-paper').first().evaluate(element => getComputedStyle(element).backgroundColor))
    .toBe('rgb(31, 28, 25)')
}

async function createCoordinatorAccount() {
  const role = await prismaE2E.role.findUnique({ where: { name: 'COORDINADOR' } })
  if (!role) throw new Error('Falta el rol COORDINADOR en la base E2E')

  const email = `axe-coordinator-${Date.now()}@example.test`
  const passwordHash = await argon2.hash(DEMO_PASSWORD)
  const user = await prismaE2E.user.create({
    data: {
      email,
      name: 'Coordinación Axe',
      passwordHash,
      profile: {
        create: {
          cefrInitial: 'A1',
          cefrCurrent: 'A1',
          onboardingCompleted: true,
          onboardedAt: new Date(),
          placedAt: new Date(),
        },
      },
    },
  })
  await prismaE2E.userRole.create({ data: { userId: user.id, roleId: role.id } })
  return email
}

test('axe: inicio de sesión público', async ({ page }) => {
  await page.goto('/', { timeout: 60000 })
  await expect(page.getByRole('heading', { name: '¡Hola de nuevo!' })).toBeVisible()
  await expectNoSeriousAxeViolations(page)
  await page.getByRole('tab', { name: 'Registrarse' }).click()
  await expectNoSeriousAxeViolations(page)
  await enableDarkAuthTheme(page)
  await expectNoSeriousAxeViolations(page)
})

test('axe: pantalla principal de alumno', async ({ page }) => {
  test.slow();
  await login(page, 'alumno1@axiom.mx', '198.51.100.61')
  await expectNoSeriousAxeViolations(page)
  await switchAppToDarkTheme(page)
  await expectNoSeriousAxeViolations(page)
})

test('axe: grupos en modo de solo lectura para maestro', async ({ page }) => {
  await login(page, 'maestro1@axiom.mx', '198.51.100.62')
  await page.getByRole('button', { name: /Grupos/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Coordinación' })).toBeVisible()
  await expectNoSeriousAxeViolations(page)
  await switchAppToDarkTheme(page)
  await expectNoSeriousAxeViolations(page)
})

test('axe: pantalla principal de coordinación', async ({ page }) => {
  const email = await createCoordinatorAccount()
  await login(page, email, '198.51.100.63')
  await page.getByRole('button', { name: /Grupos/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Coordinación' })).toBeVisible()
  await expectNoSeriousAxeViolations(page)
  await switchAppToDarkTheme(page)
  await expectNoSeriousAxeViolations(page)
})

test('axe: panel de administración y teclado en diálogo de términos', async ({ page }) => {
  await login(page, 'admin@axiom.mx', '198.51.100.64')
  await page.getByRole('button', { name: /Panel/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Panel de administración' })).toBeVisible()
  await expectNoSeriousAxeViolations(page)
  await switchAppToDarkTheme(page)
  await expectNoSeriousAxeViolations(page)

  const trigger = page.getByRole('button', { name: 'Términos y condiciones' })
  await trigger.focus()
  await page.keyboard.press('Enter')

  const dialog = page.getByRole('dialog', { name: 'Términos y condiciones' })
  const closeButton = dialog.getByRole('button', { name: 'Cerrar', exact: true })
  const confirmButton = dialog.getByRole('button', { name: 'Entendido, cerrar' })
  await expect(dialog).toBeVisible()
  await expect(closeButton).toBeFocused()
  await expectNoSeriousAxeViolations(page)
  await closeButton.focus()
  await page.keyboard.press('Tab')
  await expect(dialog.locator('.terms-body')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(confirmButton).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(closeButton).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(confirmButton).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(dialog.locator('.terms-body')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(closeButton).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
})

test('toast de inicio no tapa la mascota ni el diálogo y conserva su anuncio', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 })
  await login(page, 'admin@axiom.mx', '198.51.100.65')

  const toast = page.locator('[data-sonner-toast]').filter({ hasText: /sesión iniciada/i })
  await expect(toast).toBeVisible()
  const announcement = page.locator('section[aria-live="polite"][data-react-aria-top-layer]')
  await expect(announcement).toContainText(/sesión iniciada/i)
  await expect(announcement).toHaveAttribute('aria-live', 'polite')
  await expect(announcement).not.toHaveAttribute('aria-hidden', 'true')
  const toastLayerZ = await toast.evaluate(element => {
    const toaster = element.closest<HTMLElement>('[data-sonner-toaster]')
    if (!toaster) throw new Error('No se encontró la capa del toast')
    return Number.parseInt(getComputedStyle(toaster).zIndex, 10)
  })

  const toastBox = await toast.boundingBox()
  const mascotBox = await page.locator('.mascota').boundingBox()
  expect(toastBox).not.toBeNull()
  expect(mascotBox).not.toBeNull()
  const overlapsMascot = toastBox!.x < mascotBox!.x + mascotBox!.width
    && toastBox!.x + toastBox!.width > mascotBox!.x
    && toastBox!.y < mascotBox!.y + mascotBox!.height
    && toastBox!.y + toastBox!.height > mascotBox!.y
  expect(overlapsMascot, 'El toast no debe cubrir la mascota flotante').toBe(false)

  await page.getByRole('button', { name: /Panel/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Panel de administración' })).toBeVisible()
  const trigger = page.getByRole('button', { name: 'Términos y condiciones' })
  await trigger.scrollIntoViewIfNeeded()
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: 'Términos y condiciones' })
  await expect(dialog).toBeVisible()

  const dialogLayerZ = await dialog.evaluate(element => Number.parseInt(getComputedStyle(element).zIndex, 10))
  expect(dialogLayerZ).toBeGreaterThan(toastLayerZ)
  await expect(announcement).toHaveAttribute('aria-live', 'polite')
  await expect(announcement).not.toHaveAttribute('aria-hidden', 'true')
})
