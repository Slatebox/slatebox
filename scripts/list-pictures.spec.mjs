// The slates in My slates, as pictures (2026-12-23): a page of twelve opens no connection to the relay and follows
// nothing; turning pages leaves no drawing behind; back at the tab, a slate saved meanwhile is drawn again and nothing
// else moves. A disposable .invalid account, removed at the end, with thirty slates of its own.
// Against a local build with its relay:
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c playwright.config.mjs list-pictures.spec.mjs
// SLATEBOX_SHOTS names a folder for the pictures.
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
test.skip(!['localhost', '127.0.0.1'].includes(new URL(ORIGIN).hostname), 'Makes thirty slates: a local app only.')
deleteDisposableAccounts(test)
test.use({ viewport: { width: 1440, height: 900 } })
test.setTimeout(300000)

const BOARD = buildQuizBoard({ title: 'A board', mode: 'graded', questions: [{ type: 'order', prompt: 'First to last', items: ['One', 'Two', 'Three'] }] }).workshop
const id = (n = 10) => randomBytes(n).toString('hex')
const note = (nodeId, text, k = 0) => ({ options: { id: nodeId, text, xPos: 5000 + k * 260, yPos: 5000, width: 200, height: 120, backgroundColor: '#ffffff', foregroundColor: '#111111', vectorPath: 'rectangle', fontSize: 16, fontFamily: 'Roboto', opacity: 1 }, relationships: { associations: [], parents: [], children: [] } })
const linked = (one, childId) => ({ ...one, relationships: { ...one.relationships, associations: [{ id: `${one.options.id}-${childId}`, parentId: one.options.id, childId, lineColor: '#333333', lineWidth: 2 }] } })
const save = (page, slate, words) => page.evaluate((s) => window.Meteor.callAsync('slates.update', { slate: s }), { shareId: slate.shareId, options: { id: slate.id, name: slate.name }, nodes: [linked(note('a', words), 'b'), note('b', 'Next', 1)] })
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }) }
/** The cards on the page, how many have their words drawn, and the drawings the engine holds open. */
const onPage = (page) => page.evaluate(() => {
  const cards = [...document.querySelectorAll('[data-slate-card]')]
  return { cards: cards.length, drawn: cards.filter((card) => /\S/.test([...card.querySelectorAll('svg text')].map((t) => t.textContent).join(''))).length, open: (window.__slateboxInstances || []).length }
})
const settledAt = (page, cards) => expect.poll(() => onPage(page), { timeout: 60000, message: 'every card drawn, and no drawing more' }).toEqual({ cards, drawn: cards, open: cards })

