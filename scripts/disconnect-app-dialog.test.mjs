// "Disconnect Some App?" (Profile › Developer access): the dialog says what goes and what stays before anything ends,
// in plain words that match what connections/forget.mjs does; Cancel ends nothing.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { React } from './jsx-render.mjs'
import { DISCONNECT_APP, disconnectForgets } from '../web/app/imports/api/common/disconnect-app.mjs'
import { FORGOTTEN, STAYS } from './fixtures/connection-records.mjs'

const { default: DisconnectAppDialog } = await import('../web/app/imports/ui/components/profile/DisconnectAppDialog.jsx')
const load = createRequire(new URL('../web/app/package.json', import.meta.url))
const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

test('the words name every kind of record that goes, and what stays', () => {
  const goes = DISCONNECT_APP.goes.join(' ')
  const stays = DISCONNECT_APP.stays.join(' ')
  // what goes, by the collections it is kept in
  for (const [names, words] of [
    [['slateOperationRuns'], /receipts of the changes it made.*can no longer be undone from those receipts/],
    [['agentSuggestions'], /suggestions that nobody kept/],
    [['agentTasks', 'execRuns', 'apiIdempotencyRecords'], /tasks it asked for, the records of its runs, and the answers kept for its retries/],
    [['courseDrafts', 'courseResources'], /Course drafts it started.*pages and files read for them/],
    [['slateEmailInvites', 'pendingChatCards', 'placeHandoffs'], /Invitations and approvals it left waiting/],
  ]) {
    assert.match(goes, words)
    for (const name of names) assert.ok(FORGOTTEN.includes(name), name)
  }
  assert.match(stays, /slates and notes, comments, presentations, published courses, and suggestions somebody kept/)
  assert.match(stays, /What you wrote yourself in a task it asked for\. The task is closed\./)
  assert.match(stays, /Share links it opened\. They stay open until you close them/)
  assert.match(stays, /activity log.*team's record.*365 days/)
  assert.match(STAYS.auditEvents, /365 days/)
  const all = [DISCONNECT_APP.title('X'), DISCONNECT_APP.lede, goes, stays, DISCONNECT_APP.after].join(' ')
  assert.doesNotMatch(all, /\bAI\b|\btoken|\bcollection|idempoten|Muse|Gemini|—/i)
  assert.equal(DISCONNECT_APP.title(''), 'Disconnect this app?')
})

// the words of an element, without the style tags MUI writes between elements
function textOf(element) {
  const copy = element.cloneNode(true)
  for (const style of copy.querySelectorAll('style')) style.remove()
  return copy.textContent
}

async function shown(props, work) {
  const { JSDOM } = load('jsdom')
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true })
  const keys = ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'DocumentFragment', 'ShadowRoot', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']
  const before = Object.fromEntries(keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const key of keys) Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : dom.window[key], configurable: true, writable: true })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const root = load('react-dom/client').createRoot(dom.window.document.getElementById('root'))
  const act = (fn = () => {}) => React.act(async () => { fn(); await new Promise((resolve) => { setTimeout(resolve, 10) }) })
  const calls = []
  try {
    await act(() => root.render(React.createElement(DisconnectAppDialog, { onCancel: () => calls.push('cancel'), onDisconnect: () => calls.push('disconnect'), ...props })))
    const { document } = dom.window
    await work({ document, calls, act, button: (label) => [...document.querySelectorAll('button')].find((one) => textOf(one) === label) })
  } finally {
    await act(() => root.unmount())
    for (const key of keys) if (before[key]) Object.defineProperty(globalThis, key, before[key]); else delete globalThis[key]
    dom.window.close()
  }
}

test('open: the app\'s name, both lists, Cancel focused first; each button does its one thing', async () => {
  await shown({ app: { _id: 'c1', name: 'Some App' } }, async ({ document, calls, act, button }) => {
    const dialog = document.querySelector('[role="dialog"]')
    assert.equal(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent, 'Disconnect Some App?')
    const items = [...dialog.querySelectorAll('li')].map(textOf)
    assert.deepEqual(items, [...DISCONNECT_APP.goes, ...DISCONNECT_APP.stays])
    assert.deepEqual([...dialog.querySelectorAll('ul')].map((one) => document.getElementById(one.getAttribute('aria-labelledby')).textContent), ['Removed', 'Stays'])
    assert.equal(textOf(document.activeElement), 'Cancel')
    await act(() => button('Cancel').click())
    await act(() => button('Disconnect').click())
    assert.deepEqual(calls, ['cancel', 'disconnect'])
  })
  await shown({ app: { _id: 'c1', name: 'Some App' }, busy: true }, async ({ button }) => assert.deepEqual([button('Cancel').disabled, button('Disconnect').disabled], [true, true]))
  await shown({ app: null }, async ({ document }) => assert.equal(document.querySelectorAll('[role="dialog"]').length, 0))
})

test('the Disconnect button in the list asks first; only the dialog ends the connection. Off, it is the button it was', () => {
  const page = read('imports/ui/components/profile/DeveloperAccess.jsx')
  assert.match(page, /const forgets = disconnectForgets\(\)/)
  assert.match(page, /onClick=\{\(\) => \(forgets \? setLeaving\(token\) : revoke\(token\._id\)\)\} disabled=\{busy\}>\s+Disconnect/)
  assert.match(page, /chose\{forgets\s+\? '\. Disconnect one[^']*is removed\.'\s+: '; disconnect one and its next request is refused\.'\}/)
  assert.match(page, /onDisconnect=\{async \(\) => \{ await revoke\(leaving\._id\); setLeaving\(null\) \}\}/)
})

test('the page promises a removal only where the server does one', async (t) => {
  const before = globalThis.Meteor
  t.after(() => { globalThis.Meteor = before })
  for (const [connections, on] of [[undefined, false], [{}, false], [{ forgetOnEnd: false }, false], [{ forgetOnEnd: 'true' }, false], [{ forgetOnEnd: true }, true]]) {
    globalThis.Meteor = { settings: { public: { connections } } }
    assert.equal(disconnectForgets(), on)
  }
  // the server's switch is what the page is told, and nothing is told while it is off
  const server = read('server/connections/meteor.js')
  assert.match(server, /^if \(forgetsOnEnd\(\)\) Meteor\.settings\.public\.connections = \{ \.\.\.\(Meteor\.settings\.public\.connections \|\| \{\}\), forgetOnEnd: true \}$/m)
  const example = JSON.parse(read('settings.example.json'))
  assert.equal(example.connections.forgetOnEnd, false)
  assert.equal(example.public.connections, undefined)
})
