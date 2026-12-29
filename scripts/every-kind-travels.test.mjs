// Every kind of slate, through every way of moving and copying one: the team's file and back, the move to Slatebox
// Cloud, a copy, an earlier version, the library. Nothing a person made may be missing afterwards, or be something else.
// The kinds are read from the lists the app itself makes them from (the catalog, the board kinds, the courses, the
// designs, the presentations), so a new kind is sent along the day it is there. What a way leaves out on purpose is
// written below with its reason, and nothing else may be missing.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/every-kind-travels.test.mjs
process.env.SLATEBOX_3D = '1'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { after, before, test } from 'node:test'
import { catalog } from 'slateboxjs/catalog'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { WORKSHOP_BOARD_KINDS, createBudgetWorkshop, createInterviewWorkshop, createLaneWorkshop, createWorkshopMap, validateWorkshop, workshopBoardKind } from 'slateboxjs/workshops/model'
import { axisSamples, gridSamples, learnComponentKinds, planSamples } from 'slateboxjs/workshops/rules'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import { meteor } from './meteor-stubs.mjs'
import { CHILD_PATH, RUN_ENTRY, memoryCollection } from './exec-test-world.mjs'
import { createExecSystem } from '../web/app/server/exec/system.mjs'
meteor.mock('server/exec/meteor', {
  createMeteorExec: (given) => createExecSystem({ ...given, readSlate: async () => null, audienceOf: async () => 'private', childPath: CHILD_PATH, runEntry: RUN_ENTRY, log() {}, collections: { runs: memoryCollection(), confirmations: memoryCollection(), locks: memoryCollection() } }),
  ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null,
})
await import('../web/app/server/attestations/meteor.js')
await meteor.startup()
await import('../web/app/server/permissions.js')
await import('../web/app/server/methods/presentations.js')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
after(() => relaySeats.stop())
const { registry, exec } = await import('../web/app/server/actions/mount.js')
after(() => exec.pool.close())
const { teamTransfer } = await import('../web/app/server/team-export/meteor.js')
await meteor.startup()
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { builtinContent } = await import('../web/app/server/library/builtins.mjs')
const { QUIZ_TYPES, buildQuizBoard } = await import('../web/app/imports/api/common/learn/quiz.mjs')
const { SPEC_KINDS, specBoard } = await import('../web/app/imports/api/common/component-add.mjs')
const { EXERCISE_TEMPLATE_IDS, buildExerciseBoard } = await import('../web/app/imports/api/common/learn/exercises.mjs')
const { slateBoards } = await import('../web/app/imports/api/common/slate-boards.mjs')
const { LIBRARY_COURSES } = await import('../web/app/imports/api/common/learn/library-courses/index.mjs')
const { compiledCourse } = await import('../web/app/server/learn/course-pack.mjs')
const { courseSlateDoc } = await import('../web/app/server/learn/course-publish.mjs')
const { DESIGN_STARTERS } = await import('../web/app/imports/api/common/library-designs/index.mjs')
const { LIBRARY_SLATES } = await import('../web/app/imports/api/common/library-slates/index.mjs')
const { librarySlateContent } = await import('../web/app/server/library/slate-pack.mjs')
const { CATALOG_DECKS } = await import('../web/app/imports/api/common/library-decks/index.mjs')
const { LIBRARY_TALKS } = await import('../web/app/imports/api/common/library-talks/index.mjs')
const { catalogDeckContent } = await import('../web/app/server/library/catalog-decks.mjs')
const { showcasePresentations } = await import('../web/app/server/library/showcase/presentations.mjs')
const { showcaseContent } = await import('../web/app/server/library/showcase.mjs')
const { LIBRARY_INFOGRAPHICS } = await import('../web/app/imports/api/common/library-infographics/index.mjs')
const { infographicShowcaseContent } = await import('../web/app/server/library/infographic-showcase.mjs')
const { db } = meteor