test('a page of twelve pictures: no connection, no follow, no drawing left behind, and a slate saved meanwhile drawn again', async ({ page }) => {
  // an unhandled rejection reaches here too
  const wrong = []
  page.on('pageerror', (error) => wrong.push(error.message))
  await page.addInitScript(() => {
    const Real = window.WebSocket
    window.__relay = []
    // the app's own connection to its server is not the relay's
    window.WebSocket = class extends Real { constructor(address, ...rest) { super(address, ...rest); if (!/sockjs|\/websocket/.test(String(address))) window.__relay.push(String(address).split('?')[0]) } }
  })
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  await page.evaluate((c) => new Promise((ok, no) => window.Accounts.createUser(c, (e) => (e ? no(e) : ok()))), { email: `list-${id(6)}@probe.invalid`, password: id(18), profile: { firstName: 'List', lastName: 'Here' } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
  const slates = Array.from({ length: 30 }, (_, n) => ({ id: id(), shareId: id(5), name: `Slate ${n + 1}` }))
  for (const slate of slates) await save(page, slate, `First ${slate.name}`)
  // the newest come first: a board, and one of thirty notes (it is not fitted to its card)
  await page.evaluate((slate) => window.Meteor.callAsync('slates.update', { slate }), { shareId: slates[28].shareId, options: { id: slates[28].id, name: 'Thirty notes' }, nodes: Array.from({ length: 30 }, (_, k) => note(`m${k}`, `Note ${k}`, k)) })
  await page.evaluate(([board, request]) => window.Meteor.callAsync('creativeSlates.create', 'workshop', `draft:${JSON.stringify(board)}`, request), [BOARD, randomBytes(12).toString('hex').slice(0, 17)])

  await page.goto(`${ORIGIN}/`)
  await settledAt(page, 12)
  await shot(page, 'page-1')
  const follows = () => page.evaluate(() => Object.values(window.Meteor.connection._subscriptions).filter((s) => s.name === 'collaboration').length)
  expect(await follows()).toBe(0)

  // pages turned faster than they are drawn, over slates with lines, a big one and a board: each drawing that is closed
  // in the middle of its load goes without a word
  for (const to of [2, 3, 2, 1]) {
    await page.getByRole('button', { name: `Go to page ${to}` }).first().click()
    await page.waitForTimeout(50)
  }
  await settledAt(page, 12)
  await page.waitForTimeout(2000)
  await settledAt(page, 12)
  expect(wrong, 'errors on the page').toEqual([])

  const turn = async (to, cards) => {
    const before = await page.locator('[data-slate-card]').first().getAttribute('data-slate-card')
    await page.getByRole('button', { name: `Go to page ${to}` }).first().click()
    await expect.poll(() => page.locator('[data-slate-card]').first().getAttribute('data-slate-card').catch(() => before)).not.toBe(before)
    await settledAt(page, cards)
  }
  const pages = await page.evaluate(async () => (await window.Meteor.callAsync('slates.open', { type: 'mine', skip: 0, limit: 12 })).counts.total)
  expect(pages, 'a new account has its thirty slates, its board and perhaps a first one of ours').toBeGreaterThanOrEqual(31)
  const last = pages - 24
  await turn(2, 12); await turn(3, last); await turn(2, 12); await turn(1, 12)

  // someone else saves the first two slates on the page while this tab is away
  const shown = await page.locator('[data-slate-card]').evaluateAll((cards) => cards.map((card) => card.getAttribute('data-slate-card')))
  const mine = shown.map((shareId) => slates.find((slate) => slate.shareId === shareId)).filter(Boolean).slice(0, 2)
  const look = (state) => page.evaluate((s) => { Object.defineProperty(document, 'visibilityState', { value: s, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) }, state)
  await page.evaluate(() => {
    window.__was = window.__slateboxInstances.slice()
    window.__skeletons = 0
    new MutationObserver((all) => { for (const one of all) for (const el of one.addedNodes) if (el.nodeType === 1 && (el.matches('.MuiSkeleton-root') || el.querySelector('.MuiSkeleton-root'))) window.__skeletons += 1 }).observe(document.body, { childList: true, subtree: true })
  })
  // a little way down the list, the first row still in view
  const place = () => page.evaluate(() => { let el = document.querySelector('[data-slate-card]'); while (el && !(el.scrollHeight > el.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement; window.__list = el; return el ? el.scrollTop : null })
  expect(await place(), 'the list scrolls').toBe(0)
  await page.evaluate(() => { window.__list.scrollTop = 40 })
  expect(await place()).toBe(40)
  await look('hidden')
  for (const slate of mine) await save(page, slate, `Second ${slate.name}`)
  await page.waitForTimeout(31000)
  await look('visible')
  for (const slate of mine) await expect(page.locator(`[data-slate-card="${slate.shareId}"] svg`).filter({ hasText: 'Second' }).first()).toBeAttached({ timeout: 30000 })
  await settledAt(page, 12)
  await shot(page, 'after-return')
  expect(await page.evaluate(() => window.__slateboxInstances.filter((one) => !window.__was.includes(one)).length), 'only the two saved slates are drawn again').toBe(mine.length)
  expect(await page.evaluate(() => window.__skeletons), 'the list stands while it is asked again').toBe(0)
  expect(await place(), 'the place in the list').toBe(40)
  await expect(page.getByRole('button', { name: 'page 1', exact: true }).first()).toHaveAttribute('aria-current', /true|page/)

  expect(await page.evaluate(() => window.__relay), 'connections to the relay').toEqual([])
  expect(await follows()).toBe(0)
})
