// Join and Decline on the invitation's page (/team/invitation/<key>), pressed on the page itself: what goes to the server.
// The server's side of the same calls: team-invitation-methods.test.mjs.
// Run: node --import ./scripts/one-engine.mjs --test scripts/team-invitation-press.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appParent = new URL('../web/app/package.json', import.meta.url).href
const { JSDOM, VirtualConsole } = await import(pathToFileURL(createRequire(appParent).resolve('jsdom')).href)
// (a console of its own: jsdom says there that it opens no other page, which Join asks for)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true, virtualConsole: new VirtualConsole() })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'Event', 'MouseEvent']) {
  Object.defineProperty(globalThis, k, { value: k === 'window' ? win : win[k], configurable: true, writable: true })
}
win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const KEY = `${'Ab3-Ef5_'.repeat(5)}xyz`
const asked = []
globalThis.__paySheetTest = {
  settings: { public: {} }, user: () => ({ _id: 'ben' }), userId: () => 'ben', subscribe: () => ({ ready: () => true, stop() {} }), watch: () => () => {},
  call: async (name, ...args) => {
    asked.push([name, ...args])
    return name === 'teams.invitation' ? { state: 'yours', who: 'Olga Ortiz', teamName: 'Printers Guild', invitationId: 'inv1' } : { current: true }
  },
}
const React = (await import('app:react')).default, { act } = await import('app:react'), { createRoot } = await import('app:react-dom/client')
const { MemoryRouter, Route, Routes } = await import('app:react-router')
const { default: TeamInvitation } = await import('../web/app/imports/ui/pages/TeamInvitation.jsx')
test.after(() => win.close())

for (const [button, call] of [['join', ['teams.accept', 'inv1', KEY]], ['decline', ['teams.decline', 'inv1']]]) {
  test(`${button}: ${call.length === 3 ? 'the invitation, and the key from the mail\'s link' : 'the invitation'}`, async (t) => {
    asked.length = 0
    const root = createRoot(win.document.body.appendChild(win.document.createElement('div')))
    t.after(async () => { await act(async () => root.unmount()) })
    const page = React.createElement(Routes, null, React.createElement(Route, { path: '/team/invitation/:key', element: React.createElement(TeamInvitation) }))
    await act(async () => root.render(React.createElement(MemoryRouter, { initialEntries: [`/team/invitation/${KEY}`] }, page)))
    assert.equal(win.document.querySelector('[data-invitation-state]')?.getAttribute('data-invitation-state'), 'yours', 'the panel says which page this is')
    await act(async () => win.document.querySelector(`[data-invitation-${button}]`).click())
    assert.deepEqual(asked, [['teams.invitation', KEY], call])
  })
}
