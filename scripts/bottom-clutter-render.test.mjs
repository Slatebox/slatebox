// The foot of a public architecture slate, rendered (the app's own JSX, React and MUI, under jsdom; owner 2026-12-17 on
// PROD /canvas/4a3f28d306: the bar's X wrapped onto its own line, the bar said "You are in another team. Leave it first
// to join this one." to a member who only opened the slate, and a Pro offer saying "Your card wasn't charged" sat over
// the Made with mark beside it).
//   - the bar is one row: its X is the bar's own last item, never inside the wrapping row;
//   - a signed-in viewer in another team sees no word about joining; after a press, a refusal is plain, with a next step;
//   - the Pro offer never shows on a page load, nor after a pane closed before a card; it shows right after a cancelled
//     or refused checkout in this tab;
//   - at most one bottom popup at a time, in order: Pro offer, architecture bar, Made with mark (bottom-popups.mjs).
// Run: node --test scripts/bottom-clutter-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { BOTTOM_POPUPS, bottomTurn, mayShow } from '../web/app/imports/api/common/bottom-popups.mjs'

const app = fileURLToPath(new URL('../web/app', import.meta.url))
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('/imports/')) {
      for (const ext of ['', '.mjs', '.js', '.jsx']) {
        const file = app + specifier + ext
        if (existsSync(file) && statSync(file).isFile()) return { url: pathToFileURL(file).href, shortCircuit: true }
      }
    }
    return next(specifier, context)
  },
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/4a3f28d306', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'CustomEvent', 'localStorage', 'sessionStorage']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
// the app's own window events (ProNudge listens on window)
globalThis.addEventListener = win.addEventListener.bind(win)
globalThis.removeEventListener = win.removeEventListener.bind(win)
globalThis.dispatchEvent = win.dispatchEvent.bind(win)

const calls = []
let answers = {}
let user = { _id: 'm1', isAnonymous: false, orgId: 'otherTeam' }
globalThis.__paySheetTest = {
  settings: { public: { payments: { cloud: true }, edition: 'cloud' } }, userId: () => user?._id ?? null, user: () => user,
  subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, args) => {
    calls.push({ name, args })
    const answer = answers[name]
    if (answer === undefined) throw Object.assign(new Error(`no answer for ${name}`), { reason: `no answer for ${name}` })
    if (answer instanceof Error) throw answer
    return typeof answer === 'function' ? answer(args) : structuredClone(answer)
  },
}

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { Provider, createStore } = await import('app:jotai')
const { MemoryRouter } = await import('../web/app/imports/ui/router.js')
const { default: ArchitectureViewerBar } = await import('../web/app/imports/ui/components/ArchitectureViewerBar.jsx')
const { default: ProNudge, proSheetClosed } = await import('../web/app/imports/ui/components/billing/pay/ProNudge.jsx')
const { default: MadeWithSlatebox, madeWithEnabled } = await import('../web/app/imports/ui/components/MadeWithSlatebox.jsx')
const { NUDGE_DELAY_MS } = await import('../web/app/imports/ui/components/billing/pay/pay-funnel.mjs')
const h = React.createElement
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const settle = async (ms = 0) => {
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)) })
}
// every mount is taken down after its test, also one that failed half-way (a popup left up would hold the foot)
const mounted = new Set()
test.afterEach(async () => { for (const done of [...mounted]) await done() })
async function mount(node) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(h(Provider, { store: createStore() }, h(MemoryRouter, { initialEntries: ['/canvas/4a3f28d306'] }, node))) })
  await settle()
  const done = async () => {
    if (!mounted.delete(done)) return
    await act(async () => root.unmount())
    host.remove()
  }
  mounted.add(done)
  return { host, done }
}
const click = async (el) => {
  assert.ok(el, 'a button to click')
  await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
  await settle()
}
const VIEW = (join) => ({ repo: 'Slatebox/slatebox', team: { id: 't1', name: 'slatebox' }, join, member: false })

