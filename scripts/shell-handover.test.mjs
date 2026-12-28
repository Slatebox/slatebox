// The served /new question and the start page's takeover of it (server/first-load/new-shell.mjs,
// web/app/imports/ui/pages/shellHandover.mjs): an Enter there waits for the app, a word mid-way in an input method is
// marked, and the app's box takes the words, the cursor and the focus as they are.
//   node --test scripts/shell-handover.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import vm from 'node:vm'
import { SHELL_SEND_WAIT_MS, newShellScript } from '../web/app/server/first-load/new-shell.mjs'
import { backInBox, keepWords, readShell, shellBox, takeOver } from '../web/app/imports/ui/pages/shellHandover.mjs'

/** An element with attributes and listeners, enough for the shell's script and the takeover. */
function element(extra = {}) {
  const attrs = new Map()
  const on = new Map()
  return {
    hidden: true, className: '', ...extra,
    setAttribute: (k, v) => attrs.set(k, String(v)), removeAttribute: (k) => attrs.delete(k), hasAttribute: (k) => attrs.has(k),
    addEventListener: (type, fn) => on.set(type, [...(on.get(type) || []), fn]),
    fire(type, event = {}) { for (const fn of on.get(type) || []) fn(event) },
  }
}

function servedPage() {
  const input = element({ value: '' })
  const form = element({ querySelector: (sel) => (sel === 'input' ? input : null), submitted: 0 })
  form.submit = () => { form.submitted += 1 }
  const el = element({ querySelector: (sel) => (sel === 'form[data-new-say]' ? form : null) })
  const timers = [], kept = {}, heard = {}
  const ids = { 'sb-new': el }
  const context = {
    document: { getElementById: (id) => ids[id] ?? null, referrer: '' },
    location: { pathname: '/new', search: '', hash: '' },
    URLSearchParams, URL,
    localStorage: { getItem: () => null, length: 0, key: () => null },
    sessionStorage: { getItem: () => null, setItem: (name, value) => { kept[name] = value } },
    addEventListener: (type, fn) => { heard[type] = fn },
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
  }
  vm.runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(newShellScript())[1], context)
  return { el, form, input, timers, ids, kept, heard }
}

test('the page loads itself again as its code is of another release: words typed before the app has drawn are kept, and none of a question that is gone', () => {
  for (const [typed, there, hidden, kept] of [['plan our launch', true, false, { 'sb.startWords': 'plan our launch' }], ['', true, false, {}], ['old', false, false, {}], ['old', true, true, {}]]) {
    const page = servedPage()
    Object.assign(page.input, { value: typed, isConnected: there })
    page.el.hidden = hidden
    page.heard['sb:reload']()
    assert.deepEqual({ ...page.kept }, kept)
  }
})

test('an Enter in the served question waits for the app (marked, the page stays); the plain form goes only if the app never comes', () => {
  const page = servedPage()
  assert.equal(page.el.hidden, false, 'shown')
  let stopped = 0
  page.form.fire('submit', { preventDefault: () => { stopped += 1 } })
  assert.equal(stopped, 1)
  assert.ok(page.el.hasAttribute('data-sb-sent'))
  assert.equal(page.timers.length, 1)
  assert.equal(page.timers[0].ms, SHELL_SEND_WAIT_MS)
  page.timers[0].fn()
  assert.equal(page.form.submitted, 1, 'the app never took over: the plain form')
  // taken over (hidden), the wait does nothing; a page that broke (its Try again card) keeps the words for Try again
  for (const [hide, broke] of [[true, false], [false, true]]) {
    const again = servedPage()
    again.form.fire('submit', { preventDefault() {} })
    if (hide) again.el.hidden = true
    if (broke) again.ids['sb-stopped'] = {}
    again.timers[0].fn()
    assert.equal(again.form.submitted, 0)
  }
})

test('a word mid-way in an input method is marked on the served box until it is in', () => {
  const { input } = servedPage()
  input.fire('compositionstart')
  assert.ok(input.hasAttribute('data-composing'))
  input.fire('compositionend')
  assert.ok(!input.hasAttribute('data-composing'))
})

test('the app reads the served box as it is: its words, its cursor or selection, and whether the person is in it', () => {
  const input = element({ value: 'plan a school fair', selectionStart: 5, selectionEnd: 11, selectionDirection: 'backward' })
  const shell = element({ hidden: false, querySelector: () => input })
  const doc = { getElementById: (id) => (id === 'sb-new' ? shell : null), activeElement: input }
  const served = shellBox(doc)
  assert.ok(served)
  assert.deepEqual(readShell(served, doc), { value: 'plan a school fair', start: 5, end: 11, direction: 'backward', focused: true, composing: false, sent: false })
  assert.equal(readShell(served, { activeElement: null }).focused, false)
  // a cursor the box does not say lands at the end, and the words come whole, however long (Restated, 2026-12-26: the box says when they are too many)
  const long = element({ value: 'x'.repeat(1300), selectionStart: null, selectionEnd: null })
  assert.deepEqual([readShell({ shell, input: long }, doc).start, readShell({ shell, input: long }, doc).value.length], [1300, 1300])
  shell.hidden = true
  assert.equal(shellBox(doc), null, 'a hidden one is not taken over')
})

test('the app box takes the cursor only for someone who was in the served one, and the served one goes', () => {
  for (const focused of [true, false]) {
    const calls = []
    const box = { focus: (o) => calls.push(['focus', o]), setSelectionRange: (...a) => calls.push(['select', ...a]) }
    const shell = element({ hidden: false })
    shell.setAttribute('data-sb-sent', '')
    takeOver({ shell }, box, { focused, start: 3, end: 3, direction: 'none' })
    assert.deepEqual(calls, focused ? [['focus', { preventScroll: true }], ['select', 3, 3, 'none']] : [])
    assert.equal(shell.hidden, true)
    assert.ok(!shell.hasAttribute('data-sb-sent'))
  }
})

test('words kept from before a reload go into an empty served box and are taken over, while words typed again win', () => {
  const served = (value) => {
    const input = element({ value, selectionStart: null, selectionEnd: null })
    const shell = element({ hidden: false, querySelector: () => input })
    return shellBox({ getElementById: (id) => (id === 'sb-new' ? shell : null) })
  }
  const empty = served('')
  assert.equal(keepWords(empty, 'plan our launch'), true, 'the words are back')
  assert.deepEqual([readShell(empty, {}).value, readShell(empty, {}).start], ['plan our launch', 'plan our launch'.length])
  const typed = served('typed again')
  assert.equal(keepWords(typed, 'plan our launch'), false, 'nothing put back')
  assert.equal(readShell(typed, {}).value, 'typed again')
})

test('after Try again the person is back in the box with the cursor at the end of their words; someone who typed again keeps their own place', () => {
  const read = { value: 'plan our launch', start: 0, end: 0, direction: 'none', focused: false, composing: false, sent: false }
  assert.deepEqual(backInBox(read, true), { ...read, start: 15, end: 15, direction: 'none', focused: true })
  assert.equal(backInBox(read, false), read)
  assert.equal(backInBox({ ...read, value: '' }, true).focused, false, 'no words: no one to put back')
})
