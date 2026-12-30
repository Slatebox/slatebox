// The published player's bar and the "Made with Slatebox" mark never share space (2026-12-29: under a long title the bar ran
// beneath the mark, and "Create your own" and the last button could not be seen or pressed whole). The real player in Chromium, at
// widths from 320 to 1920: the title gives way first, every button stays whole and is what a press on it meets.
// PLAYER_BAR_SHOTS=<folder>: pictures. Run: node --import ./scripts/one-engine.mjs --test scripts/player-bar-mark.test.mjs
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { missing, openTimedPage, rowOf } from './lib/timed-page.mjs'
import { browserSkip } from './lib/test-skips.mjs'
import { MARK_GAP, NAME_LEAST, placesOf } from '../web/app/imports/ui/components/presentations/barAndMark.mjs'

const UI = fileURLToPath(new URL('../web/app/imports/ui', import.meta.url)), SHOTS = process.env.PLAYER_BAR_SHOTS
const LONG = 'How a spacecraft borrows speed from the Earth, step by step, from the first burn to the last look back at home'
const WIDTHS = [320, 360, 390, 480, 599, 600, 700, 768, 844, 899, 900, 960, 1000, 1080, 1180, 1280, 1366, 1440, 1600, 1920]
const ENTRY = `
import React from 'react'
import { createRoot } from 'react-dom/client'
import '${UI}/common/main.css'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import { BrowserRouter } from '${UI}/router.browser.js'
import PresentPublishedSlate from '${UI}/components/PresentPublishedSlate.jsx'
import { LibraryPlayEnd } from '${UI}/components/library/LibraryNext.jsx'
import { playableDeck } from '${UI}/components/presentations/presentationBake.mjs'
let root = null
window.Meteor.callAsync = async (name) => (/madeWith/.test(name) ? { enabled: true } : null)
window.play = ({ row, library = false, styled = null }) => {
  const deck = playableDeck({ viewpoints: row.viewpoints, slateJSON: row.slateJSON })
  const answer = { presentation: { ...row, deck: styled ? { ...deck, style: { id: styled } } : deck } }
  const item = { id: 'i1', slug: 'flyby', kind: 'presentation', title: row.name }
  root?.unmount(); root = createRoot(document.getElementById('page'))
  root.render(React.createElement(ThemeProvider, { theme: createTheme({ palette: { mode: 'dark' } }) }, React.createElement(BrowserRouter, null,
    React.createElement(PresentPublishedSlate, { slateShareId: 'share', load: async () => answer, ...(library && { copyTo: '/library/flyby?copy=1', ending: ({ replay }) => React.createElement(LibraryPlayEnd, { item, onReplay: replay }) }) }))))
}
window.isReady = true
`
const skip = browserSkip(missing), slow = { skip, timeout: 240000 }
let site = null
before(async () => { if (!skip) site = await openTimedPage({ entry: ENTRY, paths: { '/imports/*': [join(UI, '../*')], 'meteor/tracker': ['./tracker.mjs'] } }) }, { timeout: 120000 })
after(async () => { await site?.close() })

