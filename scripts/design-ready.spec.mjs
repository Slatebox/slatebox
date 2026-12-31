// A finished page from plain words, walked as a person walks it: the first request of all ("a newsletter for my church", then "the
// january sledding tournament"), three to choose from, kept as notes, changed by hand and by talking, in another size, as files;
// and a flyer asked for in Ask Slatebox on a slate that is there. The agent is a stand-in (make-walk-model.mjs) behind the server's
// own AI connection.
//   cd scripts && SLATEBOX_ORIGIN=... SLATEBOX_MONGO=<url> SLATEBOX_DRIVER=<the build's mongodb package> npx playwright test design-ready.spec.mjs
// SLATEBOX_WIDTH=390 walks it on a phone. SLATEBOX_SHOTS=<folder> keeps a picture of each step. Needs settings.design.on, design.steps on
// for everyone and the stand-in as ai.use.default.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS, PHONE = process.env.SLATEBOX_WIDTH === '390', TAG = PHONE ? '390' : '1440'
test.use({ ...(PHONE ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } }), acceptDownloads: true, actionTimeout: 30000 })
test.setTimeout(600000)

const shot = async (page, name, wait = 900) => { if (SHOTS) { await page.waitForTimeout(wait); await page.screenshot({ path: `${SHOTS}/ready-${name}-${TAG}.png` }) } }
const errorsOf = (page) => { const list = []; page.on('pageerror', (e) => list.push(e.message)); return list }
const press = (locator) => (PHONE ? locator.tap() : locator.click())
const notes = async (page) => (await page.evaluate(() => window.slate.v2.getAllNodes().map(({ options: o }) => ({ id: o.id, text: o.text ?? '', page: o.page ?? null, pageId: o.pageId ?? null, x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height, size: Number(o.fontSize) || 0, color: o.backgroundColor })))).filter(({ id }) => !/^preview-/.test(id))
const pagesOf = async (page) => (await notes(page)).filter((one) => one.page)
const wordsOf = async (page, id) => (await notes(page)).filter((one) => one.pageId === id && one.text.trim())
/** Where every word of a page stands on it, in the order it is laid out. */
const layoutOf = async (page, id) => { const all = await notes(page), sheet = all.find((one) => one.id === id); return all.filter((one) => one.pageId === id && one.text.trim()).map((one) => [one.text, ...[one.x - sheet.x, one.y - sheet.y, one.width, one.height].map(Math.round)]) }
const plain = (all) => all.map(({ text }) => text).join(' ').replace(/\s+/g, ' ')
const takes = (page) => page.locator('[data-design-take]')
const field = (page) => page.locator('form[aria-label="Message Slatebox"] textarea:not([aria-hidden])').first()
const quiet = async (page) => { const ok = page.getByRole('button', { name: 'Got it' }).first(); if (await ok.isVisible().catch(() => false)) await press(ok).catch(() => {}) }
const openAsk = async (page) => { if (!(await field(page).isVisible())) await press(page.locator('[data-conversation-toggle]').first()); await expect(field(page)).toBeVisible({ timeout: 30000 }) }
const closeAsk = async (page) => { const shut = page.locator('aside[aria-label="Ask Slatebox"]').getByRole('button', { name: /^Close/ }).first(); if (await shut.isVisible()) await press(shut) }
const say = async (page, text) => { await openAsk(page); await expect(field(page)).toBeEnabled({ timeout: 90000 }); await field(page).fill(text); await field(page).press('Enter') }
const select = (page, id) => page.evaluate((one) => { const v2 = window.slate.v2; v2.selectNodes([v2.getNode(one)].filter(Boolean)) }, id)
const onCanvas = async (page) => {
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  await expect(page.locator('#slateCanvas svg[viewBox]').first()).toBeVisible({ timeout: 120000 })
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes, null, { timeout: 60000 })
}
/** A guest becomes a person with a confirmed address, as signing up makes them (this app's own local database). */
async function member(page) {
  await page.goto(`${ORIGIN}/new?empty=1`)
  await onCanvas(page)
  await page.waitForFunction(() => window.Meteor?.userId?.(), null, { timeout: 60000 })
  const id = await page.evaluate(() => window.Meteor.userId())
  execFileSync(process.execPath, ['-e', `const { MongoClient } = require(process.env.SLATEBOX_DRIVER); (async () => { const c = await MongoClient.connect(process.env.SLATEBOX_MONGO)
    await c.db().collection('users').updateOne({ _id: process.argv[1] }, { $set: { isAnonymous: false, emails: [{ address: process.argv[1].toLowerCase() + '@walk.invalid', verified: true }], 'profile.firstName': 'Rosa', 'profile.lastName': 'Lind' } }); await c.close() })()`, id])
  await page.waitForFunction(() => window.Meteor.user()?.isAnonymous === false, null, { timeout: 60000 })
}
const three = async (page) => { await expect(takes(page)).toHaveCount(3, { timeout: 120000 }); await expect(page.locator('[data-design-use]')).toBeEnabled({ timeout: 90000 }) }
const keep = async (page, had = 0) => {
  await press(page.locator('[data-design-use]'))
  await expect.poll(async () => (await pagesOf(page)).length, { timeout: 120000 }).toBe(had + 1)
  await expect(takes(page)).toHaveCount(0)
  return (await pagesOf(page)).at(-1)
}

