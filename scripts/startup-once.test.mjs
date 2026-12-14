// The start-up migrations run once per build on one server, and a finished one is never read again (speed P1-1,
// 2026-12-14). They ran beside the start on every server at every start with no lease and no done flag:
// normalizeSlateCreated and migrateInfographicSlates scanned all of slates, wearStyledDecks all of slatePresentations,
// about 72 full scans of the largest collection per 24-server rollout. Covered here:
//   - server/startup.js calls every migrations/* export, and migrateCommunitySlates, only as a step of the one
//     runStartupMigrations run under seedOnce('startup-migrations'); a call anywhere else fails this test;
//   - runStartupMigrations: a flagged step that is done costs one findOne; a step that failed or did not finish is
//     not flagged (the next build runs it again); a step with no flag runs each build;
//   - a 24-server rollout runs each migration once; the next build runs only the unflagged step, by its index;
//   - the step that looks every build reads by a declared index that covers its selector.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createStartupLease, seedOnce } from '../web/app/server/startup-lease.mjs'
import { LIBRARY_MIGRATION, reportCounts, runStartupMigrations } from '../web/app/server/startup-migrations.mjs'
import { ALL_INDEXES } from '../web/app/server/indexes/all.mjs'
import { toSpec } from '../web/app/server/indexes/ensure.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const quiet = { error() {}, info() {}, warn() {} }

// ---- server/startup.js -------------------------------------------------------------------------------------------

/** The names startup.js imports from ./migrations/*, and the library move. */
function migrationNames(source) {
  const names = ['migrateCommunitySlates']
  for (const [, list] of source.matchAll(/import \{([^}]+)\} from '\.\/migrations\/[^']+'/g)) {
    for (const name of list.split(',').map((part) => part.trim()).filter(Boolean)) {
      // constants (SLATE_CREATED_001, INFOGRAPHIC_NATIVE) are flags, not calls
      if (/^[a-z]/.test(name)) names.push(name)
    }
  }
  return names
}

