// Someone who opened a slate only through its project's link (/canvas/<id>?p=<key>), in the running app: a guest and a
// signed-in person who is not a member, at 1440 and on a phone. When the owner presents to everyone on the slate, they can
// follow, by the same rule that opens the slate for them; a key that is wrong, or none, learns nothing of the talk, not even
// that one is on; and once the owner turns the link off, the following ends.
// The accounts and their projects are deleted when the pages close (spec-cleanup.mjs), so it is safe on staging:
//   SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c scripts/playwright.config.mjs project-link-live-talk.spec.mjs
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
test.setTimeout(300000)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const call = (page, method, ...args) => page.evaluate(([m, a]) => window.Meteor.callAsync(m, ...a), [method, args])
const confirmed = (page, method, input) => page.evaluate(async ([m, i]) => {
  try { return await window.Meteor.callAsync(m, i) } catch (error) {
    if (error.error !== 'confirmation_required') throw error
    return window.Meteor.callAsync(m, { ...i, confirm: true })
  }
}, [method, input])

async function signUp(page, name) {
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor.status().connected, null, { timeout: 90000 })
  await page.evaluate((c) => new Promise((resolve, reject) => window.Accounts.createUser(c, (e) => (e ? reject(new Error(e.reason || e.message)) : resolve()))),
    { email: `talk-${name}-${randomBytes(6).toString('hex')}@probe.invalid`, password: randomBytes(18).toString('hex'), profile: { firstName: 'Talk', lastName: name } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
}
const desk = { viewport: { width: 1440, height: 900 } }
const phone = { viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, hasTouch: true }
const drawn = (page) => page.waitForFunction(() => (window.slate?.v2?.nodes?.allNodes?.length ?? 0) >= 2 && document.documentElement.classList.contains('sb-drawn'), null, { timeout: 60000 })
const quiet = async (page) => { await page.locator('[data-cookie-notice] button').click({ timeout: 3000 }).catch(() => {}) }
const follow = (page) => page.getByRole('button', { name: 'Follow presentation' })

/**
 * What the server tells this page of a slate's live state when asked with `opts`: every record it sends, as DDP messages,
 * until the subscription is ready (and a moment after). Nothing is drawn: this reads the wire.
 */
const liveStateBy = (page, shareId, opts) => page.evaluate(([id, o]) => new Promise((resolve) => {
  const heard = []
  const hear = (raw) => {
    let message
    try { message = JSON.parse(raw) } catch { return }
    if (message.collection === 'nativePresentationStates') heard.push({ msg: message.msg, id: message.id, live: Boolean(message.fields?.livePresentation) })
  }
  window.Meteor.connection._stream.on('message', hear)
  const done = (outcome) => setTimeout(() => { handle.stop(); resolve({ outcome, heard }) }, 1500)
  const handle = window.Meteor.subscribe('slates.presentationState', id, ...(o ? [o] : []), { onReady: () => done('ready'), onStop: (error) => done(error ? 'error' : 'stopped') })
}), [shareId, opts ?? null])

for (const [size, label] of [[desk, '1440px'], [phone, '390px']]) for (const who of ['a guest', 'a signed-in non-member']) {
  test(`${label}, ${who}: a live talk on a slate opened by its project's link is followed, and only while the link is on`, async ({ browser }) => {
    const owner = await (await browser.newContext(desk)).newPage()
    await signUp(owner, 'owner')
    const { projectId } = await call(owner, 'projects.create', { name: 'Field school' })
    const { shareId } = await call(owner, 'slates.importMermaid', { mermaid: 'flowchart LR\n  a[One] --> b[Two]', name: 'Plan', projectId })
    const key = (await confirmed(owner, 'projects.share', { projectId, link: 'viewer' })).link.url.split('/p/')[1]

    const context = await browser.newContext(size)
    const page = await context.newPage()
    if (who !== 'a guest') await signUp(page, 'visitor')
    await page.goto(`${ORIGIN}/canvas/${shareId}?p=${key}`)
    await drawn(page)
    await quiet(page)
    await expect(follow(page)).toHaveCount(0)

    const nodeIds = (await call(owner, 'slates.open', { shareId })).slateBase.nodes.map((node) => node.options.id)
    await call(owner, 'creativeSlates.startPresentation', shareId, { name: 'Talk', viewpoints: [{ nodeIds: nodeIds.slice(0, 1), narrative: 'Hello', duration: 5 }] })
    await expect(follow(page), 'the talk is offered to the link holder').toBeVisible({ timeout: 30000 })

    // a key that is wrong, or none, learns nothing of the talk; the right key, asked the same way, does (the probe works)
    const asker = await (await browser.newContext(desk)).newPage()
    await asker.goto(`${ORIGIN}/login?probe=1`)
    await asker.waitForFunction(() => window.Meteor?.status().connected, null, { timeout: 90000 })
    if (who !== 'a guest') await signUp(asker, 'asker')
    const wrong = await liveStateBy(asker, shareId, { projectKey: `${key.slice(0, -2)}zz` })
    const none = await liveStateBy(asker, shareId, null)
    const right = await liveStateBy(asker, shareId, { projectKey: key })
    expect(wrong.heard, 'a wrong key hears nothing').toEqual([])
    expect(none.heard, 'no key hears nothing').toEqual([])
    expect(wrong.outcome).toBe(none.outcome)
    expect(right.heard.some((one) => one.msg === 'added' && one.id === shareId && one.live), 'the right key hears the talk').toBe(true)

    // the owner turns the link off: the following ends, with no reload
    await confirmed(owner, 'projects.share', { projectId, link: 'none' })
    await expect(follow(page), 'the talk is no longer offered').toHaveCount(0, { timeout: 30000 })
    expect((await liveStateBy(asker, shareId, { projectKey: key })).heard, 'the old key hears nothing now').toEqual([])
    await context.close()
  })
}