test('a newsletter for my church, the january sledding tournament', async ({ page }) => {
  const errors = errorsOf(page)
  await member(page)
  await page.goto(`${ORIGIN}/new`)
  const text = page.locator('textarea[data-first-text]')
  await expect(text).toBeVisible({ timeout: 60000 })
  await quiet(page)
  await text.pressSequentially('a newsletter for my church', { delay: 12 })
  await shot(page, '1-door')
  await text.press('Enter')
  await onCanvas(page)
  // one short question, and nothing is made before it is answered
  await expect(page.locator('aside[aria-label="Ask Slatebox"]')).toContainText('?', { timeout: 60000 })
  await shot(page, '2-asked', 2000)
  expect(await pagesOf(page)).toHaveLength(0)
  await say(page, 'the january sledding tournament')
  await three(page)
  await quiet(page)
  await shot(page, '3-three', 2500)
  await press(takes(page).nth(1))
  await shot(page, '4-second', 1500)
  await press(takes(page).first())
  const shown = await layoutOf(page, 'preview-design-page')
  expect(shown.length).toBeGreaterThan(5)
  const made = await keep(page), all = await wordsOf(page, made.id), said = plain(all)
  await shot(page, '5-kept', 2500)
  expect(await layoutOf(page, made.id), 'it is kept as it was shown').toEqual(shown)
  expect(said).toMatch(/sledding tournament/i)
  expect(said).toMatch(/January/)
  expect(said, 'no name of our own for their church').not.toMatch(/Hillside/)
  expect(all.length, 'its words are notes of their own').toBeGreaterThan(5)
  expect(said, 'what the agent made up has left the page').not.toMatch(/smooth and white|Thank you to all/)
  // what still only says what goes there is told
  await expect(page.locator('aside[aria-label="Ask Slatebox"]')).toContainText(/stand-in/i)
  await page.waitForTimeout(2500)
  await page.reload()
  await onCanvas(page)
  await expect.poll(async () => plain(await wordsOf(page, made.id)), { timeout: 60000 }).toBe(said)
  // by hand: press a story's title and type
  if (!PHONE) {
    const title = (await wordsOf(page, made.id)).find((one) => /Take a turn/.test(one.text.replace(/\s+/g, ' ')))
    await closeAsk(page)
    const at = await page.evaluate((id) => { const v2 = window.slate.v2, o = v2.getNode(id).options, x = o.x ?? o.xPos, y = o.y ?? o.yPos; v2.fitToWidth({ x: x - 300, y: y - 200, width: o.width + 600, height: o.height + 400 }, 0, 1); return v2.worldToClient({ x: x + 30, y: y + o.height / 2 }) }, title.id)
    await page.mouse.click(at.x, at.y)
    await page.mouse.dblclick(at.x, at.y)
    await page.waitForTimeout(500)
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.type('Bring a sled')
    await page.keyboard.press('Escape')
    await expect.poll(async () => (await notes(page)).find(({ id }) => id === title.id).text).toBe('Bring a sled')
    await page.evaluate((id) => { const v2 = window.slate.v2, o = v2.getNode(id).options; v2.fitToWidth({ x: (o.x ?? o.xPos) - 60, y: (o.y ?? o.yPos) - 40, width: o.width + 120, height: o.height + 80 }, 0, 1) }, made.id)
    await shot(page, '6-typed')
  }
  // by talking
  await select(page, made.id)
  await say(page, 'change the headline to Sleds, cocoa and snow')
  await expect.poll(async () => plain(await wordsOf(page, made.id)), { timeout: 60000 }).toMatch(/Sleds, cocoa and snow/)
  await shot(page, '7-headline', 2000)
  // the file
  await select(page, made.id)
  await say(page, 'send it to me as a PDF')
  const file = page.locator('[data-chat-card="design-file"]')
  await expect(file).toBeVisible({ timeout: 30000 })
  const [got] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), press(file.locator('[data-design-download]'))]), bytes = readFileSync(await got.path())
  expect(got.suggestedFilename()).toMatch(/\.pdf$/)
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
  if (SHOTS) await got.saveAs(`${SHOTS}/ready-newsletter-${TAG}.pdf`)
  expect(errors).toEqual([])
})

