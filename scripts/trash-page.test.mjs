// The Trash page while slates are deleted for good (2026-12-24: after "Delete all" the page showed "Deleting…" beside a
// gray list for 35 seconds). The list empties at once, a plain sentence says what happens and how it ended, and what could
// not be deleted is back with a reason and Try again. First the page's model, then the page itself under jsdom.
// Run: node --import ./scripts/one-engine.mjs --test scripts/trash-page.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { memoryCollection, runOnce } from './sharing-test-stores.mjs'
import { createTrash } from '../web/app/server/trash/core.mjs'
import { createTrashPage, deletingWords, emptiedWords, slatesWord } from '../web/app/imports/api/common/trash-page.mjs'

const row = (n) => ({ shareId: `share${n}`, name: `Plan ${n}`, projectId: null, yours: true, deletedAt: '2026-12-20T12:00:00Z', purgeAt: '2027-01-19T12:00:00Z' })
const refusal = (error, reason) => Object.assign(new Error(reason), { error, reason })
const later = () => { let done; const promise = new Promise((resolve, reject) => { done = { resolve, reject } }); return Object.assign(promise, done) }


/** A server: rows it holds, and what the next purges answer. */
function server(n) {
  const at = { rows: Array.from({ length: n }, (_, i) => row(i)), calls: [], waits: [], keys: 0, purgeAll: [], purge: [], list: [] }
  const page = createTrashPage({
    newKey: () => { at.keys += 1; return `key${at.keys}` },
    wait: async (ms) => { at.waits.push(ms) },
    call: async (name, input, options) => {
      at.calls.push([name, input, options])
      if (name === 'trash.list') { const next = at.list.shift(); if (next) await next(); return { slates: at.rows.slice(0, 100), total: at.rows.length } }
      if (name === 'trash.restore') { at.rows = at.rows.filter((one) => one.shareId !== input.shareId); return { shareId: input.shareId } }
      const next = at[name === 'trash.purge' ? 'purge' : 'purgeAll'].shift()
      return next()
    },
  })
  return Object.assign(at, { page, of: (name) => at.calls.filter(([one]) => one === name) })
}

test('the sentences: what runs, how it ended, and never more than is true', () => {
  assert.equal(slatesWord(1), '1 slate')
  assert.equal(deletingWords({ emptying: { count: 312 }, going: [] }), 'Deleting 312 slates. You can leave this page.')
  assert.equal(deletingWords({ emptying: { count: 312 }, going: [] }, { connected: false }), 'Deleting 312 slates. The connection is lost: keep this page open until it is back.')
  assert.equal(deletingWords({ emptying: null, going: [row(1)] }), 'Deleting Plan 1.')
  assert.equal(deletingWords({ emptying: null, going: [] }), '')
  assert.deepEqual(emptiedWords({ count: 312, purged: 312, failed: 0, more: false, listed: 0 }), { text: '312 slates deleted.', again: false })
  // some begun and not finished: the server goes on with them, they are not offered again
  assert.deepEqual(emptiedWords({ count: 312, purged: 311, failed: 1, more: false, listed: 0 }), { text: '311 slates deleted. 1 slate could not be deleted yet. Slatebox keeps trying until it is gone.', again: false })
  assert.deepEqual(emptiedWords({ count: 312, purged: 0, failed: 0, more: true, reason: 'The server is busy.', listed: 312 }), { text: '312 slates could not be deleted and are back in the list. The server is busy.', again: true })
  // no answer came, and the trash is empty: not "deleted", which nobody told the page, nor that anyone deletes them
  assert.deepEqual(emptiedWords({ count: 3, purged: 0, failed: 0, more: false, reason: 'Lost.', listed: 0 }), { text: 'The slates are no longer in your trash. Slatebox could not confirm that they are deleted.', again: false })
  assert.deepEqual(emptiedWords({ count: 9, purged: 5, failed: 0, more: true, reason: 'Lost.', listed: 0 }), { text: '5 slates deleted. The other 4 slates are no longer in your trash. Slatebox could not confirm that they are deleted.', again: false })
  // the server answered that it deleted none, or fewer: restored elsewhere, or no longer this person's
  assert.deepEqual(emptiedWords({ count: 3, purged: 0, failed: 0, more: false, listed: 0 }), { text: 'The slates are no longer in your trash.', again: false })
  assert.deepEqual(emptiedWords({ count: 1, purged: 0, failed: 0, more: false, listed: 0 }), { text: 'The slate is no longer in your trash.', again: false })
  assert.deepEqual(emptiedWords({ count: 300, purged: 50, failed: 0, more: false, listed: 0 }), { text: '50 slates deleted. The other 250 slates are no longer in your trash.', again: false })
  assert.deepEqual(emptiedWords({ count: 3, purged: 0, failed: 0, more: false, listed: 2 }), { text: '2 slates are still in your trash.', again: false })
  // the trash can't be read either: nobody knows
  assert.deepEqual(emptiedWords({ count: 3, purged: 0, failed: 0, more: false, reason: 'The server is busy.', listed: null }), { text: 'Slatebox could not confirm that the slates are deleted. The server is busy.', again: true })
  assert.deepEqual(emptiedWords({ count: 9, purged: 0, failed: 5, more: true, listed: null }), { text: '5 slates could not be deleted yet. Slatebox keeps trying until they are gone. Slatebox could not confirm that the other 4 slates are deleted. Too many failed one after another, so Slatebox stopped.', again: true })
  assert.deepEqual(emptiedWords({ count: 9, purged: 9, failed: 0, more: false, listed: null }), { text: '9 slates deleted.', again: false })
  assert.equal(slatesWord(1500), '1,500 slates')
  // slates put in the trash meanwhile are no failure
  assert.deepEqual(emptiedWords({ count: 5, purged: 5, failed: 0, more: false, listed: 2 }), { text: '5 slates deleted.', again: false })
})

