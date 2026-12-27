// The library gallery in a real browser (library spec §7.6), each test in a fresh context with no login token, the
// guest state asserted before anything is done (AGENTS.md: a reused session silently resumes a login):
//   - a visitor browses /library, filters by kind and category, opens "Pros and cons", adds it to a new slate: they
//     become a guest, the canvas opens with the board (a guest's add is not counted: uses count once per signed-in person);
//   - the same guest opens a published slate and opens a copy: a private slate of theirs, its provenance kept;
//   - the guest adds a component beside the boards of a slate they already have (the slate picker);
//   - slatebox.com's deep link /library/<slug>?copy=1 opens a copy once and takes the flag out of the URL;
//   - a signed-in person (a new account) opens a copy of a presentation;
//   - an unknown item says so, with a way back.
//
// Against a running app with published items of every kind (a slate titled "Friday launch checklist", a presentation
// titled "Incident review walkthrough" made from a copy of that slate, so it shows "Copy of Friday launch checklist",
// and a component titled "Weekly team retro"):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:7650 npx playwright test library-gallery.spec.mjs
// SLATEBOX_PROMOTE makes those three first when the app has none (as library-queue.spec.mjs takes it: a command, run as
// `<cmd> <userId> <first> <last> [reviewer]`, that turns a guest of a local app into a signed-in account, an
// administrator with "reviewer"); without it, and without the items, the tests that open them skip.
// SLATEBOX_SHOTS names a folder for screenshots; SLATEBOX_CHROMIUM a Chromium executable.
import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { askBox } from './ask-box.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
const PROMOTE = process.env.SLATEBOX_PROMOTE || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
// A page run by an automated browser never acts on ?copy=1 (automatedBrowser, growth.mjs): these say they are a probe of
// ours and launch without Chrome's automation flag, as example-preview.spec.mjs does.
test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM, args: ['--disable-blink-features=AutomationControlled'] } }
    : { channel: 'chrome', launchOptions: { args: ['--disable-blink-features=AutomationControlled'] } }),
  userAgent: async ({ browser }, use) => {
    const page = await browser.newPage()
    const own = await page.evaluate(() => navigator.userAgent)
    await page.close()
    await use(own + ' slatebox-probe/1')
  },
})
test.setTimeout(180000)

const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, name + '.png') }) : null)
const api = async (path) => (await fetch(`${ORIGIN}/api/v1${path}`)).json()
const itemBySearch = async (q) => (await api(`/library?q=${encodeURIComponent(q)}`)).items.find(item => item.title === q)

/** No login token and no user: a true visitor (or fails the test before it starts). */
async function assertVisitor(page) {
  await page.evaluate(() => { localStorage.removeItem('Meteor.loginToken'); localStorage.removeItem('meteor_token') })
  await page.reload()
  await page.waitForFunction(() => window.Package?.meteor?.Meteor?.status?.().connected)
  expect(await page.evaluate(() => localStorage.getItem('Meteor.loginToken'))).toBeNull()
  expect(await page.evaluate(() => window.Package.meteor.Meteor.userId())).toBeNull()
}
const currentUser = page => page.evaluate(() => {
  const user = window.Package.meteor.Meteor.user()
  return user ? { id: user._id, guest: Boolean(user.isAnonymous) } : null
})
/** The slate a canvas shows, read through the app's own method as the person on the page. */
const slateOf = (page, shareId) => page.evaluate(async id => {
  const answer = await window.Package.meteor.Meteor.callAsync('slates.open', { shareId: id })
  const s = answer?.slateBase
  return s && { userId: s.userId, isPrivate: Boolean(s.options?.isPrivate), isPublic: Boolean(s.options?.isPublic), libraryOrigin: s.libraryOrigin ?? null,
    boards: (s.creative?.model?.workshop ? 1 : 0) + Object.keys(s.boards ?? {}).length, name: s.options?.name }
}, shareId)
const canvasId = page => new URL(page.url()).pathname.split('/')[2]
const boardDrawn = page => page.waitForSelector('[data-board-layer]', { timeout: 60000 })