/** Every call of a migration in startup.js that is not a step of the one leased run: [name, line]. */
export function callsOutsideTheLease(source) {
  const steps = source.indexOf('const migrationSteps = [')
  const stepsEnd = steps < 0 ? -1 : source.indexOf('\n  ]\n', steps)
  const leased = /seedOnce\(\{\s*lease: migrationLease, name: 'startup-migrations', build: migrationBuild,\s*seed: \(\) => runStartupMigrations\(\{ steps: migrationSteps, settings: migrationSettings \}\)/.test(source)
  const outside = []
  for (const name of migrationNames(source)) {
    for (const match of source.matchAll(new RegExp(`\\b${name}\\(`, 'g'))) {
      const inside = leased && steps >= 0 && match.index > steps && match.index < stepsEnd
      if (!inside) outside.push([name, source.slice(0, match.index).split('\n').length])
    }
  }
  return outside
}

test('startup.js runs every migration only as a step of the one leased run, never beside the start on every server', () => {
  const startup = read('web/app/server/startup.js')
  const names = migrationNames(startup)
  assert.deepEqual(names.sort(), ['backfillFileKeys', 'migrateCommunitySlates', 'migrateInfographicSlates', 'normalizeSlateCreated', 'wearStyledDecks'])
  for (const name of names) assert.match(startup, new RegExp(`\\b${name}\\(`), `${name} is still run`)
  assert.deepEqual(callsOutsideTheLease(startup), [])
  // the finished-once migrations have their done flags; the one that looks every build has none
  const steps = startup.slice(startup.indexOf('const migrationSteps = ['), startup.indexOf("name: 'startup-migrations'"))
  for (const flag of ['LIBRARY_MIGRATION', 'SLATE_CREATED_001', 'INFOGRAPHIC_NATIVE', 'FILE_KEYS_001']) assert.match(steps, new RegExp(`flag: ${flag},`))
  assert.doesNotMatch(steps.slice(steps.indexOf("id: 'slate-style-001'"), steps.indexOf("id: 'slate-created-001'")), /flag:/)
  // a failed slate or version leaves the migration unflagged
  assert.equal((steps.match(/finished: \(report\) => !report\.failed\.length/g) || []).length, 3)
  assert.match(startup, /done: \(flag\) => SystemSettings\.findOneAsync\(\{ _id: flag \}, \{ fields: \{ _id: 1 \} \}\)/)
  assert.doesNotMatch(startup, /runLibraryMigration/)
})

test('the check catches a migration moved back beside the start', () => {
  const startup = read('web/app/server/startup.js')
  const moved = startup.replace(
    '  // Every declared index (server/indexes',
    "  normalizeSlateCreated({ slates: Slates.rawCollection(), events: SlateEvents.rawCollection() }).catch(() => {})\n  // Every declared index (server/indexes",
  )
  assert.deepEqual(callsOutsideTheLease(moved).map(([name]) => name), ['normalizeSlateCreated'])
  // and the steps run outside a seedOnce lease count as outside too
  const unleased = startup.replace("name: 'startup-migrations'", "name: 'something-else'")
  assert.equal(callsOutsideTheLease(unleased).length, 5)
})

// ---- runStartupMigrations ----------------------------------------------------------------------------------------

function settingsStore(done = []) {
  const flags = new Map(done.map((flag) => [flag, { _id: flag }]))
  const calls = { done: 0, mark: [] }
  return {
    flags,
    calls,
    done: async (flag) => { calls.done += 1; return flags.get(flag) || null },
    mark: async (flag, report) => { calls.mark.push(flag); flags.set(flag, { _id: flag, report: reportCounts(report) }) },
  }
}

test('a flagged step that is done costs one findOne; a step with no flag runs each time', async () => {
  const runs = []
  const steps = [
    { id: 'a', flag: 'migration:a', run: async () => { runs.push('a'); return { converted: 2 } } },
    { id: 'b', run: async () => { runs.push('b'); return { failed: [] } }, finished: (report) => !report.failed.length },
  ]
  const settings = settingsStore()
  assert.deepEqual(await runStartupMigrations({ steps, settings, log: quiet }), { ok: true, complete: true, ran: ['a', 'b'], skipped: [], failed: [] })
  assert.deepEqual(settings.calls.mark, ['migration:a'])
  assert.deepEqual(settings.flags.get('migration:a').report, { converted: 2 })
  assert.deepEqual(await runStartupMigrations({ steps, settings, log: quiet }), { ok: true, complete: true, ran: ['b'], skipped: ['a'], failed: [] })
  assert.deepEqual(runs, ['a', 'b', 'b'])
})

test('a step that throws or does not finish is not flagged, the run is not complete, and the steps after it still run', async () => {
  const errors = []
  const settings = settingsStore()
  const steps = [
    { id: 'boom', flag: 'migration:boom', run: async () => { throw new Error('mongo went away') } },
    { id: 'part', flag: 'migration:part', run: async () => ({ failed: ['slate-9'], slates: ['slate-1'] }), finished: (report) => !report.failed.length },
    { id: 'fine', flag: 'migration:fine', run: async () => ({}) },
  ]
  const out = await runStartupMigrations({ steps, settings, log: { error: (line) => errors.push(line) } })
  assert.deepEqual(out, { ok: true, complete: false, ran: ['part', 'fine'], skipped: [], failed: ['boom', 'part'] })
  assert.deepEqual(settings.calls.mark, ['migration:fine'])
  assert.deepEqual(errors, ['[boom] mongo went away'])
  // counts only on the flag row, never ids or text
  assert.deepEqual(reportCounts({ slates: ['a', 'b'], converted: 3, created: { slates: 2, note: 'x' }, why: 'text' }), { slates: 2, converted: 3, created: { slates: 2 } })
  assert.equal(LIBRARY_MIGRATION, 'library-migration-2026-11', 'the library move keeps the flag its first run wrote')
})

// ---- a rollout ---------------------------------------------------------------------------------------------------

// A slates collection that records every find: a full scan is a find whose selector names no indexed field.
function recordingSlates() {
  const finds = []
  return { finds, find: (selector) => { finds.push(selector); return { toArray: async () => [] } } }
}

test('of 24 servers starting at once, one runs the migrations; the next build reads only the flags and the indexed look', async () => {
  const locks = libraryCollection()
  const settings = settingsStore()
  const slates = recordingSlates()
  const presentations = recordingSlates()
  const steps = [
    { id: 'library', flag: LIBRARY_MIGRATION, run: async () => ({ created: {}, skipped: [], failed: [] }) },
    { id: 'slate-style-001', run: async () => { await presentations.find({ 'style.id': { $exists: true } }).toArray(); return { worn: [], skipped: [], failed: [] } }, finished: (report) => !report.failed.length },
    { id: 'slate-created-001', flag: 'migration:slate-created-001', run: async () => { await slates.find({ created: { $type: 'date' } }).toArray(); await slates.find({ created: { $exists: false } }).toArray(); return { converted: 0 } } },
    { id: 'infographic-native', flag: 'migration:infographic-native-001', run: async () => { await slates.find({ 'options.infographic.v': 1 }).toArray(); return { failed: [] } }, finished: (report) => !report.failed.length },
  ]
  const sleep = () => new Promise((resolve) => setImmediate(resolve))
  const rollout = (build) => Array.from({ length: 24 }, (_, i) => seedOnce({
    lease: createStartupLease({ locks, holder: `pod-${i}` }), name: 'startup-migrations', build,
    seed: () => runStartupMigrations({ steps, settings, log: quiet }), retryMs: 1, sleep, renewMs: 1_000_000,
  }))
  const first = await Promise.all(rollout('build-1').map((run) => run.settled))
  assert.equal(first.filter((out) => out.ran).length, 1, 'one server runs them')
  assert.equal(slates.finds.length, 3, 'slates scanned once per rollout, not 72 times')
  assert.equal(presentations.finds.length, 1)
  assert.deepEqual([...settings.flags.keys()].sort(), [LIBRARY_MIGRATION, 'migration:infographic-native-001', 'migration:slate-created-001'])
  // the next build: the flagged ones cost a findOne each, only the unflagged look runs (by its index, below)
  const doneBefore = settings.calls.done
  const second = await Promise.all(rollout('build-2').map((run) => run.settled))
  assert.equal(second.filter((out) => out.ran).length, 1)
  assert.equal(slates.finds.length, 3, 'no slates scan on the next build')
  assert.equal(presentations.finds.length, 2)
  assert.equal(settings.calls.done - doneBefore, 3)
})

test('a step that always fails runs once per rollout, not once per server, and again at the next build', async () => {
  const locks = libraryCollection()
  const settings = settingsStore()
  const slates = recordingSlates()
  const steps = [
    { id: 'infographic-native', flag: 'migration:infographic-native-001', run: async () => { await slates.find({ 'options.infographic.v': 1 }).toArray(); return { failed: ['slate-9'] } }, finished: (report) => !report.failed.length },
  ]
  const sleep = () => new Promise((resolve) => setImmediate(resolve))
  const rollout = (build) => Array.from({ length: 24 }, (_, i) => seedOnce({
    lease: createStartupLease({ locks, holder: `pod-${i}` }), name: 'startup-migrations', build,
    seed: () => runStartupMigrations({ steps, settings, log: quiet }), retryMs: 1, sleep, renewMs: 1_000_000,
  }))
  const first = await Promise.all(rollout('build-1').map((run) => run.settled))
  assert.equal(first.filter((out) => out.ran).length, 1, 'one server runs it; the other 23 do not run it again one after another')
  assert.equal(slates.finds.length, 1)
  assert.equal(settings.flags.has('migration:infographic-native-001'), false, 'not flagged: it did not finish')
  await Promise.all(rollout('build-2').map((run) => run.settled))
  assert.equal(slates.finds.length, 2, 'the next build tries it again')
})

test('the infographic look a failed run repeats reads slates by a sparse index on its selector', () => {
  const spec = ALL_INDEXES.map(toSpec).find((row) => row.collection === 'slates' && row.name === 'infographic_slates')
  assert.ok(spec, 'declared in server/indexes')
  assert.deepEqual(spec.key, { 'options.infographic.v': 1 })
  assert.equal(spec.options.sparse, true)
  const source = read('web/app/server/migrations/infographic-native.mjs')
  assert.match(source, /slates\.find\(\{ 'options\.infographic\.v': 1 \}/)
})

test('the step that looks every build reads styled decks by a declared index covering its selector', async () => {
  const { STYLED_DECKS } = await import('../web/app/server/migrations/slate-style-001.mjs')
  const spec = ALL_INDEXES.map(toSpec).find((row) => row.name === 'styled_decks_unworn')
  assert.ok(spec, 'declared in server/indexes')
  assert.equal(spec.collection, 'slatePresentations')
  assert.deepEqual(spec.key, { 'deck.version': 1 })
  // a partial index is used only when the query implies its filter: STYLED_DECKS asks for style.id to exist
  assert.deepEqual(spec.options.partialFilterExpression, { 'style.id': { $exists: true } })
  assert.deepEqual(STYLED_DECKS['style.id'], spec.options.partialFilterExpression['style.id'])
  assert.ok('deck.version' in STYLED_DECKS)
})

test('infographic-native reports a slate that failed, so its flag is not written', async () => {
  const { migrateInfographicSlates } = await import('../web/app/server/migrations/infographic-native.mjs')
  const slates = { find: () => ({ toArray: async () => [{ _id: 's1', shareId: 'x' }] }) }
  const saveCore = { save: async () => { throw new Error('conflict') } }
  const report = await migrateInfographicSlates({ slates, saveCore, log: quiet })
  assert.deepEqual(report.failed, ['s1'])
})
