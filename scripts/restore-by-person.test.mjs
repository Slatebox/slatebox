// A person puts a version back from the Versions panel: one statement to the server (versions.putBack), which writes the
// version from its own store, keeps the slate as it was right before, and gives the restore its number (slate-versions/core.mjs).
import { withoutWords } from '../web/app/server/edit-receipts.mjs'
import { RUN_WORDS_MS } from '../web/app/imports/api/common/slate-operation-runs.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import './meteor-stubs.mjs' // (scripts/meteor-mutations.test.mjs takes guards out of what is loaded after it)
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { restoreOf } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { canonicalSecurity } from '../web/app/imports/api/common/security/model.mjs'
import { protectedOptions } from '../web/app/imports/api/common/protected-options.mjs'
import { MAKERS_WORDS } from '../web/app/imports/api/common/makers-words.mjs'
import { wordsUnder } from '../web/app/server/replaced-values.mjs'

const { createSlateVersions, VERSION_WORDS } = await import('../web/app/server/slate-versions/core.mjs')
const { slatesVersionsPutBack } = await import('../web/app/server/actions/slate-versions.mjs')
const { wordsFor } = await import('../web/app/server/slate-versions/words-for.mjs')
const { putBackBy } = await import('../web/app/server/slate-versions/restored.mjs')
const { awayNotice } = await import('../web/app/imports/api/client/restoredAway.mjs')

const note = (id, text) => ({ options: { id, text, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } })
const clone = (value) => structuredClone(value)
const TALK = { v: 1, state: 'done', said: 'the owner\'s first words' }

function makeWorld({ role = null, lands = null, people = null, classSlate = false } = {}) {
  let slate = {
    _id: 'slate-1', shareId: 'demo', userId: 'owner', projectId: 'p1', orgId: people ? 'team' : null, revision: 3, recentTouches: [], sharingRevision: 1,
    options: { id: 'slate-1', name: 'Now', containerStyle: { backgroundColor: '#fff' }, startTalk: TALK, up: { shareId: 'above' }, creationBrief: 'the brief', searchText: 'now' },
    nodes: [note('a', 'Now'), note('new', 'Added since')],
  }
  const holds = (conditions) => Object.entries(conditions).every(([path, value]) => (path.split('.').reduce((at, key) => at?.[key], slate) ?? null) === (value ?? null))
  const put = (path, value) => { const keys = path.split('.'); const last = keys.pop(); keys.reduce((at, key) => (at[key] ??= {}), slate)[last] = clone(value) }
  const events = []
  const cut = { after: false }
  const slates = {
    findOne: async (query) => (holds(query) ? clone(slate) : null),
    updateOne: async (query, update) => {
      const other = lands
      lands = null // eslint-disable-line no-param-reassign
      other?.(slate)
      if (!holds(query)) return { matchedCount: 0 }
      for (const [path, value] of Object.entries(update.$set ?? {})) put(path, value)
      for (const [path, value] of Object.entries(update.$inc ?? {})) put(path, (path.split('.').reduce((at, key) => at?.[key], slate) ?? 0) + value)
      if (cut.after) throw new Error('connection lost')
      if (update.$push) slate.recentTouches = [...slate.recentTouches, ...clone(update.$push.recentTouches.$each)].slice(update.$push.recentTouches.$slice)
      return { matchedCount: 1 }
    },
  }
  const rows = [
    { _id: 'v1', slateId: 'slate-1', userId: 'owner', snapshot: JSON.stringify({ options: { id: 'x', name: 'Then', isPublic: true, creationBrief: 'an older brief', startTalk: { v: 1 } }, nodes: [note('a', 'Then')] }), created: new Date(1000) },
    { _id: 'm1', slateId: 'slate-1', userId: 'manager', snapshot: JSON.stringify({ options: { name: 'Then' }, nodes: [note('a', 'Then')] }), created: new Date(1000) },
  ]
  const match = (query) => (row) => Object.entries(query).every(([key, value]) => {
    if (key === '$or') return value.some((one) => match(one)(row))
    if (value && Object.hasOwn(value, '$exists')) return (key in row) === value.$exists
    if (value && Object.hasOwn(value, '$ne')) return row[key] !== value.$ne
    if (value && Object.hasOwn(value, '$gte')) return row[key] >= value.$gte
    return (value?.$in ?? [value]).includes(row[key] ?? null)
  })
  const failing = { keep: false }
  const snapshots = {
    find: async (query, { skip, limit }) => rows.filter(match(query)).sort((a, b) => b.created - a.created).slice(skip, skip + limit),
    count: async (query) => rows.filter(match(query)).length,
    findOne: async (query) => rows.find(match(query)) ?? null,
    keep: async (row) => { if (failing.keep) throw new Error('disk'); const at = rows.findIndex(({ _id }) => _id === row._id); if (at < 0) rows.push(row); else rows[at] = row },
    drop: async (_id) => { const at = rows.findIndex((row) => row._id === _id); if (at >= 0) rows.splice(at, 1) },
    words: async (query, limit) => rows.filter(match(query)).sort((a, b) => b.created - a.created).slice(0, limit),
    setWords: async ({ _id, turn = null }, words) => { const row = rows.find((one) => one._id === _id); if ((row?.turn ?? null) !== turn) return false; Object.assign(row, { words, turn: (turn ?? 0) + 1 }); return true },
  }
  const runs = []
  const outside = new Set()
  let clock = 5000
  const core = createSlateSaveCore({ slates, events: { insertOne: async (row) => events.push(row), findOne: async ({ slateId, revision, saves: name, 'actor.userId': who }) => events.find((row) => row.slateId === slateId && row.revision > revision.$gt && row.saves?.includes(name) && row.actor.userId === who) ?? null }, now: () => clock })
  const slateVersions = createSlateVersions({
    snapshots, runs: { insertOne: async (run) => runs.push(run) }, now: () => (clock += 1), saveCore: core,
    saves: async (slateId, { before, since }) => { if (failing.saves) throw new Error('no log'); return events.filter((row) => row.slateId === slateId && row.revision < before && typeof row.at === typeof since && row.at >= since) /* (as MongoDB compares: a time in ms with a time in ms) */ },
    projectRoleOf: async (_slate, { userId }) => (userId === 'manager' ? 'manager' : userId === 'editor' ? 'editor' : role), // eslint-disable-line no-nested-ternary
    projectCan: (one, right) => right === 'snapshotSlates' && ['manager', 'owner'].includes(one),
    savedBy: async (slateId, revisions) => events.filter((row) => row.slateId === slateId && revisions.includes(row.revision)).map(({ revision, actor }) => ({ revision, actor })),
    mayHaveWords: people ? wordsFor({ findUser: async (id) => people[id] ?? null, classSlates: { onClassSlate: async () => classSlate } }) : async (userId) => !outside.has(userId),
  })
  const signed = { s1: { shareId: 'demo', json: JSON.stringify({ format: 'slatebox.slate', slate: { options: { name: 'Signed' }, nodes: [note('a', 'Signed')], security: {} } }) }, other: { shareId: 'elsewhere', json: '{}' } }
  const edits = new Set(['owner', 'manager', 'editor'])
  const deps = {
    slateVersions,
    resolveSlateForUser: async (_shareId, userId) => ({ slate: clone(slate), canRead: true, canEdit: edits.has(userId) }),
    attestations: { contentFor: async (_principal, id) => signed[id] },
  }
  const putBack = (userId, input, kind = 'person') => {
    const principal = { kind, userId }
    const ctx = { deps, inPage: true, projectKey: null }
    return (async () => slatesVersionsPutBack.handler(principal, { shareId: 'demo', ...input }, { ...ctx, resource: await slatesVersionsPutBack.load(principal, { shareId: 'demo', ...input }, ctx) }))()
  }
  const list = (userId) => slateVersions.list({ kind: 'person', userId }, clone(slate), { canEdit: edits.has(userId) })
  // someone saves a change of one note or one setting, `ago` ms before what comes next
  const saves = async (userId, set, ago) => { await core.save({ slateId: 'slate-1', actor: { kind: 'person', userId }, source: 'canvas', build: (current) => ({ set: set(current) }) }); clock += ago }
  // what the server answers `userId` at the next opening (methods/slates.js putBackSince), and the line that is shown
  const opens = async (userId, since = 0) => {
    const last = async (slateId, from, not) => runs.filter((run) => run.restored.all > from && run.userId !== not).at(-1) ?? null
    const putBack = await putBackBy({ last, findUser: async (id) => people?.[id] ?? null, keptSince: (viewer, one, from) => slateVersions.keptSince({ kind: 'person', userId: viewer._id }, one, from) }, clone(slate), people?.[userId] ?? null, since)
    return { putBack, line2: putBack && awayNotice(putBack).line2 }
  }
  const words = async (userId, canEdit = true) => (await slateVersions.wordsOf({ kind: 'person', userId }, clone(slate), canEdit)).flatMap((row) => row.words.map(({ id, text }) => [id, text]))
  return { core, slateVersions, signed, opens, words, outside, saves, cut, rows, runs, events, edits, failing, putBack, list, slate: () => slate, kept: () => rows.filter((row) => row.kept === 'before') }
}
const ID = 'restore-aaaaaaaaaa'

