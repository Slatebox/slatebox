// What a person is offered to keep when they may not edit a slate any more: their own unsaved words, never what
// others wrote (web/app/imports/api/common/own-words.mjs).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { copyOfWords, followEdits, notesNamed, notesWritten, ownAt, ownOnly } from '../web/app/imports/api/common/own-words.mjs'
import { foldIntoBase, saveBaseOf } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { waitingAsText } from '../web/app/imports/api/common/offline-slates.mjs'

const note = (id, text, more = {}) => ({ options: { id, text, xPos: 1, ...more }, relationships: { associations: [] } })
const base = { options: { id: 's', name: 'Plan' }, nodes: [note('a', 'A'), note('b', 'B'), note('c', 'C')] }
const page = (nodes, options = {}) => ({ slate: { options: { ...base.options, ...options }, nodes }, saveBase: saveBaseOf(base), at: 0 })
const words = (entry) => Object.fromEntries(entry.slate.nodes.map((one) => [one.options.id, one.options.text]))

test('others\' notes, rewordings, moves and deletions are left out; the person\'s own stay', () => {
  const edits = followEdits()
  edits.mine({ type: 'onNodeAdded', data: { nodes: [note('mine', 'x')] } })
  edits.mine([{ type: 'onNodeTextChanged', data: { id: 'a', text: 'A by me' } }])
  edits.theirs({ type: 'onNodeAdded', data: { id: 'theirs' } })
  edits.theirs({ type: 'onNodeTextChanged', data: { id: 'b', text: 'B, secret since' } })
  edits.theirs({ type: 'onNodeDeleted', data: { id: 'c' } })
  edits.theirs({ type: 'onSlateNameChanged', data: { name: 'Renamed since' } })
  const own = ownOnly(page([note('a', 'A by me'), note('b', 'B, secret since'), note('mine', 'My note'), note('theirs', 'Their note')], { name: 'Renamed since' }), edits.state)
  assert.deepEqual(words(own), { a: 'A by me', b: 'B', mine: 'My note', c: 'C' })
  assert.equal(own.slate.options.name, 'Plan')
  assert.deepEqual(notesWritten(own).map((one) => one.options.id).sort(), ['a', 'mine'])
  const text = waitingAsText([own])
  assert.match(text, /My note/)
  assert.doesNotMatch(text, /secret|Their note|Renamed/)
  assert.doesNotMatch(JSON.stringify(copyOfWords([own], { id: 'new', shareId: 'share' })), /secret|Their note|Renamed/)
})

test('a note someone wrote over afterwards: the person keeps what they typed', () => {
  const edits = followEdits()
  edits.mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'A by me' } })
  edits.theirs({ type: 'onNodeTextChanged', data: { id: 'a', text: 'A, secret since' } })
  const own = ownOnly(page([note('a', 'A, secret since'), note('b', 'B'), note('c', 'C')]), edits.state)
  assert.equal(words(own).a, 'A by me')
})

test('someone else replaced the whole slate (an undo): only notes this person touched count as theirs', () => {
  const edits = followEdits()
  edits.mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'A by me' } })
  edits.theirs({ type: 'onSlateReplaced', data: { snapshot: '{}' } })
  const own = ownOnly(page([note('a', 'A by me'), note('b', 'B, secret since'), note('c', 'C'), note('new', 'secret too')]), edits.state)
  assert.deepEqual(words(own), { a: 'A by me', b: 'B', c: 'C' })
})

test('theirs as it was at one moment: nothing drawn or stored by others after it, and nothing a save on its way still stored', () => {
  const edits = followEdits(), saveBase = saveBaseOf(base)
  for (const [id, text] of [['a', 'A by me'], ['b', 'B by me, on its way'], ['mine', 'New by me, on its way'], ['mine2', 'New by me']]) edits.mine({ type: id.startsWith('mine') ? 'onNodeAdded' : 'onNodeTextChanged', data: { id, text } })
  edits.mine({ type: 'onNodeDeleted', data: { id: 'c' } })
  const at = { options: { ...base.options }, nodes: [note('a', 'A by me'), note('b', 'B by me, on its way'), note('mine', 'New by me, on its way'), note('mine2', 'New by me')] }
  const theirs = ownAt(at, saveBase, edits.state)
  // the save on its way is taken: b, one new note and the deletion; an agent's run is drawn, and folded into the base
  const later = saveBaseOf({ ...base, nodes: [note('a', 'A'), note('b', 'B by me, on its way'), note('mine', 'New by me, on its way')] })
  foldIntoBase(later, [note('a', 'Late: A'), note('late', 'Late: the price')])
  edits.mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'Late, not mine' } })
  const own = theirs(later)
  assert.deepEqual(notesWritten(own).map((one) => one.options.text), ['New by me', 'A by me'])
  assert.doesNotMatch(JSON.stringify([own.slate, [...own.saveBase.notes]]), /Late/)
  // and with none taken, all four are theirs still
  const all = ownAt(at, saveBaseOf(base), edits.state)(saveBaseOf(base))
  assert.deepEqual(notesWritten(all).map((one) => one.options.id).sort(), ['a', 'b', 'mine', 'mine2'])
})

