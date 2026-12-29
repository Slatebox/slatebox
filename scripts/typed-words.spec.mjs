// The words of a note whose text field was still open as the page crashed are there again at the next open: put back into the note
// with Undo, asked about when somebody changed the note meanwhile, and with the note itself when the slate never got it.
//   SLATEBOX_ORIGIN=http://localhost:3000 npx playwright test scripts/typed-words.spec.mjs
import { randomBytes } from 'node:crypto'
import { appendFileSync, mkdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { removeDisposable, signUpDisposable } from './spec-public-slate.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://localhost:3000', SHOTS = process.env.SLATEBOX_SHOTS || ''
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const say = (...line) => { console.log(...line); if (SHOTS) appendFileSync(`${SHOTS}/said.txt`, `${line.join(' ')}\n`) }
test.setTimeout(300000)
const hex = (n) => randomBytes(n).toString('hex')
const SIZES = { 1440: { viewport: { width: 1440, height: 900 } }, 390: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } }
const texts = (page) => page.evaluate(() => Object.fromEntries(window.slate.v2.nodes.allNodes.map((n) => [n.id, n.options.text])))
const middle = async (page, id) => { const b = await page.locator(`#slateCanvas [data-node-id="${id}"]`).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
const kept = (page) => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('slatebox:typed:')).length)

// (a session of its own for the same account, from a browser of its own: the one that signs out is over, whatever it traded)
const signIn = (page, token) => page.evaluate((one) => new Promise((done, no) => { window.Meteor.loginWithToken(one, (error) => (error ? no(new Error(error.reason)) : done())) }), token)
const secondSession = async (browser, page) => {
  const token = await page.evaluate(() => localStorage.getItem('Meteor.loginToken'))
  const context = await browser.newContext({ serviceWorkers: 'block' })
  try {
    const other = await context.newPage()
    await other.goto(`${ORIGIN}/library?probe=1`)
    await other.waitForFunction(() => window.Meteor?.status().connected, null, { timeout: 90000 })
    await signIn(other, token)
    return (await other.evaluate(() => window.Meteor.callAsync('getNewToken'))).token
  } finally { await context.close() }
}