test('a receipt without its words still says that a version was put back, and names no word of it', async () => {
  const world = makeWorld()
  await world.putBack('owner', { versionId: 'v1', restoreId: ID, differs: ['mine'] })
  const [run] = world.runs, later = withoutWords(run)
  assert.deepEqual([later.restored, later.plan], [run.restored, undefined])
  assert.ok(Math.abs(run.wordsUntil - new Date(run.createdAt) - RUN_WORDS_MS) < 1000)
  assert.doesNotMatch(JSON.stringify(later), /Then|Now|Added since/)
})
test('a version is put back by one statement: its number, what open pages are told, and the slate as it was', async () => {
  const world = makeWorld()
  const done = await world.putBack('owner', { versionId: 'v1', restoreId: ID, differs: ['mine'] })
  const { options, nodes } = world.slate()
  assert.deepEqual([nodes.map((one) => one.options.text), options.name], [['Then'], 'Then'])
  assert.deepEqual([done.ok, done.all, done.before], [true, restoreOf(options.collabBaseline), world.kept()[0]._id])
  assert.ok(done.all > 0)
  // a setting the version does not have goes, as when its page drew it; never the maker's words, who sees it, or where it hangs
  assert.deepEqual([options.containerStyle, options.creationBrief, options.isPublic, options.startTalk, options.up], [null, 'the brief', undefined, TALK, { shareId: 'above' }])
  // open pages: what the store changed, and what looked different where it was pressed
  assert.deepEqual([world.runs.length, world.runs[0].restored.all, world.runs[0].restored.notes, world.runs[0].restored.removed], [1, done.all, ['a', 'mine'], ['new']])
  const [before] = world.kept()
  assert.deepEqual([before.userId, before.slateId], ['owner', 'slate-1'])
  assert.deepEqual(JSON.parse(before.snapshot).nodes.map((one) => one.options.text), ['Now', 'Added since'])
})

// Every one of both lists, by name: who sees the slate, whose it is, where it hangs, and the maker's own words to the agent.
for (const way of ['a recent one', 'a signed-off one']) for (const has of [true, false]) test(`a version, ${way}, changes none of the settings a save leaves alone and none of the maker's words, ${has ? 'whatever the slate has there' : 'and brings none where the slate has none'}`, async () => {
  const names = [...new Set([...protectedOptions, ...MAKERS_WORDS])]
  assert.ok(protectedOptions.size > 5 && MAKERS_WORDS.length > 0)
  const world = makeWorld(), then = Object.fromEntries(names.map((name) => [name, { v: 1, then: name }]))
  const { options } = world.slate()
  for (const name of names) if (has) options[name] = { v: 1, now: name }; else delete options[name]
  const before = clone(options), version = { options: { ...then, name: 'Then', containerStyle: { backgroundColor: '#000' } }, nodes: [note('a', 'Then')] }
  world.rows.push({ _id: 'all', slateId: 'slate-1', userId: 'owner', snapshot: JSON.stringify(version), created: new Date(1500) })
  world.signed.all = { shareId: 'demo', json: JSON.stringify({ format: 'slatebox.slate', slate: { ...version, security: {} } }) }
  await world.putBack('owner', { ...(way === 'a recent one' ? { versionId: 'all' } : { attestationId: 'all' }), restoreId: ID })
  const after = world.slate().options
  assert.deepEqual([after.name, after.containerStyle], ['Then', { backgroundColor: '#000' }], 'the version is back')
  for (const name of names) assert.deepEqual(after[name] ?? null, before[name] ?? null, name)
  assert.doesNotMatch(JSON.stringify(world.runs), /"then"/, 'nor are open pages told any')
})

test('the whole slate from before words of theirs went: theirs to put back while they may edit it and are in its team, never in a list for an agent, and the slate as it is now is kept first', async () => {
  const world = makeWorld()
  const words = (_id, userId) => ({ _id, slateId: 'slate-1', userId, kept: 'words', words: [{ id: 'a', text: 'Mine', at: 1 }], snapshot: JSON.stringify({ options: { name: 'Then' }, nodes: [note('a', 'Mine')] }), created: new Date(2000) })
  world.rows.push(words('w1', 'owner'), words('w2', 'editor'))
  assert.deepEqual((await world.list('owner')).versions.map((one) => one.versionId), ['v1'])
  const no = { message: 'That version was not found.' }
  await assert.rejects(world.putBack('manager', { versionId: 'w2', restoreId: ID }), no)
  await assert.rejects(world.putBack('owner', { versionId: 'w1', restoreId: ID }, 'agent'), no)
  world.outside.add('editor')
  await assert.rejects(world.putBack('editor', { versionId: 'w2', restoreId: ID }), no)
  world.outside.clear()
  world.edits.delete('editor')
  await assert.rejects(world.putBack('editor', { versionId: 'w2', restoreId: ID }), /no longer edit/)
  world.edits.add('editor')
  assert.equal(world.slate().revision, 3)
  await world.putBack('editor', { versionId: 'w2', restoreId: ID })
  assert.deepEqual(world.slate().nodes.map((one) => one.options.text), ['Mine'])
  assert.deepEqual(world.kept().map((row) => [row.userId, JSON.parse(row.snapshot).nodes.map((one) => one.options.text)]), [['editor', ['Now', 'Added since']]])
})

test('the slate as it was right before holds a save that landed at the last moment, and only that', async () => {
  const world = makeWorld({ lands: (slate) => { slate.nodes.push(note('late', 'Ana, at the last moment')); slate.revision += 1 } })
  await world.putBack('owner', { versionId: 'v1', restoreId: ID })
  assert.equal(world.kept().length, 1)
  assert.deepEqual(JSON.parse(world.kept()[0].snapshot).nodes.map((one) => one.options.id), ['a', 'new', 'late'])
})

const says = (text) => (current) => ({ nodes: current.nodes.map((one) => (one.options.id === 'a' ? note('a', text) : one)) })

test('whoever put it back learns that it replaced what someone else saved just before, and nothing more', async () => {
  const world = makeWorld()
  await world.saves('ana', says('Ana, a second ago'), 1000)
  const done = await world.putBack('owner', { versionId: 'v1', restoreId: ID })
  assert.equal(done.others, true)
  assert.ok(!JSON.stringify(done).includes('Ana'), 'no words and no name')
  // (and the slate as it was has it)
  assert.equal(JSON.parse(world.kept()[0].snapshot).nodes[0].options.text, 'Ana, a second ago')
  const setting = makeWorld()
  await setting.saves('ana', () => ({ 'options.name': 'Ana renamed it' }), 1000)
  assert.equal((await setting.putBack('owner', { versionId: 'v1', restoreId: ID })).others, true)
})

