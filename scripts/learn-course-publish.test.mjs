// A3, Publish: a course IS a slate. course-pack.mjs publishes each compiled course version (course-compile.mjs) as REAL
// slate documents (course-publish.mjs): options.learn and options.up, the tour as the root slate's presentation, each
// board's answers in the key store (keys.mjs), and every enrollment pinned to the version (and so the slates) it started.
// Acceptance (course-slate-design.md, A3):
//   - only the course owner can edit the slates, and anyone the course is shared with can read them;
//   - republishing makes a new version while old enrollments stay pinned to theirs;
//   - existing presentation decks still read back byte-identical.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import 'slateboxjs/workshops/behaviour'
import { gradeQuiz, readPlacements, validateWorkshop } from 'slateboxjs/workshops/model'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { COURSE_BUDGET, compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { slateBoards } from '../web/app/imports/api/common/slate-boards.mjs'
import { COURSE_SLATE_SOURCE, courseSlateDoc, courseSlateId, courseTourDeck, createCoursePublisher, isCourseSlate, TOUR_STEP_FIELDS } from '../web/app/server/learn/course-publish.mjs'
import { COURSE_PACK_PREFIX, seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createLearnKeys } from '../web/app/server/learn/keys.mjs'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { createEnrollments } from '../web/app/server/learn/enrollments.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { resolveSlateRole } from '../web/app/server/methods/slate-role.mjs'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { readStepSlate } from '../web/app/server/methods/presentationStepSlateRead.mjs'
import { LEARN_DECK_STEPS, sanitizeBakedDeck } from '../web/app/server/methods/presentationDeck.mjs'
import { playableDeck } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { copyDocument } from '../web/app/server/actions/slate-copy.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const SECURITY = LIBRARY_COURSES.find((entry) => entry.slug === 'security-awareness')
const ITEM = COURSE_PACK_PREFIX + AI.slug
const ORIGIN = 'https://app.example'
const compiledAI = (split = 'auto') => compileCourse(AI.script, { path: AI.steps, split })
const json = (value) => JSON.stringify(value)

function publishWorld({ failKeysAfter = Infinity } = {}) {
  let clock = Date.parse('2026-12-04T06:00:00Z')
  const now = () => clock
  const slates = libraryCollection(); const events = libraryCollection(); const access = libraryCollection(); const presentations = libraryCollection()
  const keysCol = libraryCollection(); const boardChanges = libraryCollection(), receipts = libraryCollection(), snapshots = libraryCollection()
  const saveCore = createSlateSaveCore({ slates, events, now })
  const realKeys = createLearnKeys({ collection: keysCol, now })
  let keyWrites = 0
  const keys = { ...realKeys, set: async (...args) => { if ((keyWrites += 1) > failKeysAfter) throw new Error('key store down'); return realKeys.set(...args) } }
  let share = 0; let key = 0
  const publisher = createCoursePublisher({
    saveCore, slates, access, presentations, keys, boardChanges, receipts, snapshots, generateShareId: async () => 'sh' + String(share += 1).padStart(6, '0'),
    applyPlan: applyPlanToJSON, validate: validateWorkshop, linkTo: (id) => `${ORIGIN}/canvas/${id}`, newKey: () => 'k' + (key += 1), now,
  })
  return { slates, events, access, presentations, boardChanges, receipts, snapshots, keysCol, keys: realKeys, saveCore, publisher, tick: (ms) => { clock += ms } }
}

const docOf = (w, slateId) => w.slates.docs.find((doc) => doc._id === slateId)
const grantsOf = (w, slate) => w.access.docs.filter((row) => row.slateId === slate._id)

// ---- real slate docs ------------------------------------------------------------------------------------------------

test('each compiled slate becomes a real slate doc: options.learn, options.up, the art as locked notes, every board stored as a slate stores its boards', async () => {
  for (const split of ['auto', 'era']) {
    const w = publishWorld()
    const compiled = compiledAI(split)
    const out = await w.publisher.publish({ compiled, itemId: ITEM, version: 1, name: AI.title })
    assert.equal(Object.keys(out.slates).length, compiled.slates.length, split)
    const root = compiled.slates.find((s) => !s.up)
    assert.equal(out.root, out.slates[root.key].shareId)
    for (const slate of compiled.slates) {
      const ids = out.slates[slate.key]
      const doc = docOf(w, ids.slateId)
      assert.ok(doc, `${split}: ${slate.key} is a slate doc`)
      assert.equal(doc._id, courseSlateId(ITEM, 1, slate.key), 'its id comes from item, version and key')
      assert.equal(doc.shareId, ids.shareId)
      assert.equal(doc.revision, 1, 'made through the save core, at revision 1')
      assert.equal(w.events.docs.find((row) => row.slateId === doc._id).source, COURSE_SLATE_SOURCE)
      assert.deepEqual(doc.options.learn, { itemId: ITEM, version: 1, key: slate.key, compiled: true, courseId: compiled.courseId, compileVersion: compiled.v })
      assert.ok(isCourseSlate(doc))
      if (slate.up) assert.deepEqual(doc.options.up, { shareId: out.slates[slate.up].shareId }, 'a child slate drills out to its parent (the trail\'s parent)')
      else assert.equal(doc.options.up, undefined, 'the root has no parent')
      assert.equal(doc.userId, null, 'a built-in course is Slatebox\'s: no person owns it')
      assert.deepEqual([doc.options.isUnlisted, doc.options.isPublic, doc.options.isPrivate], [true, false, false], 'unlisted: read by address, listed nowhere')
      assert.equal(doc.options.name, slate.title)
      // the notes, drawn by the engine's applier: every compiled note, locked where the compiler locked it
      assert.equal(doc.nodes.length, slate.nodes.length)
      const byId = new Map(doc.nodes.map((node) => [node.options.id, node]))
      for (const note of slate.nodes) {
        const drawn = byId.get(note.id)
        assert.ok(drawn, note.id)
        if (note.style.locked) assert.equal(drawn.options.isLocked, true, `${note.id} is locked`)
        if (note.style.artwork) assert.ok(drawn.options.artwork?.svg || json(drawn.options).includes('svg'), `${note.id} keeps its art`)
      }
      assert.equal(doc.options.containerStyle?.backgroundColor, slate.background, 'the era\'s background')
      // the boards: the first is the slate's board main, the rest boards.<scope>; each names its component
      const boards = slateBoards(doc)
      assert.equal(boards.length, slate.boards.length)
      assert.deepEqual(boards.map((b) => b.learn.componentId).sort(), slate.boards.map((b) => b.id).sort())
      for (const board of boards) {
        const compiledBoard = slate.boards.find((b) => b.id === board.learn.componentId)
        assert.deepEqual(board.origin, compiledBoard.origin)
        assert.deepEqual(board.model.workshop, validateWorkshop(structuredClone(compiledBoard.model)))
        assert.ok(['quick-poll', 'confidence-scale', 'predict', 'reflect', 'quiz', 'graded-sort', 'timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline'].includes(board.learn.kind), board.learn.kind)
      }
    }
    // a door on the root opens its era's slate
    for (const step of compiled.tour.steps.filter((s) => s.drill && !s.drill.exit)) {
      const door = docOf(w, out.slates[step.drill.from].slateId).nodes.find((node) => node.options.id === step.drill.note)
      assert.equal(door.options.link?.data, `${ORIGIN}/canvas/${out.slates[step.drill.to].shareId}`)
    }
  }
})

test('the answers go to the key store by slate and componentId, never onto a slate or the tour; releases stay with the version', async () => {
  const w = publishWorld()
  const compiled = compiledAI('era')
  const out = await w.publisher.publish({ compiled, itemId: ITEM, version: 1 })
  let checked = 0
  for (const [key, boards] of Object.entries(compiled.keys)) {
    for (const [componentId, entry] of Object.entries(boards)) {
      assert.deepEqual((await w.keys.boardKeys(out.slates[key].slateId, componentId)).keys, entry)
      checked += 1
    }
  }
  assert.ok(checked >= 3, 'every graded board')
  const everything = json([w.slates.docs, w.presentations.docs, w.access.docs])
  for (const boards of Object.values(compiled.keys)) for (const entry of Object.values(boards)) for (const [keyRef, answer] of Object.entries(entry)) {
    assert.ok(!everything.includes(json({ [keyRef]: answer }).slice(1, -1)), `${keyRef} is never stored with a slate`)
  }
  for (const release of Object.values(compiled.releases)) if (release.reveal) assert.ok(!everything.includes(json(release.reveal)), 'a reveal never sits on a slate')
})

test('the tour is the root slate\'s presentation: a version 5 deck whose steps keep their stop ids and gates', async () => {
  const w = publishWorld()
  const compiled = compiledAI('era')
  const out = await w.publisher.publish({ compiled, itemId: ITEM, version: 1, name: AI.title })
  const row = w.presentations.docs.find((p) => p._id === out.presentationId)
  assert.equal(row.slateShareId, out.root)
  assert.equal(row.userId, null)
  assert.equal(row.name, AI.title)
  assert.deepEqual(row.learn, { itemId: ITEM, version: 1, compiled: true })
  assert.deepEqual([row.isPublished, row.isPublic], [false, false])
  const deck = row.deck
  assert.equal(deck.version, 5)
  assert.equal(deck.steps.length, compiled.tour.steps.length)
  assert.deepEqual(deck.steps.map((s) => s.id), compiled.tour.steps.map((s) => s.id), 'every stop id, in order (resume keys)')
  assert.deepEqual(deck.learn.slates, Object.fromEntries(Object.entries(out.slates).map(([key, s]) => [key, s.shareId])))
  for (const [i, step] of compiled.tour.steps.entries()) {
    for (const field of TOUR_STEP_FIELDS) if (step[field] !== undefined) assert.deepEqual(deck.steps[i][field], step[field], `${step.id}.${field}`)
    assert.deepEqual(deck.steps[i].box, step.box)
  }
  assert.equal(row.viewpoints.length, deck.steps.length, 'the owner\'s Present finds it as their deck of the root slate')
  // the deck reads back exactly: through the server's deck check and the player's
  assert.equal(json(sanitizeBakedDeck(structuredClone(deck))), json(deck), 'the tour survives the deck check byte for byte')
  assert.equal(playableDeck({ deck }), deck, 'the player plays it as saved')
  assert.ok(LEARN_DECK_STEPS >= COURSE_BUDGET.steps, 'a tour as long as the budget allows is kept whole')
  // the one-slate course, too
  const single = compiledAI('auto')
  const deck1 = courseTourDeck(single, { itemId: ITEM, version: 1, shareIds: { [single.slates[0].key]: 'sh1' } })
  assert.equal(json(sanitizeBakedDeck(structuredClone(deck1))), json(deck1))
  assert.ok(deck1.steps.length > 40, 'longer than a worn style\'s 40 steps, kept whole')
})

test('a retried publish finds the slates it made: no second copy, same share ids', async () => {
  const w = publishWorld()
  const compiled = compiledAI('era')
  const first = await w.publisher.publish({ compiled, itemId: ITEM, version: 1 })
  const before = json(w.slates.docs)
  const again = await w.publisher.publish({ compiled, itemId: ITEM, version: 1 })
  assert.deepEqual(again, first)
  assert.equal(json(w.slates.docs), before)
  assert.equal(w.access.docs.length, compiled.slates.length, 'one general link each')
  assert.equal(w.presentations.docs.length, 1)
})

test('a publish that fails part way leaves nothing behind', async () => {
  const w = publishWorld({ failKeysAfter: 1 })
  await assert.rejects(w.publisher.publish({ compiled: compiledAI('era'), itemId: ITEM, version: 1 }), /key store down/)
  assert.deepEqual([w.slates.docs.length, w.access.docs.length, w.presentations.docs.length, w.keysCol.docs.length], [0, 0, 0, 0])
})

test('publish keeps a slate or tour it finds only when it is this course\'s own, and writes nothing otherwise', async () => {
  const compiled = compiledAI('era')
  const owner = { userId: 'olga' }
  const rootKey = compiled.slates.find((s) => !s.up).key
  const lastKey = compiled.slates.at(-1).key
  const mark = { compiled: true, itemId: 'own-course', version: 1, key: rootKey }
  const own = (over = {}, learn = {}) => ({ _id: courseSlateId('own-course', 1, rootKey), shareId: 'theirs', userId: 'olga', nodes: [], options: { learn: { ...mark, ...learn } }, ...over })
  const found = {
    'another person\'s, no mark': own({ userId: 'sam', options: {} }),
    'another person\'s, with the mark': own({ userId: 'sam' }),
    'the owner\'s, no mark': own({ options: {} }),
    'the owner\'s, another course\'s mark': own({}, { itemId: 'other' }),
    'the owner\'s, another version\'s mark': own({}, { version: 2 }),
    'the owner\'s, another slate\'s mark': own({}, { key: 'other' }),
    'nobody\'s': own({ userId: null }),
    'the last slate to be made': own({ _id: courseSlateId('own-course', 1, lastKey), userId: 'sam', options: {} }),
  }
  const publish = (w) => w.publisher.publish({ compiled, itemId: 'own-course', version: 1, owner })
  const taken = { status: 409, code: 'course_place_taken' }
  for (const [what, row] of Object.entries(found)) {
    const w = publishWorld()
    w.slates.docs.push(structuredClone(row))
    await assert.rejects(publish(w), taken, what)
    assert.deepEqual([json(w.slates.docs), w.access.docs.length, w.keysCol.docs.length, w.presentations.docs.length], [json([row]), 0, 0, 0], what)
  }
  // a tour in the way, before anything is written
  const tour = { _id: `${courseSlateId('own-course', 1, rootKey)}-tour`, userId: 'sam', slateShareId: 'x', learn: { itemId: 'own-course', version: 1, compiled: true } }
  for (const row of [tour, { ...tour, userId: 'olga' }, { ...tour, userId: 'olga', learn: undefined }]) {
    const w = publishWorld()
    w.presentations.docs.push(structuredClone(row))
    await assert.rejects(publish(w), taken)
    assert.deepEqual([w.slates.docs.length, w.access.docs.length, w.keysCol.docs.length, json(w.presentations.docs)], [0, 0, 0, json([row])])
  }
})

test('a slate that takes a course slate\'s place while it is published stops the publish and is left alone', async () => {
  const w = publishWorld()
  const compiled = compiledAI('era')
  const id = courseSlateId('own-course', 1, compiled.slates.at(-1).key)
  const theirs = { _id: id, shareId: 'theirs', userId: 'sam', nodes: [], options: {} }
  const create = w.saveCore.create
  w.saveCore.create = async (input) => {
    if (input.row._id === id) w.slates.docs.push(structuredClone(theirs))
    return create(input)
  }
  await assert.rejects(w.publisher.publish({ compiled, itemId: 'own-course', version: 1, owner: { userId: 'olga' } }), { code: 'course_place_taken' })
  assert.deepEqual(w.slates.docs.map((doc) => [doc._id, doc.userId]), [[id, 'sam']])
  assert.deepEqual([w.access.docs.length, w.presentations.docs.length], [0, 0])
})

test('a published record is whole only while its slates and tour are its own', async () => {
  const w = publishWorld()
  const out = await w.publisher.publish({ compiled: compiledAI('era'), itemId: ITEM, version: 1 })
  const record = { root: out.root, presentationId: out.presentationId, slates: out.slates }
  const problems = () => w.publisher.problemsOf(record, { itemId: ITEM, version: 1 })
  assert.deepEqual(await problems(), [])
  const root = docOf(w, out.rootSlateId)
  root.userId = 'sam'
  assert.equal((await problems()).length, 1)
  root.userId = null
  w.presentations.docs[0].userId = 'sam'
  assert.deepEqual(await problems(), ['not this course\'s tour'])
})

test('a mark gives a course slate\'s rights only on the slate the publisher made; any reader is shown every part', async () => {
  const w = publishWorld()
  const compiled = compiledAI('era')
  const out = await w.publisher.publish({ compiled, itemId: 'own-course', version: 1, owner: { userId: 'olga' } })
  const slate = docOf(w, out.rootSlateId)
  const moved = { ...structuredClone(slate), _id: 'moved', shareId: 'moved', userId: 'mo' }
  delete moved.options.learn.itemId
  assert.deepEqual([isCourseSlate(slate), isCourseSlate(moved)], [true, false])
  const editor = (row) => [{ slateId: row._id, userId: null, type: 'unlisted', accessKey: 'k', slateAccessPermissionId: 'EDIT' }]
  assert.equal(resolveSlateRole(slate, { _id: 'bob' }, false, editor(slate)), 'READ')
  assert.equal(resolveSlateRole(moved, { _id: 'bob' }, false, editor(moved)), 'EDIT', 'an ordinary slate of its new team')
  const read = (row, may = true) => readStepSlate({ findSlate: async () => row, canRead: async () => may }, { userId: 'bob', shareId: row.shareId })
  const [was, now] = [await read(slate), await read(moved)]
  assert.equal(now.slateJSON, was.slateJSON)
  assert.deepEqual(now.boards, was.boards)
  assert.ok(now.boards?.length)
  await assert.rejects(read(moved, false), { code: 'not_found' })
})

// ---- who edits, who reads ---------------------------------------------------------------------------------------------

test('only the course owner edits a course slate; anyone it is shared with reads it; the rule holds at every door', async () => {
  const w = publishWorld()
  const compiled = compiledAI('auto')
  const owner = { userId: 'olga', orgId: 'org1' }
  const out = await w.publisher.publish({ compiled, itemId: 'own-course', version: 1, owner })
  const slate = docOf(w, out.rootSlateId)
  const grants = grantsOf(w, slate)
  assert.deepEqual(grants.map((g) => [g.type, g.userId ?? null, g.slateAccessPermissionId]), [['unlisted', null, 'READ']])
  const role = (user, { isAdmin = false, projectRole = null, invitation } = {}) => resolveSlateRole(slate, user, isAdmin, grants, invitation, projectRole)
  assert.equal(role({ _id: 'olga' }), 'EDIT', 'the owner')
  assert.equal(role({ _id: 'bob' }), 'READ', 'anyone holding the address')
  assert.equal(role(null), 'READ', 'a guest')
  assert.equal(role({ _id: 'admin' }, { isAdmin: true }), 'READ', 'a team admin reads, never edits')
  assert.equal(role({ _id: 'pam' }, { projectRole: 'editor' }), 'READ', 'a project editor reads')
  assert.equal(role({ _id: 'bob' }, { invitation: grants[0].accessKey }), 'READ', 'the link itself')
  // an edit grant someone added by hand still only reads
  const edit = [...grants, { slateId: slate._id, type: 'unlisted', userId: 'eve', slateAccessPermissionId: 'EDIT' }]
  assert.equal(resolveSlateRole(slate, { _id: 'eve' }, false, edit, undefined, null), 'READ')
  // a built-in course has no owner: nobody edits
  const builtin = await w.publisher.publish({ compiled, itemId: ITEM, version: 1 })
  const sb = docOf(w, builtin.rootSlateId)
  for (const user of [{ _id: 'olga' }, { _id: 'root' }, null]) assert.notEqual(resolveSlateRole(sb, user, true, grantsOf(w, sb), undefined, 'owner'), 'EDIT')
  // a slate that is not a course keeps its own rule (a public slate with no link row is read by everyone but its owner)
  assert.equal(resolveSlateRole({ _id: 'x', userId: 'z', options: { isPublic: true } }, { _id: 'bob' }, false, [], undefined, null), 'READ')
  assert.equal(resolveSlateRole({ _id: 'x', userId: 'z', options: { isPublic: true } }, { _id: 'z' }, false, [], undefined, null), 'EDIT')

  // the save core, the one door every write takes: the owner's save goes through, anyone else's is refused
  const build = () => ({ set: { 'options.description': 'changed' } })
  await assert.rejects(w.saveCore.save({ slateId: slate._id, actor: { kind: 'person', userId: 'bob' }, source: 'autosave', build }), { code: 'save_refused' })
  await assert.rejects(w.saveCore.save({ slateId: slate._id, actor: { kind: 'agent', userId: 'bob', tokenId: 't' }, source: 'operations', build }), { code: 'save_refused' })
  await assert.rejects(w.saveCore.save({ slateId: sb._id, actor: { kind: 'system', userId: null }, source: 'learn', build }), { code: 'save_refused' })
  const saved = await w.saveCore.save({ slateId: slate._id, actor: { kind: 'person', userId: 'olga' }, source: 'autosave', build })
  assert.equal(saved.revision, 2)
  assert.equal(docOf(w, slate._id).options.description, 'changed')
  // the canvas's own save door reads the marker it needs
  assert.match(readFileSync(new URL('../web/app/server/methods/native-slate-save.mjs', import.meta.url), 'utf8'), /'options\.learn': 1/)
})

test('an unpublished course\'s slates go private (only the owner); published again, read by address again', async () => {
  const w = publishWorld()
  const out = await w.publisher.publish({ compiled: compiledAI('era'), itemId: ITEM, version: 1 })
  const asked = () => Object.values(out.slates).map(({ slateId }) => docOf(w, slateId).sharingRevision ?? 0)
  const before = asked()
  assert.equal(await w.publisher.setReadable(ITEM, false), Object.keys(out.slates).length)
  assert.deepEqual(asked(), before.map((n) => n + 1), 'whoever has one open is asked again')
  assert.equal(await w.publisher.setReadable(ITEM, false), 0)
  assert.deepEqual(asked(), before.map((n) => n + 1), 'once')
  for (const { slateId } of Object.values(out.slates)) {
    const doc = docOf(w, slateId)
    assert.deepEqual([doc.options.isUnlisted, doc.options.isPrivate], [false, true])
    assert.equal(resolveSlateRole(doc, { _id: 'bob' }, false, grantsOf(w, doc), undefined, null), null, 'nobody else reads it')
    assert.equal(resolveSlateRole(doc, null, false, grantsOf(w, doc), undefined, null), null)
  }
  assert.equal(await w.publisher.setReadable(ITEM, true), Object.keys(out.slates).length)
  const doc = docOf(w, out.rootSlateId)
  assert.equal(resolveSlateRole(doc, null, false, grantsOf(w, doc), undefined, null), 'READ')
})

test('a slate that carries a course\'s mark and is not the course\'s keeps its own sharing when the course is hidden and shown', async () => {
  const w = publishWorld()
  const out = await w.publisher.publish({ compiled: compiledAI('era'), itemId: ITEM, version: 1 })
  const root = docOf(w, out.rootSlateId)
  const other = (_id, options) => ({ ...structuredClone(root), _id, shareId: `sh${_id}`, userId: 'bob', options: { ...structuredClone(root.options), id: _id, ...options } })
  await w.slates.insertOne(other('moved-private', { isUnlisted: false, isPrivate: true }))
  await w.slates.insertOne(other('moved-shared', { isUnlisted: true, isPrivate: false }))
  for (const readable of [false, true]) {
    assert.equal(await w.publisher.setReadable(ITEM, readable), Object.keys(out.slates).length)
    assert.equal(docOf(w, out.rootSlateId).options.isUnlisted, readable)
    assert.deepEqual([docOf(w, 'moved-private').options.isUnlisted, docOf(w, 'moved-private').options.isPrivate], [false, true])
    assert.deepEqual([docOf(w, 'moved-shared').options.isUnlisted, docOf(w, 'moved-shared').options.isPrivate], [true, false])
  }
})

test('removing a course\'s slates leaves a slate in one of their places that is no course\'s, with its sharing', async () => {
  const w = publishWorld()
  const out = await w.publisher.publish({ compiled: compiledAI('era'), itemId: ITEM, version: 1 })
  const ids = Object.values(out.slates).map(({ slateId }) => slateId)
  const gone = courseSlateId(ITEM, 1, 'gone')
  const taken = courseSlateId(ITEM, 1, 'taken')
  await w.slates.insertOne({ _id: taken, shareId: 'shtaken', userId: 'bob', options: { id: taken, name: 'Plan' }, nodes: [] })
  for (const slateId of [taken, gone, ids[0]]) await w.access.insertOne({ slateId, type: 'private', userId: 'eve', slateAccessPermissionId: 'EDIT' })
  assert.equal(await w.publisher.removeSlates([...ids, taken, gone]), ids.length)
  for (const id of ids) assert.equal(docOf(w, id), undefined)
  assert.equal(docOf(w, taken).options.name, 'Plan')
  assert.deepEqual(w.access.docs.map((row) => row.slateId), [taken], 'what was left of a slate that is gone goes too')
})

test('what its owner changed on a course slate\'s boards goes with the slate (a preview is replaced by the next one)', async () => {
  const w = publishWorld()
  const out = await w.publisher.publish({ compiled: compiledAI('era'), itemId: 'own-course', version: 1, owner: { userId: 'olga' } })
  const ids = Object.values(out.slates).map((one) => one.slateId)
  const row = (slateId) => ({ _id: `${slateId}:2`, slateId, revision: 2, at: new Date(), by: { kind: 'person', userId: 'olga' }, items: [] })
  await w.slates.insertOne({ _id: 'plan', shareId: 'shplan', userId: 'olga', nodes: [], options: { name: 'Plan' } })
  for (const id of [...ids, 'plan']) { await w.boardChanges.insertOne(row(id)); await w.receipts.insertOne({ _id: `r-${id}`, slateId: id, plan: { message: 'x' } }); await w.snapshots.insertOne({ _id: `v-${id}`, slateId: id, kept: 'auto', snapshot: '{}' }) }
  await w.publisher.removeSlates([...ids, 'plan'])
  assert.deepEqual(w.boardChanges.docs.map((one) => one.slateId), ['plan'], 'a slate that is no course\'s keeps its own')
  assert.deepEqual(w.receipts.docs.map((one) => one.slateId), ['plan'], 'and what is kept of an agent\'s edits on them')
  assert.deepEqual(w.snapshots.docs.map((one) => one.slateId), ['plan'], 'and its versions')
  assert.match(readFileSync(new URL('../web/app/server/learn/meteor.js', import.meta.url), 'utf8'), /createCoursePublisher\(\{[\s\S]{0,400}boardChanges: BoardChanges\.rawCollection\(\),\s+receipts: SlateOperationRuns\.rawCollection\(\),\s+snapshots: SlateSnapshots\.rawCollection\(\)/)
})

test("saves keep a slate's own settings: a course's slates stay its own, any other slate stays an ordinary one", async () => {
  const w = publishWorld()
  const out = await w.publisher.publish({ compiled: compiledAI('era'), itemId: 'own-course', version: 1, owner: { userId: 'olga' } })
  const deps = { slates: w.slates, saveCore: w.saveCore, access: w.access, guestViews: libraryCollection(),
    rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false, denied: () => new Error('save-denied') }
  const page = (id, shareId, options, more = {}) => ({ slate: { shareId, nodes: [], options: { id, name: 'Plan', isPrivate: true, isUnlisted: false, isPublic: false, ...options } }, ...more })
  const learn = { compiled: true, itemId: 'own-course', version: 9 }
  // an ordinary slate, saved by its owner and by an editor
  await saveNativeSlate(deps, { _id: 'bob' }, page('plan', 'shplan', {}))
  await w.access.insertOne({ slateId: 'plan', type: 'private', userId: 'eve', slateAccessPermissionId: 'EDIT' })
  for (const _id of ['bob', 'eve', 'bob', 'eve']) {
    await saveNativeSlate(deps, { _id }, page('plan', 'shplan', { learn, name: `Plan of ${_id}` }))
    const plan = docOf(w, 'plan')
    assert.equal(plan.options.name, `Plan of ${_id}`)
    assert.equal(plan.options.learn, undefined)
    assert.equal(isCourseSlate(plan), false)
  }
  // a course's slate keeps its mark through its owner's save, whatever the page sent, and nobody else saves it
  const root = docOf(w, out.rootSlateId)
  const mark = structuredClone(root.options.learn)
  for (const options of [{}, { learn }, { learn: null }]) {
    await saveNativeSlate(deps, { _id: 'olga' }, { ...page(root._id, root.shareId, { ...options, name: 'Renamed' }), nativeConversationRevision: root.nativeConversationRevision ?? 0 })
    assert.equal(docOf(w, root._id).options.name, 'Renamed')
    assert.deepEqual(docOf(w, root._id).options.learn, mark)
  }
  await assert.rejects(saveNativeSlate(deps, { _id: 'eve' }, page(root._id, root.shareId, {})), /save-denied/)
  // unpublished and published again: the course's slates change, the ordinary one does not
  for (const readable of [false, true]) {
    assert.equal(await w.publisher.setReadable('own-course', readable), Object.keys(out.slates).length)
    assert.deepEqual([docOf(w, root._id).options.isUnlisted, docOf(w, root._id).options.isPrivate], [readable, !readable])
    assert.deepEqual([docOf(w, 'plan').options.isUnlisted, docOf(w, 'plan').options.isPrivate], [false, true])
  }
})

test('a copy of a course slate is an ordinary slate: its maker shares it as they like (review A3)', async () => {
  const w = publishWorld()
  const out = await w.publisher.publish({ compiled: compiledAI('auto'), itemId: 'own-course', version: 1, owner: { userId: 'olga' } })
  const source = docOf(w, out.rootSlateId)
  const copy = copyDocument(source, { id: 'copy1', shareId: 'shcopy1', user: { _id: 'olga' }, now: 1 })
  assert.equal(copy.options.learn, undefined, 'the course mark stays on the course')
  assert.equal(isCourseSlate(copy), false)
  const grant = { slateId: 'copy1', type: 'private', userId: 'bob', slateAccessPermissionId: 'EDIT' }
  assert.equal(resolveSlateRole(copy, { _id: 'bob' }, false, [grant], undefined, null), 'EDIT', 'a collaborator the copy names edits it')
})

// ---- versions: republish, pinned enrollments ------------------------------------------------------------------------

async function seedWorld() {
  let clock = Date.parse('2026-12-04T06:00:00Z')
  const now = () => clock
  const w = publishWorld()
  const items = libraryCollection(); const versions = libraryCollection(); const events = libraryCollection(); const secrets = libraryCollection()
  let n = 0
  const seed = (courses) => seedCoursePack({ items, versions, events, secrets, newId: () => 'e' + (n += 1), now, courses, publisher: w.publisher })
  const enrollments = libraryCollection(); const responses = libraryCollection()
  const svc = createEnrollments({
    enrollments, responses, items, versions, secrets,
    progress: createLearnProgress({ collection: libraryCollection(), now }), attempts: createLearnAttempts({ collection: libraryCollection(), now }),
    grade: { read: readPlacements, quiz: gradeQuiz }, now, appOrigin: () => ORIGIN, presentations: w.presentations,
  })
  return { ...w, items, versions, secrets, seed, svc, enrollments }
}

test('seeding publishes a compiled course as slates once; republishing makes a new version with new slates; old enrollments stay pinned', async () => {
  const w = await seedWorld()
  const first = await w.seed([AI, SECURITY])
  assert.deepEqual(first.created, [ITEM, COURSE_PACK_PREFIX + SECURITY.slug])
  const v1 = w.versions.docs.find((v) => v._id === `${ITEM}:1`)
  assert.ok(v1.compiled, 'the version names its slates')
  assert.equal(v1.compiled.root, v1.compiled.slates[Object.keys(v1.compiled.slates)[0]].shareId)
  assert.doesNotMatch(json(v1), /"keys":|"releases":/, 'no answer in the version')
  const kept = w.secrets.docs.find((row) => row._id === `${ITEM}:1`)
  assert.ok(kept.releases && Object.keys(kept.releases).length, 'what a learner gets once they answer stays with the version\'s secrets')
  // a course without a guided script of its own is compiled from its course too (A9: every course plays as slates)
  const security = w.versions.docs.find((v) => v._id === `${COURSE_PACK_PREFIX}${SECURITY.slug}:1`)
  assert.ok(security.compiled?.root, 'the security course names its slates')
  assert.ok(w.slates.docs.some((doc) => doc.options.learn.itemId === COURSE_PACK_PREFIX + SECURITY.slug && doc.shareId === security.compiled.root))
  const slatesAfterFirst = w.slates.docs.length
  // every start: nothing changed, nothing made
  const again = await w.seed([AI, SECURITY])
  assert.deepEqual([again.created, again.updated, again.unchanged.length], [[], [], 2])
  assert.equal(w.slates.docs.length, slatesAfterFirst)

  // a learner starts on version 1
  const ann = { kind: 'person', userId: 'ann' }
  const started = await w.svc.enroll(ann, { itemId: AI.slug })
  assert.equal(started.enrollment.version, 1)
  assert.equal(started.slates.version, 1)
  assert.equal(started.slates.root, v1.compiled.root)
  assert.deepEqual(Object.fromEntries(Object.entries(started.slates.slates).map(([k, s]) => [k, s.shareId])), Object.fromEntries(Object.entries(v1.compiled.slates).map(([k, s]) => [k, s.shareId])))
  assert.equal(started.slates.tour.learn.version, 1, 'the tour of the version they started')
  assert.doesNotMatch(json(started.slates), /"keys":|"releases":/)
  const v1Docs = json(w.slates.docs.filter((doc) => doc.options.learn.version === 1))

  // the course changes: a new version, with slates of its own; version 1's slates are untouched
  const changed = structuredClone(AI)
  const chapter = changed.script.steps.find((s) => s.kind === 'chapter')
  chapter.headline = `${chapter.headline} (revised)`
  const republished = await w.seed([changed, SECURITY])
  assert.deepEqual(republished.updated, [ITEM])
  assert.equal(w.items.docs.find((i) => i._id === ITEM).publishedVersion, 2)
  const v2 = w.versions.docs.find((v) => v._id === `${ITEM}:2`)
  assert.ok(v2.compiled)
  assert.notEqual(v2.compiled.root, v1.compiled.root, 'new slate docs for the new version')
  for (const [key, s] of Object.entries(v2.compiled.slates)) {
    const doc = docOf(w, s.slateId)
    assert.equal(doc.options.learn.version, 2, key)
  }
  assert.equal(json(w.slates.docs.filter((doc) => doc.options.learn.version === 1)), v1Docs, 'version 1\'s slates read back byte-identical')
  assert.ok(w.slates.docs.some((doc) => doc.options.learn.version === 2 && json(doc.nodes).includes('(revised)')))

  // ann stays on version 1 and its slates; a new learner starts on version 2
  const annNow = await w.svc.state(ann, { itemId: AI.slug })
  assert.deepEqual([annNow.enrollment.version, annNow.enrollment.latestVersion, annNow.slates.version, annNow.slates.root], [1, 2, 1, v1.compiled.root])
  const bea = await w.svc.enroll({ kind: 'person', userId: 'bea' }, { itemId: AI.slug })
  assert.deepEqual([bea.enrollment.version, bea.slates.root], [2, v2.compiled.root])
  // ann moves to the latest when she chooses to
  const moved = await w.svc.enroll(ann, { itemId: AI.slug, latest: true })
  assert.deepEqual([moved.enrollment.version, moved.slates.root], [2, v2.compiled.root])

  // unpublished (held): every version's slates go private; back in the list, readable again
  const gone = await w.seed([SECURITY])
  assert.deepEqual(gone.unpublished, [ITEM])
  assert.ok(w.slates.docs.filter((doc) => doc.options.learn.itemId === ITEM).every((doc) => doc.options.isPrivate && !doc.options.isUnlisted))
  await w.seed([changed, SECURITY])
  assert.ok(w.slates.docs.filter((doc) => doc.options.learn.itemId === ITEM).every((doc) => doc.options.isUnlisted && !doc.options.isPrivate))
})

test('a course that cannot be published is reported and left as it was; the other courses and the unpublish pass still run (review A3)', async () => {
  const w = await seedWorld()
  const broken = structuredClone(AI)
  broken.script.steps = [{ kind: 'nonsense' }]
  const report = await w.seed([broken, SECURITY])
  assert.deepEqual(report.failed.map((f) => f.id), [ITEM])
  assert.ok(report.failed[0].message.length > 0, 'what went wrong is said')
  assert.deepEqual(report.created, [COURSE_PACK_PREFIX + SECURITY.slug], 'the next course is still seeded')
  assert.equal(w.items.docs.some((i) => i._id === ITEM), false, 'nothing half made for the broken one')
  assert.equal(w.slates.docs.filter((doc) => doc.options.learn.itemId === ITEM).length, 0, 'no slate of the broken course')
  // fixed at the next start: published as usual
  const next = await w.seed([AI, SECURITY])
  assert.deepEqual([next.failed, next.created], [[], [ITEM]])
  assert.ok(w.versions.docs.find((v) => v._id === `${ITEM}:1`).compiled)
})

test('a seed without a publisher hashes as before; with one, every course (its own script or one made from its course) is published as slates over the same content', async () => {
  const plain = { items: libraryCollection(), versions: libraryCollection(), events: libraryCollection(), secrets: libraryCollection() }
  let n = 0
  await seedCoursePack({ ...plain, newId: () => 'x' + (n += 1), courses: [SECURITY, AI] })
  assert.ok(plain.versions.docs.every((v) => v.compiled === undefined), 'no publisher, no slates')
  const w = await seedWorld()
  await w.seed([SECURITY, AI])
  const before = plain.versions.docs.find((v) => v.itemId.endsWith(SECURITY.slug))
  const after = w.versions.docs.find((v) => v.itemId.endsWith(SECURITY.slug))
  assert.equal(json(after.content), json(before.content), 'the content a version holds is the same with or without slates')
  assert.ok(after.compiled?.root, 'the security course is published as slates')
  assert.notEqual(after.contentHash, before.contentHash, 'its slates are part of its version')
  // its tour plays every knowledge check of its path: a check group, a stop per question, in the path's order
  const tour = w.presentations.docs.find((p) => p._id === after.compiled.presentationId).deck
  const checks = SECURITY.steps.filter((step) => step.kind === 'check')
  const eraStops = tour.steps.filter((step) => step.kind === 'eraCheck')
  assert.deepEqual([...new Set(eraStops.map((step) => step.pathStepId))], checks.map((step) => step.stepId))
  assert.equal(eraStops.length, checks.reduce((sum, step) => sum + step.questions.length, 0))
  // the course content a version holds (what the library and the old player read) is the same with or without slates
  const ai = (vs) => vs.docs.find((v) => v.itemId === ITEM)
  assert.equal(json(ai(w.versions).content), json(ai(plain.versions).content))
})

// ---- existing decks -----------------------------------------------------------------------------------------------------

test('every existing presentation deck reads back byte-identical (recorded from community/main before course tours)', () => {
  const recorded = JSON.parse(readFileSync(new URL('./fixtures/presentation-decks-before-a3.json', import.meta.url), 'utf8'))
  assert.ok(recorded.decks.length >= 7)
  for (const { name, input, output } of recorded.decks) {
    assert.equal(json(sanitizeBakedDeck(structuredClone(input))), output, name)
    const saved = JSON.parse(output)
    if (saved) {
      assert.equal(json(sanitizeBakedDeck(structuredClone(saved))), output, `${name}: saved, read and saved again`)
      assert.equal(json(playableDeck({ deck: saved })), output, `${name}: played as saved`)
    }
  }
})

test('learn-mode fields are kept only on a course\'s tour, made safe', () => {
  const step = { box: { x: 0, y: 0, width: 10, height: 10 }, lit: 'all', id: 'q-1', slate: 'k', kind: 'poll', via: 'teleport', gate: { component: 'q-1__board', need: 'answered', callout: 'q-1__callout' }, drill: { from: 'a', to: 'b', note: 'n', exit: 'yes' }, effect: { node: 'f', kind: 'glow' }, explore: { box: { x: 'a', y: 1, width: -1, height: 2 } }, evil: { $gt: '' } }
  const plain = sanitizeBakedDeck({ version: 5, steps: [step] })
  for (const field of [...TOUR_STEP_FIELDS, 'evil']) assert.equal(plain.steps[0][field], undefined, `a deck that is no tour keeps no ${field}`)
  assert.equal(plain.learn, undefined)
  const tour = sanitizeBakedDeck({ version: 5, learn: { itemId: ITEM, version: 2, slates: { k: 'sh1', 'bad key!': 'x', j: { $gt: '' } } }, steps: [step, { ...step, id: 'has spaces', gate: { component: 'c', need: 'whenever' } }] })
  assert.deepEqual(tour.learn, { itemId: ITEM, version: 2, courseId: '', root: '', slates: { k: 'sh1' } })
  const [one, two] = tour.steps
  assert.deepEqual([one.id, one.slate, one.kind, one.via], ['q-1', 'k', 'poll', 'pan'])
  assert.deepEqual(one.gate, { component: 'q-1__board', need: 'answered', callout: 'q-1__callout' })
  assert.deepEqual(one.drill, { from: 'a', to: 'b', note: 'n' })
  assert.deepEqual(one.explore, { box: { x: 0, y: 1, width: 1, height: 2 } })
  assert.equal(one.evil, undefined)
  assert.equal(two.id, undefined, 'a step without a clean stop id keeps no learn fields')
  assert.equal(two.gate, undefined)
  assert.equal(sanitizeBakedDeck({ version: 5, learn: { itemId: ITEM, version: 1 }, steps: Array.from({ length: 200 }, (_, i) => ({ ...step, id: 's' + i })) }).steps.length, LEARN_DECK_STEPS)
})

test('the app publishes the library\'s compiled courses through the save core, and states name the pinned version\'s slates', () => {
  const learnMeteor = readFileSync(new URL('../web/app/server/learn/meteor.js', import.meta.url), 'utf8')
  assert.match(learnMeteor, /const coursePublisher = createCoursePublisher\(\{\s*saveCore: \{ create: \(request\) => slateSaveCore\.create\(request\) \}/)
  assert.match(learnMeteor, /courses: SEEDED_LIBRARY_COURSES, publisher: coursePublisher/)
  // what a server seeds follows its env: every course on a preview, the unheld ones on production (library-courses)
  assert.match(learnMeteor, /const SEEDED_LIBRARY_COURSES = seededLibraryCourses\(Meteor\.settings\.public\?\.env\)/)
  assert.match(learnMeteor, /presentations: SlatePresentations\.rawCollection\(\),\n\}\)/)
  // the held course stays held: only the seeded list is compiled and published
  assert.doesNotMatch(learnMeteor, /courses: LIBRARY_COURSES, publisher/)
})

test('a course slate doc is drawn the same every time (deterministic publish)', () => {
  const compiled = compiledAI('auto')
  const slate = compiled.slates[0]
  const make = () => courseSlateDoc(slate, { ids: { slateId: 's', shareId: 'h' }, itemId: ITEM, version: 1, now: 1, applyPlan: applyPlanToJSON, validate: validateWorkshop })
  assert.equal(json(make()), json(make()))
})

// ---- Slatebox Classes: a student owner's course slates never open by address (parity w1b) ----------------------------

const STUDENT_ACCOUNT = { _id: 'sam', classroom: { student: true, ageBand: '13-17', source: 'roster' } }
function studentPublishWorld() {
  const w = publishWorld()
  const accounts = { sam: STUDENT_ACCOUNT, olga: { _id: 'olga' } }
  let share = 100; let key = 100
  w.publisher = createCoursePublisher({
    saveCore: w.saveCore, slates: w.slates, access: w.access, presentations: w.presentations, keys: w.keys,
    generateShareId: async () => 'st' + String(share += 1).padStart(6, '0'), applyPlan: applyPlanToJSON, validate: validateWorkshop,
    linkTo: (id) => `${ORIGIN}/canvas/${id}`, newKey: () => 'sk' + (key += 1), loadUser: async (userId) => accounts[userId] || null,
  })
  return { w, accounts }
}

test('a student owner: publishing course slates readable is refused classroom_blocked and nothing is made; private is allowed', async () => {
  const { w } = studentPublishWorld()
  await assert.rejects(
    w.publisher.publish({ compiled: compiledAI('era'), itemId: 'project-pS', version: 1, owner: { userId: 'sam' }, readable: true }),
    (e) => e.status === 403 && e.code === 'classroom_blocked' && /public links/.test(e.message),
  )
  assert.equal(w.slates.docs.length, 0, 'no slate made')
  assert.equal(w.access.docs.length, 0, 'no link row')
  const made = await w.publisher.publish({ compiled: compiledAI('era'), itemId: 'project-pS', version: 1, owner: { userId: 'sam' }, readable: false })
  assert.ok(Object.values(made.slates).every(({ slateId }) => docOf(w, slateId).options.isPrivate === true), 'a private preview is still the student\'s to make')
  // a teacher's own course is unchanged
  const olga = await w.publisher.publish({ compiled: compiledAI('era'), itemId: 'project-pO', version: 1, owner: { userId: 'olga' }, readable: true })
  assert.equal(docOf(w, olga.rootSlateId).options.isUnlisted, true)
})

test('setReadable(true) leaves a student owner\'s course slates private; everyone else\'s open by address again', async () => {
  const { w, accounts } = studentPublishWorld()
  // made while the owner was not yet a student account, then taken down
  accounts.sam = { _id: 'sam' }
  const sam = await w.publisher.publish({ compiled: compiledAI('era'), itemId: 'item-shared', version: 1, owner: { userId: 'sam' } })
  const olga = await w.publisher.publish({ compiled: compiledAI('era'), itemId: 'item-shared', version: 2, owner: { userId: 'olga' } })
  await w.publisher.setReadable('item-shared', false)
  accounts.sam = STUDENT_ACCOUNT
  assert.equal(await w.publisher.setReadable('item-shared', true), Object.keys(olga.slates).length, 'only the teacher\'s slates change')
  for (const { slateId } of Object.values(sam.slates)) {
    const doc = docOf(w, slateId)
    assert.deepEqual([doc.options.isUnlisted, doc.options.isPrivate], [false, true])
    assert.equal(resolveSlateRole(doc, null, false, grantsOf(w, doc), undefined, null), null, 'nobody reads the student\'s slate by address')
  }
  const doc = docOf(w, olga.rootSlateId)
  assert.equal(resolveSlateRole(doc, null, false, grantsOf(w, doc), undefined, null), 'READ')
})

test('publishing says when pictures or drawings on a course slate were not kept, and nothing when all were', async () => {
  const input = { compiled: compiledAI('era'), itemId: 'course-left', version: 1, owner: { userId: 'olga' } }
  const whole = studentPublishWorld().w
  assert.equal('left' in (await whole.publisher.publish(input)), false)
  const { w } = studentPublishWorld()
  const { create } = w.saveCore
  w.saveCore.create = async (made) => ({ ...(await create(made)), refused: { message: 'x', notes: ['a'] } })
  assert.equal((await w.publisher.publish(input)).left, true)
})
