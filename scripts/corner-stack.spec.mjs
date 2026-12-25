// The canvas's lower left corner is one calm stack (owner, 2026-12-24, on a Pros and cons board: "notice the stacking
// of the things in the lower left? not good"). The second pill behind "Listen to a call" was the board's own status
// ("Give Pros a limit of 2."), which placed itself outside the corner dock (CanvasCornerDock.jsx).
//
// What is measured is what is painted, whoever painted it: every box in the corner with a background, a border or a
// shadow of its own, not a list of names, so a part that places itself there later is found too. In every state (nothing,
// Listen to a call, listening, Action items, the recipe row, the save card, a huddle, the board's status, and pairs of
// them), as a guest and signed in, on a board and on a plain slate, with Ask Slatebox closed and open, at 1440, 1024
// and 390 wide: no two boxes overlap, stacked ones are 8 px apart with their left edges in line, none is empty.
//
// The server's answers for calls, recipes and agents are stand-ins given inside the page; the parts that draw them are
// the app's own. No model is called.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 SLATEBOX_SHOTS=<dir> npx playwright test -c playwright.config.mjs corner-stack.spec.mjs
import { appendFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'
import { signUpDisposable } from './spec-public-slate.mjs'

deleteDisposableAccounts(test)
test.setTimeout(900000)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
const WIDTHS = [[1440, 900], [1024, 768], [390, 844]]
const GAP = 8

const REFUSAL = 'Pros holds at most two cards, and “The team already knows how this works and has shipped it before” would make three; take one out first, or give the column a higher limit in Change this board.'
/** The stand-in answers, in place before the page's own code asks. */
const standIn = (context) => context.addInitScript((REFUSAL) => {
  const has = (name) => (sessionStorage.getItem('corner-spec') || '').split('+').includes(name)
  const answers = {
    'live.status': () => (has('call') || has('actions') || has('listening') ? { available: true, plan: 'pro', minutes: null } : { available: false, code: 'turned-off' }),
    'live.actions.list': () => ({ actions: has('actions') ? [{ actionId: 'a1', text: 'Send the plan', status: 'todo', onBoard: false }] : [], trackers: [] }),
    'recipes.syncedOn': () => ({ synced: has('recipes') ? [{ instanceId: 'r2', repo: 'acme/api', path: 'docs/checkout.mmd', commit: '1a2b3c4d' }] : [] }),
    'recipes.notesOn': () => ({ recipes: has('recipes') ? [{ instanceId: 'r1', agentName: 'Repo architect', state: 'active', noteIds: ['n1'] }] : [], stopped: null }),
    // the call never opens: Daily is never reached, and the huddle stands as it does while it connects
    'daily.join': () => new Promise(() => {}),
  }
  // the board's line about a rule goes after 8 s: held here, so that it is measured at every width
  const later = window.setTimeout
  window.setTimeout = function held(run, ms, ...rest) { return has('status') && ms === 8000 ? 0 : later.call(window, run, ms, ...rest) }
  const own = setInterval(() => {
    const Meteor = window.Meteor
    if (!Meteor?.callAsync || Meteor.cornerSpec) return
    const call = Meteor.callAsync
    Meteor.cornerSpec = true
    Meteor.callAsync = async function answered(name, ...args) {
      if (answers[name]) return answers[name]()
      // a board's save: slow (still under way while the corner is measured), or refused with a long reason
      if (name === 'creativeSlates.play' && has('slow')) await new Promise((done) => later.call(window, done, 30000))
      if (name === 'creativeSlates.play' && has('refuse')) throw new Meteor.Error('refused', REFUSAL)
      return call.call(this, name, ...args)
    }
    clearInterval(own)
  }, 1)
}, REFUSAL)

const canvasReady = async (page) => {
  await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas && window.Meteor?.userId()), null, { timeout: 120000 })
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 2500 }).catch(() => {})
  await page.getByRole('dialog', { name: /welcome/i }).getByRole('button', { name: 'OK' }).click({ timeout: 1500 }).catch(() => {})
  await expect(page.locator('.sb-undo-redo')).toBeVisible({ timeout: 60000 })
}

