// Ask Slatebox walked as people use it, in the built app with the server's own part running: a guest's words from the start page to a
// kept slate, a preview changed while it waits, every kind of file, two at once, a drop, a paste, one that is refused, a page reloaded
// in the middle, a student, somebody who may only look, a slate with a board, and the keyboard alone. The agent is a stand-in behind the
// server's AI connection (chat-flow-model.mjs). Every step says ok or RED and the walk goes on, so a build shows all of its reds at once.
//   cd scripts && SLATEBOX_ORIGIN=... SLATEBOX_MONGO=<url> SLATEBOX_DRIVER=<the build's mongodb package> SLATEBOX_MODEL_LOG=<file> npx playwright test chat-flow-walk.spec.mjs
// SLATEBOX_SHOTS=<folder> keeps a picture of each step. SLATEBOX_HEIC=<file>: a photo as an iPhone writes it. Needs SLATEBOX_START_TEXT_TALK=1.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { expect, test } from '@playwright/test'
import { bomb, budget, january, lockedOffice, oldOffice, pdf, talk } from './fixtures/chat-files/files.mjs'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS, LOG = process.env.SLATEBOX_MODEL_LOG
test.setTimeout(900000)
const phone = (width) => ({ viewport: { width, height: width === 320 ? 640 : 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
const VIEWS = { 1440: { viewport: { width: 1440, height: 900 } }, 390: phone(390), 320: phone(320), '1440-dark': { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' }, '390-dark': { ...phone(390), colorScheme: 'dark' } }
const WORDS = 'a newsletter for my church'

// ---- the page ------------------------------------------------------------------------------------------------------------
const panel = (page) => page.locator('aside[aria-label="Ask Slatebox"]')
const box = (page) => panel(page).getByRole('textbox', { name: 'Message Slatebox' }).or(panel(page).getByRole('combobox', { name: 'Message Slatebox' })).first()
// (before Ask Slatebox was one conversation its list had no name of its own: what scrolls is looked at, so that such a build is judged by what it shows)
const TALK = '[data-conversation], [data-conversation-history]:not(:has([data-conversation]))'
const said = (page) => panel(page).locator(TALK).first()
const keepRow = (page) => panel(page).locator('[data-keep-row]')
const input = (page) => panel(page).locator('[data-attach-input]')
const nodes = (page) => page.evaluate(() => window.slate.v2.getAllNodes().map(({ options: o }) => ({ id: o.id, text: String(o.text ?? ''), page: Boolean(o.page), image: Boolean(o.image) })))
const kept = async (page) => (await nodes(page)).filter(({ id }) => id !== 'theirs' && !/^preview-/.test(id))
const requests = () => (LOG && existsSync(LOG) ? readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [])
const mongo = (work, ...args) => execFileSync(process.execPath, ['-e', `const { MongoClient } = require(process.env.SLATEBOX_DRIVER); (async () => { const c = await MongoClient.connect(process.env.SLATEBOX_MONGO); const db = c.db('meteor'); const args = process.argv.slice(1); const out = await (${work})(db, ...args); console.log(JSON.stringify(out ?? null)); await c.close() })()`, ...args], { env: { ...process.env, NODE_OPTIONS: '' } }).toString().trim()
/** All of the drafts of a minute again, so a long walk is not a wait. */
const fresh = async (page) => mongo('async (db, id) => { await db.collection("users").updateOne({ _id: id }, { $unset: { workshopDraftAvailableAt: 1, workshopDraftBurst: 1, mapChatAvailableAt: 1 } }) }', await page.evaluate(() => window.Meteor.userId()))
async function onCanvas(page) {
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes && window.Meteor?.userId?.(), null, { timeout: 90000 })
  return new URL(page.url()).pathname.split('/').pop()
}
async function opened(page) {
  const shareId = await onCanvas(page)
  if (!await panel(page).waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false)) await page.locator('[data-conversation-toggle]').first().click()
  await expect(box(page)).toBeVisible({ timeout: 30000 })
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 1200 }).catch(() => {})
  return shareId
}
/** The guest in this browser becomes a person with a confirmed address, as signing up makes them (a self-hosted server's agent is for its members). */
async function member(page) {
  await page.waitForFunction(() => window.Meteor?.userId?.(), null, { timeout: 60000 })
  mongo('async (db, id) => { await db.collection("users").updateOne({ _id: id }, { $set: { isAnonymous: false, emails: [{ address: id.toLowerCase() + "@walk.invalid", verified: true }], "profile.firstName": "Rosa" } }) }', await page.evaluate(() => window.Meteor.userId()))
  await page.waitForFunction(() => window.Meteor.user()?.isAnonymous === false, null, { timeout: 60000 })
}
/** One note of their own on the slate, in the database: on an empty slate what is made is there at once, and nothing waits for Keep. */
const noteOfTheirs = (page) => mongo('async (db, shareId) => { await db.collection("slates").updateOne({ shareId, nodes: { $size: 0 } }, { $set: { nodes: [{ options: { id: "theirs", text: "Our notes", xPos: 5000, yPos: 5760, width: 200, height: 60 }, relationships: { associations: [] } }] }, $inc: { revision: 1 } }) }', new URL(page.url()).pathname.split('/').pop())
const empty = async (page) => { await page.goto(`${ORIGIN}/new?empty=1`); await opened(page); noteOfTheirs(page); await member(page); await page.reload(); return opened(page) }
const say = async (page, words) => { await expect(box(page)).toBeEnabled({ timeout: 15000 }); await box(page).fill(words); await box(page).press('Enter') }
const shows = (page, words, timeout = 60000) => expect(said(page)).toContainText(words, { timeout })
const inSight = (locator) => locator.evaluate((el) => {
  const r = el.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
  return r.height > 0 && r.top >= -1 && r.bottom <= window.innerHeight + 1 && r.left >= -1 && r.right <= window.innerWidth + 1 && Boolean(at && (el.contains(at) || at.contains(el)))
})
/** Whatever stands between the last thing said and the message box. */
const between = (page) => panel(page).evaluate((el, talk) => {
  const message = el.querySelector('form[aria-label="Message Slatebox"] textarea:not([aria-hidden])')?.getBoundingClientRect(), list = el.querySelector(talk)?.getBoundingClientRect()
  if (!message || !list) return ['no list of what was said']
  const inside = el.querySelector('[data-message-box]')
  return [...el.querySelectorAll('button, p, [role=group], img')].filter((one) => {
    if (inside?.contains(one) || one.closest(talk)) return false
    const r = one.getBoundingClientRect()
    return r.height > 1 && r.width > 1 && r.top >= list.bottom - 1 && r.bottom <= message.top + 1
  }).map((one) => (one.textContent || one.getAttribute('aria-label') || one.tagName).trim().slice(0, 60))
}, TALK)
/** What the owner asked never to see again, in a talk that is going on. */
const LEFT = /What should happen on this slate|Build a workshop|Add interactive behavior|From a picture or document|Agent preview|\b\d+ connections?\b|Keep or discard the preview to write again|Draw an announcement|Draft from this brief|How this slate started/
async function clean(page) {
  expect(await panel(page).innerText(), 'nothing of the old pane').not.toMatch(LEFT)
  expect(await between(page), 'between the last turn and the box').toEqual([])
  expect(await inSight(box(page)), 'the box').toBe(true)
  await expect(box(page)).toBeEnabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'off the side').toBeLessThanOrEqual(0)
}
const noNote = async (page, words) => expect((await nodes(page)).map(({ text }) => text).filter((text) => text.toLowerCase().includes(words.toLowerCase())), 'their words on the slate').toEqual([])