/** The published items the tests open, made through the app the way people make them, when it has none yet. */
test.beforeAll(async ({ browser }) => {
  test.setTimeout(300000)
  if (!PROMOTE || (await itemBySearch('Incident review walkthrough'))) return
  const person = async (...as) => {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
    await page.goto(ORIGIN + '/new?empty=1')
    await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
    execFileSync(PROMOTE, [await page.evaluate(() => window.Meteor.userId()), ...as], { stdio: 'inherit' })
    await page.reload()
    await expect.poll(() => page.evaluate(() => window.Meteor?.user()?.isAnonymous === false), { timeout: 30000 }).toBe(true)
    await page.getByRole('button', { name: 'Got it' }).click({ timeout: 3000 }).catch(() => {})
    return page
  }
  const call = (page, method, input) => page.evaluate(([m, i]) => window.Meteor.callAsync(m, i), [method, input])
  const author = await person('Ada', 'Author')
  const reviewer = await person('Rae', 'Reviewer', 'reviewer')
  const publish = async (input) => {
    const { itemId } = await call(author, 'library.submit', input)
    await call(reviewer, 'library.review.open', { itemId })
    return call(reviewer, 'library.review.approve', { itemId })
  }
  // The slate: a board added by chat.
  const panel = author.locator('aside[aria-label="Ask Slatebox"]')
  if (!(await panel.isVisible().catch(() => false))) await author.locator('[data-conversation-toggle]').first().click()
  await askBox(panel).fill('Add a launch plan')
  await askBox(panel).press('Enter')
  await panel.getByRole('button', { name: 'Keep changes' }).click({ timeout: 90000 })
  await expect(author.locator('[data-node-id]').first()).toBeVisible({ timeout: 60000 })
  await author.waitForTimeout(1500)
  const slate = await publish({ kind: 'slate', shareId: canvasId(author), title: 'Friday launch checklist', summary: 'What to check before a release goes out' })
  // The component: a branch of the built-in retro.
  const { shareId } = await call(author, 'library.branch', { itemId: 'retro' })
  const draft = await call(author, 'library.saveDraft', { shareId, title: 'Weekly team retro', summary: 'What went well this week, and what to change' })
  await publish({ kind: 'component', itemId: draft.itemId })
  // The presentation: made with Present on the author's own copy of the slate; it is public at once.
  const copy = await call(author, 'library.fork', { itemId: slate.itemId })
  await author.goto(`${ORIGIN}/canvas/${copy.shareId}`)
  await author.getByRole('button', { name: 'Present', exact: true }).click({ timeout: 60000 })
  await expect.poll(async () => (await call(author, 'library.mine', { shareId: copy.shareId })).presentation?.steps ?? 0, { timeout: 120000 }).toBeGreaterThan(0)
  await call(author, 'library.submit', { kind: 'presentation', shareId: copy.shareId, title: 'Incident review walkthrough', summary: 'The checklist, step by step' })
  await expect.poll(async () => Boolean(await itemBySearch('Incident review walkthrough')), { timeout: 30000 }).toBe(true)
  for (const page of [author, reviewer]) await page.context().close()
})