test('the order of the foot of the screen: Pro offer, save card, architecture bar, cookie notice, Made with mark; one at a time', () => {
  assert.deepEqual([...BOTTOM_POPUPS], ['proOffer', 'saveCard', 'archBar', 'cookie', 'madeWith'])
  // review 2026-12-17: a first visit saw the cookie notice beside the architecture bar; it waits for the bar, and the
  // Made with mark waits for it
  assert.equal(bottomTurn(['cookie', 'archBar']), 'archBar')
  assert.equal(bottomTurn(['madeWith', 'cookie']), 'cookie')
  assert.equal(mayShow('cookie', ['saveCard']), false)
  assert.equal(bottomTurn(['madeWith', 'archBar', 'proOffer']), 'proOffer')
  assert.equal(bottomTurn(['madeWith', 'archBar']), 'archBar')
  assert.equal(bottomTurn(new Set(['madeWith'])), 'madeWith')
  assert.equal(bottomTurn([]), null)
  assert.equal(bottomTurn(['nope']), null)
  assert.equal(mayShow('madeWith', ['archBar']), false)
  assert.equal(mayShow('archBar', ['madeWith']), true)
  assert.equal(mayShow('saveCard', ['proOffer']), false)
  assert.equal(mayShow('other', ['proOffer']), true, 'a popup outside the list is never held back')
})

test('a signed-in member of another team sees one row, the X inline, and no word about joining', async () => {
  calls.length = 0
  user = { _id: 'm1', isAnonymous: false, orgId: 'otherTeam' }
  answers = { 'architecturePublic.view': VIEW('other-team'), 'architecturePublic.event': true }
  const { host, done } = await mount(h(ArchitectureViewerBar, { shareId: '4a3f28d306' }))
  const bar = host.querySelector('[data-arch-viewer-bar]')
  assert.ok(bar, 'the bar shows')
  assert.equal(bar.getAttribute('data-sb-card-variant'), 'bar')
  assert.match(bar.textContent, /Architecture of Slatebox\/slatebox, kept live by Slatebox/)
  assert.doesNotMatch(bar.textContent, /another team|Leave it first|join/i, 'no standing join message')
  assert.equal(host.querySelector('[data-arch-join-state]'), null)
  assert.equal(host.querySelector('[data-arch-join]'), null, 'no join offer they could not use')
  // the X: the bar's own last child, beside the wrapping row (so it never wraps onto a line of its own)
  const close = bar.querySelector('[data-sb-card-close]')
  const row = bar.querySelector('[data-sb-card-row]')
  assert.ok(close && row)
  assert.equal(close.parentElement, bar)
  assert.equal(bar.lastElementChild, close)
  assert.ok(!row.contains(close))
  assert.ok(row.contains(bar.querySelector('[data-arch-make]')))
  // nothing was asked of the team: only the bar's view and its view count
  assert.deepEqual(calls.map((c) => c.name).filter((n) => !n.startsWith('architecturePublic.')), [])
  await done()
})

test('the same for every standing state: pending, denied, sso say nothing until a press', async () => {
  for (const join of ['pending', 'denied', 'sso', 'closed']) {
    answers = { 'architecturePublic.view': VIEW(join), 'architecturePublic.event': true }
    const { host, done } = await mount(h(ArchitectureViewerBar, { shareId: '4a3f28d306' }))
    assert.equal(host.querySelector('[data-arch-join-state]'), null, join)
    assert.doesNotMatch(host.textContent, /said no|single sign-on|Request sent|another team/, join)
    await done()
  }
})

test('after pressing Request to join, a refusal is plain and offers the next step', async () => {
  calls.length = 0
  user = { _id: 'm1', isAnonymous: false, orgId: null }
  answers = {
    'architecturePublic.view': VIEW('open'), 'architecturePublic.event': true,
    'joinRequests.request': Object.assign(new Error('refused'), { error: 'other-team', reason: 'You are in another team. Leave it first, then ask to join this one.' }),
  }
  const { host, done } = await mount(h(ArchitectureViewerBar, { shareId: '4a3f28d306' }))
  assert.equal(host.querySelector('[data-arch-join-state]'), null, 'nothing before the press')
  await click(host.querySelector('[data-arch-join]'))
  assert.ok(calls.some((c) => c.name === 'joinRequests.request'))
  const state = host.querySelector('[data-arch-join-state]')
  assert.equal(state?.getAttribute('data-arch-join-state'), 'other-team')
  assert.match(state.textContent, /You’re already in a team\. To join slatebox, leave yours first\./)
  assert.equal(host.querySelector('[data-arch-join-next]')?.getAttribute('href'), '/team')
  await done()
})