// (ids as the app makes them: a word of a slate that is an id of the team is read as one)
const [OWNER, MOVER, ROOT, ELSE, TEAM, OTHER] = ['ownr', 'movr', 'root', 'else', 'team', 'othr'].map((name) => `${name}7Kq2ZpXw9Lm4T`)
const T0 = Date.parse('2026-12-01T09:00:00Z')
const board = (workshop) => ({ nodes: [], options: {}, nativeCanvasDrawing: true, creative: { revision: 3, model: { kind: 'workshop', version: 1, workshop: validateWorkshop(structuredClone(workshop)) } } })
const plainSlate = (content) => ({ nativeCanvasDrawing: true, ...content.slate })
const note = (id, more = {}) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 200, height: 80, ...more }, relationships: { associations: [] } })
const QUESTION = {
  single: { choices: ['A river', 'A hill'], answer: 0 }, truefalse: { answer: true }, multi: { choices: ['One', 'Two', 'Three'], answer: [0, 2] },
  order: { items: ['First', 'Second', 'Third'] }, match: { targets: ['Land', 'Sea'], pairs: [{ item: 'Fox', target: 'Land' }, { item: 'Cod', target: 'Sea' }] },
}
// what chat and an agent build a component from, one for each kind they can
const SPECS = {
  timeline: { title: 'Our launches', range: [2020, 2026], unit: 'year', chips: ['Beta', 'GA', 'Mobile'] },
  estimate: { title: 'How many signups in week one?', scale: 'log', min: 10, max: 100000, unit: 'number' },
  spectrum: { title: 'Ready to ship?', labels: ['Not yet', 'Ship it'] },
  rank: { title: 'What to fix first', items: ['Onboarding', 'Search', 'Billing'], top: 2 },
  tree: { title: 'Our product', root: 'Product', parents: [{ label: 'Web' }, { label: 'Mobile' }], cards: [{ label: 'Editor', under: 'Web' }, { label: 'Sync', under: 'Mobile' }] },
  pipeline: { title: 'How we ship', stations: [{ label: 'Build' }, { label: 'Review' }, { label: 'Release' }], pieces: ['Build', 'Review', 'Release'] },
}