test('a visitor browses, filters and adds a smart component to a new slate, as a guest', async ({ page }) => {
  await page.goto(ORIGIN + '/library')
  await assertVisitor(page)
  await expect(page.getByRole('heading', { name: 'Library', level: 1 })).toBeVisible()
  await expect(page.locator('[data-library-count-line]')).toHaveText(/\d+ smart components?, \d+ slates?, \d+ presentations?/)
  // Pictures are drawn by the one renderer.
  await expect(page.locator('[data-library-still][data-state="drawn"]').first()).toBeVisible({ timeout: 60000 })
  await shot(page, 'app-library-1440')

  // Filter by kind and category: the URL keeps them.
  await page.getByRole('tab', { name: 'Slates' }).click()
  await expect(page).toHaveURL(/kind=slate/)
  // the list swaps from the components it showed: wait until every card is a slate before reading them
  await expect.poll(() => page.locator('[data-library-card]').evaluateAll((cards) => cards.length > 0 && cards.every((card) => [...card.querySelectorAll('*')].some((n) => n.childElementCount === 0 && n.textContent.trim() === 'Slate'))), { timeout: 30000 }).toBe(true)
  for (const card of await page.locator('[data-library-card]').all()) await expect(card.getByText('Slate', { exact: true })).toBeVisible()
  await page.getByRole('tab', { name: 'Smart components' }).click()
  await page.getByRole('group', { name: 'Category' }).getByText('Decide', { exact: true }).click()
  await expect(page).toHaveURL(/kind=component/)
  await expect(page).toHaveURL(/category=decide/)
  await expect(page.locator('[data-library-card="pros-cons"]')).toBeVisible()
  await expect(page.locator('[data-library-card="retro"]')).toHaveCount(0)

  const before = (await api('/library/pros-cons')).item.counts.adds
  await page.locator('[data-library-card="pros-cons"]').click()
  await expect(page).toHaveURL(/\/library\/pros-cons$/)
  await expect(page.getByRole('heading', { name: 'Pros and cons', level: 1 })).toBeVisible()
  await expect(page.locator('[data-library-license]')).toContainText('CC BY 4.0')
  await expect(page.locator('[data-library-still="builtin-pros-cons"][data-state="drawn"]')).toBeVisible({ timeout: 60000 })
  await shot(page, 'app-item-pros-cons-1440')

  await page.locator('[data-library-use]').click()
  await page.locator('[data-add-target="new"]').click()
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 60000 })
  await boardDrawn(page)
  const shareId = canvasId(page)
  expect(await currentUser(page)).toMatchObject({ guest: true })
  const made = await slateOf(page, shareId)
  expect(made).toMatchObject({ isPrivate: true, isPublic: false, boards: 1 })
  expect(made.libraryOrigin).toMatchObject({ itemId: 'builtin-pros-cons', kind: 'component' })
  // A guest's use is never counted (uses count once per signed-in person, so throwaway guests can't pump them).
  expect((await api('/library/pros-cons')).item.counts.adds).toBe(before)
  await shot(page, 'app-canvas-after-add-1440')

  // The same guest opens a published slate and opens a copy: private, with where it came from.
  const slate = await itemBySearch('Friday launch checklist')
  test.skip(!slate, 'no published slate titled "Friday launch checklist" on this app')
  await page.goto(`${ORIGIN}/library/${slate.slug}`)
  // a slate's page shows the slate itself, live and read-only (native slates), not a still
  await expect(page.locator(`[data-library-live-slate="${slate.id}"][data-state="ready"]`)).toBeVisible({ timeout: 60000 })
  await expect(page.locator('[data-library-full-view]')).toHaveAttribute('href', `/library/${slate.slug}/slate`)
  await shot(page, 'app-item-slate-1440')
  await page.locator('[data-library-use]').click()
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 60000 })
  const copyId = canvasId(page)
  expect(copyId).not.toBe(shareId)
  const copy = await slateOf(page, copyId)
  expect(copy).toMatchObject({ isPrivate: true, isPublic: false })
  expect(copy.libraryOrigin).toMatchObject({ itemId: slate.id, kind: 'slate', title: 'Friday launch checklist' })
  expect(copy.userId).toBe((await currentUser(page)).id)

  // Add a component beside the board of the first slate (the picker lists the guest's slates).
  const retro = await itemBySearch('Weekly team retro')
  if (retro) {
    await page.goto(`${ORIGIN}/library/${retro.slug}`)
    await expect(page.locator('[data-provenance]')).toHaveText('Retro')
    await page.locator('[data-library-use]').click()
    await page.locator(`[data-add-target="${shareId}"]`).click()
    await page.waitForURL(new RegExp(`/canvas/${shareId}`), { timeout: 60000 })
    expect((await slateOf(page, shareId)).boards).toBe(2)
  }
})

