import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { onlyOpened as rule } from '../web/app/imports/api/common/only-opened.mjs'
import { BESIDE, hiddenSlateIds, withoutHidden } from '../web/app/server/slates-opened/hidden.mjs'
import { createOpenedRows } from '../web/app/server/slates-opened/rows.mjs'
import { createDeletedSlates } from '../web/app/server/deleted-slates/core.mjs'
import { defaultContainerStyle, presetContainerStyle } from '../web/app/imports/api/common/slateBackground.mjs'
import { askUnsaved, talkKey, talkedHere, unsavedKeys, unsavedSince } from '../web/app/imports/api/common/unsaved-here.mjs'
import { createOpenedChangesPublisher } from '../web/app/server/slates-opened/changes.mjs'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { PAGE_FIELDS, saveBaseOf, savePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { libraryCollection } from './library-test-stores.mjs'

// Every visit to /new left an "Untitled slate" in My slates (2026-12-21). One made by just opening a new-slate
// page is left out of its owner's lists until something is done on it. When in doubt it shows.

const read = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const row = { _id: 'k1', userId: 'u1' }
const onlyOpened = (slate, mark = row) => rule(slate, mark)
const blank = (over = {}, options = {}) => ({
  _id: 'i1', userId: 'u1', orgId: 'o1', shareId: 'k1', created: 1, lastSaved: 2, nodes: [], revision: 2,
  recentTouches: [{ revision: 2, properties: [], fields: ['options.collabBaseline'], saves: ['a'], savesBy: 'x' }],
  options: { id: 'i1', name: 'Untitled slate', description: '', isPrivate: true, isPublic: false, isUnlisted: false, containerStyle: defaultContainerStyle(), defaultLineColor: '#333', viewPort: { zoom: 1 }, searchName: 'u un', ...options }, ...over,
})

test('a slate a new-slate page made, with nothing done on it, is left out', () => {
  assert.equal(onlyOpened(blank()), true)
  assert.equal(onlyOpened(blank({ revision: 1, recentTouches: [] })), true)
})

// as the running app stored one (local build of dd539ae33, 2026-12-21), opened, then opened again in a narrower window
const REAL = {
  id: '65824aeeeb', name: 'Untitled slate', description: '', shareId: 'k1', enabled: true, followMe: true, mindMapMode: true, autoResizeNodesBasedOnText: false, showbirdsEye: true, showMultiSelect: true,
  showZoom: true, showUndoRedo: true, isPublic: false, isUnlisted: false, isPrivate: true, allowCollaboration: true, defaultLineColor: '#333', layoutType: 'manual', disableAutoLayoutOfManuallyPositionedNodes: false,
  huddleType: 'audio', huddleEnabled: false, tags: [], templateMarkdown: '', templatePrompt: '', ai: {},
  viewPort: { allowDrag: true, useInertiaScrolling: true, showGrid: false, snapToObjects: true, originalWidth: 1096, originalHeight: 836, zoom: { r: 1 } },
  containerStyle: { width: 'auto', height: 'auto', backgroundColor: '#ffffff', backgroundImage: null, backgroundSize: 'cover', backgroundEffect: null, prevBackgroundColor: 'transparent', backgroundColorAsGradient: false, backgroundGradientType: 'radial', backgroundGradientColors: ['#ffffff', '#f0f0f0', '#e1e1e1', '#d2d2d2', '#c3c3c3'], backgroundGradientStrategy: 'shades' },
  searchName: 'Unt Unti', searchDescription: '', searchText: '', collabBaseline: null,
}
test('one as the running app stores it is left out, on its first save and once opened again', () => {
  const real = (more) => ({ _id: 'i1', userId: 'u1', shareId: 'k1', created: 1, lastSaved: 2, nodes: [], options: REAL, revision: 1, recentTouches: [], ...more })
  assert.equal(onlyOpened(real()), true)
  assert.equal(onlyOpened(real({ revision: 2, recentTouches: [{ revision: 2, properties: [], fields: ['options.viewPort'], saves: ['s'], savesBy: 'u1' }] })), true)
  for (const [key, value] of [['ai', { prompt: 'x' }], ['tags', ['a']], ['templatePrompt', 'x'], ['layoutType', { val: 'dot' }], ['followMe', false]]) assert.equal(onlyOpened(real({ options: { ...REAL, [key]: value } })), false, key)
})

// The page's own saves, through the server's save as it runs: a field a save comes to keep for itself is met here, not on a
// list in this test (roomTime came after the rule, and leaving the page put the slate back in My slates: 2026-12-25).
const saving = () => {
  const slates = libraryCollection()
  const saveCore = createSlateSaveCore({ slates, events: libraryCollection(), now: () => 5 })
  const deps = { slates, saveCore, access: libraryCollection(), guestViews: libraryCollection(), now: 5, rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false, denied: () => new Error('save-denied') }
  let base = null, held = { shareId: 'k1', nodes: [], options: { ...REAL } }, at = 0
  return {
    stored: () => slates.findOne({ _id: REAL.id }),
    async save(change = () => {}) {
      held = structuredClone(held); change(held); at += 1
      await saveNativeSlate(deps, { _id: 'u1' }, { slate: held, ...(base && { patch: savePatch(base, held, null) }), fields: PAGE_FIELDS, roomTime: at > 1 ? at * 10 : 0, saveId: `s${at}`, loadGuard: 1, nativeConversationRevision: 0 })
      base = saveBaseOf(held)
    },
  }
}
test('left, opened again in another window size and left again, one stays out; the first thing done on it shows it', async () => {
  const page = saving()
  const shows = async () => !onlyOpened(await page.stored())
  const look = (width) => (slate) => { slate.options.viewPort = { ...slate.options.viewPort, originalWidth: width, zoom: { r: width / 1000 } } }
  await page.save()
  assert.equal(await shows(), false, 'its first save')
  for (const width of [900, 390, 1440]) { await page.save(look(width)); assert.equal(await shows(), false, `looked at ${width} wide`) }
  assert.ok((await page.stored()).revision > 1 && Object.hasOwn(await page.stored(), 'roomTime'), 'the looks were saved, and what a save keeps for itself with them')
  await page.save((slate) => { slate.nodes.push({ options: { id: 'n', text: '' }, relationships: { associations: [] } }) })
  assert.equal(await shows(), true, 'an empty note')
  await page.save((slate) => { slate.nodes.pop() })
  assert.equal(await shows(), true, 'and it stays once it was worked on')
  const named = saving()
  await named.save(); await named.save((slate) => { slate.options.name = 'Plan' }); await named.save((slate) => { slate.options.name = 'Untitled slate' })
  assert.equal(onlyOpened(await named.stored()), false, 'a name given and taken back')
})

test('anything done on it shows it', () => {
  const touched = (touch) => blank({ revision: 3, recentTouches: [...blank().recentTouches, { revision: 3, properties: [], fields: [], ...touch }] })
  for (const [what, slate] of [
    ['a note', blank({ nodes: [{ options: { id: 'n' } }] })],
    ['a note added and taken away', touched({ properties: [['n', '*']] })],
    ['a big change remembered as everything', touched({ all: true })],
    ['a new name', blank({}, { name: 'Plan' })],
    ['a new name, and the old one back', touched({ fields: ['options.name'] })],
    ['a description', blank({}, { description: 'x' })],
    ['a background chosen before its first save', blank({}, { containerStyle: { ...defaultContainerStyle(), backgroundColor: '#fee' } })],
    ['placed under another slate', blank({}, { up: { shareId: 'above' } })],
    ['given a level by a recipe', blank({}, { level: 'context' })],
    ['a style', blank({}, { styleOriginal: {} })],
    ['made as a picture', blank({}, { staticImage: 'https://x' })],
    ['a setting changed', blank({}, { showZoom: false })],
    ['a setting', touched({ fields: ['options.containerStyle'] })],
    ['shared by its link', blank({}, { isUnlisted: true, isPrivate: false })],
    ['sharing opened once', blank({ sharingRevision: 1 })],
    ['a workshop board', blank({ creative: {} })],
    ['a drawing', blank({ nativeCanvasDrawing: {} })],
    ['a talk with the agent', blank({ nativeConversationRevision: 1 })],
    ['put in a project', blank({ projectId: 'p' })],
    ['something this rule does not know', blank({ newThing: 1 })],
    ['saves it no longer remembers', blank({ revision: 80 })],
  ]) assert.equal(onlyOpened(slate), false, what)
})

test('a field that is missing shows it', () => {
  for (const key of ['shareId', 'nodes', 'revision', 'recentTouches', 'options']) { const slate = blank(); delete slate[key]; assert.equal(onlyOpened(slate), false, key) }
  for (const key of ['name', 'isPrivate', 'containerStyle']) { const slate = blank(); delete slate.options[key]; assert.equal(onlyOpened(slate), false, key) }
  assert.equal(onlyOpened(null), false)
  assert.equal(rule(blank(), undefined), false)
  assert.equal(onlyOpened(blank({ recentTouches: [{ revision: 2 }] })), false)
})

test('one made any other way always shows, blank or not: only the page that was just opened says so, and a copy of one is not one', () => {
  assert.equal(onlyOpened(blank({ shareId: 'k2' })), false, 'a copy, at its own address')
  assert.equal(onlyOpened(blank({ userId: 'u2' })), false, "someone else's")
  assert.match(read('imports/ui/pages/GetStarted.jsx'), /const opened = !live && !goal && !params\.get\('projectId'\)\n[\s\S]*generateShareId, \{ opened \}\)/)
  assert.match(read('server/methods/slates.js'), /if \(shareId && opts\?\.opened === true\) await openedRows\.mark\(shareId, user\._id\)/)
  for (const f of ['imports/ui/pages/AIPassthrough.jsx', 'imports/ui/components/ai/AISettings.jsx', 'imports/api/client/offlineCanvas.js', 'imports/api/common/prepAISlate.js']) assert.doesNotMatch(read(f), /opened: true|\{ opened \}/, f)
})