/** Steps of one walk: each is done, pictured and said, and a red one does not end it. */
function walker(page, tag) {
  const reds = []
  let n = 0
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const step = async (name, work) => {
    n += 1
    let why = null
    try { await work() } catch (error) { why = String(error.message ?? error).replace(/\u001b\[[0-9;]*m/g, '').split('\n').filter(Boolean).slice(0, 5).join(' | ').slice(0, 500); reds.push(name) }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag}-${String(n).padStart(2, '0')}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}.png` }).catch(() => {})
    console.log(`${why ? 'RED ' : 'ok  '} ${tag} ${n}. ${name}${why ? `: ${why}` : ''}`)
  }
  const done = () => { if (errors.length) { reds.push('page errors'); console.log(`RED  ${tag} page errors: ${[...new Set(errors)].join(' | ').slice(0, 600)}`) } expect(reds).toEqual([]) }
  return { step, done }
}

for (const [view, use] of Object.entries(VIEWS)) test.describe(view, () => {
  test.use(use)

  test('words from the start page, a question, an answer, a preview, warmer while it waits, kept', async ({ page }) => {
    const { step, done } = walker(page, `path-${view}`)
    await empty(page)
    await page.goto(`${ORIGIN}/new`)
    const first = page.locator('textarea[data-first-text]')
    await step('the start page has the box and the paperclip', async () => {
      await expect(first).toBeVisible({ timeout: 60000 })
      await expect(page.locator('[data-attach]').first()).toBeVisible()
    })
    await first.fill(WORDS)
    await first.press('Enter')
    let asked = 'question'
    await step('the slate opens on their words, and they stand only in the talk', async () => {
      await onCanvas(page)
      await expect(panel(page)).toBeVisible({ timeout: 30000 })
      await expect(said(page)).toContainText(WORDS, { timeout: 30000 })
      await noNote(page, 'newsletter')
      expect((await said(page).innerText()).split(WORDS).length, 'said once').toBe(2)
    })
    await step('a question, the box right under it', async () => {
      await expect(said(page)).toContainText(/What is in this issue\?|Which one\?|to look at/, { timeout: 90000 })
      if (!/What is in this issue/.test(await said(page).innerText())) { asked = 'made'; return }
      await clean(page)
      await noNote(page, 'newsletter')
    })
    if (asked === 'question') {
      await step('answered, and a plan comes', async () => {
        await say(page, 'Sunday services and the bake sale')
        await expect(panel(page).locator('[data-start-talk-build]')).toBeVisible({ timeout: 90000 })
        await noNote(page, 'newsletter for my church')
        await clean(page)
      })
      await step('Build it: on the slate at once, or designs to choose from', async () => {
        await panel(page).locator('[data-start-talk-build]').click({ timeout: 8000 }).catch(() => {}) // (it goes on by itself after a while)
        await expect(panel(page).locator('[data-landed="here"]').or(page.locator('[data-design-use]')).first()).toBeVisible({ timeout: 180000 })
        await page.waitForTimeout(3000)
        await clean(page)
      })
    }
    await step('make it warmer', async () => {
      await fresh(page)
      await say(page, 'make it warmer')
      await expect(said(page)).toContainText('make it warmer', { timeout: 15000 })
      await page.waitForTimeout(1500)
      await clean(page)
    })
    await step('its answer is there, and waits for Keep', async () => {
      await expect(panel(page).locator('[data-wait-words]')).toHaveCount(0, { timeout: 180000 })
      expect(await inSight(keepRow(page).or(page.locator('[data-design-use]')).first()), 'Keep in sight').toBe(true)
      await page.waitForTimeout(2500)
      await clean(page)
      expect(await panel(page).innerText()).not.toMatch(/could not|went wrong|not available/i)
    })
    await step('kept: it is on the slate, their request is not', async () => {
      await keepRow(page).getByRole('button', { name: 'Keep changes' }).or(page.locator('[data-design-use]')).first().click({ timeout: 20000 })
      await expect.poll(async () => (await kept(page)).length, { timeout: 90000 }).toBeGreaterThan(2)
      await noNote(page, WORDS)
      await expect(keepRow(page)).toHaveCount(0, { timeout: 60000 })
    })
    await step('after a reload the talk is one conversation still', async () => {
      await page.reload()
      await opened(page)
      await shows(page, 'make it warmer')
      expect((await said(page).innerText()).split(WORDS).length, 'said once').toBe(2)
      await clean(page)
    })
    done()
  })

  test('a design in steps: three to choose from, words while they wait, a file with them, one used', async ({ page }) => {
    const { step, done } = walker(page, `design-${view}`)
    await empty(page)
    await page.goto(`${ORIGIN}/new`)
    const first = page.locator('textarea[data-first-text]'), use = page.locator('[data-design-use]'), INVITE = 'A wedding invitation for Wren and Otis, September 18, in the orchard'
    await step('three designs come', async () => {
      await first.fill(INVITE)
      await first.press('Enter')
      await onCanvas(page)
      await expect(page.locator('[data-design-take]')).toHaveCount(3, { timeout: 180000 })
      await expect(use).toBeEnabled({ timeout: 60000 })
      expect((await said(page).innerText()).split(INVITE).length, 'said once').toBe(2)
      await noNote(page, 'wedding invitation')
      await clean(page)
      expect(await inSight(use), 'Use this one').toBe(true)
    })
    await step('warmer, while they wait', async () => {
      await fresh(page)
      await say(page, 'make it warmer')
      await expect(said(page)).toContainText('make it warmer', { timeout: 15000 })
      await page.waitForTimeout(4000)
      await clean(page)
    })
    await step('one of them used', async () => {
      await expect(use).toBeEnabled({ timeout: 120000 })
      await use.click()
      await expect.poll(async () => (await kept(page)).filter((one) => one.page).length, { timeout: 90000 }).toBe(1)
      if (!await panel(page).isVisible()) await page.locator('[data-conversation-toggle]').first().click()
      await page.waitForTimeout(1500)
      await clean(page)
      // (nobody has moved the view: the one they chose stands whole in the canvas beside or over the conversation)
      const out = await page.evaluate(() => {
        const { v2 } = window.slate, o = v2.getAllNodes().map(({ options }) => options).find((one) => one.page), x = o.x ?? o.xPos, y = o.y ?? o.yPos
        const from = v2.worldToClient({ x, y }), to = v2.worldToClient({ x: x + o.width, y: y + o.height }), at = v2.element.getBoundingClientRect()
        return [at.left - from.x, at.top - from.y, to.x - at.right, to.y - at.bottom].map(Math.round)
      })
      expect(Math.max(...out), `whole in the canvas, past its edges by ${out}`).toBeLessThanOrEqual(1)
    })
    await step('a document attached beside the page, with words', async () => {
      await fresh(page)
      const before = requests().length
      await input(page).setInputFiles([{ name: 'January.docx', mimeType: '', buffer: january() }], { timeout: 8000 })
      await expect(panel(page).locator('[data-attached="ready"]')).toHaveCount(1, { timeout: 60000 })
      await say(page, 'what is in this?')
      await expect.poll(() => requests().slice(before).some(({ last }) => last.includes('Parents evening')), { timeout: 60000 }).toBe(true)
      await expect(panel(page).locator('[data-wait-words]')).toHaveCount(0, { timeout: 90000 })
      await clean(page)
    })
    done()
  })

  test('a guest, where the agent is for members: their words are in the talk only, and what to do is said there', async ({ page }) => {
    const { step, done } = walker(page, `guest-${view}`)
    await page.goto(`${ORIGIN}/new`)
    const first = page.locator('textarea[data-first-text]')
    await step('a file at the start page, by somebody with no account yet', async () => {
      await expect(first).toBeVisible({ timeout: 60000 })
      await page.locator('[data-attach-input]').first().setInputFiles([{ name: 'January.docx', mimeType: '', buffer: january() }], { timeout: 8000 })
      await expect(page.locator('[data-attached]').or(page.getByRole('alert')).first()).toBeVisible({ timeout: 30000 })
      await page.waitForTimeout(2500)
      console.log(`     says: ${(await page.getByRole('alert').allInnerTexts()).join(' / ')}`)
    })
    await step('their words, sent', async () => {
      await first.fill(WORDS)
      await first.press('Enter')
      await onCanvas(page)
      await expect(said(page)).toContainText(WORDS, { timeout: 40000 })
      await page.waitForTimeout(6000)
      expect((await said(page).innerText()).split(WORDS).length, 'said once').toBe(2)
      await clean(page)
    })
    await step('asked again, the answer is in the talk', async () => {
      await say(page, 'make it warmer')
      await page.waitForTimeout(5000)
      await clean(page)
    })
    done()
  })

  test('files: two at once, a drop, a paste, a refused one, and a page reloaded in the middle', async ({ page }) => {
    const { step, done } = walker(page, `files-${view}`)
    await empty(page)
    const word = { name: 'January events for the whole parish and its friends.docx', mimeType: '', buffer: january() }, sheet = { name: 'budget.xlsx', mimeType: '', buffer: budget() }
    await step('two at once: a chip each, ready', async () => {
      await input(page).setInputFiles([word, sheet], { timeout: 8000 })
      await expect(panel(page).locator('[data-attached="ready"]')).toHaveCount(2, { timeout: 60000 })
      expect(await inSight(box(page))).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    })
    await step('no words: asked what to do with them, with two or three answers', async () => {
      await panel(page).locator('[data-ask-send]').click({ timeout: 8000 })
      await shows(page, 'What should I do with these 2 files?', 15000)
      const answers = panel(page).locator('[data-answers] button')
      expect(await answers.count()).toBeGreaterThanOrEqual(2)
      expect(await answers.count()).toBeLessThanOrEqual(3)
      await clean(page)
    })
    await step('answered in words: both are read', async () => {
      const before = requests().length
      await say(page, 'what is in these?')
      await shows(page, 'I read Parents evening and the budget in it.')
      const [request] = requests().slice(before)
      expect(request.last).toContain('Parents evening')
      expect(request.last).toContain('12.5%')
      await clean(page)
    })
    await step('yes: the files go along with the answer', async () => {
      await fresh(page)
      const before = requests().length
      await say(page, 'yes, as three notes')
      await expect(keepRow(page)).toBeVisible({ timeout: 90000 })
      expect(requests().slice(before)[0].last, 'read again').toContain('Parents evening')
      await clean(page)
    })
    await step('dropped on the conversation', async () => {
      const data = await page.evaluateHandle((bytes) => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(bytes)], 'list.csv', { type: 'text/csv' })); return d }, [...Buffer.from('Who,What\nAnn,Bake sale\n')])
      await said(page).dispatchEvent('dragenter', { dataTransfer: data })
      await said(page).dispatchEvent('dragover', { dataTransfer: data })
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/files-${view}-over.png` })
      await said(page).dispatchEvent('drop', { dataTransfer: data })
      await expect(panel(page).locator('[data-attached="ready"]')).toHaveCount(1, { timeout: 30000 })
    })
    await step('sent with words that change the preview: read with them', async () => {
      await fresh(page)
      const before = requests().length
      await say(page, 'add who does what from this')
      await expect.poll(() => requests().length, { timeout: 60000 }).toBeGreaterThan(before)
      const sent = requests().slice(before).map(({ last }) => last).join('\n')
      expect(sent).toContain('Bake sale')
      expect(sent).toContain('waitingPreview')
      await expect(panel(page).locator('[data-wait-words]')).toHaveCount(0, { timeout: 90000 })
      await expect(keepRow(page)).toHaveCount(1)
      await clean(page)
    })
    await step('pasted: a picture', async () => {
      const picture = await sharp({ create: { width: 640, height: 420, channels: 3, background: '#7a9e7e' } }).png().toBuffer()
      await box(page).focus()
      await page.evaluate((bytes) => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(bytes)], 'image.png', { type: 'image/png' })); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }, [...picture])
      await expect(panel(page).locator('[data-attached="ready"]')).toHaveCount(1, { timeout: 30000 })
    })
    await step('put it on the slate: it joins what waits, with no request', async () => {
      const before = requests().length
      await say(page, 'Put it on the slate')
      await expect(panel(page).locator('[data-wait-words]')).toHaveCount(0, { timeout: 60000 })
      await expect.poll(async () => (await nodes(page)).some(({ image }) => image), { timeout: 30000 }).toBe(true)
      expect(requests().length).toBe(before)
      await clean(page)
    })
    await step('one that cannot be taken: one plain line, and the box goes on', async () => {
      await input(page).setInputFiles([{ name: 'song.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('x') }], { timeout: 8000 })
      await expect(panel(page).getByRole('alert')).toContainText('song.mp3', { timeout: 10000 })
      await expect(box(page)).toBeEnabled()
    })
    await step('one that only looks right: refused by what it holds', async () => {
      await input(page).setInputFiles([{ name: 'contract.pdf', mimeType: 'application/pdf', buffer: pdf({ locked: true }) }], { timeout: 8000 })
      await expect(panel(page).getByRole('alert')).toContainText('contract.pdf', { timeout: 30000 })
      await expect(panel(page).locator('[data-attached]')).toHaveCount(0)
    })
    await step('reloaded in the middle: the talk is there, a file said once', async () => {
      await fresh(page)
      await say(page, 'make it warmer and friendlier')
      await page.waitForTimeout(300)
      await page.reload()
      await opened(page)
      await shows(page, 'what is in these?')
      expect((await panel(page).locator(`[data-file-chip="${word.name}"]`).count()), 'its chip').toBe(1)
      await clean(page)
      await expect(panel(page).locator('[data-wait-words]')).toHaveCount(0, { timeout: 30000 })
    })
    await step('and the talk goes on', async () => {
      await fresh(page)
      await say(page, 'what is in the budget sheet again?')
      await expect(said(page).locator('[data-chat-turn="slatebox"]').last()).toContainText('the budget', { timeout: 60000 })
    })
    done()
  })
})

