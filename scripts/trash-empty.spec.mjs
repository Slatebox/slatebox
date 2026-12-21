// Empty the trash (owner 2026-12-02: "should be able to delete all permanently up top"): the Trash page's
// "Delete all for good (N)" in the header, a confirm that names the count (Cancel keeps everything), and
// trash.purgeAll deleting every slate in this person's trash for good.
//
// Against a deployed app (a fresh guest per run, marked as a probe with ?probe=1; the user agent stays the
// browser's own). The guest makes three slates, deletes them into the trash, empties it, checks nothing is
// left, and is deleted at the end ("cleanup: guest <id> deleted"):
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c playwright.config.mjs trash-empty.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome). SLATEBOX_SHOTS: a folder for screenshots.
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Disposable guests: a local app or test only.')

test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }),
  viewport: { width: 1440, height: 900 },
})
test.setTimeout(300000)

const SLATES = 3
const shareKey = page => new URL(page.url()).pathname.split('/').pop()
const shot = (page, name) => (process.env.SLATEBOX_SHOTS ? page.screenshot({ path: `${process.env.SLATEBOX_SHOTS}/${name}.png` }) : null)

test('a guest deletes three slates, then Delete all empties the trash after one confirm', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  let guest = null
  try {
    // three slates of a fresh guest (the same session each time)
    const keys = []
    for (let i = 0; i < SLATES; i += 1) {
      await page.goto(ORIGIN + '/new?empty=1&probe=1')
      await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
      await page.getByRole('button', { name: 'Got it' }).click({ timeout: 3000 }).catch(() => {})
      if (!guest) {
        expect(await page.evaluate(() => window.Meteor?.user()?.isAnonymous ?? true)).toBe(true)
        guest = await page.evaluate(() => window.Meteor.userId())
        console.log('guest:', guest)
      }
      const key = shareKey(page)
      // the first save lands a moment after the address changes; leaving before it does would leave no slate to delete
      await expect.poll(() => page.evaluate(async (shareId) => {
        const got = await window.Meteor.callAsync('slates.open', { shareId }).catch(() => null)
        return Boolean(got?.slateBase?._id ?? got?.slateBase?.options?.id)
      }, key), { message: `slate ${key} is stored`, timeout: 30000 }).toBe(true)
      keys.push(key)
    }
    expect(new Set(keys).size).toBe(SLATES)

    // into the trash with Delete (slates.remove), as My slates does
    const ids = await page.evaluate(async (shareIds) => {
      const out = []
      for (const shareId of shareIds) {
        const got = await window.Meteor.callAsync('slates.open', { shareId })
        out.push(got?.slateBase?._id ?? got?.slateBase?.options?.id ?? null)
      }
      return out
    }, keys)
    expect(ids.every(Boolean)).toBe(true)
    await page.evaluate(slateIds => window.Meteor.callAsync('slates.remove', { slateIds }), ids)

    await page.goto(ORIGIN + '/trash?probe=1')
    const rows = page.locator('[data-trash-row]')
    await expect(rows).toHaveCount(SLATES, { timeout: 30000 })
    const all = page.locator('[data-app-page-actions] [data-trash-empty]')
    await expect(all).toBeVisible()
    await expect(all).toHaveText(`Delete all (${SLATES})`)
    await shot(page, 'trash-before')

    // Cancel keeps everything
    await all.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText(`Delete ${SLATES} slates?`)
    await expect(dialog).toContainText('This cannot be undone.')
    await shot(page, 'trash-confirm')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(rows).toHaveCount(SLATES)

    // confirmed: the trash is empty, the header button is gone
    await all.click()
    await page.getByRole('dialog').getByRole('button', { name: `Delete ${SLATES} slates` }).click()
    // the empty trash is a status region of its own (EmptyState): read the delete's message by its words
    await expect(page.getByRole('status').filter({ hasText: 'slates deleted' })).toContainText(`${SLATES} slates deleted.`, { timeout: 30000 })
    await expect(page.getByText('The trash is empty')).toBeVisible()
    await expect(page.locator('[data-trash-empty]')).toHaveCount(0)
    await shot(page, 'trash-after')

    // the server agrees: nothing left in the trash, the addresses find nothing, a second empty deletes nothing
    const after = await page.evaluate(async (shareIds) => {
      const list = await window.Meteor.callAsync('trash.list', {})
      const found = []
      for (const shareId of shareIds) found.push(await window.Meteor.callAsync('slates.open', { shareId }).catch(() => null))
      const again = await window.Meteor.callAsync('trash.purgeAll', {})
      return { listed: list.slates.length, total: list.total, inTrash: found.filter(got => got?.inTrash).length, again }
    }, keys)
    expect(after).toMatchObject({ listed: 0, total: 0, inTrash: 0, again: { purged: 0, failed: 0, more: false } })
    expect(errors).toEqual([])
  } finally {
    if (guest) {
      const gone = await page.evaluate(() => window.Meteor.callAsync('users.delete')).then((answer) => answer === true).catch(() => false)
      console.log(`cleanup: guest ${guest} ${gone ? 'deleted' : 'NOT deleted (remove it on the server)'}`)
    }
  }
})
