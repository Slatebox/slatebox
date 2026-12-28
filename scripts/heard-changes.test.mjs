// Whose the changes are that a page's save holds (web/app/imports/api/common/heard-changes.mjs).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Invoker } from 'slateboxjs'
import { followHeard, heardOn, ownPatch, validHeard } from '../web/app/imports/api/common/heard-changes.mjs'
import { applySavePatch, saveBaseOf, savePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { behindOf, patchOnto, restoredMarker } from '../web/app/server/common/older-page-saves.mjs'

const note = (id, more = {}) => ({ options: { id, text: id, xPos: 0, width: 100, ...more }, relationships: { associations: [] } })
const base = { options: { id: 's', name: 'Plan' }, nodes: ['a', 'b', 'c', 'd'].map((id) => note(id)) }
const patchTo = (nodes, options = {}) => savePatch(saveBaseOf(base), { options: { ...base.options, ...options }, nodes })
const types = (id) => ({ type: 'onNodeTextChanged', data: { id, text: 'x' } })
const moves = (...ids) => ({ type: 'onNodesMove', data: { nodes: ids.map((id) => ({ id, x: 1, y: 1 })) } })
const kept = (patch, heard) => {
  assert.ok(validHeard(heard, patch), JSON.stringify(heard))
  const own = ownPatch(patch, heard)
  return { changed: own.changed.map((one) => [one.id, ...one.paths.map((path) => path.slice(8))]), added: own.added.map((one) => one.options.id), removed: own.removed, order: Boolean(own.order), options: own.options }
}
const [a, b, c, d] = base.nodes

test('a page that heard nothing says nothing, whatever its person did', () => {
  const page = followHeard()
  page.mine([types('a'), { type: 'onNodeDeleted', data: { id: 'b' } }, { type: 'onSlateNameChanged', data: { name: 'x' } }])
  assert.equal(page.heard(patchTo([note('a', { text: 'x' }), c, d, note('new')], { name: 'x' })), null)
  // ... and one that heard only what it saved since, or what its patch does not have
  page.theirs(types('c'))
  assert.equal(page.heard(patchTo([note('a', { text: 'x' }), b, c, d])), null)
  page.saved(page.now())
  assert.equal(page.heard(patchTo([a, b, note('c', { text: 'x' }), d])), null)
})

test('others\' notes, words, moves, deletions, order and settings are told from the person\'s own', () => {
  const page = followHeard()
  page.theirs([types('a'), types('b'), moves('c'), { type: 'onNodeAdded', data: { nodeOptions: [{ id: 'theirs' }] } }, { type: 'onNodeDeleted', data: { id: 'd' } }, { type: 'onNodeToBack', data: { id: 'c', order: ['c', 'a', 'b'] } }, { type: 'onSlateNameChanged', data: { name: 'x' } }])
  page.mine([moves('b'), types('c'), { type: 'onNodeAdded', data: { nodeOptions: [{ id: 'mine' }] } }])
  page.theirs(moves('mine'))
  const patch = patchTo([note('c', { text: 'x', xPos: 1 }), note('a', { text: 'x', width: 130 }), note('b', { text: 'x', xPos: 1 }), note('theirs'), note('mine')], { name: 'x' })
  assert.deepEqual([patch.changed.length, patch.added.length, patch.removed, Boolean(patch.order)], [3, 2, ['d'], true])
  assert.deepEqual(kept(patch, page.heard(patch)), { changed: [['c', 'text'], ['b', 'xPos']], added: ['mine'], removed: [], order: false, options: {} })
})

test('what this person changed is theirs whoever changed it last, and a save that was answered ends what came before it', () => {
  const page = followHeard()
  page.theirs(types('a'))
  page.mine([types('a'), types('b')])
  page.theirs([types('b'), { type: 'onNodeDeleted', data: { id: 'c' } }])
  const patch = patchTo([note('a', { text: 'x' }), note('b', { text: 'x' }), d])
  assert.deepEqual(page.heard(patch), { notes: ['c'], paths: [] })
  // sent now; b is typed again before the answer comes, c is put back by its maker after it
  const sent = page.now()
  page.mine(types('b'))
  page.saved(sent)
  assert.equal(page.heard(patchTo([a, note('b', { text: 'y' }), c, d])), null)
  page.theirs(types('a'))
  assert.deepEqual(page.heard(patchTo([note('a', { text: 'x' }), note('b', { text: 'y' }), c, d])), { notes: ['a'], paths: [] })
})

const replaced = (did) => ({ type: 'onSlateReplaced', data: { action: 'undo', snapshot: JSON.stringify(base), ...(did && { did: { added: [], removed: [], changed: [], options: [], ...did } }) } })
const did = (id, ...keys) => ({ changed: [{ id, keys, lines: [] }] })

test('a change claims what it sets and no more: a recolor on a page from before a restore brings no older words along', () => {
  // A teammate typed on a (it grew), moved it, gave it other letters and drew a line from it, all before the version was put back.
  const theirs = [types('a'), moves('a'), { type: 'onNodeTextChanged', data: { id: 'a', fontColor: 'gray' } }, { type: 'addRelationship', data: { id: 'l', parentId: 'a', childId: 'b' } }]
  const older = { text: 'x', height: 90, xPos: 1, fontColor: 'gray', foregroundColor: 'gray' }
  for (const [type, data, set, more = {}] of [
    ['onNodeColorChanged', { color: 'red' }, { backgroundColor: 'red' }], ['onNodeColorChanged', { opacity: 0.5 }, { opacity: 0.5 }],
    ['onNodeBorderPropertiesChanged', { prop: 'borderWidth', val: 4 }, { borderWidth: 4 }], ['onNodeEffectChanged', { filter: { apply: 'vect', id: 'glow' } }, { filters: { vect: 'glow' } }],
    ['onNodeShapeChanged', { shape: 'ellipse' }, { shape: 'ellipse', vectorPath: 'ellipse', shapeHint: 'ellipse' }], ['onNodeImageChanged', { img: 'u' }, { image: 'u' }],
    ['onNodeLinkAdded', { link: { data: 'u' } }, { link: { data: 'u' } }], ['onNodeLocked', {}, { isLocked: true, allowDrag: false }], ['onNodeTypeChanged', { fontStyle: 'italic' }, { fontStyle: 'italic' }],
    ['onNodeOptionsChanged', { options: { isCategory: true } }, { isCategory: true }], ['onNodePaintChanged', { elevation: 2 }, { elevation: 2 }], ['onNodeRotated', { rotate: 30 }, { rotate: 30 }, { xPos: 1, height: 90 }],
    // (nothing said of what it set: it may be anything)
    ['onNodeSomethingNew', {}, { new: 1 }, { ...older, lines: true }], ['onNodeColorChanged', {}, { backgroundColor: 'red' }, { ...older, lines: true }],
  ]) {
    const page = followHeard()
    page.theirs(theirs)
    page.mine({ type, data: { id: 'a', ...data } })
    const { lines, ...along } = more
    const patch = patchTo([{ ...note('a', { ...older, ...set }), relationships: { associations: [{ id: 'l' }] } }, b, c, d])
    const own = ownPatch(patch, page.heard(patch) ?? { notes: [], paths: [] })
    assert.deepEqual(new Set(own.changed[0].paths), new Set([...Object.keys({ ...set, ...along }).map((key) => `options.${key}`), ...(lines ? ['relationships'] : [])]), type)
  }
  // What a change set on the way is its person's too, where nobody set that itself: the height of the words, letters that stay readable.
  const page = followHeard()
  page.mine([types('a'), { type: 'onNodeColorChanged', data: { id: 'b', color: 'black' } }])
  page.theirs([types('a'), { type: 'onNodeColorChanged', data: { id: 'b', color: 'navy' } }, { type: 'onNodeResized', data: { id: 'c' } }])
  page.mine(types('c'))
  const patch = patchTo([note('a', { text: 'x', height: 90 }), note('b', { backgroundColor: 'navy', fontColor: 'white' }), note('c', { text: 'x', height: 90 }), d])
  assert.deepEqual(page.heard(patch), { notes: [], paths: [{ id: 'c', paths: ['options.height'] }] })
})

test('every change the engine draws is known here by what it sets', () => {
  const page = (type, own) => { const one = followHeard(); one.mine(own); one.theirs({ type, data: { id: 'a', parentId: 'a', childId: 'b', options: { isCategory: true }, isCategory: true } }); return one }
  const kinds = Object.getOwnPropertyNames(Invoker.prototype).filter((name) => /^on|^(add|remove)Relationship$/.test(name))
  assert.ok(kinds.length > 40 && kinds.includes('onNodeColorChanged'))
  // (a note that comes or goes and a whole slate are everything; the others change no slate)
  const others = new Set(['onNodeAdded', 'onNodeDeleted', 'onSlateReplaced', 'onZoom', 'onCanvasMove', 'onFollowMeChanged', 'onSlateFollowMeChanged', 'onSlateHuddleChanged'])
  for (const type of kinds.filter((name) => !others.has(name))) {
    const patch = patchTo([note('a', { nobodySetThis: 1 }), b, c, d], { norThis: 1 })
    assert.equal(page(type, [types('a'), { type: 'onSlateNameChanged', data: {} }]).heard(patch), null, type)
  }
})

test('two people\'s changes that cross are each their own person\'s, on both pages; settings go one by one', () => {
  const name = { type: 'onSlateNameChanged', data: { name: 'x' } }
  const color = { type: 'onSlateBackgroundColorChanged', data: { color: 'red' } }
  const both = patchTo([a, b, c, d], { name: 'x', containerStyle: { backgroundColor: 'red' } })
  for (const [mine, theirs, left] of [[name, color, { name: 'x' }], [color, name, { containerStyle: { backgroundColor: 'red' } }]]) for (const first of [true, false]) {
    const page = followHeard()
    if (first) page.mine(mine)
    page.theirs(theirs)
    if (!first) page.mine(mine)
    assert.deepEqual(kept(both, page.heard(both)).options, left)
  }
  const front = (id) => ({ type: 'onNodeToFront', data: { id } })
  const page = followHeard()
  page.mine([front('a'), { type: 'onNodeDeleted', data: { id: 'b' } }])
  page.theirs([front('c'), types('b'), moves('b')])
  assert.equal(page.heard(patchTo([d, a, c])), null)
})

test('what this page stored on a version it does not have is no older than that version, until the next one is put back', () => {
  const page = followHeard()
  page.mine([{ type: 'onNodeColorChanged', data: { id: 'a', color: 'red' } }, moves('b'), { type: 'onSlateNameChanged', data: {} }, { type: 'onNodeToFront', data: { id: 'a' } }])
  const sent = page.now()
  page.mine(types('d'))
  page.saved(sent, 1000)
  // The teammate's change of the same, made in the same moment, comes after the answer; so does another, of what this page never stored.
  page.theirs([{ type: 'onNodeColorChanged', data: { id: 'a', color: 'blue' } }, types('a'), { type: 'onNodeDeleted', data: { id: 'b' } }, { type: 'onNodeDeleted', data: { id: 'c' } }, { type: 'onSlateNameChanged', data: {} }, { type: 'onSlateShowGridChanged', data: {} }])
  const patch = patchTo([note('a', { backgroundColor: 'blue', text: 'x' }), d], { name: 'x', viewPort: { showGrid: true } })
  const heard = page.heard(patch)
  assert.ok(validHeard(heard, patch))
  const not = { changed: [], added: [], removed: [], order: false, options: {} }
  assert.deepEqual(kept(patch, heardOn(heard, 1000)), { ...not, changed: [['a', 'backgroundColor']], removed: ['b'], options: { name: 'x' } })
  assert.deepEqual(kept(patch, heardOn(heard, 2000)), not)
  // A save on the next version: only what it said there.
  page.saved(sent, 2000)
  assert.deepEqual(kept(patch, heardOn(page.heard(patch), 2000)), not)
  page.mine(moves('a'))
  page.saved(page.now())
  assert.equal(page.heard(patch), null, 'answered: nothing of a teammate\'s is left to say')
})

test('someone\'s whole slate may have changed any note but those this person changed and has not saved; the person\'s own is not someone else\'s', () => {
  const patch = patchTo([note('a', { text: 'x', width: 130 }), note('b', { text: 'x' }), note('c', { text: 'x' }), note('back')], { name: 'x', collabBaseline: { t: 1 } })
  const all = { changed: [['a', 'text', 'width'], ['b', 'text'], ['c', 'text']], added: ['back'], removed: ['d'], order: false, options: { name: 'x', collabBaseline: { t: 1 } } }
  for (const [pkg, who, left] of [
    [replaced(), 'theirs', { ...all, changed: [['a', 'text', 'width'], ['b', 'text']], added: [], removed: [], options: {} }],
    // (what it says it changed on top of this person's own is theirs all the same: the room draws it over that undo)
    [replaced({ changed: [{ id: 'a', keys: ['text', 'width'], lines: [] }, { id: 'b', keys: ['text'], lines: [] }, { id: 'c', keys: ['text'], lines: [] }], options: ['name'] }), 'theirs', { ...all, changed: [['a', 'text'], ['b', 'text']], added: [], removed: [], options: {} }],
    [replaced(), 'mine', all], [replaced(did('c', 'text')), 'mine', all],
  ]) {
    const page = followHeard()
    page.mine(types('a'))
    page[who](pkg)
    page.mine(types('b'))
    assert.deepEqual(kept(patch, page.heard(patch) ?? { notes: [], paths: [] }), left, JSON.stringify([who, pkg.data.did]))
  }
})

test('an own undo, redo or style is this person\'s for exactly what it changed', () => {
  // A teammate typed on a and b, sized a, moved c, named the slate and brought a note; this person's step came after.
  const heard = [types('a'), { type: 'onNodeResized', data: { id: 'a' } }, types('b'), moves('c'), { type: 'onNodeAdded', data: { id: 'theirs' } }, { type: 'onNodeDeleted', data: { id: 'd' } }, { type: 'onSlateNameChanged', data: {} }]
  const patch = patchTo([note('a', { text: 'x', width: 130 }), note('b', { text: 'x' }), note('c', { xPos: 1, color: 'red' }), note('theirs')], { name: 'x' })
  const nothing = { changed: [], added: [], removed: [], order: false, options: {} }
  for (const [own, left] of [
    [{}, nothing],
    [did('a', 'text', 'textLines'), { ...nothing, changed: [['a', 'text']] }],
    [did('a', 'width', 'height'), { ...nothing, changed: [['a', 'width']] }],
    [did('c', 'color'), { ...nothing, changed: [['c', 'color']] }],
    [{ removed: ['d'] }, { ...nothing, removed: ['d'] }],
    [{ added: ['theirs'] }, { ...nothing, added: ['theirs'] }],
    [{ options: ['name'] }, { ...nothing, options: { name: 'x' } }],
  ]) {
    const page = followHeard()
    page.theirs(heard)
    page.mine(replaced(own))
    assert.deepEqual(kept(patch, page.heard(patch)), left, JSON.stringify(own))
  }
  // Lines and the order by their own names.
  const page = followHeard()
  page.theirs([types('a'), { type: 'onNodeToBack', data: { id: 'c', order: ['c', 'a', 'b', 'd'] } }])
  page.mine(replaced({ changed: [{ id: 'a', keys: [], lines: ['l'] }], order: 1 }))
  const lines = patchTo([c, { ...note('a', { text: 'x' }), relationships: { associations: [{ id: 'l' }] } }, b, d])
  assert.deepEqual(ownPatch(lines, page.heard(lines)).changed.map((one) => one.paths), [['relationships']])
  assert.equal(page.heard(lines).order, undefined)
  // The slate rebuilt to take in the room is nobody's undo, and what a peer sends may be anything.
  const other = followHeard()
  other.theirs(types('a'))
  for (const wrong of [undefined, 5, 'x', { added: 7, removed: {}, changed: [{ id: 'zz' }], options: null }]) for (const who of ['mine', 'theirs']) other[who]({ type: 'onSlateReplaced', data: { action: 'superseded', did: wrong } })
  other.theirs({ type: 'onSlateReplaced' })
  assert.ok(other.heard(patch).notes.includes('a'))
})

test('deleted, saved, undone: the note is this person\'s to bring back; so is one deleted and brought back between two saves', () => {
  const page = followHeard()
  page.theirs([types('b'), { type: 'onNodeDeleted', data: { id: 'c' } }])
  page.mine({ type: 'onNodeDeleted', data: { id: 'a' } })
  page.saved(page.now())
  const saved = saveBaseOf({ ...base, nodes: [b, d] })
  page.theirs(types('b'))
  page.mine(replaced({ added: ['a'] }))
  const undone = savePatch(saved, { ...base, nodes: [a, note('b', { text: 'x' }), d] })
  // it lay before the others, so where it lies is said with it
  assert.deepEqual(kept(undone, page.heard(undone)), { changed: [], added: ['a'], removed: [], order: true, options: {} })
  // `back`: this page's base still has them, and a teammate's save may have stored them gone
  page.theirs(replaced({ added: ['c'] }))
  const both = savePatch(saveBaseOf(base), { options: { ...base.options, collabBaseline: { t: 1 } }, nodes: [a, b, c, d] }, ['a', 'c'])
  assert.deepEqual(both.back.map((one) => one.note.options.id), ['a', 'c'])
  const heard = page.heard(both)
  assert.ok(validHeard(heard, both))
  assert.deepEqual(ownPatch(both, heard).back.map((one) => one.note.options.id), ['a'])
})

test('typed over, saved, undone: the words before are this person\'s; typed and undone before the save: nothing is left to say', () => {
  const page = followHeard()
  page.mine(types('a'))
  page.saved(page.now())
  page.theirs(types('b'))
  page.mine(replaced(did('a', 'text', 'textLines')))
  const undone = savePatch(saveBaseOf({ ...base, nodes: [note('a', { text: 'x' }), b, c, d] }), { ...base, nodes: [a, note('b', { text: 'x' }), c, d] })
  assert.deepEqual(kept(undone, page.heard(undone)).changed, [['a', 'text']])
  page.saved(page.now())
  page.mine([types('a'), replaced(did('a', 'text', 'textLines'))])
  assert.deepEqual(kept(patchTo(base.nodes), page.heard(patchTo(base.nodes)) ?? { notes: [], paths: [] }), { changed: [], added: [], removed: [], order: false, options: {} })
  // ... and what they did beside it, not saved yet, stays theirs
  page.mine([moves('c'), types('a'), replaced(did('a', 'text', 'textLines'))])
  const moved = patchTo([a, b, note('c', { xPos: 1 }), d])
  assert.equal(page.heard(moved), null)
})

test('a style worn is this person\'s, and so is taking it off again', () => {
  const styled = ['a', 'b', 'c', 'd'].map((id) => note(id, { backgroundColor: 'navy' }))
  const wears = { changed: styled.map(({ options }) => ({ id: options.id, keys: ['backgroundColor'], lines: [] })), options: ['theme'], added: ['art'] }
  const page = followHeard()
  page.theirs(types('a'))
  page.mine(replaced(wears))
  const worn = patchTo([note('a', { text: 'x', backgroundColor: 'navy' }), ...styled.slice(1), note('art')], { theme: 'navy' })
  assert.deepEqual(kept(worn, page.heard(worn)), { changed: styled.map(({ options }) => [options.id, 'backgroundColor']), added: ['art'], removed: [], order: false, options: { theme: 'navy' } })
  page.saved(page.now())
  page.theirs(types('a'))
  page.mine(replaced({ ...wears, added: [], removed: ['art'] }))
  const off = savePatch(saveBaseOf({ options: { ...base.options, theme: 'navy' }, nodes: [...styled, note('art')] }), { ...base, nodes: [note('a', { text: 'x' }), b, c, d] })
  assert.deepEqual(kept(off, page.heard(off)), { changed: styled.map(({ options }) => [options.id, 'backgroundColor']), added: [], removed: ['art'], order: false, options: { theme: null } })
})

test('a line that went with a teammate\'s note is theirs; a change that names no note may be any', () => {
  const gone = { type: 'onNodeDeleted', data: { id: 'b' } }
  const patch = patchTo([{ ...a, relationships: { associations: [{ id: 'l' }] } }, c, d])
  const page = followHeard()
  page.theirs(gone)
  assert.deepEqual(page.heard(patch), { notes: ['a', 'b'], paths: [] })
  page.mine({ type: 'onNodePaintChanged', data: {} })
  assert.equal(page.heard(patch), null)
})

test('a `heard` a page could not have made is not taken', () => {
  const patch = patchTo([note('a', { text: 'x' }), b, c, d])
  for (const heard of [null, undefined, 'x', {}, { notes: ['a'] }, { notes: ['a', 'b'], paths: [] }, { notes: [5], paths: [] }, { notes: [], paths: [{ id: 'a' }] }, { notes: [], paths: [{ id: 'a', paths: [1] }] }, { notes: [], paths: [null] },
    { notes: [], paths: [], settings: true }, { notes: [], paths: [], settings: ['name'] }, { notes: [], paths: [], on: 1, then: {} }, { notes: [], paths: [], then: { notes: [], paths: [] } }, { notes: [], paths: [], on: 1, then: { notes: ['a', 'b'], paths: [] } }])
    assert.equal(validHeard(heard, patch), false, JSON.stringify(heard))
  assert.ok(validHeard({ notes: [], paths: [{ id: 'a', paths: ['options.text'] }] }, patch))
})

// Two pages open since before a version was put back, their changes drawn as the canvas draws them and saved as
// saveSlateLite.js and the server do. → { page(), stored() }
function pair(restored = true) {
  const doc = () => ({ options: {}, nodes: [{ options: { id: 'n', text: 'n', width: 100, height: 40, backgroundColor: 'white', fontColor: 'black', foregroundColor: 'black' }, relationships: { associations: [] } }] })
  const marker = restored ? restoredMarker({}, 's', 1000) : null
  let stored = doc().nodes
  const page = () => {
    const d = doc(), options = d.nodes[0].options
    let base = saveBaseOf(d)
    const follow = followHeard((id) => (id === 'n' ? options : undefined))
    return {
      options,
      does(who, type, data, set) { Object.assign(options, set); follow[who]({ type, data: { id: 'n', ...data } }) },
      /** The save on its way: call it for its answer. */
      save() {
        const sent = structuredClone(d), patch = savePatch(base, sent, []), heard = follow.heard(patch), upTo = follow.now()
        return () => { stored = applySavePatch(stored, structuredClone(patchOnto(marker, null, { patch, ...(heard && { heard }), fields: 1 }))); base = saveBaseOf(sent); follow.saved(upTo, behindOf(marker, null, patch)) }
      },
    }
  }
  return { page, stored: () => stored[0].options }
}

test('letters a teammate colors while a recolor of the same note is on its way are stored as both screens show them', () => {
  for (const restored of [true, false]) {
    const { page, stored } = pair(restored), [maya, ana] = [page(), page()]
    const letters = ['onNodeTextChanged', { fontColor: 'red' }, { fontColor: 'red', foregroundColor: 'red' }]
    // Maya fills the note dark, as a plan does: the letters turn white on the way, and nothing says so. Ana colors them red.
    maya.does('mine', 'onNodeColorChanged', { color: 'navy' }, { backgroundColor: 'navy', fontColor: 'white', foregroundColor: 'white' })
    ana.does('mine', ...letters)
    ana.save()()
    const crossing = maya.save()
    maya.does('theirs', ...letters)
    ana.does('theirs', 'onNodeColorChanged', { color: 'navy' }, { backgroundColor: 'navy' })
    crossing()
    // one more save by each
    maya.does('mine', 'onNodeColorChanged', { opacity: 0.5 }, { opacity: 0.5 })
    maya.save()()
    ana.does('theirs', 'onNodeColorChanged', { opacity: 0.5 }, { opacity: 0.5 })
    ana.does('mine', 'onNodeBorderPropertiesChanged', { prop: 'borderWidth', val: 2 }, { borderWidth: 2 })
    ana.save()()
    assert.deepEqual([maya.options.fontColor, ana.options.fontColor, stored().fontColor, stored().backgroundColor], ['red', 'red', 'red', 'navy'], restored ? 'after a restore' : 'on an ordinary slate')
  }
})

test('a note that grows with its words after a teammate sized it is stored as high as it is; one that did not grow stays as sized', () => {
  const sized = ['onNodeResized', { width: 130, height: 70 }, { width: 130, height: 70 }]
  for (const [grown, high] of [[{ height: 200 }, 200], [{ height: 70.4 }, 70], [{}, 70]]) {
    const { page, stored } = pair(), [maya, ana] = [page(), page()]
    ana.does('mine', ...sized)
    maya.does('theirs', ...sized)
    ana.save()()
    maya.does('mine', 'onNodeTextChanged', { text: 'many words' }, { text: 'many words', ...grown })
    maya.save()()
    assert.deepEqual([stored().text, stored().width, stored().height], ['many words', 130, high], JSON.stringify(grown))
  }
  // Sized before the version was put back and never stored since: what it was sized to does not come over the version, and
  // neither does a size a teammate gives it after these words.
  for (const after of [false, true]) {
    const { page, stored } = pair(), maya = page()
    if (after) maya.does('mine', 'onNodeTextChanged', { text: 'w' }, { text: 'w', height: 90 })
    maya.does('theirs', ...sized)
    if (!after) maya.does('mine', 'onNodeTextChanged', { text: 'w' }, { text: 'w' })
    maya.save()()
    assert.deepEqual([stored().text, stored().width, stored().height], ['w', 100, 40])
  }
})

// An undo made while the room is away is told with all this page changed since, under the undo's time (slateboxjs ownSteps.ts awayStep).
// With an older time here, taking a deletion back on a version was older than the deletion the others had heard of: they left the
// note out, said so, and it was deleted for good.
test('what is told together with an undo, the room away, has the undo\'s time here too: taken back on a version, it is newer than what the others heard', () => {
  const page = (...own) => {
    const one = followHeard()
    for (const pkg of own) one.mine(pkg)
    one.restored(one.now(), new Set(['a']), [], 1, () => ({ all: 350, seen: 200 }))
    return one.stamps().notes.a
  }
  const gone = { type: 'onNodeDeleted', data: { id: 'a' }, timestamp: 100, clientID: 1, away: 1 }
  const undo = { type: 'onSlateReplaced', data: { action: 'undo', did: { added: [], removed: ['n'], changed: [], options: [] } }, timestamp: 300, clientID: 1, away: 1 }
  assert.deepEqual(page(gone, undo), { '*': [300.5, 1, 350] })
  assert.deepEqual(page(gone), { '*': [100.5, 1, 350] }, 'with no undo after it, it was told under its own time')
  const here = { type: 'onNodesMove', data: { nodes: [{ id: 'z', x: 1, y: 1 }] }, timestamp: 150, clientID: 1 }
  assert.deepEqual(page(gone, here, undo), { '*': [100.5, 1, 350] }, 'and so it was where the room had been back in between')
  assert.deepEqual(page(gone, { ...undo, away: undefined })?.['*']?.[0] ?? 100.5, 100.5, 'or was there as the undo was made')
})

test('a teammate\'s whole slate is a teammate\'s from the moment it is drawn to the moment it is there', () => {
  const page = followHeard()
  const pkg = { type: 'onSlateReplaced', data: { did: { changed: [{ id: 'a', keys: ['text'] }], added: [], removed: [] } } }
  const patch = patchTo([note('a', { text: 'theirs' }), b, c, d])
  page.theirs(pkg)
  assert.deepEqual(kept(patch, page.heard(patch)).changed, [])
  // (a save made while it was drawn is answered: it did not have the slate yet)
  page.saved(page.now())
  assert.equal(page.heard(patch), null)
  page.drew(pkg)
  assert.deepEqual(kept(patch, page.heard(patch)).changed, [])
  // one of this person's own is not made anybody else's by that
  const own = followHeard()
  own.mine(pkg)
  own.drew(pkg)
  assert.equal(own.heard(patch), null)
})
