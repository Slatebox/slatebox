// On a phone, Ask Slatebox refuses because something needs Pro or a balance: the buttons for it are in sight, with nothing
// to scroll (2026-12-24: "This is your copy of Retro." kept its place over the talk, which had 117px left, and the talk
// opened at the person's own words, so "Get Slatebox Pro credits" was under the message box). The app's own panel, message
// box and refusal, laid out in Chromium (scripts/lib/phone-page.mjs).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { browserSkip } from './lib/test-skips.mjs'
import { inSight, missing, phonePage } from './lib/phone-page.mjs'

const SHOTS = process.env.PHONE_SHOTS || ''
const LONG = Array.from({ length: 4 }, (_, i) => [{ role: 'user', content: `Request ${i + 1}: move the cards that are done to the last lane` }, { role: 'assistant', content: 'Two cards are in the last lane now. '.repeat(6) }]).flat()

test('the ways to get Pro or a balance are in sight on a phone as soon as it is refused', { skip: browserSkip(missing), timeout: 120000 }, async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
  const app = await phonePage('ask.jsx')
  try {
    for (const [name, size] of [['390', { width: 390, height: 844 }], ['390 short', { width: 390, height: 664 }], ['320', { width: 320, height: 640 }], ['wide', { width: 1280, height: 800, touch: false }]]) {
      for (const [talk, earlier] of [['first request', []], ['long talk', LONG]]) {
        const { page, errors, close } = await app.open({ ...size, world: { earlier } })
        const at = `${name}, ${talk}`
        const first = page.locator('[data-build-greeting]')
        await first.waitFor({ state: 'attached' })
        if (!earlier.length) assert.ok(await first.isVisible(), `${at}: the first words are there before anything is said`)
        await page.getByRole('textbox', { name: 'Message Slatebox' }).fill('add a parking lot lane and turn the board into two columns')
        await page.locator('form button[type="submit"]').click()
        await page.locator('[data-pay-action="pro"]').waitFor()
        assert.ok(await inSight(page, '[data-pay-action="pro"]'), `${at}: Get Pro at once`)
        await page.locator('[data-pay-action="topup"]').waitFor()
        await page.waitForTimeout(150)
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/ask-${at.replace(/\W+/g, '-')}.png` })
        for (const way of ['pro', 'topup']) assert.ok(await inSight(page, `[data-pay-action="${way}"]`), `${at}: ${way}`)
        assert.equal(await first.isVisible(), size.width > 1000, `${at}: under the canvas the first words give their room to the talk`)
        const panel = await page.locator('aside').boundingBox()
        assert.ok(panel.height <= size.height * 0.571 + 1 || size.width > 1000, `${at}: the panel is no taller than before (${panel.height})`)
        // Restated (chat that flows, 2026-12-26): the panel takes its full height at once, whatever is said in it, so nothing jumps as it grows
        const hidden = await page.locator('[data-conversation-history]').evaluate((el) => el.scrollHeight - el.clientHeight)
        if (size.width < 1000) assert.ok(panel.height >= Math.min(300, size.height - 250), `${at}: ${hidden} px of the talk hidden in a panel of ${panel.height}`)
        // (with no words in the box its button is off, and takes no presses: a word first)
        await page.getByRole('textbox', { name: 'Message Slatebox' }).fill('ok')
        assert.ok(await inSight(page, 'form button[type="submit"]'), `${at}: the message box keeps its button`)
        assert.ok(await inSight(page, '[data-pay-action="topup"]'), `${at}: and the ways on stay while the next message is written`)
        assert.deepEqual(errors, [])
        await close()
      }
    }
  } finally { await app.close() }
})

/** The talk under a refusal, both buttons there. where(): how far it is scrolled, how far its foot is, and how high it is. */
async function refused(app, more = {}) {
  const { page, errors, close } = await app.open({ width: 390, height: 664, world: { earlier: LONG }, ...more })
  const box = page.getByRole('textbox', { name: 'Message Slatebox' })
  await box.fill('add a parking lot lane')
  await page.locator('form button[type="submit"]').click()
  await page.locator('[data-pay-action="topup"]').waitFor()
  await page.waitForTimeout(300)
  const talk = page.locator('[data-conversation-history]')
  const where = async () => { await page.waitForTimeout(150); return talk.evaluate((el) => ({ top: Math.round(el.scrollTop), foot: Math.round(el.scrollHeight - el.clientHeight - el.scrollTop), high: el.clientHeight })) }
  return { page, errors, close, box, talk, where }
}

test('someone who has scrolled up under a refusal stays where they read while they write', { skip: browserSkip(missing), timeout: 60000 }, async () => {
  const app = await phonePage('ask.jsx')
  try {
    const { page, errors, close, box, talk, where } = await refused(app)
    assert.ok((await where()).foot <= 1, 'at the foot when it is refused')
    await talk.hover()
    await page.mouse.wheel(0, -160)
    const read = await where()
    assert.ok(read.foot >= 100, `scrolled up (${read.foot} px from the foot)`)
    await box.pressSequentially('o')
    assert.equal((await where()).top, read.top, 'the first letter')
    await box.fill('one\ntwo\nthree\nfour\nfive\nsix')
    const grown = await where()
    assert.ok(grown.high < read.high, `the message box took room from the talk (${read.high} -> ${grown.high})`)
    assert.equal(grown.top, read.top, 'more lines in the message box')
    // a little way up is reading too: the box may grow and shrink under them
    await box.fill('one')
    await talk.hover()
    await page.mouse.wheel(0, 2000)
    await where()
    await page.mouse.wheel(0, -40)
    const near = await where()
    assert.ok(near.foot >= 20 && near.foot <= 80, `a little way up (${near.foot} px)`)
    await box.fill('one\ntwo\nthree\nfour')
    assert.equal((await where()).top, near.top, 'a little way up, as the message box grows')
    assert.equal(await page.locator('[data-conversation-newest]').count(), 0, 'nothing new was said')
    // back at the foot, it is kept in sight again
    await talk.hover()
    await page.mouse.wheel(0, 2000)
    assert.ok((await where()).foot <= 1)
    await box.fill('one')
    await where()
    await box.fill('one\ntwo\nthree\nfour\nfive\nsix')
    assert.ok((await where()).foot <= 1, 'at the foot, it stays there as the message box grows')
    assert.deepEqual(errors, [])
    await close()
  } finally { await app.close() }
})

test('while the talk glides nothing scrolls it; then the ways to go on are in sight', { skip: browserSkip(missing), timeout: 60000 }, async () => {
  const app = await phonePage('ask.jsx')
  try {
    const { page, errors, close, talk, where } = await refused(app, { motion: true })
    const before = await where()
    assert.ok(before.foot <= 1)
    // held as the panel holds it when a card grows during a glide (common/glide.mjs), and the screen gets lower meanwhile
    await talk.evaluate((el) => { const turns = el.firstElementChild; window.glide.glideOn(turns, 10, turns.offsetHeight, { playState: 'running' }) })
    assert.equal(await talk.evaluate((el) => el.style.overflowY), 'hidden', 'held')
    await page.setViewportSize({ width: 390, height: 560 })
    const held = await where()
    assert.ok(held.high < before.high, `the talk got lower (${before.high} -> ${held.high})`)
    assert.equal(held.top, before.top, 'nothing scrolls while it is held')
    // done: let go, and told as the panel tells it
    await talk.evaluate((el) => { window.glide.letGo(el.firstElementChild); el.dispatchEvent(new Event('scroll')) })
    assert.ok((await where()).foot <= 1, 'the buttons are in sight again')
    assert.deepEqual(errors, [])
    await close()
  } finally { await app.close() }
})

test('a touch in the talk is no scrolling up: what grew during a glide is in sight when it is done', { skip: browserSkip(missing), timeout: 60000 }, async () => {
  const app = await phonePage('ask.jsx')
  try {
    const { page, errors, close, talk, where } = await refused(app, { motion: true })
    await talk.click({ position: { x: 40, y: 40 } })
    const before = await where()
    assert.ok(before.foot <= 1, 'touched, not scrolled')
    // the refusal grows while the talk is held (the second button comes): nobody sees it until the glide is done
    await talk.evaluate((el) => {
      const turns = el.firstElementChild
      window.glide.glideOn(turns, 10, turns.offsetHeight, { playState: 'running' })
      ;[...el.querySelectorAll('[data-chat-turn]')].at(-1).style.paddingBottom = '120px'
    })
    assert.equal((await where()).top, before.top, 'held')
    await talk.evaluate((el) => { window.glide.letGo(el.firstElementChild); el.dispatchEvent(new Event('scroll')) })
    const after = await where()
    assert.ok(after.top > before.top, `it follows what grew (${before.top} -> ${after.top})`)
    assert.ok(after.foot <= 1, `the buttons are in sight (${after.foot} px from the foot)`)
    assert.deepEqual(errors, [])
    await close()
  } finally { await app.close() }
})

test('beside the canvas in a low window the message box stays inside, and the first words over the talk scroll instead', { skip: browserSkip(missing), timeout: 60000 }, async () => {
  const app = await phonePage('ask.jsx')
  try {
    for (const height of [700, 420, 340]) {
      const { page, errors, close } = await app.open({ width: 1024, height, touch: false, world: { long: true } })
      await page.locator('[data-build-greeting]').waitFor()
      await page.getByRole('textbox', { name: 'Message Slatebox' }).fill('ok')
      assert.ok(await inSight(page, 'form button[type="submit"]'), `${height}: Send`)
      assert.ok((await page.locator('[data-message-box]').boundingBox()).y + (await page.locator('[data-message-box]').boundingBox()).height <= height, `${height}: the box`)
      assert.ok(await page.locator('[data-conversation-intro]').evaluate((el) => el.clientHeight > 20 && (el.scrollHeight <= el.clientHeight + 1 || getComputedStyle(el).overflowY === 'auto')), `${height}: the first words can be read`)
      assert.deepEqual(errors, [])
      await close()
    }
  } finally { await app.close() }
})
