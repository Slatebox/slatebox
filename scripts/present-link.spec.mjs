// A presentation's link (/canvas/<id>?present=1, from presentations.create or an agent) on a board nobody has presented yet,
// wide (1440) and on a phone (390):
//   1. the slate's owner: Present opens by itself once the board's lanes are on the canvas, and the plan it asks for holds
//      them (2026-12-23: it started before the board was drawn, planned an empty slate, and the stage stayed blank with
//      "Version of 0"); present=1 leaves the address once it starts
//   2. someone who may only view the slate: Present opens for them as the button would, and they never ask for a plan
//      (on live the link did nothing for them)
//   3. a reader on the project's view link, on a slate whose board still hides a note until it is answered, 3D off and on:
//      no frame shows the note, from opening to the end of the first step (the talk starts only once each board has said
//      which notes wait). Local only: the board and the note are written in the database beside the app (port + 2).
// Disposable accounts, removed at the end. Against a local app or TEST:
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs present-link.spec.mjs
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { expect, test } from '@playwright/test'
import { findDriver } from './rooms-mongo.mjs'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
deleteDisposableAccounts(test)
test.setTimeout(240000)

const BOARD = {
  version: 1, title: 'Plan',
  lanes: [{ id: 'next', label: 'Next' }, { id: 'doing', label: 'Doing' }],
  cards: [{ id: 'hire', label: 'Hire a tester', laneId: 'next' }, { id: 'write', label: 'Write the guide', laneId: 'doing' }],
}
const call = (page, name, ...args) => page.evaluate(([method, input]) => window.Meteor.callAsync(method, ...input)
  .catch((e) => ({ failed: `${e.error} ${e.reason || e.message}` })), [name, args])

// Every presentations.analyze this page sends, as the text of its arguments.
function plansAsked(page) {
  const asked = []
  page.on('websocket', (ws) => ws.on('framesent', ({ payload }) => {
    const text = String(payload)
    let list = []
    try { list = (text.startsWith('a[') ? JSON.parse(text.slice(1)) : text.startsWith('[') ? JSON.parse(text) : [text]).map((one) => (typeof one === 'string' ? JSON.parse(one) : one)) } catch { return }
    for (const m of list) if (m?.msg === 'method' && m.method === 'presentations.analyze') asked.push(JSON.stringify(m.params))
  }))
  return asked
}

async function account(browser, viewport, tag) {
  const phone = viewport.width < 500
  const context = await browser.newContext({ viewport, serviceWorkers: 'block', ...(phone && { isMobile: true, hasTouch: true }) })
  const page = await context.newPage()
  const asked = plansAsked(page)
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  await page.evaluate((c) => new Promise((ok, no) => window.Accounts.createUser(c, (e) => (e ? no(e) : ok()))),
    { email: `present-link-${tag}-${randomBytes(5).toString('hex')}@probe.invalid`, password: randomBytes(12).toString('hex'), profile: { firstName: 'Probe', lastName: tag } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
  return { context, page, asked }
}

const presenter = (page) => page.getByRole('button', { name: 'Exit presentation' })

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`a presentation's link waits for the board, for whoever may press Present (${viewport.width})`, async ({ browser }) => {
    const owner = await account(browser, viewport, 'owner')
    const made = await call(owner.page, 'creativeSlates.create', 'workshop', `draft:${JSON.stringify(BOARD)}`, randomBytes(9).toString('hex').slice(0, 17))
    const shareId = typeof made === 'string' ? made : made?.shareId
    expect(shareId, JSON.stringify(made)).toBeTruthy()

    // 1. the owner
    await owner.page.goto(`${ORIGIN}/canvas/${shareId}?present=1&probe=1`)
    await expect(presenter(owner.page)).toBeVisible({ timeout: 60000 })
    await expect.poll(() => new URL(owner.page.url()).searchParams.get('present'), { timeout: 10000 }).toBeNull()
    await expect.poll(() => owner.asked.length, { timeout: 60000, message: 'the owner\'s presenter asks for a plan' }).toBeGreaterThan(0)
    for (const params of owner.asked) expect(params, 'the plan is asked with the board\'s lanes').toMatch(/lane-next/)
    const slateId = await owner.page.evaluate(() => window.slate?.options?.id ?? null)
    expect(slateId).toBeTruthy()

    // 2. a viewer of the public slate
    expect((await call(owner.page, 'slateAccess.configureLink', { slateId, type: 'public', permission: 'READ', source: null }))?.failed).toBeUndefined()
    const viewer = await account(browser, viewport, 'viewer')
    await viewer.page.goto(`${ORIGIN}/canvas/${shareId}?present=1&probe=1`)
    await expect(presenter(viewer.page)).toBeVisible({ timeout: 60000 })
    await expect.poll(() => new URL(viewer.page.url()).searchParams.get('present'), { timeout: 10000 }).toBeNull()
    await viewer.page.waitForTimeout(8000)
    expect(viewer.asked, 'someone who may not manage the slate never asks for a plan').toHaveLength(0)
  })
}