test('a flyer asked for in Ask Slatebox on a slate, and a story from it', async ({ page }) => {
  const errors = errorsOf(page)
  await member(page)
  await page.goto(`${ORIGIN}/new?empty=1`)
  await onCanvas(page)
  await quiet(page)
  await say(page, 'a flyer for our church bake sale, Saturday 10 to 2 at Hollis Hall. Call Rosa 555-0142')
  await three(page)
  await shot(page, 'flyer-1-three', 2500)
  const made = await keep(page), said = plain(await wordsOf(page, made.id))
  await shot(page, 'flyer-2-kept', 2500)
  for (const theirs of [/bake sale/i, /Saturday/, /10 to 2/, /Hollis Hall/, /555-0142/]) expect(said).toMatch(theirs)
  await select(page, made.id)
  await say(page, 'make it a story')
  // (one size is one page to use: there is nothing to choose between)
  await expect(page.locator('[data-design-use]')).toBeEnabled({ timeout: 90000 })
  await shot(page, 'flyer-3-story', 2500)
  const story = await keep(page, 1), told = plain(await wordsOf(page, story.id))
  await shot(page, 'flyer-4-both', 2500)
  expect([story.width, story.height].map(Math.round)[1] / Math.round(story.width)).toBeCloseTo(1920 / 1080, 1)
  for (const theirs of [/bake sale/i, /Saturday/, /10 to 2/, /Hollis Hall/, /555-0142/]) expect(told).toMatch(theirs)
  expect(errors).toEqual([])
})

test('a business card with its back, its phone changed by talking, and a resume for a nurse from the start page', async ({ page }) => {
  const errors = errorsOf(page)
  await member(page)
  await page.goto(`${ORIGIN}/new?empty=1`)
  await onCanvas(page)
  await quiet(page)
  await say(page, 'A business card for Nadia Bell, dog walker, 555-0142')
  await three(page)
  await shot(page, 'card-1-three', 2500)
  await press(page.locator('[data-design-use]'))
  await expect.poll(async () => (await pagesOf(page)).length, { timeout: 120000 }).toBe(2)
  const [front] = await pagesOf(page), card = async () => plain((await notes(page)).filter(({ text }) => text.trim()))
  await shot(page, 'card-2-kept', 2500)
  for (const theirs of [/Nadia Bell/, /dog walk/i, /555-0142/]) expect(await card()).toMatch(theirs)
  await select(page, front.id)
  await say(page, 'change the phone to 555-0163')
  await expect.poll(card, { timeout: 60000 }).toMatch(/555-0163/)
  expect(await card()).not.toMatch(/555-0142/)
  await shot(page, 'card-3-phone', 2000)
  await page.goto(`${ORIGIN}/new`)
  const text = page.locator('textarea[data-first-text]')
  await expect(text).toBeVisible({ timeout: 60000 })
  await quiet(page)
  await text.fill('A resume for a nurse')
  await text.press('Enter')
  await onCanvas(page)
  await three(page)
  await shot(page, 'resume-1-three', 2500)
  const made = await keep(page), said = plain(await wordsOf(page, made.id))
  await shot(page, 'resume-2-kept', 2500)
  expect(said).toMatch(/nurse/i)
  expect(said, 'a form: what goes where').toMatch(/Job title/)
  await expect(page.locator('aside[aria-label="Ask Slatebox"]')).toContainText(/stand-in/i)
  expect(errors).toEqual([])
})
