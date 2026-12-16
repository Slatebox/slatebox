// An owner shares a board's edit link; a teammate opens it in a fresh browser and presses Join to edit
// (launch dress rehearsal, 2026-12-05: the teammate's note was saved but never reached the owner's open page
// until the owner reloaded; owner to teammate was instant). The visitor's screen joined the slate's relay room
// before they joined, with a read token, and kept it: the relay took none of their edits. Now each new note
// reaches the other screen live, both ways, with no reload: on a smart board at 1440, on a phone (Edit, then
// Join to edit, with a note added straight away too), and, as a check that nothing else broke, on a plain slate's edit link, where a guest edits
// without joining; there a guest also drags a note and the owner sees it move.
//
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:18741 SLATEBOX_CLEANUP_LOG=<file> npx playwright test join-live-sync.spec.mjs
// Against test.slatebox.com, add ?probe=1 pages and the slatebox-probe user agent with SLATEBOX_PROBE=1.
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
test.setTimeout(300000)
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const PROBE = process.env.SLATEBOX_PROBE === '1'
const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36' + (PROBE ? ' slatebox-probe' : '')
const PHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' + (PROBE ? ' slatebox-probe' : '')
const q = PROBE ? '?probe=1' : ''
// How long a note may take to reach the other screen. Live is well under a second; a reload never comes.
const LIVE_MS = 15000
// How long the phone case holds the answer to the join's token ask (TEST took about this long on a phone).
const TOKEN_LATENCY_MS = 4000

const desktop = { viewport: { width: 1440, height: 900 }, userAgent: DESKTOP_UA }
const phone = { viewport: { width: 390, height: 844 }, userAgent: PHONE_UA, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }

async function ready(page) {
  await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').click({ timeout: 3000 }).catch(() => {})
  await page.getByRole('dialog', { name: /welcome/i }).getByRole('button', { name: 'OK' }).click({ timeout: 2500 }).catch(() => {})
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 1500 }).catch(() => {})
}
const noteIds = page => page.evaluate(() => (window.slate.v2.nodes.allNodes || []).map(node => node.options?.id ?? node.id))
const hasNote = (page, id) => page.evaluate(id => Boolean(window.slate.v2.nodes.one(id)), id)

/** Add a note the way a person does (the quick-add button, then a sticky note) and answer its id. */
async function addNote(page) {
  const before = new Set(await noteIds(page))
  const add = page.getByRole('button', { name: /^(Slatebox - quickly add a node|\+ Add|Add)$/ }).first()
  await add.click({ timeout: 15000 })
  // The + menu's sticky note on a wide screen; the Add sheet's Note on a phone.
  await page.locator('[aria-label="stickyNote"],[title="stickyNote"],#sb-add-sheet [role=group][aria-label=Add] button:has-text("Note")').first().click({ timeout: 10000 })
  let made = null
  await expect.poll(async () => { made = (await noteIds(page)).find(id => !before.has(id)) ?? null; return made }, { timeout: 15000 }).not.toBeNull()
  return made
}

/** Each screen's new note reaches the other one live: the visitor's first (the reported failure), then the owner's. */
async function bothWaysLive(owner, visitor) {
  const fromVisitor = await addNote(visitor)
  await expect.poll(() => hasNote(owner, fromVisitor), { timeout: LIVE_MS, message: "the visitor's note reaches the owner's open page without a reload" }).toBe(true)
  const fromOwner = await addNote(owner)
  await expect.poll(() => hasNote(visitor, fromOwner), { timeout: LIVE_MS, message: "the owner's note reaches the visitor's page" }).toBe(true)
}

/** The owner's new slate: a smart board (the team board from the library) or an empty plain slate with one note. */
async function ownersSlate(browser, { board }) {
  const owner = await (await browser.newContext(desktop)).newPage()
  await owner.goto(ORIGIN + '/new?empty=1' + (PROBE ? '&probe=1' : ''))
  await owner.getByRole('button', { name: 'Start with an empty slate' }).click({ timeout: 15000 }).catch(() => {})
  await owner.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  await ready(owner)
  if (board) {
    const made = await owner.evaluate(() => Meteor.callAsync('library.fork', { itemId: 'builtin-team-board' }))
    await owner.goto(ORIGIN + '/canvas/' + made.shareId + q).catch(() => {})
    await ready(owner)
    await owner.waitForFunction(() => Boolean(window.slate.v2.nodes.one('card-example-2')), null, { timeout: 60000 })
  } else {
    // The slate is saved with its first note, so it can be shared.
    await addNote(owner)
    await expect.poll(() => owner.evaluate(() => Meteor.callAsync('slates.open', { shareId: location.pathname.split('/').pop() })
      .then(found => found?.slateBase?.nodes?.length ?? 0).catch(() => 0)), { timeout: 30000 }).toBeGreaterThan(0)
  }
  const slateId = await owner.evaluate(() => window.slate.v2.options.id)
  const { accessKey } = await owner.evaluate(id => Meteor.callAsync('slateAccess.configureLink', { slateId: id, type: 'unlisted', permission: 'EDIT' }), slateId)
  return { owner, link: ORIGIN + '/canvas/' + accessKey + q }
}

