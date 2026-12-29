// Others delete the note this person is writing in (web/app/imports/api/client/noteGone.js): the field and its words stay on this
// page alone until they say; no save of the page holds the note meanwhile. The page is the real engine on a stand-in browser.
// Run: node --import ./scripts/one-engine.mjs --test scripts/note-gone.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import './meteor-stubs.mjs'

const { JSDOM } = createRequire(new URL('../web/app/package.json', import.meta.url))('jsdom')
const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true, url: 'http://localhost/' })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'getComputedStyle', 'requestAnimationFrame',
  'cancelAnimationFrame', 'MutationObserver', 'DOMParser', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent']) {
  Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true, writable: true })
}
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
dom.window.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 100, height: 40 })
dom.window.SVGElement.prototype.getComputedTextLength = () => 50
dom.window.Element.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 })
for (const [side, size] of [['clientWidth', 800], ['clientHeight', 600]]) Object.defineProperty(dom.window.Element.prototype, side, { configurable: true, get: () => size })
dom.window.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText: (text) => ({ width: String(text).length * 7 }) })

const { Slatebox, SlateOperations } = await import('slateboxjs')
const { followGone } = await import('../web/app/imports/api/client/noteGone.js')
const { exportForSave } = await import('../web/app/imports/api/client/saveSlateLite.js')

const note = (id, text, xPos, joined = []) => ({ options: { id, text, xPos, yPos: 40, width: 120, height: 60, backgroundColor: '#ffe08a' }, relationships: { associations: joined.map((childId) => ({ id: `${id}-${childId}`, parentId: id, childId, lineColor: '#333333', lineWidth: 2 })) } })
const wait = (ms = 60) => new Promise((resolve) => { setTimeout(resolve, ms) })

async function open(t) {
  const container = document.body.appendChild(document.createElement('div'))
  container.id = `canvas${Math.random().toString(36).slice(2)}`
  const slate = await new Slatebox.slate({ container: container.id, id: 's', viewPort: { allowDrag: true } }, {}).init()
  await slate.loadJSON(JSON.stringify({ options: { id: 's', name: 'Plan' }, nodes: [note('a', 'Alpha', 40, ['b']), note('b', 'Bravo', 240), note('c', 'Charlie', 440, ['a'])] }))
  await wait(700) // (the load's own first step of the history)
  const live = slate.v2.collab, sent = [], asked = []
  live.send = (packages) => { sent.push(...[packages].flat()) }
  live.getCollabUsers = () => [{ clientID: 7, userName: 'Ana' }]
  const gone = followGone({ slate, changed: (one) => asked.push(one) })
  t.after(() => { gone.stop(); slate.destroy?.(); container.remove() })
  return {
    slate, gone, sent, asked,
    text: (id) => slate.v2.nodes.one(id)?.options.text ?? null,
    field: () => slate.v2.element.querySelector('.sb-inline-editor'),
    saved: () => exportForSave(slate).nodes.map(({ options }) => options.id).sort().join(''),
    lines: () => exportForSave(slate).nodes.flatMap((one) => one.relationships?.associations ?? []).map((line) => `${line.parentId}>${line.childId}`).sort(),
    write(id, words) {
      slate.v2.nodes.one(id).editor.startInline()
      if (words) this.field().textContent = words
    },
    // as the room's own code draws what somebody else did (Collab.ts applyRemoteChanges)
    async room(pkg) {
      const before = live.beforeRemote()
      await live.handleRemotePackage({ clientID: 7, ...pkg })
      live.afterRemote(before)
      await wait()
    },
  }
}
const deleted = (id) => ({ type: 'onNodeDeleted', data: { id, isComment: false } })
const ways = {
  'a teammate': (page) => page.room(deleted('a')),
  'their Undo, a whole slate': async (page) => {
    const whole = JSON.parse(page.slate.v2.exportJSON())
    whole.nodes = whole.nodes.filter(({ options }) => options.id !== 'a')
    for (const one of whole.nodes) one.relationships.associations = one.relationships.associations.filter((line) => line.childId !== 'a')
    await page.room({ type: 'onSlateReplaced', data: { snapshot: JSON.stringify(whole) } })
  },
  'an agent\'s saved run': async (page) => {
    page.gone.by('Release helper')
    await SlateOperations.applySlateOperations(page.slate, { message: 'Tidied', operations: [{ kind: 'delete_nodes', target: { ids: ['a'] } }] }, { replay: true, send: false, as: 'others' }).applied
    page.gone.by(null)
    await wait()
  },
}

