// What was just asked for is on the slate: kept by a press of Keep changes, or there by itself, as the first thing on an empty slate
// of theirs is (server/exec/landing.mjs). For the browser specs.
import { expect } from '@playwright/test'

/** panel: Ask Slatebox (or the page). → 'kept' | 'landed' */
export async function onSlate(panel, { timeout = 60000 } = {}) {
  const keep = panel.getByRole('button', { name: /^Keep( changes)?$/ }).first(), landed = panel.locator('[data-landed="here"]')
  let there = null
  await expect.poll(async () => (there = await landed.count() ? 'landed' : await keep.isVisible().catch(() => false) ? 'kept' : null), { timeout }).not.toBeNull()
  if (there === 'kept') await keep.click()
  return there
}

/** A note of the person's own, for a spec about what waits on a slate that holds something: on an empty one there is nothing to keep. */
export async function ownNote(page) {
  const has = await page.locator('[data-node-id]').count()
  await page.getByRole('button', { name: /^(Slatebox - quickly add a node|\+ Add|Add)$/ }).first().click({ timeout: 15000 })
  await page.locator('[aria-label="stickyNote"],[title="stickyNote"]').first().click({ timeout: 10000 })
  await expect.poll(() => page.locator('[data-node-id]').count(), { timeout: 15000 }).toBeGreaterThan(has)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(1500)
}