/** Everything the app can make today: name -> { slate, deck?, comments? }. */
function everyKind() {
  const all = {}
  for (const entry of catalog) all[`component ${entry.id}`] = { slate: board(builtinContent(entry).workshop) }
  for (const [from, samples] of Object.entries({ axis: axisSamples, grid: gridSamples, plan: planSamples, sample: catalogSamples }))
    for (const [id, make] of Object.entries(samples)) all[`${from} ${id}`] = { slate: board(typeof make === 'function' ? make() : make) }
  // the boards from before the catalog, which slates still hold
  for (const [name, make] of Object.entries({ createLaneWorkshop, createWorkshopMap, createInterviewWorkshop, createBudgetWorkshop, createReleasePlan: () => ({ ...createLaneWorkshop(), kind: 'release-plan', cards: [{ id: 'c1', label: 'Beta', laneId: 'lane-1', points: 3 }] }) })) all[`board ${name}`] = { slate: board(make()) }
  for (const type of QUIZ_TYPES) for (const mode of ['practice', 'graded']) {
    assert.ok(QUESTION[type], `a new kind of question, ${type}: give it one here`)
    const { workshop, keys } = buildQuizBoard({ title: type, mode, questions: [{ type, prompt: 'Which?', explain: 'Because.', ...QUESTION[type] }] })
    all[`check ${type} ${mode}`] = { slate: board(workshop), answers: { main: keys } }
  }
  for (const kind of SPEC_KINDS) {
    assert.ok(SPECS[kind], `a new kind chat can build, ${kind}: give it its fields here`)
    all[`built ${kind}`] = { slate: board(specBoard(kind, SPECS[kind])) }
  }
  all['built rank graded'] = { slate: board(specBoard('rank', { ...SPECS.rank, graded: true })) }
  for (const name of EXERCISE_TEMPLATE_IDS) all[`exercise ${name}`] = { slate: board(buildExerciseBoard(name)) }
  // several on one slate, each with its own place, name and undo
  const [first, ...more] = catalog.map((entry) => builtinContent(entry).workshop).slice(0, 4)
  all['several components on one slate'] = { slate: { ...board(first), boardSeq: 4, boardsRevision: 6, options: { workshopOrigin: { x: 40, y: 80 } }, boards: Object.fromEntries(more.map((workshop, i) => [`b${i + 2}`, { revision: 2, model: board(workshop).creative.model, origin: { x: 0, y: 5000 * (i + 1) }, createdAt: T0 }])) } }
  for (const entry of LIBRARY_COURSES) {
    const compiled = compiledCourse(entry)
    compiled.slates.forEach((slate, i) => {
      const doc = courseSlateDoc(slate, { ids: { slateId: 'x', shareId: 'x' }, itemId: 'course', version: 1, courseId: compiled.courseId, owner: { userId: OWNER, orgId: TEAM }, now: T0, applyPlan: applyPlanToJSON, validate: validateWorkshop, compiledVersion: compiled.v })
      for (const key of ['_id', 'shareId', 'userId', 'orgId', 'created', 'lastSaved']) delete doc[key]
      all[`course ${entry.slug ?? entry.courseId ?? entry.title} ${i + 1}`] = { slate: doc }
    })
  }
  for (const entry of DESIGN_STARTERS) all[`design ${entry.slug}`] = { slate: plainSlate(librarySlateContent(entry, applyPlanToJSON)) }
  for (const entry of LIBRARY_SLATES) all[`slate ${entry.slug}`] = { slate: plainSlate(librarySlateContent(entry, applyPlanToJSON)) }
  for (const entry of LIBRARY_INFOGRAPHICS) all[`infographic ${entry.slug}`] = { slate: plainSlate(infographicShowcaseContent(entry, applyPlanToJSON)) }
  for (const [kind, entries, make] of [['presentation', CATALOG_DECKS, (e) => catalogDeckContent(e, applyPlanToJSON)], ['3D presentation', LIBRARY_TALKS, (e) => catalogDeckContent(e, applyPlanToJSON)], ['site presentation', showcasePresentations, showcaseContent]])
    for (const entry of entries) { const content = make(entry); all[`${kind} ${entry.slug ?? entry.id}`] = { slate: plainSlate(content), deck: content.deck } }
  const solid = applyPlanToJSON({ options: { name: '3D' }, nodes: [note('base'), note('peg', { xPos: 300 })] }, { message: 'x', operations: [
    { kind: 'update_nodes', target: { ids: ['base'] }, changes: { solid: { thickness: 40, base: 2 } } }, { kind: 'update_nodes', target: { ids: ['peg'] }, changes: { solid: { kind: 'cut' } } },
    { kind: 'update_slate', changes: { space3d: { mmPerUnit: 0.1, thickness: 20 } } }] }, { userMessage: 'x', requireMatches: true }).slate
  all['a slate in 3D'] = { slate: { nativeCanvasDrawing: true, ...solid } }
  all['a slate with comments'] = { slate: { nodes: [note('n1'), note('n2')], options: { openOn: 'n2', description: 'Where we said it' } }, comments: [
    { nodeId: 'n1', text: 'Is this right?', createdByUserName: 'Owner', timestamp: new Date(T0), read: true, resolved: true, mentionedTeamMembers: [OWNER] }, { nodeId: 'n2', text: 'Yes, <b>this</b> one', createdByUserName: 'Owner', timestamp: new Date(T0 + 1), resolved: false, priority: 2 }] }
  all['a class slate'] = { slate: { ...board(more[0]), nodes: [note('n1')], projectId: 'class', studentTouched: true } }
  for (const [name, one] of Object.entries(all)) one.slate = { ...one.slate, options: { ...one.slate.options, name } }
  return structuredClone(all)
}