const drawn = (tab) => tab.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 60))) }))
/** What is wrong at this size: '' where nothing is. */
const wrong = (tab, gap) => tab.evaluate((air) => {
  const mark = document.querySelector('[data-made-with-chip]'), bar = document.querySelector('.sb-presentation-controls, .footer-slide'), said = []
  if (!mark) return 'no mark'
  if (!bar) return 'no bar'
  const at = (el) => el.getBoundingClientRect(), m = at(mark), b = at(bar), w = innerWidth, h = innerHeight
  const apart = m.left >= b.right + air || m.bottom <= b.top - air || m.right <= b.left - air
  if (!apart) said.push(`the bar ${Math.round(b.left)}-${Math.round(b.right)} and the mark ${Math.round(m.left)}-${Math.round(m.right)} share space`)
  for (const [what, box] of [['bar', b], ['mark', m]]) if (box.left < -0.5 || box.right > w + 0.5 || box.bottom > h + 2.5 || box.top < 0) said.push(`the ${what} leaves the screen`)
  if (Math.abs((b.left + b.right) / 2 - w / 2) > 1) said.push('the bar is off the middle')
  for (const el of [...bar.querySelectorAll('button, a'), ...mark.querySelectorAll('a, button')]) {
    if (el.closest('[role=dialog]')) continue
    const box = at(el)
    if (!(box.width > 0)) continue
    if (el.closest('.sb-presentation-controls') && (box.left < b.left - 0.5 || box.right > b.right + 0.5)) said.push(`${el.textContent || el.ariaLabel} leaves the bar`)
    for (const x of [box.left + 3, (box.left + box.right) / 2, box.right - 3]) { const met = document.elementFromPoint(x, (box.top + box.bottom) / 2); if (!met || !(el === met || el.contains(met) || met.contains(el) && met.closest('a, button') === el)) { said.push(`${el.textContent || el.ariaLabel} is under something at ${Math.round(x)}`); break } }
  }
  return said.join('; ')
}, gap)
const last = async (tab, n) => { for (let i = 0; i < n; i += 1) { await tab.keyboard.press('ArrowRight'); await drawn(tab) } await tab.waitForFunction((k) => document.querySelector('.sb-presentation-steps')?.textContent === `${k} / ${k}`, n) }

const KINDS = {
  plain: { row: { name: LONG } },
  short: { row: { name: 'The lamp' } },
  library: { row: { name: LONG }, library: true },
  styled: { row: { name: LONG }, library: true, styled: 'neon' },
  embed: { row: { name: LONG, isEmbedded: true } },
}
for (const [kind, { row, ...how }] of Object.entries(KINDS)) test(`${kind}: at every width the bar and the mark stand apart, and every button is whole`, slow, async () => {
  const tab = await site.page()
  await tab.evaluate((given) => window.play(given), { row: { ...rowOf({ timetable: false }), ...row }, ...how })
  await tab.waitForSelector('.sb-presentation-controls .sb-presentation-play'); await tab.waitForSelector('[data-made-with-chip]')
  const steps = rowOf().viewpoints.length - 1, faults = []
  for (const at of ['first', 'last']) {
    if (at === 'last') await last(tab, steps)
    for (const width of WIDTHS) {
      await tab.setViewportSize({ width, height: width === 844 ? 390 : width < 600 ? 844 : 810 }); await drawn(tab)
      // (on a phone the mark comes at the third step)
      if (width < 600 && at === 'first' && !await tab.locator('[data-made-with-chip]').count()) continue
      const said = await wrong(tab, MARK_GAP - 1)
      if (said) faults.push(`${at} ${width}: ${said}`)
      if (SHOTS && at === 'last' && [390, 844, 1000, 1440].includes(width)) await tab.screenshot({ path: join(SHOTS, `${kind}-${width}.png`) })
    }
  }
  assert.deepEqual(faults, [])
  await tab.context().close()
})

test('a title that is cut ends in dots, and is there in full for a pointer and for a screen reader; one that fits is not cut', slow, async () => {
  for (const [name, cut] of [[LONG, true], ['The lamp', false]]) {
    const tab = await site.page()
    await tab.evaluate((given) => window.play(given), { row: { ...rowOf({ timetable: false }), name } })
    await tab.waitForSelector('.sb-presentation-name'); await tab.waitForSelector('[data-made-with-chip]'); await drawn(tab)
    const seen = await tab.evaluate(() => { const box = document.querySelector('.sb-presentation-name'), words = box.firstElementChild, style = getComputedStyle(words); return { title: box.title, said: words.textContent, dots: style.textOverflow, cut: words.scrollWidth > words.clientWidth, wide: words.clientWidth } })
    assert.equal(seen.title, name); assert.equal(seen.said, name); assert.equal(seen.dots, 'ellipsis'); assert.equal(seen.cut, cut)
    if (cut) assert.ok(seen.wide >= NAME_LEAST, `${seen.wide}`)
    await tab.context().close()
  }
})