test('the Pro offer: never on a page load, never after a pane closed before a card; right after a cancelled checkout', async () => {
  calls.length = 0
  user = { _id: 'm1', isAnonymous: false, orgId: null }
  answers = { 'pro.nudge': { show: true }, 'pro.sheetClosed': true }
  const { host, done } = await mount(h(ProNudge, { account: 'member' }))
  await settle(NUDGE_DELAY_MS / 2)
  await settle(NUDGE_DELAY_MS / 2)
  assert.equal(host.querySelector('[data-pro-nudge]'), null, 'nothing on a load')
  assert.equal(calls.filter((c) => c.name === 'pro.nudge').length, 0, 'not even asked')
  // a pane closed before a card was typed: the server is told, nothing shows
  await act(async () => { proSheetClosed('before-card') })
  await settle(NUDGE_DELAY_MS / 2)
  await settle(NUDGE_DELAY_MS / 2)
  assert.deepEqual(calls.find((c) => c.name === 'pro.sheetClosed')?.args, { stage: 'before-card' })
  assert.equal(calls.filter((c) => c.name === 'pro.nudge').length, 0)
  assert.equal(host.querySelector('[data-pro-nudge]'), null)
  // a cancelled checkout (a card typed): the note, once, as a balanced card with its X inline on the title
  await act(async () => { proSheetClosed('after-card') })
  await settle(NUDGE_DELAY_MS / 2)
  await settle(NUDGE_DELAY_MS / 2)
  assert.equal(calls.filter((c) => c.name === 'pro.nudge').length, 1)
  const note = host.querySelector('[data-pro-nudge]')
  assert.ok(note, 'shown right after the cancelled checkout')
  assert.equal(note.getAttribute('data-sb-card'), 'pro-offer')
  const head = note.querySelector('[data-sb-card-head]')
  assert.match(head.textContent, /Your card wasn't charged\./)
  assert.equal(head.querySelector('[data-sb-card-close]'), head.lastElementChild)
  const actions = [...note.querySelectorAll('[data-sb-card-actions] button')].map((b) => b.textContent)
  assert.deepEqual(actions, ['Get Pro', 'Not now'], 'the main action first')
  await done()
})

test('at most one bottom popup: the Pro offer, then the bar, then the Made with mark', async () => {
  calls.length = 0
  user = { _id: 'm1', isAnonymous: false, orgId: 'otherTeam' }
  madeWithEnabled.forget()
  answers = { 'architecturePublic.view': VIEW('other-team'), 'architecturePublic.event': true, 'madeWith.status': { enabled: true }, 'pro.nudge': { show: true }, 'pro.sheetClosed': true }
  const { host, done } = await mount(h(React.Fragment, null,
    h(MadeWithSlatebox, { surface: 'canvas' }),
    h(ArchitectureViewerBar, { shareId: '4a3f28d306' }),
    h(ProNudge, { account: 'member' })))
  const up = () => ['[data-pro-nudge]', '[data-arch-viewer-bar]', '[data-made-with-chip]'].filter((s) => host.querySelector(s))
  assert.deepEqual(up(), ['[data-arch-viewer-bar]'], 'the bar, not the mark beside it')
  await act(async () => { proSheetClosed('after-error') })
  await settle(NUDGE_DELAY_MS / 2)
  await settle(NUDGE_DELAY_MS / 2)
  assert.deepEqual(up(), ['[data-pro-nudge]'], 'the offer alone')
  await click(host.querySelector('[data-pro-nudge-close]'))
  assert.deepEqual(up(), ['[data-arch-viewer-bar]'], 'the bar comes back as it was')
  await click(host.querySelector('[data-arch-viewer-bar] [data-sb-card-close]'))
  assert.deepEqual(up(), ['[data-made-with-chip]'], 'then the mark')
  await done()
})
