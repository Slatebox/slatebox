// A finished design changed by plain sentences in Ask Slatebox, by a guest with no agent: the answers to Slatebox's own question, the
// day, the time, the place, the names, a line of theirs, "delete the story", and what nobody understands. In a browser, against the
// built app started as for make-walk.spec.mjs; scripts/design-followups.test.mjs has the long table of sentences.
//   cd scripts && SLATEBOX_ORIGIN=... SLATEBOX_MONGO=... SLATEBOX_DRIVER=... npx playwright test make-talk.spec.mjs
// With SLATEBOX_NO_MODEL=1 the stand-in is stopped: then the agent that does not finish is walked. SLATEBOX_WIDTH=390 walks it on a phone. SLATEBOX_SHOTS=<folder> keeps pictures.
import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS, PHONE = process.env.SLATEBOX_WIDTH === '390', TAG = PHONE ? '390' : '1440'
const VIEW = PHONE ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } }
test.use({ ...VIEW, actionTimeout: 30000, ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(600000)

const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(600); await page.screenshot({ path: `${SHOTS}/${name}-${TAG}.png` }) } }
const press = (locator) => (PHONE ? locator.tap() : locator.click())
const field = (page) => page.locator('form[aria-label="Message Slatebox"] textarea:not([aria-hidden])').first()
const history = (page) => page.locator('[data-conversation-history]')
const openAsk = async (page) => { if (!(await field(page).isVisible())) await press(page.locator('[data-conversation-toggle]').first()); await expect(field(page)).toBeVisible({ timeout: 30000 }) }
const onCanvas = async (page) => { await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 }); await expect(page.locator('#slateCanvas svg[viewBox]').first()).toBeVisible({ timeout: 120000 }); await page.waitForFunction(() => window.slate?.v2?.getAllNodes, null, { timeout: 60000 }) }
const notes = (page) => page.evaluate(() => window.slate.v2.getAllNodes().map(({ options: o }) => ({ id: o.id, text: o.text ?? '', page: Boolean(o.page), pageId: o.pageId ?? null, name: o.pageName ?? null, x: Math.round(o.x ?? o.xPos), y: Math.round(o.y ?? o.yPos) })).filter(({ id }) => !/^preview-/.test(id)))
const wordsOn = async (page) => { const all = await notes(page); return all.filter((o) => o.page).map((one) => all.filter((o) => o.pageId === one.id && o.text.trim()).map((o) => o.text.replace(/\s+/g, ' ')).join(' | ')) }
const loose = async (page) => (await notes(page)).filter((o) => !o.page && !o.pageId)
/** One sentence, and Slatebox's answer to it. */
async function say(page, text) {
  await openAsk(page)
  await expect(field(page)).toBeEnabled({ timeout: 90000 })
  const before = await history(page).innerText().catch(() => '')
  await field(page).fill(text)
  await field(page).press('Enter')
  await expect.poll(async () => { const now = await history(page).innerText().catch(() => ''); return now !== before && !/working|Preparing/i.test(now.slice(-60)) }, { timeout: 60000 }).toBe(true)
  await page.waitForTimeout(900)
  return (await history(page).innerText()).slice(-500)
}
async function member(page) {
  await page.waitForFunction(() => window.Meteor?.userId?.(), null, { timeout: 60000 })
  const id = await page.evaluate(() => window.Meteor.userId())
  execFileSync(process.execPath, ['-e', `const { MongoClient } = require(process.env.SLATEBOX_DRIVER); (async () => { const c = await MongoClient.connect(process.env.SLATEBOX_MONGO)
    await c.db().collection('users').updateOne({ _id: process.argv[1] }, { $set: { isAnonymous: false, emails: [{ address: process.argv[1].toLowerCase() + '@walk.invalid', verified: true }], 'profile.firstName': 'Rosa', 'profile.lastName': 'Lind', 'profile.name': 'Rosa Lind' } }); await c.close() })()`, id], { env: process.env })
  await page.waitForFunction(() => window.Meteor.user()?.isAnonymous === false, null, { timeout: 60000 })
}
async function opened(page, words = 'Wren and Otis, September 18, in the orchard', nth = 0) {
  await page.goto(`${ORIGIN}/new?make=invitation`)
  test.skip(await page.waitForFunction(() => window.Meteor?.settings?.public, null, { timeout: 60000 }).then(() => page.evaluate(() => window.Meteor.settings.public.design?.on !== true)), 'designs are off here')
  await page.locator('textarea[data-first-text]').fill(words)
  await page.waitForTimeout(600)
  const card = page.locator('[data-make-starter]').nth(nth)
  await expect(card).toBeEnabled({ timeout: 60000 })
  await press(card)
  await onCanvas(page)
  await expect.poll(async () => (await notes(page)).filter((o) => o.page).length, { timeout: 60000 }).toBe(2)
  await openAsk(page)
  await page.waitForTimeout(1200)
}

