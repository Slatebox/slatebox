// What was said last in Ask Slatebox, what there is to answer and the message box, laid out in Chromium in the sizes where one of
// them was cut or left the screen: a phone held sideways, a phone 320 wide, a low window, dark (2026-12-27).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { browserSkip } from './lib/test-skips.mjs'
import { inSight, missing, phonePage } from './lib/phone-page.mjs'
import { fitName } from '../web/app/imports/ui/common/fitName.mjs'

const SHOTS = process.env.PHONE_SHOTS || ''
const SEND = 'form button[data-ask-send]'
const drawn = async (work) => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
  const app = await phonePage('talk.jsx')
  try {
    await work(async (name, options, look) => {
      const { page, errors, close } = await app.open(options)
      await page.locator('[data-conversation]').waitFor()
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(200)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/in-sight-${name.replace(/\W+/g, '-')}.png` })
      await look(page)
      assert.deepEqual(errors, [])
      await close()
    })
  } finally { await app.close() }
}
const box = (page, selector) => page.locator(selector).first().evaluate((el) => { const { left, right, top, bottom } = el.getBoundingClientRect(); return { left, right, top, bottom } })

test('a question, its answers and the message box are in sight together on a phone held sideways and on one 320 wide', { skip: browserSkip(missing), timeout: 90000 }, () => drawn(async (see) => {
  for (const [width, height] of [[844, 390], [320, 640], [390, 844], [390, 664]]) await see(`question ${width}`, { width, height, world: { last: 'question' } }, async (page) => {
    const at = `${width}x${height}`, talk = await box(page, '[data-conversation-history]'), said = await box(page, '[data-chat-turn="slatebox"] > div')
    assert.ok(said.top >= talk.top - 1 && said.bottom <= talk.bottom, `${at}: the question (${JSON.stringify([said, talk])})`)
    const answers = await page.locator('[data-answers] button').evaluateAll((all) => all.map((el) => { const r = el.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom] }))
    for (const [left, right, top, bottom] of answers) assert.ok(left >= 0 && right <= width && top >= talk.top - 1 && bottom <= talk.bottom + 1, `${at}: an answer at ${[left, right, top, bottom]} in ${JSON.stringify(talk)}`)
    assert.ok(await inSight(page, '[data-start-talk-hold]'), `${at}: Not yet`)
    assert.ok((await box(page, '[data-message-box]')).bottom <= height, `${at}: the message box`)
  })
}))

test('Keep, Discard and Undo are one row beside each other, under what was said', { skip: browserSkip(missing), timeout: 90000 }, () => drawn(async (see) => {
  for (const [width, height] of [[1440, 900], [390, 844], [320, 640], [844, 390]]) await see(`preview ${width}`, { width, height, touch: width < 1000, world: { last: 'preview' } }, async (page) => {
    const at = `${width}x${height}`, tops = await page.locator('[data-keep-row] button').evaluateAll((all) => all.map((el) => Math.round((el.getBoundingClientRect().top + el.getBoundingClientRect().bottom) / 2)))
    assert.equal(tops.length, 3)
    assert.ok(Math.max(...tops) - Math.min(...tops) <= 1, `${at}: one row (${tops})`)
    assert.ok(await inSight(page, '[data-undo-change]'), `${at}: Undo is not cut`)
    const talk = await box(page, '[data-conversation-history]'), said = await box(page, '[data-preview-card]'), row = await box(page, '[data-keep-row]')
    assert.ok(Math.min(said.bottom, row.top) - Math.max(said.top, talk.top) >= 36, `${at}: the first lines of what was said`)
    // pressed with a key, the button goes with what it did: the message box has the focus then
    await page.locator('[data-undo-change]').focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Message Slatebox', at)
  })
}))

test('Newest stands over Keep and Discard and hides neither', { skip: browserSkip(missing), timeout: 60000 }, () => drawn(async (see) => {
  for (const [width, height] of [[1440, 500], [390, 844], [320, 640]]) await see(`newest ${width}`, { width, height, world: { last: 'preview' } }, async (page) => {
    await page.evaluate(() => { for (let n = 0; n < 4; n += 1) window.sayMore() })
    await page.waitForTimeout(300)
    await page.locator('[data-conversation-history]').hover()
    await page.mouse.wheel(0, -900)
    await page.waitForTimeout(300)
    await page.evaluate(() => window.sayMore())
    const newest = page.locator('[data-conversation-newest]')
    await newest.waitFor({ timeout: 5000 })
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/in-sight-newest-${width}-up.png` })
    assert.ok((await box(page, '[data-conversation-newest]')).bottom <= (await box(page, '[data-keep-row]')).top, `${width}: over the row`)
    // (a scroll bar stands in the talk now, and takes room of its own beside the canvas)
    const middles = await page.locator('[data-keep-row] button').evaluateAll((all) => all.map((el) => Math.round((el.getBoundingClientRect().top + el.getBoundingClientRect().bottom) / 2)))
    assert.ok(Math.max(...middles) - Math.min(...middles) <= 1, `${width}: one row (${middles})`)
  })
}))

