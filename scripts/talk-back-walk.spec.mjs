// The whole talk while a change waits, in the built app with the server's own part running (2026-12-27): a presentation is asked for, its
// layout is changed three times while it waits, a question is asked, Before and After, one step back, played, kept; and once more with
// discard. A member; a guest and a student without the agent; 1440 and 390; the keyboard alone; a slow line; a model that answers
// nonsense or not at all. The agent is a stand-in behind the server's AI connection (talk-back-model.mjs). Every step says ok or RED
// and the walk goes on. SLATEBOX_ORIGIN, SLATEBOX_MONGO, SLATEBOX_DRIVER as chat-flow-walk.spec.mjs; SLATEBOX_SHOTS=<folder> keeps pictures.
import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS
test.setTimeout(600000)
const VIEWS = { 1440: { viewport: { width: 1440, height: 900 } }, 390: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } }
const ASK = 'help me with a presentation on global warming'
const panel = (page) => page.locator('aside[aria-label="Ask Slatebox"]')
const box = (page) => panel(page).getByRole('textbox', { name: 'Message Slatebox' }).or(panel(page).getByRole('combobox', { name: 'Message Slatebox' })).first()
const talk = (page) => panel(page).locator('[data-conversation]')
const card = (page) => panel(page).locator('[data-preview-card]')
const keys = (page) => panel(page).locator('[data-keep-row]')
const key = (page, name) => keys(page).getByRole('button', { name, exact: true })
const mongo = (work, ...args) => execFileSync(process.execPath, ['-e', `const { MongoClient } = require(process.env.SLATEBOX_DRIVER); (async () => { const c = await MongoClient.connect(process.env.SLATEBOX_MONGO); const db = c.db('meteor'); const args = process.argv.slice(1); const out = await (${work})(db, ...args); console.log(JSON.stringify(out ?? null)); await c.close() })()`, ...args], { env: { ...process.env, NODE_OPTIONS: '' } }).toString().trim()
const me = (page) => page.evaluate(() => window.Meteor.userId())
/** All of the drafts of a minute again, so a long walk is not a wait. */
const fresh = async (page) => mongo('async (db, id) => { await db.collection("users").updateOne({ _id: id }, { $unset: { workshopDraftAvailableAt: 1, workshopDraftBurst: 1 } }) }', await me(page))
const say = async (page, words) => { await fresh(page); await expect(box(page)).toBeEnabled({ timeout: 15000 }); await box(page).fill(words); await box(page).press('Enter') }

async function opened(page) {
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes && window.Meteor?.userId?.(), null, { timeout: 90000 })
  if (!await panel(page).waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false)) await page.locator('[data-conversation-toggle]').first().click()
  await expect(box(page)).toBeVisible({ timeout: 30000 })
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 1200 }).catch(() => {})
  return new URL(page.url()).pathname.split('/').pop()
}
/** One note of their own on the slate, in the database: on an empty slate what is made is there at once, and nothing waits for Keep. */
const noteOfTheirs = (page) => mongo('async (db, shareId) => { await db.collection("slates").updateOne({ shareId, nodes: { $size: 0 } }, { $set: { nodes: [{ options: { id: "theirs", text: "Our notes", xPos: 5000, yPos: 5760, width: 200, height: 60 }, relationships: { associations: [] } }] }, $inc: { revision: 1 } }) }', new URL(page.url()).pathname.split('/').pop())
async function begin(page, who) {
  await page.goto(`${ORIGIN}/new?empty=1`)
  await opened(page)
  noteOfTheirs(page)
  if (who === 'guest') { await page.reload(); await opened(page); return }
  const set = { isAnonymous: false, 'profile.firstName': 'Rosa', ...(who === 'student' && { classroom: { student: true } }) }
  mongo('async (db, id, set) => { await db.collection("users").updateOne({ _id: id }, { $set: { ...JSON.parse(set), emails: [{ address: id.toLowerCase() + "@walk.invalid", verified: true }] } }) }', await me(page), JSON.stringify(set))
  await page.waitForFunction(() => window.Meteor.user()?.isAnonymous === false, null, { timeout: 60000 })
  await page.reload()
  await opened(page)
}

