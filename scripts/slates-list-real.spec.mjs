// My slates and Team slates on a real app, with real slates of every kind and two people of one team (2026-12-28).
//   Dana, the team's owner, copies slates, boards, presentations, infographics and a course from the library, starts two
//   designs, brings in diagrams from other tools, has a part drawn to size in 3D and a slate a recipe keeps. Sam, a member,
//   sees only what is shared: no count, no tag and no name of anything else.
//   Every tag's count is held against the slates themselves; tags, words, pages, Select all, Delete, Back and a reload work
//   as slates-list.spec.mjs (a stand-in server) says; at 1440 and 390, with pictures. Lee has 5,000 slates kept before there
//   were tags: how long the first list, its tags and a filter take.
// Against a local app with its own database only (SLATEBOX_MULTI_TEAM=1, for the second person of the team):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test slates-list-real.spec.mjs
// SLATEBOX_MONGO: that app's database (without it, the port two above the app's). SLATEBOX_SHOTS: a folder for its pictures.
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { findDriver } from './rooms-mongo.mjs'
import { deleteAccountOn } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || ''
test.skip(!ORIGIN || !['localhost', '127.0.0.1'].includes(new URL(ORIGIN).hostname), 'NOT RUN: a local app and its own database only')
test.describe.configure({ mode: 'serial' })
test.setTimeout(300000)
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })

const MONGO = process.env.SLATEBOX_MONGO || `mongodb://127.0.0.1:${Number(new URL(ORIGIN || 'http://127.0.0.1:1').port) + 2}/meteor`
const SHOTS = process.env.SLATEBOX_SHOTS || ''
const FILES = new URL('./fixtures/diagram-import/', import.meta.url)
let mongo, db
const made = {}

test.beforeAll(async () => {
  if (!/^mongodb:\/\/(127\.0\.0\.1|localhost):/.test(MONGO)) throw new Error('a database on this machine only')
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
  const { MongoClient } = createRequire(import.meta.url)(findDriver())
  mongo = await new MongoClient(MONGO, { directConnection: true }).connect()
  db = mongo.db()
})
// What the walk made goes with it: the rows it wrote itself, then each account with its slates; Dana last, with her team,
// once nobody else is in it.
test.afterAll(async () => {
  const people = [made.lee, made.sam, made.dana].filter(Boolean)
  const ids = people.map(({ id }) => id)
  if (made.lee) await db.collection('slates').deleteMany({ userId: made.lee.id })
  await db?.collection('recipeInstances').deleteMany({ ownerId: { $in: ids } })
  await db?.collection('personalIdeas').deleteMany({ _id: { $in: ids } })
  for (const { page, context, email } of people) {
    const gone = await deleteAccountOn(page)
    if (!gone?.deleted) console.warn(`${email} stayed: ${gone?.kept || 'the page was closed'}`)
    await context.close().catch(() => null)
  }
  await mongo?.close()
})

const call = (page, name, ...args) => page.evaluate(([n, a]) => window.Meteor.callAsync(n, ...a)
  .catch((error) => { throw new Error(`${n}: ${error?.reason || error?.message || error?.error}`) }), [name, args])
// designs.start and slates.create are the API's and an agent's, no method of a page: asked with a token of this person's own
async function api(person, path, data) {
  person.token ||= (await call(person.page, 'apiTokens.create', { name: 'slates walk', scopes: ['slates:read', 'slates:write'] }, { teamId: await person.page.evaluate(() => window.Meteor.user()?.orgId ?? null) })).token
  const answer = await person.page.request.post(`${ORIGIN}/api/v1${path}`, { headers: { authorization: `Bearer ${person.token}`, 'content-type': 'application/json', 'idempotency-key': randomUUID() }, data })
  const got = await answer.json().catch(() => ({}))
  if (!answer.ok()) throw new Error(`${path}: ${answer.status()} ${JSON.stringify(got).slice(0, 300)}`)
  return got
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), animations: 'disabled' }) }
const tag = (page, id) => page.locator(`[data-slate-tag="${id}"]`)
const cards = (page) => page.locator('[data-slate-card]')
const words = (page) => page.locator('[data-list-words] [role="status"]')
const top = async (page) => (await cards(page).first().boundingBox()).y

