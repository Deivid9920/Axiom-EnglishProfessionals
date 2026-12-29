import { expect, test, type Page, type TestInfo } from '@playwright/test'
import argon2 from 'argon2'
import { prismaE2E } from './e2e-database'

const DEMO_PASSWORD = 'axiom12345'
const BASE_URL = 'http://localhost:3000/'

type ViewportCase = {
  name: string
  width: number
  height: number
}

const VIEWPORTS: ViewportCase[] = [
  { name: 'movil', width: 375, height: 812 },
  { name: 'tableta', width: 768, height: 1024 },
  { name: 'escritorio', width: 1440, height: 900 },
]

let coordinatorEmail: string
let loginIp = 80

test.beforeAll(async () => {
  const role = await prismaE2E.role.findUnique({ where: { name: 'COORDINADOR' } })
  if (!role) throw new Error('Falta el rol COORDINADOR en la base E2E')

  coordinatorEmail = `responsive-coordinator-${Date.now()}@example.test`
  const user = await prismaE2E.user.create({
    data: {
      email: coordinatorEmail,
      name: 'Coordinación Responsive',
      passwordHash: await argon2.hash(DEMO_PASSWORD),
      profile: { create: { onboardingCompleted: true, onboardedAt: new Date() } },
    },
  })
  await prismaE2E.userRole.create({ data: { userId: user.id, roleId: role.id } })
})

async function withViewportPage(
  page: Page,
  viewport: ViewportCase,
  run: (page: Page) => Promise<void>,
) {
  await page.setViewportSize({ width: viewport.width, height: viewport.height })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  page.setDefaultTimeout(15000)
  page.setDefaultNavigationTimeout(60000)
  await run(page)
}

async function login(page: Page, email: string) {
  const user = await prismaE2E.user.findUnique({ where: { email }, select: { id: true } })
  if (!user) throw new Error(`Falta el usuario E2E ${email}`)
  await prismaE2E.userProfile.update({ where: { userId: user.id }, data: { placedAt: new Date() } })

  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': `198.51.100.${loginIp++}` })
  await page.addInitScript(() => window.localStorage.setItem('axiom-onboarding-done', 'true'))
  await page.goto(BASE_URL, { timeout: 60000 })
  await page.getByLabel('Correo').fill(email)
  await page.locator('#password').fill(DEMO_PASSWORD)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await expect(page.getByText('Tu ruta México → York')).toBeVisible({ timeout: 30000 })
  if ((await page.evaluate(() => window.innerWidth)) <= 767) {
    await expect(page.locator('.mascota')).toBeHidden()
  }
}

async function navigateTo(page: Page, viewport: ViewportCase, label: string) {
  if (viewport.width < 768) {
    await page.getByRole('navigation', { name: 'Navegación móvil' })
      .getByRole('button', { name: label, exact: true })
      .click()
    return
  }

  await page.locator('.sidebar-link').filter({ hasText: label }).click()
}

async function expectNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    offenders: Array.from(document.body.querySelectorAll('*'))
      .filter(element => {
        const bounds = element.getBoundingClientRect()
        if (bounds.right <= window.innerWidth + 1 || bounds.width <= 0) return false
        let parent = element.parentElement
        while (parent && parent !== document.body) {
          if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(parent).overflowX)) return false
          parent = parent.parentElement
        }
        return true
      })
      .map(element => {
        const bounds = element.getBoundingClientRect()
        const style = getComputedStyle(element)
        return {
          tag: element.tagName.toLowerCase(),
          className: typeof element.className === 'string' ? element.className : '',
          left: Math.round(bounds.left),
          right: Math.round(bounds.right),
          width: Math.round(bounds.width),
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
          overflowX: style.overflowX,
          position: style.position,
          ancestors: Array.from((function* () {
            let parent = element.parentElement
            for (let level = 0; parent && level < 4; level++, parent = parent.parentElement) yield parent
          })()).map(parent => {
            const parentBounds = parent.getBoundingClientRect()
            const parentStyle = getComputedStyle(parent)
            return {
              tag: parent.tagName.toLowerCase(),
              className: typeof parent.className === 'string' ? parent.className : '',
              left: Math.round(parentBounds.left),
              right: Math.round(parentBounds.right),
              width: Math.round(parentBounds.width),
              scrollWidth: parent.scrollWidth,
              clientWidth: parent.clientWidth,
              overflowX: parentStyle.overflowX,
              minWidth: parentStyle.minWidth,
            }
          }),
        }
      })
      .sort((a, b) => b.right - a.right)
      .slice(0, 8),
  }))
  expect(
    Math.max(dimensions.document, dimensions.body),
    `Desbordamiento horizontal en viewport ${dimensions.viewport}: ${JSON.stringify(dimensions.offenders)}`,
  ).toBeLessThanOrEqual(dimensions.viewport + 1)
}