test.describe('one of each', () => {
  test.use(VIEWS[1440])
  test('every kind of file is read or put on the slate, one after another', async ({ page }) => {
    const { step, done } = walker(page, 'kinds')
    await empty(page)
    const photo = sharp({ create: { width: 900, height: 600, channels: 3, background: '#d98a3d' } })
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 60"><rect width="90" height="60" rx="8" fill="#c33"/><circle cx="45" cy="30" r="16" fill="#fff"/></svg>')
    const drawio = '<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" value="Intake" style="rounded=0;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="120" height="60" as="geometry"/></mxCell></root></mxGraphModel></diagram></mxfile>'
    const scene = JSON.stringify({ type: 'excalidraw', elements: [{ id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 50 }, { id: 't', type: 'text', x: 0, y: 0, width: 50, height: 20, text: 'Intake', containerId: 'a' }] })
    const READ = { picture: 'a picture', words: 'Parents evening', sheet: 'the budget', flow: 'the flow', sale: 'the bake sale' }
    for (const [name, bytes, found] of [
      ['wall.png', await photo.clone().png().toBuffer(), READ.picture], ['wall.jpg', await photo.clone().jpeg().toBuffer(), READ.picture], ['wall.gif', await photo.clone().gif().toBuffer(), READ.picture], ['wall.webp', await photo.clone().webp().toBuffer(), READ.picture],
      ...(process.env.SLATEBOX_HEIC ? [['IMG_0412.heic', readFileSync(process.env.SLATEBOX_HEIC), READ.picture]] : []),
      ['logo.svg', svg, READ.picture], ['menu.pdf', pdf({ pages: 2 }), null], ['January.docx', january(), READ.words], ['budget.xlsx', budget(), READ.sheet], ['sale.csv', Buffer.from('Who,What\nAnn,Bake sale\n'), READ.sale],
      ['evening.pptx', talk(), null], ['notes.txt', Buffer.from('Bake sale on Saturday at ten.'), READ.sale], ['notes.md', Buffer.from('# Saturday\n\n- Bake sale at ten\n'), READ.sale],
      ['flow.mmd', Buffer.from('flowchart LR\nIntake-->Review\n'), READ.flow], ['flow.drawio', Buffer.from(drawio), READ.flow], ['flow.excalidraw', Buffer.from(scene), READ.flow],
    ]) await step(name, async () => {
      await fresh(page)
      const before = requests().length
      await input(page).setInputFiles([{ name, mimeType: '', buffer: bytes }], { timeout: 8000 })
      await expect(panel(page).locator('[data-attached="ready"]')).toHaveCount(1, { timeout: 60000 })
      await say(page, 'what is in it?')
      await expect.poll(() => requests().length, { timeout: 60000 }).toBeGreaterThan(before)
      const answer = said(page).locator('[data-chat-turn="slatebox"]').last()
      await expect(answer).toContainText('Shall I put it on the slate?', { timeout: 60000 })
      if (found) await expect(answer).toContainText(found)
      await clean(page)
    })
    for (const [name, bytes] of [['locked.docx', lockedOffice()], ['old.xls', oldOffice()], ['bomb.docx', bomb({ honest: true })], ['empty.txt', Buffer.alloc(0)], ['tool.docx', Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0, 0, 1, 2])]]) await step(`${name} is refused in words`, async () => {
      await input(page).setInputFiles([{ name, mimeType: '', buffer: bytes }], { timeout: 8000 })
      await expect(panel(page).getByRole('alert')).toContainText(name, { timeout: 40000 })
      await expect(panel(page).locator('[data-attached]')).toHaveCount(0)
      console.log(`     ${await panel(page).getByRole('alert').first().innerText()}`)
    })
    for (const [name, bytes, words] of [['logo.svg', svg, 'Put it on the slate'], ['budget.xlsx', budget(), 'Put the table on the slate'], ['flow.mmd', Buffer.from('flowchart LR\nIntake-->Review\n'), 'Draw it here']]) await step(`${name}: "${words}", with no request`, async () => {
      await fresh(page)
      const before = requests().length
      if (await keepRow(page).count()) await say(page, 'discard it')
      await input(page).setInputFiles([{ name, mimeType: '', buffer: bytes }], { timeout: 8000 })
      await expect(panel(page).locator('[data-attached="ready"]')).toHaveCount(1, { timeout: 60000 })
      await say(page, words)
      await expect(panel(page).locator('[data-wait-words]')).toHaveCount(0, { timeout: 60000 })
      await page.waitForTimeout(3000)
      expect(requests().length).toBe(before)
      expect(await panel(page).innerText()).not.toMatch(/went wrong|could not/i)
    })
    done()
  })
})

