// The page's half of a comment bubble: one press, a tap or Enter opens it (bubble-press.mjs), a drag does not; a bubble
// someone started is drawn as somebody else's step (drawBubble.mjs); the dock and the server share one look.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/comment-bubble-page.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { watchBubbles } from '../web/app/imports/ui/common/bubble-press.mjs'
import { bubblesGone, drawBubble, dropStrayBubbles } from '../web/app/imports/api/client/drawBubble.mjs'
import { addBubblePlan, bubbleOfPlan, bubbleOptions, mayStartComments, removeBubblePlan, startedIn } from '../web/app/imports/api/common/comment-bubble.mjs'
import { changedSince } from '../web/app/imports/api/common/offline-slates.mjs'
import { saveBaseOf } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { appliesToCanvas } from '../web/app/imports/api/common/slate-operation-runs.mjs'
import { commentOptions, tryNames } from '../web/app/imports/ui/components/comment-calls.mjs'

const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const app = (path) => readFileSync(new URL(`../web/app/imports/${path}`, import.meta.url), 'utf8')
const settle = () => new Promise((done) => { setTimeout(done, 90) })

function page({ may = true, selected = null } = {}) {
  const { window } = new JSDOM('<body><div id="c"><svg><g data-node-id="b1" tabindex="0"><path id="mark"/></g><g data-node-id="n1"><path id="plain"/></g></svg></div><input id="box"></body>')
  const doc = window.document
  const world = { opened: [], may, selected, engineKeys: 0, doc, window }
  const bubble = { id: 'b1' }
  world.stop = watchBubbles(doc.getElementById('c'), { bubbleOf: (id) => (id === 'b1' ? bubble : null), may: () => world.may, selected: () => (world.selected ? bubble : null), open: (one) => world.opened.push(one.id) })
  doc.addEventListener('keydown', () => { world.engineKeys += 1 })
  const send = (type, id, { x = 10, y = 10, pointerId = 1, ...more } = {}) => {
    const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, ...more })
    Object.defineProperties(event, { pointerId: { value: pointerId }, isPrimary: { value: more.isPrimary ?? true }, pointerType: { value: more.pointerType ?? 'mouse' } })
    doc.getElementById(id).dispatchEvent(event)
  }
  world.press = async (id, { to = {}, ...more } = {}) => { send('pointerdown', id, more); if (to.x) send('pointermove', id, { ...more, ...to }); send('pointerup', id, { ...more, ...to }); await settle() }
  world.send = send
  world.key = (id, key, more = {}) => { const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }); (id ? doc.getElementById(id) ?? doc.querySelector(id) : doc.body).dispatchEvent(event); return event }
  return world
}

test('one press or a tap on a bubble opens it; a drag, another button, a held key or another note does not', async () => {
  const world = page()
  await world.press('mark')
  await world.press('mark', { pointerType: 'touch', x: 10, to: { x: 13 } })
  assert.deepEqual(world.opened, ['b1', 'b1'])
  await world.press('mark', { to: { x: 40 } })
  await world.press('mark', { button: 2 })
  await world.press('mark', { shiftKey: true })
  await world.press('plain')
  world.send('pointerdown', 'mark'); world.send('pointerdown', 'mark', { pointerId: 2, isPrimary: false }); world.send('pointerup', 'mark', { pointerId: 2 }); await settle()
  assert.deepEqual(world.opened, ['b1', 'b1'])
  world.stop()
  await world.press('mark')
  assert.equal(world.opened.length, 2)
})

test('Enter opens the bubble that has the focus, or the one selected; typing elsewhere is left alone', () => {
  const world = page()
  assert.equal(world.key('[data-node-id=b1]', 'Enter').defaultPrevented, true)
  assert.deepEqual([world.opened.length, world.engineKeys], [1, 0], 'the engine does not open its text editor')
  world.key(null, 'Enter')
  assert.equal(world.opened.length, 1, 'nothing is selected')
  world.selected = true
  world.key(null, 'Enter')
  assert.equal(world.opened.length, 2)
  world.key('box', 'Enter')
  world.key(null, 'Enter', { shiftKey: true })
  assert.deepEqual([world.opened.length, world.engineKeys], [2, 3])
})