test('the deep link from slatebox.com opens a copy once and leaves the URL clean', async ({ page }) => {
  const slate = await itemBySearch('Friday launch checklist')
  test.skip(!slate, 'no published slate titled "Friday launch checklist" on this app')
  await page.goto(ORIGIN + '/library')
  await assertVisitor(page)
  const before = (await api(`/library/${slate.id}`)).item.counts.copies
  await page.goto(`${ORIGIN}/library/${slate.slug}?copy=1`)
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 60000 })
  const shareId = canvasId(page)
  expect(await currentUser(page)).toMatchObject({ guest: true })
  // Back lands on the item page without the flag, and does not copy again.
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`/library/${slate.slug}$`))
  await expect(page.getByRole('heading', { name: 'Friday launch checklist', level: 1 })).toBeVisible()
  await page.waitForTimeout(2000)
  expect(new URL(page.url()).search).toBe('')
  // The visitor became a guest to copy it: a guest's copy is never counted.
  expect((await api(`/library/${slate.id}`)).item.counts.copies).toBe(before)
  expect(shareId).toBeTruthy()
})

test('a signed-in person opens a copy of a presentation', async ({ page }) => {
  const deck = await itemBySearch('Incident review walkthrough')
  test.skip(!deck, 'no published presentation titled "Incident review walkthrough" on this app')
  await page.goto(ORIGIN + '/library')
  await assertVisitor(page)
  const email = `gallery-${Date.now()}@example.com`
  await page.evaluate(({ email }) => new Promise((resolve, reject) => window.Package['accounts-base'].Accounts.createUser(
    { email, password: 'gallery-test-password-1', profile: { firstName: 'Gallery', lastName: 'Tester' } }, err => (err ? reject(err) : resolve()))), { email })
  await page.waitForFunction(() => Boolean(window.Package.meteor.Meteor.userId()))
  expect(await currentUser(page)).toMatchObject({ guest: false })
  await page.goto(`${ORIGIN}/library/${deck.slug}`)
  // It plays right here, no copy needed; Open a copy makes it theirs to change.
  await expect(page.locator('[data-library-play-primary]').first()).toHaveAttribute('href', new RegExp(`/library/${deck.slug}/play`))
  await expect(page.getByText('Open a copy to change it and present it as your own.')).toBeVisible()
  await expect(page.locator('[data-provenance]')).toHaveText('Friday launch checklist')
  await page.locator('[data-library-use]').click()
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 60000 })
  const copy = await slateOf(page, canvasId(page))
  expect(copy).toMatchObject({ isPrivate: true })
  expect(copy.libraryOrigin).toMatchObject({ itemId: deck.id, kind: 'presentation' })
})

test('a phone shows the list and an item in one column', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const page = await context.newPage()
  await page.goto(ORIGIN + '/library')
  await assertVisitor(page)
  // The pictures stand under the quick runs and are drawn when they come into view.
  await page.locator('[data-library-still]').first().scrollIntoViewIfNeeded({ timeout: 60000 })
  await expect(page.locator('[data-library-still][data-state="drawn"]').first()).toBeVisible({ timeout: 60000 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  await shot(page, 'app-library-390')
  await page.goto(ORIGIN + '/library/hiring-plan')
  await expect(page.locator('[data-library-still="builtin-hiring-plan"][data-state="drawn"]')).toBeVisible({ timeout: 60000 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  await shot(page, 'app-item-hiring-plan-390')
  await context.close()
})

test('an item that is not in the library says so', async ({ page }) => {
  await page.goto(ORIGIN + '/library/not-a-real-item')
  await expect(page.getByText('isn’t in the library')).toBeVisible({ timeout: 30000 })
  await expect(page.getByRole('link', { name: 'Back to the library' })).toBeVisible()
})
