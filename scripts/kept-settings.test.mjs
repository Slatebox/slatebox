// A run the page draws (a Keep, someone else's run) that changes the slate's own settings is taken into the page's save
// base with them, as it is with its notes (SlateOperationListener, slate-save-patch.mjs foldOptionsIntoBase). Otherwise an
// Undo of a kept infographic put the old record back on the page and no save sent it: the store kept the new one.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applySavePatch, foldIntoBase, foldOptionsIntoBase, optionsOfPlan, saveBaseOf, savePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'

const note = (id, text) => ({ options: { id, text } })
const slate = (nodes, options) => ({ options: { id: 's1', ...options }, nodes })
const record = (title) => ({ v: 2, provenance: { content: { title } } })
// the page as the listener leaves it: the server's slate before, the run drawn, folded into the base
const drawn = (stored, after) => {
  const base = saveBaseOf(stored)
  foldIntoBase(base, after.nodes.filter((n) => JSON.stringify(n) !== JSON.stringify(stored.nodes.find((m) => m.options.id === n.options.id))))
  foldOptionsIntoBase(base, stored.options, after.options)
  return base
}
const stored = (patch, server) => ({ ...server, options: Object.fromEntries(Object.entries({ ...server.options, ...patch.options }).filter(([, v]) => v !== null)), nodes: applySavePatch(server.nodes, patch) })

test('a first infographic kept, then Undo: its record goes from the store with its notes; Redo brings both back', () => {
  const empty = slate([], { name: 'Plan' })
  const kept = slate([note('ig-1-frame', ''), note('ig-1-title', 'Croissants')], { name: 'Plan', infographic: record('Croissants') })
  const base = drawn(empty, kept)
  assert.deepEqual(savePatch(base, kept).options, {}, 'right after the Keep: nothing to send')
  // Undo: the page is as before
  const undo = savePatch(base, empty)
  assert.deepEqual(undo.options, { infographic: null })
  assert.deepEqual(undo.removed.sort(), ['ig-1-frame', 'ig-1-title'])
  const after = stored(undo, kept)
  assert.equal('infographic' in after.options, false, 'no record left with no notes')
  // Redo, measured from that save
  const redo = savePatch(saveBaseOf(after), kept)
  assert.deepEqual(redo.options, { infographic: record('Croissants') })
})

test('a change to an infographic kept, then Undo: the old title is sent with the old words, so the next change starts from it', () => {
  const was = slate([note('ig-2-title', 'Four butters')], { name: 'Plan', infographic: record('Four butters') })
  const kept = slate([note('ig-2-title', 'Croissants, slowly')], { name: 'Plan', infographic: record('Croissants, slowly') })
  const base = drawn(was, kept)
  const undo = savePatch(base, was)
  assert.deepEqual(undo.options, { infographic: record('Four butters') })
  assert.deepEqual(undo.changed.map((c) => c.id), ['ig-2-title'])
  assert.equal(stored(undo, kept).options.infographic.provenance.content.title, 'Four butters')
})

test('a background an ordinary Keep changed, then Undo: the old background is sent', () => {
  const was = slate([note('a', 'A')], { name: 'Plan', containerStyle: { backgroundColor: '#fff' } })
  const kept = slate([note('a', 'A')], { name: 'Plan', containerStyle: { backgroundColor: '#123' } })
  assert.deepEqual(savePatch(drawn(was, kept), was).options, { containerStyle: { backgroundColor: '#fff' } })
})

test('a setting the person changed and has not saved is still sent; the run\'s own setting is not sent back', () => {
  const server = slate([note('a', 'A')], { name: 'Plan', infographic: record('Old') })
  const base = saveBaseOf(server)
  // the person renames the slate (not saved yet), then a run changes the record; the listener reads the page around it
  const before = { ...server.options, name: 'Plan, renamed' }
  const after = { ...before, infographic: record('New') }
  foldOptionsIntoBase(base, before, after)
  const page = slate([note('a', 'A')], after)
  assert.deepEqual(savePatch(base, page).options, { name: 'Plan, renamed' })
})

