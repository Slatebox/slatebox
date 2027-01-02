// Every course board answered wrong is answered again by a move, per type (owner rule, memory learn-in-slatebox: "a
// wrong drop shakes, shows a short 'not quite' message, and lets the learner try again right away. Never a locked card
// that needs a 'Try again' button."). course/wrong-retry did boards of columns (learn-course-wrong-retry.spec.mjs);
// here the round 2 boards, with a real pointer, at 1440 and 390, a fresh guest each:
//   timeline   (Incident response, several moments, Check): wrong -> shaken "Not quite. Move the moments, then
//              Check again." said aloud, no Try again, the truth's spots on the line; one moment dragged on -> the
//              truth comes off and the answer is open; all placed -> Check -> full score
//   timeline1  (AI 2010-2026, one moment, Check): wrong -> "Not quite. Drag the marker again."; dragged on, Check -> right
//   tree       (Security awareness, Check): wrong -> "Not quite. Move the cards, then Check again."; one card moved ->
//              open; fixed -> full score. In a check group (Incident response, question 1 of 3, Submit): answered, never
//              graded or given away before the group is whole, and changed by a move
//   flow       (AI 2010-2026, Check): wrong -> "Not quite. Move a piece back to Pieces to swap it, then Check again.";
//              a piece back to Pieces -> the truth's captions come off, open; all placed -> full score
//   estimate   (Incident response, one marker) and range (AI 2010-2026): answered once by design, the truth is the
//              point: "Answered: here's the truth.", said aloud, no Try again, no "try again" in the status; a drag puts
//              the marker back and says an estimate is answered once
// Against a local app or TEST as a fresh guest (the library courses are seeded on test, dev and stage, held on prod):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c playwright.config.mjs learn-course-wrong-retry-all.spec.mjs
// SLATEBOX_PLAY_PATH overrides the page: {slug}, {step} and {uid} (a fresh guest id) are filled in (default
// /library/{slug}/play?step={step}). SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome). The
// answers are read from the compiled course here (the walker plays a learner who knows them), never from the page.
import { expect, test } from '@playwright/test'
import 'slateboxjs/workshops/behaviour'
import { seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Guest probes: a local app or test only.')
const PLAY = process.env.SLATEBOX_PLAY_PATH || '/library/{slug}/play?step={step}'
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' })
test.setTimeout(240000)

const compiled = {}
const courseOf = (slug) => (compiled[slug] ||= compiledCourse(seededLibraryCourses('test').find((e) => e.slug === slug)))
function boardFor(slug, id) {
  const c = courseOf(slug)
  let spec = null
  for (const s of c.slates) for (const b of s.boards || []) if (!spec && (b.stepId === id || b.id === id || b.id.startsWith(id))) spec = b
  const rule = (spec.model.behaviour?.rules || []).find((r) => r.kind === 'answer')
  let key = null
  for (const s of Object.values(c.keys)) if (s[spec.id]) key = s[spec.id][rule.questions[0].keyRef]
  const stop = c.tour.steps.find((s) => s.gate?.component === spec.id) || c.tour.steps.find((s) => s.id === spec.stepId)
  return { spec, m: spec.model, key, stop: stop.id, scope: spec.scope || '' }
}

async function open(page, slug, stop) {
  const path = PLAY.replace('{slug}', slug).replace('{step}', encodeURIComponent(stop)).replace('{uid}', 'gst-' + Math.random().toString(36).slice(2, 10))
  await page.goto(ORIGIN + path + (path.includes('?') ? '&' : '?') + 'probe=1')
  await page.waitForSelector('[data-learn-controls]', { timeout: 90000 })
  await page.waitForTimeout(2000)
  for (let k = 0; k < 6; k++) {
    if (!(await page.evaluate(() => { const b = document.querySelector('[data-learn-skip]'); return Boolean(b && !b.hidden) }))) break
    await page.click('[data-learn-next]', { force: true })
    await page.waitForTimeout(1600)
  }
  await page.waitForSelector('[data-check-bar]', { timeout: 30000 })
  // a guest at the first badge check is asked once whether to sign in; the stop moves up when the card goes
  const guest = page.locator('[data-course-guest-continue]').first()
  if (await guest.count()) await guest.click()
  await page.waitForTimeout(1200)
}

function kit(page, b, narrow) {
  const box = (name) => page.evaluate(([name, scope]) => {
    const vis = (r) => r.width > 0 && r.x > -5 && r.y > 40 && r.x + r.width < innerWidth + 5 && r.y + r.height < innerHeight + 5
    const scoped = scope ? [...document.querySelectorAll(`g[data-node-id="${scope}:${name}"]`)] : []
    for (const g of scoped.length ? scoped : document.querySelectorAll(`g[data-node-id$=":${name}"]`)) {
      const r = g.getBoundingClientRect()
      if (vis(r)) return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }
    }
    return null
  }, [name, b.scope])
  const drag = async (from, to) => {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + (to.x - from.x) * 0.3, from.y + (to.y - from.y) * 0.3, { steps: 8 })
    await page.mouse.move(to.x, to.y, { steps: 26 })
    await page.waitForTimeout(140)
    await page.mouse.up()
    await page.waitForTimeout(1100)
  }
  const place = async (card, lane) => { const c = await box('card-' + card); const col = await box('column-' + lane); expect(c && col, `${card} and ${lane} on screen`).toBeTruthy(); await drag({ x: c.cx, y: c.cy }, { x: col.cx, y: col.y + col.h * 0.55 }) }
  const under = async (card, parent) => { const c = await box('card-' + card); const p = await box('card-' + parent); expect(c && p, `${card} and ${parent} on screen`).toBeTruthy(); await drag({ x: c.cx, y: c.cy }, narrow ? { x: p.cx + 4, y: p.cy + p.h * 0.25 } : { x: p.cx + 10, y: p.y + p.h + 22 }) }
  const axis = b.m.axis
  const frac = (v) => (axis.scale === 'log' ? (Math.log10(v) - Math.log10(axis.min)) / (Math.log10(axis.max) - Math.log10(axis.min)) : (v - axis.min) / (axis.max - axis.min))
  let line = null
  const onLine = async (name, value) => {
    const chip = await box(name)
    expect(chip, `${name} on screen`).toBeTruthy()
    line ||= await page.evaluate((y) => {
      let best = null
      for (const el of document.querySelectorAll('[data-board-layer="axis-line"]')) {
        const r = el.getBoundingClientRect()
        if (!(r.width > 100 && r.x > -5 && r.x + r.width < innerWidth + 5 && r.y > 40 && r.y < innerHeight)) continue
        const d = Math.abs(r.y - y)
        if (!best || d < best.d) best = { x: r.x, w: r.width, y: r.y + r.height / 2, d }
      }
      return best
    }, chip.y - 120)
    await drag({ x: chip.cx, y: chip.cy }, { x: line.x + frac(value) * line.w, y: line.y - 34 })
  }
  // (the one button at the lower right, once the answer is whole)
  const submit = async () => { await expect(page.locator('[data-learn-next]')).toHaveAttribute('data-learn-way', 'submit'); await page.click('[data-learn-next]'); await page.waitForTimeout(2200) }
  const truth = () => page.evaluate((captions) => document.querySelectorAll('[data-board-layer*="truth"]').length
    + captions.filter((c) => c && [...document.querySelectorAll('text')].some((t) => t.textContent.includes(c.slice(0, 24)))).length, Object.values(b.key?.captions || {}))
  return { box, drag, place, under, onLine, submit, truth, frac, axis }
}

