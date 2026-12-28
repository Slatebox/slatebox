// An undo of a board's step while the page is offline is always said, and the step stays (web/app/imports/ui/common/undo-away.mjs).
// The engine's half (the step keeps its place, no other undo is held up) is run in slateboxjs, tests/unit/UndoRedoHostStepsLate.test.ts.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/a1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'Event']) Object.defineProperty(globalThis, k, { value: k === 'window' ? win : win[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => 'ada' }

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { Meteor } = await import('meteor/meteor')
const { lineGone, undoAway, undoPartEarly } = await import('../web/app/imports/ui/common/undo-away.mjs')
const { createUndoTalk } = await import('../web/app/imports/api/common/open-comments.mjs')
const { default: UndoRedoControls } = await import('../web/app/imports/ui/components/UndoRedoControls.jsx')

const OFFLINE = "This move can't be undone while you're offline. Try again when you're back."
const line = { connected: true, onLine: true }
Meteor.status = () => ({ connected: line.connected })
Object.defineProperty(win.navigator, 'onLine', { get: () => line.onLine, configurable: true })

test('the words, for an undo and a redo, offline and not', () => {
  assert.equal(undoAway(true, true), OFFLINE)
  assert.equal(undoAway(false, true), "This move can't be made again while you're offline. Try again when you're back.")
  assert.equal(undoAway(true, false), "This move can't be undone right now. Try again in a moment, or reload the page.")
})

test('a line that only blinked is waited for; one that is gone is said, at once where the browser knows', async () => {
  assert.equal(await lineGone({ connected: () => true }), false)
  let asked = 0
  assert.equal(await lineGone({ connected: () => ++asked > 3, onLine: () => true, wait: 100, every: 1 }), false, 'back after a moment')
  asked = 0
  assert.equal(await lineGone({ connected: () => { asked++; return false }, onLine: () => false, wait: 100, every: 1 }), true)
  assert.equal(asked, 1, 'offline: no waiting')
  asked = 0
  assert.equal(await lineGone({ connected: () => { asked++; return false }, onLine: () => true, wait: 5, every: 1 }), true)
  assert.equal(asked, 6)
})

test('what an undo needs is fetched on the idle page, again when the line is back, and then no more', async () => {
  const heard = new Map(), idle = []
  const page = { requestIdleCallback: (run) => idle.push(run), cancelIdleCallback() {}, setTimeout, clearTimeout,
    addEventListener: (name, run) => heard.set(name, run), removeEventListener: (name) => heard.delete(name) }
  let up = false, asked = 0
  undoPartEarly(page, async () => { asked++; return up ? {} : null })
  assert.equal(asked, 0, 'not before the page is idle')
  await idle[0]()
  assert.equal(asked, 1)
  up = true
  await heard.get('online')()
  assert.equal(asked, 2)
  assert.equal(heard.size, 0, 'here: nothing more to fetch')
})

test('the engine says a step could not be undone, and the person reads why, offline and with a server that is gone', async () => {
  let tell
  const slate = { element: document.body.appendChild(document.createElement('div')), undo() {}, redo() {}, onUndoRedo: (listener) => { tell = listener; return () => {} } }
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => { root.render(React.createElement(UndoRedoControls, { slate })) })
  const state = { canUndo: true, canRedo: false, undoLabel: 'Move Billing to Done', redoLabel: null }
  const said = async (outcome) => { await act(async () => { tell(state, outcome) }); return document.querySelector('[data-undo-notice]')?.textContent ?? '' }
  const kept = { action: 'undo', done: false, skipped: 0, message: null, reason: 'not-loaded' }
  assert.equal(await said({ action: 'undo', done: true, skipped: 0, message: null }), '', 'nothing to say')
  line.onLine = false
  assert.equal(await said(kept), OFFLINE)
  line.onLine = true; line.connected = false
  assert.equal(await said({ ...kept, action: 'redo' }), undoAway(false, true))
  line.connected = true
  assert.equal(await said(kept), undoAway(true, false), 'online: it never claims the person is offline')
  assert.equal(await said({ ...kept, message: 'The board says more.', reason: undefined }), 'The board says more.')
  const undo = document.querySelector('[aria-label="Undo"]')
  assert.equal(undo.disabled, false, 'still there to press')
  await act(async () => { root.unmount() })
})

test('the board asks for both: the part early, and no undo without a line', () => {
  const hook = readFileSync(new URL('../web/app/imports/ui/components/workshop/useWorkshopOnCanvas.js', import.meta.url), 'utf8')
  assert.match(hook, /undoPartEarly\(window, \(\) => \(engine\.v2 \?\? engine\)\.undoRedo\?\.hostSteps\?\.\(\)\)/)
  const run = hook.slice(hook.indexOf('const run = async (back) => {'), hook.indexOf('const step = await done'))
  assert.match(run, /if \(await lineGone\(\{ connected: \(\) => Meteor\.status\(\)\.connected \}\)\) return \{ ok: false, keep: true, message: undoAway\(back, true\) \}/, 'before the step’s own save is waited for')
})

test('an undo that takes away a note somebody else commented on says it once; one that took part back never says "nothing of yours"', async () => {
  let tell
  const slate = { element: document.body.appendChild(document.createElement('div')), undo() {}, redo() {}, nodes: { allNodes: [{ options: { id: 'b', text: 'Build' } }] }, onUndoRedo: (listener) => { tell = listener; return () => {} } }
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  const talk = createUndoTalk(), comments = () => [{ nodeId: 'b', createdByUserId: 'ben', createdByUserName: 'Ben', text: 'Why?' }]
  const state = { canUndo: true, canRedo: true, undoLabel: null, redoLabel: null }
  await act(async () => { root.render(React.createElement(UndoRedoControls, { slate, talk, comments })) })
  await act(async () => { tell(state) })
  const shown = () => document.querySelector('[data-undo-notice]')?.textContent ?? ''
  talk.heard({ type: 'onSlateReplaced', data: { action: 'undo', removed: ['b'] } })
  slate.nodes.allNodes = []
  await act(async () => { tell(state, { action: 'undo', done: true, skipped: 0, message: null }) })
  assert.equal(shown(), 'Ben commented on Build. Redo brings it back.')
  const theirs = 'Someone else changed that since, so there was nothing of yours to take back there.'
  await act(async () => { tell(state, { action: 'undo', done: true, skipped: 0, message: theirs }) })
  assert.equal(shown(), 'Someone else changed part of that since, so that part stays. The rest was taken back.')
  await act(async () => { tell(state, { action: 'undo', done: false, skipped: 1, message: theirs }) })
  assert.equal(shown(), theirs)
  await act(async () => { root.unmount() })
})

test('the canvas hands the undo buttons its comments, and hears its own undo', () => {
  const page = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(page, /<UndoRedoControls [^>]*talk=\{undoTalk\} comments=\{slateComments\}/)
  assert.match(page, /onSlateChanged: async \(pkg, collabUsers\) => \{[\s\S]{0,900}undoTalk\.heard\(pkg\)/)
  assert.match(page, /undoTalk\.know\(slate\.current\.nodes\.allNodes, comments\)/)
})
