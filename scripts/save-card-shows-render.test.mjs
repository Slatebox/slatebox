// The guest's save card after Keep changes, rendered: the app's own GuestSaveNudge, React and MUI under jsdom. The card
// waits until the guest's hands are off (a key pressed in the last TYPING_QUIET_MS). On TEST it never came on 4 of 23 pages
// (2026-12-24): a state set to what it already was made React draw the part once and drop that draw, just as the wait was
// over, and the effect that shows the card counted as run (common/useOnceDrawn.js).
// Run: node --test scripts/save-card-shows-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import { registerHooks, createRequire } from 'node:module'
import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { same } from './dom-assert.mjs'

// what the card opens or reports to (sign-in, the account dialog, the funnel) is not part of this
const AWAY = {
  './AccountMenu': 'export const useSaveYourWork = () => () => {}',
  './billing/report-prompt': 'const no = () => {}; export { no as reportPrompt, no as reportSaveCard, no as reportSaveConverted, no as reportSaveMethod }',
  '../../api/client/social-signin': 'export const startSocialSignIn = () => {}',
  '../social/SocialSignIn': 'export const useSocialProviders = () => []',
  '../passkeys/passkeys': 'export const passkeysAvailable = async () => false; export const saveAccountWithPasskey = async () => false',
}
registerHooks({
  resolve: (specifier, context, next) => (AWAY[specifier] && /(GuestSaveNudge|TeammateNudge)\.jsx$/.test(context.parentURL || '') ? { url: 'away:' + specifier, shortCircuit: true } : next(specifier, context)),
  load: (url, context, next) => (url.startsWith('away:') ? { format: 'module', source: AWAY[url.slice(5)], shortCircuit: true } : next(url, context)),
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'location', 'history', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'MutationObserver', 'CustomEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'])
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = (query) => ({ matches: /min-width/.test(query), media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
const guest = { _id: 'g1', isAnonymous: true }
const asked = []
globalThis.__paySheetTest = {
  settings: { public: { metered: true } }, userId: () => 'g1', user: () => guest, subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name) => { asked.push(name); return name === 'slates.open' ? { openTo: null } : { tier: 'guest', perDay: 3, savedPerDay: 10 } },
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('app:react')).default
const { act, useState } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { createStore, Provider } = await import('app:jotai')
const { BrowserRouter } = await import('../web/app/imports/ui/router.js')
const { currentSlate, conversationOpen } = await import('../web/app/imports/ui/jotai/atoms.js')
const { default: useOnceDrawn } = await import('../web/app/imports/ui/common/useOnceDrawn.js')
const { default: GuestSaveNudge, markAgentKept } = await import('../web/app/imports/ui/components/GuestSaveNudge.jsx')
const { TYPING_QUIET_MS } = await import('../web/app/imports/api/common/guest-save.mjs')
const h = React.createElement

async function mount(node) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(node) })
  return { host, done: async () => { await act(async () => root.unmount()); host.remove() } }
}

test('a value first seen in a draw React drops is still told, once, after the next draw that stays', async () => {
  let value = null, set, tick
  const told = [], drew = []
  function Part() {
    const [, setSame] = useState(false), [, setTick] = useState(0)
    set = setSame; tick = () => setTick((n) => n + 1)
    drew.push(value)
    useOnceDrawn(value, (now) => told.push(now))
    return null
  }
  const { done } = await mount(h(Part))
  await act(async () => tick())
  value = 'kept'
  // the same value again: React may draw the part, and drops that draw
  await act(async () => set(false))
  assert.ok(drew.includes('kept'), 'React drew the part for a state that did not change (else this proves nothing)')
  assert.deepEqual(told, [null], 'a dropped draw tells nothing')
  await act(async () => tick())
  await act(async () => tick())
  assert.deepEqual(told, [null, 'kept'])
  value = null; await act(async () => tick())
  value = 'kept'; await act(async () => tick())
  assert.deepEqual(told, [null, 'kept', null, 'kept'], 'and again when it comes back')
  await done()
})

// Every moment at which the page may look again, in steps of 100 ms after the last key: the card comes at each of them.
test('the card comes after Keep changes, whenever between the last key and the end of the wait the page draws again', async () => {
  for (let typedBefore = 100; typedBefore <= 2400; typedBefore += 100) {
    localStorage.clear(); sessionStorage.clear(); asked.length = 0
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_800_000_000_000 })
    const store = createStore()
    store.set(currentSlate, { shareId: 'share1', userId: 'g1', nodes: [], options: { name: 'Launch plan' } })
    store.set(conversationOpen, true)
    const { host, done } = await mount(h(Provider, { store }, h(BrowserRouter, null, h(GuestSaveNudge))))
    const pass = async (ms) => { for (let gone = 0; gone < ms; gone += 50) await act(async () => { mock.timers.tick(50) }) }
    await pass(1000)
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter' }))
    await pass(typedBefore)
    await act(async () => { markAgentKept('share1') })
    same(document.querySelector('[data-guest-save-nudge]'), null, 'not while the guest types')
    await pass(2 * TYPING_QUIET_MS + 500)
    const card = document.querySelector('[data-guest-save-nudge="kept"]')
    assert.ok(card, `typed ${typedBefore} ms before the Keep: the card came`)
    assert.match(card.textContent, /Keep “Launch plan”/)
    assert.deepEqual(asked, ['meter.agentAllowance'], 'and it asked the meter once')
    await done()
    mock.timers.reset()
    assert.ok(!host.isConnected)
  }
})