test('where the comments are kept from someone, nothing opens and nothing hints', async () => {
  const world = page({ may: false, selected: true })
  await world.press('mark')
  world.key('[data-node-id=b1]', 'Enter')
  world.send('pointerover', 'mark')
  const el = world.doc.querySelector('[data-node-id=b1]')
  assert.deepEqual([world.opened, el.style.cursor, el.hasAttribute('aria-label')], [[], '', false])
  world.may = true
  world.send('pointerover', 'mark')
  assert.deepEqual([el.style.cursor, el.getAttribute('aria-label')], ['pointer', 'Open comments'])
})

test('a bubble someone started is drawn once, as someone else\'s step', async () => {
  const note = { options: { ...bubbleOptions({ id: 'b9', x: 5, y: 6 }), startedBy: 'x' } }
  const plan = addBubblePlan(note)
  assert.deepEqual(bubbleOfPlan(JSON.parse(JSON.stringify(plan))), note.options)
  assert.equal(bubbleOfPlan(removeBubblePlan('b9')), null)
  assert.equal(appliesToCanvas({ _id: 'r', plan }), true)
  const drawn = []
  let others = 0
  const allNodes = []
  const slate = { v2: { nodes: { allNodes }, async othersChange(change) { others += 1; await change() } }, collab: { invoke: (list) => { drawn.push(...list); allNodes.push({ options: list[0].data.nodeOptions }) } } }
  await drawBubble(slate, note.options)
  await drawBubble(slate, note.options)
  assert.deepEqual(drawn, [{ type: 'onNodeAdded', data: { nodeOptions: note.options } }])
  assert.equal(others, 1)
})

// The live room may keep a whole slate from when a bubble was there (someone's Undo), and hands it to every page that joins.
function joined({ room, stored }) {
  const of = (ids) => ids.map((id) => ({ options: id.startsWith('b') ? { ...bubbleOptions({ id }), ...(id !== 'bown' && { startedBy: 'x' }) } : { id, text: id } }))
  const world = { told: [], others: 0, notes: of(room) }
  const entry = { pkg: { data: { snapshot: JSON.stringify({ nodes: of(room) }) } } }
  const collab = {
    synced: true,
    newestReplacement: () => entry,
    writeToRoom: (pkg, key) => { world.told.push([pkg.type, pkg.data.id, key]) },
    invoke: (list) => { for (const { type, data } of [list].flat()) world.notes = type === 'onNodeDeleted' ? world.notes.filter((one) => one.options.id !== data.id) : [...world.notes, { options: data.nodeOptions }] },
  }
  world.slate = { collab, v2: { get nodes() { return { allNodes: world.notes } }, async othersChange(change) { world.others += 1; await change() } }, saveBase: saveBaseOf({ nodes: of(stored) }) }
  world.exported = () => ({ nodes: structuredClone(world.notes) })
  world.ids = () => world.notes.map((one) => one.options.id)
  world.unsaved = () => changedSince(world.slate.saveBase, world.exported())
  world.of = of
  return world
}

test('a bubble the server took away does not come back from the live room: not on the page, not in its next save, and the room is told', async () => {
  const world = joined({ room: ['n1', 'bown', 'b1', 'b2'], stored: ['n1', 'bown', 'b2'] })
  assert.deepEqual(startedIn(JSON.stringify(world.exported())), ['b1', 'b2'])
  assert.equal(world.unsaved(), true)
  let asked = 0
  const { settled } = await dropStrayBubbles(world.slate, async () => { asked += 1; return { slateBase: { nodes: world.of(['n1', 'bown', 'b2']) } } }, () => world.notes)
  assert.deepEqual([world.ids(), world.unsaved(), world.others], [['n1', 'bown', 'b2'], false, 1], 'before the server has answered')
  await settled
  assert.deepEqual([asked, world.told], [1, [['onNodeDeleted', 'b1', 'gone:b1']]])
})