// the not-quite line: shaken once, said aloud, no Try again, and what to move next (or on: these checks hold nobody)
async function notQuite(page, words) {
  await expect(page.locator('[data-check-wrong]')).toHaveText(new RegExp('^' + words.slice(0, -1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ', or go on\\.'))
  await expect(page.locator('[data-check-wrong-said]')).toHaveText(words)
  await expect(page.locator('[data-check-again]')).toHaveCount(0)
  expect(await page.locator('[data-check-wrong]').evaluate((el) => getComputedStyle(el).animationName)).not.toBe('none')
}
// open again by the move: no grade, no Try again, the button waits for the answer (or offers to send it)
async function openAgain(page) {
  await expect(page.locator('[data-check-wrong]')).toHaveCount(0)
  await expect(page.locator('[data-check-again]')).toHaveCount(0)
  await expect(page.locator('[data-learn-next]')).toHaveAttribute('data-learn-way', /^(held|submit)$/)
}
const fullScore = async (page) => { await expect(page.locator('[data-check-bar]')).toHaveAttribute('data-check-state', 'submitted'); await expect(page.locator('[data-check-said]')).toHaveText(/^Right\./); await expect(page.locator('[data-check-wrong]')).toHaveCount(0) }

for (const [w, h] of [[1440, 900], [390, 844]]) {
  const narrow = w < 600
  const context = async (browser, extra = {}) => browser.newContext({ viewport: { width: w, height: h }, ...(narrow && { deviceScaleFactor: 2 }), ...extra })

  test(`${w}: a timeline answered wrong is moved again, its truth off the line, then checked right`, async ({ browser }) => {
    const ctx = await context(browser)
    const page = await ctx.newPage()
    const b = boardFor('incident-response', 'q-guide-history')
    await open(page, 'incident-response', b.stop)
    const k = kit(page, b, narrow)
    const chips = b.m.cards.filter((c) => b.key.at[c.id] !== undefined).map((c) => c.id)
    for (const [i, c] of chips.entries()) await k.onLine('card-' + c, k.axis.min + (k.axis.max - k.axis.min) * (0.92 - i * (0.84 / Math.max(1, chips.length - 1))))
    await k.submit()
    await notQuite(page, 'Not quite. Move the moments, then Check again.')
    expect(await k.truth(), 'the truth on the line after the grade').toBeGreaterThan(0)
    await k.onLine('card-' + chips[0], b.key.at[chips[0]])
    await openAgain(page)
    expect(await k.truth(), 'the truth comes off with the move').toBe(0)
    for (const c of chips.slice(1)) await k.onLine('card-' + c, b.key.at[c])
    await k.submit()
    await fullScore(page)
    await ctx.close()
  })

  test(`${w}: a timeline of one moment answered wrong is dragged on and checked right`, async ({ browser }) => {
    const ctx = await context(browser)
    const page = await ctx.newPage()
    const b = boardFor('ai-2010-2026', 'q-timeline-chatgpt')
    await open(page, 'ai-2010-2026', b.stop)
    const k = kit(page, b, narrow)
    const chip = b.m.cards.find((c) => b.key.at[c.id] !== undefined).id
    const v = b.key.at[chip]
    await k.onLine('card-' + chip, k.frac(v) > 0.5 ? k.axis.min + (k.axis.max - k.axis.min) * 0.06 : k.axis.max - (k.axis.max - k.axis.min) * 0.06)
    await k.submit()
    await notQuite(page, 'Not quite. Move the marker, then Check again.')
    await k.onLine('card-' + chip, v)
    await k.submit()
    await fullScore(page)
    await ctx.close()
  })

  // A tree on its own is checked at once, and answered again by a move.
  const treeKit = (b, k) => {
    const parent = b.key.parent
    const cards = Object.keys(parent)
    const ordered = [...cards].sort((x, y) => (cards.includes(parent[x]) ? 1 : 0) - (cards.includes(parent[y]) ? 1 : 0))
    const fixed = ordered.filter((c) => !cards.includes(parent[c]))
    const a = fixed[0]
    const other = fixed.find((c) => parent[c] !== parent[a])
    const wrong = { ...parent, [a]: parent[other], [other]: parent[a] }
    return { parent, a, other, placeWrong: async () => { for (const c of ordered) await k.under(c, wrong[c]) } }
  }
  test(`${w}: a tree answered wrong has a card moved again, then checked right`, async ({ browser }) => {
    const ctx = await context(browser)
    const page = await ctx.newPage()
    const b = boardFor('security-awareness', 'q-spot-tells')
    await open(page, 'security-awareness', b.stop)
    const k = kit(page, b, narrow)
    const { parent, a, other, placeWrong } = treeKit(b, k)
    await placeWrong()
    await k.submit()
    await notQuite(page, 'Not quite. Move the cards, then Check again.')
    await k.under(a, parent[a])
    await openAgain(page)
    await k.under(other, parent[other])
    await k.submit()
    await fullScore(page)
    await ctx.close()
  })

  // In a check of several questions nothing is graded, or given away, before the last one is answered; an answer can be changed.
  test(`${w}: a check group's tree is kept as answered, not graded, and can be changed until the group is whole`, async ({ browser }) => {
    const ctx = await context(browser)
    const page = await ctx.newPage()
    const b = boardFor('incident-response', 'c-check-incidents')
    await open(page, 'incident-response', b.stop)
    const k = kit(page, b, narrow)
    const { parent, a, other, placeWrong } = treeKit(b, k)
    const keptUngraded = async () => {
      await expect(page.locator('[data-check-status]')).toHaveText('Question 1 of 3')
      await expect(page.locator('[data-check-said]')).toHaveText('Answer sent. You can still change it.')
      await expect(page.locator('[data-check-bar]')).not.toHaveText(/Score|Not quite|Correct|Right/i)
      await expect(page.locator('[data-check-wrong]')).toHaveCount(0)
      expect(await k.truth(), 'no truth on the board').toBe(0)
    }
    await placeWrong()
    await k.submit()
    await keptUngraded()
    await k.under(a, parent[a])
    await openAgain(page)
    await k.under(other, parent[other])
    await k.submit()
    await keptUngraded()
    await ctx.close()
  })

  test(`${w}: a flow answered wrong has a piece moved back to Pieces (its truth off the board), then checked right`, async ({ browser }) => {
    const ctx = await context(browser)
    const page = await ctx.newPage()
    const b = boardFor('ai-2010-2026', 'q-pipeline-transformer')
    await open(page, 'ai-2010-2026', b.stop)
    const k = kit(page, b, narrow)
    const slots = Object.entries(b.key.slot)
    for (const [i, [lane]] of slots.entries()) await k.place(slots[(i + 1) % slots.length][1], lane)
    await k.submit()
    await notQuite(page, 'Not quite. Move a piece back to Pieces to swap it, then Check again.')
    await k.place(slots[1][1], b.m.quiz.tray)
    await openAgain(page)
    expect(await k.truth(), 'the truth comes off with the move').toBe(0)
    for (const [, piece] of slots.slice(2)) await k.place(piece, b.m.quiz.tray)
    for (const [lane, piece] of slots) await k.place(piece, lane)
    await k.submit()
    await fullScore(page)
    await ctx.close()
  })

  for (const [what, slug, id] of [['an estimate', 'incident-response', 'q-then-days'], ['a range estimate', 'ai-2010-2026', 'q-estimate-alexnet']]) {
    test(`${w}: ${what} is answered once: "Answered: here's the truth.", no Try again; a drag puts the marker back`, async ({ browser }) => {
      const ctx = await context(browser)
      const page = await ctx.newPage()
      const b = boardFor(slug, id)
      await open(page, slug, b.stop)
      const k = kit(page, b, narrow)
      const chip = b.m.cards[0].id
      const v = b.key.value
      const far = k.frac(v) > 0.5 ? (k.axis.scale === 'log' ? k.axis.min * 1.5 : k.axis.min + (k.axis.max - k.axis.min) * 0.08) : (k.axis.scale === 'log' ? k.axis.max / 1.5 : k.axis.max - (k.axis.max - k.axis.min) * 0.08)
      await k.onLine('card-' + chip, far)
      await k.submit()
      await expect(page.locator('[data-check-once]')).toHaveText(/^Answered: here’s the truth\./)
      await expect(page.locator('[data-check-wrong-said]')).toHaveText('Answered: here’s the truth.')
      await expect(page.locator('[data-check-again]')).toHaveCount(0)
      await expect(page.locator('[data-check-status]')).not.toHaveText(/try again/i)
      expect(await k.truth(), 'the truth on the line').toBeGreaterThan(0)
      const before = await k.box('card-' + chip)
      await k.onLine('card-' + chip, v)
      await page.waitForTimeout(500)
      const after = await k.box('card-' + chip)
      expect(Math.abs(after.cx - before.cx), 'the marker stays where it was answered').toBeLessThan(3)
      await expect(page.locator('[data-check-said]')).toHaveText('Answered: here’s the truth. An estimate is answered once.')
      await ctx.close()
    })
  }
}

test('with reduced motion the not-quite line on a round 2 board appears without the shake', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  const b = boardFor('ai-2010-2026', 'q-timeline-chatgpt')
  await open(page, 'ai-2010-2026', b.stop)
  const k = kit(page, b, false)
  const chip = b.m.cards.find((c) => b.key.at[c.id] !== undefined).id
  const v = b.key.at[chip]
  await k.onLine('card-' + chip, k.frac(v) > 0.5 ? k.axis.min + (k.axis.max - k.axis.min) * 0.06 : k.axis.max - (k.axis.max - k.axis.min) * 0.06)
  await k.submit()
  await expect(page.locator('[data-check-wrong]')).toHaveText(/^Not quite\./)
  expect(await page.locator('[data-check-wrong]').evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
  await ctx.close()
})