// As MainPaper draws them: both cards in one Beside, where one that stops takes the other off the page with it.
test('the save card comes with "Bring a teammate" beside it, and neither stops the other', async () => {
  localStorage.clear(); sessionStorage.clear()
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_800_000_000_000 })
  const { slatePrivacy } = await import('../web/app/imports/ui/jotai/atoms.js')
  const { default: TeammateNudge } = await import('../web/app/imports/ui/components/TeammateNudge.jsx')
  const { default: Beside } = await import('../web/app/imports/ui/common/Beside.jsx')
  const store = createStore()
  store.set(slatePrivacy, { isPrivate: true })
  store.set(currentSlate, { shareId: 'share1', userId: 'g1', nodes: [], options: { name: 'Launch plan' } })
  store.set(conversationOpen, true)
  const { done } = await mount(h(Provider, { store }, h(BrowserRouter, null, h(Beside, null, h(GuestSaveNudge), h(TeammateNudge)))))
  const pass = async (ms) => { for (let gone = 0; gone < ms; gone += 50) await act(async () => { mock.timers.tick(50) }) }
  await pass(1000)
  await act(async () => { markAgentKept('share1') })
  await pass(3000)
  const card = document.querySelector('[data-guest-save-nudge="kept"]')
  assert.ok(card, 'the save card came')
  await act(async () => { card.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  // (the canvas draws again all the time; here a resize does)
  for (let k = 0; k < 36; k++) { await pass(5000); await act(async () => { win.dispatchEvent(new win.Event('resize')) }) }
  assert.ok(document.querySelector('[data-teammate-nudge]'), 'and once it was put away, Bring a teammate')
  await done()
  mock.timers.reset()
})

const passing = async (ms) => { for (let gone = 0; gone < ms; gone += 50) await act(async () => { mock.timers.tick(50) }) }
const key = () => win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'a' }))
const saveCard = () => document.querySelector('[data-guest-save-nudge]')
// whether a person sees it: a growth card that waits for another stays drawn, hidden
const seen = (node) => { for (let at = node; at && at !== document.body; at = at.parentElement) if (win.getComputedStyle(at).display === 'none') return false; return Boolean(node) }

test('the free allowance answered late, while the guest types again: the card waits for their hands, and comes once for two Keeps', async () => {
  localStorage.clear(); sessionStorage.clear()
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_800_000_000_000 })
  const quick = globalThis.__paySheetTest.call
  globalThis.__paySheetTest.call = async (...args) => { const answer = await quick(...args); await new Promise((go) => setTimeout(go, 800)); return answer }
  try {
    const store = createStore()
    store.set(currentSlate, { shareId: 'share1', userId: 'g1', nodes: [], options: { name: 'Launch plan' } })
    store.set(conversationOpen, true)
    const { done } = await mount(h(Provider, { store }, h(BrowserRouter, null, h(GuestSaveNudge))))
    await passing(1000)
    asked.length = 0
    await act(async () => { markAgentKept('share1') })
    assert.equal(asked.length, 1, 'the allowance is asked about')
    for (let k = 0; k < 20; k++) {
      key(); await passing(200); same(saveCard(), null, `not while they type (${k})`)
      if (k === 5) await act(async () => { markAgentKept('share1') })
    }
    await passing(6000)
    assert.ok(saveCard(), 'their hands are off: it came')
    assert.equal(asked.length, 1, 'the second Keep asked nothing of its own')
    // untouched, it folds; the two Keeps were answered by it
    let folded = false
    for (let k = 0; k < 60; k++) { await passing(5000); await act(async () => { win.dispatchEvent(new win.Event('resize')) }); if (!saveCard()) folded = true; else assert.ok(!folded, 'it does not come back by itself') }
    assert.ok(folded)
    await done()
  } finally { globalThis.__paySheetTest.call = quick; mock.timers.reset() }
})

test('one card at the bottom at a time on a wide screen: Bring a teammate steps aside for the save card and is back once that is put away', async () => {
  localStorage.clear(); sessionStorage.clear()
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_800_000_000_000 })
  const { slatePrivacy } = await import('../web/app/imports/ui/jotai/atoms.js')
  const { default: TeammateNudge } = await import('../web/app/imports/ui/components/TeammateNudge.jsx')
  const store = createStore()
  store.set(slatePrivacy, { isPrivate: true })
  store.set(currentSlate, { shareId: 'share1', userId: 'g1', nodes: [], options: { name: 'Launch plan' } })
  store.set(conversationOpen, true)
  const { done } = await mount(h(Provider, { store }, h(BrowserRouter, null, h(GuestSaveNudge), h(TeammateNudge))))
  const mate = () => document.querySelector('[data-teammate-nudge]')
  const look = async (ms, each = () => {}) => { for (let k = 0; k < ms; k += 500) { each(); await passing(500); if (k % 5000 === 0) await act(async () => { win.dispatchEvent(new win.Event('resize')) }); assert.ok(!(seen(mate()) && seen(saveCard())), 'never both') } }
  const putAway = () => act(async () => { saveCard().dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  await passing(1000)
  await act(async () => { markAgentKept('share1') })
  await look(8000)
  assert.ok(seen(saveCard()))
  await putAway()
  await look(150_000, key)
  same(mate(), null, 'due by now, but not while they type')
  await look(8000)
  assert.ok(seen(mate()), 'Bring a teammate, once their hands are off')
  await act(async () => { markAgentKept('share1') })
  await look(8000)
  assert.ok(seen(saveCard()), 'kept again: the save card')
  assert.ok(mate() && !seen(mate()), 'and the other waits')
  await putAway()
  await look(4000, key)
  assert.ok(!seen(mate()), 'not back while they type')
  await look(4000)
  assert.ok(seen(mate()), 'back once their hands are off')
  await done()
  mock.timers.reset()
})
