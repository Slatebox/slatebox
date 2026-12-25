// What a run drawn on an open page leaves in that page's save base (ui/components/SlateOperationListener.jsx run as it is,
// with stand-ins for React, Meteor and the canvas): a note the run removed is no longer counted as stored, so the person's
// Undo is saved, and the runs after it are still drawn.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { replaceInOwnStep } from '../web/app/imports/api/client/replaceSlate.mjs'
import { versionOnto } from '../web/app/imports/api/client/slate-load-slices.mjs'
import { saveBaseOf, savePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { expectOwnRuns } from '../web/app/imports/api/client/ownRuns.mjs'

const page = globalThis.__listenerTest = { drawn: [], observer: null, asked: [] }
const STANDINS = {
  react: 'export default { useMemo: (make) => make(), useRef: (current) => ({ current }), useEffect: (run) => { run() } }',
  'meteor/meteor': 'export const Meteor = { subscribe: (...asked) => globalThis.__listenerTest.asked.push(asked), callAsync: async (...asked) => globalThis.__listenerTest.answer(...asked) }',
  'meteor/react-meteor-data': 'export const useTracker = (run) => run()',
  '../../api/common/constants': 'export default { publications: { slateOperationRuns: "runs" }, methods: { slates: { open: "open" } } }',
  '../../api/common/models': 'export const SlateOperationRuns = { find: () => ({ observe(observer) { globalThis.__listenerTest.observer = observer; return { stop() {} } } }) }',
  '../../api/client/executeSlateOperations': 'export default (request) => globalThis.__listenerTest.draw(request)',
  '../../api/client/saveSlateLite': 'export const exportForSave = (slate) => structuredClone({ nodes: slate.notes, options: slate.options ?? {} })',
}
const LISTENER = '/imports/ui/components/SlateOperationListener.jsx'
registerHooks({
  resolve: (spec, context, next) => (context.parentURL?.endsWith(LISTENER) && STANDINS[spec] ? { url: `standin:${spec}`, shortCircuit: true } : next(spec, context)),
  load: (url, context, next) => {
    if (url.startsWith('standin:')) return { format: 'module', source: STANDINS[url.slice('standin:'.length)], shortCircuit: true }
    return url.endsWith(LISTENER) ? { format: 'module', source: readFileSync(new URL(url), 'utf8'), shortCircuit: true } : next(url, context)
  },
})
const { default: SlateOperationListener } = await import('../web/app/imports/ui/components/SlateOperationListener.jsx')

const note = (id, extra = {}) => ({ options: { id, text: id, ...extra }, relationships: { associations: [] } })
const until = async (met) => { for (let i = 0; !met() && i < 100; i += 1) await new Promise((done) => { setTimeout(done, 5) }) }

function open(...notes) {
  const slate = { shareId: 'board', notes, nodes: { allNodes: [] }, options: {} }
  slate.saveBase = saveBaseOf({ nodes: structuredClone(notes), options: {} })
  page.drawn = []
  page.drawing = null
  page.draw = async ({ plan }) => {
    page.drawn.push(plan)
    for (const { kind, target, notes: more } of plan.operations) {
      if (kind === 'delete_nodes') slate.notes = slate.notes.filter((one) => !target.ids.includes(one.options.id))
      if (kind === 'add_nodes') slate.notes = [...slate.notes, ...more]
    }
    for (const { kind, changes } of plan.operations) {
      if (kind !== 'update_slate') continue
      slate.options = { ...slate.options, ...(changes.name !== undefined && { name: changes.name }), ...(changes.background && { containerStyle: { backgroundColor: changes.background.color } }) }
    }
    await page.drawing?.()
  }
  slate.removed = []
  slate.brought = []
  slate.reworded = []
  SlateOperationListener({ slate, revision: 1, onRun: (added, removed, reworded) => { slate.brought.push(...added); slate.removed.push(...removed); slate.reworded.push(...reworded) } })
  return slate
}
const run = (_id, ...operations) => page.observer.added({ _id, slateShareId: 'board', revision: 2, plan: { operations } })
const ownRun = (_id, revision, ...operations) => page.observer.added({ _id, slateShareId: 'board', revision, plan: { operations } })
const unsaved = (slate) => savePatch(slate.saveBase, { nodes: slate.notes, options: {} })

test('a note a run removed leaves the page\'s save base: Undo is a note to save, and the runs after it are drawn', async () => {
  const slate = open(note('plan'), note('ship'))
  const [, ship] = slate.notes
  run('r1', { kind: 'delete_nodes', target: { ids: ['ship'] } })
  run('r2', { kind: 'add_nodes', notes: [note('next')] })
  await until(() => slate.saveBase.notes.has('next'))
  assert.equal(page.drawn.length, 2, 'the run after the removal is drawn')
  assert.deepEqual([...slate.saveBase.notes.keys()], ['plan', 'next'])
  assert.deepEqual([unsaved(slate).added, unsaved(slate).removed], [[], []], 'the page has nothing of its own to save')
  slate.notes = [...slate.notes, ship] // Undo
  assert.deepEqual(unsaved(slate).added.map((one) => one.options.id), ['ship'])
})

test('the page hears which notes a run brought in and took away; one the run only changed is neither', async () => {
  const slate = open(note('plan'), note('ship'))
  run('a1', { kind: 'add_nodes', notes: [note('next'), note('last')] }, { kind: 'delete_nodes', target: { ids: ['ship'] } })
  await until(() => slate.saveBase.notes.has('last'))
  page.draw = async () => { slate.notes = slate.notes.map((one) => (one.options.id === 'plan' ? note('plan', { text: 'Reworded' }) : one)) }
  run('a2', { kind: 'update_nodes', target: { ids: ['plan'] } })
  await until(() => slate.saveBase.notes.get('plan')['options.text'] === '"Reworded"')
  assert.deepEqual([slate.brought, slate.removed], [['next', 'last'], ['ship']])
})

test('the page hears the words a Keep of its own person changed, as they were and as they are; of nobody else\'s run', async () => {
  const slate = open(note('plan'), note('ship'), note('ink', { text: undefined }))
  const reword = { kind: 'update_nodes', target: { ids: ['plan'] } }
  page.draw = async ({ plan }) => { slate.notes = [...slate.notes.map((one) => (plan.words[one.options.id] ? note(one.options.id, { text: plan.words[one.options.id] }) : one)), ...(plan.more ?? [])] }
  page.observer.added({ _id: 'w1', slateShareId: 'board', revision: 2, plan: { operations: [reword], words: { plan: 'By an agent' } } })
  await until(() => slate.saveBase.notes.get('plan')['options.text'] === '"By an agent"')
  assert.equal(slate.saveBase.notes.get('plan')['options.text'], '"By an agent"')
  assert.deepEqual(slate.reworded, [])
  await expectOwnRuns(slate, Promise.resolve(3))
  page.observer.added({ _id: 'w2', slateShareId: 'board', revision: 3, plan: { operations: [reword], words: { plan: 'Kept' }, more: [note('new')] } })
  await until(() => slate.saveBase.notes.has('new'))
  assert.deepEqual(slate.reworded, [{ id: 'plan', was: 'By an agent', now: 'Kept' }])
})

test('a note the person took away while a run was drawn is still theirs to save', async () => {
  const slate = open(note('plan'), note('ship'), note('mine'))
  const draw = page.draw
  page.draw = async (request) => { await draw(request); slate.notes = slate.notes.filter((one) => one.options.id !== 'mine') }
  run('r3', { kind: 'delete_nodes', target: { ids: ['ship'] } })
  await until(() => !slate.saveBase.notes.has('ship'))
  assert.deepEqual(unsaved(slate).removed, ['mine'])
  // (the page's whole slates name it as gone: its undo history lets go of what someone else's run removed)
  assert.deepEqual(slate.removed, ['ship'])
})

test('a version restored in the Versions panel brings back a note a run removed, and the save holds it', async () => {
  const slate = open(note('plan'), note('ship'))
  const version = JSON.stringify({ options: { id: 's1', name: 'Then' }, nodes: slate.notes })
  slate.options = { id: 's1', name: 'Now' }
  run('r4', { kind: 'delete_nodes', target: { ids: ['ship'] } })
  await until(() => !slate.saveBase.notes.has('ship'))
  const told = []
  const engine = {
    options: slate.options,
    nodes: { allNodes: slate.notes },
    ownStep: (step) => step(),
    invoker: { onSlateReplaced: ({ data }) => { slate.notes = JSON.parse(data.snapshot).nodes } },
    broadcast: (kind, data) => told.push([kind, data.action, data.removed]),
  }
  slate.v2 = engine
  await replaceInOwnStep(engine, versionOnto(slate, version), 'restored')
  assert.deepEqual(told, [['onSlateReplaced', 'restored', []]])
  const patch = unsaved(slate)
  assert.deepEqual([patch.added.map((one) => one.options.id), patch.removed], [['ship'], []])
})

// The person's own Keep: its run is drawn once the page knows it is theirs (ownRuns.mjs isOwnRun waits for the Keep's
// answer, which can take seconds). What the person changes in that wait, or while the run is drawn, is theirs to save.
test('words and a name changed while this page waits for its Keep\'s answer are still sent', async () => {
  const slate = open(note('plan'), note('ship'))
  slate.options = { name: 'Plan', containerStyle: { backgroundColor: '#fff' } }
  slate.saveBase = saveBaseOf({ nodes: structuredClone(slate.notes), options: structuredClone(slate.options) })
  let answer
  expectOwnRuns(slate, new Promise((done) => { answer = done }), (value) => value)
  ownRun('k1', 7, { kind: 'update_slate', changes: { background: { color: '#123' } } })
  await new Promise((done) => { setTimeout(done, 20) })
  // in that wait: words, and the slate's name
  slate.notes = slate.notes.map((one) => (one.options.id === 'ship' ? { ...one, options: { ...one.options, text: 'ship it' } } : one))
  slate.options = { ...slate.options, name: 'Mine' }
  answer([7])
  await until(() => slate.options.containerStyle.backgroundColor === '#123' && slate.saveBase.options.containerStyle?.includes('#123'))
  const patch = savePatch(slate.saveBase, { nodes: slate.notes, options: slate.options })
  assert.deepEqual(patch.changed.map((one) => one.id), ['ship'], 'the words are sent')
  assert.deepEqual(patch.options, { name: 'Mine' }, 'the name is sent, the background (stored by the run) is not')
})

test('a name changed while a run is drawn is still sent', async () => {
  const slate = open(note('plan'))
  slate.options = { name: 'Plan' }
  slate.saveBase = saveBaseOf({ nodes: structuredClone(slate.notes), options: structuredClone(slate.options) })
  page.drawing = async () => { slate.options = { ...slate.options, name: 'Mine' } }
  run('k2', { kind: 'update_slate', changes: { background: { color: '#123' } } })
  await until(() => slate.saveBase.options.containerStyle?.includes('#123'))
  page.drawing = null
  assert.deepEqual(savePatch(slate.saveBase, { nodes: slate.notes, options: slate.options }).options, { name: 'Mine' })
})

// From where a page follows the slate: what it opened it with, and what to do once that does not count any more.
test('a page asks from where it opened the slate, opens it again when that is over, and says so when it missed an edit', async () => {
  const slate = { shareId: 'board', notes: [note('plan')], nodes: { allNodes: [] }, options: {} }
  page.asked = []
  const opened = [], behind = [], answered = []
  page.answer = async (...asked) => { opened.push(asked); return { slateBase: {}, opening: 'second' } }
  page.draw = async () => {}
  SlateOperationListener({ slate, revision: 4, projectKey: 'key', page: 'this-page', opening: 'first', onBehind: () => behind.push(1), onAnswered: () => answered.push(1) })
  const [asked] = page.asked
  assert.deepEqual(asked.slice(0, 4), ['runs', 'board', { revision: 4 }, { projectKey: 'key', page: 'this-page', opening: 'first' }])
  // an edit counts as one it has only once everything before it is there too
  page.observer.added({ _id: 'e1', slateShareId: 'board', revision: 6, plan: { operations: [] } })
  asked[4].onStop({ error: 'opened-before', details: { behind: false } })
  await until(() => page.asked.length === 2)
  assert.deepEqual(opened, [['open', { shareId: 'board', projectKey: 'key', page: 'this-page' }]])
  assert.deepEqual(page.asked[1].slice(2, 4), [{ revision: 4 }, { projectKey: 'key', page: 'this-page', opening: 'second' }])
  page.asked[1][4].onReady()
  page.observer.added({ _id: 'e2', slateShareId: 'board', revision: 8, plan: { operations: [] } })
  // (a connection that comes back asks as the page did then, from 6: the answer is about 6, and this page has 8 by now)
  page.asked[1][4].onStop({ error: 'opened-before', details: { behind: true } })
  await until(() => page.asked.length === 3)
  assert.deepEqual(page.asked[2][2], { revision: 8 })
  assert.deepEqual(behind, [])
  page.asked[2][4].onStop({ error: 'opened-before', details: { behind: true } })
  await new Promise((done) => { setTimeout(done, 20) })
  assert.deepEqual([behind.length, page.asked.length, opened.length], [1, 3, 2], 'it is read anew, not asked again')
  assert.equal(answered.length, 1, 'told once, when all of it had come')
})

test('edits that come out of order, in an answer that breaks off, are not taken for all there is', async () => {
  const slate = { shareId: 'board', notes: [note('plan')], nodes: { allNodes: [] }, options: {} }
  page.asked = []
  page.answer = async () => ({ slateBase: {}, opening: 'next' })
  page.draw = async () => {}
  SlateOperationListener({ slate, revision: 4, page: 'this-page', opening: 'first' })
  page.asked[0][4].onReady()
  page.asked[0][4].onStop(undefined)
  page.observer.added({ _id: 'o9', slateShareId: 'board', revision: 9, plan: { operations: [] } })
  page.asked[1][4].onStop({ error: 'opened-before', details: { behind: false } })
  await until(() => page.asked.length === 3)
  assert.deepEqual(page.asked[2][2], { revision: 4 })
})