test('it says nothing of their own changes, of older ones they had seen, or of what the version left as it was', async () => {
  const asked = async (prepare) => {
    const world = makeWorld()
    await prepare(world)
    const done = await world.putBack('owner', { versionId: 'v1', restoreId: ID })
    assert.equal(done.ok, true)
    return 'others' in done
  }
  assert.equal(await asked((world) => world.saves('owner', says('my own'), 1000)), false)
  assert.equal(await asked((world) => world.saves('ana', says('a while ago'), 11_000)), false)
  assert.equal(await asked((world) => world.saves('ana', says('Then'), 1000)), false, 'she had put the same words there')
  // (her window has another size, which goes along with whatever she saves: here, a note the version leaves as it is)
  assert.equal(await asked((world) => world.saves('ana', () => ({ 'options.viewPort': { originalWidth: 1200, originalHeight: 700 } }), 1000)), false, 'the size of a window')
  // (a log that cannot be read takes nothing from the restore)
  assert.equal(await asked(async (world) => { await world.saves('ana', says('Ana'), 1000); world.failing.saves = true }), false)
})

test('no version of the slate as it was, no restore; and a restore that fails leaves none', async () => {
  const world = makeWorld()
  world.failing.keep = true
  await assert.rejects(world.putBack('owner', { versionId: 'v1', restoreId: ID }), { status: 503, message: VERSION_WORDS.notKept })
  assert.deepEqual([world.slate().revision, world.slate().options.name, world.runs.length], [3, 'Now', 0])
  world.failing.keep = false
  const gone = makeWorld({ lands: (slate) => { slate.sharingRevision = 2 } })
  await assert.rejects(gone.putBack('manager', { versionId: 'm1', restoreId: ID }), { status: 404 })
  assert.deepEqual([gone.kept(), gone.slate().options.name], [[], 'Now'])
})

test('the connection to the store is lost as the restore is written: the slate as it was stays kept', async () => {
  const world = makeWorld()
  world.cut.after = true
  await assert.rejects(world.putBack('owner', { versionId: 'v1', restoreId: ID }), /connection lost/)
  assert.deepEqual([world.slate().options.name, world.kept().length], ['Then', 1])
})

test('sent twice it counts once, also after so many saves since that the slate itself does not remember it', async () => {
  const world = makeWorld()
  await world.putBack('owner', { versionId: 'v1', restoreId: ID })
  for (let i = 0; i < 70; i += 1) await world.saves('ana', says(`Ana ${i}`), 1000) // eslint-disable-line no-await-in-loop
  const { revision } = world.slate()
  assert.equal((await world.putBack('owner', { versionId: 'v1', restoreId: ID })).repeated, true)
  assert.deepEqual([world.slate().revision, world.slate().nodes[0].options.text, world.runs.length], [revision, 'Ana 69', 1])
})

test('sent twice it counts once, also after somebody changed the slate since', async () => {
  const world = makeWorld()
  const first = await world.putBack('owner', { versionId: 'v1', restoreId: ID })
  world.slate().nodes[0].options.text = 'Ana, after it'
  const again = await world.putBack('owner', { versionId: 'v1', restoreId: ID })
  assert.deepEqual([again.ok, again.repeated, again.all, world.slate().nodes[0].options.text, world.runs.length, world.kept().length], [true, true, first.all, 'Ana, after it', 1, 1])
})

test('nobody\'s version of before holds the owner\'s own talk or where the slate hangs, and the slate keeps both', async () => {
  for (const [who, input] of [['owner', { versionId: 'v1' }], ['manager', { versionId: 'm1' }], ['editor', { attestationId: 's1' }]]) {
    const world = makeWorld()
    await world.putBack(who, { ...input, restoreId: ID }) // eslint-disable-line no-await-in-loop
    const { options } = JSON.parse(world.kept()[0].snapshot)
    assert.deepEqual([options.name, options.creationBrief, 'startTalk' in options, 'up' in options, 'searchText' in options, 'isPublic' in options], ['Now', 'the brief', false, false, false, false], who)
    assert.deepEqual([world.slate().options.startTalk, world.slate().options.up], [TALK, { shareId: 'above' }], who)
  }
})

test('an editor puts back a signed-off version, and then sees and may use the slate as it was, for as long as they may edit', async () => {
  const world = makeWorld()
  await assert.rejects(world.list('editor').then(({ versions }) => { assert.deepEqual(versions, []); return world.putBack('editor', { versionId: 'v1', restoreId: ID }) }), { status: 404 })
  const done = await world.putBack('editor', { attestationId: 's1', restoreId: ID })
  assert.deepEqual([world.slate().options.name, world.slate().security.changed], ['Signed', world.slate().revision])
  world.rows.push({ _id: 'e1', slateId: 'slate-1', userId: 'editor', snapshot: '{}', created: new Date(1) }) // (one of an undo, from when they managed it)
  assert.deepEqual((await world.list('editor')).versions.map(({ versionId }) => versionId), [done.before])
  await assert.rejects(world.putBack('editor', { versionId: 'e1', restoreId: `${ID}-2` }), { status: 404 })
  await assert.rejects(world.putBack('manager', { versionId: done.before, restoreId: `${ID}-3` }), { status: 404 })
  await world.putBack('editor', { versionId: done.before, restoreId: `${ID}-4` })
  assert.deepEqual(world.slate().nodes.map((one) => one.options.text), ['Now', 'Added since'])
  world.edits.delete('editor')
  await assert.rejects(world.list('editor'), { status: 403 })
  await assert.rejects(world.putBack('editor', { versionId: done.before, restoreId: `${ID}-5` }), { status: 403 })
})

test('a signed-off version was signed without the questions people sent from their phones: those on the slate now stay, results are the signed ones', async () => {
  const world = makeWorld()
  world.signed.asked = { shareId: 'demo', json: JSON.stringify({ format: 'slatebox.slate', slate: { options: { name: 'Signed' }, nodes: [note('a', 'Signed'), note('rqroom123-q1', 'Reworded, so signed')], security: {} } }) }
  world.slate().nodes.push(note('rqroom123-q1', 'Reworded again'), note('rqroom123-q9', 'Asked since'))
  await world.putBack('editor', { attestationId: 'asked', restoreId: ID })
  assert.deepEqual(world.slate().nodes.map((one) => one.options.text), ['Signed', 'Reworded, so signed', 'Asked since'])
  assert.ok(!world.runs[0].restored.removed.includes('rqroom123-q9'), 'no page is told that it went')
})

test('a signed-off version replaces the security properties, and the slate as it was brings them back', async () => {
  const world = makeWorld()
  const mine = { v: 1, notes: { a: { kind: 'process', owner: 'Ops' } }, lines: {} }
  world.slate().security = { ...mine, changed: 2 }
  const props = () => { const { changed: _changed, ...rest } = world.slate().security; return rest }
  const before = canonicalSecurity(mine)
  assert.ok(Object.keys(before.notes).length, 'the properties are ones a slate can hold')
  const first = await world.putBack('owner', { attestationId: 's1', restoreId: ID, differs: [] })
  assert.deepEqual(props().notes, {})
  await world.putBack('owner', { versionId: first.before, restoreId: `${ID}2`, differs: [] })
  assert.deepEqual([props(), world.slate().security.changed], [before, world.slate().revision])
  // an ordinary version leaves them as they are, and says nothing of them
  const third = await world.putBack('owner', { versionId: 'v1', restoreId: `${ID}3`, differs: [] })
  assert.deepEqual(props(), before)
  assert.equal('security' in JSON.parse(world.rows.find(({ _id }) => _id === third.before).snapshot), false)
})
test('a signed-off version of another slate, both kinds at once, or none, is not put back', async () => {
  const world = makeWorld()
  await assert.rejects(world.putBack('owner', { attestationId: 'other', restoreId: ID }), { status: 404 })
  await assert.rejects(world.putBack('owner', { attestationId: 's1', versionId: 'v1', restoreId: ID }), { status: 400 })
  await assert.rejects(world.putBack('owner', { restoreId: ID }), { status: 400 })
  assert.equal(world.slate().options.name, 'Now')
})