const store = (rows) => ({
  gone: [],
  find: (query) => ({ toArray: async () => rows.filter((r) => Object.entries(query).every(([k, v]) => (v?.$in ? v.$in.includes(r[k]) : r[k] === v))) }),
  distinct: async (field, query) => rows.filter((r) => query[field].$in.includes(r[field])).map((r) => r[field]),
  async deleteMany({ _id }) { this.gone.push(..._id.$in) },
})

test('the ids left out: one with a comment or an edit shows and is forgotten, one not saved yet is not, and a failed read hides nothing', async () => {
  const opened = store([row, { _id: 'k2', userId: 'u1' }, { _id: 'k3', userId: 'u1' }, { _id: 'unsaved', userId: 'u1' }])
  const slates = store([blank(), blank({ _id: 'i2', shareId: 'k2' }), blank({ _id: 'i3', shareId: 'k3', nodes: [{}] }), blank({ _id: 'i4', shareId: 'k4' })])
  assert.deepEqual(await hiddenSlateIds({ opened, slates, collection: () => store([]) }, 'u1'), ['i1', 'i2'])
  assert.deepEqual(opened.gone, ['k3'])
  assert.deepEqual(await hiddenSlateIds({ opened, slates, collection: (name) => store(name === 'comments' ? [{ slateId: 'i2' }] : []) }, 'u1'), ['i1'])
  assert.deepEqual(await hiddenSlateIds({ opened, slates, collection: () => store([]) }, 'u2'), [])
  // words only that person's browser has: shown, and for good
  opened.gone.length = 0
  assert.deepEqual(await hiddenSlateIds({ opened, slates, collection: () => store([]) }, 'u1', { unsaved: ['k1', 'not-mine'] }), ['i2'])
  assert.ok(opened.gone.includes('k1'))
  const loud = console.error; console.error = () => {}
  assert.deepEqual(await hiddenSlateIds({ opened, slates: { find() { throw new Error('down') } }, collection: () => store([]) }, 'u1'), [])
  console.error = loud
  assert.deepEqual(withoutHidden([]), [])
  assert.deepEqual(withoutHidden(['a']), [{ _id: { $nin: ['a'] } }])
})