test('a bubble the server has after all is drawn again; without an answer the room is told nothing; with nothing astray nobody is asked', async () => {
  const late = joined({ room: ['n1', 'b1'], stored: ['n1'] })
  await (await dropStrayBubbles(late.slate, async () => ({ slateBase: { nodes: late.of(['n1', 'b1']) } }), () => late.notes)).settled
  assert.deepEqual([late.ids(), late.unsaved(), late.told], [['n1', 'b1'], false, []])
  const cut = joined({ room: ['n1', 'b1'], stored: ['n1'] })
  await (await dropStrayBubbles(cut.slate, async () => { throw new Error('no connection') }, () => cut.notes)).settled
  assert.deepEqual([cut.ids(), cut.told], [['n1'], []])
  const fine = joined({ room: ['n1', 'bown', 'b1'], stored: ['n1', 'b1'] })
  await (await dropStrayBubbles(fine.slate, () => assert.fail('asked'), () => fine.notes)).settled
  assert.deepEqual([fine.ids(), fine.told], [['n1', 'bown', 'b1'], []], 'a bubble an editor added is theirs')
})

test('an open page that draws the removal tells a room that still has the bubble', () => {
  const world = joined({ room: ['n1', 'b1', 'b2'], stored: ['n1', 'b1', 'b2'] })
  bubblesGone(world.slate, ['n1', 'b1', 'b9'])
  assert.deepEqual(world.told, [['onNodeDeleted', 'b1', 'gone:b1']])
  world.slate.collab.synced = false
  bubblesGone(world.slate, ['b2'])
  assert.equal(world.told.length, 1)
  assert.match(app('api/client/offlineCanvas.js'), /drawn: \(\) => dropStrayBubbles\(slate, reopen,/)
  assert.match(app('api/client/offlineCanvas.js'), /export const tookAway = [\s\S]{0,900}\n {2}bubblesGone\(slate, ids\)\n\}/)
})

test('one look for the dock\'s bubble and the server\'s, and "Comment" for any account', () => {
  const dock = app('ui/components/node/addNote.js')
  assert.match(dock, /nodeOpts = bubbleOptions\(/)
  assert.doesNotMatch(dock, /B76C0D|Bangers/)
  const look = bubbleOptions({ id: 'b', x: 1, y: 2 })
  assert.deepEqual([look.isComment, look.backgroundColor, look.text, look.fontFamily, look.fontSize, look.borderStyle, look.borderColor], [true, '#B76C0D', '?', 'Bangers', 20, '-', '#000'])
  assert.deepEqual([bubbleOptions({ x: Infinity }).xPos, bubbleOptions({ y: 'x' }).yPos], [0, 0])
  assert.deepEqual([{ _id: 'a' }, { _id: 'a', orgId: 'A' }, { _id: 'g', isAnonymous: true }, null].map(mayStartComments), [true, true, false, false])
  for (const path of ['ui/components/node/QuickNodeActions.jsx', 'ui/pages/Canvas.jsx']) {
    assert.match(app(path), /mayStartComments\(Meteor\.user\(\)\)/)
    assert.doesNotMatch(app(path), /if \(Meteor\.user\(\)\?\.orgId\) \{\n\s+customActions|canComment=\{Boolean\(Meteor\.user\(\)\?\.orgId\)\}/)
  }
})

test('a try keeps its name while its words stay the same, and goes beside the link\'s key', () => {
  let n = 0
  const name = tryNames(() => `t${n += 1}`)
  assert.deepEqual([name('a'), name('a'), name('b'), name('b')], ['t1', 't1', 't2', 't2'])
  assert.deepEqual(commentOptions('comments.start', 'k', 't1'), [{ projectKey: 'k', idempotencyKey: 't1' }])
  // how a presentation sounds is asked by the same link; nothing else is
  assert.deepEqual(['presentations.setSound', 'presentations.getSound', 'presentations.setLift', 'slates.updateSettings'].map((id) => commentOptions(id, 'k').length), [1, 1, 0, 0])
  assert.deepEqual([commentOptions('comments.add', null), commentOptions('comments.add', 'k'), commentOptions('comments.start', null, 't')], [[], [{ projectKey: 'k' }], [{ idempotencyKey: 't' }]])
})