for (const width of [1440, 390]) test(`${width}: words of an open field outlive the page`, async ({ browser }) => {
  const touch = width === 390
  const context = await browser.newContext({ serviceWorkers: 'block', ...SIZES[width] })
  const id = hex(8), shareId = hex(5)
  const open = async () => {
    const page = await context.newPage()
    await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
    await page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.length > 0 && window.slate.v2.collab?.synced, null, { timeout: 90000 })
    await page.waitForTimeout(1500)
    return page
  }
  const twice = async (page, x, y) => { if (touch) { await page.touchscreen.tap(x, y); await page.waitForTimeout(100); await page.touchscreen.tap(x, y) } else await page.mouse.dblclick(x, y) }
  const write = async (page, nid, words) => {
    await twice(page, ...await middle(page, nid))
    await expect(page.locator('.sb-inline-editor')).toBeVisible()
    await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(words, { delay: 15 })
  }
  const crash = async (page) => {
    await page.waitForTimeout(1300)
    expect(await kept(page), 'kept while typing').toBe(1)
    const gone = page.waitForEvent('crash')
    const cdp = await context.newCDPSession(page)
    cdp.send('Page.crash').catch(() => {})
    await gone
    await page.close()
  }
  const first = await context.newPage()
  let again = null, failed = null // again: a second sign-in of the account, to remove it after the sign-out
  try {
    await signUpDisposable(first, ORIGIN, 'typedwords')
    const node = (nid, text, x, y) => ({ options: { id: nid, text, xPos: x, yPos: y, width: 130, height: 90 }, relationships: { associations: [] } })
    const made = await first.evaluate((slate) => window.Meteor.callAsync('slates.update', { slate }).then(() => '', (e) => `${e.error}: ${e.reason || e.message}`), { shareId, options: { id, name: 'Words', isPublic: false, isPrivate: true, isUnlisted: false }, nodes: [node('a', 'Alpha', 9000, 9000), node('b', 'Bravo', 9170, 9000)] })
    expect(made).toBe('')
    const line = (page) => page.locator('[data-typed-words]')

    // nobody touched the note: back without a question, for everybody, one Undo
    let page = await open()
    await write(page, 'a', 'First send five to ourselves')
    await crash(page)
    const dev = await open() // (a page of the same browser: it gives them back)
    await expect(line(dev)).toHaveAttribute('data-typed-words', 'back', { timeout: 15000 })
    expect((await texts(dev)).a).toBe('First send five to ourselves')
    if (SHOTS) await dev.screenshot({ path: `${SHOTS}/${width}-back.png` })
    await expect.poll(() => kept(dev), { timeout: 15000 }).toBe(0) // (gone once the note is saved)
    page = await open()
    await expect.poll(async () => (await texts(page)).a, { timeout: 10000 }).toBe('First send five to ourselves')
    await expect(line(page)).toHaveCount(0)
    say(width, 'back in the note, and on the next page')
    await dev.bringToFront()
    await dev.locator('[data-typed="undo"]').click()
    await expect.poll(async () => (await texts(page)).a, { timeout: 10000 }).toBe('Alpha')
    say(width, 'Undo takes them out again')

    // somebody changed it meanwhile: both are shown, the person chooses
    await page.bringToFront()
    await write(page, 'b', 'My longer Bravo')
    await crash(page)
    await dev.bringToFront()
    await write(dev, 'b', 'Theirs'); await dev.keyboard.press('Enter')
    await dev.waitForTimeout(3000)
    page = await open()
    await expect(line(page)).toHaveAttribute('data-typed-words', 'choose', { timeout: 15000 })
    await expect(line(page)).toContainText('Theirs')
    await expect(line(page)).toContainText('My longer Bravo')
    expect((await texts(page)).b).toBe('Theirs')
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${width}-choose.png` })
    await page.locator('[data-typed="mine"]').click()
    await expect.poll(async () => (await texts(dev)).b, { timeout: 10000 }).toBe('My longer Bravo')
    await expect.poll(() => kept(page), { timeout: 15000 }).toBe(0)
    say(width, 'both shown; mine taken')

    // a new note the slate never got: once, in its place
    if (!touch) {
      const before = Object.keys(await texts(page)).length
      await page.mouse.dblclick(300, 700)
      await expect(page.locator('.sb-inline-editor')).toBeVisible()
      await page.keyboard.type('A thought of its own', { delay: 15 })
      await crash(page)
      page = await open()
      await expect.poll(async () => Object.values(await texts(page)).filter((t) => t === 'A thought of its own').length, { timeout: 15000 }).toBe(1)
      expect(Object.keys(await texts(page)).length).toBe(before + 1)
      await page.waitForTimeout(3000)
      const last = await open()
      expect(Object.values(await texts(last)).filter((t) => t === 'A thought of its own').length).toBe(1)
      say(width, 'a new note is back, once')
    }

    // a sign-out takes them from this browser
    await write(page, 'a', 'Nobody else reads this')
    await page.waitForTimeout(1300)
    expect(await kept(page)).toBe(1)
    again = await secondSession(browser, page)
    const out = await context.newPage()
    await out.goto(`${ORIGIN}/`)
    await out.getByRole('button', { name: /^Account, / }).first().click()
    await out.getByRole('menuitem', { name: 'Sign out' }).click()
    await out.waitForURL(/\/login/, { timeout: 30000 })
    // (both tabs go to the sign-in page: one that is on its way there is asked again)
    const there = (one) => kept(one).catch(() => 'on its way')
    await expect.poll(() => there(out), { timeout: 20000 }).toBe(0)
    await page.bringToFront()
    await page.waitForTimeout(4000)
    await expect.poll(() => there(page), { timeout: 20000 }).toBe(0)
    expect(await kept(out), 'the other tab writes none again').toBe(0)
    say(width, 'a sign-out takes them, in every tab')
  } catch (error) { failed = error } finally {
    // (what the cleanup says never hides what went wrong before it)
    try {
      if (again) {
        await first.goto(`${ORIGIN}/library?probe=1`)
        await first.waitForFunction(() => window.Meteor?.status().connected, null, { timeout: 90000 })
        await signIn(first, again)
      }
      await removeDisposable(first)
    } catch (error) { if (failed) say('an account stayed behind:', error.message); else failed = error }
    await context.close()
  }
  if (failed) throw failed
})

// (the look at the field is once a second: on a slow phone, in a long note, it may not be felt. Measured from the
// moment the field is read to the end of the write, and as what a letter takes, with the write and without, by turns.)
test('390: a long note on a slow phone: keeping its words costs no letter', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block', ...SIZES[390] }), page = await context.newPage()
  const id = hex(8), shareId = hex(5), long = 'One more line of the minutes of the meeting. '.repeat(440).trim() // (about 20,000 letters)
  try {
    await signUpDisposable(page, ORIGIN, 'typedlong')
    const made = await page.evaluate((slate) => window.Meteor.callAsync('slates.update', { slate }).then(() => '', (e) => `${e.error}: ${e.reason || e.message}`), { shareId,
      options: { id, name: 'Long', isPublic: false, isPrivate: true, isUnlisted: false }, nodes: [{ options: { id: 'a', text: long, xPos: 9000, yPos: 9000, width: 320, height: 420, fontSize: 6 }, relationships: { associations: [] } }] })
    expect(made).toBe('')
    await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
    await page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.length > 0 && window.slate.v2.collab?.synced, null, { timeout: 90000 })
    await page.waitForTimeout(1500)
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
    await page.evaluate(() => {
      const { setItem } = Storage.prototype
      window.writes = []
      Storage.prototype.setItem = function timed(key, value) { if (!String(key).startsWith('slatebox:typed:')) return setItem.call(this, key, value); if (window.keepNothing) return undefined; setItem.call(this, key, value); window.writes.push([Math.round((performance.now() - window.readAt) * 10) / 10, value.length]); return undefined }
      const { editor } = window.slate.v2.getNode('a'), { draft } = editor
      editor.draft = function read(...how) { window.readAt = performance.now(); return draft.apply(editor, how) }
      editor.startInline({ caret: 'end' })
    })
    // (each letter: from the key to the next frame after it)
    const letters = async (nothing) => page.evaluate(async (off) => {
      window.keepNothing = off
      const field = document.querySelector('.sb-inline-editor'), took = []
      field.focus()
      for (let i = 0; i < 60; i += 1) {
        const at = performance.now()
        document.execCommand('insertText', false, 'e')
        await new Promise((done) => { requestAnimationFrame(() => setTimeout(done, 0)) })
        took.push(performance.now() - at)
        await new Promise((done) => { setTimeout(done, 40) })
      }
      return took.sort((a, b) => a - b).map((ms) => Math.round(ms))
    }, nothing)
    const [on, off] = [[], []]
    for (let turn = 0; turn < 3; turn += 1) { off.push(...await letters(true)); on.push(...await letters(false)) }
    const at = (all, share) => [...all].sort((a, b) => a - b)[Math.floor(all.length * share)]
    const writes = await page.evaluate(() => window.writes)
    say('a long note, six times slower: a letter takes (half, 95 of 100, most) with the words kept', at(on, 0.5), at(on, 0.95), Math.max(...on), 'and without', at(off, 0.5), at(off, 0.95), Math.max(...off), 'ms; one look and write', JSON.stringify(writes.at(-1)), 'of', writes.length)
    expect(writes.length, 'the words were kept').toBeGreaterThan(3)
    expect(Math.max(...writes.map(([ms]) => ms)), 'one look and write, on a phone six times slower').toBeLessThan(50)
    expect(at(on, 0.95) - at(off, 0.95), 'what keeping adds to a letter').toBeLessThan(16)
  } finally { await removeDisposable(page).catch((error) => say('an account stayed behind:', error.message)); await context.close() }
})
