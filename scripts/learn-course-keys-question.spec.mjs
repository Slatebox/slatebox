// Answering a course's boards by keyboard: the question stays in sight, whole, while the row of answers is open (the
// panel on a board without a check strip: "How sure are you?", polls, rankings; and the check strip's own row), at 1440,
// at 390, at 1440 zoomed to 200% (a window of 720 by 450) and at
// 320 by 640 (a small phone, or 400%). The shortest and the longest question of every kind of
// board our own courses ask. Where the slate would draw it under 14 px, the row says it itself, as large as that. Also: what has the focus is in sight, and the stop moves once, not at every press.
// Against a local app or TEST as a fresh guest (the library courses are seeded there):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test learn-course-keys-question.spec.mjs
// PICTURES names a folder for a picture of each.
import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import 'slateboxjs/workshops/behaviour'
import { eraPalette } from '../web/app/imports/api/common/learn/course-play.mjs'
import { keyAnswerable } from '../web/app/imports/api/common/learn/key-focus.mjs'
import { seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Guest probes: a local app or test only.')
test.setTimeout(900000)
const PICTURES = process.env.PICTURES, AT_ONCE = 4
const CHIP = '[data-check-key-chip], [data-round2-key-chip]', PLACE = '[data-check-key-lane], [data-round2-key-target], [data-round2-key-slider]'

// every board with a question of its own that the keyboard answers: its kind, and how long its question is
const stops = seededLibraryCourses('test').flatMap((entry) => {
  const { tour, slates } = compiledCourse(entry), slatesNotes = slates.flatMap((slate) => slate.nodes || slate.json?.nodes || [])
  const boards = slates.flatMap((slate) => slate.boards || [])
  return tour.steps.map((step) => {
    const board = boards.find(({ id }) => id === (step.gate?.component ?? step.boards?.[0]))
    if (!board || !keyAnswerable(board.model) || !eraPalette(entry.script, step)) return null
    const asked = slatesNotes.find((note) => note.id === board.id.replace(/__board$/, '__prompt'))?.text ?? ''
    const graded = (board.model.behaviour?.rules || []).some(({ kind }) => kind === 'answer')
    return { slug: entry.slug, step: step.id, note: board.id.replace(/__board$/, '__prompt'), several: (board.model.quiz?.questions?.length || 0) > 1, asked: String(asked), kind: `${graded ? 'strip' : 'panel'} ${board.model.kind || (board.model.quiz ? 'columns' : 'board')}`, long: String(asked).length }
  }).filter(Boolean)
})
const chosen = [...new Set(stops.map(({ kind }) => kind))].flatMap((kind) => {
  const list = stops.filter((one) => one.kind === kind).toSorted((a, b) => a.long - b.long)
  return list.length > 1 ? [list[0], list.at(-1)] : list
})

const inFocus = (page, selector) => page.evaluate((s) => Boolean(document.activeElement?.matches(s)), selector)
async function tabTo(page, selector) {
  for (let i = 0; i < 80; i++) { if (await inFocus(page, selector)) return; await page.keyboard.press('Tab') }
  throw new Error(`Tab never reaches ${selector}`)
}

/** Where the question, the open row, the player's buttons and the focus are on screen. */
const looked = (page, step) => page.evaluate((id) => {
  const box = (el) => { const r = el?.getBoundingClientRect(); return r && { left: r.left, right: r.right, top: r.top, bottom: r.bottom } }
  const row = document.querySelector('[data-check-keys], [data-round2-keys]'), over = row?.closest('[data-board-keys], [data-check-bar]')
  const words = document.querySelector(`g[data-node-id="${id}"] text`), q = box(words), covers = []
  // line by line, over the letters themselves: a line's box is taller than they are
  const size = words ? Number.parseFloat(getComputedStyle(words.querySelector('tspan') || words).fontSize) * (words.getScreenCTM()?.a || 1) : 0
  const spans = words ? [...words.querySelectorAll('tspan')].filter((line) => line.textContent.trim()) : []
  for (const line of words ? (spans.length ? spans : [words]).map(box) : []) for (let i = 0; i <= 16; i++) for (const up of [-0.35, 0, 0.35]) {
    const at = document.elementsFromPoint(line.left + 1 + ((line.right - line.left - 2) * i) / 16, (line.top + line.bottom) / 2 + up * size)[0]
    const what = at && !at.closest('[data-course-stage]') ? at.closest('[data-board-keys],[data-check-bar],[data-learn-bar],[data-course-bar]') || at : null
    if (what) covers.push(what.getAttribute('aria-label') || what.textContent.trim().slice(0, 40))
  }
  const own = over?.querySelector('[data-keys-question]'), o = own?.getClientRects().length ? { ...box(own), px: Number.parseFloat(getComputedStyle(own).fontSize), text: own.textContent } : null
  const card = document.querySelector('[data-course-guest-ask]'), foot = document.querySelector('[data-learn-controls]')
  const f = document.activeElement, held = f?.closest('[data-check-keys], [data-round2-keys]')
  return { q, said: words?.textContent, px: size, over: box(over), row: box(held), focus: box(f), own: o, card: box(card), foot: box(foot), covers: [...new Set(covers)], open: Boolean(held), view: { w: innerWidth, h: innerHeight } }
}, step)

for (const [size, width, height] of [['1440', 1440, 900], ['390', 390, 844], ['1440 at 200%', 720, 450], ['320', 320, 640]]) {
  test(`${size}: the question can be read whole while its answers are chosen by keyboard`, async ({ browser }) => {
    expect(chosen.some(({ kind }) => kind.startsWith('panel')), 'boards without a strip are asked too').toBe(true)
    console.log(chosen.map((one) => `${one.kind}: ${one.slug} ${one.step} (${one.long} letters)`).join('\n'))
    const wrong = [], waiting = [...chosen]
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let one = waiting.shift(); one; one = waiting.shift()) {
        const name = `${size} ${one.slug} ${one.step} (${one.kind})`, page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 })).newPage()
        const shot = async (when) => { if (PICTURES) await page.screenshot({ path: `${PICTURES}/question-${`${name} ${when}`.replace(/\W+/g, '-')}.png` }).catch(() => {}) }
        const look = async (when) => {
          await page.waitForTimeout(900)
          const now = await looked(page, one.note), bad = (what) => wrong.push(`${name}, ${when}: ${what}`)
          await shot(when)
          if (!now.q) { bad('no question is drawn'); return now }
          console.log(`${name}, ${when}: letters ${now.px.toFixed(1)} px, question ${Math.round(now.q.top)} to ${Math.round(now.q.bottom)}, ${when === 'before' ? '' : `row to ${Math.round(now.over.bottom)}`}`)
          // the guest's card: offered as a check comes up, never with the open row, never over Back and Next or the question
          if (when === 'before' && one.step.startsWith('c-check-') && !now.card) bad('a guest is not offered to save the progress')
          if (when !== 'before' && now.card) bad('the guest\'s card shares the window with the open row')
          for (const [what, at] of [['Back and Next', now.foot], ['the question', now.q]]) if (now.card && at && now.card.top < at.bottom && at.top < now.card.bottom && now.card.left < at.right && at.left < now.card.right) bad(`the guest's card lies over ${what}`)
          // said by the row itself: large enough, whole in the window (then the small one on the slate is the board's picture only)
          if (when !== 'before' && now.px < 14 && !now.own) bad(`the question is ${now.px.toFixed(1)} px on the slate and the row does not say it`)
          if (now.own) {
            if (now.own.px < 14) bad(`the row says the question at ${now.own.px} px`)
            if (now.own.top < 0 || now.own.left < 0 || now.own.right > now.view.w || now.own.bottom > Math.min(now.over.bottom, now.view.h) + 0.5) bad('the row\'s question runs out of sight')
            if (!one.several && now.own.text.replace(/\s/g, '') !== one.asked.replace(/\s/g, '')) bad(`the row asks something else: ${now.own.text}`)
          } else if (now.covers.length) bad(`the question lies under ${now.covers.join(', ')}`)
          if (!now.own && when !== 'before' && (now.q.top < 0 || now.q.left < 0 || now.q.right > now.view.w || now.q.bottom > now.view.h)) bad('the question runs out of the window')
          if (when === 'before') return now
          if (!now.open) bad('the row is not open')
          else if (now.focus.top < now.row.top || now.focus.bottom > now.row.bottom || now.focus.left < 0 || now.focus.right > now.view.w || now.focus.bottom > now.view.h) bad('what has the focus is out of sight')
          return now
        }
        try {
          await page.goto(`${ORIGIN}/library/${one.slug}/play?step=${encodeURIComponent(one.step)}&probe=1`)
          await page.waitForSelector('[data-learn-controls]', { timeout: 90000 })
          await page.locator('[data-cookie-notice] button').first().click({ timeout: 3000 }).catch(() => {})
          await expect(page.locator(CHIP).first()).toBeAttached({ timeout: 45000 })
          await page.waitForTimeout(1500)
          await look('before')
          await tabTo(page, CHIP)
          const opened = await look('open')
          await page.keyboard.press('Enter')
          await expect.poll(() => inFocus(page, PLACE), { message: 'picked up' }).toBe(true)
          const held = await look('picked up')
          await page.keyboard.press('ArrowRight')
          const moved = await look('moved on')
          if (held.q && moved.q && Math.abs(held.q.top - moved.q.top) > 1) wrong.push(`${name}: the stop moves at an arrow key`)
          await page.keyboard.press('Enter')
          await look('put down')
          // every chip of the question put down: a check of several turns to its next question by itself, and the focus goes along
          if (one.several) {
            const asks = () => page.locator('[data-check-bar]').getAttribute('data-check-bar'), first = await asks()
            for (let i = 0; i < 12 && await asks() === first; i++) {
              await page.keyboard.press('ArrowRight')
              for (const key of ['Enter', 'ArrowRight', 'Enter']) await page.keyboard.press(key)
              await page.waitForTimeout(1200)
              if (!await inFocus(page, CHIP)) { wrong.push(`${name}: after chip ${i + 2} the focus is on no chip`); await shot('lost'); break }
            }
            if (await asks() === first) wrong.push(`${name}: the question never turned to the next`)
          }
          if (opened.q && held.q && held.q.top < opened.q.top - 1) wrong.push(`${name}: the stop jumps back up when a chip is picked up`)
        } catch (error) { wrong.push(`${name}: ${String(error.message).split('\n')[0]}`); await shot('stopped') }
        await page.context().close()
      }
    }))
    if (PICTURES) writeFileSync(`${PICTURES}/question-faults-${width}.txt`, wrong.join('\n'))
    expect(wrong).toEqual([])
  })
}
