// Joining a smart board is one step from the visitor's view: from the moment they may edit, the + dock is where it stays,
// a press on it opens a dock that stays open, the first note reaches the owner live, and the page never leaves the slate.
//
// TEST suite reds 2026-12-14..17 (join-live-sync 'a note added the moment Join to edit lands', 6 of 60 runs): the + dock
// showed in the window's corner, and Ask Slatebox took the canvas's right side about 0.3 s later (its first draw waited a
// turn for its chunk, React.lazy): the dock, fixed to the canvas's corner, moved 344 px left with the pointer still where
// it was, the pointer was no longer over it, and it shut. The Note click then timed out. Every red press was at the
// window's corner, every green one at the canvas's. (The 'This slate is private' page in those reports was taken after
// the spec's clean-up had deleted the owner, and with them the slate, not during the join.)
//
// For each way in, a smart board (the team board from the library) shared by an edit link, unlisted (shared link) and
// public, opened at 1440 by a guest (who presses Join to edit) and by a member (signed in, who edits at once). The
// visitor presses + the moment it shows and Note straight after, as a person does, and the test checks:
//   - the + dock never moves once shown (each animation frame, from the first byte on);
//   - the dock opened by that press stays open until Note is pressed;
//   - the note reaches the owner's open page live;
//   - the page stays on the slate: no other address, no 'This slate is private'.
//
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:18741 SLATEBOX_CLEANUP_LOG=<file> npx playwright test join-race.spec.mjs
// Against test.slatebox.com, add ?probe=1 pages and the slatebox-probe user agent with SLATEBOX_PROBE=1.
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'
import { TEAM_CARD } from './team-board-card.mjs'

deleteDisposableAccounts(test)
test.setTimeout(240000)
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const PROBE = process.env.SLATEBOX_PROBE === '1'
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36' + (PROBE ? ' slatebox-probe' : '')
const desktop = { viewport: { width: 1440, height: 900 }, userAgent: UA }
const withProbe = (url) => (PROBE ? url + (url.includes('?') ? '&' : '?') + 'probe=1' : url)
// How long a note may take to reach the other screen. Live is well under a second; a reload never comes.
const LIVE_MS = 15000
const PLUS = /^Slatebox - quickly add a node$/

// From the first byte: where the + dock's corner is each frame, whether its actions are shown, and whether the page
// shows 'This slate is private'.
function watchDock() {
  const seen = window.__dock = { first: null, frames: [], moves: [], closes: [], opened: 0, privateShown: false }
  const sample = () => {
    // The dock's corner, from the first frame its + is drawn whole (it grows in from nothing, 56 px): one a person can
    // press. The dock is fixed by its right and bottom edges (opening grows it up and to the left, and the + grows a
    // little under the pointer). Its first 0.4 s it is hidden on purpose, while Ask Slatebox takes its place (main.css,
    // sb-zoom-wait): nobody sees or presses it then. A frame read here comes before the browser lays the page out for it.
    const dock = document.querySelector('.sb-add-dock')
    const box = dock?.getBoundingClientRect()
    const plus = document.querySelector('.sb-add-dock .MuiSpeedDial-fab')?.getBoundingClientRect().width ?? 0
    if (plus >= 48 && getComputedStyle(dock).visibility !== 'hidden') seen.whole = true
    if (box && box.width && seen.whole) {
      const at = { right: Math.round(box.right), bottom: Math.round(box.bottom) }
      if (seen.frames.length < 12) seen.frames.push({ ...at, t: Math.round(performance.now()), plus: Math.round(plus) })
      if (!seen.first) seen.first = at
      else if (Math.abs(at.right - seen.first.right) > 1 || Math.abs(at.bottom - seen.first.bottom) > 1) {
        if (seen.moves.length < 20) seen.moves.push({ ...at, t: Math.round(performance.now()) })
      }
      const actions = document.querySelector('.sb-add-dock .MuiSpeedDial-actions')
      const open = Boolean(actions && !actions.classList.contains('MuiSpeedDial-actionsClosed'))
      if (open && !seen.isOpen) seen.opened++
      if (!open && seen.isOpen && !seen.picked) seen.closes.push(Math.round(performance.now()))
      seen.isOpen = open
    }
    if (!seen.privateShown && [...document.querySelectorAll('[role=dialog] h2')].some((h) => /This slate is private/.test(h.textContent || ''))) seen.privateShown = true
    requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
  // Note pressed: the dock shuts because a note was added, which is not the dock shutting under the person.
  addEventListener('pointerdown', (event) => { if (event.target?.closest?.('[aria-label="stickyNote"]')) seen.picked = true }, true)
}

async function ready(page) {
  await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').click({ timeout: 3000 }).catch(() => {})
  await page.getByRole('dialog', { name: /welcome/i }).getByRole('button', { name: 'OK' }).click({ timeout: 2500 }).catch(() => {})
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 1500 }).catch(() => {})
}
const noteIds = (page) => page.evaluate(() => (window.slate.v2.nodes.allNodes || []).map((node) => node.options?.id ?? node.id))
const hasNote = (page, id) => page.evaluate((nid) => Boolean(window.slate.v2.nodes.one(nid)), id)