test('Delete all: the count is said at once, one call with a key, then the end', async () => {
  const s = server(312)
  await s.page.open('ana')
  const answer = later()
  s.purgeAll.push(() => answer)
  const done = s.page.empty()
  assert.deepEqual(s.page.snapshot().emptying, { count: 312 }, 'before any answer')
  s.page.empty() // a second press does nothing
  s.page.close() // the person goes to another page of the app, and comes back
  await s.page.open('ana')
  assert.deepEqual(s.page.snapshot().emptying, { count: 312 })
  s.rows = []
  answer.resolve({ purged: 312, failed: 0, more: false })
  await done
  assert.equal(s.page.snapshot().note.text, '312 slates deleted.')
  assert.equal(s.page.snapshot().total, 0)
  assert.deepEqual(s.of('trash.purgeAll'), [['trash.purgeAll', {}, { idempotencyKey: 'key1' }]])
  s.page.close()
  assert.equal(s.page.snapshot().note, null, 'read, so not shown on the next visit')
})

test('the store fails in Delete all and the next call finds nothing: the page says that nobody confirmed the deletion', async () => {
  const unknown = { purged: 0, failed: 0, more: true }
  const s = server(58)
  await s.page.open('ana')
  s.purgeAll.push(() => { s.rows = []; return unknown }, () => ({ purged: 0, failed: 0, more: false }))
  await s.page.empty()
  assert.deepEqual(s.page.snapshot().note, { text: 'The slates are no longer in your trash. Slatebox could not confirm that they are deleted.', again: false })
  // part of them went before it failed
  const t = server(3)
  await t.page.open('ana')
  t.purgeAll.push(() => { t.rows = []; return { ...unknown, purged: 2 } }, () => ({ purged: 0, failed: 0, more: false }))
  await t.page.empty()
  assert.equal(t.page.snapshot().note.text, '2 slates deleted. The other slate is no longer in your trash. Slatebox could not confirm that it is deleted.')
  // and the next call does finish them: nothing is left to doubt
  const u = server(3)
  await u.page.open('ana')
  u.purgeAll.push(() => unknown, () => { u.rows = []; return { purged: 3, failed: 0, more: false } })
  await u.page.empty()
  assert.equal(u.page.snapshot().note.text, '3 slates deleted.')
})