test('My slates, its count, its search and slates.list use the one rule; the list and its count ask with the same query', () => {
  const list = read('server/methods/slates.js')
  // where every answer about a list starts: its slates, how many there are, and the tags with their counts
  const query = list.slice(list.indexOf('async function listQuery('), list.indexOf('const inOrder = '))
  assert.match(query, /if \(opts\.type === 'mine'\) query\.push\(\.\.\.withoutHidden\(await hiddenIds\(user\._id, \{ unsaved: unsavedKeys\(opts\.unsaved\) \}\)\)\)\n  return query\n\}/)
  assert.equal(list.match(/await listQuery\(/g).length, 2)
  assert.match(read('server/actions/mount.js'), /scope === 'project' \|\| scope === 'team' \? \[\] : withoutHidden\(await hiddenIds\(userId\)\)/)
})

test('a slate with words waiting on this device is named as My slates asks, and asked for again when they came a moment later', async () => {
  assert.deepEqual(await askUnsaved(async () => ['k1', 'k1', 'k2']), ['k1', 'k2'])
  assert.deepEqual(await askUnsaved(async () => { throw new Error('no store') }), [], 'the list still comes')
  assert.deepEqual(await askUnsaved(() => new Promise(() => {}), { wait: 5 }), [])
  assert.deepEqual(unsavedKeys([{ $ne: 1 }, 7, '', 'k', 'x'.repeat(101)]), ['k'])
  assert.deepEqual(unsavedKeys('k'), [])
  assert.equal(unsavedKeys(Array.from({ length: 999 }, (_, i) => `k${i}`)).length, 200)
  assert.equal(unsavedSince(['k1'], ['k1']), false)
  assert.equal(unsavedSince([], ['k1']), true)
  const page = read('imports/ui/components/DisplaySlates.jsx')
  assert.match(page, /const waitingHere = async \(\) => \(type === 'mine' \? \[\.\.\.await askUnsaved\(\(\) => deviceSlates\.waitingFor\(deviceUserId\(\)\)\), \.\.\.talkedHere\(\(\) => window\.localStorage, Meteor\.userId\(\)\)\] : \[\]\)/)
  assert.match(page, /unsaved\.length && \{ unsaved \}/)
  assert.match(read('imports/ui/components/slates/useSlateTags.js'), /unsaved\.length && \{ unsaved \}/, 'and the tags count it')
  assert.match(page, /\[\.\.\.new Set\(\[\.\.\.await waitingHere\(\), \.\.\.askedAgain\.current\]\)\]/, 'what was found is not lost to a slow second look')
  assert.match(page, /!unsavedSince\(unsaved, now\)\) return\n\s*askedAgain\.current = now/)
})

