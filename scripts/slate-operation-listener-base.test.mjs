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

const page = globalThis.__listenerTest = { drawn: [], observer: null }
const STANDINS = {
  react: 'export default { useMemo: (make) => make(), useRef: (current) => ({ current }), useEffect: (run) => { run() } }',
  'meteor/meteor': 'export const Meteor = { subscribe() {} }',
  'meteor/react-meteor-data': 'export const useTracker = (run) => run()',
  '../../api/common/constants': 'export default { publications: { slateOperationRuns: "runs" } }',
  '../../api/common/models': 'export const SlateOperationRuns = { find: () => ({ observe(observer) { globalThis.__listenerTest.observer = observer; return { stop() {} } } }) }',
  '../../api/client/executeSlateOperations': 'export default (request) => globalThis.__listenerTest.draw(request)',
  '../../api/client/saveSlateLite': 'export const exportForSave = (slate) => structuredClone({ nodes: slate.notes, options: {} })',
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
  const slate = { shareId: 'board', notes, nodes: { allNodes: [] } }
  slate.saveBase = saveBaseOf({ nodes: structuredClone(notes), options: {} })
  page.drawn = []
  page.draw = async ({ plan }) => {
    page.drawn.push(plan)
    for (const { kind, target, notes: more } of plan.operations) {
      if (kind === 'delete_nodes') slate.notes = slate.notes.filter((one) => !target.ids.includes(one.options.id))
      if (kind === 'add_nodes') slate.notes = [...slate.notes, ...more]
    }
  }
  slate.removed = []
  SlateOperationListener({ slate, revision: 1, onRemoved: (ids) => slate.removed.push(...ids) })
  return slate
}
const run = (_id, ...operations) => page.observer.added({ _id, slateShareId: 'board', revision: 2, plan: { operations } })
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