test('the connection is lost meanwhile: the same request is asked again with its key, never a second deletion', async () => {
  const s = server(3)
  await s.page.open('ana')
  const running = () => { throw refusal('request_in_progress', 'This request is still running.') }
  s.purgeAll.push(running, running, () => { s.rows = []; return { purged: 3, failed: 0, more: false } })
  await s.page.empty()
  assert.deepEqual(s.of('trash.purgeAll').map(([, , options]) => options.idempotencyKey), ['key1', 'key1', 'key1'])
  assert.deepEqual(s.waits, [5000, 5000])
  assert.equal(s.page.snapshot().note.text, '3 slates deleted.')
})

test('a failure: what is back is in the list with the reason, and Try again is offered', async () => {
  const s = server(40)
  await s.page.open('ana')
  s.purgeAll.push(() => { s.rows = s.rows.slice(10); return { purged: 0, failed: 10, more: true } })
  await s.page.empty()
  const { note, rows, emptying } = s.page.snapshot()
  assert.equal(emptying, null)
  assert.equal(rows.length, 30)
  assert.deepEqual(note.again, { count: 30 })
  assert.match(note.text, /^10 slates could not be deleted yet\. Slatebox keeps trying until they are gone\. 30 slates could not be deleted and are back in the list\. /)
  assert.equal(s.of('trash.purgeAll').length, 1, 'it does not press on by itself')
  // refused whole
  s.purgeAll.push(() => { throw Object.assign(refusal('too-many-requests', 'Error, too many requests. Please slow down. You must wait 38 seconds before trying again.'), { details: { timeToReset: 37_400 } }) })
  await s.page.empty()
  assert.equal(s.page.snapshot().note.text, '30 slates could not be deleted and are back in the list. That was too many tries in a minute. Try again in 38 seconds.')
})

test('the list from before a deletion never comes back while the trash can\'t be read', async () => {
  const s = server(4)
  await s.page.open('ana')
  s.purgeAll.push(() => ({ purged: 4, failed: 0, more: false }))
  s.list.push(async () => { throw refusal('down', 'The server did not answer.') })
  await s.page.empty()
  assert.equal(s.page.snapshot().rows, null)
  assert.equal(s.page.snapshot().unread, 'The server did not answer.')
})

test('Delete on one slate: deleted, back with a reason, or out of the trash and finished by the server', async () => {
  const s = server(3)
  await s.page.open('ana')
  s.purge.push(() => { s.rows = s.rows.slice(1); return { purged: true } })
  const first = s.page.remove(row(0))
  assert.deepEqual(s.page.snapshot().going.map((one) => one.shareId), ['share0'], 'at once')
  await first
  assert.deepEqual(s.page.snapshot().note, { text: 'Plan 0 is deleted.' })
  s.purge.push(() => { throw refusal('forbidden', 'It is in a project you no longer own.') })
  await s.page.remove(row(1))
  assert.equal(s.page.snapshot().note.text, 'Plan 1 could not be deleted and is back in the list. It is in a project you no longer own.')
  assert.equal(s.page.snapshot().note.again.shareId, 'share1')
  s.purge.push(() => { s.rows = s.rows.slice(1); throw refusal('being_deleted', 'This slate is still being deleted.') })
  await s.page.remove(row(1))
  assert.equal(s.page.snapshot().note.text, 'Plan 1 is out of the trash. Slatebox finishes deleting it by itself.')
})

test('Delete on one slate: "Slatebox finishes deleting" only when the server says so', async () => {
  const s = server(5)
  await s.page.open('ana')
  const said = async (n, error) => {
    s.purge.push(() => { s.rows = s.rows.filter((one) => one.shareId !== `share${n}`); throw error })
    await s.page.remove(row(n))
    return s.page.snapshot().note
  }
  assert.deepEqual(await said(0, refusal('not_found', 'There is no slate with that id in the trash.')), { text: 'Plan 0 is no longer in your trash.' })
  assert.deepEqual(await said(1, refusal('forbidden', 'Only its owner can.')), { text: 'Plan 1 is no longer in your trash.' })
  assert.deepEqual(await said(2, refusal('internal_error', 'The request could not be completed.')), { text: 'Plan 2 is no longer in your trash. Slatebox could not confirm that it is deleted.' })
  assert.deepEqual(await said(3, refusal('being_deleted', 'It is still being deleted.')), { text: 'Plan 3 is out of the trash. Slatebox finishes deleting it by itself.' })
  // another deletion has it and may still let it go
  assert.deepEqual(await said(4, refusal('delete_waiting', 'Another deletion has it.')), { text: 'Plan 4 is waiting to be deleted with your other slates. If that stops, it may be back in this list.' })
})