test('a blank slate somebody talked with Ask Slatebox on, answered in words only, shows: that conversation is in this browser alone', async () => {
  const kept = { [talkKey('u1', 'k1')]: [{ id: 'turn-20', message: 'Which board suits a launch?', reply: 'A launch plan.' }], [talkKey('u1', 'k2')]: [{ id: 'turn-10', message: 'a', reply: 'b' }, { id: 'turn-30', message: 'c', reply: 'd' }],
    [talkKey('u1', 'k3')]: [], [talkKey('u12', 'k4')]: [{ id: 'turn-40', message: 'x', reply: 'y' }], other: [{ id: 'turn-50' }] }
  const storage = Object.create({ getItem(key) { return this[key] ?? null } }, Object.fromEntries(Object.entries(kept).map(([key, turns]) => [key, { value: JSON.stringify(turns), enumerable: true }])))
  assert.deepEqual(talkedHere(() => storage, 'u1'), ['k2', 'k1'], 'theirs, the latest first; an emptied one is none')
  assert.deepEqual(talkedHere(() => storage, null), [])
  assert.deepEqual(talkedHere(() => null, 'u1'), [], 'a browser that keeps nothing')
  assert.deepEqual(talkedHere(() => { throw new Error('SecurityError') }, 'u1'), [], 'blocked storage: the list still comes')
  assert.deepEqual(await hiddenSlateIds({ opened: store([row]), slates: store([blank()]), collection: () => store([]) }, 'u1', { unsaved: unsavedKeys(talkedHere(() => storage, 'u1')) }), [])
  assert.match(read('imports/ui/components/NativeCanvasConversation.jsx'), /const historyKey = talkKey\(Meteor\.userId\(\),shareId\)\n/)
})

