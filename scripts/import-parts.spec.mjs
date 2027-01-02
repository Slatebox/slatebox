// A diagram of 90 notes and 89 lines, brought in through the Mermaid window: saved once, sent as several runs of one revision
// (server/actions/slate-import-core.mjs), and all of it on every open page at once. One Undo takes off all of it, one Redo brings it back.
// On 2026-12-31 the page of whoever brought it in showed 50 notes and no line until it was loaded again.
// Run against a built app: SLATEBOX_ORIGIN=http://127.0.0.1:<port> npx playwright test -c playwright.config.mjs import-parts.spec.mjs
// SLATEBOX_SHOTS: a folder for the screenshots. SLATEBOX_CHROMIUM names a Chromium executable (else Playwright's own).
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || '', SHOTS = process.env.SLATEBOX_SHOTS || '', MANY = 90
test.use({ viewport: { width: 1440, height: 900 }, ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(150000)

const chain = `flowchart TD\n${Array.from({ length: MANY - 1 }, (_, i) => `  s${i}[Step ${i + 1}] --> s${i + 1}[Step ${i + 2}]`).join('\n')}`
/** What stands on this page's canvas: 'notes/lines'. */
const stands = (page) => page.evaluate(() => {
  const all = (window.slate?.v2?.nodes?.allNodes ?? []).filter((node) => /^Step \d+$/.test(node?.options?.text ?? ''))
  return `${all.length}/${new Set(all.flatMap((node) => (node.relationships?.associations ?? []).map((line) => line.id))).size}`
})
const opened = async (page, url) => { await page.goto(url); await page.waitForFunction(() => Boolean(window.slate?.v2?.nodes), null, { timeout: 40000 }); await page.waitForTimeout(4000) }

test('a diagram that comes in several parts is whole on every page, and is one step', async ({ context }) => {
  test.skip(!ORIGIN, 'SLATEBOX_ORIGIN names the app to try')
  const mine = await context.newPage(), beside = await context.newPage(), faults = []
  for (const page of [mine, beside]) page.on('pageerror', (error) => faults.push(error.message))
  await opened(mine, `${ORIGIN}/new?empty=1`)
  await mine.waitForURL(/\/canvas\//)
  const url = mine.url().split('?')[0]
  await opened(mine, url)
  await opened(beside, url)

  await mine.bringToFront()
  await mine.getByRole('button', { name: 'Slate settings and actions', exact: true }).first().click()
  await mine.getByRole('menuitem', { name: /^Import and export/ }).first().click()
  await mine.getByRole('menuitem', { name: /^Mermaid/ }).first().click()
  await mine.getByRole('tab', { name: 'Import' }).click()
  await mine.getByLabel('Mermaid to import').fill(chain)
  await mine.getByRole('button', { name: 'Add to this slate' }).click()
  const whole = `${MANY}/${MANY - 1}`
  const both = async (what, message) => { for (const [page, whose] of [[mine, 'my page'], [beside, 'the page beside it']]) await expect.poll(() => stands(page), { message: `${message}, ${whose}`, timeout: 20000 }).toBe(what) }
  await both(whole, 'brought in')
  await mine.waitForTimeout(3000)
  await mine.keyboard.press('Escape')
  if (SHOTS) await mine.screenshot({ path: `${SHOTS}/import-parts.png` })

  await mine.getByRole('button', { name: /^Undo/ }).first().click()
  await both('0/0', 'one Undo')
  await mine.waitForTimeout(4000) // (what the server says of it)
  await both('0/0', 'and it stays off')
  await mine.getByRole('button', { name: /^Redo/ }).first().click()
  await both(whole, 'one Redo')
  await mine.waitForTimeout(4000)
  await both(whole, 'and it stays')
  for (const page of [mine, beside]) await opened(page, url)
  await both(whole, 'loaded again')
  expect(faults).toEqual([])
})