test('neither the deletion nor the list is answered: it is not known, with the reason and Try again, until the list is read', async () => {
  const s = server(3)
  await s.page.open('ana')
  const down = () => { throw refusal('down', 'The server is busy.') }
  s.purgeAll.push(down)
  s.list.push(down)
  await s.page.empty()
  assert.deepEqual([s.page.snapshot().note.text, s.page.snapshot().note.again], ['Slatebox could not confirm that the slates are deleted. The server is busy.', { count: 3 }])
  // the list is read again (the tab is looked at): they are all there, so the sentence says that
  await s.page.load()
  assert.deepEqual([s.page.snapshot().note.text, s.page.snapshot().note.again], ['3 slates could not be deleted and are back in the list. The server is busy.', { count: 3 }])
  // and one slate
  s.purge.push(down)
  s.list.push(down)
  await s.page.remove(row(1))
  assert.deepEqual([s.page.snapshot().note.text, s.page.snapshot().note.again], ['Slatebox could not confirm that Plan 1 is deleted. The server is busy.', row(1)])
  await s.page.load()
  assert.deepEqual([s.page.snapshot().note.text, s.page.snapshot().note.again], ['Plan 1 could not be deleted and is back in the list. The server is busy.', row(1)])
  // Try again without a list deletes them, for as many as the person agreed to
  s.purgeAll.push(down)
  s.list.push(down)
  await s.page.empty()
  s.purgeAll.push(() => { s.rows = []; return { purged: 3, failed: 0, more: false } })
  await s.page.empty(s.page.snapshot().note.again.count)
  assert.equal(s.page.snapshot().note.text, '3 slates deleted.')
  // a definite answer about one slate needs no list
  s.rows = [row(7)]
  await s.page.load()
  s.purge.push(() => { throw refusal('not_found', 'There is no slate with that id in the trash.') })
  s.list.push(down)
  await s.page.remove(row(7))
  assert.equal(s.page.snapshot().note.text, 'Plan 7 is no longer in your trash.')
})

test('a slate beyond the hundred the list shows is not called gone', async () => {
  const s = server(140)
  await s.page.open('ana')
  s.purge.push(() => { throw refusal('down', 'The server is busy.') })
  await s.page.remove(row(120))
  assert.equal(s.page.snapshot().note.text, 'Slatebox could not confirm that Plan 120 is deleted. The server is busy.')
  assert.equal(s.page.snapshot().note.again.shareId, 'share120')
})

// ---------- the page's words against the real trash (server/trash/core.mjs) on in-memory stores

const ana = { userId: 'ana', kind: 'person' }
async function realTrash(own = {}) {
  const slates = memoryCollection()
  const trash = memoryCollection()
  const make = (more = {}) => createTrash({ slates, trash, withTransaction: runOnce, pause: async () => {}, ...own, ...more })
  const bin = make()
  for (const id of ['s1', 's2', 's3']) {
    const slate = { _id: id, shareId: `${id}-share`, userId: own.owner || 'ana', projectId: 'p1', options: { name: `Plan ${id}` }, nodes: [] }
    await slates.insertOne(slate)
    await bin.put(slate)
  }
  const at = { down: false }
  const page = createTrashPage({ newKey: () => 'key', wait: async () => {}, call: async (name, input) => {
    try {
      if (at.down) throw new Error('The request could not be completed.')
      if (name === 'trash.list') return await bin.list(ana)
      return await (name === 'trash.purge' ? bin.purge(ana, input.shareId) : bin.purgeAll(ana))
    } catch (error) { throw refusal(error.code || 'internal_error', error.message) }
  } })
  await page.open('ana')
  return Object.assign(at, { slates, trash, bin, page, say: () => page.snapshot().note.text })
}

test('restored on another device: the page never says that Slatebox deletes a slate that is live', async () => {
  const w = await realTrash()
  const [first] = w.page.snapshot().rows
  await w.bin.restore(ana, first.shareId)
  await w.page.remove(first)
  assert.equal(w.say(), `${first.name} is no longer in your trash.`)
  for (const one of w.page.snapshot().rows) await w.bin.restore(ana, one.shareId)
  await w.page.empty()
  assert.equal(w.say(), 'The slates are no longer in your trash.')
  assert.equal(w.slates.docs().length, 3)
})