for (const [who, goes] of Object.entries(ways)) {
  test(`${who}: the field and the words stay, no save holds the note, and Keep mine is one step`, async (t) => {
    const page = await open(t)
    page.write('a', 'Ship on Monday')
    await goes(page)
    assert.equal(page.field()?.textContent, 'Ship on Monday')
    assert.equal(page.saved(), 'bc', 'for everyone else, and for a save, it is gone')
    assert.deepEqual(page.lines(), [], 'its lines too')
    assert.deepEqual(page.asked, [{ id: 'a', who: who.startsWith('an agent') ? 'Release helper' : 'Ana' }])
    page.field().textContent = 'Ship on Monday at noon'
    assert.equal(await page.gone.keep(), true)
    await wait()
    assert.equal(page.text('a'), 'Ship on Monday at noon')
    assert.equal(page.saved(), 'abc')
    assert.deepEqual(page.lines(), ['a>b', 'c>a'])
    assert.equal(page.slate.v2.nodes.one('a').options.backgroundColor, '#ffe08a')
    const add = page.sent.filter(({ type }) => type === 'onNodeAdded')
    assert.equal(add.length, 1, 'once')
    assert.deepEqual([add[0].data.id, [add[0].data.nodeOptions].flat()[0].text], ['a', 'Ship on Monday at noon'])
    assert.equal(page.sent.filter(({ type }) => type === 'addRelationship').length, 2)
    assert.equal(page.asked.at(-1), null)
    page.slate.v2.undo(); await wait(200)
    assert.equal(page.text('a'), null, 'one Undo takes it away again')
    assert.equal(page.saved(), 'bc')
    page.slate.v2.redo(); await wait(200)
    assert.equal(page.text('a'), 'Ship on Monday at noon')
  })

  test(`${who}: a field left as it opened goes with its note, and nothing is asked`, async (t) => {
    const page = await open(t)
    page.write('a')
    await goes(page)
    assert.deepEqual([page.field(), page.text('a'), page.asked.length], [null, null, 0])
  })
}

test('let go: the note goes, its words are handed back, and an Undo of one\'s own does not bring it', async (t) => {
  const page = await open(t)
  page.write('a', 'Ship on Monday')
  await ways['a teammate'](page)
  assert.equal(await page.gone.letGo(), 'Ship on Monday')
  assert.deepEqual([page.field(), page.text('a'), page.saved(), page.sent.length, page.asked.at(-1)], [null, null, 'bc', 0, null])
  page.slate.v2.undo(); await wait(200)
  assert.equal(page.text('a'), null)
})

test('closed with the words in it, by Enter or a press elsewhere, is Keep mine', async (t) => {
  const page = await open(t)
  page.write('a', 'Ship on Monday')
  await ways['a teammate'](page)
  page.field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await wait()
  assert.deepEqual([page.text('a'), page.saved(), page.field()], ['Ship on Monday', 'abc', null])
  assert.equal(page.sent.filter(({ type }) => type === 'onNodeAdded').length, 1)
  page.slate.v2.undo(); await wait(200)
  assert.equal(page.text('a'), null)
})

test('the page goes offline: the note is theirs again, and the field stays open on it with the words', async (t) => {
  const page = await open(t)
  page.write('a', 'Ship on Monday')
  await page.room(deleted('a'))
  await page.gone.keep({ goOn: true })
  await wait()
  assert.deepEqual([page.text('a'), page.field()?.textContent, page.saved(), page.asked.at(-1)], ['Ship on Monday', 'Ship on Monday', 'abc', null])
  assert.equal(page.sent.filter(({ type }) => type === 'onNodeAdded').length, 1)
  // (nothing more was typed: closing the field changes nothing, and nothing is sent twice)
  page.slate.v2.nodes.one('a').editor.cancelInline()
  await wait()
  assert.equal(page.sent.filter(({ type }) => type === 'onNodeAdded').length, 1)
})

test('whoever deleted it takes that back: the field goes on, and nobody is asked any more', async (t) => {
  const page = await open(t)
  page.write('a', 'Ship on Monday')
  await ways['a teammate'](page)
  await page.room({ type: 'onNodeAdded', data: { id: 'a', nodeOptions: [note('a', 'Alpha', 40).options] } })
  assert.equal(page.asked.at(-1), null)
  assert.equal(page.field()?.textContent, 'Ship on Monday')
  assert.equal(page.saved(), 'abc')
  assert.equal(page.slate.v2.nodes.allNodes.filter(({ id }) => id === 'a').length, 1)
})

test('another note that goes, and changes to other notes, are drawn as ever', async (t) => {
  const page = await open(t)
  page.write('a', 'Ship on Monday')
  await page.room(deleted('b'))
  await page.room({ type: 'onNodeTextChanged', data: { id: 'c', text: 'Charlie by Ana' } })
  assert.deepEqual([page.text('b'), page.text('c'), page.field()?.textContent, page.asked.length], [null, 'Charlie by Ana', 'Ship on Monday', 0])
  page.gone.stop()
  await page.room(deleted('a'))
  assert.equal(page.text('a'), null, 'stopped, it leaves the engine as it was')
})

test('the line says who, and its buttons leave the field its focus', () => {
  const line = readFileSync(new URL('../web/app/imports/ui/components/presence/NoteGone.jsx', import.meta.url), 'utf8')
  for (const said of ['deleted this note while you were writing.', 'Keep mine', 'Let it go', 'Your words are copied.', 'Someone']) assert.ok(line.includes(said), said)
  assert.match(line, /onMouseDown=\{\(event\) => event\.preventDefault\(\)\}/)
  assert.match(line, /reason !== 'clickaway'/)
})
