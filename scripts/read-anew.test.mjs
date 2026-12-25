// When a page may read its slate anew by itself (web/app/imports/api/client/read-anew.mjs).
// Run: node --import ./scripts/one-engine.mjs --test scripts/read-anew.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { answered, inTheMiddle, mayReadAnew } from '../web/app/imports/api/client/read-anew.mjs'

function screen(html = '') {
  const page = new JSDOM(`<body><div id="canvas"></div>${html}</body>`).window.document
  // (jsdom lays nothing out: what is not marked hidden is in sight)
  for (const one of page.querySelectorAll('*')) one.getClientRects = () => (one.closest('[hidden]') ? [] : [{}])
  return page
}
function memory() {
  const kept = new Map()
  return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, value) } }
}

test('nobody is taken out of what they are doing', () => {
  assert.equal(inTheMiddle(screen()), false)
  assert.equal(inTheMiddle(screen('<input value="search"><textarea> </textarea><div hidden><textarea>kept</textarea></div><div class="MuiModal-root MuiModal-hidden"></div>')), false)
  for (const [what, html] of [
    ['a talk or a dialog', '<div role="dialog"></div>'], ['the comments drawer', '<div role="presentation" class="MuiDrawer-root MuiModal-root"></div>'],
    ['words not sent yet', '<textarea>My answer</textarea>'], ['words on a note', '<div contenteditable="true">My answer</div>'],
  ]) assert.equal(inTheMiddle(screen(html)), true, what)
  for (const html of ['<input id="at">', '<textarea id="at"></textarea>', '<div contenteditable="true" tabindex="0"><b id="at" tabindex="0"></b></div>']) {
    const page = screen(html)
    page.getElementById('at').focus()
    assert.equal(inTheMiddle(page), true, `the cursor is in ${html}`)
  }
  const store = memory()
  assert.equal(mayReadAnew('s', { store, page: screen('<textarea>My answer</textarea>'), now: 0 }), false)
  assert.equal(mayReadAnew('s', { store, page: screen(), now: 1 }), true, 'a refusal is not counted as a try')
})

test('a server that keeps refusing: once, then never by itself, however long it goes on', () => {
  const store = memory(), page = screen()
  assert.equal(mayReadAnew('s', { store, page, now: 0 }), true)
  for (const now of [1, 61_000, 3_600_000, 90_000_000]) assert.equal(mayReadAnew('s', { store, page, now }), false, String(now))
  assert.equal(mayReadAnew('other', { store, page, now: 2 }), true, 'each slate by itself')
  answered('s', { store })
  assert.equal(mayReadAnew('s', { store, page, now: 90_000_001 }), true, 'answered since: it helped, so it may again')
})

test('never twice within a minute', () => {
  const store = memory(), page = screen()
  answered('s', { store })
  mayReadAnew('s', { store, page, now: 0 })
  answered('s', { store })
  assert.equal(mayReadAnew('s', { store, page, now: 59_999 }), false)
  assert.equal(mayReadAnew('s', { store, page, now: 60_000 }), true)
})

test('a browser that keeps nothing asks the person', () => {
  const none = { getItem() { throw new Error('refused') }, setItem() { throw new Error('refused') } }
  assert.equal(mayReadAnew('s', { store: none, page: screen(), now: 0 }), false)
  assert.doesNotThrow(() => answered('s', { store: none }))
})

test('the page: only a reader, never a guest who may write on the board, and it hears that it was answered', () => {
  const page = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(page, /accessLevel\.current\?\.isReadOnly && !boardWritable\.current && mayReadAnew\(id\)\) \{ window\.location\.reload\(\); return \}\s+setFeedBehind\(true\)/)
  assert.match(page, /boardWritable\.current = boardEditable\n/)
  assert.match(page, /onBehind=\{readAnew\} onAnswered=\{\(\) => answered\(id\)\}/)
})