// ---------------------------------------------------------------- what is there before and after
const same = (a, b) => isDeepStrictEqual(JSON.parse(JSON.stringify(a ?? null)), JSON.parse(JSON.stringify(b ?? null)))
/** Every place where something was and is now gone or something else: [path, before, after]. New things are no loss. */
function lost(was, is, at = '', out = []) {
  if (same(was, is) || was === undefined) return out
  if (was && is && typeof was === 'object' && typeof is === 'object' && Array.isArray(was) === Array.isArray(is)) {
    if (Array.isArray(was) && was.length !== is.length) out.push([`${at}.length`, was.length, is.length])
    for (const key of Object.keys(was)) lost(was[key], is[key], `${at}${at && '.'}${Array.isArray(was) || at.endsWith('boards') ? '*' : key}`, out)
  } else out.push([at, was, is])
  return out
}
/** The losses of every kind by one way, as one line a place: what, where, how many kinds, an example. */
function told(losses) {
  const places = new Map()
  for (const [name, list] of Object.entries(losses)) for (const [at, was, is] of list) {
    if (!places.has(at)) places.set(at, { names: new Set(), was, is })
    places.get(at).names.add(name)
  }
  return [...places].map(([at, { names, was, is }]) => `${at}: ${names.size} (${[...names].slice(0, 3).join(', ')}): ${String(JSON.stringify(was)).slice(0, 90)} -> ${String(JSON.stringify(is)).slice(0, 90)}`)
}
/** The boards on a slate nobody can open any more. */
const shut = (row) => slateBoards(row).flatMap(({ id: at, model }) => { try { validateWorkshop(structuredClone(model.workshop)); return [] } catch (error) { return [['a board that opens', at, error.message]] } })
const without = (list, reasons) => list.filter(([at]) => !Object.keys(reasons).some((key) => at === key || at.startsWith(`${key}.`)))

// ---------------------------------------------------------------- a server with all of it on it
const { admin, uberMensch } = CONSTANTS.claims
const person = (userId) => ({ kind: 'person', userId, tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write', 'projects:read', 'projects:write', 'slates:share', 'library:review'] })
const ask = async (userId, action, input, more = {}) => {
  await db.libraryCounters.deleteMany({}) // (a day's allowance is another test's)
  return (await registry.run(person(userId), action, input, { inPage: true, confirm: true, ...more }).catch((error) => { throw new Error(`${action}: ${error.message}`, { cause: error }) })).body
}
let kinds
const id = (i) => `slate${String(i).padStart(12, '0')}`
const share = (i) => `share${String(i).padStart(6, '0')}`
async function seed() {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: TEAM, name: 'Team A' }, { _id: OTHER, name: 'Team C' }])
  const member = (_id, orgId, more = {}) => ({ _id, ...(orgId && { orgId, teams: [{ orgId, via: 'invite' }] }), isAnonymous: false, isOrgOwner: Boolean(orgId), emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more })
  await db.users.insertMany([member(OWNER, TEAM), member(MOVER, OTHER), member(ROOT, null), member(ELSE, null)])
  await db.permissions.insertMany([{ _id: 'p1', userId: OWNER, orgId: TEAM, claimId: admin._id }, { _id: 'p2', userId: MOVER, orgId: OTHER, claimId: admin._id }, { _id: 'p3', userId: ROOT, claimId: uberMensch._id }])
  await db.projects.insertMany([{ _id: 'class', rootId: 'class', parentId: null, ownerId: OWNER, orgId: TEAM, name: 'Period 3', roster: { provider: 'csv' } }, { _id: 'drive', rootId: 'drive', parentId: null, ownerId: OWNER, orgId: TEAM, name: 'Launch' }])
  let i = 0
  for (const [name, { slate, deck, answers, comments = [] }] of Object.entries(kinds)) {
    i += 1
    Object.assign(kinds[name], { id: id(i), shareId: share(i) })
    await db.slates.insertOne({ ...structuredClone(slate), _id: id(i), shareId: share(i), userId: OWNER, orgId: TEAM, revision: 3, created: T0, lastSaved: T0, options: { ...structuredClone(slate.options), id: id(i), isPrivate: true, isPublic: false, isUnlisted: false } })
    await db.slateSnapshots.insertOne({ _id: `v${i}`, slateId: id(i), userId: OWNER, created: new Date(T0), snapshot: JSON.stringify({ options: { ...slate.options, id: id(i) }, nodes: slate.nodes }) })
    if (answers) await db.learnKeys.insertOne({ _id: id(i), rev: 1, updatedBy: OWNER, boards: structuredClone(answers) })
    if (deck) await db.slatePresentations.insertOne({ ...structuredClone(deck), _id: `deck${i}`, slateShareId: share(i), userId: OWNER, orgId: TEAM, isPublished: true, isPublic: false, version: 1, updated: T0, timestamp: T0 })
    for (const [n, comment] of comments.entries()) await db.comments.insertOne({ ...comment, _id: `c${i}-${n}`, slateId: id(i), createdByUserId: OWNER })
  }
}
before(() => { kinds = everyKind() })
/** What a slate holds that its maker made, less who and where it is. */
const slateContent = (row) => { const { _id, shareId, userId, orgId, created, lastSaved, revision, projectId, options = {}, ...rest } = row; const { id: _own, isPrivate, isPublic, isUnlisted, ...kept } = options; return { ...rest, options: kept } }