/** A member: a throwaway account on the reserved .invalid domain, signed in on a fresh context. */
async function member(browser, name) {
  const context = await browser.newContext(desktop)
  await context.addInitScript(watchDock)
  // A returning member has answered the cookie notice. The canvas keeps 80 px at its foot while the notice is up, so
  // answering it on the slate moves the canvas's corner, and the dock with it. /login never shows the notice (it is drawn
  // outside Main.jsx), so a press on it there answered nothing: ready() pressed it on the slate, and the test failed
  // whenever the dock had shown first (TEST suite red 2026-12-22: 812, then 892 px).
  await context.addCookies([{ name: 'CookieConsent', value: 'true', url: ORIGIN }])
  const page = await context.newPage()
  await page.goto(withProbe(ORIGIN + '/login'))
  await page.waitForFunction(() => window.Accounts && window.Meteor.status().connected, null, { timeout: 90000 })
  await page.evaluate((credentials) => new Promise((resolve, reject) => window.Accounts.createUser(credentials, (error) => (error ? reject(new Error(error.reason || error.message)) : resolve()))),
    { email: `join-race-${name}-${randomBytes(6).toString('hex')}@slatebox.invalid`, password: randomBytes(20).toString('hex'), profile: { firstName: 'Join', lastName: 'Race' } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()), null, { timeout: 30000 })
  // Signed in, /login goes home by itself. That is over before a test watches where its page goes: a late one was read
  // as leaving the slate (2026-12-24).
  await page.waitForURL((url) => url.pathname !== '/login', { timeout: 30000 })
  return page
}

/** The owner's smart board, shared by an edit link of `kind` (unlisted: a shared link; public), open on the owner's page. */
async function ownersBoard(browser, kind) {
  const owner = await member(browser, 'owner')
  const made = await owner.evaluate(() => window.Meteor.callAsync('library.fork', { itemId: 'builtin-team-board' }))
  await owner.goto(withProbe(ORIGIN + '/canvas/' + made.shareId))
  await ready(owner)
  await owner.waitForFunction((id) => Boolean(window.slate.v2.nodes.one(id)), TEAM_CARD, { timeout: 60000 })
  const slateId = await owner.evaluate(() => window.slate.v2.options.id)
  const { accessKey } = await owner.evaluate(([id, type]) => window.Meteor.callAsync('slateAccess.configureLink', { slateId: id, type, permission: 'EDIT' }), [slateId, kind])
  expect(accessKey, `the ${kind} edit link's key`).toMatch(/^[A-Za-z0-9]+$/)
  return { owner, link: withProbe(ORIGIN + '/canvas/' + accessKey), key: accessKey }
}

/** Press + the moment it shows, then Note straight away: the new note's id. */
async function addNoteAtOnce(page, owner, hold) {
  // what is on the board is asked of the owner's page: here its notes may still be arriving
  const before = new Set(await noteIds(owner))
  const plus = page.getByRole('button', { name: PLUS })
  await plus.waitFor({ state: 'visible', timeout: 30000 })
  await plus.click({ timeout: 5000, delay: hold })
  await page.evaluate(() => { window.__dock.pressedAt = Math.round(performance.now()) })
  // A person reaches for Note at once: the dock their press opened is still open, Note under their pointer.
  await page.locator('[aria-label="stickyNote"]').first().click({ timeout: 5000 })
  let made = null
  await expect.poll(async () => { made = (await noteIds(page)).find((id) => !before.has(id)) ?? null; return made }, { timeout: 15000 }).not.toBeNull()
  return made
}

async function checkOneStep({ owner, visitor, key, errors, left, hold }) {
  const fromVisitor = await addNoteAtOnce(visitor, owner, hold)
  await expect.poll(() => hasNote(owner, fromVisitor), { timeout: LIVE_MS, message: "the visitor's first note reaches the owner live" }).toBe(true)
  const dock = await visitor.evaluate(() => window.__dock)
  expect(dock.moves, `the + dock stays where it first showed (first frames ${JSON.stringify(dock.frames)})`).toEqual([])
  expect(dock.closes, 'the dock the press opened stays open until Note').toEqual([])
  expect(dock.privateShown, "no 'This slate is private'").toBe(false)
  expect(left, 'the page stays on the slate').toEqual([])
  expect(new URL(visitor.url()).pathname).toBe('/canvas/' + key)
  expect(errors).toEqual([])
}

