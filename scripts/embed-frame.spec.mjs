// A slate embedded in another site, as a visitor sees it: all of it in the frame and clear of the mark at the foot, or,
// where its words would be too small to read, from its top left corner, the rest a scroll away. A finger over it never
// holds the page it stands in, and the first picture is the one that stays.
//   SLATEBOX_ORIGIN=http://localhost:3000 npx playwright test scripts/embed-frame.spec.mjs
import { randomBytes } from 'node:crypto'
import { appendFileSync, mkdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { removeDisposable, signUpDisposable } from './spec-public-slate.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://localhost:3000', SHOTS = process.env.SLATEBOX_SHOTS || ''
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const say = (...line) => { console.log(...line); if (SHOTS) appendFileSync(`${SHOTS}/said.txt`, `${line.join(' ')}\n`) }
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' })
test.setTimeout(300000)
const hex = (n) => randomBytes(n).toString('hex')
const call = async (page, method, ...input) => {
  const answer = await page.evaluate(([m, a]) => window.Meteor.callAsync(m, ...a).then((value) => ({ value }), (e) => ({ refused: `${e.error}: ${e.reason || e.message}` })), [method, input])
  if (answer.refused) throw new Error(`${method} refused: ${answer.refused}`)
  return answer.value
}
let owner = null, context = null
const made = {}

async function notes(name, count, view = null, across = 6, style = {}) {
  const id = hex(8), shareId = hex(5)
  const nodes = Array.from({ length: count }, (_, i) => ({ options: { id: `n${i}`, text: `${name} ${i + 1}`, xPos: 9000 + (i % across) * 260, yPos: 9000 + Math.floor(i / across) * 150, width: 220, height: 110, ...style }, relationships: { associations: [] } }))
  await call(owner, 'slates.update', { slate: { shareId, options: { id, name, isPublic: false, isPrivate: true, isUnlisted: false, ...(view && { viewPort: view }) }, nodes } })
  return { id, shareId }
}
async function board(columns) {
  const lanes = Array.from({ length: columns }, (_, i) => ({ id: `l${i}`, label: `Column ${i + 1}` }))
  const workshop = { version: 1, title: 'Which supplier', lanes, cards: lanes.flatMap((lane, i) => [0, 1].map((n) => ({ id: `c${i}${n}`, label: 'Licenses for 12 people', laneId: lane.id }))) }
  const slate = await call(owner, 'creativeSlates.create', 'workshop', 'draft:' + JSON.stringify(workshop), hex(9).slice(0, 17))
  const shareId = typeof slate === 'string' ? slate : slate.shareId
  await owner.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
  await owner.waitForFunction(() => Boolean(window.slate?.v2?.options?.id), null, { timeout: 90000 })
  return { id: await owner.evaluate(() => window.slate.v2.options.id), shareId }
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(420000)
  context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  owner = await context.newPage()
  await signUpDisposable(owner, ORIGIN, 'embedframe')
  made['four columns'] = await board(4)
  // the widest board there is; seven columns are notes
  made['five columns'] = await board(5)
  made['seven columns'] = await notes('Column', 28, null, 7)
  made.notes = await notes('Note', 24)
  // (the notes above are stored without the size of their words; these name it)
  made['notes that name a size'] = await notes('Sized', 24, null, 6, { fontSize: 20 })
  made['one long column'] = await notes('Row', 40, null, 1)
  made.large = await notes('Step', 1500)
  made['left zoomed in'] = await notes('Note', 24, { allowDrag: true, zoom: { w: 200, h: 200, r: 6 }, left: 9100, top: 9100 })
  for (const { id } of Object.values(made)) await call(owner, 'slateAccess.configureLink', { slateId: id, type: 'public', permission: 'READ' })
})
test.afterAll(async () => { try { await removeDisposable(owner) } finally { await context.close() } })

/** Where the drawing is in the frame, what is cut, what lies under the mark, and how large its words are. */
const look = (page) => page.evaluate(() => {
  const frame = document.querySelector('#slateCanvas').getBoundingClientRect()
  const mark = [...document.querySelectorAll('a')].find((a) => /Slatebox/.test(a.textContent) && a.getBoundingClientRect().width)?.getBoundingClientRect() ?? null
  const things = [...document.querySelectorAll('#slateCanvas [data-node-id], #slateCanvas text')].map((el) => ({ el, r: el.getBoundingClientRect(), s: getComputedStyle(el) }))
    .filter(({ r, s }) => r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && Number(s.opacity) > 0.05)
  const says = (list) => [...new Set(list.map(({ el }) => (el.textContent || el.getAttribute('data-node-id')).trim().slice(0, 30)))].slice(0, 8)
  const px = things.filter(({ el }) => el.tagName === 'text' && el.textContent.trim()).map(({ el, s }) => parseFloat(s.fontSize) * el.getScreenCTM().a).sort((a, b) => a - b)
  return {
    box: [Math.min(...things.map(({ r }) => r.left)), Math.min(...things.map(({ r }) => r.top)), Math.max(...things.map(({ r }) => r.right)), Math.max(...things.map(({ r }) => r.bottom))].map(Math.round),
    words: Math.round((px[Math.floor(px.length / 4)] ?? 0) * 10) / 10,
    cut: says(things.filter(({ r }) => r.left < frame.left - 1 || r.top < frame.top - 1 || r.right > frame.right + 1 || r.bottom > frame.bottom + 1)),
    under: mark ? says(things.filter(({ r }) => r.left < mark.right - 1 && mark.left < r.right - 1 && r.top < mark.bottom - 1 && mark.top < r.bottom - 1)) : [],
  }
})

