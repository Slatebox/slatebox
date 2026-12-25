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
        // the talk is as tall as what is said in it, until the panel is at its full height
        const history = await page.locator('[data-conversation-history]').evaluate((el) => ({ hidden: el.scrollHeight - el.clientHeight, room: parseFloat(getComputedStyle(el.closest('aside')).maxHeight) }))
        if (size.width < 1000) assert.ok(history.hidden <= 1 || panel.height >= history.room - 1, `${at}: ${history.hidden} px of the talk hidden in a panel of ${panel.height}, which may be ${history.room}`)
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