for (const view of ['1440', '390']) test.describe(`other people and boards, ${view}`, () => {
  test.use(VIEWS[view])

  test('a slate with a board', async ({ page }) => {
    const { step, done } = walker(page, `board-${view}`)
    await empty(page)
    await step('a board is previewed and kept', async () => {
      await say(page, 'Add a retro')
      await expect(keepRow(page)).toBeVisible({ timeout: 90000 })
      await clean(page)
      await keepRow(page).getByRole('button', { name: 'Keep changes' }).click()
      await expect(keepRow(page)).toHaveCount(0, { timeout: 60000 })
      await page.waitForTimeout(2500)
      if (!await panel(page).isVisible()) await page.locator('[data-conversation-toggle]').first().click()
      await expect(box(page)).toBeVisible({ timeout: 30000 })
    })
    await step('the talk beside the board: nothing between it and the box', () => clean(page))
    await step('a file with a question is read', async () => {
      await fresh(page)
      await input(page).setInputFiles([{ name: 'January.docx', mimeType: '', buffer: january() }], { timeout: 8000 })
      await expect(panel(page).locator('[data-attached="ready"]')).toHaveCount(1, { timeout: 60000 })
      const before = requests().length
      await say(page, 'draw what is in this beside the board')
      await expect.poll(() => requests().slice(before).some(({ last }) => last.includes('Parents evening')), { timeout: 60000 }).toBe(true)
      await expect(panel(page).locator('[data-wait-words]')).toHaveCount(0, { timeout: 90000 })
      await clean(page)
    })
    await step('after a reload', async () => { await page.reload(); await opened(page); await shows(page, 'draw what is in this beside the board'); await clean(page) })
    done()
  })

  test('a student, where the school has the agent off, and somebody who may only look', async ({ page, browser }) => {
    const { step, done } = walker(page, `student-${view}`)
    const shareId = await empty(page)
    await say(page, 'Plan → Build → Ship')
    await expect(keepRow(page)).toBeVisible({ timeout: 90000 })
    await keepRow(page).getByRole('button', { name: 'Keep changes' }).click()
    await expect.poll(async () => (await kept(page)).length, { timeout: 60000 }).toBeGreaterThan(2)
    const other = await browser.newContext(VIEWS[view]), look = await other.newPage(), theirs = walker(look, `viewer-${view}`)
    mongo('async (db, shareId) => { await db.collection("slates").updateOne({ shareId }, { $set: { "options.isPublic": true, "options.isUnlisted": true, "options.viewOnly": true, isPublic: true, isUnlisted: true } }) }', shareId)
    await theirs.step('the slate opens to look at', async () => { await look.goto(`${ORIGIN}/canvas/${shareId}`); await look.waitForFunction(() => window.slate?.v2?.getAllNodes, null, { timeout: 60000 }); await look.waitForTimeout(4000) })
    await theirs.step('no way to attach a file to what they may not change', async () => {
      const toggle = look.locator('[data-conversation-toggle]').first()
      if (await toggle.isVisible()) { await toggle.click(); await look.waitForTimeout(2000) }
      if (await input(look).count()) { await input(look).setInputFiles([{ name: 'January.docx', mimeType: '', buffer: january() }]); await look.waitForTimeout(2500); console.log(`     says: ${(await panel(look).innerText()).slice(-300).replace(/\n/g, ' / ')}`) }
      expect((await panel(look).locator('[data-attached="ready"]').count()), 'taken').toBe(0)
    })
    await other.close()
    mongo('async (db, id) => { await db.collection("users").updateOne({ _id: id }, { $set: { isAnonymous: false, classroom: { student: true }, emails: [{ address: id.toLowerCase() + "@walk.invalid", verified: true }] } }) }', await page.evaluate(() => window.Meteor.userId()))
    await page.reload()
    await opened(page)
    await step('a document: said in one plain line, nothing sent', async () => {
      const before = requests().length
      await input(page).setInputFiles([{ name: 'January.docx', mimeType: '', buffer: january() }], { timeout: 8000 })
      await expect(panel(page).getByRole('alert')).toContainText(/school/, { timeout: 30000 })
      expect(requests().length).toBe(before)
    })
    await step('a diagram: drawn, no request', async () => {
      const before = requests().length
      await input(page).setInputFiles([{ name: 'flow.mmd', mimeType: '', buffer: Buffer.from('flowchart LR\nIntake-->Review\n') }], { timeout: 8000 })
      await expect(panel(page).locator('[data-attached="ready"]')).toHaveCount(1, { timeout: 30000 })
      await say(page, 'Draw it here')
      await expect(panel(page).locator('[data-wait-words]')).toHaveCount(0, { timeout: 60000 })
      await page.waitForTimeout(2500)
      expect(requests().length).toBe(before)
      expect(await panel(page).innerText()).not.toMatch(/went wrong|could not/i)
    })
    theirs.done()
    done()
  })
})