test('a guest puts back a version of a slate of theirs, as they may today', async () => {
  const world = makeWorld()
  assert.deepEqual(slatesVersionsPutBack.principals, ['person', 'guest'])
  assert.equal((await world.putBack('owner', { versionId: 'v1', restoreId: ID }, 'guest')).ok, true)
})

// The page's side of it (api/client/putBack.mjs).
const { differsFrom, putBack, PUT_BACK_WORDS, restoreDoor } = await import('../web/app/imports/api/client/putBack.mjs')
const { drewOwnVersion, isOwnRun, isOwnVersion } = await import('../web/app/imports/api/client/ownRuns.mjs')
function pressed({ save = async () => {}, send = null, slow = 0, online = () => true, draws = true, waits = () => {} } = {}) {
  let clock = 0
  const did = []
  const slate = { shareId: 'demo', options: { collabBaseline: { id: 's', t: 1, c: 0 } } }
  const how = {
    which: { versionId: 'v1' }, version: { nodes: [note('a', 'Then')] }, exported: () => ({ options: {}, nodes: [note('a', 'Now'), note('b', 'New')] }),
    save: async () => { did.push('save'); clock += slow; await save() },
    send: async (input) => { did.push(input); if (send) return send(input); if (draws) slate.options.collabBaseline = { id: 's', t: 9, c: 0, k: 'restored_9', all: 9 }; return { all: 9, revision: 4 } },
    behind: (all) => did.push(['behind', all]), connected: online, newId: () => ID, now: () => clock, wait: async (ms) => { clock += ms; waits(clock) },
  }
  return { slate, did, put: () => putBack(slate, how) }
}

test('the page saves its own changes first, then says once which version, and what looks different here, by name only', async () => {
  const { slate, did, put } = pressed()
  assert.equal((await put()).all, 9)
  assert.deepEqual(did, ['save', { shareId: 'demo', versionId: 'v1', restoreId: ID, differs: ['a', 'b'] }])
  assert.deepEqual([isOwnVersion(slate, 9), isOwnVersion(slate, 8), await isOwnRun(slate, { revision: 4 }), await isOwnRun(slate, { revision: 5 })], [true, false, true, false])
  assert.deepEqual(differsFrom({ nodes: [note('a', 'x'), note('gone', 'y')] }, { nodes: [note('a', 'x')] }), ['gone'])
  assert.deepEqual(differsFrom({ nodes: [note('a', 'x')] }, { nodes: [note('a', 'x')] }), [])
})

test('what changed on the page between the press and the answer is said when the version took it away, and only then', async () => {
  const place = (id, text, xPos) => { const one = note(id, text); one.options.xPos = xPos; return one }
  // `meanwhile`: the page as the answer comes; `after`: as it is once the version is drawn
  const asked = async (meanwhile, after) => {
    const slate = { shareId: 'demo', options: {} }
    let nodes = [place('a', 'Now', 0), place('b', 'Now', 0)]
    const { replaced } = await putBack(slate, {
      which: { versionId: 'v1' }, version: { nodes: [place('a', 'Then', 0), place('b', 'Now', 0)] }, exported: () => ({ options: {}, nodes }),
      save: async () => {}, connected: () => true, newId: () => ID, now: () => 0,
      send: async () => { nodes = meanwhile; return { all: 9, revision: 4 } }, wait: async () => { nodes = after; slate.options.collabBaseline = { k: 'restored_9', t: 9, all: 9 } },
    })
    return replaced
  }
  const then = [place('a', 'Then', 0), place('b', 'Now', 0)]
  assert.equal(await asked([place('a', 'Now', 0), place('b', 'Now', 500)], then), true)
  assert.equal(await asked([place('a', 'Now', 0), place('b', 'Now', 0), place('new', 'Mine', 0)], then), true, 'a note made meanwhile')
  assert.equal(await asked([place('a', 'Now', 0), place('b', 'Now', 0)], then), false, 'what was there at the press is what they chose to replace')
  assert.equal(await asked([place('a', 'Now', 0), place('b', 'Now', 500)], [place('a', 'Then', 0), place('b', 'Now', 500)]), false, 'it is still there')
})

test('what they did while a restore waited for their undo is said too when the version took it away', async () => {
  const slate = { shareId: 'demo', options: {}, undoRedo: { isRestoring: true } }
  let nodes = [note('a', 'Now')]
  const { replaced } = await putBack(slate, {
    which: { versionId: 'v1' }, version: { nodes: [note('a', 'Then')] }, exported: () => ({ options: {}, nodes }), save: async () => {}, connected: () => true, newId: () => ID, now: () => 0,
    send: async () => { slate.options.collabBaseline = { k: 'restored_9', t: 9, all: 9 }; return { all: 9, revision: 4 } },
    wait: async () => { if (slate.undoRedo.isRestoring) { nodes = [note('a', 'Typed while it waited')]; slate.undoRedo.isRestoring = false } else nodes = [note('a', 'Then')] },
  })
  assert.equal(replaced, true)
})

test('a note that came back, or went, between the press and the version counts for all that the version changed in it', async () => {
  // `then`: the page at the press; `before` and `after`: right before and right after the version was drawn on it
  const asked = async (then, before, after) => {
    const slate = { shareId: 'demo', options: {} }
    const { replaced } = await putBack(slate, {
      which: { versionId: 'v1' }, version: { nodes: after }, exported: () => ({ options: {}, nodes: then }), save: async () => {}, connected: () => true, newId: () => ID, now: () => 0, wait: async () => {},
      send: async () => {
        slate.options.collabBaseline = { k: 'restored_9', t: 9, all: 9 }
        drewOwnVersion(slate, { all: 9, before: { options: {}, nodes: before }, after: { options: {}, nodes: after } })
        return { all: 9, revision: 4 }
      },
    })
    return replaced
  }
  const [a, mine, theirs] = [note('a', 'Then'), note('b', 'My words'), note('b', 'The words of the version')]
  assert.equal(await asked([a], [a, mine], [a, theirs]), true, 'their Undo brought the note back, and the version has other words in it')
  assert.equal(await asked([a, mine], [a, theirs], [a]), true, 'words changed in a note the version does not have')
  assert.equal(await asked([a], [a, mine], [a, mine]), false, 'the note came back and stayed as it was')
  assert.equal(await asked([a], [a, mine], [note('a', 'Other'), mine]), false, 'the version changed another note')
})

// (the room can bring the version first; the slate as it was is drawn once more then, so that the version is this person's own step)
test('the answer waits for the drawing to end, also when the page goes back for a moment, and a second look at the version forgets nothing', async () => {
  const mark = (all) => ({ k: `restored_${all}`, t: all, all })
  const slate = { shareId: 'demo', options: { collabBaseline: mark(5) } }
  const [then, before, after] = [[note('a', 'Now')], [note('a', 'Typed since')], [note('a', 'Then')]]
  let looks = 0
  const { replaced } = await putBack(slate, {
    which: { versionId: 'v1' }, version: { nodes: after }, exported: () => ({ options: {}, nodes: slate.options.collabBaseline.all === 9 ? after : then }), save: async () => {}, connected: () => true, newId: () => ID, now: () => 0,
    send: async () => { slate.options.collabBaseline = mark(9); return { all: 9, revision: 4 } },
    wait: async () => {
      looks += 1
      if (looks === 1) slate.options.collabBaseline = mark(5)
      if (looks === 3) slate.options.collabBaseline = mark(9)
      if (looks === 5) { drewOwnVersion(slate, { all: 9, before: { options: {}, nodes: before }, after: { options: {}, nodes: after } }); drewOwnVersion(slate, { all: 9 }) }
    },
  })
  assert.equal(looks >= 5, true, 'it did not wait')
  assert.equal(replaced, true)
})