test('an open My slates is told at the first edit, once, and not when another blank slate is made; a new one is watched too', async () => {
  let hidden = ['a']
  let marks = null
  const watched = []
  const sent = []
  const publish = createOpenedChangesPublisher({
    hiddenIds: async () => hidden,
    watchMarks: async (_userId, on) => { marks = on; on.added('ka'); return { stop() {} } },
    watchSlates: async (ids, on) => { const one = { ids, on, stopped: false }; watched.push(one); return { stop() { one.stopped = true } } },
  })
  let stop = null
  await publish({ userId: 'u1', added: (_c, _id, f) => sent.push(f.n), changed: (_c, _id, f) => sent.push(f.n), ready() {}, onStop(fn) { stop = fn } })
  const settle = () => new Promise((r) => setTimeout(r, 10))
  assert.deepEqual(watched.map((w) => w.ids), [['ka']])
  hidden = ['a', 'b']; marks.added('kb'); await settle()
  assert.deepEqual([sent, watched.at(-1).ids, watched[0].stopped], [[0], ['ka', 'kb'], true])
  hidden = ['a']; watched.at(-1).on.changed('b'); watched.at(-1).on.changed('b'); await settle()
  assert.deepEqual(sent, [0, 1])
  stop()
  assert.equal(watched.at(-1).stopped, true)
  hidden = []; watched.at(-1).on.changed('a'); await settle()
  assert.deepEqual(sent, [0, 1])
  let ready = 0
  await publish({ userId: null, ready: () => { ready += 1 } })
  assert.equal(ready, 1)
})

test('anything kept beside the slate shows it, each kind, and each is read by an index it has', async () => {
  const opened = () => store([row])
  for (const [name, field, by] of BESIDE) {
    for (const key of by === 'both' ? ['i1', 'k1'] : [by === 'id' ? 'i1' : 'k1']) {
      const collection = (asked) => store(asked === name ? [{ [field]: key }] : [])
      assert.deepEqual(await hiddenSlateIds({ opened: opened(), slates: store([blank()]), collection }, 'u1'), [], `${name} ${key}`)
    }
  }
  const repo = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
  for (const [name, path, key] of [
    ['comments', 'web/app/server/indexes/launch.mjs', "collection: 'comments', key: { slateId: 1"], ['messages', 'web/app/server/indexes/launch.mjs', "collection: 'messages', key: { slateShareId: 1"],
    ['transcripts', 'web/app/server/indexes/publications.mjs', "['transcripts', { slateShareId: 1"], ['approvalRequests', 'web/app/server/indexes/publications.mjs', "['approvalRequests', { slateId: 1"],
    ['agentTasks', 'web/app/server/agents/agentTasks.mjs', 'createIndex({ slateId: 1'],
    ['agentSuggestions', 'web/app/server/agents/suggestions.mjs', 'createIndex({ slateId: 1'], ['rooms', 'web/app/server/rooms/core.mjs', 'rooms.createIndex({ slateId: 1'],
    ['slateEmailInvites', 'web/app/server/sharing/email-invites-meteor.js', 'invites.createIndex({ shareId: 1'],
    ['liveSessions', 'enterprise/server/live/store.mjs', 'sessions.createIndex({ slateId: 1'],
    ['designRuns', 'web/app/server/indexes/designs.mjs', "['designRuns', { boardId: 1 }"], ['mcpConnections', 'enterprise/server/meteor.js', 'McpConnections.rawCollection().createIndex({ slateId: 1'],
    ['slateWalkthroughs', 'web/app/server/walkthroughs/meteor.js', 'raw.createIndex({ slateId: 1'],
  ]) assert.ok(BESIDE.some(([n]) => n === name) && repo(path).includes(key), name)
  assert.ok(repo('web/app/server/indexes/sweeps.mjs').includes("['linkPhotos', { slateId: 1"))
  assert.ok(repo('web/app/server/indexes/shared-links.mjs').includes("['sharedLinks', { slateId: 1, on: 1 }]"))
  assert.ok(repo('web/app/server/rooms/meteor.js').includes('RoomAsks.rawCollection().createIndex({ slateId: 1'))
  for (const name of ['googleDocLinks', 'pendingChatCards']) assert.ok(repo('web/app/server/indexes/sweeps.mjs').includes(`['${name}', 'slateId']`), name)
  for (const [path, key] of [['web/app/server/indexes/sweeps.mjs', "['googleSlateFiles', 'slateId']"], ['web/app/server/indexes/sweeps.mjs', "['chatFiles', { slateId: 1 }]"], ['web/app/server/indexes/sweeps.mjs', "['aiContent', 'slateShareId']"], ['web/app/server/indexes/sweeps.mjs', "['photoLinks', { slateId: 1"],
    ['web/app/server/indexes/sound.mjs', "['slateSoundTracks', { slateId: 1 }"], ['web/app/server/attestations/store.mjs', 'attestations.createIndex({ slateId: 1'], ['enterprise/server/indexes/recipes.mjs', '[instances, { watchSlates: 1 }']]) assert.ok(repo(path).includes(key), key)
  assert.equal(BESIDE.length, 29, 'a new kind names its index here (slateSounds, slateIdeas, slateVotes, agentSlateControls and integrationSlateSettings are found by their own id)')
})