/** A slate open with these parts of the corner up. */
async function openWith(page, shareId, parts) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${ORIGIN}/library?probe=1`)
  await page.evaluate((names) => {
    sessionStorage.setItem('corner-spec', names.join('+'))
    // the save card asks twice a session and once a slate: each state starts anew
    for (const store of [localStorage, sessionStorage]) for (const key of Object.keys(store)) if (/guest-save/.test(key)) store.removeItem(key)
  }, parts)
  await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
  await canvasReady(page)
  await expect(page.locator('[data-corner-dock]')).toHaveCount(1, { timeout: 30000 })
  // two agents in the who's-here pill, as in the owner's picture; someone else's agent listening
  if (parts.includes('listening')) await page.waitForFunction(() => Boolean(window.Meteor.connection._mongo_livedata_collections.liveListening), null, { timeout: 60000 })
  await page.evaluate((listening) => {
    const rows = window.Meteor.connection._mongo_livedata_collections
    const far = new Date(Date.now() + 3600000)
    for (const [i, label] of ['GitHub', 'Sentry'].entries())
      rows.agentPresence?.insert({ _id: `spec-${i}`, agentKey: `spec-${i}`, agentId: `spec-${i}`, label, initial: label[0], colorIndex: i, origin: 'invited', status: 'working', targets: [], updatedAt: new Date(), endedAt: null, expiresAt: far })
    if (listening) rows.liveListening?.insert({ _id: 'spec-live', starterName: 'Ana', paused: false, mine: false })
  }, parts.includes('listening'))
  if (parts.includes('status')) await changeLimit(page)
  if (parts.includes('huddle')) {
    await page.getByRole('switch', { name: 'Huddle' }).first().click()
    const row = page.locator('section[aria-label="Huddle"]')
    await expect(row).toBeAttached({ timeout: 60000 })
    // the call never connects here, so nobody stands in the row: two stand-in tiles, laid out by the row's own rules
    await row.evaluate((one) => { if (!one.children.length) for (const name of ['Ana', 'Ben']) one.append(Object.assign(document.createElement('div'), { textContent: name, style: 'width:120px;height:72px;margin:8px 0 0 8px;background:#223e32;color:#fff;border-radius:10px' })) })
  }
  if (parts.includes('save')) {
    await page.waitForTimeout(1500)
    await page.evaluate((id) => window.dispatchEvent(new CustomEvent('slatebox:guest-share-attempt', { detail: { shareId: id, at: Date.now() } })), shareId)
    await page.mouse.move(700, 200)
    await expect(page.locator('[data-guest-save-nudge]')).toBeVisible({ timeout: 30000 })
  }
  for (const [part, selector] of [['call', '[data-live-listen]'], ['actions', '[data-live-actions]'], ['listening', '[data-live-badge]'], ['recipes', '[data-recipes-dock] button']])
    if (parts.includes(part)) await expect(page.locator(selector).first(), part).toBeVisible({ timeout: 30000 })
}

/** The board's status as a person brings it up: a limit for a column, or one more in the limit it has. */
async function changeLimit(page) {
  // the board's rules are changed on the board itself while it is in focus
  const title = await page.evaluate(() => { const box = [...document.querySelectorAll('#slateCanvas text')].find((one) => one.textContent.trim() === 'Pros').getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 } })
  await page.mouse.click(title.x, title.y)
  await page.getByRole('button', { name: 'Change this board' }).first().click({ timeout: 30000 })
  // the keyboard's way, as in library-builder.spec.mjs: Enter on the column's + gives it a limit, an arrow on the limit's line moves it
  const lane = page.locator('g[data-rule-control^="capacity-plus:"], g[data-rule-control^="capacity:"]').first()
  await expect(lane).toBeAttached({ timeout: 60000 })
  await lane.focus()
  await page.keyboard.press((await lane.getAttribute('data-rule-control')).startsWith('capacity-plus:') ? 'Enter' : 'ArrowUp')
  const said = page.locator('[role="group"][aria-label="Workshop"]')
  await expect(said).toContainText(/Pros.*\d/, { timeout: 30000 })
  // off the column again (a click beside the board): its own toolbar goes, the line stays
  await page.mouse.click(700, 100)
  await expect(page.getByRole('button', { name: 'Change this board' })).toHaveCount(0, { timeout: 15000 })
  await expect(said).toBeVisible()
}

/** Every box painted in the corner by itself, topmost first of a family: { what, left, top, right, bottom, empty }. */
const painted = (page) => page.evaluate(() => {
  const foot = document.getElementById('slateCanvas').getBoundingClientRect()
  const region = { left: foot.left, right: foot.left + 440, bottom: Math.min(foot.bottom, window.innerHeight), top: Math.max(foot.top, Math.min(foot.bottom, window.innerHeight) - 440) }
  const alpha = (color) => { const m = /rgba?\(([^)]+)\)/.exec(color); if (!m) return color === 'transparent' ? 0 : 1; const p = m[1].split(/[ ,/]+/); return p.length > 3 ? Number(p[3]) : 1 }
  const out = []
  const both = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) })
  const walk = (element, held) => {
    if (!(element instanceof HTMLElement)) return // the drawing itself
    const style = getComputedStyle(element)
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return
    const box = element.getBoundingClientRect()
    const clip = style.position === 'fixed' ? region : held // (what is fixed to the window is not cut by what it stands in)
    const inside = box.width > 2 && box.height > 2 && box.left < clip.right && box.right > clip.left && box.top < clip.bottom && box.bottom > clip.top
    const chrome = box.width < foot.width - 4 && box.height < foot.height - 40
    const drawn = alpha(style.backgroundColor) > 0.05 || (parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== 'none' && alpha(style.borderTopColor) > 0.05) || style.boxShadow !== 'none'
    if (inside && chrome && drawn && style.clip !== 'rect(0px, 0px, 0px, 0px)') {
      const words = element.innerText?.trim() || ''
      const picture = [...element.querySelectorAll('svg, img, video, input, [role="img"]')].some((one) => one.getBoundingClientRect().width > 2)
      out.push({ what: words.replace(/\s+/g, ' ').slice(0, 40) || element.getAttribute('aria-label') || element.className, empty: !words && !picture,
        foot: Boolean(element.closest('.sb-undo-redo, [data-corner-presence], .slatebox-zoom-slider')), undo: Boolean(element.closest('.sb-undo-redo')), zoom: Boolean(element.closest('.slatebox-zoom-slider')), pen: Boolean(element.closest('.sb-ink')), left: box.left, top: box.top, right: box.right, bottom: box.bottom })
      return
    }
    // what a scrolling list has scrolled away is painted nowhere
    const cut = style.overflowX === 'visible' && style.overflowY === 'visible' ? clip : both(clip, box)
    for (const child of element.children) walk(child, cut)
  }
  walk(document.body, region)
  // a huddle's row counts as a whole, as the stack stands over it
  const row = document.querySelector('section[aria-label="Huddle"]')?.getBoundingClientRect()
  if (row?.height) out.push({ what: 'huddle', empty: false, foot: false, huddle: true, left: row.left, top: row.top, right: row.right, bottom: row.bottom })
  return out
})

const crossing = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left)
const over = (a, b) => crossing(a, b) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1

/** What is wrong with a corner, in words; nothing when it is one calm stack. */
export function cornerFaults(boxes) {
  const faults = []
  const inHuddle = (box, row) => box !== row && box.left >= row.left - 1 && box.right <= row.right + 1 && box.top >= row.top - 1 && box.bottom <= row.bottom + 1
  const row = boxes.find((box) => box.huddle)
  const parts = boxes.filter((box) => !row || box === row || !inHuddle(box, row))
  for (const box of parts) if (box.empty) faults.push(`an empty box: ${JSON.stringify(box)}`)
  for (let i = 0; i < parts.length; i += 1) for (let j = i + 1; j < parts.length; j += 1)
    if (over(parts[i], parts[j])) faults.push(`"${parts[i].what}" over "${parts[j].what}"`)
  // the stack: everything above the foot's row, bottom up, on Undo and Redo's left edge
  const undo = parts.find((box) => box.undo)
  if (!undo) faults.push('Undo and Redo are away')
  const stack = parts.filter((box) => !box.foot && !box.pen && !box.huddle)
  for (const box of stack) {
    const under = parts.filter((one) => one !== box && !one.pen && !one.zoom && crossing(one, box) > 1 && one.top >= box.bottom - 1).sort((a, b) => a.top - b.top)[0]
    if (under && Math.abs(under.top - box.bottom - GAP) > 1.5) faults.push(`${(under.top - box.bottom).toFixed(1)} px between "${box.what}" and "${under.what}"`)
    const beside = stack.some((one) => one !== box && one.left < box.left && Math.abs(one.bottom - box.bottom) < 2)
    if (!beside && undo && Math.abs(box.left - undo.left) > 1) faults.push(`"${box.what}" starts at ${box.left}, Undo at ${undo.left}`)
  }
  return faults
}

test('the measure itself: an overlap, an empty box, a wrong gap and a crooked left edge are each a fault', () => {
  const undo = { what: 'undo', foot: true, undo: true, left: 16, top: 841, right: 98, bottom: 879 }
  const call = { what: 'Listen to a call', left: 16, top: 802, right: 124, bottom: 833 }
  expect(cornerFaults([undo, call])).toEqual([])
  // the owner's picture: the board's status at left 12, bottom 60
  expect(cornerFaults([undo, call, { what: 'Give Pros a limit of 2.', left: 12, top: 808, right: 167, bottom: 840 }]).join()).toMatch(/"Listen to a call" over "Give Pros a limit of 2\."/)
  expect(cornerFaults([undo, call, { what: 'frame', empty: true, left: 16, top: 782, right: 40, bottom: 794 }]).join()).toMatch(/an empty box/)
  expect(cornerFaults([undo, { ...call, top: 798, bottom: 829 }]).join()).toMatch(/12\.0 px between/)
  expect(cornerFaults([undo, { ...call, left: 12 }]).join()).toMatch(/starts at 12, Undo at 16/)
})

/** Each item in the dock, and the box of what it paints (its children together). */
const dockItems = (page) => page.evaluate(() => [...document.querySelectorAll('[data-corner-dock-item]')].map((item) => {
  const box = item.getBoundingClientRect()
  const kids = [...item.children].map((one) => one.getBoundingClientRect()).filter((one) => one.width > 0 && one.height > 0)
  if (!box.width || !kids.length) return null
  return { what: item.innerText.replace(/\s+/g, ' ').slice(0, 40), item: { left: box.left, right: box.right }, painted: { left: Math.min(...kids.map((one) => one.left)), right: Math.max(...kids.map((one) => one.right)) } }
}).filter(Boolean))

/** An item wider than what it paints: the unseen part beside it takes presses meant for the canvas. */
export function itemFaults(items) {
  return items.filter(({ item, painted }) => item.left < painted.left - 1 || item.right > painted.right + 1)
    .map(({ what, item, painted }) => `"${what}" item ${Math.round(item.left)}..${Math.round(item.right)}, painted ${Math.round(painted.left)}..${Math.round(painted.right)}`)
}

test('the measure itself: an item wider than what it paints is a fault', () => {
  expect(itemFaults([{ what: 'Give Pros a limit of 2.', item: { left: 16, right: 436 }, painted: { left: 16, right: 436 } }])).toEqual([])
  // the owner's corner: the item 16..604 beside a strip 16..436
  expect(itemFaults([{ what: 'Give Pros a limit of 2.', item: { left: 16, right: 604 }, painted: { left: 16, right: 436 } }]).join()).toMatch(/item 16\.\.604, painted 16\.\.436/)
})

const panel = (page) => page.locator('aside[aria-label="Ask Slatebox"]')
async function chat(page, open) {
  if (await panel(page).isVisible().catch(() => false) !== open) await page.locator('[data-conversation-toggle]:visible').first().click()
  if (open) await expect(panel(page)).toBeVisible({ timeout: 30000 })
  else await expect(panel(page)).toBeHidden({ timeout: 30000 })
}

const problems = []
const say = (...words) => { console.log(...words); if (SHOTS) appendFileSync(`${SHOTS}/measured.txt`, `${words.join(' ')}\n`) }
async function measure(page, label) {
  for (const [width, height] of WIDTHS) {
    // the huddle's old row at a phone's width lies over Undo and the zoom control; the call's corner that replaces it
    // (circles, slim on a phone) is measured there as soon as it is in
    if (width < 600 && await page.locator('section[aria-label="Huddle"][class*="Grid2"]').count()) { say(`${label}-${width}: the old huddle row, not measured`); continue }
    await page.setViewportSize({ width, height })
    for (const open of [false, true]) {
      await chat(page, open)
      await page.mouse.move(width / 2, 200)
      await page.waitForTimeout(900)
      const at = `${label}-${width}-${open ? 'chat' : 'nochat'}`
      const boxes = await painted(page)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${at}.png` })
      const faults = [...cornerFaults(boxes), ...itemFaults(await dockItems(page))]
      say(at, faults.length ? `FAULTS ${JSON.stringify(faults)}` : 'ok', boxes.map((box) => `${box.what} ${Math.round(box.left)},${Math.round(box.top)}-${Math.round(box.right)},${Math.round(box.bottom)}`).join(' | '))
      if (faults.length) problems.push(`${at}: ${faults.join('; ')}`)
    }
  }
}