test('nothing is asked for where it could not hold: offline, own changes not saved, or pressed more than ten seconds ago', async () => {
  for (const [how, words] of [
    [{ online: () => false }, 'offline'],
    [{ save: async () => { throw new Error('refused') } }, 'notSaved'],
    [{ slow: 10_001 }, 'late'],
  ]) {
    const { did, put } = pressed(how)
    await assert.rejects(put(), { message: PUT_BACK_WORDS[words] }) // eslint-disable-line no-await-in-loop
    assert.equal(did.some((one) => one.restoreId), false, words)
    if (words === 'offline') assert.deepEqual(did, [], 'not even a save, which would wait for the connection')
  }
  assert.equal((await pressed({ slow: 9_900 }).put()).all, 9)
})

// Said after the version, they would count as done on it, and go over it on every page.
test('a restore never ends without a word: read in the panel, or told as a notice where the panel was closed; one at a time', async () => {
  const shown = [], told = []
  let place = 'the signed-off list', fail
  const door = restoreDoor({ waits: (is) => shown.push(is), where: () => place, tell: (notice) => told.push(notice.text) })
  const failing = () => new Promise((_, no) => { fail = no })
  // (a signed-off version is read from the server first: that failing is a failed restore too)
  let first = door(failing)
  assert.equal(await door(async () => assert.fail('a second press')), false)
  assert.deepEqual(shown, [true])
  fail(new Error('the panel reads it'))
  await assert.rejects(first, /the panel reads it/)
  assert.deepEqual([shown, told], [[true, false], []])
  for (const now of [null, 'the recent ones', 'the signed-off list, opened again']) {
    told.length = 0
    place = 'the signed-off list'
    first = door(failing)
    place = now
    fail({ reason: 'That version was not found.' })
    await assert.rejects(first) // eslint-disable-line no-await-in-loop
    assert.deepEqual([shown.at(-1), told], [false, ['That version was not found.']], String(now))
  }
  assert.equal(await door(async () => {}), true, 'and the next one goes')
})

test('an undo or a style of theirs that is still being drawn is finished and saved first; one that never ends means no version', async () => {
  const { asOwnStep } = await import('../web/app/imports/api/client/replaceSlate.mjs')
  for (const kind of ['undo', 'style']) for (const ends of [3000, Infinity]) {
    const { slate, did, put } = pressed({ waits: (clock) => { if (clock >= ends && !did.length) { did.push('drawn'); end() } } })
    let end = () => { slate.undoRedo.isRestoring = false }
    slate.undoRedo = { isRestoring: kind === 'undo' }
    if (kind === 'style') asOwnStep(slate, () => new Promise((done) => { end = done }))
    if (ends < Infinity) {
      assert.equal((await put()).all, 9) // eslint-disable-line no-await-in-loop
      assert.deepEqual(did.slice(0, 2), ['drawn', 'save'], kind)
    } else {
      await assert.rejects(put(), { message: PUT_BACK_WORDS.stillDrawing }) // eslint-disable-line no-await-in-loop
      assert.deepEqual(did, [], 'nothing saved, nothing asked for')
    }
  }
})

test('an undo asked for while the save before a restore is on its way is finished and saved too', async () => {
  const { slate, did, put } = pressed({ save: async () => { if (saves++ === 0) slate.undoRedo.isRestoring = true }, waits: () => { slate.undoRedo.isRestoring = false } })
  let saves = 0
  slate.undoRedo = { isRestoring: false }
  assert.equal((await put()).all, 9)
  assert.deepEqual(did.map((one) => one.restoreId ? 'asked' : one), ['save', 'save', 'asked'])
})

test('no answer is not taken for a no, the server\'s refusal is said in its words, and a version that does not come is asked for', async () => {
  const lost = pressed({ send: async () => { throw Object.assign(new Error('x'), { error: 'invocation-failed' }) } })
  await assert.rejects(lost.put(), { message: PUT_BACK_WORDS.unknown })
  assert.equal(lost.did.filter((one) => one.restoreId).length, 1, 'never sent again by itself')
  await assert.rejects(pressed({ send: async () => { throw Object.assign(new Error('no'), { error: 'forbidden', reason: 'You can no longer edit this slate.' }) } }).put(), { reason: 'You can no longer edit this slate.' })
  const away = pressed({ draws: false })
  await assert.rejects(away.put(), { message: PUT_BACK_WORDS.notDrawn })
  assert.deepEqual(away.did.at(-1), ['behind', 9])
})

// A save whose page never knew what it went over (native-slate-save.mjs): the slate as it was is kept for whoever wrote it.
const { createSlateVersions: versionsOf } = await import('../web/app/server/slate-versions/core.mjs')
function keeper({ may = () => true, actors, at = 10_000_000, saveCore = undefined }) {
  const kept = []
  const faults = []
  const crossing = []
  const clock = { now: at }
  const lately = (query) => kept.filter((row) => row.userId === query.userId && row.kept === query.kept && (!query.created || row.created >= query.created.$gte)).reverse()
  const versions = versionsOf({
    now: () => clock.now, saveCore, projectRoleOf: async () => null, projectCan: () => false, onError: (error) => faults.push(error.message),
    mayHaveWords: async (userId) => may(userId),
    savedBy: async (_slate, revisions) => { if (revisions.includes(9)) throw new Error('no log'); return revisions.filter((revision) => actors[revision]).map((revision) => ({ revision, actor: actors[revision] })).reverse() },
    snapshots: {
      count: async (query) => lately(query).length, keep: async (row) => { kept.push(row) }, findOne: async ({ _id }) => kept.find((row) => row._id === _id) ?? null,
      words: async (query, limit) => lately(query).slice(0, limit).map(({ snapshot, ...row }) => row),
      setWords: async ({ _id, turn = null }, words) => { const row = kept.find((one) => one._id === _id); if (crossing.length) Object.assign(row, crossing.shift()); if ((row.turn ?? null) !== turn) return false; Object.assign(row, { words, turn: (turn ?? 0) + 1 }); return true },
    },
  })
  return { versions, kept, faults, clock, crossing }
}
const WROTE = { 1: { kind: 'person', userId: 'ben' }, 2: { kind: 'agent', userId: 'cy' }, 3: { kind: 'guest', userId: null }, 4: { kind: 'person', userId: 'ana' }, 5: { kind: 'guest', userId: 'gus' }, 6: { kind: 'person', userId: 'cy' } }
const touched = (revisions, texts = { a: 'Ben wrote this' }) => ({ _id: 's', shareId: 'demo', options: {}, nodes: Object.entries(texts).map(([id, text]) => note(id, text)), recentTouches: Object.entries(revisions).map(([id, revision]) => ({ revision, properties: [[id, 'options.text']] })) })

