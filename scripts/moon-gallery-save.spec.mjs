// A moon gallery saves (walk D, TEST v2.32.0, 2026-12-13: "Hang Moon" on a guest's slate from /new/moon-gallery
// answered "This slate is unavailable." and saved nothing). A fresh visitor opens /new/moon-gallery, becomes a
// guest, hangs the Moon panel, and the change is still there after a reload: the wall reads 2 of 3 panels, no
// "Hang Moon" button is left, and no error is shown. The server side, for every creative kind, is
// scripts/meteor-creative-save.test.mjs.
//
// Against a running app (a fresh context, the guest deleted after):
//   SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c scripts/playwright.config.mjs moon-gallery-save.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable.
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.use({ viewport: { width: 1440, height: 900 }, ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(180000)

const gallery = (page) => page.locator('section[data-creative-revision]')
const panorama = (page) => page.getByRole('status', { name: 'Panorama' }).or(page.locator('output[aria-label="Panorama"]'))

test('a guest hangs the Moon on a new moon gallery, and it is still hung after a reload', async ({ page }) => {
  const saves = []
  page.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => {
    if (typeof payload === 'string' && payload.includes('"msg":"result"') && payload.includes('unavailable')) saves.push(payload.slice(0, 300))
  }))
  await page.goto(ORIGIN + '/new/moon-gallery')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 60000 })
  await page.locator('[data-cookie-notice] button').click({ timeout: 3000 }).catch(() => {})
  await expect(gallery(page)).toHaveAttribute('data-creative-revision', '0', { timeout: 60000 })
  await expect(panorama(page)).toHaveText('1 of 3 panels on the wall.')

  await page.getByRole('button', { name: 'Hang Moon' }).click()
  await expect(gallery(page)).toHaveAttribute('data-creative-revision', '1', { timeout: 20000 })
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(saves).toEqual([])

  await page.reload()
  await expect(gallery(page)).toHaveAttribute('data-creative-revision', '1', { timeout: 60000 })
  await expect(panorama(page)).toHaveText('2 of 3 panels on the wall.')
  await expect(page.getByRole('button', { name: 'Hang Moon' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Hang Coast' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
