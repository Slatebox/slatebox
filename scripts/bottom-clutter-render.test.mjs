// The foot of a public architecture slate, rendered (the app's own JSX, React and MUI, under jsdom; owner 2026-12-17 on
// PROD /canvas/4a3f28d306: the bar's X wrapped onto its own line, the bar said "You are in another team. Leave it first
// to join this one." to a member who only opened the slate, and a Pro offer saying "Your card wasn't charged" sat over
// the Made with mark beside it).
//   - the bar is one row: its X is the bar's own last item, never inside the wrapping row;
//   - a signed-in viewer in another team sees no word about joining; after a press, a refusal is plain, with a next step;
//   - the Pro offer never shows on a page load, nor after a pane closed before a card; it shows right after a cancelled
//     or refused checkout in this tab;
//   - at most one bottom popup at a time, in order: Pro offer, a guest's save card, cookie notice, architecture bar, Made with mark
//     (bottom-popups.mjs); a first visit sees the cookie notice and the bar only once it is answered.
// Run: node --test scripts/bottom-clutter-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { BOTTOM_POPUPS, bottomTurn, mayShow } from '../web/app/imports/api/common/bottom-popups.mjs'
import { none, same } from './dom-assert.mjs'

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
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'Event', 'MouseEvent', 'CustomEvent', 'localStorage', 'sessionStorage']) {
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
const { default: CookieNotice } = await import('../web/app/imports/ui/components/CookieNotice.jsx')
const { archBarShellHtml } = await import('../web/app/server/first-load/arch-bar-shell.mjs')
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

test('the order of the foot of the screen: an open Send feedback dialog, Pro offer, save card, cookie notice, architecture bar, Made with mark; one at a time', () => {
  // Restated (2026-12-18): Send feedback, while a person has it open, goes over all of them, so one popup shows.
  // Restated (2026-12-22): the card of photos the person just added goes before everything that only suggests.
  assert.deepEqual([...BOTTOM_POPUPS], ['stopped', 'feedback', 'release', 'inHand', 'photos', 'sizes', 'typed', 'agentMove', 'proOffer', 'barInUse', 'suggestion', 'saveCard', 'cookie', 'archBar', 'madeWith'])
  // owner 2026-12-17: a first visit saw the cookie notice beside the architecture bar; the notice shows first and the
  // bar (and everything else at the foot) waits until it is answered
  assert.equal(bottomTurn(['cookie', 'archBar']), 'cookie')
  assert.equal(bottomTurn(['cookie', 'archBar', 'feedback']), 'feedback')
  assert.equal(bottomTurn(['madeWith', 'cookie']), 'cookie')
  // a guest who never pressed the notice was never asked to keep what they made: the save card waited behind it for good
  assert.equal(bottomTurn(['cookie', 'saveCard']), 'saveCard')
  assert.equal(mayShow('cookie', ['saveCard']), false)
  assert.equal(mayShow('cookie', ['archBar', 'madeWith']), true)
  assert.equal(mayShow('archBar', ['cookie']), false)
  assert.equal(bottomTurn(['madeWith', 'archBar', 'proOffer']), 'proOffer')
  assert.equal(bottomTurn(['madeWith', 'archBar']), 'archBar')
  assert.equal(bottomTurn(new Set(['madeWith'])), 'madeWith')
  assert.equal(bottomTurn([]), null)
  assert.equal(bottomTurn(['nope']), null)
  assert.equal(mayShow('madeWith', ['archBar']), false)
  assert.equal(mayShow('archBar', ['madeWith']), true)
  assert.equal(bottomTurn(['saveCard', 'cookie', 'photos']), 'photos')
  assert.equal(bottomTurn(['photos', 'feedback']), 'feedback')
  // a crop, Swap, Cut out or a phone's sheet comes before what waits for the person; what went wrong still shows over it
  assert.equal(bottomTurn(['saveCard', 'photos', 'sizes', 'cookie', 'inHand']), 'inHand')
  assert.equal(bottomTurn(['inHand', 'stopped']), 'stopped')
  // the bar of what is selected, on a phone: what only suggests waits, the photo's own question does not
  assert.equal(bottomTurn(['saveCard', 'cookie', 'barInUse']), 'barInUse')
  assert.equal(mayShow('photos', ['barInUse']), true)
  for (const card of ['saveCard', 'archBar', 'madeWith']) assert.equal(mayShow(card, ['barInUse']), false, card)
  // the cookie notice has its own strip under the canvas, so a bar in the canvas doesn't send it away; a sheet over it does
  assert.equal(mayShow('cookie', ['barInUse']), true)
  assert.equal(mayShow('cookie', ['barInUse', 'saveCard']), false)
  assert.equal(mayShow('cookie', ['barInUse', 'inHand']), false)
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
  none(host.querySelector('[data-arch-join-state]'))
  none(host.querySelector('[data-arch-join]'), 'no join offer they could not use')
  // the X: the bar's own last child, beside the wrapping row (so it never wraps onto a line of its own)
  const close = bar.querySelector('[data-sb-card-close]')
  const row = bar.querySelector('[data-sb-card-row]')
  assert.ok(close && row)
  same(close.parentElement, bar)
  same(bar.lastElementChild, close)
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
    none(host.querySelector('[data-arch-join-state]'), join)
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
  none(host.querySelector('[data-arch-join-state]'), 'nothing before the press')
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
  none(host.querySelector('[data-pro-nudge]'), 'nothing on a load')
  assert.equal(calls.filter((c) => c.name === 'pro.nudge').length, 0, 'not even asked')
  // a pane closed before a card was typed: the server is told, nothing shows
  await act(async () => { proSheetClosed('before-card') })
  await settle(NUDGE_DELAY_MS / 2)
  await settle(NUDGE_DELAY_MS / 2)
  assert.deepEqual(calls.find((c) => c.name === 'pro.sheetClosed')?.args, { stage: 'before-card' })
  assert.equal(calls.filter((c) => c.name === 'pro.nudge').length, 0)
  none(host.querySelector('[data-pro-nudge]'))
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
  same(head.querySelector('[data-sb-card-close]'), head.lastElementChild)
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

// Owner 2026-12-17: the cookie notice shows first for a first-time visitor; the architecture bar (the server's, which
// the app takes over, and the app's own) waits until it is answered, then the Made with mark waits for the bar.
test('a first visit: the cookie notice first, the bar once it is answered, then the mark', async () => {
  calls.length = 0
  user = null
  madeWithEnabled.forget()
  document.cookie = 'CookieConsent=; max-age=0; path=/'
  localStorage.removeItem('sb-cookie-notice')
  answers = { 'architecturePublic.view': { repo: 'Slatebox/slatebox', team: null, join: 'sign-in', member: false }, 'architecturePublic.event': true, 'madeWith.status': { enabled: true } }
  // the server's bar as its script leaves it on a first visit: shown, unseen, waiting for its turn
  const paint = document.createElement('div')
  paint.innerHTML = archBarShellHtml({ shareId: '4a3f28d306', repo: 'Slatebox/slatebox' }).replace(/<script>[\s\S]*?<\/script>/, '').replace(/<style>[\s\S]*?<\/style>/, '')
  const server = paint.querySelector('#sb-arch-bar')
  server.hidden = false
  server.classList.add('sb-wait-turn')
  document.body.appendChild(server)
  try {
    const { host, done } = await mount(h(React.Fragment, null,
      h(CookieNotice, {}),
      h(MadeWithSlatebox, { surface: 'canvas' }),
      h(ArchitectureViewerBar, { shareId: '4a3f28d306' })))
    const notice = host.querySelector('[data-cookie-notice]')
    assert.ok(notice, 'the cookie notice shows')
    assert.equal(notice.hasAttribute('data-cookie-waiting'), false, 'and it does not wait')
    assert.ok(server.classList.contains('sb-wait-turn'), 'the server\'s bar waits, unseen')
    none(host.querySelector('[data-made-with-chip]'))
    await click(notice.querySelector('#rcc-confirm-button'))
    none(host.querySelector('[data-cookie-notice]'), 'answered, gone')
    assert.equal(server.classList.contains('sb-wait-turn'), false, 'the bar shows once the notice is answered')
    none(host.querySelector('[data-made-with-chip]'), 'the mark still waits for the bar')
    await click(server.querySelector('[data-arch-close]'))
    assert.ok(host.querySelector('[data-made-with-chip]'), 'then the mark')
    await done()
  } finally {
    server.remove()
    document.cookie = 'CookieConsent=; max-age=0; path=/'
    localStorage.removeItem('sb-cookie-notice')
  }
})

// An ad blocker hides the notice (2026-12-24): it holds no turn then, so the bar shows, and still one thing at a time.
test('a notice hidden by the browser holds no turn: the bar shows, then the mark, and the notice is first again once it can be seen', async () => {
  user = null
  madeWithEnabled.forget()
  document.cookie = 'CookieConsent=; max-age=0; path=/'
  localStorage.removeItem('sb-cookie-notice')
  answers = { 'architecturePublic.view': { repo: 'Slatebox/slatebox', team: null, join: 'sign-in', member: false }, 'architecturePublic.event': true, 'madeWith.status': { enabled: true } }
  const looks = new Set(), real = win.HTMLElement.prototype.getBoundingClientRect, had = globalThis.IntersectionObserver
  let box = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }
  win.HTMLElement.prototype.getBoundingClientRect = function () { return this.matches('[data-cookie-notice]') ? box : real.call(this) }
  globalThis.IntersectionObserver = class { constructor(look) { this.look = look } observe() { looks.add(this.look); queueMicrotask(this.look) } disconnect() { looks.delete(this.look) } }
  const look = async () => { await act(async () => { for (const one of [...looks]) one() }); await settle() }
  try {
    const { host, done } = await mount(h(React.Fragment, null, h(CookieNotice, {}), h(MadeWithSlatebox, { surface: 'canvas' }), h(ArchitectureViewerBar, { shareId: '4a3f28d306' })))
    const seen = () => ['[data-arch-viewer-bar]', '[data-made-with-chip]'].filter((one) => host.querySelector(one))
    await look()
    assert.deepEqual(seen(), ['[data-arch-viewer-bar]'], 'the bar, and it alone')
    box = { left: 700, top: 700, right: 1000, bottom: 748, width: 300, height: 48 }
    await look()
    assert.deepEqual(seen(), [], 'the notice can be seen again: it goes first')
    box = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }
    await look()
    await click(host.querySelector('[data-arch-viewer-bar] [data-sb-card-close]'))
    assert.deepEqual(seen(), ['[data-made-with-chip]'], 'the bar closed, the mark')
    assert.equal(document.cookie.includes('CookieConsent'), false, 'hidden is no answer')
    assert.equal(localStorage.getItem('sb-cookie-notice'), null)
    await done()
  } finally {
    win.HTMLElement.prototype.getBoundingClientRect = real
    if (had) globalThis.IntersectionObserver = had; else delete globalThis.IntersectionObserver
  }
})

test('a signed-in viewer\'s own bar waits for the cookie notice too', async () => {
  user = { _id: 'm1', isAnonymous: false, orgId: 'otherTeam' }
  document.cookie = 'CookieConsent=; max-age=0; path=/'
  localStorage.removeItem('sb-cookie-notice')
  answers = { 'architecturePublic.view': VIEW('other-team'), 'architecturePublic.event': true }
  try {
    const { host, done } = await mount(h(React.Fragment, null, h(CookieNotice, {}), h(ArchitectureViewerBar, { shareId: '4a3f28d306' })))
    assert.ok(host.querySelector('[data-cookie-notice]'))
    none(host.querySelector('[data-arch-viewer-bar]'))
    await click(host.querySelector('#rcc-confirm-button'))
    assert.ok(host.querySelector('[data-arch-viewer-bar]'))
    await done()
  } finally {
    document.cookie = 'CookieConsent=; max-age=0; path=/'
    localStorage.removeItem('sb-cookie-notice')
  }
})

// 2026-12-18, on TEST: the "Make this slate your own" card and the keep card sat side by side in Canvas.jsx with one key
// (the slate's id). React lost the first one when it matched them up again: its X did nothing, a second copy of the card
// came up over it, and the architecture bar, waiting for both, never came back.
test('no two pieces side by side have one key: React would lose one, on screen for good with a dead X', () => {
  const { parse } = appRequire('@babel/parser')
  const pieces = (node) => {
    if (node?.type === 'JSXExpressionContainer') return pieces(node.expression)
    if (node?.type === 'LogicalExpression') return pieces(node.right)
    if (node?.type === 'ConditionalExpression') return [...pieces(node.consequent), ...pieces(node.alternate)].slice(0, 1)
    return node?.type === 'JSXElement' ? [node] : []
  }
  const keyOf = (el, code) => {
    const key = el.openingElement.attributes.find((a) => a.name?.name === 'key')?.value
    return key ? code.slice(key.start, key.end) : null
  }
  const twice = (code) => {
    const found = []
    const walk = (node) => {
      if (!node || typeof node !== 'object') return
      if (Array.isArray(node)) { node.forEach(walk); return }
      if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
        const keys = node.children.flatMap(pieces).map((el) => keyOf(el, code)).filter(Boolean)
        for (const key of new Set(keys)) if (keys.filter((k) => k === key).length > 1) found.push(`${key} at line ${node.loc.start.line}`)
      }
      for (const name of Object.keys(node)) if (name !== 'loc') walk(node[name])
    }
    walk(parse(code, { sourceType: 'module', plugins: ['jsx'] }).program)
    return found
  }
  assert.deepEqual(twice('const a = <p>{x && <B key={id} />}<i /><C key={id} /></p>'), ['{id} at line 1'], 'the check sees one')
  const files = readdirSync(new URL('../web/app/imports/ui/', import.meta.url), { recursive: true }).filter((file) => file.endsWith('.jsx'))
  assert.ok(files.length > 200, 'every screen is read')
  const found = files.flatMap((file) => twice(readFileSync(new URL(`../web/app/imports/ui/${file}`, import.meta.url), 'utf8')).map((where) => `${file}: ${where}`))
  // Confirm.jsx: a text field or a text area, by the question's type, never both
  assert.deepEqual(found.filter((where) => !where.startsWith('common/confirm/Confirm.jsx: {a.key}')), [])
})