test('words that go are kept for the person who wrote them, with the slate as it was: never for the one who saved, an agent or a guest, and a fault stops nothing', async () => {
  const { versions, kept, faults } = keeper({ actors: WROTE })
  await versions.keepFor(touched({ a: 1 }), ['a'], 'ana')
  assert.deepEqual(kept.map(({ userId, slateId, kept: why, words, snapshot }) => [userId, slateId, why, words.map(({ id, text }) => [id, text]), JSON.parse(snapshot).nodes[0].options.text]), [['ben', 's', 'words', [['a', 'Ben wrote this']], 'Ben wrote this']])
  for (const revision of [2, 3, 4, 5, 9]) await versions.keepFor(touched({ a: revision }), ['a'], 'ana') // eslint-disable-line no-await-in-loop
  assert.deepEqual([kept.length, faults], [1, ['no log']])
})
test('... each has only their own words of it, and nobody who may not have them', async () => {
  const both = { a: 'Ben wrote this', b: 'Cy wrote that' }
  const all = keeper({ actors: WROTE })
  await all.versions.keepFor(touched({ a: 1, b: 6 }, both), ['a', 'b'], 'ana')
  assert.deepEqual(all.kept.map(({ userId, words }) => [userId, words.map(({ text }) => text)]).sort(), [['ben', ['Ben wrote this']], ['cy', ['Cy wrote that']]])
  const some = keeper({ actors: WROTE, may: (userId) => userId !== 'cy' })
  await some.versions.keepFor(touched({ a: 1, b: 6 }, both), ['a', 'b'], 'ana')
  assert.deepEqual(some.kept.map(({ userId }) => userId), ['ben'])
})
test('it says which notes\' words are kept: none for a guest, a student or an agent, none past twenty an hour, none on a fault', async () => {
  const both = { a: 'Ben wrote this', b: 'Cy wrote that' }
  const all = keeper({ actors: WROTE })
  assert.deepEqual((await all.versions.keepFor(touched({ a: 1, b: 6 }, both), ['a', 'b'], 'ana')).sort(), ['a', 'b'])
  const some = keeper({ actors: WROTE, may: (userId) => userId !== 'cy' })
  assert.deepEqual(await some.versions.keepFor(touched({ a: 1, b: 6 }, both), ['a', 'b'], 'ana'), ['a'])
  for (const revision of [2, 3, 4, 5, 9]) assert.deepEqual(await all.versions.keepFor(touched({ a: revision }), ['a'], 'ana'), [], `${revision}`) // eslint-disable-line no-await-in-loop
  const often = keeper({ actors: WROTE })
  const said = []
  for (let i = 0; i < 21; i += 1) { often.clock.now += 121_000; said.push((await often.versions.keepFor(touched({ a: 1 }), ['a'], 'ana')).length) } // eslint-disable-line no-await-in-loop
  assert.deepEqual([said.slice(0, 20).every((one) => one === 1), said[20]], [true, 0])
})
test('one note typed on letter by letter does not push another note\'s words out, and two servers at once lose none', async () => {
  const { versions, kept, clock, crossing } = keeper({ actors: WROTE })
  const say = async (id, text) => { clock.now += 1000; return versions.keepFor(touched({ [id]: 1 }, { [id]: text }), [id], 'ana') }
  await say('a', 'Ben wrote this')
  const long = 'x'.repeat(70)
  for (let i = 1; i <= 70; i += 1) await say('b', long.slice(0, i)) // eslint-disable-line no-await-in-loop
  assert.deepEqual([kept.length, kept[0].words.map(({ id, text }) => [id, text.length])], [1, [['a', 14], ['b', 70]]])
  // another server puts words in between this one's reading and writing
  crossing.push({ words: [...kept[0].words, { id: 'c', text: 'from elsewhere' }], turn: 900 })
  assert.deepEqual(await say('d', 'and here'), ['d'])
  assert.deepEqual(kept[0].words.map(({ id }) => id), ['a', 'b', 'c', 'd'])
  // never written: said so
  crossing.push(...[901, 902, 903, 904, 905].map((turn) => ({ turn: turn * 10 })))
  assert.deepEqual(await say('e', 'lost'), [])
})
test('whoever opens the slate again is told which words of theirs went meanwhile: of each note still there the last, and only theirs to edit', async () => {
  const may = { ben: true }
  const { versions, clock } = keeper({ actors: WROTE, may: (id) => may[id] ?? false, saveCore: { nameOwner: (_id, { userId }) => `as ${userId}` } })
  const goes = async (texts) => { clock.now += 200_000; await versions.keepFor({ ...touched(Object.fromEntries(Object.keys(texts).map((id) => [id, 1])), texts), revision: 1 }, Object.keys(texts), 'ana') }
  await goes({ a: 'Ben, first', b: 'Beside it' })
  await goes({ a: 'Ben, last', c: 'On a note that goes' })
  const now = (texts, touches = []) => ({ ...touched({}, texts), recentTouches: touches.map(([id, by], i) => ({ revision: i + 1, properties: [[id, 'options.text']], savesBy: `as ${by}` })) })
  const gone = async (slate, userId = 'ben', kind = 'person') => (await versions.wordsGone({ kind, userId }, slate)).map(({ id, text }) => [id, text])
  assert.deepEqual(await gone(now({ a: 'Ana', b: 'Ana too' })), [['a', 'Ben, last'], ['b', 'Beside it']])
  assert.deepEqual(await gone(now({ a: 'Ben, last, and more', b: 'Ana too' })), [['b', 'Beside it']], 'on their note again')
  assert.deepEqual(await gone(now({ a: 'Ben, again', b: 'Ana too' }, [['a', 'ana'], ['a', 'ben'], ['b', 'ana']])), [['b', 'Beside it']], 'written over by themselves since')
  assert.deepEqual(await gone(now({ a: 'Ana', b: 'Ana too' }, [['a', 'ben'], ['a', 'ana']])), [['a', 'Ben, last'], ['b', 'Beside it']])
  assert.deepEqual([await gone(now({ a: 'Ana' }), 'ana'), await gone(now({ a: 'Ana' }), 'ben', 'agent'), await gone(now({ a: 'Ana' }), null)], [[], [], []], 'nobody else, and no agent of theirs')
  may.ben = false
  assert.deepEqual(await gone(now({ a: 'Ana' })), [], 'no longer in the team')
})
test('their own later writing counts however many saves came after it, and an answer counts in every browser', async () => {
  const actors = { ...WROTE, 80: { kind: 'person', userId: 'ben', passedOn: true }, 90: { kind: 'person', userId: 'ana' } }
  const { versions, kept } = keeper({ actors, saveCore: { nameOwner: (_id, { userId }) => `as ${userId}` } })
  await versions.keepFor({ ...touched({ a: 1 }, { a: 'Ben, first' }), revision: 10 }, ['a'], 'ana')
  const slate = (revision, by) => ({ ...touched({}, { a: 'Ana' }), revision, recentTouches: by.map(([at, who, id = 'a', more = {}]) => ({ revision: at, properties: [[id, 'options.text']], savesBy: `as ${who}`, ...more })) })
  const gone = async (...given) => (await versions.wordsGone({ kind: 'person', userId: 'ben' }, slate(...given))).map(({ text }) => text)
  assert.deepEqual(await gone(11, [[9, 'ben'], [10, 'ben'], [11, 'ana']]), ['Ben, first'])
  assert.deepEqual(await gone(13, [[11, 'ana'], [12, 'ben'], [13, 'ana']]), [], 'they wrote anew, and she wrote on')
  assert.deepEqual(await gone(12, [[11, 'ana'], [12, 'ben', 'b']]), ['Ben, first'], 'in another note')
  assert.deepEqual(await gone(12, [[11, 'ana'], [12, 'ben', 'a', { words: [{ id: 'a', at: [1, 1], heard: [], second: true }] }]]), ['Ben, first'], 'her words, passed on by their page')
  // the slate remembers its last saves only: the log says whether they saved anything since
  assert.deepEqual(await gone(90, [[90, 'ana']]), ['Ben, first'])
  actors[70] = { kind: 'person', userId: 'ben' }
  assert.deepEqual(await gone(90, [[90, 'ana']]), [])
  delete actors[70]
  const { printOf } = await import('../web/app/imports/api/common/word-times.mjs')
  for (const said of [null, 'x', [], [['a', printOf('something else')]], [['b', printOf('Ben, first')]], [null]]) await versions.wordsSaid({ kind: 'person', userId: 'ben' }, slate(11, []), said) // eslint-disable-line no-await-in-loop
  await versions.wordsSaid({ kind: 'person', userId: 'ana' }, slate(11, []), [['a', printOf('Ben, first')]])
  assert.deepEqual(await gone(11, [[11, 'ana']]), ['Ben, first'], 'nobody has answered for them')
  await versions.wordsSaid({ kind: 'person', userId: 'ben' }, slate(11, []), [['a', printOf('Ben, first')]])
  assert.deepEqual(await gone(11, [[11, 'ana']]), [])
  assert.equal(kept[0].words[0].text, 'Ben, first', 'they stay in Versions')
  await versions.keepFor({ ...touched({ a: 1 }, { a: 'Ben, first' }), revision: 20 }, ['a'], 'ana')
  assert.deepEqual(await gone(21, [[21, 'ana']]), ['Ben, first'], 'the same words, lost once more')
})
test('what a version put back replaced is said with that version, not once more', async () => {
  const { versions } = keeper({ actors: WROTE, saveCore: {} })
  await versions.keepFor(touched({ a: 1 }), ['a'], 'ana', 7)
  assert.deepEqual(await versions.wordsGone({ kind: 'person', userId: 'ben' }, touched({}, { a: 'Then' })), [])
})
test('one burst of typing makes one version with all the words, said once each; twenty an hour', async () => {
  const { versions, kept, clock } = keeper({ actors: WROTE })
  for (const text of ['We', 'We meet', 'We meet at nine', 'Bring lunch']) { await versions.keepFor(touched({ a: 1 }, { a: text }), ['a'], 'ana'); clock.now += 1500 } // eslint-disable-line no-await-in-loop
  assert.equal(kept.length, 1)
  assert.deepEqual((await versions.wordsOf({ kind: 'person', userId: 'ben' }, touched({}), true))[0].words, [{ id: 'a', text: 'Bring lunch' }, { id: 'a', text: 'We meet at nine' }])
  for (let i = 0; i < 25; i += 1) { clock.now += 121_000; await versions.keepFor(touched({ a: 1 }), ['a'], 'ana') } // eslint-disable-line no-await-in-loop
  assert.equal(kept.length, 20)
  clock.now += 3_700_000
  await versions.keepFor(touched({ a: 1 }), ['a'], 'ana')
  assert.equal(kept.length, 21)
})