// 3. Every frame from the first paint on: a note that shows the hidden words (any element holding them, drawn, not hidden by
// itself or by what holds it, on the screen). The page keeps the frames that did; window.__stopWatch ends it.
const ANSWER = 'Quokka sales tripled after the merger'
function watchFrames(words) {
  window.__shown = []
  const hides = (el) => {
    for (let at = el; at && at.nodeType === 1; at = at.parentNode) {
      const style = getComputedStyle(at)
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0 || at.getAttribute('opacity') === '0') return true
    }
    return false
  }
  const look = () => {
    if (window.__stopWatch) return
    for (const el of document.querySelectorAll('text, tspan, foreignObject *, [data-node-id="answer"]')) {
      if (!(el.textContent || '').includes(words) || el.querySelector?.('text, tspan')) continue
      const box = el.getBoundingClientRect()
      if (!box.width || !box.height || box.right < 0 || box.bottom < 0 || box.left > innerWidth || box.top > innerHeight || hides(el)) continue
      window.__shown.push({ at: Math.round(performance.now()), tag: el.tagName, presenting: Boolean(document.querySelector('[aria-label="Exit presentation"]')) })
      break
    }
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
const confirmed = (page, method, input) => page.evaluate(async ([m, i]) => {
  try { return await window.Meteor.callAsync(m, i) } catch (error) {
    if (error.error !== 'confirmation_required') throw error
    return window.Meteor.callAsync(m, { ...i, confirm: true })
  }
}, [method, input])
const quiz = {
  version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: 'tray' }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] },
}

for (const [viewport, lifted] of [[{ width: 1440, height: 900 }, false], [{ width: 1440, height: 900 }, true], [{ width: 390, height: 844 }, false]]) {
  test(`a presentation's link to a board that still hides a note never shows it to a reader (${viewport.width}, 3D ${lifted ? 'on' : 'off'})`, async ({ browser }) => {
    test.skip(!['localhost', '127.0.0.1'].includes(new URL(ORIGIN).hostname), 'The board is written in the database beside a local app.')
    const owner = await account(browser, { width: 1440, height: 900 }, 'hides')
    const { projectId } = await call(owner.page, 'projects.create', { name: 'Field school' })
    const { shareId } = await call(owner.page, 'slates.importMermaid', { mermaid: 'flowchart LR\n  a[One] --> b[Two]', name: 'Plan', projectId })
    const key = (await confirmed(owner.page, 'projects.share', { projectId, link: 'viewer' })).link.url.split('/p/')[1]
    const { MongoClient } = createRequire(import.meta.url)(findDriver())
    const client = await new MongoClient(`mongodb://127.0.0.1:${Number(new URL(ORIGIN).port) + 2}/?directConnection=true`).connect()
    try {
      const slates = client.db('meteor').collection('slates')
      const stored = await slates.findOne({ shareId })
      const [first] = stored.nodes
      const answer = { ...structuredClone(first), options: { ...structuredClone(first.options), id: 'answer', text: ANSWER, yPos: (first.options.yPos ?? 0) + 300 } }
      await slates.updateOne({ _id: stored._id }, { $push: { nodes: answer }, $set: { creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: quiz } } } })
    } finally { await client.close() }

    const context = await browser.newContext({ viewport, serviceWorkers: 'block', ...(viewport.width < 500 && { isMobile: true, hasTouch: true }) })
    await context.addInitScript(watchFrames, ANSWER)
    const page = await context.newPage()
    await page.goto(`${ORIGIN}/canvas/${shareId}?p=${key}&present=1`)
    await expect(presenter(page)).toBeVisible({ timeout: 60000 })
    if (lifted) {
      const lift = page.getByRole('button', { name: 'Present in 3D' })
      await expect(lift, 'this app has 3D on (SLATEBOX_SETTINGS solids.on)').toBeVisible({ timeout: 20000 })
      await lift.click()
      await expect(page.getByRole('button', { name: 'Present flat' })).toBeVisible({ timeout: 20000 })
    }
    await page.waitForTimeout(8000) // (the first step lands and settles)
    const shown = await page.evaluate(() => { window.__stopWatch = true; return window.__shown })
    expect(shown, 'no frame shows the note the board hides').toEqual([])
    // (and it is there to show once answered: the frames above looked at a slate that holds it)
    expect(await page.evaluate(() => Boolean(window.slate?.v2?.nodes?.one?.('answer'))), 'the hidden note is on the reader\'s slate').toBe(true)
    await context.close()
  })
}
