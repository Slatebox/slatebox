// A slate's older drawings (a note's svgContent) and its notes' values come from whoever saved it. Wherever a slate is
// drawn (its canvas, for its owner, for a guest with the link and for a person already in the room; an embed; the cards
// of My slates, Team slates and a project; its versions), they are drawing only: nothing in them runs, nothing is asked
// for elsewhere, and an ordinary drawing is there.
//
// Throwaway accounts, deleted when their page closes (spec-cleanup.mjs), so it is safe on staging. The only thing a
// marked drawing could do is set window.__marked on the page that draws it.
//   SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c scripts/playwright.config.mjs stored-drawings.spec.mjs
import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.use({
  viewport: { width: 1280, height: 800 },
  ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }),
})
test.setTimeout(300000)

const id = (n = 10) => randomBytes(n).toString('hex')
const call = (page, method, input) => page.evaluate(([m, i]) => window.Meteor.callAsync(m, i), [method, input])
const ELSEWHERE = 'https://elsewhere.invalid'
const mark = (what) => `window.__marked=(window.__marked||[]).concat('${what}')`
const SHAPE = '<svg viewBox="0 0 10 10"><path d="M1 1h8v8z" fill="#3a7"/></svg>'

let at = 0
const note = (options = {}) => {
  at += 1
  return {
    options: { id: id(), text: '', xPos: 5000 + (at % 5) * 190, yPos: 5000 + Math.floor((at % 20) / 5) * 130, width: 160, height: 90, backgroundColor: '#ffeecc', foregroundColor: '#111111', vectorPath: 'roundedrectangle', fontSize: 16, fontFamily: 'Roboto', opacity: 1, ...options },
    relationships: { associations: [], parents: [], children: [] },
  }
}
const art = (svgContent) => note({ svgContent })
const marked = () => [
  art(SHAPE),
  art(`<svg><image href="/none"onerror="${mark('quote')}"/></svg>`),
  art(`<svg><image/href="/none"/onerror="${mark('slash')}"/></svg>`),
  art(`<svg/onload="${mark('load')}"><path d="M0 0h9v9z"/></svg>`),
  art(`<svg><desc><img src="/none" onerror="${mark('desc')}"></desc></svg>`),
  art(`<svg><foreignObject><img src="/none" onerror="${mark('foreign')}"></foreignObject></svg>`),
  art(`<svg><style>@import "${ELSEWHERE}/a.css";</style><rect width="9" height="9"/></svg>`),
  art(`<svg><desc><link rel="stylesheet" href="${ELSEWHERE}/b.css"></desc></svg>`),
  note({ image: { href: '/none', onload: mark('picture'), onerror: mark('picture') } }),
  note({ text: `<img src="/none" onerror="${mark('text')}">` }),
]
const NAME = `<img src="/none" onerror="${mark('name')}">`

async function member(page) {
  await page.goto(ORIGIN + '/login?probe=1')
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  await page.evaluate((c) => new Promise((resolve, reject) => window.Accounts.createUser(c, (e) => (e ? reject(e) : resolve()))),
    { email: `drawn-${id(6)}@probe.invalid`, password: id(18), profile: { firstName: 'Drawn', lastName: 'Here' } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
}
/** Everything the page asks elsewhere for is refused and listed. */
async function watch(page) {
  const asked = []
  await page.route(`${ELSEWHERE}/**`, (route) => { asked.push(route.request().url()); return route.abort() })
  return asked
}
/** The plain shape is drawn, and nothing else came of the drawings. → what was found, by place */
async function drawn(page, place, asked, found) {
  await page.waitForFunction((d) => document.querySelector(`path[d="${d}"]`), 'M1 1h8v8z', { timeout: 90000 })
  await page.waitForTimeout(2500)
  const seen = await page.evaluate(() => ({
    ran: [...new Set(window.__marked || [])],
    events: [...new Set([...document.querySelectorAll('svg *, svg')].flatMap((el) => el.getAttributeNames().filter((name) => /^on/i.test(name))))],
  }))
  found[place] = { ...seen, asked: asked.splice(0).length }
}

test('a stored drawing is only drawing, wherever its slate is shown', async ({ page, browser }) => {
  const found = {}
  const asked = await watch(page)
  await member(page)
  const made = { id: id(), shareId: id(5) }
  await call(page, 'slates.update', { slate: { shareId: made.shareId, options: { id: made.id, name: NAME }, nodes: marked() } })

  await page.goto(ORIGIN + '/')
  await drawn(page, 'My slates', asked, found)

  await page.goto(`${ORIGIN}/canvas/${made.shareId}`)
  await drawn(page, 'the canvas', asked, found)

  // the page as the server sends it
  const html = await (await page.request.get(`${ORIGIN}/canvas/${made.shareId}`)).text()
  expect(html.includes('<img src="/none"') || html.includes('onerror="window.__marked')).toBe(false)

  const { accessKey } = await call(page, 'slateAccess.configureLink', { slateId: made.id, type: 'unlisted', permission: 'EDIT' })
  const guest = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  const guestAsked = await watch(guest)
  await guest.goto(`${ORIGIN}/canvas/${accessKey}`)
  await drawn(guest, 'a guest with the link', guestAsked, found)
  const sent = await (await guest.request.get(`${ORIGIN}/canvas/${accessKey}`)).text()
  expect(sent.includes('<img src="/none"') || sent.includes('onerror="window.__marked')).toBe(false)

  await guest.goto(`${ORIGIN}/canvas/${accessKey}/-/embed`)
  await drawn(guest, 'an embed', guestAsked, found)

  // a person in the room, while another adds the same notes
  const plain = { id: id(), shareId: id(5) }
  await call(page, 'slates.update', { slate: { shareId: plain.shareId, options: { id: plain.id, name: 'Room' }, nodes: [note({ text: 'Here' })] } })
  const room = await call(page, 'slateAccess.configureLink', { slateId: plain.id, type: 'unlisted', permission: 'EDIT' })
  await page.goto(`${ORIGIN}/canvas/${plain.shareId}`)
  await guest.goto(`${ORIGIN}/canvas/${room.accessKey}`)
  for (const p of [page, guest]) await p.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.length === 1 && window.slate.v2.collab, null, { timeout: 90000 })
  await page.waitForTimeout(4000)
  await guest.evaluate((nodes) => {
    const slate = window.slate.v2
    for (const { options } of nodes) slate.collab.send({ type: 'onNodeAdded', data: { nodeOptions: [options] } })
  }, marked())
  await drawn(page, 'another person’s change, live', asked, found)

  const project = (await call(page, 'projects.create', { name: 'Drawings' })).projectId
  await call(page, 'projects.moveSlate', { shareId: made.shareId, projectId: project })
  await page.goto(`${ORIGIN}/projects/${project}`)

  await drawn(page, 'a project', asked, found)

  if (process.env.SLATEBOX_SAY) console.log(JSON.stringify(found, null, 1))
  for (const [place, seen] of Object.entries(found)) expect(seen, place).toEqual({ ran: [], events: [], asked: 0 })
  await guest.context().close()
})