/**
 * In the page: the view of every frame in which the drawing can be seen, and when (ms) it first could. It follows one note,
 * the first that is seen in the frame (the first one drawn may lie outside it), from then on wherever it goes.
 */
const watch = () => {
  window.__views = []
  let id = null
  const look = () => {
    const box = document.querySelector('#slateCanvas'), svg = box?.querySelector('svg')
    if (svg && getComputedStyle(box).visibility !== 'hidden') {
      const seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight }
      id ??= [...svg.querySelectorAll('[data-node-id]')].find(seen)?.getAttribute('data-node-id') ?? null
      const note = id === null ? null : svg.querySelector(`[data-node-id="${CSS.escape(id)}"]`)?.getBoundingClientRect()
      if (note?.width) {
        window.__first ??= Math.round(performance.now())
        const now = [note.left, note.top, note.width].map(Math.round).join()
        if (window.__views.at(-1) !== now) window.__views.push(now)
      }
    }
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}

for (const what of ['four columns', 'five columns', 'seven columns', 'notes', 'notes that name a size', 'one long column', 'left zoomed in']) for (const [width, height] of [[1280, 900], [800, 500], [640, 360], [390, 600]]) {
  test(`embed, ${what}, ${width} by ${height}`, async ({ browser }) => {
    const visitor = await browser.newContext({ viewport: { width, height } })
    const page = await visitor.newPage()
    await page.addInitScript(watch)
    await page.goto(`${ORIGIN}/canvas/${made[what].shareId}/-/embed`)
    await page.waitForFunction(() => document.querySelectorAll('#slateCanvas [data-node-id]').length > 1, null, { timeout: 120000 })
    await page.waitForTimeout(5000)
    const shot = (name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${what.replaceAll(' ', '-')}-${width}x${height}${name}.png` }) : null)
    const views = await page.evaluate(() => window.__views)
    const seen = await look(page)
    await shot('')
    let end = null
    if (seen.cut.length) {
      // to its end: until a drag moves it no further (a column of 40 notes is many frames long)
      const where = () => page.evaluate(() => { const r = document.querySelector('#slateCanvas svg').getBoundingClientRect(); return [r.left, r.top].map(Math.round).join() })
      for (let i = 0, was = null, now = await where(); i < 80 && now !== was; i += 1) {
        await page.mouse.move(width * 0.8, height * 0.7); await page.mouse.down()
        await page.mouse.move(width * 0.1, height * 0.1, { steps: 4 }); await page.mouse.up()
        was = now; now = await where()
      }
      await page.waitForTimeout(500)
      end = await look(page)
      await shot('-dragged')
    }
    say('FRAME', what, `${width}x${height}`, JSON.stringify({ seen, end, views }))
    await visitor.close()
    expect.soft(views.length, 'the first picture is the one that stays').toBe(1)
    expect.soft(seen.words, 'its words can be read').toBeGreaterThanOrEqual(9.5)
    if (end) {
      expect.soft(seen.box[0], 'from its left').toBeGreaterThanOrEqual(0)
      expect.soft(seen.box[1], 'from its top').toBeGreaterThanOrEqual(0)
      expect.soft(end.box[2], 'its right edge is a drag away').toBeLessThanOrEqual(width)
      expect.soft(end.box[3], 'its foot is a drag away').toBeLessThanOrEqual(height)
      expect.soft(end.under, 'clear of the mark there').toEqual([])
    } else expect.soft(seen.under, 'clear of the mark').toEqual([])
  })
}

/** A page of another site, taller than its screen, with the slate in the middle of it. */
const hosted = async (browser, what) => {
  const visitor = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await visitor.newPage()
  await page.goto(`${ORIGIN}/robots.txt`)
  await page.setContent(`<meta name="viewport" content="width=device-width"><body style="margin:0"><div style="height:300px">Before</div><iframe src="${ORIGIN}/canvas/${made[what].shareId}/-/embed" style="border:0;width:390px;height:360px;display:block"></iframe><div style="height:1600px">After</div>`)
  const inside = await (await page.waitForSelector('iframe')).contentFrame()
  await inside.waitForFunction(() => document.querySelectorAll('#slateCanvas [data-node-id]').length > 0, null, { timeout: 120000 })
  await page.waitForTimeout(5000)
  const cdp = await visitor.newCDPSession(page)
  const swipe = async (dx, dy) => { await cdp.send('Input.synthesizeScrollGesture', { x: 195, y: 480 - Math.round(await page.evaluate(() => scrollY)), xDistance: dx, yDistance: dy, gestureSourceType: 'touch', speed: 900 }); await page.waitForTimeout(600) }
  const at = async () => ({ page: Math.round(await page.evaluate(() => scrollY)), note: await inside.evaluate(() => { const r = document.querySelector('#slateCanvas [data-node-id]').getBoundingClientRect(); return [r.left, r.top].map(Math.round) }) })
  return { visitor, page, swipe, at }
}
test('a finger over an embed that is whole scrolls the page', async ({ browser }) => {
  const small = await notes('One', 1)
  await call(owner, 'slateAccess.configureLink', { slateId: small.id, type: 'public', permission: 'READ' })
  made.small = small
  const { visitor, page, swipe, at } = await hosted(browser, 'small')
  const was = await at()
  await swipe(0, -200)
  const now = await at()
  say('FINGER whole', JSON.stringify({ was, now }))
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/finger-whole.png` })
  await visitor.close()
  expect.soft(now.page, 'the page scrolled').toBeGreaterThan(was.page + 100)
  expect.soft(now.note, 'the slate stayed').toEqual(was.note)
})
test('a finger over an embed that is not whole moves it sideways and down, and the page once its edge is reached', async ({ browser }) => {
  const { visitor, page, swipe, at } = await hosted(browser, 'seven columns')
  const rows = [await at()]
  await swipe(-150, 0); rows.push(await at())
  for (let i = 0; i < 12; i += 1) { await swipe(0, -140); rows.push(await at()); if (rows.at(-1).page > 100) break }
  say('FINGER part', JSON.stringify(rows))
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/finger-part.png` })
  await visitor.close()
  expect.soft(rows.some((r, i) => i && (r.note[0] !== rows[i - 1].note[0] || r.note[1] !== rows[i - 1].note[1])), 'the slate moved').toBe(true)
  expect.soft(rows.at(-1).page, 'then the page').toBeGreaterThan(100)
})
/** How long until something can be seen: to be read beside the same rounds on another build. */
test('five rounds each: when an embed can first be seen', async ({ browser }) => {
  test.setTimeout(900000)
  const rows = {}
  for (let round = 0; round < 5; round += 1) for (const what of ['notes', 'four columns', 'large']) {
    const visitor = await browser.newContext({ viewport: { width: 800, height: 500 } })
    const page = await visitor.newPage()
    await page.addInitScript(watch)
    await page.goto(`${ORIGIN}/canvas/${made[what].shareId}/-/embed`)
    await page.waitForFunction(() => window.__first, null, { timeout: 120000 })
    ;(rows[what] ??= []).push(await page.evaluate(() => window.__first))
    await visitor.close()
  }
  for (const [what, all] of Object.entries(rows)) say('FIRST', what, JSON.stringify({ all, middle: [...all].sort((a, b) => a - b)[2] }))
})

/** What this never touches, a picture each to lay beside the same one of another build. */
test('what stays as it was: a library presentation, a course, the 3D view, a quiz\'s check copy', async ({ browser }) => {
  const picture = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/same-${name}.png`, animations: 'disabled' }) }
  for (const slug of ['running-a-team-retrospective', 'ransomware-tabletop']) {
    const page = await (await browser.newContext({ viewport: { width: 800, height: 500 } })).newPage()
    await page.goto(`${ORIGIN}/library/${slug}/play?probe=1`)
    await page.waitForTimeout(12000)
    await picture(page, slug)
    await page.context().close()
  }
  const page = await context.newPage()
  await page.setViewportSize({ width: 800, height: 500 })
  await page.goto(`${ORIGIN}/canvas/${made.notes.shareId}?view=3d&probe=1`)
  const solid = await page.waitForFunction(() => document.querySelector('.sb-solid-stage[data-settled]'), null, { timeout: 90000 }).then(() => true, () => false)
  await page.waitForTimeout(3000)
  await picture(page, '3d')
  const { workshop, keys } = buildQuizBoard({ title: 'Mill Street quiz', mode: 'graded', questions: [{ type: 'single', prompt: 'Which came first in the shop on Mill Street?', choices: ['The bread oven', 'The blue door'], answer: 'The blue door' }] })
  // a note it keeps back until it is answered: only such a check is handed out as a copy
  const held = { id: 'show', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'all-placed', notes: ['answer'] }
  const waits = { ...workshop, behaviour: { version: 1, rev: 1, ...workshop.behaviour, rules: [...(workshop.behaviour?.rules ?? []), held] } }
  const quiz = await call(owner, 'creativeSlates.create', 'workshop', 'draft:' + JSON.stringify(waits), hex(9).slice(0, 17))
  const shareId = typeof quiz === 'string' ? quiz : quiz.shareId
  await call(owner, 'learn.setKey', { shareId, keys })
  const project = await call(owner, 'projects.create', { name: 'Quiz course' }), projectId = project.projectId ?? project.id ?? project._id
  await call(owner, 'projects.moveSlate', { shareId, projectId })
  await call(owner, 'learn.setCourse', { projectId, course: { title: 'Quiz course', path: [{ stepId: 'check-1', kind: 'check', shareId }] } })
  for (const [width, height] of [[800, 500], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await page.goto(`${ORIGIN}/canvas/${shareId}?learn=${projectId}&probe=1`)
    await page.locator('[data-check-submit]').waitFor({ timeout: 90000 })
    await page.waitForTimeout(5000)
    await picture(page, `check-${width}`)
  }
  const copy = await call(owner, 'slates.open', { shareId, learn: projectId }).then((o) => Boolean(o?.checkCopy), (e) => String(e.message))
  say('SAME', JSON.stringify({ solid, copy }))
  await page.close()
  expect.soft(solid, '3D was on the screen').toBe(true)
  expect.soft(copy, 'the check was its copy').toBe(true)
})