/** What a person sees of these notes and of their lines: where each is drawn, and which lines are in sight. */
const seen = (page) => page.evaluate(() => {
  const all = window.slate.v2.getAllNodes(), shows = (el) => { for (let at = el; at && at.nodeType === 1; at = at.parentElement) { const s = getComputedStyle(at); if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false } return Boolean(el) }
  const notes = {}
  for (const node of all) if (/^(preview-)?tb\d$/.test(node.id) && shows(node.svgGroup?.node)) notes[node.id] = { x: Math.round(node.options.x), y: Math.round(node.options.y), size: node.options.fontSize }
  const lines = [...document.querySelectorAll('[data-connection-id]')].filter(shows).map((el) => `${el.getAttribute('data-source-node-id')}>${el.getAttribute('data-target-node-id')}`).sort()
  return { notes, lines: [...new Set(lines)] }
})
const kept = async (page) => (await page.evaluate(() => window.slate.v2.getAllNodes().filter(({ id }) => /^tb\d$/.test(id)).map(({ id, options: o }) => [id, Math.round(o.x), Math.round(o.y)]))).sort()
const inSight = (locator) => locator.evaluate((el) => {
  const r = el.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
  return r.height > 0 && r.top >= -1 && r.bottom <= window.innerHeight + 1 && r.left >= -1 && r.right <= window.innerWidth + 1 && Boolean(at && (el.contains(at) || at.contains(el)))
})
/** The message box can be used, and Keep and Discard are in sight. */
async function open(page) {
  await expect(box(page)).toBeEnabled()
  expect(await inSight(box(page)), 'the box').toBe(true)
  await expect(key(page, 'Keep changes')).toBeEnabled()
  expect(await inSight(key(page, 'Keep changes')), 'Keep').toBe(true)
  await expect(keys(page)).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'off the side').toBeLessThanOrEqual(0)
}

