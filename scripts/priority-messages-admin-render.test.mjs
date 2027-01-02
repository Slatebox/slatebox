import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { none } from './dom-assert.mjs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

// Admin › Messages, rendered (the app's own JSX, React and MUI, in jsdom): MessagesView.jsx with a stand-in for the
// server's methods. The preview is the members' own card (PriorityMessageCard) and follows what is typed; a form with
// a problem asks nothing of the server; Review and send only asks who would get it (no confirm); Send (confirm: true)
// sends; the sent list shows each send's read count. The server side: meteor-admin-guards.test.mjs. The browser proof:
// priority-messages.spec.mjs.

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const appImport = (name) => import(pathToFileURL(appRequire.resolve(name)).href)
const { JSDOM } = await appImport('jsdom')
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/admin/messages', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FocusEvent', 'InputEvent']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
dom.window.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = dom.window.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { default: MessagesView, METHODS } = await import('../web/app/imports/ui/pages/admin/MessagesView.jsx')

const host = document.getElementById('root')
const root = createRoot(host)
after(async () => {
  await act(async () => root.unmount())
  dom.window.close()
})
const $ = (sel) => document.querySelector(sel)
const wait = (ms) => act(() => new Promise((r) => setTimeout(r, ms)))
const click = (node) => act(async () => { node.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })) })
// a React-controlled input: set its value the way a person typing does
async function type(sel, value) {
  const el = $(sel)
  const proto = el.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
    el.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
}
const preview = () => $('[data-sb-card="priority-message-preview"]')

test('Admin › Messages: preview as members see it, a confirm step with the count, then Send; the sent list reads', async () => {
  const calls = []
  let sent = [{ id: 's0', title: 'Last week', audience: 'Everyone', sentAt: Date.UTC(2026, 11, 10), recipients: 1234, read: 1000 }]
  const call = async (name, args) => {
    calls.push([name, args])
    if (name === METHODS.sent) return sent
    if (name === METHODS.send && !args.confirm) return { label: 'Team Acme', count: 3 }
    if (name === METHODS.send) {
      sent = [{ id: 's1', title: args.title, audience: 'Team Acme', sentAt: Date.now(), recipients: 3, read: 0 }, ...sent]
      return { sendId: 's1', sent: 3, label: 'Team Acme' }
    }
    throw new Error(`no method ${name}`)
  }
  await act(async () => { root.render(React.createElement(MessagesView, { call })) })
  await wait(20)

  // the sent list, with read counts
  assert.equal($('[data-priority-read="1000/1234"]')?.textContent, '1,000 of 1,234 people read')

  // the preview is the dialog's own card: the title line with its X, the words, the main action first
  assert.ok(preview().querySelector('[data-sb-card-head] h2') && preview().querySelector('[data-sb-card-close]'))
  await type('[data-priority-title]', 'Maintenance tonight')
  await type('[data-priority-text]', 'Back at 10 pm.')
  assert.equal(preview().querySelector('h2').textContent, 'Maintenance tonight')
  assert.match(preview().textContent, /Back at 10 pm\./)
  assert.deepEqual([...preview().querySelectorAll('[data-sb-card-actions] button')].map((b) => b.textContent), ['OK'])
  await type('[data-priority-url]', '/slates')
  assert.deepEqual([...preview().querySelectorAll('[data-sb-card-actions] button')].map((b) => b.textContent), ['Open', 'Not now'])
  // its buttons do nothing and take no focus
  assert.ok([...preview().querySelectorAll('button')].every((b) => b.tabIndex === -1))
  const errors = []
  const onError = (e) => { errors.push(e.error || e.message); e.preventDefault() }
  dom.window.addEventListener('error', onError)
  const before = calls.length
  for (const b of [...preview().querySelectorAll('button')]) await click(b)
  dom.window.removeEventListener('error', onError)
  assert.deepEqual(errors, [])
  assert.equal(calls.length, before)
  assert.ok(preview(), 'the preview stays')

  // an outside link: the problem is shown, the server is not asked
  await type('[data-priority-url]', 'https://evil.example')
  await type('[data-priority-to]', 'org-acme')
  await click($('[data-priority-kind="team"]'))
  const asked = calls.length
  await click($('[data-priority-review]'))
  assert.match($('[data-priority-problem]')?.textContent || '', /page of this app/)
  assert.equal(calls.length, asked)
  assert.deepEqual([...preview().querySelectorAll('[data-sb-card-actions] button')].map((b) => b.textContent), ['OK'], 'the preview opens no outside page')

  // Review and send: asks who would get it (no confirm), shows the count, sends nothing
  await type('[data-priority-url]', '/slates')
  await click($('[data-priority-review]'))
  await wait(10)
  assert.deepEqual(calls.at(-1), [METHODS.send, { audience: { kind: 'team', id: 'org-acme' }, title: 'Maintenance tonight', text: 'Back at 10 pm.', url: '/slates' }])
  assert.equal($('[data-priority-confirm]')?.textContent.replace(/SendBack$/, ''), 'Send to Team Acme: 3 people?')
  assert.equal(calls.filter(([, a]) => a?.confirm).length, 0)

  // Send: confirm true, then done and the sent list again
  await click($('[data-priority-send]'))
  await wait(10)
  const sends = calls.filter(([, a]) => a?.confirm === true)
  assert.equal(sends.length, 1)
  assert.deepEqual(sends[0][1].audience, { kind: 'team', id: 'org-acme' })
  assert.match($('[data-priority-done]')?.textContent || '', /Sent to 3 people \(Team Acme\)/)
  assert.equal($('[data-priority-read="0/3"]')?.textContent, '0 of 3 people read')
  none($('[data-priority-confirm]'))
  assert.equal($('[data-priority-title]').value, '', 'the form is cleared for the next one')
})

test('Admin › Messages: a confirm step that finds nobody cannot send; a change ends the confirm step', async () => {
  const calls = []
  const call = async (name, args) => {
    calls.push([name, args])
    if (name === METHODS.sent) return []
    return { label: 'Team Empty', count: 0 }
  }
  await act(async () => { root.render(React.createElement(MessagesView, { call, key: 'second' })) })
  await wait(20)
  assert.ok($('[data-priority-sent-empty]'))
  await type('[data-priority-title]', 'Hi')
  await type('[data-priority-text]', 'Hello')
  await click($('[data-priority-kind="team"]'))
  await type('[data-priority-to]', 'org-empty')
  await click($('[data-priority-review]'))
  await wait(10)
  assert.equal($('[data-priority-send]').disabled, true)
  await type('[data-priority-text]', 'Hello again')
  none($('[data-priority-confirm]'), 'changed words need a new confirm')
  assert.equal(calls.filter(([, a]) => a?.confirm).length, 0)
})