test('the mark does not jump as Play is pressed', slow, async () => {
  const tab = await site.page()
  await tab.evaluate((given) => window.play(given), { row: { ...rowOf({ timetable: false }), name: LONG } })
  await tab.waitForSelector('.sb-presentation-controls .sb-presentation-play'); await tab.waitForSelector('[data-made-with-chip]')
  await tab.keyboard.press('ArrowRight')
  const top = async () => { await drawn(tab); return tab.evaluate(() => Math.round(document.querySelector('[data-made-with-chip]').getBoundingClientRect().top)) }
  let both = 0
  for (let width = 900; width <= 1300; width += 20) {
    await tab.setViewportSize({ width, height: 810 })
    const was = await top(), over = was < 740
    await tab.click('.sb-presentation-play'); const now = await top(); await tab.click('.sb-presentation-play')
    // (over the bar it stays; in its corner it is where it was)
    assert.equal(now, was, String(width)); both |= over ? 1 : 2
  }
  assert.equal(both, 3, 'widths where it is over the bar and widths where it is beside it')
  await tab.context().close()
})

test('the end\'s sheet over the bar is not under the mark either', slow, async () => {
  const tab = await site.page()
  await tab.evaluate((given) => window.play(given), { row: { ...rowOf({ timetable: false }), name: LONG }, library: true })
  await tab.waitForSelector('.sb-presentation-controls .sb-presentation-play'); await tab.waitForSelector('[data-made-with-chip]')
  await last(tab, rowOf().viewpoints.length - 1)
  await tab.click('[data-library-play-end-open]'); await tab.waitForSelector('[data-library-play-end]')
  for (const width of WIDTHS) {
    await tab.setViewportSize({ width, height: 810 }); await drawn(tab)
    const lies = await tab.evaluate(() => { const mark = document.querySelector('[data-made-with-chip]'), m = mark.getBoundingClientRect(), s = document.querySelector('[data-library-play-end]').getBoundingClientRect(); return getComputedStyle(mark).visibility !== 'hidden' && m.left < s.right && m.right > s.left && m.top < s.bottom && m.bottom > s.top })
    assert.equal(lies, false, String(width))
  }
  await tab.keyboard.press('Escape'); await drawn(tab)
  assert.equal(await tab.evaluate(() => getComputedStyle(document.querySelector('[data-made-with-chip]')).visibility), 'visible', 'closed, it is back')
  await tab.context().close()
})

test('one that plays by itself: its Restart and the mark stand apart', slow, async () => {
  const tab = await site.page(), row = rowOf({ timetable: false })
  await tab.evaluate((given) => window.play(given), { row: { ...row, isEmbedded: true, autoplayOnPublish: true, viewpoints: row.viewpoints.slice(0, 5).filter(({ lift }) => !lift).map((step, i, all) => ({ ...step, duration: i < all.length - 1 ? 600 : 60000 })) } })
  await tab.waitForSelector('[data-made-with-chip]'); await tab.waitForSelector('.footer-slide', { timeout: 20000 })
  for (const width of [320, 390, 480, 600, 1000]) { await tab.setViewportSize({ width, height: 500 }); await tab.mouse.move(width / 2, 200 + (width % 7)); await new Promise((done) => { setTimeout(done, 450) }); assert.equal(await wrong(tab, MARK_GAP - 1), '', String(width)) }
  await tab.context().close()
})

test('where they go: beside each other with the title shortened as far as it goes, else the mark over the bar', () => {
  const bar = { tools: 420, name: 1100, high: 68 }, mark = { width: 236, edge: 12 }
  const wide = placesOf({ width: 1440, bar, mark })
  assert.deepEqual(wide, { most: 1440 - 2 * (236 + 12 + MARK_GAP), over: false })
  assert.deepEqual(placesOf({ width: 1000, bar, mark }), { most: null, over: true })
  // a short title needs only its own width; a bar without one only its buttons'
  const tight = 420 + 80 + 2 * (236 + 12 + MARK_GAP)
  assert.equal(placesOf({ width: tight, bar: { ...bar, name: 80 }, mark }).over, false)
  assert.equal(placesOf({ width: tight - 1, bar: { ...bar, name: 80 }, mark }).over, true)
  assert.equal(placesOf({ width: tight - 80, bar: { ...bar, name: 0 }, mark }).over, false)
})