test('notes that were removed at once: only they come back, for a person and for an agent, and open pages are told just that', async () => {
  for (const kind of ['person', 'agent']) {
    const world = makeWorld()
    world.rows.push({ _id: 'e1', slateId: 'slate-1', kept: 'emptied', gone: ['b', 'c'], created: new Date(2000), snapshot: JSON.stringify({ options: { name: 'Then' }, nodes: [note('a', 'Then'), note('b', 'Two'), note('c', 'Three')] }) })
    // somebody else took them away and changed another a moment before, and that one looks different on the page it was pressed on
    await world.saves('owner', (current) => ({ nodes: [...current.nodes, note('b', 'Two'), note('c', 'Three')] }), 100)
    await world.saves('editor', (current) => ({ nodes: says('Ben, just now')(current).nodes.filter((one) => !['b', 'c'].includes(one.options.id)) }), 100)
    const was = clone(world.slate())
    const done = await world.putBack('owner', { versionId: 'e1', restoreId: ID, differs: ['a', 'b'] }, kind)
    const { nodes, options } = world.slate()
    assert.deepEqual(nodes.map((one) => [one.options.id, one.options.text]).sort(), [['a', 'Ben, just now'], ['b', 'Two'], ['c', 'Three'], ['new', 'Added since']])
    // (the words it is found by follow the notes)
    const settings = (one) => ({ ...one, collabBaseline: null, searchText: null, searchIndex: null })
    assert.deepEqual(settings(options), settings(was.options), 'no setting changes')
    assert.deepEqual([done.notesBack, done.others], [true, undefined], 'nothing of anybody was replaced')
    const [run] = world.runs
    assert.deepEqual([[...run.restored.notes].sort(), run.restored.removed, run.restored.notesBack, run.plan.operations[0].notesBack], [['b', 'c'], [], true, true])
    // the slate as it was is kept, as before every restore
    assert.deepEqual(JSON.parse(world.kept()[0].snapshot).nodes.map((one) => one.options.id), ['a', 'new'])
  }
})

test('who may only edit the slate finds no such version, and puts none back', async () => {
  const world = makeWorld()
  world.rows.push({ _id: 'e1', slateId: 'slate-1', kept: 'emptied', gone: ['b'], created: new Date(2000), snapshot: JSON.stringify({ options: {}, nodes: [note('b', 'Two')] }) })
  assert.deepEqual((await world.list('editor')).versions, [])
  await assert.rejects(world.putBack('editor', { versionId: 'e1', restoreId: ID }), { message: 'That version was not found.' })
})

// Words a restored version replaced are kept for whoever wrote them, and the line at their next opening says so only then.
const member = (_id, more = {}) => ({ _id, orgId: 'team', profile: { firstName: _id[0].toUpperCase() + _id.slice(1), lastName: 'Ode' }, ...more })
const team = () => Object.fromEntries([member('owner'), member('ana'), member('ben'), member('manager'), member('guest', { isAnonymous: true, orgId: null }), member('student', { classroom: { student: true } })].map((one) => [one._id, one]))
const IN_VERSIONS = 'Your words that were replaced are in Versions.'
const ASK_OWNER = 'If something of yours is missing, ask Owner Ode.'
const writes = (...said) => (current) => ({ nodes: [...current.nodes.filter(({ options }) => !said.some(([id]) => id === options.id)), ...said.map(([id, text]) => note(id, text))] })
const theirRows = (world) => world.rows.filter((row) => row.kept === 'words')

test('words a restored version replaced, or whose note it took away, are kept for their writer, and the line says where', async () => {
  const world = makeWorld({ people: team() })
  await world.saves('ana', writes(['a', 'Ana changed this'], ['hers', 'Ana added this']), 60_000)
  await world.putBack('owner', { versionId: 'v1', restoreId: ID })
  assert.deepEqual(world.slate().nodes.map(({ options }) => options.text), ['Then'])
  assert.deepEqual((await world.words('ana')).sort(), [['a', 'Ana changed this'], ['hers', 'Ana added this']])
  const { putBack, line2 } = await world.opens('ana')
  assert.deepEqual([putBack.kept, putBack.name, line2], [true, 'Owner Ode', IN_VERSIONS])
  // (a restore she has seen, and later one that took nothing of hers: nothing new is promised)
  assert.equal((await world.opens('ana', world.runs.at(-1).restored.all)).putBack, null)
  const seen = world.runs.at(-1).restored.all
  await world.saves('ben', writes(['ben', 'Ben added this']), 60_000)
  await world.putBack('owner', { versionId: 'v1', restoreId: 'restore-bbbbbbbbbb' })
  assert.deepEqual([(await world.opens('ana', seen)).line2, (await world.opens('ben', seen)).line2], [ASK_OWNER, IN_VERSIONS])
})