test('a private round of ideas, or a vote, on a slate with nothing else on it shows it', async () => {
  for (const name of ['slateIdeas', 'slateVotes']) {
    const collection = (asked) => store(asked === name ? [{ _id: 'i1', shareId: 'k1', round: {} }] : [])
    assert.deepEqual(await hiddenSlateIds({ opened: store([row]), slates: store([blank()]), collection }, 'u1'), [], name)
  }
})

test('a call, a presentation or a copy made of it shows it from then on: its row goes as they are made', () => {
  assert.match(read('server/methods/daily.js'), /await openedRows\.forgetSlates\(grant\)[^\n]*\n\s*await HuddleCalls\.rawCollection\(\)\.insertOne\(call\)/)
  assert.match(read('server/methods/presentations.js'), /await openedRows\.forgetSlates\(slate\)[^\n]*\n\s*presentationId = await SlatePresentations\.insertAsync\(/)
  assert.match(read('server/actions/slate-copy.mjs'), /source: 'copy', classChecked: true \}\)\n\s*await deps\.forgetOpened\?\.\(source\)/)
  assert.match(read('server/actions/mount.js'), /deps\.forgetOpened = \(slate\) => openedRows\.forgetSlates\(slate\)/)
  // no other way makes a call, or a presentation of a slate that may be blank (mount.js: the copy's own)
  const made = readdirSync(new URL('../web/app/server/', import.meta.url), { recursive: true }).filter((f) => /\.m?js$/.test(f))
  assert.deepEqual(made.filter((f) => /HuddleCalls[^\n]*\.insert/.test(read('server/' + f))), ['methods/daily.js'])
  assert.deepEqual(made.filter((f) => /SlatePresentations[^\n]*\.insert/.test(read('server/' + f))).sort(), ['actions/mount.js', 'methods/presentations.js'])
})

test("a team's own new-slate background is untouched too; another is not", async () => {
  const team = presetContainerStyle({ background: { colorValue: '#0b1f3a' } })
  const asked = []
  const hide = (style) => hiddenSlateIds({ opened: store([row]), slates: store([blank({}, { containerStyle: style })]), collection: () => store([]), teamStyle: async (orgId) => { asked.push(orgId); return team } }, 'u1')
  assert.deepEqual(await hide(team), ['i1'])
  assert.deepEqual(await hide({ ...team, backgroundColor: '#fff000' }), [])
  assert.deepEqual(asked, ['o1', 'o1'])
  assert.deepEqual(await hide(defaultContainerStyle()), ['i1'])
  assert.equal(asked.length, 2, 'not read for a plain one')
})