test('the right to them ended: the page never says that Slatebox deletes what is whole in someone else\'s trash', async () => {
  const right = { ends: false }
  const w = await realTrash({ owner: 'ben', ownedProjectIds: async () => (right.ends ? [] : ['p1']), projectRoleOf: async () => (right.ends ? 'editor' : 'owner') })
  const [first] = w.page.snapshot().rows
  right.ends = true
  await w.page.empty()
  assert.equal(w.say(), 'The slates are no longer in your trash.')
  await w.page.remove(first)
  assert.equal(w.say(), `${first.name} is no longer in your trash.`)
  assert.equal((await w.bin.list({ userId: 'ben', kind: 'person' })).total, 3)
})

test('nothing answers: the page never says that Slatebox deletes what nobody touched', async () => {
  const w = await realTrash()
  const [first] = w.page.snapshot().rows
  w.down = true
  await w.page.empty()
  assert.equal(w.say(), 'Slatebox could not confirm that the slates are deleted. The request could not be completed.')
  assert.ok(w.page.snapshot().note.again)
  await w.page.remove(first)
  assert.equal(w.say(), `Slatebox could not confirm that ${first.name} is deleted. The request could not be completed.`)
  assert.ok(w.page.snapshot().note.again)
  assert.ok(w.trash.docs().length === 3 && w.trash.docs().every((one) => !one.purgingAt))
})

test('someone else signs in on the tab: nothing of the deletion before is shown to them', async () => {
  const s = server(3)
  await s.page.open('ana')
  const answer = later()
  s.purgeAll.push(() => answer)
  const done = s.page.empty()
  await s.page.open('ben')
  assert.equal(s.page.snapshot().emptying, null)
  answer.resolve({ purged: 3, failed: 0, more: false })
  await done
  assert.equal(s.page.snapshot().note, null)
})

// ---------- the page itself

const app = fileURLToPath(new URL('../web/app', import.meta.url))
const stub = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true })
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'meteor/meteor') return stub('const h = () => globalThis.__paySheetTest; export const Meteor = { settings: { public: {} }, userId: () => "ana", user: () => ({ _id: "ana" }), status: () => ({ connected: h().connected }), callAsync: (...a) => h().call(...a), isClient: true, startup: (f) => f() }')
    if (specifier === '../common/confirm') return stub('export default { show: (words) => globalThis.__paySheetTest.confirm(words) }')
    if (specifier.startsWith('/imports/')) for (const ext of ['', '.mjs', '.js', '.jsx']) {
      const file = app + specifier + ext
      if (existsSync(file) && statSync(file).isFile()) return { url: pathToFileURL(file).href, shortCircuit: true }
    }
    return next(specifier, context)
  },
})
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/trash', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'localStorage', 'sessionStorage', 'location', 'history'])
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const watchers = new Set()
const live = globalThis.__paySheetTest = { connected: true, rows: [], confirms: [], purgeAll: null, purge: null, watch: (fn) => { watchers.add(fn); return () => watchers.delete(fn) },
  confirm: async (words) => { live.confirms.push(words); return true },
  call: async (name, input) => {
    if (name === 'trash.list') { if (live.down) throw refusal('down', live.down); return { slates: live.rows.slice(0, 100), total: live.rows.length } }
    if (name === 'trash.restore') { live.rows = live.rows.filter((one) => one.shareId !== input.shareId); return {} }
    return live[name === 'trash.purge' ? 'purge' : 'purgeAll']
  } }
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter } = await import('app:react-router')
const { default: Trash } = await import('../web/app/imports/ui/pages/Trash.jsx')
const settle = async () => { for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise((r) => { setTimeout(r, 0) }) }) }
const $$ = (selector) => [...document.querySelectorAll(selector)]
const says = () => $$('[data-trash-note]')[0].textContent
const button = (name) => $$('button, a').find((one) => (one.getAttribute('aria-label') || one.textContent) === name)
const press = async (name) => { const el = button(name); assert.ok(el, `a button "${name}"`); await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })) }); await settle() }
async function open(t, n) {
  Object.assign(live, { connected: true, down: '', rows: Array.from({ length: n }, (_, i) => row(i)), confirms: [] })
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  await act(async () => { root.render(React.createElement(MemoryRouter, null, React.createElement(Trash))) })
  t.after(async () => { await act(async () => root.unmount()); host.remove() })
  await settle()
}