test('every kind of component there is stands in this list', () => {
  const made = new Set(Object.values(kinds).flatMap(({ slate }) => [slate.creative, ...Object.values(slate.boards ?? {})].filter(Boolean).map(({ model }) => workshopBoardKind(model.workshop))))
  assert.deepEqual(WORKSHOP_BOARD_KINDS.filter((kind) => !made.has(kind)), [])
  assert.deepEqual(Object.values(learnComponentKinds).map(({ catalog: name }) => name).filter((name) => !kinds[`component ${name}`]), [])
})

/** The team's file, taken in here: by a server admin as a new team, or as a move into the mover's own. */
async function throughFile(move) {
  await seed()
  const before = structuredClone(await db.slates.find({ orgId: TEAM }).toArray())
  const { downloadUrl } = await teamTransfer.startExport(OWNER)
  const { stream } = await teamTransfer.openExport(downloadUrl.split('/').pop(), null)
  const { uploadUrl } = await (move ? teamTransfer.startMove(MOVER) : teamTransfer.startImport(ROOT))
  const result = await teamTransfer[move ? 'receiveMove' : 'receiveImport'](uploadUrl.split('/').pop(), stream, null)
  const map = await db.teamImportMap.find({ importId: result.importId }).toArray()
  // what the source holds is untouched
  assert.deepEqual(await db.slates.find({ orgId: TEAM, _id: { $in: before.map(({ _id }) => _id) } }).toArray(), before)
  const losses = {}
  // a slate's own addresses are new ones: read as they were
  const back = new Map()
  for (const { section, sourceId, newId } of map) if (section === 'slates') { back.set(newId, sourceId); back.set((await db.slates.findOne({ _id: newId })).shareId, Object.values(kinds).find((one) => one.id === sourceId).shareId) }
  const read = (value) => { let text = JSON.stringify(value); for (const [now, then] of back) text = text.replaceAll(now, then); return JSON.parse(text) }
  for (const [name, one] of Object.entries(kinds)) {
    const list = (losses[name] = [])
    const found = map.find(({ section, sourceId }) => section === 'slates' && sourceId === one.id)
    if (!found) { list.push(['the slate', 'there', result.report?.skipped?.find?.(({ id: skipped }) => skipped === one.id)?.reason ?? 'left out']); continue }
    const row = await db.slates.findOne({ _id: found.newId })
    lost(slateContent(one.slate), read(slateContent(row)), '', list).push(...shut(row))
    const version = await db.slateSnapshots.findOne({ slateId: found.newId })
    lost({ nodes: one.slate.nodes, options: slateContent(one.slate).options }, version && read(JSON.parse(version.snapshot)), 'version', list)
    if (one.deck) lost(one.deck, read(await db.slatePresentations.findOne({ slateShareId: row.shareId })), 'deck', list)
    if (one.answers) lost(one.answers, (await db.learnKeys.findOne({ _id: found.newId }))?.boards, 'answers', list)
    const comments = (await db.comments.find({ slateId: found.newId }).toArray()).sort((a, b) => a.timestamp - b.timestamp)
    // (who was mentioned is somebody else's id here)
    lost((one.comments ?? []).map(({ mentionedTeamMembers, ...comment }) => ({ ...comment, mentioned: mentionedTeamMembers?.length ?? 0 })), read(comments).map((comment) => ({ ...comment, mentioned: comment.mentionedTeamMembers?.length ?? 0 })), 'comments', list)
  }
  return { losses, report: result.report }
}
const none = (losses, reasons) => assert.deepEqual(told(Object.fromEntries(Object.entries(losses).map(([name, list]) => [name, without(list, reasons)]))), [])