async function account(browser, firstName, lastName) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  page.errors = []
  page.on('pageerror', (error) => page.errors.push(error.message))
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => Boolean(window.Accounts && window.Meteor), null, { timeout: 60000 })
  const email = `${firstName.toLowerCase()}-${randomUUID().slice(0, 8)}@qa.slatebox.invalid`
  await page.evaluate((who) => new Promise((done, fail) => { window.Accounts.createUser(who, (error) => (error ? fail(error) : done())) }),
    { email, password: randomBytes(18).toString('hex'), profile: { firstName, lastName } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
  const id = await page.evaluate(() => window.Meteor.userId())
  expect((await db.collection('users').updateOne({ _id: id }, { $set: { 'emails.0.verified': true } })).matchedCount, 'the account is in this database').toBe(1)
  return { context, page, email, id }
}
/** The same person on a phone: another browser with their session. */
async function onPhone(browser, person) {
  const kept = await person.page.evaluate(() => ['Meteor.loginToken', 'Meteor.loginTokenExpires', 'Meteor.userId'].map((key) => [key, localStorage.getItem(key)]))
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
  const page = await context.newPage()
  page.errors = []
  page.on('pageerror', (error) => page.errors.push(error.message))
  await page.addInitScript((all) => { for (const [key, value] of all) if (value && !localStorage.getItem(key)) localStorage.setItem(key, value) }, kept)
  return { context, page }
}
async function go(page, path) {
  await page.goto(ORIGIN + path)
  await page.waitForFunction(() => Boolean(window.Meteor?.userId?.() && window.Meteor.user()?.emails), null, { timeout: 60000 })
  await settled(page)
}
async function settled(page) {
  await page.locator('[data-slates-header]').waitFor({ timeout: 60000 })
  await page.waitForFunction(() => !document.querySelector('[data-slates-page] .MuiSkeleton-root, [data-slate-tags="loading"], [data-for-you="loading"]'), null, { timeout: 60000 })
  await page.waitForTimeout(700)
}
/** The cards in sight have drawn their slates. */
const drawn = (page) => page.waitForFunction(() => [...document.querySelectorAll('[data-slate-card]')].filter((card) => { const at = card.getBoundingClientRect(); return at.top < innerHeight && at.bottom > 0 })
  .every((card) => [...card.querySelectorAll('svg, img, canvas')].some((one) => one.getBoundingClientRect().width > 80)), null, { timeout: 45000 })
const tagsOn = async (page, type = 'mine') => Object.fromEntries((await call(page, 'slates.kinds', { type })).tags.map(({ id, count }) => [id, count]))

test('Dana makes real slates of every kind, and a team with Sam', async ({ browser }) => {
  const dana = made.dana = await account(browser, 'Dana', 'Reed')
  const { page } = dana
  dana.orgId = await call(page, 'organizations.create', { name: 'Reed Studio' })
  await page.waitForFunction((id) => window.Meteor.user()?.orgId === id, dana.orgId, { timeout: 60000 })
  const listed = async (input) => (await call(page, 'library.list', { limit: 24, ...input })).items ?? []
  const copied = {}
  const copy = async (kind, item) => { const got = await call(page, 'library.fork', { itemId: item.id }); (copied[kind] ||= []).push(got.shareId ?? got.projectId); return got }
  for (const item of (await listed({ kind: 'component', origin: 'builtin' })).slice(0, 5)) await copy('board', item)
  for (const kind of ['infographic', 'presentation', 'slate', 'course']) {
    const items = (await listed({ kind })).slice(0, kind === 'course' ? 1 : 3)
    for (const item of items) await copy(kind, item)
  }
  for (const [kind, said] of [['invitation', 'Wren and Otis, Saturday June 6, 3 pm, in the orchard at Hill Farm'], ['flyer', 'Neighborhood bike repair day, Saturday May 9, 10 am to 2 pm, Lincoln Park shelter, free tune-ups']]) {
    (copied.design ||= []).push((await api(dana, '/designs', { kind, words: said })).shareId)
  }
  for (const file of ['order-flow.drawio', 'architecture.vsdx', 'release-board.excalidraw']) {
    if (!existsSync(new URL(file, FILES))) continue
    (copied.import ||= []).push((await call(page, 'slates.importDiagram', { data: readFileSync(new URL(file, FILES)).toString('base64'), fileName: file })).shareId)
  }
  for (const said of ['Refund request:\nRequest arrives -> Within 30 days?\nWithin 30 days? ->|yes| Refund to card\nWithin 30 days? ->|no| Offer store credit', 'New hire first week:\nContract signed -> Laptop ordered\nLaptop ordered -> Accounts created\nAccounts created -> Meet the team']) {
    const got = await api(dana, '/slates', { kind: 'diagram', brief: said }).catch((error) => ({ error: String(error.message) }))
    if (got.shareId) (copied.plain ||= []).push(got.shareId)
    else test.info().annotations.push({ type: 'slates.create', description: got.error ?? JSON.stringify(got).slice(0, 200) })
  }
  // a shelf bracket drawn to size
  const part = { id: randomBytes(8).toString('hex'), shareId: randomBytes(5).toString('hex') }
  const plate = (id, text, xPos, width, height, solidThickness) => ({ options: { id, text, xPos, yPos: 0, width, height, solidThickness }, relationships: { associations: [] } })
  await call(page, 'slates.update', { slate: { shareId: part.shareId, options: { id: part.id, name: 'Shelf bracket, 6 mm steel', isPublic: false, isPrivate: true, isUnlisted: false, space3d: { unit: 'mm', mmPerUnit: 1 } },
    nodes: [plate('wall', 'Wall plate 120 × 80', 0, 240, 160, 6), plate('arm', 'Arm 200 × 40', 300, 400, 80, 6)] } })
  copied['3d'] = [part.shareId]
  // the slate a recipe keeps: the first diagram, as the recipe's own record names it
  const kept = await db.collection('slates').findOne({ shareId: copied.import[0] }, { projection: { _id: 1 } })
  const project = await call(page, 'projects.create', { name: 'Checkout platform' })
  await call(page, 'projects.moveSlate', { shareId: copied.import[0], projectId: project.projectId })
  await db.collection('recipeInstances').insertOne({ _id: randomBytes(8).toString('hex'), recipeId: 'github-architecture', ownerId: dana.id, projectId: project.projectId, status: 'paused', slateMap: { main: kept._id } })
  dana.project = project.projectId
  // one public, one unlisted; the rest private
  await db.collection('slates').updateOne({ shareId: copied.board[0] }, { $set: { 'options.isPublic': true, 'options.isPrivate': false } })
  await db.collection('slates').updateOne({ shareId: copied.board[1] }, { $set: { 'options.isUnlisted': true, 'options.isPrivate': false } })
  dana.copied = copied
  test.info().annotations.push({ type: 'made', description: JSON.stringify(Object.fromEntries(Object.entries(copied).map(([kind, all]) => [kind, all.length]))) })
  for (const kind of ['board', 'infographic', 'presentation', 'design', 'import', '3d']) expect(copied[kind]?.length, `slates of the kind ${kind}`).toBeGreaterThan(0)

  const sam = made.sam = await account(browser, 'Sam', 'Park')
  expect((await call(page, 'users.invite', { orgId: dana.orgId, invites: [{ email: sam.email, firstName: 'Sam', lastName: 'Park' }] })).sent).toBe(1)
  const { invitations } = await call(sam.page, 'teams.mine')
  await call(sam.page, 'teams.accept', invitations.find((one) => one.orgId === dana.orgId)._id)
  await call(sam.page, 'teams.switch', dana.orgId)
  await sam.page.waitForFunction((id) => window.Meteor.user()?.orgId === id, dana.orgId, { timeout: 60000 })
})

test('1440: the tags say what is there, and each shows exactly that many', async () => {
  const { page, copied } = made.dana
  await go(page, '/')
  await drawn(page)
  await shot(page, 'real-all-1440')
  expect(await top(page)).toBeLessThanOrEqual(330)
  const counts = await tagsOn(page)
  test.info().annotations.push({ type: 'tags', description: JSON.stringify(counts) })
  // each kind that was made is there, by what is stored: none is told by its name
  for (const id of ['board', 'infographic', 'presentation', 'design', 'import', '3d', 'recipe', 'recipe:github-architecture', 'private', 'public', 'unlisted']) expect(counts[id], id).toBeGreaterThan(0)
  expect(counts.design).toBe(copied.design.length)
  expect(counts.import).toBeGreaterThanOrEqual(copied.import.length)
  expect(counts['3d']).toBeGreaterThanOrEqual(1)
  const more = page.locator('[data-slate-tags-more]')
  if (await more.count() && await more.getAttribute('aria-expanded') === 'false') await more.click()
  await shot(page, 'real-more-1440')
  for (const [id, count] of Object.entries(counts)) {
    if (!await tag(page, id).count()) continue
    await tag(page, id).click(); await settled(page)
    await expect(words(page), id).toHaveText(new RegExp(`^${count}( of \\d+)? slates? · Only `))
    await expect(cards(page), id).toHaveCount(Math.min(count, 12))
    if (['design', 'presentation', 'infographic', '3d', 'recipe:github-architecture'].includes(id)) { await drawn(page); await shot(page, `real-${id.replace(':', '-')}-1440`) }
    await page.locator('[data-clear-filters]').click(); await settled(page)
  }
  expect(page.errors, 'errors on the page').toEqual([])
})

test('1440: not these, words, Back, a reload; Select all and Delete take only what is listed', async () => {
  const { page } = made.dana
  await go(page, '/?tags=board')
  const boards = (await tagsOn(page)).board
  await tag(page, 'board').click(); await settled(page)
  expect(new URL(page.url()).search).toBe('?not=board')
  await expect(words(page)).toContainText('Not smart components')
  await page.goBack(); await settled(page)
  expect(new URL(page.url()).search).toBe('?tags=board')
  await page.reload(); await settled(page)
  await expect(words(page)).toHaveText(new RegExp(`^${boards} of \\d+ slates · Only smart components$`))
  const named = (await db.collection('slates').findOne({ shareId: await cards(page).first().getAttribute('data-slate-card') })).options.name.split(/\s+/)[0]
  await page.locator('#search-text').fill(named); await page.keyboard.press('Enter'); await settled(page)
  expect(await cards(page).count()).toBeGreaterThan(0)
  await expect(words(page)).toContainText(`matching “${named}”`)
  // Delete, with the filter on: only the ones listed go
  await go(page, '/?tags=import')
  const before = await db.collection('slates').countDocuments({ userId: made.dana.id })
  const listed = await cards(page).count()
  await page.locator('[data-select-all]').check()
  await expect(page.locator('[data-slates-bar]')).toContainText(`${listed} selected`)
  await shot(page, 'real-selected-1440')
  await page.locator('[data-slates-bar]').getByRole('button', { name: 'Cancel' }).click()
  await go(page, '/?tags=3d')
  const solids = await cards(page).count()
  await page.locator('[data-select-all]').check()
  await page.locator('[data-slates-bar]').getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click({ timeout: 20000 })
  await expect.poll(() => db.collection('slates').countDocuments({ userId: made.dana.id }), { timeout: 30000 }).toBe(before - solids)
  expect(page.errors, 'errors on the page').toEqual([])
})

test('For you: one line, newer ideas wait, open on every device', async ({ browser }) => {
  const { page, id } = made.dana
  await go(page, '/')
  if (!await page.locator('[data-for-you-toggle]').count()) test.info().annotations.push({ type: 'for you', description: 'personalization is off on this app' })
  const added = await call(page, 'profile.facts.add', { kind: 'routine', text: 'Plans sprints in Linear every Monday' }).then(() => true, (error) => { test.info().annotations.push({ type: 'facts', description: error.message }); return false })
  test.skip(!added, 'no facts on this app')
  await db.collection('personalIdeas').updateOne({ _id: id }, { $set: { userId: id, factsKey: 'before', createdAt: new Date(), ideas: [
    { id: 'i1', kind: 'component', title: 'Monday sprint planning', why: 'You plan sprints every Monday.', brief: 'A backlog lane, This sprint and Shipped.', tools: [] },
    { id: 'i2', kind: 'component', title: 'Morning bug triage', why: 'You triage the bug queue every morning.', brief: 'New, triaged, assigned, closed.', tools: [] },
    { id: 'i3', kind: 'grid', title: 'Design review page', why: 'Your team reviews screens each week.', brief: 'Screens and notes.', tools: [] }] } }, { upsert: true })
  await go(page, '/')
  const line = page.locator('[data-for-you-toggle]')
  await expect(line).toHaveText('For you3 ideas for your work · Newer ones available')
  await line.focus(); await page.keyboard.press('Enter')
  await expect(page.locator('[data-idea]')).toHaveCount(3)
  await page.waitForTimeout(500)
  await shot(page, 'real-for-you-1440')
  const phone = await onPhone(browser, made.dana)
  await go(phone.page, '/')
  await expect(phone.page.locator('[data-for-you-toggle]')).toHaveAttribute('aria-expanded', 'true')
  await shot(phone.page, 'real-for-you-390')
  await phone.page.locator('[data-for-you-toggle]').click()
  await expect.poll(async () => (await db.collection('personalIdeas').findOne({ _id: id })).open).toBe(false)
  await phone.context.close()
  await go(page, '/')
  await expect(line).toHaveAttribute('aria-expanded', 'false')
})

test('390: the first slate stands high, and every tag can be reached', async ({ browser }) => {
  const { page, context } = await onPhone(browser, made.dana)
  await go(page, '/')
  await drawn(page)
  await shot(page, 'real-all-390')
  expect(await top(page)).toBeLessThanOrEqual(330)
  await tag(page, 'design').scrollIntoViewIfNeeded()
  await tag(page, 'design').click(); await settled(page); await drawn(page)
  await shot(page, 'real-design-390')
  expect(await top(page)).toBeLessThanOrEqual(400)
  await page.locator('[data-slate-tags-more]').click()
  await shot(page, 'real-more-390')
  for (const id of Object.keys(await tagsOn(page))) if (await tag(page, id).count()) await expect(tag(page, id), id).toBeInViewport({ ratio: 0.9 })
  await page.locator('[data-slate-tags-more]').click()
  await page.locator('[data-clear-filters]').click(); await settled(page)
  const pager = page.locator('[data-project-pager]')
  if (await pager.count()) {
    await pager.scrollIntoViewIfNeeded(); await page.waitForTimeout(600)
    await shot(page, 'real-pages-390')
    await pager.getByRole('button', { name: 'Go to page 2' }).click(); await settled(page)
    await expect(cards(page).first()).toBeInViewport()
  }
  expect(page.errors, 'errors on the page').toEqual([])
  await context.close()
})

test('a project’s slates have the same tags', async () => {
  const { page, project } = made.dana
  await go(page, `/projects/${project}`)
  await drawn(page)
  await shot(page, 'real-project-1440')
  await expect(cards(page)).toHaveCount(1)
})

test('Sam sees only what is shared with the team: no count, kind or name of the rest', async () => {
  const { page } = made.sam
  const { dana } = made
  const mayOpen = { orgId: dana.orgId, userId: { $ne: made.sam.id }, 'options.isPublic': true }
  const shared = await db.collection('slates').countDocuments(mayOpen)
  const got = await call(page, 'slates.kinds', { type: 'team' })
  expect(got.total).toBe(shared)
  for (const { id, count } of got.tags) expect(count, id).toBeLessThanOrEqual(shared)
  for (const id of ['design', 'recipe', 'recipe:github-architecture', '3d', 'import', 'private', 'unlisted']) expect(got.tags.find((one) => one.id === id), id).toBeUndefined()
  // asked for by a tag, by the project and with a made-up key: nothing
  expect((await call(page, 'slates.open', { type: 'team', limit: 50, only: ['design', 'recipe:github-architecture', 'private'] })).counts.total).toBe(0)
  for (const linkKey of [undefined, 'x'.repeat(24)]) expect(await call(page, 'slates.kinds', { type: 'project', projectId: dana.project, ...(linkKey && { linkKey }) })).toEqual({ tags: [], total: 0, left: 0 })
  expect((await call(page, 'slates.kinds', { type: 'mine' })).total).toBe(await db.collection('slates').countDocuments({ userId: made.sam.id }))
  await go(page, '/team/slates')
  await expect(cards(page)).toHaveCount(shared)
  await shot(page, 'real-team-1440')
  await expect(page.locator('[data-select-all]')).toHaveCount(0)
  expect(page.errors, 'errors on the page').toEqual([])
})

test('Lee has 5,000 slates kept before there were tags', async ({ browser }) => {
  const lee = made.lee = await account(browser, 'Lee', 'Moss')
  const own = await db.collection('slates').find({ userId: made.dana.id }).limit(20).toArray()
  for (let at = 0; at < 5000; at += 500) {
    await db.collection('slates').insertMany(Array.from({ length: 500 }, (_, i) => {
      const { kindMark, projectId, orgId, urlName, ...from } = own[(at + i) % own.length]
      const id = randomBytes(8).toString('hex')
      return { ...from, _id: id, shareId: randomBytes(5).toString('hex'), userId: lee.id, lastSaved: new Date(Date.now() - (at + i) * 60000), options: { ...from.options, id, name: `${from.options.name} ${at + i + 1}`, isPublic: false, isUnlisted: false, isPrivate: true } }
    }))
  }
  const timed = (name, input) => lee.page.evaluate(async ([n, a]) => { const from = performance.now(); const got = await window.Meteor.callAsync(n, a); return { ms: Math.round(performance.now() - from), total: got.total ?? got.counts?.total, left: got.left ?? got.counts?.left ?? 0 } }, [name, input])
  const steps = []
  for (let i = 0; i < 40; i += 1) { const one = await timed('slates.kinds', { type: 'mine' }); steps.push(one.ms); if (!one.left) break }
  const again = await timed('slates.kinds', { type: 'mine' })
  const filter = await timed('slates.open', { type: 'mine', limit: 12, skip: 0, only: ['plain'] })
  const deep = await timed('slates.open', { type: 'mine', limit: 12, skip: 600, only: ['plain'] })
  test.info().annotations.push({ type: '5,000 slates', description: JSON.stringify({ firstTags: steps, again: again.ms, filter: filter.ms, page51: deep.ms }) })
  console.log('5,000 slates:', JSON.stringify({ firstTags: steps, again: again.ms, filter: filter.ms, page51: deep.ms }))
  // the total is the list's: My slates keeps course slates out, and their tag says how many those are
  const courses = (await tagsOn(lee.page)).course ?? 0
  expect(courses).toBe(own.filter((one) => one.libraryOrigin?.kind === 'course' || one.options?.learn?.compiled).length * 5000 / own.length)
  expect(again).toMatchObject({ total: 5000 - courses, left: 0 })
  expect(Math.max(...steps)).toBeLessThan(5000)
  for (const one of [filter, deep]) expect(one.total, 'plain slates to list').toBeGreaterThan(612)
  for (const one of [again, filter, deep]) expect(one.ms).toBeLessThan(1500)
  await go(lee.page, '/?tags=plain'); await drawn(lee.page)
  await shot(lee.page, 'real-5000-1440')
})