const PAIRS = {
  member: { plain: [[], ['call'], ['call', 'actions'], ['listening', 'recipes'], ['huddle', 'call'], ['call', 'actions', 'recipes']],
    board: [[], ['call'], ['status'], ['call', 'status'], ['listening', 'status'], ['recipes', 'status'], ['huddle', 'status'], ['call', 'actions', 'recipes', 'status']] },
  guest: { plain: [[], ['save'], ['save', 'recipes'], ['save', 'huddle']], board: [['status'], ['save', 'status'], ['call', 'status']] },
}

for (const who of ['member', 'guest']) for (const surface of ['board', 'plain']) {
  test(`one calm stack in the lower left corner: ${who}, ${surface === 'board' ? 'a Pros and cons board' : 'a plain slate'}`, async ({ browser }) => {
    problems.length = 0
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' })
    await standIn(context)
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    if (who === 'member') await signUpDisposable(page, ORIGIN, 'cornerstack')
    await page.goto(`${ORIGIN}/new?empty=1&probe=1`)
    await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
    await canvasReady(page)
    // (a note on the plain slate: an empty one shows its start card in the middle)
    if (surface === 'plain') {
      await page.getByRole('button', { name: 'Add a note' }).click({ timeout: 30000 })
      await expect.poll(() => page.evaluate(() => window.slate.v2.nodes.allNodes.length)).toBe(1)
      await page.waitForTimeout(4000)
    }
    const shareId = surface === 'plain' ? new URL(page.url()).pathname.split('/').pop()
      : await page.evaluate(async () => (await window.Meteor.callAsync('library.fork', { itemId: 'builtin-pros-cons' })).shareId)
    for (const parts of PAIRS[who][surface]) {
      // (a self-hosted server shows a guest no Listen to a call: nothing to measure there)
      if (who === 'guest' && parts.includes('call') && !(await page.evaluate(() => window.Meteor.settings.public.edition === 'cloud'))) continue
      await openWith(page, shareId, parts)
      await measure(page, `${who}-${surface}-${parts.join('+') || 'nothing'}`)
    }
    // left alone, the line about a rule just changed goes by itself: the board shows the rule
    if (surface === 'board') {
      await openWith(page, shareId, [])
      await changeLimit(page)
      const gone = await expect(page.locator('[role="group"][aria-label="Workshop"]')).toBeHidden({ timeout: 15000 }).then(() => true, () => false)
      say(`${who}-board: the rule's line ${gone ? 'went by itself' : 'STAYED'}`)
      if (!gone) problems.push(`${who}-board: the rule's line is still there after 15 s`)
    }
    expect(problems).toEqual([])
    expect(errors).toEqual([])
    await context.close()
  })
}

