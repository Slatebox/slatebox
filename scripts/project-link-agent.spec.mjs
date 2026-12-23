// What the server saves on a slate while someone has it open through a project's link (/canvas/<id>?p=<key>), in the running
// app: an agent's edit or an import is drawn on their page with no reload, for an editor and for a viewer, signed in or a guest.
// Only an editor is sent the words behind it. Once the owner turns the link off, the page is sent nothing more.
// The owner is not on the slate, so nothing reaches the page through the live room.
// The accounts and their projects are deleted when the pages close (spec-cleanup.mjs):
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs project-link-agent.spec.mjs
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
test.setTimeout(240000)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const call = (page, method, input) => page.evaluate(([m, i]) => window.Meteor.callAsync(m, i), [method, input])
const share = (page, input) => page.evaluate(async (i) => {
  try { return await window.Meteor.callAsync('projects.share', i) } catch (error) {
    if (error.error !== 'confirmation_required') throw error
    return window.Meteor.callAsync('projects.share', { ...i, confirm: true })
  }
}, input)

async function person(browser, name) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor.status().connected, null, { timeout: 90000 })
  if (name) {
    await page.evaluate((c) => new Promise((resolve, reject) => window.Accounts.createUser(c, (e) => (e ? reject(new Error(e.reason || e.message)) : resolve()))),
      { email: `link-${name}-${randomBytes(6).toString('hex')}@probe.invalid`, password: randomBytes(18).toString('hex'), profile: { firstName: 'Link', lastName: name } })
    await page.waitForFunction(() => Boolean(window.Meteor.userId()))
  }
  return page
}
const drawn = (page) => page.waitForFunction(() => (window.slate?.v2?.nodes?.allNodes?.length ?? 0) >= 2 && document.documentElement.classList.contains('sb-drawn'), null, { timeout: 60000 })
const says = (page) => page.evaluate(() => (window.slate?.v2?.nodes?.allNodes ?? []).map((node) => String(node.options.text ?? '').replace(/<[^>]+>/g, '').trim()))
/** The saved runs this page was sent: whether each came with the words behind it. */
const runs = (page) => page.evaluate(() => window.Meteor.connection._mongo_livedata_collections.slateOperationRuns.find().fetch().map((run) => Object.hasOwn(run, 'userMessage')))

for (const role of ['editor', 'viewer']) {
  test(`${role} link: what the server saves shows with no reload, until the link is off`, async ({ browser }) => {
    const owner = await person(browser, 'owner')
    const { projectId } = await call(owner, 'projects.create', { name: 'Field school' })
    const { shareId } = await call(owner, 'slates.importMermaid', { mermaid: 'flowchart LR\n  a[One] --> b[Two]', name: 'Plan', projectId })
    const key = (await share(owner, { projectId, link: role })).link.url.split('/p/')[1]
    const pages = [await person(browser, 'member'), await person(browser, null)]
    for (const page of pages) {
      await page.goto(`${ORIGIN}/canvas/${shareId}?p=${key}`)
      await drawn(page)
      await expect.poll(() => page.evaluate(() => window.Meteor.userId()), { timeout: 30000 }).not.toBeNull()
      await expect.poll(() => page.evaluate(() => !window.slate.v2.isReadOnly()), { timeout: 30000 }).toBe(role === 'editor')
      await page.evaluate(() => { window.sameLoad = true })
    }
    await pages[0].waitForTimeout(2000)
    const at = Date.now()
    await call(owner, 'slates.importMermaid', { shareId, mermaid: 'flowchart LR\n  c[Three] --> d[Four]' })
    for (const page of pages) await expect.poll(() => says(page), { timeout: 15000 }).toEqual(expect.arrayContaining(['One', 'Two', 'Three', 'Four']))
    console.log(`${role}: on both pages ${Date.now() - at} ms after the save was asked for`)
    for (const page of pages) {
      const sent = await runs(page)
      expect(sent.length).toBeGreaterThan(0)
      expect(new Set(sent), 'the words behind a run go to an editor only').toEqual(new Set([role === 'editor']))
      expect(await page.evaluate(() => window.sameLoad)).toBe(true)
    }
    // an editor's link lowered while the page is open: the changes go on, the words behind them no longer come
    if (role === 'editor') {
      await share(owner, { projectId, link: 'viewer' })
      for (const page of pages) await expect.poll(() => page.evaluate(() => window.slate.v2.isReadOnly()), { timeout: 15000 }).toBe(true)
      await call(owner, 'slates.importMermaid', { shareId, mermaid: 'flowchart LR\n  g[Seven] --> h[Eight]' })
      for (const page of pages) {
        await expect.poll(() => says(page), { timeout: 15000 }).toEqual(expect.arrayContaining(['Seven', 'Eight']))
        const all = await says(page)
        expect(all.filter((text) => text === 'Three'), 'nothing is drawn twice').toHaveLength(1)
        expect(new Set(await runs(page)), 'no words behind a run any more').toEqual(new Set([false]))
        expect(await page.evaluate(() => window.sameLoad)).toBe(true)
      }
    }
    // off: whatever these pages do next, they are sent no more
    const before = await Promise.all(pages.map((page) => runs(page).then((all) => all.length).catch(() => 0)))
    await share(owner, { projectId, link: 'none' })
    await pages[0].waitForTimeout(5000)
    await call(owner, 'slates.importMermaid', { shareId, mermaid: 'flowchart LR\n  e[Five] --> f[Six]' })
    await pages[0].waitForTimeout(5000)
    for (const [i, page] of pages.entries()) {
      expect(await says(page)).not.toEqual(expect.arrayContaining(['Five']))
      expect(await runs(page).then((all) => all.length).catch(() => 0)).toBeLessThanOrEqual(before[i])
    }
    await Promise.all([owner, ...pages].map((page) => page.context().close()))
  })
}
