// Which whole-slate change (an undo, a style, a version put back) a stored slate already holds: options.collabBaseline.
// A page that opens the slate keeps the stored notes only when it says so; otherwise it draws the slate from the room's copy.
import assert from 'node:assert/strict'
import test from 'node:test'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { saveBaseOf, savePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'

const note = (id, text) => ({ options: { id, text, xPos: 1, yPos: 2 }, relationships: { associations: [] } })
const mark = { id: 'plan', t: 5, c: 1, k: 'change_5' }

// a stored slate the save core really writes to
function stored() {
  const board = { _id: 'plan', userId: 'ana', shareId: 'share', revision: 1, recentTouches: [], options: { name: 'Plan' }, nodes: [note('a', 'First'), note('b', 'Second')] }
  const get = (path) => path.split('.').reduce((at, key) => at?.[key], board)
  const set = (path, value) => { const keys = path.split('.'), last = keys.pop(); keys.reduce((at, key) => (at[key] ??= {}), board)[last] = value }
  const match = (query) => Object.entries(query).every(([key, value]) => (get(key) ?? null) === (value ?? null))
  const slates = {
    findOne: async (query) => (match(query) ? structuredClone(board) : null),
    updateOne: async (query, { $set = {}, $inc = {}, $push = {} }) => {
      if (!match(query)) return { matchedCount: 0 }
      for (const [path, value] of Object.entries($set)) set(path, structuredClone(value))
      for (const [path, value] of Object.entries($inc)) set(path, (get(path) ?? 0) + value)
      for (const [path, { $each, $slice }] of Object.entries($push)) set(path, [...(get(path) || []), ...$each].slice($slice))
      return { matchedCount: 1 }
    },
  }
  const deps = { slates, saveCore: createSlateSaveCore({ slates, events: { insertOne: async () => {} } }), denied: () => new Error('denied'), now: 1700000000000,
    access: { find: () => ({ toArray: async () => [] }) }, guestViews: { findOne: async () => null }, rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false }
  return { board, save: (request) => saveNativeSlate(deps, { _id: 'ana' }, request) }
}

// a page that saves as saveSlateLite.js does: what changed since its last save, and that its undo brought no note back
function page(on) {
  const slate = { shareId: 'share', options: { id: 'plan', name: 'Plan' }, nodes: structuredClone(on.board.nodes) }
  let base = saveBaseOf(slate)
  return { slate, async save() { await on.save({ slate: structuredClone(slate), patch: savePatch(base, slate, []) }); base = saveBaseOf(slate) } }
}

test('a stored slate goes on saying which whole-slate change it holds after the same page saves again', async () => {
  const on = stored(), ana = page(on)
  // the whole slate is drawn anew, and the engine marks it so
  ana.slate.nodes = [note('a', 'As it was')]
  ana.slate.options.collabBaseline = mark
  await ana.save()
  assert.deepEqual(on.board.options.collabBaseline, mark, 'the save of the change itself')
  ana.slate.nodes.push(note('c', 'Later'))
  await ana.save()
  assert.deepEqual(on.board.nodes.map((one) => one.options.id), ['a', 'c'])
  assert.deepEqual(on.board.options.collabBaseline, mark, 'the next ordinary save')
})

test('a page that has not seen the change leaves no word of it', async () => {
  const on = stored(), ana = page(on), late = page(on)
  ana.slate.nodes = [note('a', 'As it was')]
  ana.slate.options.collabBaseline = mark
  await ana.save()
  late.slate.nodes[0].options.text = 'Typed without having seen it'
  await late.save()
  assert.equal(on.board.options.collabBaseline ?? null, null)
})