/** In the page: what the frame shows from one painted picture to the next, 'words' (a line that says it opens), 'notes', 'both' or 'nothing'. */
const watchOpening = () => {
  const seen = window.__opening = []
  const look = () => {
    const canvas = document.querySelector('#slateCanvas'), note = canvas?.querySelector('[data-node-id]')
    const notes = Boolean(note && getComputedStyle(canvas).visibility !== 'hidden')
    const words = Boolean(document.body && [...document.querySelectorAll('[role="status"], #sb-boot')].some((el) => /Opening your slate/.test(el.textContent) && el.checkVisibility({ visibilityProperty: true })))
    const shows = notes && words ? 'both' : notes ? 'notes' : words ? 'words' : 'nothing'
    if (seen.at(-1)?.shows !== shows) seen.push({ shows, at: Math.round(performance.now()) })
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
for (const [what, width, height] of [['large', 1280, 900], ['large', 640, 360], ['large', 390, 700], ['five columns', 640, 360]]) {
  test(`${what}, ${width} wide, on a slow computer: the opening line stays until the first note, never an empty frame`, async ({ browser }) => {
    const visitor = await browser.newContext({ viewport: { width, height } })
    await visitor.addInitScript(watchOpening)
    const page = await visitor.newPage(), devtools = await visitor.newCDPSession(page), pictures = []
    await devtools.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    devtools.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      pictures.push({ data, at: metadata.timestamp * 1000 })
      devtools.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    })
    await devtools.send('Page.startScreencast', { format: 'jpeg', quality: 60, everyNthFrame: 1 })
    await page.goto(`${ORIGIN}/canvas/${made[what].shareId}/-/embed`, { waitUntil: 'commit' })
    await page.waitForFunction(() => window.__opening?.at(-1)?.shows === 'notes', null, { timeout: 180000 })
    await page.waitForTimeout(600)
    await devtools.send('Page.stopScreencast')
    const { seen, began } = await page.evaluate(() => ({ seen: window.__opening, began: performance.timeOrigin }))
    const says = seen.findIndex(({ shows }) => shows === 'words'), first = seen.find(({ shows }) => shows === 'notes' || shows === 'both').at
    const lasted = (which) => Math.max(0, ...seen.map((one, i) => (i > says && one.shows === which ? (seen[i + 1]?.at ?? one.at) - one.at : 0)))
    say(`OPENING ${what} ${width}`, JSON.stringify({ first, empty: lasted('nothing'), both: lasted('both'), seen }))
    // a picture for every 100 ms: the last one painted by then
    if (SHOTS) {
      const { writeFileSync } = await import('node:fs')
      for (let at = 0; at <= first + 500; at += 100) {
        const shown = pictures.filter((one) => one.at - began <= at).at(-1)
        if (shown) writeFileSync(`${SHOTS}/opening-${what.replace(' ', '-')}-${width}-${String(at).padStart(5, '0')}.jpg`, Buffer.from(shown.data, 'base64'))
      }
    }
    await visitor.close()
    expect(says, 'the line was there').toBeGreaterThan(-1)
    expect.soft(lasted('nothing'), 'longest time (ms) with an empty frame after the line').toBeLessThan(150)
    expect.soft(lasted('both'), 'longest time (ms) with the line over a drawn note').toBeLessThan(150)
  })
}