async function expectWithinViewport(page: Page, locator: ReturnType<Page['locator']>, viewport: ViewportCase) {
  await expect(locator).toBeVisible()
  const box = await locator.boundingBox()
  if (!box) throw new Error('El control visible no tiene caja de layout')
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1)
}

async function capture(page: Page, testInfo: TestInfo, fileName: string) {
  const iconFontLoaded = await page.evaluate(async () => {
    const loadedFaces = await document.fonts.load('20px "Material Symbols Outlined Variable"', 'home')
    await document.fonts.ready
    return loadedFaces.some(face => face.status === 'loaded')
  })
  expect(iconFontLoaded, 'La fuente Material Symbols debe estar cargada antes de capturar').toBe(true)
  await page.screenshot({
    path: testInfo.outputPath(fileName),
    animations: 'disabled',
    timeout: 60000,
  })
}

async function openAndCheckTermsDialog(page: Page, viewport: ViewportCase) {
  const trigger = page.getByRole('button', { name: 'Términos y condiciones' })
  await trigger.scrollIntoViewIfNeeded()
  await trigger.click()

  const dialog = page.getByRole('dialog', { name: 'Términos y condiciones' })
  await expectWithinViewport(page, dialog, viewport)
  const closeButton = dialog.getByRole('button', { name: 'Cerrar', exact: true })
  await expectWithinViewport(page, closeButton, viewport)
  await expectNoHorizontalOverflow(page)
  const layerCheck = await dialog.evaluate((element, close) => {
    const dialogRect = element.getBoundingClientRect()
    const closeRect = close.getBoundingClientRect()
    const bars = Array.from(document.querySelectorAll('.axiom-topbar, .sidebar-axiom, .mobile-nav'))
      .map(bar => Number.parseInt(getComputedStyle(bar).zIndex, 10))
      .filter(Number.isFinite)
    const hit = document.elementFromPoint(closeRect.left + closeRect.width / 2, closeRect.top + closeRect.height / 2)
    return {
      bounds: {
        left: dialogRect.left,
        top: dialogRect.top,
        right: dialogRect.right,
        bottom: dialogRect.bottom,
      },
      dialogZ: Number.parseInt(getComputedStyle(element).zIndex, 10),
      highestBarZ: Math.max(0, ...bars),
      closeHit: hit === close || close.contains(hit),
      barsReceivePointer: Array.from(document.querySelectorAll('.axiom-topbar, .sidebar-axiom, .mobile-nav'))
        .filter(bar => {
          const rect = bar.getBoundingClientRect()
          return rect.width > 0 && rect.height > 0
        })
        .map(bar => {
          const rect = bar.getBoundingClientRect()
          const x = Math.min(Math.max(rect.left + 2, 0), window.innerWidth - 1)
          const y = Math.min(Math.max(rect.top + 2, 0), window.innerHeight - 1)
          const hitTarget = document.elementFromPoint(x, y)
          return {
            bar: bar.className.toString(),
            interceptedByDialog: hitTarget === element || element.contains(hitTarget),
          }
        }),
    }
  }, await closeButton.elementHandle())
  expect(layerCheck.bounds.left).toBeLessThanOrEqual(0)
  expect(layerCheck.bounds.top).toBeLessThanOrEqual(0)
  expect(layerCheck.bounds.right).toBeGreaterThanOrEqual(viewport.width)
  expect(layerCheck.bounds.bottom).toBeGreaterThanOrEqual(viewport.height)
  expect(layerCheck.dialogZ).toBeGreaterThan(layerCheck.highestBarZ)
  expect(layerCheck.closeHit, 'Las barras no deben cubrir el botón de cerrar').toBe(true)
  expect(layerCheck.barsReceivePointer, 'La capa del diálogo debe cubrir las barras visibles').not.toContainEqual(
    expect.objectContaining({ interceptedByDialog: false }),
  )

  const termsBody = dialog.locator('.terms-body')
  await termsBody.evaluate(element => { element.scrollTop = element.scrollHeight })
  await expect(closeButton).toBeVisible()
  const closeAfterScroll = await closeButton.boundingBox()
  expect(closeAfterScroll?.y).toBeGreaterThanOrEqual(0)
  expect((closeAfterScroll?.y ?? Infinity) + (closeAfterScroll?.height ?? 0)).toBeLessThanOrEqual(viewport.height + 1)
  await termsBody.evaluate(element => { element.scrollTop = 0 })
  return dialog
}