test('the copy: a new private slate with the words, their places, and only the lines between them', () => {
  const edits = followEdits()
  const linked = { ...note('m1', 'One'), relationships: { associations: [{ parentId: 'm1', childId: 'm2' }, { parentId: 'm1', childId: 'b' }] } }
  edits.mine({ type: 'onNodeAdded', data: [{ id: 'm1' }, { id: 'm2' }] })
  const own = ownOnly(page([...base.nodes, linked, note('m2', 'Two'), note('m3', '  ')]), edits.state)
  const copy = copyOfWords([own], { id: 'new', shareId: 'share' })
  assert.deepEqual(copy.nodes.map((one) => one.options.id), ['m1', 'm2'])
  assert.deepEqual(copy.nodes[0].relationships.associations, [{ parentId: 'm1', childId: 'm2' }])
  assert.deepEqual(copy.options, { id: 'new', name: 'My changes to Plan', isPrivate: true, isPublic: false, isUnlisted: false })
  assert.equal(copy.shareId, 'share')
})

test('nothing of theirs: nothing to keep', () => {
  const edits = followEdits()
  edits.theirs({ type: 'onNodeTextChanged', data: { id: 'b', text: 'since' } })
  assert.deepEqual(notesWritten(ownOnly(page([note('a', 'A'), note('b', 'since'), note('c', 'C')]), edits.state)), [])
})

test('the notes a change names', () => {
  assert.deepEqual([...notesNamed({ nodeOptions: [{ id: 'a' }], nodeIds: ['b'], nodes: [{ options: { id: 'c' } }], nodeId: 'd', x: 1 })].sort(), ['a', 'b', 'c', 'd'])
})

test('a note this person only moved, which others reworded: the save base\'s words, before and after', () => {
  for (const order of [['mine', 'theirs'], ['theirs', 'mine']]) {
    const edits = followEdits()
    const did = { mine: { type: 'onNodesMove', data: { nodes: [{ id: 'a' }] } }, theirs: { type: 'onNodeTextChanged', data: { id: 'a', text: 'A, secret since' } } }
    for (const who of order) edits[who](did[who])
    const own = ownOnly(page([note('a', 'A, secret since', { xPos: 9 }), note('b', 'B'), note('c', 'C')]), edits.state)
    assert.equal(words(own).a, 'A', order.join())
    assert.equal(own.slate.nodes[0].options.xPos, 9, 'the move is theirs')
    assert.deepEqual(notesWritten(own), [])
  }
})

test('after someone replaced the whole slate, every note of this person\'s counts as reworded', () => {
  const edits = followEdits()
  edits.mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'A by me' } })
  edits.mine({ type: 'onNodesMove', data: { nodes: [{ id: 'b' }] } })
  edits.mine({ type: 'onNodeAdded', data: { nodeOptions: { id: 'mine', text: 'My note' } } })
  edits.theirs({ type: 'onSlateReplaced', data: { snapshot: '{}' } })
  const now = page([note('a', 'secret a'), note('b', 'secret b'), note('c', 'C'), note('mine', 'secret mine')])
  assert.deepEqual(words(ownOnly(now, edits.state)), { a: 'A by me', b: 'B', c: 'C', mine: 'My note' })
  // what they type from here on is theirs
  edits.mine({ type: 'onNodeTextChanged', data: { id: 'b', text: 'B by me' } })
  assert.equal(words(ownOnly(page([note('b', 'B by me')]), edits.state)).b, 'B by me')
})

test('others\' words on a line, a link or a category of this person\'s note are left out too', () => {
  const edits = followEdits()
  edits.mine({ type: 'onNodeAdded', data: { nodeOptions: [{ id: 'm1', text: 'One' }, { id: 'm2', text: 'Two' }] } })
  edits.mine({ type: 'onLinePropertiesChanged', data: [{ id: 'm1', prop: 'label', val: 'my label', associationId: 'x' }] })
  edits.theirs({ type: 'onLinePropertiesChanged', data: [{ id: 'm2', prop: 'label', val: 'secret label', associationId: 'y' }] })
  edits.theirs({ type: 'onNodeLinkAdded', data: { id: 'm1', link: { data: 'secret link' } } })
  const m1 = { ...note('m1', 'One', { link: { data: 'secret link' }, backgroundColor: '#fff' }), relationships: { associations: [{ parentId: 'm1', childId: 'm2', id: 'x', label: 'my label' }, { parentId: 'm2', childId: 'm1', id: 'y', label: 'secret label' }] } }
  const copy = copyOfWords([ownOnly(page([...base.nodes, m1, note('m2', 'Two')]), edits.state)], { id: 'n', shareId: 's' })
  assert.doesNotMatch(JSON.stringify(copy), /secret/)
  assert.match(JSON.stringify(copy), /my label/)
  assert.equal(copy.nodes[0].options.backgroundColor, '#fff')
})

