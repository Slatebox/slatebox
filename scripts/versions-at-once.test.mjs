// A page that slept, or whose line was away, hears of several versions at once, and of the agents' edits between them. A version is drawn
// as the slate is by then, so only the last is, after those edits; a version somebody put back on this page is always drawn.
// Run: node --import ./scripts/one-engine.mjs --test scripts/versions-at-once.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

let runs = null
const drew = []
globalThis.__versionsReact = { useMemo: (make) => make(), useCallback: (run) => run, useRef: (current) => ({ current }), useEffect: (run) => { run() } }
const LISTENER = '/imports/ui/components/SlateOperationListener.jsx'
registerHooks({
  resolve: (spec, context, next) => (spec === 'react' && context.parentURL?.endsWith(LISTENER) ? { url: 'versions:react', shortCircuit: true } : next(spec, context)),
  load: (url, context, next) => {
    if (url === 'versions:react') return { format: 'module', source: 'export default globalThis.__versionsReact', shortCircuit: true }
    return url.endsWith(LISTENER) ? { format: 'module', source: readFileSync(new URL(url), 'utf8'), shortCircuit: true } : next(url, context)
  },
})
meteor.mock('imports/api/common/models', { SlateOperationRuns: { find: () => ({ observe: (observer) => { runs = observer; return { stop() {} } } }) } })
meteor.mock('imports/api/client/drawRestored', { drawRestored: async () => { drew.push('version'); return { notes: [], removed: [] } } })
meteor.mock('imports/api/client/executeSlateOperations', { default: async ({ plan }) => { drew.push(plan.message) } })
Object.assign(meteor.Meteor, { userId: () => 'ben', user: () => null, subscribe: () => ({ stop() {}, ready: () => true }) })
const { default: SlateOperationListener } = await import('../web/app/imports/ui/components/SlateOperationListener.jsx')
const { expectOwnRuns } = await import('../web/app/imports/api/client/ownRuns.mjs')

const version = (revision, more = {}) => ({ _id: `run${revision}`, slateShareId: 'share', revision, plan: { message: `Version ${revision}`, operations: [{ kind: 'restore_version', ...more }] } })
const edit = (revision) => ({ _id: `run${revision}`, slateShareId: 'share', revision, plan: { message: `Edit ${revision}`, operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { text: 'By an agent' } }] } })
/** A page that listens, and what it drew of these runs once they all came at the same moment. */
async function hears(list, own = []) {
  const slate = { shareId: 'share', options: { id: 's' }, nodes: { allNodes: [] }, invoker: { onSlateReplaced: async () => {} }, exportJSON: () => JSON.stringify({ options: { id: 's' }, nodes: [] }) }
  const told = []
  SlateOperationListener({ slate, revision: 1, reopen: async () => null, onRestored: (...said) => told.push(said) })
  if (own.length) expectOwnRuns(slate, Promise.resolve(own))
  drew.length = 0
  for (const run of list) runs.added(run)
  await new Promise((done) => { setTimeout(done, 300) })
  return { drew: [...drew], told }
}

test('two versions with an edit between them: the edit, then the last version', async () => {
  assert.deepEqual((await hears([version(2), edit(3), version(4)])).drew, ['Edit 3', 'version'])
})
test('one version, and an edit after it: both, in their order', async () => {
  assert.deepEqual((await hears([version(2), edit(3)])).drew, ['version', 'Edit 3'])
})
test('a version put back on this page is drawn, whatever came after it', async () => {
  assert.deepEqual((await hears([version(2), edit(3), version(4)], [2])).drew, ['version', 'Edit 3', 'version'])
})
// (server/slate-versions/emptied.mjs: notes that were removed at once are back; onRestored's third word says whether that is all)
for (const [what, list, only] of [
  ['notes put back', [version(2, { notesBack: true })], true], ['an earlier version', [version(2)], false],
  ['an earlier version, then notes put back', [version(2), version(3, { notesBack: true })], false],
  ['notes put back, then an earlier version', [version(2, { notesBack: true }), version(3)], false],
  ['notes put back twice', [version(2, { notesBack: true }), version(3, { notesBack: true })], true],
]) test(`${what}, heard of at once: ${only ? 'only notes are said to be back' : 'it is said to be an earlier version'}`, async () => {
  const { drew: drawn, told } = await hears(list)
  assert.deepEqual([drawn, told.map((said) => said[2])], [['version'], [only]])
})