test('the slate\'s name an agent changed, kept, then Undo: the old name is sent; Redo sends the new one', () => {
  const was = slate([note('a', 'A')], { name: 'Plan' })
  const kept = slate([note('a', 'A')], { name: 'Shop list' })
  const base = drawn(was, kept)
  const undo = savePatch(base, was)
  assert.deepEqual(undo.options, { name: 'Plan' })
  assert.deepEqual(savePatch(saveBaseOf(stored(undo, kept)), kept).options, { name: 'Shop list' })
})

test('a teammate changes the same setting between the Keep and the Undo: theirs is what is sent, never the old one', () => {
  const was = slate([note('a', 'A')], { name: 'Plan', containerStyle: { backgroundColor: '#fff' } })
  const kept = slate([note('a', 'A')], { name: 'Plan', containerStyle: { backgroundColor: '#123' } })
  const base = drawn(was, kept)
  // their change reaches this page through the room (it is not in the base: their page saved it); the page's undo
  // records carry it (engine UndoRedo.absorbRemote), so the Undo leaves their background on the page
  const theirs = slate([note('a', 'A')], { name: 'Plan', containerStyle: { backgroundColor: '#f0f' } })
  const server = stored({ changed: [], added: [], removed: [], order: null, options: { containerStyle: { backgroundColor: '#f0f' } } }, kept)
  const undo = savePatch(base, theirs)
  assert.deepEqual(undo.options, { containerStyle: { backgroundColor: '#f0f' } })
  assert.equal(stored(undo, server).options.containerStyle.backgroundColor, '#f0f')
})

test('someone else\'s run that changed a setting is taken into the base too: an Undo here sends nothing over it', () => {
  const was = slate([note('a', 'A')], { name: 'Plan', containerStyle: { backgroundColor: '#fff' } })
  const mine = slate([note('a', 'A')], { name: 'Shop list', containerStyle: { backgroundColor: '#fff' } })
  const base = drawn(was, mine)
  // their run (drawn here by the listener, saved by the server) changes the background
  const theirs = slate([note('a', 'A')], { name: 'Shop list', containerStyle: { backgroundColor: '#f0f' } })
  foldOptionsIntoBase(base, mine.options, theirs.options)
  // this person's Undo takes back their own rename; the background stays theirs
  const undo = savePatch(base, slate([note('a', 'A')], { name: 'Plan', containerStyle: { backgroundColor: '#f0f' } }))
  assert.deepEqual(undo.options, { name: 'Plan' })
})

test('the settings a plan changes, as the slate\'s options: a background is the container\'s style and the worn style', () => {
  assert.deepEqual([...optionsOfPlan({ operations: [{ kind: 'update_slate', changes: { background: { color: '#123' }, name: 'X' } }] })], ['containerStyle', 'style', 'name'])
  assert.deepEqual([...optionsOfPlan({ operations: [{ kind: 'update_slate', changes: { showGrid: true, snapToObjects: false, infographic: null } }] })], ['viewPort', 'infographic'])
  assert.equal(optionsOfPlan({ operations: [{ kind: 'add_nodes', notes: [] }] }).size, 0)
  // only those are taken into the base: a name the person changed meanwhile is still sent
  const base = saveBaseOf(slate([], { name: 'Plan', containerStyle: { backgroundColor: '#fff' } }))
  foldOptionsIntoBase(base, { name: 'Plan', containerStyle: { backgroundColor: '#fff' } }, { name: 'Mine', containerStyle: { backgroundColor: '#123' } }, optionsOfPlan({ operations: [{ kind: 'update_slate', changes: { background: { color: '#123' } } }] }))
  assert.deepEqual(savePatch(base, slate([], { name: 'Mine', containerStyle: { backgroundColor: '#123' } })).options, { name: 'Mine' })
})
