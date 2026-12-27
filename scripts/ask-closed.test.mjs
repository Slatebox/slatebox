// Ask Slatebox after a reload: closed by the person, it stays closed; open, the slate's own rule for its arrival stands.
// Run: node --test scripts/ask-closed.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { askWasClosed, noteAsk } from '../web/app/imports/api/client/ask-closed.mjs'

const kept = new Map()
globalThis.sessionStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, String(value)) }, removeItem: (key) => { kept.delete(key) } }

test('closed when the tab left the slate: closed after the reload, once, and only on that slate', () => {
  noteAsk('s1', false)
  assert.equal(askWasClosed('s1'), true)
  assert.equal(askWasClosed('s1'), false, 'said once: the next arrival is the slate\'s own')
  noteAsk('s1', false)
  assert.equal(askWasClosed('s2'), false)
})

test('open when the tab left it: nothing is kept closed', () => {
  noteAsk('s1', false)
  noteAsk('s1', true)
  assert.equal(askWasClosed('s1'), false)
})

test('a browser that keeps nothing: the slate\'s own rule', () => {
  const was = globalThis.sessionStorage
  globalThis.sessionStorage = { getItem() { throw new Error('no') }, setItem() { throw new Error('no') }, removeItem() { throw new Error('no') } }
  noteAsk('s1', false)
  assert.equal(askWasClosed('s1'), false)
  globalThis.sessionStorage = was
})

test('the canvas asks before it opens the conversation by itself, never for a new slate or a link to a card in it, and notes it as the page goes', () => {
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(canvas, /const closedBefore = askWasClosed\(id\) && !isNew && !searchparams\.get\('card'\)\n\s*const openConversation = closedBefore \? false : authored \?/)
  assert.match(canvas, /if \(askSettled\.current === id\) noteAsk\(id, nativeChatOpen \|\| askKeptNow\.current\)/)
  assert.match(canvas, /window\.addEventListener\('pagehide', leave\)/)
})
