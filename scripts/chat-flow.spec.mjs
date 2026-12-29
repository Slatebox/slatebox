// Ask Slatebox as one conversation, in the built app: the message box right under what was said last, the tools behind one button,
// a preview changed by words while Keep and Discard stay in sight, and files with the next message. A wide window and a phone,
// light and dark, text at 200%. The agent is stood in for (spec-agent.mjs) and so is the way a file goes up; everything else is real.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:<port> npx playwright test -c playwright.config.mjs chat-flow.spec.mjs
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'
import { refuse, standIn } from './spec-agent.mjs'

deleteDisposableAccounts(test)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS
test.setTimeout(180000)
const VIEWS = {
  '1440': { viewport: { width: 1440, height: 900 } },
  '390': { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  '1440-dark': { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' },
  '390-dark': { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'dark' },
}
const STEPS = 'Plan → Build → Ship'
// names no team: the page makes these calls itself, they are only watched and answered here
const PREVIEWS = ['nativeCanvas.preview', 'canvasConversation.preview']
const panel = (page) => page.locator('aside[aria-label="Ask Slatebox"]')
const box = (page) => panel(page).getByRole('textbox', { name: 'Message Slatebox' }).or(panel(page).getByRole('combobox', { name: 'Message Slatebox' })).first()
const tools = (page) => panel(page).locator('[data-ask-tools]')
const tray = (page) => panel(page).locator('[data-ask-tray]')
const card = (page) => panel(page).locator('[data-preview-card]')
const keepRow = (page) => panel(page).locator('[data-keep-row]')
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/chat-${name}.png` }) }

async function opened(page) {
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 90000 })
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes && window.Meteor?.userId?.(), null, { timeout: 60000 })
  if (!await panel(page).waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false)) await page.locator('[data-conversation-toggle]').first().click()
  await expect(box(page)).toBeVisible({ timeout: 30000 })
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 1500 }).catch(() => {})
  return new URL(page.url()).pathname.split('/').pop()
}
const emptySlate = async (page) => { await page.goto(`${ORIGIN}/new?empty=1`); return opened(page) }
const say = async (page, words) => { await box(page).fill(words); await box(page).press('Enter') }

/** All of it is on the screen and nothing lies on its middle. */
const inSight = (locator) => locator.evaluate((el) => {
  const r = el.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
  return r.height > 0 && r.top >= -1 && r.bottom <= window.innerHeight + 1 && r.left >= -1 && r.right <= window.innerWidth + 1 && Boolean(at && (el.contains(at) || at.contains(el)))
})
/** What stands between the last thing said and the message box: the px of it, and any control or words in it. */
const between = (page) => panel(page).evaluate((el) => {
  const talk = el.querySelector('[data-conversation-history]'), message = el.querySelector('[data-message-box]')
  const last = el.querySelector('[data-conversation]').getBoundingClientRect(), top = message.getBoundingClientRect().top, foot = talk.getBoundingClientRect().bottom
  const there = [...el.querySelectorAll('button, p, [role=status], [role=alert], [role=group]')].filter((one) => {
    if (talk.contains(one) || message.contains(one)) return false
    const r = one.getBoundingClientRect()
    return r.height > 1 && r.width > 1 && r.top >= foot - 1 && r.bottom <= top + 1
  })
  return { gap: Math.round(top - Math.min(last.bottom, foot)), there: there.map((one) => one.textContent) }
})
const straight = async (page) => {
  await expect.poll(async () => (await between(page)).there).toEqual([])
  expect((await between(page)).gap, 'from the last turn to the box, in px').toBeLessThanOrEqual(32)
}

for (const [name, view] of Object.entries(VIEWS)) test.describe(name, () => {
  test.use(view)

  test('the tray opens by itself on an empty slate, closes with the first words, and a choice of theirs stays', async ({ page }) => {
    await standIn(page, {})
    await emptySlate(page)
    await expect(tools(page)).toHaveAttribute('aria-expanded', 'true')
    await expect(tray(page)).toBeVisible()
    await shot(page, `${name}-1-empty`)
    await say(page, STEPS)
    await expect(card(page)).toBeVisible({ timeout: 60000 })
    await expect(tray(page)).toHaveCount(0)
    await expect(panel(page).locator('[data-chat-turn="you"]').filter({ hasText: STEPS })).toHaveCount(1)
    await straight(page)
    await shot(page, `${name}-2-preview`)
    // the person's own open wins from here on, here and after a reload, while a preview waits too
    await tools(page).click()
    await expect(tray(page)).toBeVisible()
    expect(await inSight(box(page)), 'the box').toBe(true)
    await shot(page, `${name}-3-tray`)
    await page.reload()
    await opened(page)
    await expect(tools(page)).toHaveAttribute('aria-expanded', 'true')
    await tools(page).click()
    await expect(tray(page)).toHaveCount(0)
    await page.goto(`${ORIGIN}/new?empty=1&again=1`)
    await opened(page)
    await expect(tools(page), 'closed by hand: closed on an empty slate too').toHaveAttribute('aria-expanded', 'false')
  })

  test('a waiting preview is changed by words, goes one step back, and is kept', async ({ page }) => {
    const revised = [], answers = {}
    const seen = await standIn(page, answers)
    const shareId = await emptySlate(page)
    // what a changed preview looks like, as this server makes one
    const other = await page.evaluate((id) => window.Meteor.callAsync('nativeCanvas.preview', id, 'Plan → Build → Test → Ship', []), shareId)
    for (const method of PREVIEWS) answers[method] = (...params) => {
      const change = params[4]?.revise
      if (!change) return undefined
      revised.push({ change, words: params[1] })
      if (/fail/.test(params[1])) return refuse('unavailable', 'The agent could not do that.')
      return new Promise((done) => setTimeout(() => done({ ...other, id: 'B'.repeat(17), before: true, change: 'A test step stands before Ship' }), 1500))
    }
    for (const via of ['nativeCanvas', 'canvasConversation']) answers[`${via}.unrevise`] = () => true
    await say(page, STEPS)
    await expect(card(page)).toBeVisible({ timeout: 60000 })
    await expect(card(page)).not.toContainText(/connection|Agent preview|dashed/)
    expect(await inSight(keepRow(page).getByRole('button', { name: 'Keep changes' }))).toBe(true)
    await expect(box(page)).toBeEnabled()

    // while it is changed the one shown stays and can be kept, and what is being done is said once
    await say(page, 'add a test step before Ship')
    await expect(panel(page).locator('[data-wait-words]')).toHaveCount(1)
    await expect(keepRow(page)).toHaveCount(1)
    await expect(keepRow(page).getByRole('button', { name: 'Discard preview' })).toBeEnabled()
    await shot(page, `${name}-4-changing`)
    await expect(card(page)).toContainText('A test step stands before Ship', { timeout: 30000 })
    await expect(card(page)).toHaveCount(1)
    expect(revised[0].change).toMatch(/^[A-Za-z0-9]{17}$/)
    expect(revised[0].words).toBe('add a test step before Ship')
    await straight(page)
    await shot(page, `${name}-5-changed`)

    // one that fails leaves the one shown
    await say(page, 'make it fail')
    await expect(panel(page).locator('[data-conversation]')).toContainText('still the one you saw', { timeout: 30000 })
    await expect(keepRow(page).getByRole('button', { name: 'Keep changes' })).toBeEnabled()
    await shot(page, `${name}-6-not-changed`)

    // closed to look at the slate: the preview stays, with its keys over the canvas, and the words not sent yet are there again
    await box(page).fill('and one for the')
    await panel(page).getByRole('button', { name: 'Close conversation' }).click()
    await expect(panel(page)).toBeHidden()
    const bar = page.locator('[data-preview-bar]')
    expect(await inSight(bar.getByRole('button', { name: 'Keep changes' }))).toBe(true)
    await shot(page, `${name}-6b-closed`)
    await bar.locator('[data-preview-bar-open]').click()
    await expect(keepRow(page).getByRole('button', { name: 'Keep changes' })).toBeVisible()
    await expect(box(page)).toHaveValue('and one for the')

    await say(page, 'undo that')
    await expect(card(page)).toContainText('This is the one from before', { timeout: 30000 })
    // "keep it" is the button: the server keeps the first one, for good
    const asked = seen.asked.length
    await say(page, 'keep it')
    await expect(keepRow(page)).toHaveCount(0, { timeout: 60000 })
    expect(seen.asked.slice(asked).filter(({ method }) => PREVIEWS.includes(method)), 'no request spent on a yes').toEqual([])
    await expect.poll(() => page.evaluate(() => window.slate.v2.getAllNodes().length), { timeout: 60000 }).toBeGreaterThanOrEqual(3)
    await shot(page, `${name}-7-kept`)
  })

  test('files: chips with the message, a question when they come with no words, and a refusal in words', async ({ page }) => {
    let sent = 0
    await page.route('**/sbupload/attach', async (route) => {
      sent += 1
      const said = JSON.parse(Buffer.from(route.request().headers()['x-slatebox-attach'], 'base64url').toString())
      await new Promise((done) => setTimeout(done, 400))
      await route.fulfill({ json: { result: { id: `att_${String(sent).padStart(24, 'a')}`, name: said.name, kind: 'document', type: 'application/pdf', size: 900 } } })
    })
    const seen = await standIn(page, Object.fromEntries(PREVIEWS.map((method) => [method, (...params) => (params[4]?.files ? { reply: 'It lists three services.' } : undefined)])))
    await emptySlate(page)
    const clip = panel(page).locator('[data-attach]')
    expect(await inSight(clip)).toBe(true)
    const pdf = (called) => ({ name: called, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') })
    await panel(page).locator('[data-attach-input]').setInputFiles([pdf('service-list.pdf'), pdf('prices.pdf')])
    const chips = panel(page).locator('[data-attached]')
    await expect(chips).toHaveCount(2)
    await expect(panel(page).locator('[data-attached="ready"]')).toHaveCount(2, { timeout: 15000 })
    await shot(page, `${name}-8-chips`)
    await panel(page).getByRole('button', { name: 'Remove prices.pdf' }).click()
    await expect(chips).toHaveCount(1)
    // no words: asked here, and no request is spent
    await panel(page).locator('[data-ask-send]').click()
    await expect(panel(page).locator('[data-conversation]')).toContainText('What should I do with service-list.pdf?')
    const answers = panel(page).locator('[data-answers] button')
    expect(await answers.count()).toBeGreaterThanOrEqual(2)
    expect(await answers.count()).toBeLessThanOrEqual(3)
    expect(seen.asked).toEqual([])
    await expect(chips).toHaveCount(0)
    await straight(page)
    await shot(page, `${name}-9-asked`)
    await answers.first().click()
    await expect(panel(page).locator('[data-conversation]')).toContainText('It lists three services.', { timeout: 30000 })
    expect(seen.asked.at(-1).params[4].files).toEqual([`att_${'1'.padStart(24, 'a')}`])
    // one that can't be read is said in words, and nothing goes up
    const before = sent
    await panel(page).locator('[data-attach-input]').setInputFiles([{ name: 'song.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('x') }])
    await expect(panel(page).getByRole('alert')).toContainText('song.mp3')
    expect(sent).toBe(before)
  })
})

test.describe('large text and the keyboard', () => {
  for (const width of [1440, 390]) test(`text at 200%, ${width} wide: the box, its row and Keep are in sight, and nothing runs off the side`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await standIn(page, {})
    await emptySlate(page)
    await say(page, STEPS)
    await expect(card(page)).toBeVisible({ timeout: 60000 })
    // as a browser's own text setting does it: every rem doubled
    await page.addStyleTag({ content: 'html{font-size:200% !important}' })
    await page.waitForTimeout(500)
    for (const [called, at] of [['the box', box(page)], ['the paperclip', panel(page).locator('[data-attach]')], ['Tools', tools(page)], ['Send', panel(page).locator('[data-ask-send]')]]) expect.soft(await inSight(at), called).toBe(true)
    expect.soft(await inSight(keepRow(page).getByRole('button', { name: 'Keep changes' })), 'Keep').toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    expect(await panel(page).evaluate((el) => el.scrollWidth - el.clientWidth), 'the panel').toBeLessThanOrEqual(0)
    await tools(page).click()
    await shot(page, `text200-${width}`)
  })

  test('by keyboard: box, paperclip, Tools, then what is in the tray; Escape closes it, focus back on Tools', async ({ page }) => {
    await standIn(page, {})
    await emptySlate(page)
    await box(page).focus()
    const at = () => page.evaluate(() => { const el = document.activeElement; return el.hasAttribute('data-attach') ? 'paperclip' : el.hasAttribute('data-ask-tools') ? 'tools' : el.closest('[data-ask-tray]') ? 'tray' : el.tagName })
    const went = []
    for (let i = 0; i < 6 && went.at(-1) !== 'tray'; i += 1) { await page.keyboard.press('Tab'); went.push(await at()) }
    expect(went.filter((one, i) => one !== went[i - 1] && ['paperclip', 'tools', 'tray'].includes(one))).toEqual(['paperclip', 'tools', 'tray'])
    await page.keyboard.press('Escape')
    await expect(tray(page)).toHaveCount(0)
    expect(await at()).toBe('tools')
    await expect(panel(page)).toBeVisible()
  })
})