// What each way leaves out on purpose: the place (and all under it), and why.
const NOT_IN_A_FILE = {
  'creative.model.workshop.behaviour.rules.*.on': 'a board\'s rules arrive switched off, and the import\'s report counts them (docs/team-export.md)',
  'boards.*.model.workshop.behaviour.rules.*.on': 'the same on every further board',
  answers: 'a check\'s answers are no part of its slate, and are not in the file: whoever may edit the slate sets them again',
  'options.learn.itemId': 'the published course it came from stays on the server it was published on',
  'version.options.learn.itemId': 'the same in an earlier version',
  studentTouched: 'read on the server it left: such a slate arrives marked as a class copy (classCopy)',
}
test('the team\'s file and back', async () => { const { losses } = await throughFile(false); none(losses, NOT_IN_A_FILE) })
test('the move into a team on another server', async () => { const { losses } = await throughFile(true); none(losses, NOT_IN_A_FILE) })

const STARTS_OVER = 'a new slate counts its changes from the start'
const NOT_COPIED = {
  'creative.revision': STARTS_OVER, boardsRevision: STARTS_OVER, 'boards.*.revision': STARTS_OVER,
  answers: 'a check\'s answers are kept beside its slate for whoever may edit it, and are not copied',
  'options.learn': 'the mark of a published course\'s slate: a copy is an ordinary slate (slate-copy.mjs)',
  studentTouched: 'read on the slate it was: the copy is marked as a class copy (classCopy)',
}
test('a copy, and a copy into a project', async () => {
  for (const into of [{}, { projectId: 'drive' }]) {
    await seed()
    const losses = {}
    for (const [name, one] of Object.entries(kinds)) {
      const { shareId } = await ask(OWNER, 'slates.copy', { shareId: one.shareId, ...into })
      const row = await db.slates.findOne({ shareId })
      losses[name] = [...lost(slateContent(one.slate), slateContent(row)), ...shut(row)]
      if (one.deck) lost(one.deck, await db.slatePresentations.findOne({ slateShareId: shareId }), 'deck', losses[name])
      if (one.answers) lost(one.answers, (await db.learnKeys.findOne({ _id: row._id }))?.boards, 'answers', losses[name])
    }
    none(losses, NOT_COPIED)
  }
})

test('an earlier version, put back', async () => {
  const losses = {}
  for (const [name, one] of Object.entries(kinds)) {
    const held = slateContent(await db.slates.findOne({ _id: one.id }))
    const later = [{ options: { id: 'later', text: 'Later' }, relationships: { associations: [] } }]
    await db.slates.updateOne({ _id: one.id }, { $set: { nodes: later } })
    const said = await ask(OWNER, 'versions.restore', { shareId: one.shareId, versionId: `v${Number(one.id.slice(5))}` }).catch((error) => error)
    const now = slateContent(await db.slates.findOne({ _id: one.id }))
    // a component stays as it is and what lies beside it comes back; with nothing beside it then, it is refused, and nothing changes
    if (one.slate.creative && !one.slate.nodes.length) { assert.equal(said.cause?.code, 'empty_version', name); losses[name] = lost({ ...held, nodes: later }, now); continue }
    assert.equal(said.ok, true, `${name}: ${said.message}`)
    losses[name] = lost(held, now)
  }
  none(losses, {})
})