// A save of very many properties is remembered by note, or not note by note at all (slate-save-core.mjs compactTouch).
const many = Array.from({ length: 299 }, (_, i) => `m${i}`)
async function movedMany(mover, count, change = (options) => ({ ...options, xPos: options.xPos + 7, yPos: 9 })) {
  const world = makeWorld({ people: team() })
  const by = (userId, saveId, set) => world.core.save({ slateId: 'slate-1', actor: { kind: 'person', userId }, source: 'canvas', saveId, build: (current) => ({ set: set(current) }) })
  await by('manager', 'fill', writes(...many.map((id) => [id, `Note ${id}`])))
  const knows = world.slate().revision
  await by('ben', 'typed', writes(['a', "Ben's words"]))
  const which = new Set(['a', ...many.slice(0, count - 1)])
  await by(mover, 'moved', ({ nodes }) => ({ nodes: nodes.map((one) => (which.has(one.options.id) ? { ...one, options: change(one.options) } : one)) }))
  return { world, knows }
}
for (const count of [128, 129, 300]) for (const mover of ['manager', 'ana', 'owner']) {
  test(`${count} notes moved at once by ${mover} make nobody the writer: the words stay their writer's, under a save and under a version`, async () => {
    const { world, knows } = await movedMany(mover, count)
    const under = clone(world.slate())
    // Ana's page, which knew neither, writes over them
    const patch = { changed: [{ id: 'a', paths: ['options.text'], note: note('a', "Ana's") }] }
    assert.deepEqual(wordsUnder(patch, under, world.core.nameOwner('slate-1', { userId: 'ana' }), knows).map(({ options }) => options.text), ["Ben's words"])
    assert.deepEqual(await world.slateVersions.keepFor(under, ['a'], 'ana'), ['a'])
    assert.deepEqual([await world.words('ben'), await world.words(mover)], [[['a', "Ben's words"]], []])
    const other = (await movedMany(mover, count)).world
    await other.putBack('owner', { versionId: 'v1', restoreId: ID })
    assert.deepEqual([await other.words('ben'), await other.words(mover)], [[['a', "Ben's words"]], []])
    assert.equal((await other.opens('ben')).line2, IN_VERSIONS)
  })
}

test('whoever wrote very many notes at once is not mixed up with the writer before: nobody is given the words of another', async () => {
  const { world } = await movedMany('manager', 300, (options) => ({ ...options, text: `${options.text} again` }))
  await world.putBack('owner', { versionId: 'v1', restoreId: ID })
  assert.deepEqual(await world.words('ben'), [])
})

test('words a page passed on as a teammate\'s are kept for nobody, and count as somebody else\'s where a version took them', async () => {
  for (const who of ['ana', 'owner']) {
    const world = makeWorld({ people: team() })
    await world.core.save({ slateId: 'slate-1', actor: { kind: 'person', userId: who, passesOn: true }, source: 'canvas', build: (current) => ({ set: writes(['a', 'A teammate wrote this'])(current) }) }) // eslint-disable-line no-await-in-loop
    const done = await world.putBack('owner', { versionId: 'v1', restoreId: ID }) // eslint-disable-line no-await-in-loop
    assert.deepEqual([theirRows(world), done.others], [[], true], who)
  }
})

test('kept words are shown by their version only to whoever wrote them, while they may edit the slate; never to a guest, also one whose slate it is', async () => {
  const world = makeWorld({ people: team() })
  await world.saves('ana', writes(['a', 'Ana changed this']), 60_000)
  await world.putBack('owner', { versionId: 'v1', restoreId: ID })
  const [{ _id }] = theirRows(world)
  const shows = async (userId, canEdit) => Boolean(await world.slateVersions.withWords({ kind: 'person', userId }, world.slate(), _id, canEdit))
  assert.deepEqual([await shows('ana', true), await shows('ana', false), await shows('ana', undefined), await shows('owner', true), await shows('ben', true)], [true, false, false, false, false])
  world.rows.find((row) => row._id === _id).userId = 'guest'
  world.slate().userId = 'guest'
  assert.equal(await shows('guest', true), false)
})

test('nothing was kept: the line says who, and whom to ask', async () => {
  // replaced, but longer ago than the slate's last saves say
  const old = makeWorld({ people: team() })
  await old.saves('ana', writes(['a', 'Ana changed this']), 1000)
  for (let i = 0; i < 64; i += 1) await old.saves('ben', writes(['b', `Ben ${i}`]), 1000) // eslint-disable-line no-await-in-loop
  await old.putBack('owner', { versionId: 'v1', restoreId: ID })
  assert.deepEqual([await old.words('ana'), (await old.opens('ana')).line2], [[], ASK_OWNER])
  assert.deepEqual([await old.words('ben'), (await old.opens('ben')).line2], [[['b', 'Ben 63']], IN_VERSIONS])
  // only moved, or the version holds her words too
  const same = makeWorld({ people: team() })
  await same.saves('ana', (current) => ({ nodes: current.nodes.map((one) => (one.options.id === 'a' ? { ...one, options: { ...one.options, text: 'Then', xPos: 90 } } : one)) }), 1000)
  await same.putBack('owner', { versionId: 'v1', restoreId: ID })
  assert.deepEqual([theirRows(same), (await same.opens('ana')).line2], [[], ASK_OWNER])
})

test('a guest, a student and anybody on a class slate: nothing is kept, and the line promises nothing', async () => {
  for (const [who, more] of [['guest', {}], ['student', {}], ['ana', { classSlate: true }]]) {
    const world = makeWorld({ people: team(), ...more })
    await world.saves(who, writes(['a', 'Words of theirs']), 1000) // eslint-disable-line no-await-in-loop
    await world.putBack('owner', { versionId: 'v1', restoreId: ID }) // eslint-disable-line no-await-in-loop
    const { putBack, line2 } = await world.opens(who) // eslint-disable-line no-await-in-loop
    assert.deepEqual([theirRows(world), await world.words(who), putBack.kept, line2.includes('Versions')], [[], [], undefined, false], who) // eslint-disable-line no-await-in-loop
  }
})

test('a writer who left the team since, or may no longer edit the slate, sees nothing of it', async () => {
  const people = team()
  const world = makeWorld({ people })
  await world.saves('ana', writes(['a', 'Ana changed this']), 1000)
  await world.putBack('owner', { versionId: 'v1', restoreId: ID })
  assert.deepEqual(await world.words('ana', false), [])
  people.ana = member('ana', { orgId: 'elsewhere' })
  const { putBack, line2 } = await world.opens('ana')
  assert.deepEqual([await world.words('ana'), putBack.kept, line2.includes('Versions')], [[], undefined, false])
})

test('two writers: each has the words they wrote last, and nobody the other\'s', async () => {
  const world = makeWorld({ people: team() })
  // in one note, one after the other: what the version replaced is Ben's
  await world.saves('ana', writes(['a', 'Ana was here']), 1000)
  await world.saves('ben', writes(['a', 'Ben wrote instead']), 1000)
  await world.saves('ana', writes(['hers', 'Only from Ana']), 1000)
  await world.putBack('owner', { versionId: 'v1', restoreId: ID })
  assert.deepEqual([await world.words('ana'), await world.words('ben'), await world.words('manager')], [[['hers', 'Only from Ana']], [['a', 'Ben wrote instead']], []])
  assert.deepEqual([(await world.opens('ana')).line2, (await world.opens('ben')).line2, (await world.opens('manager')).line2], [IN_VERSIONS, IN_VERSIONS, ASK_OWNER])
  const alone = makeWorld({ people: team() })
  await alone.saves('ana', writes(['a', 'Ana was here']), 1000)
  await alone.saves('ben', writes(['a', 'Ben wrote instead']), 1000)
  await alone.putBack('owner', { versionId: 'v1', restoreId: ID })
  assert.deepEqual([await alone.words('ana'), (await alone.opens('ana')).line2], [[], ASK_OWNER])
})

test('whoever restored wrote the words: they have the slate as it was, no second copy and no line; a fault in keeping stops no restore', async () => {
  const world = makeWorld({ people: team() })
  await world.saves('owner', writes(['a', 'The owner changed this']), 1000)
  await world.putBack('owner', { versionId: 'v1', restoreId: ID })
  assert.deepEqual([theirRows(world), (await world.opens('owner')).putBack, world.kept().map(({ userId }) => userId)], [[], null, ['owner']])
  const failing = makeWorld({ people: team() })
  await failing.saves('ana', writes(['a', 'Ana changed this']), 1000)
  Object.defineProperty(failing.events, 'filter', { value: () => { throw new Error('no log') } })
  const done = await failing.putBack('owner', { versionId: 'v1', restoreId: ID })
  assert.deepEqual([done.ok, failing.slate().nodes[0].options.text, theirRows(failing), (await failing.opens('ana')).line2], [true, 'Then', [], ASK_OWNER])
})