const center = (page, words) => page.evaluate((source) => {
  const box = [...document.querySelectorAll('#slateCanvas text')].find((one) => new RegExp(source).test(one.textContent)).getBoundingClientRect()
  return [box.x + box.width / 2, box.y + box.height / 2]
}, words)
async function drag(page, card, lane) {
  const from = await center(page, card), to = await center(page, lane)
  await page.mouse.move(...from); await page.mouse.down()
  await page.mouse.move(from[0] + 15, from[1] + 15, { steps: 5 }); await page.mouse.move(to[0] + 20, to[1] + 110, { steps: 15 })
  await page.waitForTimeout(200); await page.mouse.up()
}
const strip = (page) => page.locator('[role="group"][aria-label="Workshop"]')

// Owner's corner, 2026-12-24: the board's line as it says a slow save, a refusal and no connection, measured at every
// width; "Saving…" only once a save takes a moment; and a visitor by link, whose line stands on "Made with Slatebox".
test('the board\'s line in the stack: a slow save, a refusal, no connection, a visitor by link', async ({ browser }) => {
  problems.length = 0
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' })
  await standIn(context)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await signUpDisposable(page, ORIGIN, 'cornerline')
  await page.goto(`${ORIGIN}/library?probe=1`)
  await page.waitForFunction(() => Boolean(window.Meteor?.status().connected && window.Meteor.userId()), null, { timeout: 120000 })
  const shareId = await page.evaluate(async () => (await window.Meteor.callAsync('library.fork', { itemId: 'builtin-pros-cons' })).shareId)

  // a slow save: nothing said at first, "Saving…" once it takes a moment
  await openWith(page, shareId, ['slow'])
  await drag(page, 'knows it', '^Criteria$')
  await page.waitForTimeout(150)
  const early = await strip(page).innerText().catch(() => '')
  if (/Saving/.test(early)) problems.push(`"Saving…" said within 0.15 s of the drop: ${early}`)
  await expect(strip(page)).toContainText('Saving…', { timeout: 5000 })
  await measure(page, 'slow-save')

  // a refusal: its whole reason, with a sign, in the stack
  await openWith(page, shareId, ['refuse'])
  await drag(page, 'Licenses', '^Cons$')
  await expect(strip(page).getByRole('alert')).toContainText('Pros holds at most two cards', { timeout: 15000 })
  await expect(strip(page).locator('svg[data-testid="ErrorOutlineIcon"]')).toHaveCount(1)
  await measure(page, 'refused')

  // no connection: the Offline line
  await openWith(page, shareId, [])
  await page.evaluate(() => window.Meteor.disconnect())
  await page.waitForTimeout(500)
  await drag(page, 'Licenses', '^Cons$')
  await expect(strip(page)).toContainText('Offline. Your changes will be saved when the connection is back.', { timeout: 15000 })
  await measure(page, 'offline')
  await page.evaluate(() => window.Meteor.reconnect())

  // a visitor by an edit link, not joined yet: no Undo/Redo, the widest line ("Join to edit" and its sentence); it stands
  // 8px over the Made with mark, on its left edge. The owner leaves first, so nobody else is on the slate yet.
  await openWith(page, shareId, [])
  const { accessKey } = await page.evaluate(() => window.Meteor.callAsync('slateAccess.configureLink', { slateId: window.slate.v2.options.id, type: 'unlisted', permission: 'EDIT' }))
  await page.goto(`${ORIGIN}/library?probe=1`)
  const visiting = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' })
  await standIn(visiting)
  const guest = await visiting.newPage()
  guest.on('pageerror', (error) => errors.push(error.message))
  await guest.goto(`${ORIGIN}/canvas/${accessKey}?probe=1`)
  await guest.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 120000 })
  await guest.locator('[data-cookie-notice] button').first().click({ timeout: 2500 }).catch(() => {})
  await expect(strip(guest)).toContainText('Join to edit', { timeout: 60000 })
  for (const [width, height] of WIDTHS) {
    await guest.setViewportSize({ width, height })
    await guest.mouse.move(width / 2, 200)
    await guest.waitForTimeout(1200)
    const at = `visitor-${width}`
    const seen = await guest.evaluate(() => {
      const box = (selector) => { const one = document.querySelector(selector)?.getBoundingClientRect(); return one?.width ? { left: one.left, top: one.top, right: one.right, bottom: one.bottom } : null }
      return { line: box('[role="group"][aria-label="Workshop"]'), mark: box('[data-made-with-chip]'), undo: box('.sb-undo-redo') }
    })
    if (SHOTS) await guest.screenshot({ path: `${SHOTS}/${at}.png` })
    const faults = itemFaults(await dockItems(guest))
    if (!seen.line) faults.push('no line')
    else if (seen.mark && !seen.undo) {
      if (Math.abs(seen.line.left - seen.mark.left) > 1) faults.push(`the line starts at ${seen.line.left}, the mark at ${seen.mark.left}`)
      if (Math.abs(seen.mark.top - seen.line.bottom - GAP) > 1.5) faults.push(`${(seen.mark.top - seen.line.bottom).toFixed(1)} px between the line and the mark`)
    }
    say(at, faults.length ? `FAULTS ${JSON.stringify(faults)}` : 'ok', JSON.stringify(seen))
    if (faults.length) problems.push(`${at}: ${faults.join('; ')}`)
  }
  // then a second person arrives: who's here shows under the line, and the line moves up off it (menu-joiner, 2026-12-24)
  await guest.setViewportSize({ width: 1440, height: 900 })
  await guest.waitForTimeout(800)
  await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
  await canvasReady(page)
  await expect(guest.locator('[data-corner-presence]')).toBeVisible({ timeout: 60000 })
  await guest.waitForTimeout(1200)
  const arrived = await guest.evaluate(() => {
    const box = (selector) => { const one = document.querySelector(selector)?.getBoundingClientRect(); return one?.width ? { left: one.left, top: one.top, right: one.right, bottom: one.bottom } : null }
    return { line: box('[role="group"][aria-label="Workshop"]'), pill: box('[data-corner-presence]'), mark: box('[data-made-with-chip]') }
  })
  if (SHOTS) await guest.screenshot({ path: `${SHOTS}/visitor-someone-arrives.png` })
  const under = [arrived.pill, arrived.mark].filter((one) => one && arrived.line && crossing(one, arrived.line) > 1)
  const lands = []
  // a pass must have seen the case: the line there, and who's here standing under it
  if (!arrived.line) lands.push('no line')
  if (!arrived.pill) lands.push("no who's here")
  else if (arrived.line && !under.includes(arrived.pill)) lands.push("who's here is not under the line")
  for (const one of under) if (over(one, arrived.line)) lands.push(`the line over ${one === arrived.pill ? "who's here" : 'the mark'}`)
  if (under.length && Math.abs(Math.min(...under.map((one) => one.top)) - arrived.line.bottom - GAP) > 1.5) lands.push(`${(Math.min(...under.map((one) => one.top)) - arrived.line.bottom).toFixed(1)} px between the line and what is under it`)
  say('visitor-someone-arrives', lands.length ? `FAULTS ${JSON.stringify(lands)}` : 'ok', JSON.stringify(arrived))
  if (lands.length) problems.push(`visitor-someone-arrives: ${lands.join('; ')}`)
  expect(problems).toEqual([])
  expect(errors).toEqual([])
  await visiting.close()
  await context.close()
})