test('a long file name is cut in its middle with no gap after the dots', () => {
  const wide = (text) => [...text].length * 10
  assert.equal(fitName('photo.png', 40, wide), 'photo.png', 'short names stay whole')
  assert.equal(fitName('service-list-for-the-winter-quarter-newsletter.pdf', 200, wide), 'service-lis…tter.pdf')
  assert.equal(fitName('service list for the winter.pdf', 170, wide), 'service…nter.pdf', 'no space before the dots')
  assert.equal(fitName('service-list-for-the-winter.pdf', 20, wide), 's…nter.pdf', 'however little room there is')
  assert.equal(fitName('service-list-for-the-winter.pdf', 0, wide), 'service-list-for-the-winter.pdf', 'not laid out yet')
})

test('a long file name fits its chip and shows its ending', { skip: browserSkip(missing), timeout: 60000 }, () => drawn(async (see) => {
  const file = 'service-list-for-the-winter-quarter-newsletter.pdf'
  for (const width of [320, 1440]) await see(`file ${width}`, { width, height: 844, touch: width < 1000, world: { last: 'none', file } }, async (page) => {
    const name = page.locator(`[title="${file}"]`)
    assert.match(await name.innerText(), /^service-.*…tter\.pdf$/)
    const [all, room] = await name.evaluate((el) => { const range = document.createRange(); range.selectNodeContents(el); return [range.getBoundingClientRect().width, el.getBoundingClientRect().width] })
    assert.ok(all <= room + .5 && all > room - 12, `${width}: ${all} px of letters in ${room}`)
    assert.ok(await inSight(page, `[aria-label="Remove ${file}"]`), `${width}: its ×`)
  })
}))

test('held sideways, a file or too many words leave the message box, Send and what is said under it in sight', { skip: browserSkip(missing), timeout: 60000 }, () => drawn(async (see) => {
  await see('file sideways', { width: 844, height: 390, world: { last: 'question', file: 'plan.pdf' } }, async (page) => {
    assert.ok(await inSight(page, SEND), 'Send')
    assert.ok(await inSight(page, '[aria-label="Remove plan.pdf"]'), 'its ×')
  })
  await see('long sideways', { width: 844, height: 390, world: { last: 'long' } }, async (page) => {
    const line = await box(page, '[data-too-long]'), panel = await box(page, 'aside')
    assert.ok(line.bottom <= panel.bottom, `how many characters are too many (${line.bottom} of ${panel.bottom})`)
    assert.ok((await box(page, SEND)).bottom <= panel.bottom, 'Send')
  })
}))

test('what went wrong can be read in the dark, wherever in Ask Slatebox it is said', { skip: browserSkip(missing), timeout: 60000 }, () => drawn(async (see) => {
  for (const dark of [true, false]) for (const [last, all] of [['refused', ['[data-composer-said]', '[data-card-error]']], ['long', ['[data-too-long]']]]) await see(`red ${last} ${dark ? 'dark' : 'light'}`, { width: 390, height: 844, world: { last, dark } }, async (page) => {
    for (const selector of all) {
      const ratio = await page.locator(selector).first().evaluate((el) => {
        const rgb = (css) => { const [r, g, b, a = 1] = css.match(/[\d.]+/g).map(Number); return [r, g, b, a] }
        let under = [0, 0, 0]
        const layers = []
        for (let one = el; one; one = one.parentElement) layers.unshift(getComputedStyle(one).backgroundColor)
        for (const css of layers) { const [r, g, b, a] = rgb(css); under = under.map((c, i) => [r, g, b][i] * a + c * (1 - a)) }
        const light = (c) => { const [r, g, b] = c.map((v) => { const s = v / 255; return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4 }); return .2126 * r + .7152 * g + .0722 * b }
        const [a, b] = [light(rgb(getComputedStyle(el).color)), light(under)].sort((x, y) => y - x)
        return (a + .05) / (b + .05)
      })
      assert.ok(ratio >= 4.5, `${selector}, ${dark ? 'dark' : 'light'}: ${ratio.toFixed(2)} to 1`)
    }
    assert.ok((await box(page, SEND)).bottom <= 844, 'Send')
  })
}))