async function visitorOn(browser, link, device) {
  const visitor = await (await browser.newContext(device)).newPage()
  const errors = []
  visitor.on('pageerror', e => errors.push(e.message))
  await visitor.goto(link)
  await ready(visitor)
  return { visitor, errors }
}

test('a teammate who joins a smart board on its edit link edits live both ways, with no reload (1440)', async ({ browser }) => {
  const { owner, link } = await ownersSlate(browser, { board: true })
  const { visitor, errors } = await visitorOn(browser, link, desktop)
  await visitor.waitForFunction(() => Boolean(window.slate.v2.nodes.one('card-example-2')), null, { timeout: 60000 })
  await expect(visitor.getByRole('button', { name: 'Join to edit' })).toBeVisible({ timeout: 30000 })
  expect(await visitor.evaluate(() => window.Meteor.userId())).toBeNull()

  await visitor.getByRole('button', { name: 'Join to edit' }).click()
  await visitor.waitForFunction(() => Boolean(window.Meteor.userId()), null, { timeout: 30000 })
  await expect(visitor.getByRole('button', { name: /^(Join to edit|Joining…)$/ })).toHaveCount(0, { timeout: 30000 })
  // The screen that opened view-only now writes to the room, with no reload.
  await expect.poll(() => visitor.evaluate(() => window.slate.v2.collab?.getRole?.()), { timeout: 15000 }).toBe('write')

  await bothWaysLive(owner, visitor)
  expect(errors).toEqual([])
})

test('a note added the moment Join to edit lands still reaches the owner live (1440)', async ({ browser }) => {
  // No wait for the new token: the person presses Join to edit, then + straight away.
  const { owner, link } = await ownersSlate(browser, { board: true })
  const { visitor, errors } = await visitorOn(browser, link, desktop)
  await expect(visitor.getByRole('button', { name: 'Join to edit' })).toBeVisible({ timeout: 30000 })
  await visitor.getByRole('button', { name: 'Join to edit' }).click()
  await visitor.waitForFunction(() => Boolean(window.Meteor.userId()), null, { timeout: 30000 })
  const fromVisitor = await addNote(visitor)
  await expect.poll(() => hasNote(owner, fromVisitor), { timeout: LIVE_MS, message: "the visitor's first note reaches the owner live" }).toBe(true)
  expect(errors).toEqual([])
})

test('a teammate on a phone (Edit, then Join to edit) edits a smart board live both ways (390)', async ({ browser }) => {
  const { owner, link } = await ownersSlate(browser, { board: true })
  const { visitor, errors } = await visitorOn(browser, link, phone)
  await visitor.waitForFunction(() => Boolean(window.slate.v2.nodes.one('card-example-2')), null, { timeout: 60000 })
  // A phone opens a shared slate in view mode: Edit first (offered to a visitor who may join), then Join to edit.
  await visitor.getByRole('button', { name: 'Edit this slate' }).click({ timeout: 30000 })
  await expect(visitor.getByRole('button', { name: 'Join to edit' })).toBeVisible({ timeout: 30000 })
  await visitor.getByRole('button', { name: 'Join to edit' }).click()
  await visitor.waitForFunction(() => Boolean(window.Meteor.userId()), null, { timeout: 30000 })
  await expect(visitor.getByRole('button', { name: /^(Join to edit|Joining…)$/ })).toHaveCount(0, { timeout: 30000 })
  await expect.poll(() => visitor.evaluate(() => window.slate.v2.collab?.getRole?.()), { timeout: 15000 }).toBe('write')
  await bothWaysLive(owner, visitor)
  expect(errors).toEqual([])
})