const NOT_IN_THE_LIBRARY = {
  ...NOT_COPIED,
  answers: 'everyone may copy a library item, so it never holds the answers of a check',
  boardSeq: 'the next board\'s id is read from the boards there are (slate-boards.mjs)',
  'component.title': 'a component takes the title it is published under',
  'component.behaviour.rules.*.set.by': 'nobody is named in the library but its author',
}
test('published to the library, and copied out of it: there, into a project, and as a file on another server', async () => {
  await seed()
  const losses = {}
  for (const [name, one] of Object.entries(kinds)) {
    const list = (losses[name] = [])
    const meta = { title: name.slice(0, 60), summary: 'What it is' }
    const publish = async (input) => {
      const { itemId } = await ask(OWNER, 'library.submit', input)
      if ((await db.libraryItems.findOne({ _id: itemId })).status !== 'published') {
        await ask(ROOT, 'library.review.open', { itemId })
        await ask(ROOT, 'library.review.approve', { itemId })
      }
      // (one that waits for a look before it is listed: listed)
      await db.libraryItems.updateOne({ _id: itemId, 'listing.visibility': 'unlisted' }, { $set: { 'listing.visibility': 'public', 'listing.catalog': 'listed' } })
      return itemId
    }
    const items = {}
    try { items.slate = await publish({ kind: one.deck ? 'presentation' : 'slate', shareId: one.shareId, ...meta }) } catch (error) {
      // a whole course is published as a course (courses.publish), never as one slate: it is refused, and said
      if (!name.startsWith('course ')) throw new Error(`${name}: ${error.message}`, { cause: error })
      assert.match(error.message, /over 1 MB/)
    }
    if (one.slate.creative) {
      await db.slates.insertOne({ _id: `build-${one.id}`, shareId: `build-${one.shareId}`, userId: OWNER, orgId: TEAM, revision: 1, nodes: [], options: { id: `build-${one.id}`, name, isPrivate: true }, nativeCanvasDrawing: true, library: { mode: 'build', boardId: 'main' }, creative: structuredClone(one.slate.creative) })
      const { itemId } = await ask(OWNER, 'library.saveDraft', { shareId: `build-${one.shareId}`, ...meta, category: 'plan' })
      items.component = await publish({ kind: 'component', itemId, ...meta, category: 'plan' })
    }
    for (const [kind, itemId] of Object.entries(items)) {
      const file = await ask(OWNER, 'packages.get', { itemId })
      const brought = await ask(ELSE, 'packages.import', { package: file })
      for (const [way, made] of Object.entries({
        copied: await ask(ELSE, 'library.fork', { itemId }), 'into a project': await ask(OWNER, 'projects.items.add', { projectId: 'drive', itemId }), 'by a file': await ask(ELSE, 'library.fork', { itemId: brought.itemId }),
      })) {
        const row = await db.slates.findOne({ shareId: made.shareId })
        // (an infographic's credit links to the canvas it is on)
        for (const node of row.nodes ?? []) if (node.options.link?.data?.endsWith(`/canvas/${made.shareId}`)) node.options.link.data = one.slate.nodes.find(({ options }) => options.id === node.options.id)?.options.link?.data
        list.push(...shut(row))
        if (one.answers) lost(one.answers, (await db.learnKeys.findOne({ _id: row._id }))?.boards, 'answers', list)
        if (kind === 'component') lost(one.slate.creative.model.workshop, row.creative?.model?.workshop, 'component', list)
        else {
          lost(slateContent(one.slate), slateContent(row), '', list)
          if (one.deck) lost(one.deck, await db.slatePresentations.findOne({ slateShareId: made.shareId }), 'deck', list)
        }
      }
    }
  }
  none(losses, NOT_IN_THE_LIBRARY)
})