for (const nth of [0, 1, 2]) test(`a guest answers, changes and undoes by plain sentences, design ${nth + 1}`, async ({ page }) => {
  await opened(page, undefined, nth)
  const every = async (pattern, not = null) => { await expect.poll(async () => (await wordsOn(page)).every((words) => pattern.test(words) && !(not && not.test(words))), { timeout: 15000, message: String(pattern) }).toBe(true); expect(await loose(page)).toEqual([]) }
  expect(await say(page, '3 pm')).toMatch(/3 pm/)
  await every(/3 pm/)
  await say(page, 'reply to 555 0142'); await every(/Reply to 555 0142/i)
  await shot(page, `talk-${nth}-answers`)
  await say(page, 'it starts at 4'); await every(/4 pm/, /3 pm/)
  await say(page, 'change the date to June 12'); await every(/Saturday, June 12/, /September/)
  await say(page, 'change the place to The Mill'); await every(/The Mill/, /orchard/i)
  await say(page, 'add Black tie'); await every(/Black tie/)
  await say(page, 'change Otis to Bo'); await every(/Bo\b/, /Otis/)
  await shot(page, `talk-${nth}-all`)
  // no date yet, and what nobody reads: nothing changes, the words stay in the box
  const now = await wordsOn(page)
  expect(await say(page, 'not yet')).toMatch(/it stays off/)
  for (const words of ['Weekends', 'we moved it because of the rain']) {
    expect(await say(page, words)).toMatch(/I did not understand that, so nothing changed/)
    await expect(field(page)).toHaveValue(words)
    expect(await wordsOn(page)).toEqual(now)
    expect(await loose(page)).toEqual([])
  }
  await shot(page, `talk-${nth}-miss`)
  // the story is the story, with the invitation selected too
  await page.evaluate(() => { const v2 = window.slate.v2; v2.selectNodes([v2.getAllNodes().find((n) => n.options.page && n.options.pageName !== 'Story')]) })
  await page.waitForTimeout(500)
  await say(page, 'delete the story')
  await expect.poll(async () => (await wordsOn(page)).length).toBe(1)
  expect((await notes(page)).find((o) => o.page).name).not.toBe('Story')
  await say(page, 'undo')
  await expect.poll(() => wordsOn(page)).toEqual(now)
})

test('on an empty slate what the front door reads as a design is met with its designs', async ({ page }) => {
  await page.goto(`${ORIGIN}/new?empty=1`)
  await onCanvas(page)
  for (const words of ['lost cat poster, call 555 0177']) {
    await openAsk(page)
    await expect(field(page)).toBeEnabled({ timeout: 60000 })
    await field(page).fill(words); await field(page).press('Enter')
    await expect(page.locator('[data-design-take]')).toHaveCount(3, { timeout: 60000 })
    expect(await loose(page)).toEqual([])
    await shot(page, 'talk-door-words')
  }
})
test('an agent that does not finish leaves three designs to choose from', async ({ page }) => {
  test.skip(process.env.SLATEBOX_NO_MODEL !== '1', 'needs the stand-in stopped: SLATEBOX_NO_MODEL=1')
  await page.goto(`${ORIGIN}/new?empty=1`)
  await onCanvas(page)
  await member(page)
  await page.waitForTimeout(2500)
  await page.reload()
  await onCanvas(page)
  await openAsk(page)
  await expect(field(page)).toBeEnabled({ timeout: 60000 })
  await field(page).fill('A wedding invitation for Priya and Tom, September 18, 4 pm, at Oak Barn'); await field(page).press('Enter')
  await expect(page.locator('[data-design-take]')).toHaveCount(3, { timeout: 240000 })
  await expect(history(page)).not.toContainText('couldn’t finish')
  await shot(page, 'talk-unfinished')
})
test('an empty slate opened with Enter is ready to be typed to', async ({ page }) => {
  test.skip(PHONE, 'a phone has no Enter at the door')
  await page.goto(`${ORIGIN}/new?empty=1`)
  await onCanvas(page)
  await member(page)
  await page.goto(`${ORIGIN}/new`)
  const box = page.locator('textarea[data-first-text]')
  await expect(box).toBeVisible({ timeout: 60000 })
  await page.waitForTimeout(1500)
  await box.focus()
  await box.press('Enter')
  await onCanvas(page)
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName), { timeout: 20000 }).toBe('TEXTAREA')
  await page.keyboard.type('a flyer')
  await expect.poll(() => page.evaluate(() => document.activeElement?.value)).toBe('a flyer')
  await shot(page, 'talk-empty-focus')
})