async function addAuditFixture() {
  const entry = await prismaE2E.auditLog.create({
    data: {
      action: 'billing.reconcile_run',
      resourceType: 'responsive-test',
      resourceId: `responsive-${Date.now()}-${loginIp}`,
      metadataJson: JSON.stringify({ mode: 'responsive_test', checked: 1, matched: 1, statusMismatch: 0, unresolved: 0 }),
    },
  })
  return entry.id
}

test.describe('responsive: pantallas por rol', () => {
  test.setTimeout(120000)

  for (const viewport of VIEWPORTS) {
    test(`login y formulario de registro — ${viewport.name}`, async ({ page }, testInfo) => {
      await withViewportPage(page, viewport, async page => {
        await page.goto(BASE_URL, { timeout: 60000 })
        await expect(page.getByRole('heading', { name: '¡Hola de nuevo!' })).toBeVisible()

        await page.getByRole('tab', { name: 'Registrarse' }).click()
        const name = page.getByLabel('Nombre')
        const email = page.getByLabel('Correo')
        const password = page.getByLabel('Contraseña', { exact: true })
        await name.fill('Cuenta Responsive')
        await email.fill(`responsive-${viewport.name}@example.test`)
        await password.fill('Axiom!Test42')
        await expectWithinViewport(page, name, viewport)
        await expectWithinViewport(page, email, viewport)
        await expectWithinViewport(page, password, viewport)

        const showPassword = page.getByRole('button', { name: 'Mostrar contraseña' })
        await showPassword.click()
        await expect(password).toHaveAttribute('type', 'text')
        await page.getByRole('button', { name: 'Ocultar contraseña' }).click()
        await expect(password).toHaveAttribute('type', 'password')
        await expectNoHorizontalOverflow(page)
        await capture(page, testInfo, `login-${viewport.name}.png`)
      })
    })

    test(`alumno: navegación y diálogo — ${viewport.name}`, async ({ page }, testInfo) => {
      await withViewportPage(page, viewport, async page => {
        await login(page, 'alumno1@axiom.mx')
        await navigateTo(page, viewport, 'Avance')
        await expect(page.getByText('Tus Métricas').first()).toBeVisible()
        await expectNoHorizontalOverflow(page)

        await capture(page, testInfo, `alumno-${viewport.name}.png`)
        const dialog = await openAndCheckTermsDialog(page, viewport)
        await capture(page, testInfo, `terminos-alumno-${viewport.name}.png`)
        await dialog.getByRole('button', { name: 'Entendido, cerrar' }).click()
        await expect(dialog).toHaveCount(0)
      })
    })

    test(`maestro: navegación de grupos de solo lectura — ${viewport.name}`, async ({ page }, testInfo) => {
      await withViewportPage(page, viewport, async page => {
        await login(page, 'maestro1@axiom.mx')
        await navigateTo(page, viewport, 'Grupos')
        await expect(page.getByRole('heading', { name: 'Coordinación' })).toBeVisible()
        await expect(page.getByText('Sólo lectura').first()).toBeVisible()
        await expect(page.locator('.r25-member-row').first()).toBeVisible()
        await expect(page.getByRole('button', { name: 'Agregar miembro' })).toHaveCount(0)
        await expectNoHorizontalOverflow(page)

        await capture(page, testInfo, `maestro-${viewport.name}.png`)
        const dialog = await openAndCheckTermsDialog(page, viewport)
        await capture(page, testInfo, `terminos-maestro-${viewport.name}.png`)
        await dialog.getByRole('button', { name: 'Entendido, cerrar' }).click()
        await expect(dialog).toHaveCount(0)
      })
    })

    test(`coordinación: crear grupo y agregar miembro — ${viewport.name}`, async ({ page }, testInfo) => {
      await withViewportPage(page, viewport, async page => {
        await login(page, coordinatorEmail)
        await navigateTo(page, viewport, 'Grupos')
        await expect(page.getByRole('heading', { name: 'Coordinación' })).toBeVisible()

        await page.getByRole('button', { name: 'Crear grupo', exact: true }).click()
        const groupName = `Grupo Responsive ${viewport.name} ${Date.now()}`
        const groupInput = page.getByPlaceholder('Nombre del grupo (p. ej. B1 · Ventas LATAM)')
        await groupInput.fill(groupName)
        await expectWithinViewport(page, groupInput, viewport)
        await expectNoHorizontalOverflow(page)
        await page.getByRole('button', { name: 'Crear grupo', exact: true }).last().click()

        const group = page.locator('.axiom-card').filter({ hasText: groupName })
        await expect(group).toBeVisible()
        await group.getByRole('button', { name: 'Agregar miembro' }).click()
        const memberEmail = group.getByPlaceholder('correo@empresa.com')
        await memberEmail.fill('alumno3@axiom.mx')
        await expectWithinViewport(page, memberEmail, viewport)
        await expect(group.getByRole('button', { name: 'Agregar', exact: true })).toBeEnabled()
        await expectNoHorizontalOverflow(page)
        await capture(page, testInfo, `coordinacion-form-${viewport.name}.png`)

        await group.getByRole('button', { name: 'Agregar', exact: true }).click()
        await expect(group.locator('.r25-member-row')).toHaveCount(1)
        await expect(group).toContainText('Diego Alumno')
        await expectNoHorizontalOverflow(page)

        await capture(page, testInfo, `coordinacion-${viewport.name}.png`)
        const dialog = await openAndCheckTermsDialog(page, viewport)
        await capture(page, testInfo, `terminos-coordinacion-${viewport.name}.png`)
        await dialog.getByRole('button', { name: 'Entendido, cerrar' }).click()
        await expect(dialog).toHaveCount(0)
      })
    })

    test(`administración: tabla, filtros y diálogo — ${viewport.name}`, async ({ page }, testInfo) => {
      const auditId = await addAuditFixture()
      try {
        await withViewportPage(page, viewport, async page => {
          await login(page, 'admin@axiom.mx')
          await navigateTo(page, viewport, 'Panel')
          await expect(page.getByRole('heading', { name: 'Panel de administración' })).toBeVisible()

          const auditHeading = page.getByRole('heading', { name: 'Auditoría reciente' })
          await auditHeading.scrollIntoViewIfNeeded()
          await expect(auditHeading).toBeVisible()
          const actionFilter = page.getByLabel('Filtrar por acción')
          await actionFilter.selectOption('billing.reconcile_run')
          await page.getByRole('button', { name: 'Aplicar', exact: true }).last().click()

          const table = page.locator('.r34-audit-table')
          await expect(table).toBeVisible()
          await expect(table.locator('tbody tr')).not.toHaveCount(0)
          const detailHeader = table.getByRole('columnheader', { name: 'Detalle' })
          await expect(detailHeader).toBeVisible()
          const detailRow = table.locator('tbody tr').filter({ hasText: 'responsive_test' })
          const detailCell = detailRow.locator('td').nth(3)
          await expect(detailCell).toContainText('modo: responsive_test')
          const wrapper = table.locator('xpath=..')
          const tableLayout = await wrapper.evaluate(element => ({
            overflowX: getComputedStyle(element).overflowX,
            clientWidth: element.clientWidth,
            scrollWidth: element.scrollWidth,
          }))
          expect(['auto', 'scroll']).toContain(tableLayout.overflowX)
          if (tableLayout.scrollWidth > tableLayout.clientWidth) {
            await wrapper.evaluate(element => { element.scrollLeft = element.scrollWidth })
            expect(await wrapper.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
          }
          const wrapperBox = await wrapper.boundingBox()
          const detailHeaderBox = await detailHeader.boundingBox()
          await detailCell.scrollIntoViewIfNeeded()
          const detailCellBox = await detailCell.boundingBox()
          expect(wrapperBox).not.toBeNull()
          expect(detailHeaderBox).not.toBeNull()
          expect(detailCellBox).not.toBeNull()
          expect(detailHeaderBox!.x).toBeGreaterThanOrEqual(wrapperBox!.x - 1)
          expect(detailHeaderBox!.x + detailHeaderBox!.width).toBeLessThanOrEqual(wrapperBox!.x + wrapperBox!.width + 1)
          expect(detailCellBox!.x).toBeGreaterThanOrEqual(wrapperBox!.x - 1)
          expect(detailCellBox!.x + detailCellBox!.width).toBeLessThanOrEqual(wrapperBox!.x + wrapperBox!.width + 1)
          await expectWithinViewport(page, detailCell, viewport)
          await expectWithinViewport(page, actionFilter, viewport)
          await expectNoHorizontalOverflow(page)
          await capture(page, testInfo, `administracion-tabla-${viewport.name}.png`)

          await capture(page, testInfo, `administracion-${viewport.name}.png`)
          const dialog = await openAndCheckTermsDialog(page, viewport)
          await capture(page, testInfo, `terminos-administracion-${viewport.name}.png`)
          await dialog.getByRole('button', { name: 'Entendido, cerrar' }).click()
          await expect(dialog).toHaveCount(0)
        })
      } finally {
        await prismaE2E.auditLog.delete({ where: { id: auditId } })
      }
    })
  }
})