function watchPage(page, key) {
  const errors = []
  const left = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame() && !new URL(frame.url()).pathname.startsWith('/canvas/' + key)) left.push(frame.url())
  })
  return { errors, left }
}

for (const kind of ['unlisted', 'public']) {
  // A quick tap on one link, a press held as long as a person's on the other: the focus a press gives opens the dock
  // before it is let go, and letting go shut it again (2026-12-22).
  const hold = kind === 'public' ? 90 : 0
  const how = kind === 'unlisted' ? 'a shared edit link' : 'a public edit link'

  test(`a guest who presses Join to edit on ${how} adds a note at once, with no move, no shut dock, no detour (1440)`, async ({ browser }) => {
    const { owner, link, key } = await ownersBoard(browser, kind)
    const context = await browser.newContext(desktop)
    await context.addInitScript(watchDock)
    const visitor = await context.newPage()
    const { errors, left } = watchPage(visitor, key)
    await visitor.goto(link)
    await ready(visitor)
    await visitor.waitForFunction((id) => Boolean(window.slate.v2.nodes.one(id)), TEAM_CARD, { timeout: 60000 })
    expect(await visitor.evaluate(() => window.Meteor.userId())).toBeNull()
    // View only until they join: no + dock yet.
    await expect(visitor.getByRole('button', { name: PLUS })).toHaveCount(0)
    await visitor.getByRole('button', { name: 'Join to edit' }).click({ timeout: 30000 })
    await checkOneStep({ owner, visitor, key, errors, left, hold })
  })

  test(`a member who opens ${how} adds a note at once, with no move, no shut dock, no detour (1440)`, async ({ browser }) => {
    const { owner, link, key } = await ownersBoard(browser, kind)
    const visitor = await member(browser, 'visitor')
    const { errors, left } = watchPage(visitor, key)
    await visitor.goto(link)
    await visitor.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
    // One look, no wait (the notice is drawn in the same render as the canvas's page), and no ready(): it waits seconds
    // for what a member is not asked, and a dock that shuts under an early press would go unseen.
    expect(await visitor.locator('[data-cookie-notice]').count(), 'a member who answered the cookie notice is not asked again').toBe(0)
    await checkOneStep({ owner, visitor, key, errors, left, hold })
    // A member edits a board on its edit link at once: there was nothing to join.
    await expect(visitor.getByRole('button', { name: 'Join to edit' })).toHaveCount(0)
  })
}

const dockOpen = (page) => page.evaluate(() => !document.querySelector('.sb-add-dock .MuiSpeedDial-actions').classList.contains('MuiSpeedDial-actionsClosed'))
/** The dock is as `open` says, and still is a moment later: a press that shuts what it opened does so on its release. */
async function staysOpen(page, open, message) {
  await expect.poll(() => dockOpen(page), { timeout: 5000, message }).toBe(open)
  await page.waitForTimeout(600)
  expect(await dockOpen(page), message).toBe(open)
}

test('the + opens on one press and shuts on the next, by mouse, finger and keyboard; a double click leaves it open (1440)', async ({ browser }) => {
  const { owner, link } = await ownersBoard(browser, 'public')
  const plus = owner.getByRole('button', { name: PLUS })
  for (const hold of [0, 90, 600]) {
    await plus.click({ delay: hold })
    await staysOpen(owner, true, `a press of ${hold} ms opens the dock`)
    await plus.click({ delay: hold })
    await staysOpen(owner, false, `the next press of ${hold} ms shuts it`)
  }
  await plus.dblclick()
  await staysOpen(owner, true, 'a double click leaves the dock open')
  await plus.press('Enter')
  await staysOpen(owner, false, 'Enter shuts it')
  await plus.press('Space')
  await staysOpen(owner, true, 'Space opens it')
  await plus.press('Enter')
  await staysOpen(owner, false, 'Enter shuts it again')

  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true })
  await context.addCookies([{ name: 'CookieConsent', value: 'true', url: ORIGIN }])
  const tablet = await context.newPage()
  await tablet.goto(link)
  await ready(tablet)
  await tablet.getByRole('button', { name: 'Join to edit' }).tap({ timeout: 30000 })
  const fab = tablet.getByRole('button', { name: PLUS })
  await fab.waitFor({ state: 'visible', timeout: 30000 })
  await fab.tap()
  await staysOpen(tablet, true, 'a finger opens the dock')
  await fab.tap()
  await staysOpen(tablet, false, 'the next tap shuts it')
})