function walker(page, tag) {
  const reds = [], errors = []
  let n = 0
  page.on('pageerror', (error) => errors.push(error.message))
  const step = async (name, work) => {
    n += 1
    let why = null
    try { await work() } catch (error) { why = String(error.message ?? error).replace(/\u001b\[[0-9;]*m/g, '').split('\n').filter(Boolean).slice(0, 6).join(' | ').slice(0, 600); reds.push(name) }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag}-${String(n).padStart(2, '0')}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}.png` }).catch(() => {})
    console.log(`${why ? 'RED ' : 'ok  '} ${tag} ${n}. ${name}${why ? `: ${why}` : ''}`)
    return !why
  }
  return { step, done: () => { if (errors.length) { reds.push('page errors'); console.log(`RED  ${tag} page errors: ${[...new Set(errors)].join(' | ').slice(0, 600)}`) } expect(reds).toEqual([]) } }
}
const TWO_ROWS = { 'preview-tb1': [5000, 5190], 'preview-tb2': [5420, 5190], 'preview-tb3': [5000, 5380], 'preview-tb4': [5420, 5380] }
async function drawnInRows(page) {
  await expect.poll(async () => Object.fromEntries(Object.entries((await seen(page)).notes).filter(([id]) => /tb[1-4]/.test(id)).map(([id, { x, y }]) => [id, [x, y]])), { timeout: 20000 }).toEqual(TWO_ROWS)
}

/** Asked, looked at and kept: five connected steps on the slate. */
async function presented(page, step) {
  const there = await step('a presentation on global warming is asked for, and stands on the slate to look at', async () => {
    await say(page, ASK)
    await expect(card(page)).toBeVisible({ timeout: 90000 })
    await expect(card(page)).toContainText('It goes from what is happening to what we can do')
    await open(page)
  })
  if (!there) throw new Error('No presentation came, so nothing after it can be walked')
  await step('kept in words', async () => {
    await say(page, 'love it, keep it')
    await expect(keys(page)).toHaveCount(0, { timeout: 60000 })
    await expect.poll(async () => (await kept(page)).length, { timeout: 60000 }).toBe(5)
  })
  // (it is one somebody presents: then what waits can be played)
  mongo('async (db, shareId, userId) => { await db.collection("slatePresentations").insertOne({ _id: "walk" + userId.slice(4), slateShareId: shareId, userId, version: 1, name: "Global warming", viewpoints: [{ nodeIds: ["tb0"], narrative: "What is happening", duration: 3000 }, { nodeIds: ["tb1", "tb2"], narrative: "Why", duration: 3000 }, { nodeIds: ["tb3", "tb4"], narrative: "And now", duration: 3000 }] }) }', new URL(page.url()).pathname.split('/').pop(), await me(page))
}

for (const [view, use] of Object.entries(VIEWS)) test.describe(view, () => {
  test.use(use)

  test('a member: refined three times, asked about, before and after, one step back, played, kept; then discarded', async ({ page }) => {
    const { step, done } = walker(page, `talk-${view}`)
    await begin(page, 'member')
    await presented(page, step)
    const there = await kept(page)
    await step('a new layout stands on the slate before it is kept, its lines with it', async () => {
      await say(page, 'put the steps in two rows')
      await expect(card(page)).toContainText('two rows under the heading', { timeout: 90000 })
      await drawnInRows(page)
      expect((await seen(page)).lines, 'only the lines of the new layout').toEqual(['preview-over-tb0>preview-tb1', 'preview-tb1>preview-tb2', 'preview-tb2>preview-tb3', 'preview-tb3>preview-tb4'])
      expect(await kept(page), 'nothing is changed yet').toEqual(there)
      await open(page)
    })
    await step('a second change goes on from the first', async () => {
      await say(page, 'and a bigger heading')
      await expect(card(page)).toContainText('The heading is larger', { timeout: 90000 })
      await drawnInRows(page)
      expect((await seen(page)).notes['preview-tb0'].size).toBe(34)
      await open(page)
    })
    await step('a question is answered, and the change still waits', async () => {
      await say(page, 'why did you move them?')
      await expect(talk(page)).toContainText('too small to read from a chair', { timeout: 90000 })
      await drawnInRows(page)
      await open(page)
    })
    await step('a third change', async () => {
      await say(page, 'make only the second step yellow')
      await expect(card(page)).toContainText('Only the second step is yellow', { timeout: 90000 })
      await drawnInRows(page)
      await open(page)
    })
    await step('Before shows the slate as it is, with its own lines; After the change', async () => {
      await keys(page).locator('[data-look="before"]').click()
      const before = await seen(page)
      expect(Object.keys(before.notes).sort()).toEqual(['tb0', 'tb1', 'tb2', 'tb3', 'tb4'])
      expect(before.lines).toEqual(['tb0>tb1', 'tb1>tb2', 'tb2>tb3', 'tb3>tb4'])
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/talk-${view}-before.png` })
      await keys(page).locator('[data-look="after"]').click()
      await drawnInRows(page)
    })
    await step('"go back" is one step back', async () => {
      await say(page, 'go back')
      await expect(card(page)).toContainText('This is the one from before', { timeout: 30000 })
      expect((await seen(page)).notes['preview-tb1']).toBeTruthy()
      await open(page)
    })
    await step('back once more: said that there is none, nothing lost', async () => {
      await say(page, 'go back')
      await expect(talk(page)).toContainText('no earlier one to go back to')
      await drawnInRows(page)
    })
    await step('a plain no asks what should be different', async () => {
      await say(page, 'no')
      await expect(talk(page)).toContainText('What should be different?')
      await drawnInRows(page)
      await open(page)
    })
    await step('played as it would be, step by step, and back to the same change', async () => {
      await key(page, 'Play it as it would be').click()
      const play = page.locator('[data-play-preview]')
      await expect(play).toBeVisible({ timeout: 60000 })
      await expect(play.locator('[data-node-id="tb4"]').first()).toBeAttached({ timeout: 60000 })
      await page.waitForTimeout(3500)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/talk-${view}-play-1.png` })
      await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(2500)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/talk-${view}-play-2.png` })
      await expect(play).not.toContainText(/Made with Slatebox|Your dashboard/)
      await page.getByRole('button', { name: 'Back to the change' }).click()
      await expect(play).toHaveCount(0)
      await drawnInRows(page)
      await open(page)
    })
    await step('nonsense and an outage leave the change as it is, said in words', async () => {
      await say(page, 'nonsense please')
      await expect(talk(page)).toContainText('still the one you saw', { timeout: 120000 })
      await drawnInRows(page)
      await open(page)
      await say(page, 'and an outage')
      await expect(talk(page).getByText('still the one you saw')).toHaveCount(2, { timeout: 180000 })
      await drawnInRows(page)
      await open(page)
      await box(page).fill('')
    })
    await step('kept: the slate is what was looked at', async () => {
      await key(page, 'Keep changes').click()
      await expect(keys(page)).toHaveCount(0, { timeout: 60000 })
      await expect.poll(async () => (await kept(page)).slice(1).map(([, x, y]) => [x, y]), { timeout: 60000 }).toEqual(Object.values(TWO_ROWS))
      await expect.poll(async () => (await seen(page)).lines, { timeout: 20000 }).toEqual(['tb0>tb1', 'tb1>tb2', 'tb2>tb3', 'tb3>tb4'])
    })
    await step('another change, discarded in words: the slate as it was', async () => {
      const was = await kept(page)
      await say(page, 'make only the second step yellow')
      await expect(keys(page)).toBeVisible({ timeout: 90000 })
      await say(page, 'no thanks')
      await expect(keys(page)).toHaveCount(0)
      await page.waitForTimeout(800)
      const now = await seen(page)
      expect(Object.keys(now.notes).sort()).toEqual(['tb0', 'tb1', 'tb2', 'tb3', 'tb4'])
      expect(now.lines).toEqual(['tb0>tb1', 'tb1>tb2', 'tb2>tb3', 'tb3>tb4'])
      expect(await kept(page)).toEqual(was)
    })
    done()
  })

  test('words on arrows: said, listed and seen before Keep, and what is kept is what was shown', async ({ page }) => {
    const { step, done } = walker(page, `arrows-${view}`), WORDS = ['and now', 'because', 'so', 'then']
    /** The words on lines that a person sees, and the ones the slate itself holds. */
    const onLines = () => page.evaluate((all) => [...document.querySelectorAll('svg text')].filter((el) => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden').map((el) => el.textContent.trim()).filter((text) => all.includes(text)).sort(), WORDS)
    const held = () => page.evaluate(() => JSON.parse(window.slate.exportJSON()).nodes.filter(({ options }) => /^tb/.test(options.id)).flatMap(({ relationships }) => (relationships?.associations ?? []).map(({ label }) => label ?? '')).filter(Boolean).sort())
    await begin(page, 'member')
    await presented(page, step)
    await step('one or two words on each arrow: the card says and lists all four, the slate shows them', async () => {
      await say(page, 'on each arrow one or two plain words, and a bigger heading')
      await expect(card(page).locator('[data-what-changed]')).toContainText('The words on 4 arrows change', { timeout: 90000 })
      await expect(card(page).locator('[aria-label="Words this changes on lines"] li')).toHaveCount(4)
      await expect.poll(onLines, { timeout: 10000 }).toEqual(WORDS)
      expect(await held(), 'nothing is on the slate yet').toEqual([])
      await open(page)
    })
    await step('Before has none of them', async () => {
      await keys(page).locator('[data-look="before"]').click()
      await expect.poll(onLines).toEqual([])
      await keys(page).locator('[data-look="after"]').click()
      await expect.poll(onLines).toEqual(WORDS)
    })
    await step('kept: the same words are on the slate, once each', async () => {
      await say(page, 'keep it')
      await expect(keys(page)).toHaveCount(0, { timeout: 60000 })
      await expect.poll(held, { timeout: 60000 }).toEqual(WORDS)
      await expect.poll(onLines).toEqual(WORDS)
    })
    done()
  })

  test('a new background is seen before it is kept, a yes does what was offered, and it waits through a reload, a Discard taken back and a lost line', async ({ page }) => {
    const { step, done } = walker(page, `ground-${view}`)
    const DARK = 'rgb(18, 48, 90)'
    /** The color the canvas really has on the page. */
    const ground = () => page.evaluate(() => window.getComputedStyle(window.slate.v2.element).backgroundColor)
    await begin(page, 'member')
    await presented(page, step)
    const plain = await ground()
    await step('the background and the heading, both seen and both said', async () => {
      await say(page, 'make the background dark blue and a bigger heading')
      await expect(card(page).locator('[data-what-changed]')).toContainText('The background is dark blue now', { timeout: 90000 })
      await expect.poll(ground, { timeout: 10000 }).toBe(DARK)
      expect((await seen(page)).notes['preview-over-tb0'].size).toBe(34)
      expect(await page.evaluate(() => window.slate.v2.options.containerStyle?.backgroundColor ?? null), 'nothing is on the slate yet').not.toBe('#12305a')
      await open(page)
    })
    await step('Before is as it was, After the new one', async () => {
      await keys(page).locator('[data-look="before"]').click()
      await expect.poll(ground).toBe(plain)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/ground-${view}-before.png` })
      await keys(page).locator('[data-look="after"]').click()
      await expect.poll(ground).toBe(DARK)
    })
    await step('"yes" to what Slatebox offered does that, and keeps nothing', async () => {
      await say(page, 'is the heading easy to read?')
      await expect(talk(page)).toContainText('Shall I?', { timeout: 90000 })
      await say(page, 'yes')
      await expect(card(page)).toContainText('Only the second step is yellow', { timeout: 90000 })
      await expect(talk(page)).not.toContainText('You asked:')
      expect(await ground()).toBe(DARK)
      await open(page)
    })
    await step('the page is loaded again while it waits: the same one waits in its turn', async () => {
      await page.reload()
      await opened(page)
      await expect(card(page)).toHaveCount(1, { timeout: 30000 })
      await expect.poll(ground, { timeout: 20000 }).toBe(DARK)
      await open(page)
    })
    await step('"never mind" puts it away, "bring it back" has it wait again', async () => {
      await say(page, 'never mind')
      await expect(keys(page)).toHaveCount(0, { timeout: 15000 })
      await expect.poll(ground).toBe(plain)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/ground-${view}-discarded.png` })
      await say(page, 'bring it back')
      await expect.poll(ground, { timeout: 15000 }).toBe(DARK)
      await open(page)
    })
    await step('the line is lost and comes back: it is still there, and "accept" keeps it', async () => {
      await page.evaluate(() => { window.Meteor.disconnect(); setTimeout(() => window.Meteor.reconnect(), 1500) })
      await page.waitForTimeout(1000)
      await expect.poll(() => page.evaluate(() => window.Meteor.status().connected), { timeout: 60000 }).toBe(true)
      await page.waitForTimeout(3000)
      await open(page)
      await say(page, 'accept')
      await expect(keys(page)).toHaveCount(0, { timeout: 60000 })
      await expect.poll(ground, { timeout: 30000 }).toBe(DARK)
      await expect.poll(() => page.evaluate(() => window.slate.v2.options.containerStyle?.backgroundColor ?? null), { timeout: 30000 }).toBe('#12305a')
      await page.waitForTimeout(2500)
      await page.reload()
      await opened(page)
      await expect.poll(ground, { timeout: 30000 }).toBe(DARK)
    })
    done()
  })

  test('words written while it is still being changed are not lost, on a slow line', async ({ page }) => {
    const { step, done } = walker(page, `slow-${view}`)
    await page.routeWebSocket(/\/websocket$/, (socket) => {
      const server = socket.connectToServer(), late = (send) => (frame) => setTimeout(() => { try { send(frame) } catch { /* the page has gone */ } }, 500)
      socket.onMessage(late((frame) => server.send(frame)))
      server.onMessage(late((frame) => socket.send(frame)))
    })
    await begin(page, 'member')
    await presented(page, step)
    await step('two changes one after the other, the second while the first is made', async () => {
      await say(page, 'put the steps in two rows')
      await expect(panel(page).locator('[data-wait-words]')).toBeVisible({ timeout: 20000 })
      await box(page).fill('and a bigger heading')
      await box(page).press('Enter')
      await expect(card(page)).toContainText('The heading is larger', { timeout: 150000 })
      await drawnInRows(page)
      await open(page)
    })
    await step('closed and opened again: the change and the words half written are there', async () => {
      await box(page).fill('and one more')
      await panel(page).getByRole('button', { name: 'Close conversation' }).click()
      await expect(page.locator('[data-preview-bar]').getByRole('button', { name: 'Keep changes' })).toBeVisible()
      await drawnInRows(page)
      await page.locator('[data-preview-bar-open]').click()
      await expect(box(page)).toHaveValue('and one more')
      await drawnInRows(page)
    })
    done()
  })

  // (2026-12-27, on TEST: another border was drawn round the page, the card said "The page gets other colors", and once kept the title
  // was drawn smaller than it had been shown until it was loaded again)
  for (const kind of ['a certificate', 'a certificate on a page']) test(`${kind}: the border people see is gold, it is said so, and what is kept is what was shown`, async ({ page }) => {
    const { step, done } = walker(page, `${/page/.test(kind) ? 'certpage' : 'cert'}-${view}`)
    await begin(page, 'member')
    /** How wide the title's words are drawn, in the slate's own units, as they stand after being made to fit. */
    const title = (id) => page.evaluate((wanted) => { const el = window.slate.v2.getAllNodes().find((node) => node.id === wanted)?.textElement?.node; if (!el) return null; const fit = Number(/scale\(([\d.]+)/.exec(el.getAttribute('transform') ?? '')?.[1] ?? 1); return Math.round(el.getBBox().width * fit) }, id)
    await step('drawn and kept', async () => {
      await say(page, `make me ${kind} for Daniel Osei`)
      await expect(keys(page)).toBeVisible({ timeout: 90000 })
      await key(page, 'Keep changes').click()
      await expect(keys(page)).toHaveCount(0, { timeout: 60000 })
      await expect.poll(() => title('ct'), { timeout: 60000 }).toBeGreaterThan(100)
    })
    let shown = 0
    await step('the border and the title, by their names', async () => {
      await say(page, 'Make the border gold and the title bigger')
      await expect(card(page).locator('[data-what-changed]')).toHaveText('The border is gold now and the title is bigger.', { timeout: 120000 })
      await page.waitForTimeout(1500)
      shown = await title('preview-over-ct')
      expect(shown, 'the title as it is shown').toBeGreaterThan(100)
      await open(page)
    })
    await step('kept: the title is as large as it was shown, at once and after a reload', async () => {
      await key(page, 'Keep changes').click()
      await expect(keys(page)).toHaveCount(0, { timeout: 60000 })
      await page.waitForTimeout(2500)
      const now = await title('ct')
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${/page/.test(kind) ? 'certpage' : 'cert'}-${view}-kept.png` })
      const color = await page.evaluate(() => window.slate.v2.getAllNodes().find(({ id }) => id === 'cb').options.borderColor)
      await expect(box(page), 'the box has the focus').toBeFocused({ timeout: 5000 }).catch((error) => { if (view === '1440') throw error })
      // Undo from the keyboard, the cursor in the empty box
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => page.evaluate(() => window.slate.v2.getAllNodes().find(({ id }) => id === 'cb').options.borderColor), { timeout: 10000 }).toBe('#2f6b3a')
      await page.keyboard.press('ControlOrMeta+Shift+z')
      await expect.poll(() => page.evaluate(() => window.slate.v2.getAllNodes().find(({ id }) => id === 'cb').options.borderColor), { timeout: 10000 }).toBe('#d4af37')
      await page.waitForTimeout(2500)
      await page.reload()
      await opened(page)
      await page.waitForTimeout(2500)
      const later = await title('ct')
      console.log(`     title: shown ${shown}, kept ${now}, after a reload ${later}`)
      expect(color).toBe('#d4af37')
      expect([now, later].map((width) => Math.abs(width - shown) <= 0.02 * shown), `shown ${shown}, kept ${now}, after a reload ${later}`).toEqual([true, true])
    })
    done()
  })

  test('beside a board: a drawing that waits is changed, asked about, taken back, a plain no, kept', async ({ page }) => {
    const { step, done } = walker(page, `board-${view}`)
    await begin(page, 'member')
    await step('a board is made and kept', async () => {
      await say(page, 'Add a retro')
      await expect(keys(page)).toBeVisible({ timeout: 90000 })
      await key(page, 'Keep changes').click()
      await expect(keys(page)).toHaveCount(0, { timeout: 60000 })
      await page.waitForTimeout(2500)
      if (!await panel(page).isVisible()) await page.locator('[data-conversation-toggle]').first().click()
      await expect(box(page)).toBeVisible({ timeout: 30000 })
    })
    await step('a drawing beside it waits, and the box is open', async () => { await say(page, 'draw five steps on global warming beside the board'); await expect(card(page)).toBeVisible({ timeout: 90000 }); await open(page) })
    await step('changed', async () => { await say(page, 'make only the second step yellow'); await expect(panel(page)).toContainText('Only the second step is yellow', { timeout: 90000 }); await open(page) })
    await step('a question', async () => { await say(page, 'why did you do that?'); await expect(talk(page)).toContainText('too small to read from a chair', { timeout: 90000 }); await open(page) })
    await step('a plain no, then one step back', async () => {
      await say(page, 'no')
      await expect(talk(page)).toContainText('What should be different?', { timeout: 10000 })
      await open(page)
      await say(page, 'go back')
      await expect(panel(page)).toContainText('This is the one from before', { timeout: 30000 })
      await open(page)
    })
    await step('kept in words', async () => { await say(page, 'yes, keep it'); await expect(keys(page)).toHaveCount(0, { timeout: 60000 }); await expect.poll(async () => (await kept(page)).length, { timeout: 60000 }).toBe(5) })
    done()
  })

  for (const who of ['guest', 'student']) test(`a ${who}, with no agent of their own: what waits is changed, taken back and kept in words`, async ({ page }) => {
    const { step, done } = walker(page, `${who}-${view}`)
    await begin(page, who)
    await step('a drawing waits, and the box is open', async () => { await say(page, 'Plan → Build → Ship'); await expect(card(page)).toBeVisible({ timeout: 60000 }); await open(page) })
    await step('a note more', async () => { await say(page, 'add a note saying Bring chairs'); await expect(card(page)).toContainText(/Bring chairs|4 notes/, { timeout: 60000 }); await open(page) })
    await step('back, and kept', async () => {
      await say(page, 'go back')
      await expect(card(page)).toContainText('This is the one from before', { timeout: 30000 })
      await say(page, 'yes, keep it')
      await expect(keys(page)).toHaveCount(0, { timeout: 60000 })
      await expect.poll(() => page.evaluate(() => window.slate.v2.getAllNodes().map(({ options }) => options.text).sort()), { timeout: 60000 }).toEqual(['Build', 'Plan', 'Ship'])
    })
    done()
  })
})

test('the keyboard alone: asked, changed, looked at, taken back, kept', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const { step, done } = walker(page, 'keys')
  await begin(page, 'member')
  await presented(page, step)
  const to = async (what) => { for (let i = 0; i < 40; i += 1) { if (await page.evaluate((sel) => Boolean(document.activeElement?.closest(sel)), what)) return; await page.keyboard.press('Shift+Tab') } throw new Error(`${what} was not reached`) }
  const type = async (words) => { await fresh(page); await page.keyboard.type(words); await page.keyboard.press('Enter') }
  await step('changed twice', async () => {
    await box(page).focus()
    await type('put the steps in two rows')
    await expect(card(page)).toContainText('two rows', { timeout: 90000 })
    await type('and a bigger heading')
    await expect(card(page)).toContainText('The heading is larger', { timeout: 90000 })
  })
  await step('Before and After with the arrows', async () => {
    await to('[data-before-after]')
    await page.keyboard.press('ArrowLeft')
    expect(Object.keys((await seen(page)).notes).sort()).toEqual(['tb0', 'tb1', 'tb2', 'tb3', 'tb4'])
    await page.keyboard.press('ArrowRight')
    await drawnInRows(page)
  })
  await step('Undo, and the box has the focus again', async () => {
    await to('[data-undo-change]')
    await page.keyboard.press('Enter')
    await expect(card(page)).toContainText('This is the one from before', { timeout: 30000 })
    await expect(box(page)).toBeFocused({ timeout: 5000 })
  })
  await step('played, and Escape comes back', async () => {
    await to('[data-play-change]')
    await page.keyboard.press('Enter')
    await expect(page.locator('[data-play-preview]')).toBeVisible({ timeout: 60000 })
    await page.waitForTimeout(2500)
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-play-preview]')).toHaveCount(0, { timeout: 15000 })
    await drawnInRows(page)
  })
  await step('kept', async () => {
    await box(page).focus()
    await type('keep it')
    await expect(keys(page)).toHaveCount(0, { timeout: 60000 })
    await expect.poll(async () => (await kept(page)).slice(1).map(([, x, y]) => [x, y]), { timeout: 60000 }).toEqual(Object.values(TWO_ROWS))
  })
  done()
})