test('a note added on a phone the moment Join to edit lands still reaches the owner live (390)', async ({ browser }) => {
  // Launch check 2026-12-05: Edit, Join to edit, then Add > Note straight away, while the screen still held the read
  // token it opened with. The note was saved but never reached the owner live: the engine wrote nothing to the room
  // under a read role and sent nothing again once the write token landed. No wait for the new token here.
  const { owner, link } = await ownersSlate(browser, { board: true })
  const { visitor, errors } = await visitorOn(browser, link, phone)
  await visitor.waitForFunction(() => Boolean(window.slate.v2.nodes.one('card-example-2')), null, { timeout: 60000 })
  await expect.poll(() => visitor.evaluate(() => window.slate.v2.collab?.getRole?.()), { timeout: 30000 }).toBe('read')
  // The new token takes as long to come as it did on TEST (a phone on a real network): the screen's answer to the
  // join's ask is held for a moment, so the note is made while the role is still read. A local server answers in
  // a few milliseconds, which hid the gap.
  await visitor.evaluate((ms) => {
    const collab = window.slate.v2.collab
    const ask = collab.options.refreshWebsocketParams ?? window.slate.v2.options.events?.onRefreshCollaboration
    collab.options.refreshWebsocketParams = async (reason) => {
      if (reason === 'access-changed') await new Promise((resolve) => setTimeout(resolve, ms))
      return ask(reason)
    }
  }, TOKEN_LATENCY_MS)
  await visitor.getByRole('button', { name: 'Edit this slate' }).click({ timeout: 30000 })
  await expect(visitor.getByRole('button', { name: 'Join to edit' })).toBeVisible({ timeout: 30000 })
  await visitor.getByRole('button', { name: 'Join to edit' }).click()
  const fromVisitor = await addNote(visitor)
  await expect.poll(() => hasNote(owner, fromVisitor), { timeout: LIVE_MS, message: "the phone's first note reaches the owner live" }).toBe(true)
  // And it is there once, with the screens still live both ways after it.
  expect(await owner.evaluate(id => (window.slate.v2.nodes.allNodes || []).filter(node => (node.options?.id ?? node.id) === id).length, fromVisitor)).toBe(1)
  await expect.poll(() => visitor.evaluate(() => window.slate.v2.collab?.getRole?.()), { timeout: 15000 }).toBe('write')
  await bothWaysLive(owner, visitor)
  expect(errors).toEqual([])
})

test("a guest on a plain slate's edit link edits live both ways, with no join (1440)", async ({ browser }) => {
  const { owner, link } = await ownersSlate(browser, { board: false })
  const { visitor, errors } = await visitorOn(browser, link, desktop)
  await expect(visitor.getByRole('button', { name: 'Join to edit' })).toHaveCount(0)
  await expect.poll(() => visitor.evaluate(() => window.slate.v2.collab?.getRole?.()), { timeout: 30000 }).toBe('write')
  await bothWaysLive(owner, visitor)
  expect(errors).toEqual([])
})

// A second editor moves a note and the owner sees it move (2026-12-16 TEST collab walk: the visitor's drag of the
// first note "moved nothing" 10/10). The drag worked; Add had drawn both screens' new notes over the first note, on
// one spot, so the press took the note on top. Now Add puts a note beside one already in the middle (freeSpot.mjs),
// and the note the visitor sees is the one their press takes.
test("a guest on a plain slate's edit link drags a note and the owner sees it move (1440)", async ({ browser }) => {
  const { owner, link } = await ownersSlate(browser, { board: false })
  const [first] = await noteIds(owner)
  const { visitor, errors } = await visitorOn(browser, link, desktop)
  await visitor.waitForFunction(id => Boolean(window.slate.v2.nodes.one(id)), first, { timeout: 60000 })
  await expect.poll(() => visitor.evaluate(() => window.slate.v2.collab?.getRole?.()), { timeout: 30000 }).toBe('write')
  // Both add a note first, as people do: neither lands over the first note.
  await bothWaysLive(owner, visitor)
  await visitor.keyboard.press('Escape').catch(() => {})
  const place = (page, id) => page.evaluate(id => { const n = window.slate.v2.nodes.one(id); return { x: n.options.x, y: n.options.y } }, id)
  const box = await visitor.evaluate(id => { const r = window.slate.v2.nodes.one(id).svgGroup.node.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }, first)
  const under = await visitor.evaluate(([x, y]) => {
    const el = document.elementFromPoint(x, y)
    return (window.slate.v2.nodes.allNodes || []).find(n => n.svgGroup?.node?.contains(el))?.options?.id ?? null
  }, [box.x, box.y])
  expect(under, 'the first note is the one under the pointer, not a new note drawn over it').toBe(first)
  const before = await place(visitor, first)
  await visitor.mouse.click(box.x, box.y)
  await visitor.waitForTimeout(400)
  await visitor.mouse.move(box.x, box.y)
  await visitor.mouse.down()
  await visitor.mouse.move(box.x + 70, box.y + 40, { steps: 8 })
  await visitor.mouse.move(box.x + 140, box.y + 80, { steps: 8 })
  await visitor.mouse.up()
  const moved = await place(visitor, first)
  expect(Math.hypot(moved.x - before.x, moved.y - before.y), "the visitor's drag moves the note on their screen").toBeGreaterThan(20)
  await expect.poll(async () => { const o = await place(owner, first); return Math.abs(o.x - moved.x) < 1 && Math.abs(o.y - moved.y) < 1 },
    { timeout: LIVE_MS, message: "the owner sees the note where the visitor dropped it" }).toBe(true)
  expect(errors).toEqual([])
})
