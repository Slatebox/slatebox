// A course's board opened as a fresh guest and answered by keyboard alone, as a person does: for the browser tests.
import { expect } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
export const CHIP = '[data-check-key-chip], [data-round2-key-chip]', PLACE = '[data-check-key-lane], [data-round2-key-target], [data-round2-key-slider]'

/** Why a key did nothing, as it stands on the page → faults: hidden from sight as the row's other words are, cut, or covered. */
export const reasonFaults = (page) => page.evaluate(() => {
  const line = document.querySelector('[data-check-keys-said], [data-round2-keys-said]'), out = []
  if (!line?.textContent.trim()) return ['no reason is given']
  const { position, clip, visibility } = getComputedStyle(line), b = line.getBoundingClientRect()
  if (position === 'absolute' || clip !== 'auto' || visibility !== 'visible' || b.height < 14 || b.width < 60) out.push(`the reason is hidden (${position}, ${Math.round(b.width)} by ${Math.round(b.height)})`)
  if (b.top < 0 || b.bottom > innerHeight || b.left < 0 || b.right > innerWidth) out.push('the reason runs out of the window')
  const words = document.createRange(); words.selectNodeContents(line)
  const w = words.getBoundingClientRect(), top = document.elementFromPoint((w.left + w.right) / 2, (w.top + w.bottom) / 2)
  if (!out.length && !line.contains(top)) out.push('the reason is covered')
  return out
})

/** The button the reason tells the learner to choose has to be there, by that very name → faults. */
export const namedButton = (page) => page.evaluate(() => {
  const said = document.querySelector('[data-check-keys-said], [data-round2-keys-said]')?.textContent || '', word = /Choose (.+) to answer again/.exec(said)?.[1]
  return !word || [...document.querySelectorAll('[data-check-bar] button, [data-learn-next]')].some((el) => el.textContent.trim() === word) ? [] : [`the reason names "${word}", and there is no such button`]
})

export const inFocus = (page, selector) => page.evaluate((s) => Boolean(document.activeElement?.matches(s)), selector)
/** Tab, as often as it takes, to what `selector` names. */
export async function tabTo(page, selector) {
  for (let i = 0; i < 80; i++) { if (await inFocus(page, selector)) return; await page.keyboard.press('Tab') }
  throw new Error(`Tab never reaches ${selector}`)
}
/** `larger`: the words of the page at 130 %, as a phone set to larger text draws them. */
export async function open(browser, { width, height, larger = false }, { slug, step }) {
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 3, isMobile: larger })).newPage()
  if (larger) {
    await (await page.context().newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: 21, fixed: 17 } })
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.setProperty('text-size-adjust', '130%') }))
  }
  await page.goto(`${ORIGIN}/library/${slug}/play?step=${encodeURIComponent(step)}&probe=1`)
  await page.waitForSelector('[data-learn-controls]', { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 3000 }).catch(() => {})
  await expect(page.locator(CHIP).first()).toBeAttached({ timeout: 45000 })
  await page.waitForTimeout(1500)
  return page
}
export const status = '[data-check-status]', NEXT = '[data-check-next]:not([disabled])', SUBMIT = '[data-learn-next][data-learn-way="submit"]'
// answered: the server has it (the strip says how it went in words of its own, or nothing: a poll's place says it)
export const sent = (page) => page.evaluate(() => document.querySelector('[data-check-bar]')?.dataset.checkState === 'submitted' || /· Answered/.test(document.querySelector('[data-check-status]')?.textContent || ''))
export const words = (page) => page.locator(status).textContent()
/** What the strip says of the answer. */
export const said = '[data-check-said]'
/**
 * The board on the page answered by keyboard: each chip picked up, moved on by the arrows, put down (unless the answer is
 * graded before the last one); the next question of the same board the same way; then Submit or Check. further: so many columns
 * more for the first chip. → whether it was graded and the reason for a key that does nothing was looked at.
 */
export async function answer(page, { look = null, further = 0 } = {}) {
  await tabTo(page, CHIP)
  const strip = await page.locator(status).count()
  // a check of several questions: the one shown (it turns to the next by itself once each chip has its place)
  const asks = () => page.locator('[data-check-bar]').getAttribute('data-check-bar')
  for (let first = true; ; first = false) {
    const asked = strip ? await asks() : null
    const ids = await page.locator(CHIP).evaluateAll((all) => all.map((el) => el.dataset.checkKeyChip ?? el.dataset.round2KeyChip))
    if (first) await look?.('waiting')
    for (const [i, id] of ids.entries()) {
      if (i && strip && (await sent(page) || await asks() !== asked)) break
      const chip = `[data-check-key-chip="${id}"], [data-round2-key-chip="${id}"]`
      await tabTo(page, CHIP)
      for (let step = 0; step < ids.length && !(await inFocus(page, chip)); step++) await page.keyboard.press('ArrowRight')
      await page.keyboard.press('Enter')
      await expect.poll(() => inFocus(page, PLACE), { message: `${id} is picked up` }).toBe(true)
      if (first && !i) await look?.('picked up')
      const places = await page.locator(PLACE).count()
      const steps = places > 1 ? 1 + i % (places - 1) : 1
      for (let step = 0; step < steps + (i || !first ? 0 : further); step++) await page.keyboard.press('ArrowRight')
      // one press, as a person makes it: the chip is down and the focus back in the row of chips
      await page.keyboard.press('Enter')
      await expect.poll(() => inFocus(page, CHIP), { message: `one Enter puts ${id} down`, timeout: 2000 }).toBe(true)
      await page.waitForTimeout(700)
      if (first && !i) await look?.('put down')
    }
    if (!strip) break
    if (await asks() === asked) {
      if (!(await page.locator(NEXT).count())) break
      await expect.poll(asks, { message: 'the check turns to its next question by itself', timeout: 4000 }).not.toBe(asked)
    }
    await page.waitForTimeout(1200)
  }
  if (!strip) return false
  // the one button at the lower right: Submit (Check in practice) once the answer is whole
  if (!await sent(page)) { await tabTo(page, SUBMIT); await page.keyboard.press('Enter') }
  await expect.poll(() => sent(page), { message: 'graded', timeout: 20000 }).toBe(true)
  if (!look) return false
  // graded: Enter on a chip says why it does nothing (or, not quite right, picks it up to answer again)
  await tabTo(page, CHIP)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(700)
  const refused = await inFocus(page, CHIP)
  if (refused) await look('after the grade', await reasonFaults(page), await namedButton(page))
  else await look('after the grade')
  return refused
}