const kept = (start = []) => {
  let rows = [...start]
  const match = (r, q) => Object.entries(q).every(([k, v]) => (v?.$in ? v.$in.includes(r[k]) : r[k] === v))
  return {
    rows: () => rows,
    insertOne: async (r) => { rows.push(r) },
    find: (q) => { let out = rows.filter((r) => match(r, q)); const c = { sort: () => { out.sort((a, b) => b.at - a.at); return c }, skip: (n) => { out = out.slice(n); return c }, toArray: async () => out }; return c },
    bulkWrite: async (ops) => { for (const { deleteOne } of ops) rows = rows.filter((r) => !match(r, deleteOne.filter)) },
    deleteMany: async (q) => { rows = rows.filter((r) => !match(r, q)) },
    updateMany: async (q, { $set }) => { const hit = rows.filter((r) => match(r, q)); hit.forEach((r) => Object.assign(r, $set)); return { modifiedCount: hit.length } },
  }
}

test('its rows: a few per person, the oldest dropped; gone with the slate and the account; a guest’s go with their slates', async () => {
  let at = 0
  const opened = kept()
  const rows = createOpenedRows({ opened, most: 3, now: () => (at += 1) })
  for (const id of ['a', 'b', 'c', 'd', 'e']) await rows.mark(id, 'guest')
  await rows.mark('z', 'u2')
  assert.deepEqual(opened.rows().map((r) => r._id), ['c', 'd', 'e', 'z'])
  await rows.forgetSlates({ _id: 'i', shareId: 'c' })
  const slates = { find: (() => { let left = [{ _id: 'i4', shareId: 'd' }]; return () => ({ toArray: async () => left.splice(0) }) })(), updateMany: async () => {}, deleteMany: async () => {} }
  await createDeletedSlates({ deleted: { bulkWrite: async () => {} }, onRecorded: rows.forgetSlates }).removeForGood(slates, {})
  assert.deepEqual(opened.rows().map((r) => r._id), ['e', 'z'])
  assert.equal(await rows.handOver('guest', 'u1'), 1)
  await rows.forgetPerson('u1')
  assert.deepEqual(opened.rows().map((r) => r._id), ['z'])
  const lines = []
  await createOpenedRows({ opened: { insertOne: async () => { throw new Error('down') } }, log: { error: (...a) => lines.push(a) } }).mark('q', 'u1')
  assert.equal(lines.length, 1, 'said in the log, and /new opens')
})

test('a row whose removal fails once still goes; failing again is said and stops nothing', async () => {
  const opened = kept([{ _id: 'a', userId: 'u1' }, { _id: 'b', userId: 'u1' }])
  const works = opened.bulkWrite
  let failures = 1
  opened.bulkWrite = async (ops) => { if (failures-- > 0) throw new Error('not primary'); return works(ops) }
  const lines = []
  const rows = createOpenedRows({ opened, log: { error: (...a) => lines.push(a) } })
  await rows.forgetSlates({ shareId: 'a' })
  assert.deepEqual([opened.rows().map((r) => r._id), lines.length], [['b'], 0])
  failures = 2
  await rows.forgetSlates({ shareId: 'b' })
  assert.deepEqual([opened.rows().length, lines.length], [1, 1])
})

test('every way a slate or an account goes, or a guest becomes an account, says so to them', () => {
  assert.match(read('server/slates-opened/store.js'), /addRemovalHooks\(\{ accountRemoved: \(userId\) => openedRows\.forgetPerson\(userId\) \}\)/)
  assert.match(read('server/deleted-slates/meteor.js'), /onRecorded: \(rows\) => openedRows\.forgetSlates\(rows\)/)
  assert.match(read('server/trash/meteor.js'), /onTrashed: [^\n]*openedRows\.forgetSlates\(row\)/)
  assert.match(read('server/methods/guest-handover.js'), /name: 'slates'[^\n]*\n[^\n]*\n\s*\{ name: 'opened', move: \(fromId, toId\) => openedRows\.handOver\(fromId, toId\) \}/)
  assert.match(read('server/methods/pro.js'), /await openedRows\.handOver\(fromId, toId\)\.catch/)
})