test.describe('the keyboard alone', () => {
  test.use(VIEWS[1440])
  test('attach, take away, tools, preview, warmer, Keep, with no pointer', async ({ page }) => {
    const { step, done } = walker(page, 'keys')
    await empty(page)
    const at = () => page.evaluate(() => { const el = document.activeElement; return el.getAttribute('aria-label') || el.textContent.trim().slice(0, 40) || el.tagName })
    const to = async (name, key = 'Tab', most = 25) => { for (let i = 0; i < most; i += 1) { if (name.test(await at())) return; await page.keyboard.press(key) } expect(await at()).toMatch(name) }
    await step('the box, then the paperclip: it opens the file list', async () => {
      await box(page).focus()
      await to(/Attach a file/)
      const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 10000 }), page.keyboard.press('Enter')])
      await chooser.setFiles([{ name: 'January.docx', mimeType: '', buffer: january() }, { name: 'budget.xlsx', mimeType: '', buffer: budget() }])
      await expect(panel(page).locator('[data-attached="ready"]')).toHaveCount(2, { timeout: 30000 })
    })
    await step('one taken away: the keyboard is on the next one', async () => {
      await box(page).focus()
      await to(/Remove (January|budget)/, 'Shift+Tab')
      await page.keyboard.press('Enter')
      await expect(panel(page).locator('[data-attached]')).toHaveCount(1)
      await page.waitForTimeout(300)
      expect(await at()).toMatch(/Remove/)
    })
    await step('the tools open and close by key', async () => {
      await box(page).focus()
      await to(/^Tools/)
      const was = await panel(page).locator('[data-ask-tools]').getAttribute('aria-expanded')
      await page.keyboard.press('Enter')
      await expect(panel(page).locator('[data-ask-tools]')).not.toHaveAttribute('aria-expanded', was)
      if (was === 'true') await page.keyboard.press('Enter')
      await page.keyboard.press('Escape')
      await expect(panel(page).locator('[data-ask-tray]')).toHaveCount(0)
      expect(await at()).toMatch(/^Tools/)
    })
    await step('words, a preview, warmer, Keep', async () => {
      await box(page).focus()
      await page.keyboard.type('three notes from this for the board by the door')
      await page.keyboard.press('Enter')
      await expect(keepRow(page)).toBeVisible({ timeout: 90000 })
      await fresh(page)
      await box(page).focus()
      await page.keyboard.type('make it warmer')
      await page.keyboard.press('Enter')
      await shows(page, 'Warmer now')
      await clean(page)
      await box(page).focus()
      await to(/Keep changes/, 'Shift+Tab')
      await page.keyboard.press('Enter')
      await expect.poll(async () => (await kept(page)).length, { timeout: 60000 }).toBeGreaterThanOrEqual(3)
    })
    done()
  })
})