test('the page: the list is gone at the press, a sentence stands in its place, focus and screen readers go to it', async (t) => {
  await open(t, 312)
  assert.equal($$('[data-trash-row]').length, 100)
  const status = $$('[data-trash-note]')[0]
  assert.equal(status.getAttribute('role'), 'status')
  live.purgeAll = later()
  await press('Delete all (312)')
  assert.equal(live.confirms[0].title, 'Delete 312 slates?')
  assert.equal(says(), 'Deleting 312 slates. You can leave this page.')
  assert.equal($$('[data-trash-row]').length, 0, 'no gray list')
  assert.equal(button('Delete all (312)'), undefined)
  assert.equal($$('[role="progressbar"]').length, 0, 'no spinner that says nothing')
  assert.ok(!document.body.textContent.includes('The trash is empty'), 'not before it is')
  assert.ok($$('[data-trash-note]')[0] === status, 'the same region all along, so its change is read out')
  assert.ok(document.activeElement === status, 'the keyboard is at the sentence')
  live.connected = false
  await act(async () => { watchers.forEach((fn) => fn()) })
  assert.match(says(), /The connection is lost: keep this page open/)
  live.connected = true
  await act(async () => { watchers.forEach((fn) => fn()) })
  live.rows = []
  live.purgeAll.resolve({ purged: 312, failed: 0, more: false })
  await settle()
  assert.equal(says(), '312 slates deleted.')
  assert.ok(document.body.textContent.includes('The trash is empty'))
})

test('the page: one slate leaves at the press, the others stay usable; one that fails is back with Try again', async (t) => {
  await open(t, 3)
  live.purge = later()
  await press('Delete Plan 1')
  assert.deepEqual($$('[data-trash-row]').map((el) => el.dataset.trashRow), ['share0', 'share2'])
  assert.equal(says(), 'Deleting Plan 1.')
  assert.ok(button('Delete all (2)'), 'the count is of what is left')
  assert.equal(button('Restore Plan 0').disabled, false)
  live.purge.reject(refusal('down', 'The database did not answer.'))
  await settle()
  assert.equal(says(), 'Plan 1 could not be deleted and is back in the list. The database did not answer.Try again')
  assert.equal($$('[data-trash-row]').length, 3)
  live.purge = later()
  await press('Try again')
  assert.equal(says(), 'Deleting Plan 1.')
  live.rows = live.rows.filter((one) => one.shareId !== 'share1')
  live.purge.resolve({ purged: true })
  await settle()
  assert.equal(says(), 'Plan 1 is deleted.')
  await press('Restore Plan 0')
  assert.equal(says(), 'Plan 0 is back.Open it')
})

test('the page: neither the deletion nor the list is answered: one sentence with the reason, one Try again, and it works', async (t) => {
  await open(t, 3)
  live.purgeAll = later()
  await press('Delete all (3)')
  live.down = 'The trash could not be read.'
  live.purgeAll.reject(refusal('down', 'The server is busy.'))
  await settle()
  assert.equal(says(), 'Slatebox could not confirm that the slates are deleted. The server is busy.Try again')
  assert.equal($$('button').filter((one) => one.textContent === 'Try again').length, 1, 'one button, not two that differ')
  assert.ok(!document.body.textContent.includes('The trash is empty'))
  live.down = ''
  live.purgeAll = later()
  await press('Try again')
  assert.equal(says(), 'Deleting 3 slates. You can leave this page.')
  live.rows = []
  live.purgeAll.resolve({ purged: 3, failed: 0, more: false })
  await settle()
  assert.equal(says(), '3 slates deleted.')
})

test('the page: another tab emptied the trash; looked at again, it says what is there', async (t) => {
  await open(t, 3)
  live.rows = []
  await act(async () => { win.dispatchEvent(new win.Event('focus')) })
  await settle()
  assert.equal($$('[data-trash-row]').length, 0)
  assert.ok(document.body.textContent.includes('The trash is empty'))
})