test('a slate whose notes cannot be named one by one: words others wrote are left out of it too', () => {
  const edits = followEdits()
  edits.mine({ type: 'onNodesMove', data: { nodes: [{ id: 'a' }] } })
  edits.theirs({ type: 'onNodeTextChanged', data: { id: 'a', text: 'secret' } })
  const own = ownOnly(page([note('a', 'secret'), note('b', 'B'), note('b', 'secret twice')]), edits.state)
  // (and the slate is whole: the other notes are as the server had them, c too, which this person did not delete)
  assert.deepEqual(own.slate.nodes.map((one) => one.options.text), ['A', 'B', 'C'])
  assert.deepEqual(notesWritten(own), [])
})

// Two people write in one note at once. Whoever is offered their own words, and takes them, has them: on the slate, on every open page, for whoever
// opens the slate next, and after a reload.
process.env.SLATEBOX_KEY_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64')
const step = (wait, who, what, more = {}) => ({ wait, who, do: what, ...more })
const offered = (out) => out.told.some(({ user, what, words }) => user === 'ben' && what === 'replaced' && words.includes('his'))

for (const [name, start] of [['two people', ['ben', 'ana']], ['two people and a third page that saves', ['ben', 'ana', 'cy']]]) for (const reload of [false, true]) {
  test(`${name} write in one note: words a person takes back stay${reload ? ', also after a reload' : ''}`, async () => {
    const { play } = await import('./undone-rounds-world.mjs')
    // (whose words the room shows first is a matter of the pages' numbers: played until it was hers, three times)
    let asked = 0
    for (let seed = 1; seed <= 40 && asked < 3; seed += 1) {
      const steps = [step(1, 'ana', 'slow line', { n: 250 }), step(1, 'ben', 'slow line', { n: 60 }), step(9000, 'ben', 'writes', { id: 'b', to: 'his' }), step(150, 'ana', 'writes', { id: 'b', to: 'hers' }),
        ...(start[2] ? [step(2000, 'cy', 'moves', { id: 'a', to: 9000 })] : []), step(12000, 'ben', 'takes it'), ...(reload ? [step(9000, 'ben', 'closes'), step(3000, 'ben', 'open')] : []), step(9000, 'ben', 'look')]
      const out = await play({ seed, start, steps }, { diary: true }) // eslint-disable-line no-await-in-loop
      if (!offered(out)) continue // eslint-disable-line no-continue
      asked += 1
      assert.deepEqual(Object.fromEntries(Object.entries(out.ends).map(([where, all]) => [where, all['b text']])), Object.fromEntries(Object.keys(out.ends).map((where) => [where, 'his'])), `seed ${seed}`)
    }
    assert.equal(asked, 3)
  })
}

// She writes before the server has answered his save, on a slow line to the room: her words come later than that answer, and he answers the
// question at once, before his page has saved anything more.
for (const press of [100, 300]) test(`words a person takes back at once stay (${press} ms after the other's came)`, async () => {
  const { play } = await import('./undone-rounds-world.mjs')
  let asked = 0
  for (let seed = 1; seed <= 40 && asked < 3; seed += 1) {
    const steps = [step(1, 'ana', 'slow line', { n: 300 }), step(1, 'ana', 'slow room', { n: 4000 }), step(1, 'ben', 'slow line', { n: 150 }), step(1, 'ben', 'slow room', { n: 5 }), step(9000, 'ben', 'writes', { id: 'b', to: 'his' }), step(100, 'ana', 'writes', { id: 'b', to: 'hers' }),
      step(4000 + press, 'ben', 'takes it'), step(2000, 'ana', 'closes'), step(9000, 'ben', 'look')]
    const out = await play({ seed, start: ['ben', 'ana'], steps }, { diary: true }) // eslint-disable-line no-await-in-loop
    // (asked for his own words, and in time for the press)
    if (!offered(out) || !out.told.find(({ user, what }) => user === 'ben' && what === 'replaced').more.mine || out.ends.ben['b text'] !== 'his') continue // eslint-disable-line no-continue
    asked += 1
    assert.deepEqual(Object.fromEntries(Object.entries(out.ends).map(([where, all]) => [where, all['b text']])), Object.fromEntries(Object.keys(out.ends).map((where) => [where, 'his'])), `seed ${seed}`)
  }
  assert.equal(asked, 3)
})
