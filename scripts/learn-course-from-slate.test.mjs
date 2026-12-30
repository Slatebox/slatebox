// Make a course from a slate (owner 2026-12-10: team training from your own slates). The adapter that turns a slate
// into the course builder's source (server/learn/slate-source.mjs): frames and groups become modules, notes keep
// their ids and addresses, lines say how the parts connect, linked child slates come along only when the person may
// open them, notes they cannot see stay out, and the caps hold. Then the builder's outline request with that source
// (a snapshot), a Living architecture fixture whose outline facts cite note ids (and whose exhibits point back at the
// notes), the course from resources path the slate menu and Ask Slatebox open (the same talk, build and publish gate as
// a post), courses.fromSlate on the registry, MCP, the CLI and Ask Slatebox.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { ORIGIN, ARCH_SLATE, COMPONENTS_SLATE, SECRET_SLATE, ARCH_SHARE_ID, COMPONENTS_SHARE_ID, SECRET_SHARE_ID, archOutline } from './fixtures/course-from-slate.mjs'
import {
  SLATE_SOURCE_LIMITS, TOO_MANY_FOR_A_COURSE, citeNoteFacts, drillTargets, noteLink, noteOfLink, noteVisible, serverOrigin, slateCourseSource, slateModules, withoutNoteAddresses,
} from '../web/app/server/learn/slate-source.mjs'
import { outlineRequest, createCourseBuilder } from '../web/app/server/learn/builder.mjs'
import { cleanOutline } from '../web/app/imports/api/common/learn/course-build.mjs'
import { scriptFromCourse } from '../web/app/imports/api/common/learn/course-script.mjs'
import { createResourceReader } from '../web/app/server/learn/resource-reader.mjs'
import { hostedSourcePage, providedSources, talkRequest } from '../web/app/server/learn/resource-course.mjs'
import { materialRequest } from '../web/app/server/learn/public-builder.mjs'
import { resolvePublicCourseCaps } from '../web/app/imports/api/common/learn/public-course-caps.mjs'
import { memoryMongo } from './memory-mongo.mjs'
import { DRAFT, world as builderWorld } from './public-builder-fixture.mjs'
import { fakeCollection } from './project-test-stores.mjs'
import { NOTE_FOCUS_FILL, focusNote, noteFromSearch } from '../web/app/imports/ui/common/note-focus.mjs'

const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const v of Object.values(value)) deepFreeze(v)
  }
  return value
}
const arch = () => deepFreeze(structuredClone(ARCH_SLATE))
const source = (extra = {}) => slateCourseSource({ slate: arch(), children: [structuredClone(COMPONENTS_SLATE)], viewerId: 'ada', origin: ORIGIN, ...extra })
const link = (shareId, id) => noteLink(ORIGIN, shareId, id)

// ---- the adapter -----------------------------------------------------------------------------------------------------

test('adapter: frames become modules (by role or by the box that holds notes), a group outside a frame is one, loose notes open the course', () => {
  const { modules } = slateModules({ title: ARCH_SLATE.title, nodes: arch().nodes, viewerId: 'ada', origin: ORIGIN })
  const byTitle = Object.fromEntries(modules.map((m) => [m.title, m.notes.map((n) => n.id)]))
  assert.deepEqual(modules.map((m) => m.title), ['Acme: System context', 'Web tier', 'Payments provider', 'Services tier'])
  assert.deepEqual(byTitle['Web tier'], ['fr-web', 'web-app', 'cdn'], 'a frame with words of its own beyond its title reads them first')
  assert.deepEqual(byTitle['Services tier'], ['api', 'orders-db'], 'a frame by its box alone (no role) names its module')
  assert.deepEqual(byTitle['Payments provider'], ['payments', 'email'], 'a group (options.groupId) outside any frame is one module')
  assert.deepEqual(byTitle['Acme: System context'], ['legend', 'drill-secret'])
})

test('adapter: every note keeps its id and its own address, so a fact can point back at the real note', () => {
  const s = source()
  assert.equal(s.ok, true)
  assert.equal(s.address, `${ORIGIN}/canvas/${ARCH_SHARE_ID}`)
  const api = s.notes.find((n) => n.id === 'api')
  assert.deepEqual(api, { id: 'api', shareId: ARCH_SHARE_ID, link: `${ORIGIN}/canvas/${ARCH_SHARE_ID}?note=api`, module: 'Services tier' })
  for (const n of s.notes) assert.ok(s.text.includes(`[${n.link}] `), `${n.id} is in the text with its address`)
  assert.deepEqual(noteOfLink(api.link, ORIGIN), { shareId: ARCH_SHARE_ID, noteId: 'api' })
  assert.equal(noteOfLink(`https://evil.example/canvas/${ARCH_SHARE_ID}?note=api`, ORIGIN), null, 'another site is never a note')
  assert.deepEqual(s.modules.find((m) => m.title === 'Services tier'), { title: 'Services tier', shareId: ARCH_SHARE_ID, noteIds: ['api', 'orders-db'] })
})

test('adapter: lines say how the parts connect, with their labels, once both ends are read', () => {
  const s = source()
  assert.match(s.text, /- "Checkout API" -> "Orders database" \(writes orders\)/)
  assert.match(s.text, /- "Storefront web app" -> "Checkout API" \(calls over HTTPS\)/)
  assert.match(s.text, /- "Order service" -> "Stock service" \(reserves\)/)
  assert.equal(s.text.match(/"Checkout API" -> "Orders database"/g).length, 1, 'each line once')
})

test('adapter: visibility: hidden, private-to-someone-else and decoration notes stay out; child slates come only when passed (the person may open them)', () => {
  const s = source()
  for (const gone of ['hidden-note', 'private-note', 'glow']) assert.equal(s.notes.some((n) => n.id === gone), false, gone)
  assert.doesNotMatch(s.text, /Kafka|nobody should read|decorative/)
  // a note private to the person themselves is theirs to read
  assert.equal(noteVisible({ options: { id: 'x', text: 'mine', privateTo: 'ada' } }, 'ada'), true)
  assert.equal(noteVisible({ options: { id: 'x', text: 'theirs', visibleTo: ['ben'] } }, 'ada'), false)
  // the drill targets the caller checks: both links, before any is read
  assert.deepEqual(drillTargets({ nodes: ARCH_SLATE.nodes, viewerId: 'ada', origin: ORIGIN }), [COMPONENTS_SHARE_ID, SECRET_SHARE_ID])
  // the Components slate was passed (readable); the Secrets slate was not, so it is skipped, never read
  assert.deepEqual(s.children, [{ shareId: COMPONENTS_SHARE_ID, title: 'Components: Checkout API', from: 'api' }])
  assert.equal(s.skipped.children, 1)
  assert.ok(s.notes.some((n) => n.shareId === COMPONENTS_SHARE_ID && n.id === 'c-stock'))
  assert.doesNotMatch(s.text, /vault root token/)
  // a child slate the caller did not ask for (not a drill target here) is never read either
  const stray = slateCourseSource({ slate: arch(), children: [structuredClone(SECRET_SLATE), { ...structuredClone(SECRET_SLATE), shareId: 'unlinked9' }], viewerId: 'ada', origin: ORIGIN })
  assert.equal(stray.notes.some((n) => n.shareId === 'unlinked9'), false)
})

test('adapter: read only: the slate (a recipe-kept, locked one here) and its children are never changed', () => {
  const frozen = arch()
  const child = deepFreeze(structuredClone(COMPONENTS_SLATE))
  const before = JSON.stringify([frozen, child])
  const s = slateCourseSource({ slate: frozen, children: [child], viewerId: 'ada', origin: ORIGIN })
  assert.equal(s.ok, true)
  assert.equal(s.locked, true, 'a locked slate is read like any other')
  assert.equal(JSON.stringify([frozen, child]), before)
})

test('adapter: size caps: the text, the notes, one child slate\'s notes and the child slates each stop at their cap', () => {
  const many = Array.from({ length: 600 }, (_, i) => ({ options: { id: `n${i}`, text: `Step ${i}: ${'the team ships work in small reviewed slices '.repeat(3)}`, xPos: (i % 20) * 200, yPos: Math.floor(i / 20) * 200, width: 180, height: 80 } }))
  const big = slateCourseSource({ slate: { shareId: 'big1', title: 'Big', nodes: many }, viewerId: 'ada', origin: ORIGIN })
  assert.ok(big.text.length <= SLATE_SOURCE_LIMITS.chars, `${big.text.length} chars`)
  assert.ok(big.notes.length <= SLATE_SOURCE_LIMITS.notes)
  assert.equal(big.truncated, true)
  assert.ok(big.skipped.notes > 0)
  // one long note is cut to noteChars
  const long = slateCourseSource({ slate: { shareId: 'long1', title: 'Long', nodes: [{ options: { id: 'a', text: 'word '.repeat(500), xPos: 0, yPos: 0 } }] }, origin: ORIGIN })
  assert.ok(long.text.split('\n').find((l) => l.startsWith('[')).length <= SLATE_SOURCE_LIMITS.noteChars + link('long1', 'a').length + 3)
  // child slates: at most `children`, each at most `childNotes` notes
  const kids = Array.from({ length: 12 }, (_, k) => ({ shareId: `kid${k}`, title: `Kid ${k}`, nodes: Array.from({ length: 60 }, (_, i) => ({ options: { id: `k${k}-${i}`, text: `Kid ${k} part ${i}`, xPos: i * 200, yPos: 0 } })) }))
  const parent = { shareId: 'par1', title: 'Parent', nodes: kids.map((kid, k) => ({ options: { id: `d${k}`, text: `${kid.title} ›`, xPos: k * 200, yPos: 0, link: { type: 'url', data: `${ORIGIN}/canvas/${kid.shareId}`, show: true } } })) }
  const out = slateCourseSource({ slate: parent, children: kids, origin: ORIGIN })
  assert.ok(out.children.length <= SLATE_SOURCE_LIMITS.children)
  for (const kid of out.children) assert.ok(out.notes.filter((n) => n.shareId === kid.shareId).length <= SLATE_SOURCE_LIMITS.childNotes)
  assert.ok(out.skipped.children >= 12 - SLATE_SOURCE_LIMITS.children)
  // modules past the cap fold into the last one named
  const framed = Array.from({ length: 20 }, (_, i) => [
    { options: { id: `f${i}`, text: `Area ${i}`, sbRole: 'frame', xPos: i * 1000, yPos: 0, width: 900, height: 900 } },
    { options: { id: `f${i}a`, text: `Area ${i} first part`, xPos: i * 1000 + 50, yPos: 50, width: 100, height: 50 } },
  ]).flat()
  const folded = slateCourseSource({ slate: { shareId: 'fr1', title: 'Frames', nodes: framed }, origin: ORIGIN })
  assert.ok(folded.modules.length <= SLATE_SOURCE_LIMITS.modules)
  // an empty slate has nothing to teach
  assert.equal(slateCourseSource({ slate: { shareId: 'e1', title: 'Empty', nodes: [] }, origin: ORIGIN }).ok, false)
  assert.equal(slateCourseSource({ slate: { shareId: 'bad id!', nodes: many }, origin: ORIGIN }).ok, false)
})

// ---- the builder's outline request, and outline facts that cite notes ------------------------------------------------

const SNAPSHOT = new URL('./fixtures/course-from-slate.outline-request.json', import.meta.url)

test('builder request snapshot: the outline request carries the slate source and its address (builder.mjs outlineRequest)', () => {
  const s = source()
  const request = outlineRequest({ topic: '', audience: 'new hires on the checkout team', minutes: 15, source: { text: s.text, address: s.address } })
  assert.equal(request.function_call.name, 'propose_course_outline')
  const sourceText = request.prompts[1].content[0].text
  assert.ok(sourceText.includes(s.text), 'the whole source text is the document')
  assert.ok(sourceText.includes(s.address), 'with the slate\'s address')
  const shape = { system: request.system.length > 0, prompts: request.prompts.map((p) => ({ role: p.role, text: p.content[0].text })), tool: request.functions[0].name }
  if (process.env.UPDATE_SNAPSHOTS || !existsSync(SNAPSHOT)) writeFileSync(SNAPSHOT, JSON.stringify(shape, null, 2) + '\n')
  assert.deepEqual(shape, JSON.parse(readFileSync(SNAPSHOT, 'utf8')))
})

test('fixture Living architecture slate: outline facts cite note ids; a made-up note loses its source; exhibits point back at the notes', () => {
  const s = source()
  const cleaned = cleanOutline(archOutline(link), { minutes: 15 })
  const { outline, cited, dropped } = citeNoteFacts(cleaned, s, ORIGIN)
  assert.equal(cited, 4)
  assert.equal(dropped, 1)
  const facts = outline.modules.flatMap((m) => m.steps.flatMap((st) => st.facts))
  assert.deepEqual(facts.filter((f) => f.noteId).map((f) => [f.shareId, f.noteId]), [[ARCH_SHARE_ID, 'web-app'], [ARCH_SHARE_ID, 'cdn'], [ARCH_SHARE_ID, 'api'], [COMPONENTS_SHARE_ID, 'c-stock']])
  assert.equal(facts.find((f) => /made-up/.test(f.text)).source, null)
  assert.equal(facts.find((f) => /Postgres is/.test(f.text)).source, 'https://www.postgresql.org/about/', 'an outside page stays as it is')
  // the course's exhibits: each fact with a source becomes an artifact at that address, the note on its slate
  const steps = outline.modules.flatMap((m) => m.steps).map((st) => ({ stepId: st.ref, kind: st.kind, title: st.title, facts: st.facts.filter((f) => f.source) }))
  const script = scriptFromCourse({ course: { title: outline.title }, steps })
  const urls = script.steps.filter((st) => st.kind === 'exhibit').flatMap((st) => st.artifacts.map((a) => a.url))
  assert.ok(urls.includes(`${ORIGIN}/canvas/${ARCH_SHARE_ID}?note=api`))
  assert.ok(urls.includes(`${ORIGIN}/canvas/${COMPONENTS_SHARE_ID}?note=c-stock`), 'a note on a linked child slate drills into that slate')
})

test('builder.propose with a slate: reads it through readSlateSource, sends it as the document, keeps note ids on the facts', async () => {
  const requests = []
  const reads = []
  const suggestions = fakeCollection()
  const builder = createCourseBuilder({
    suggestions, buildStore: fakeCollection(), projects: fakeCollection(), slates: fakeCollection(),
    projectsCore: { caller: async (p) => ({ user: { _id: p.userId, isAnonymous: false } }) },
    courses: {}, keys: {}, slateIO: {},
    readSlateSource: async (principal, shareId) => { reads.push([principal.userId, shareId]); return shareId === ARCH_SHARE_ID ? source() : null },
    request: async (options) => { requests.push(options); return { json: { content: [{ type: 'tool_use', name: 'propose_course_outline', input: archOutline(link) }] } } },
    run: async (fn) => fn({ route: 'allowance', spentMicros: 1000 }),
    newId: () => 'sg1',
    appOrigin: () => `${ORIGIN}/`,
  })
  const ada = { kind: 'person', userId: 'ada' }
  const made = await builder.propose(ada, { slateId: ARCH_SHARE_ID, minutes: 15 })
  assert.deepEqual(reads, [['ada', ARCH_SHARE_ID]])
  assert.ok(requests[0].prompts[1].content[0].text.includes(`[${ORIGIN}/canvas/${ARCH_SHARE_ID}?note=api]`))
  assert.deepEqual(made.input.slate, { shareId: ARCH_SHARE_ID, title: 'Acme: System context', notes: source().notes.length, children: 1, truncated: false })
  assert.deepEqual(made.outline.from, { kind: 'slate', shareId: ARCH_SHARE_ID, address: `${ORIGIN}/canvas/${ARCH_SHARE_ID}` })
  assert.equal(made.outline.modules[1].steps[0].facts[0].noteId, 'api')
  // a slate the person may not open is not found, and nothing is asked of the agent
  await assert.rejects(builder.propose(ada, { slateId: SECRET_SHARE_ID }), (e) => e.status === 404)
  await assert.rejects(builder.propose(ada, { slateId: ARCH_SHARE_ID, url: 'https://a.example/page' }), (e) => e.status === 400)
  await assert.rejects(builder.propose({ kind: 'guest', userId: 'g1' }, { slateId: ARCH_SHARE_ID }), (e) => e.status === 403)
  assert.equal(requests.length, 1)
})

// ---- the course from resources path (the same talk, build and publish gate as a post) --------------------------------

test('resource: a slate read with its source keeps note ids; its words and check phrase are its own words; its source page shows no addresses', () => {
  const s = source()
  const read = createResourceReader().fromSlate({ slateId: 'slate-db-id', title: s.title, nodes: ARCH_SLATE.nodes, source: s })
  assert.equal(read.ok, true, JSON.stringify(read))
  const r = read.resource
  assert.equal(r.kind, 'slate')
  assert.equal(r.shareId, ARCH_SHARE_ID)
  assert.deepEqual(r.notes.find((n) => n.id === 'c-stock'), { id: 'c-stock', shareId: COMPONENTS_SHARE_ID, module: 'Components: Checkout API' })
  assert.doesNotMatch(r.check, /\[|https:/, 'the check phrase is a sentence of the slate\'s own words')
  const page = hostedSourcePage({ ...r, kind: 'slate' })
  assert.ok(page.lines.every((l) => !/^\[https:/.test(l)), 'the source page never shows note addresses')
  assert.ok(page.lines.some((l) => /Checkout API/.test(l)))
  assert.equal(withoutNoteAddresses('[https://a.example/canvas/x?note=1] Words'), 'Words')
  // a published course's source page is public: no slate address (a link-shared slate opens for anyone holding it),
  // and no instruction to the agent
  const shown = page.lines.join('\n')
  assert.doesNotMatch(shown, /\/canvas\//, 'the source page never shows a slate address')
  assert.doesNotMatch(shown, /cite a fact by the address/, 'nor the agent\'s instruction')
  assert.doesNotMatch(withoutNoteAddresses(s.text), /\/canvas\//)
  assert.ok(providedSources([{ _id: 'r1', ...r }], { hostedUrl: (id) => `${ORIGIN}/courses/sources/${id}` }).artifacts.every((a) => !/\/canvas\//.test(a.excerpt)), 'the writer drafts from the words alone')
})

test('resource: the talk and the material judge read the slate\'s own words in their short opening, not its note addresses', () => {
  const r = createResourceReader().fromSlate({ slateId: 'slate-db-id', title: 'Checkout architecture', nodes: ARCH_SLATE.nodes, source: source() }).resource
  const talk = JSON.parse(JSON.parse(JSON.stringify(talkRequest({ resources: [r] }).prompts[0].content[0].text)).match(/\[\{.*\}\]/s)[0])
  assert.doesNotMatch(talk[0].opening, /\/canvas\/|cite a fact by the address/, 'the talk reads words, not links')
  assert.match(talk[0].opening, /Checkout API/)
  const judged = materialRequest({ topic: 'checkout', resources: [r] })
  const text = JSON.stringify(judged.prompts)
  assert.doesNotMatch(text, /\/canvas\//, 'the material judge reads words, not links')
  assert.match(text, /Checkout API/)
})

const RESOURCE_DRAFT = (() => {
  const d = structuredClone(DRAFT)
  const swap = (ids) => (Array.isArray(ids) ? ids.map((id) => (id === 'a4' ? 'a1' : id)) : ids)
  for (const section of d.sections) {
    section.steps = section.steps.filter((st) => !(st.kind === 'exhibit' && st.artifactIds?.includes('a99')))
    for (const st of section.steps) { if (st.artifactIds) st.artifactIds = swap(st.artifactIds); if (st.citeIds) st.citeIds = swap(st.citeIds); if (st.question?.citeIds) st.question.citeIds = swap(st.question.citeIds) }
    for (const q of section.check.questions) q.citeIds = swap(q.citeIds)
  }
  return d
})()

function slateWorld({ own = true, childOwn = own, nodes = null, ofClass = [] } = {}) {
  const store = memoryMongo()
  const slates = { [ARCH_SHARE_ID]: nodes ? { ...ARCH_SLATE, nodes } : ARCH_SLATE, [COMPONENTS_SHARE_ID]: COMPONENTS_SLATE }
  const reads = []
  const readSlate = async (principal, shareId) => {
    reads.push(shareId)
    const s = slates[shareId]
    const mine = shareId === ARCH_SHARE_ID ? own : childOwn
    return s ? { slateId: `db-${shareId}`, title: s.title, nodes: structuredClone(s.nodes), own: mine, author: mine ? 'Ada Lovelace' : '', ...(ofClass.includes(shareId) && { classCopy: true }) } : null
  }
  const w = builderWorld({
    caps: resolvePublicCourseCaps({ metered: true }), tiers: { ada: 'pro' }, draft: RESOURCE_DRAFT,
    builderDeps: { appOrigin: () => ORIGIN, resources: { store, reader: createResourceReader(), readSlate } },
  })
  return { ...w, store, reads }
}
const ada = { kind: 'person', userId: 'ada' }

test('courses.fromSlate (builder): the slate becomes a resource with modules, notes and the child slates the person may open; then the same talk as a post', async () => {
  const w = slateWorld()
  const started = await w.builder.fromSlate(ada, { shareId: ARCH_SHARE_ID })
  assert.equal(started.stage, 'interview', JSON.stringify(started).slice(0, 300))
  assert.equal(started.from, 'resources')
  assert.ok(w.reads.includes(SECRET_SHARE_ID), 'the Secrets slate was asked for, through readSlate (the canvas\'s own rule)')
  const [doc] = await w.store.find({}).toArray()
  assert.equal(doc.kind, 'slate')
  assert.equal(doc.own, true)
  assert.deepEqual(doc.children, [{ shareId: COMPONENTS_SHARE_ID, title: 'Components: Checkout API', from: 'api' }])
  assert.match(doc.text, /^# Services tier$/m)
  assert.doesNotMatch(doc.text, /vault root token/, 'a slate readSlate refused is never read')
  // the talk call read the slate's modules
  const talk = w.ai.calls.find((c) => c.function_call?.name === 'plan_resource_course')
  assert.ok(talk, 'one talk call')
  assert.match(JSON.stringify(talk.prompts), /Web tier/)
})

test('courses.fromSlate (builder): a course made from a class slate, or from one its links open, says so for the server alone', async () => {
  for (const [ofClass, want] of [[[ARCH_SHARE_ID], true], [[COMPONENTS_SHARE_ID], true], [[], false]]) {
    const w = slateWorld({ ofClass })
    const started = await w.builder.fromSlate(ada, { shareId: ARCH_SHARE_ID })
    assert.equal((await w.drafts.findOne({ _id: started.draftId })).fromClassSlate, want, String(ofClass))
    assert.doesNotMatch(JSON.stringify([started, await w.builder.status(ada, { draftId: started.draftId })]), /fromClassSlate|classCopy/)
  }
})

test('courses.fromSlate (builder): go builds it the way a post builds (the same quality review and gate); someone else\'s slate needs the person\'s word', async () => {
  const w = slateWorld()
  const started = await w.builder.fromSlate(ada, { shareId: ARCH_SHARE_ID, go: true })
  assert.equal(started.stage, 'working')
  await w.builder.settled(started.draftId)
  const done = await w.builder.status(ada, { draftId: started.draftId })
  const draft = done.drafts?.[0] ?? done
  assert.equal(draft.stage, 'ready', JSON.stringify(draft.failure || {}))
  assert.ok(draft.quality, 'the publish checklist ran')
  assert.ok(draft.coaching, 'and the coaching the quality bar gives')
  // someone else's slate: 409 attest_required, nothing spent
  const theirs = slateWorld({ own: false })
  await assert.rejects(theirs.builder.fromSlate(ada, { shareId: ARCH_SHARE_ID }), (e) => e.status === 409 && e.code === 'attest_required')
  assert.equal(theirs.ai.calls.length, 0)
  // their own slate that drills into someone else's slate: the child's notes come along, so the person's word is needed
  const mixed = slateWorld({ own: true, childOwn: false })
  await assert.rejects(mixed.builder.fromSlate(ada, { shareId: ARCH_SHARE_ID }), (e) => e.status === 409 && e.code === 'attest_required')
  assert.equal(mixed.ai.calls.length, 0)
  const [mixedDoc] = await mixed.store.find({}).toArray()
  assert.equal(mixedDoc.own, false, 'a resource holding someone else\'s slate is not the person\'s own')
  // a slate the person may not open
  await assert.rejects(w.builder.fromSlate(ada, { shareId: 'nope12' }), (e) => e.status === 404)
})

// ---- every surface ---------------------------------------------------------------------------------------------------

test('registry, MCP and the CLI: courses.fromSlate is one action, make_course_from_slate its tool, slatebox course from-slate its words', async () => {
  const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
  const registry = createAppRegistry()
  const action = registry.list().find((a) => a.id === 'courses.fromSlate')
  assert.ok(action, 'in the registry')
  assert.equal(action.tool.name, 'make_course_from_slate')
  assert.deepEqual(action.input.required, ['shareId'])
  assert.doesNotMatch(`${action.description} ${action.tool.description}`, /\bAI\b/, 'agent, not AI')
  const exec = JSON.parse(readFileSync(new URL('../packages/slatebox-mcp/generated/client.json', import.meta.url), 'utf8'))
  assert.ok(JSON.stringify(exec).includes('courses.fromSlate'), 'the generated exec client has it')
  const { courseCall, COURSE_HELP } = await import('../packages/slatebox-mcp/src/course.js')
  assert.deepEqual(courseCall(['from-slate', ARCH_SHARE_ID], { go: true, brief: 'for new hires' }), { method: 'courses.fromSlate', input: { shareId: ARCH_SHARE_ID, brief: 'for new hires', go: true } })
  assert.throws(() => courseCall(['from-slate'], {}), /shareId/)
  assert.match(COURSE_HELP, /course from-slate SHAREID/)
})

test('Ask Slatebox: "turn this into a training course" on a slate answers with the Make it a course card for this slate', async () => {
  const { matchChatIntent, intentReply } = await import('../web/app/imports/api/common/chat-intents/index.mjs')
  const { courseBuilderLink } = await import('../web/app/imports/api/common/chat-intents/course.mjs')
  for (const words of ['turn this into a training course', 'make a course from this slate', 'make this slate a course', 'Turn this into a course for new hires']) {
    const found = matchChatIntent(words)
    assert.deepEqual([found?.intent, found?.card, found?.actionId, found?.mcpTool], ['courses.fromSlate', 'course', 'courses.fromSlate', 'make_course_from_slate'], words)
    assert.equal(found.args.slate, true)
  }
  assert.match(intentReply(matchChatIntent('make a course from this slate, go now')), /right away/)
  assert.doesNotMatch(intentReply(matchChatIntent('turn this into a training course')), /\bAI\b/)
  assert.equal(courseBuilderLink({ slate: true }, ARCH_SHARE_ID), `/courses/new?slate=${ARCH_SHARE_ID}`)
  // a post or a link is still a course from resources; a mind map is not a course
  assert.equal(matchChatIntent('turn this post into a course')?.intent, 'courses.fromResources')
  assert.equal(matchChatIntent('turn my post into a course: https://blog.slatebox.com/a/')?.intent, 'courses.fromResources')
  assert.notEqual(matchChatIntent('turn this into a mind map')?.intent, 'courses.fromSlate')
})

// TEST walk 2026-12-11: a guest was offered the Make it a course card in Ask Slatebox, and pressing it ended at the
// Pro refusal about "posts and files". A guest now gets Save your work in its place, in words that name slates.
test('Ask Slatebox, a guest: no Make it a course card; the guest refusal (Save your work) that names slates, the request run again once saved', async () => {
  const { matchChatIntent, guestIntentRefusal } = await import('../web/app/imports/api/common/chat-intents/index.mjs')
  const { COURSE_FROM_SLATE_GUEST_REASON } = await import('../web/app/imports/api/common/chat-intents/course.mjs')
  const { isGuestRefusal } = await import('../web/app/imports/api/common/guest-save.mjs')
  for (const words of ['turn this into a training course', 'make a course from this slate', 'make this slate a course']) {
    const found = matchChatIntent(words, { shareId: ARCH_SHARE_ID })
    const refused = guestIntentRefusal(found, true)
    assert.ok(isGuestRefusal(refused), words)
    assert.equal(refused.reason, COURSE_FROM_SLATE_GUEST_REASON)
    // a member still gets the card
    assert.equal(guestIntentRefusal(found, false), null, words)
  }
  assert.match(COURSE_FROM_SLATE_GUEST_REASON, /\bslates\b/)
  assert.match(COURSE_FROM_SLATE_GUEST_REASON, /^Sign up\b/)
  assert.doesNotMatch(COURSE_FROM_SLATE_GUEST_REASON, /\bAI\b|\$|posts and files|[A-Z]{3,}/)
  // other rows are unchanged for a guest (a course on a topic, connect, and so on)
  assert.equal(guestIntentRefusal(matchChatIntent('make a course about photosynthesis'), true), null)
  // the conversation shows the guest refusal before any card, and reruns it once saved
  const page = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  const refusalAt = page.indexOf('guestIntentRefusal(intent,Meteor.user()?.isAnonymous===true)')
  assert.ok(refusalAt > 0, 'the conversation asks guestIntentRefusal with the guest state')
  assert.ok(refusalAt < page.indexOf('const reply=intentReply(intent)'), 'before the card is remembered')
  assert.match(page.slice(refusalAt, refusalAt + 300), /setRefusal\(\{\.\.\.guestAsk,message,shown,quiet\}\)/) // Restated (chat that flows, 2026-12-26)
})

test('courses.fromSlate (builder), a guest: the refusal names slates and asks them to sign up; a post keeps its own words', async () => {
  const w = slateWorld()
  const g = { kind: 'guest', userId: 'g1' }
  await assert.rejects(w.builder.fromSlate(g, { shareId: ARCH_SHARE_ID }), (e) => {
    assert.equal(e.code, 'course_resource_upgrade')
    assert.equal(e.details.tier, 'guest')
    assert.match(e.message, /^Sign up to turn your slates into courses\./)
    assert.doesNotMatch(e.message, /posts and files|\bAI\b|\$/)
    return true
  })
  await assert.rejects(w.builder.addResource(g, { slateId: ARCH_SHARE_ID }), (e) => /your slates/.test(e.message))
  assert.equal(w.ai.calls.length, 0)
  assert.equal(w.reads.length, 0, 'nothing is read before the gate')
  await assert.rejects(w.builder.addResource(g, { text: 'My own words about onboarding.' }), (e) => /your own posts and files/.test(e.message))
  // self-host: the administrator, naming slates, no plan
  const { resourceUpgradeWords } = await import('../web/app/imports/api/common/learn/public-course-caps.mjs')
  assert.equal(resourceUpgradeWords({ selfHost: true, slate: true }), 'Your administrator has not turned on courses from your slates on this server.')
  assert.match(resourceUpgradeWords({ tier: 'member', slate: true }), /from your slates is part of Slatebox Pro\. You have used your free try/)
})

test('the slate menu offers it: in the canvas menu and in a list\'s slate menu, both opening the builder with this slate', () => {
  const toolbar = readFileSync(new URL('../web/app/imports/ui/components/CanvasToolbar.jsx', import.meta.url), 'utf8')
  assert.match(toolbar, /key: 'course', label: 'Make a course from this slate'/)
  assert.match(toolbar, /courseBuilderLink\(\{ slate: true \}, route\)/)
  const menu = readFileSync(new URL('../web/app/imports/ui/components/SlateMenu.jsx', import.meta.url), 'utf8')
  assert.match(menu, /Make a course from this slate/)
  assert.match(menu, /courseBuilderLink\(\{ slate: true \}, slate\.shareId\)/)
})

// posture 2026-12-11, edges B10: a self-hosted server with no settings.public.baseUrl answered '' for its own address,
// so the slates its notes drill into were silently left out of a course built from a slate.
test('a server without a baseUrl uses its own address: drill-linked child slates are still read', () => {
  assert.equal(serverOrigin({ baseUrl: '', absoluteUrl: `${ORIGIN}/` }), ORIGIN)
  assert.equal(serverOrigin({ baseUrl: 'https://boards.example.com/', absoluteUrl: `${ORIGIN}/` }), 'https://boards.example.com')
  assert.equal(serverOrigin({ baseUrl: undefined, absoluteUrl: undefined }), '')
  assert.equal(serverOrigin({ baseUrl: 'not a url', absoluteUrl: `${ORIGIN}/` }), ORIGIN)
  assert.deepEqual(drillTargets({ nodes: ARCH_SLATE.nodes, viewerId: 'ada', origin: '' }), [], 'with no address no drill link is ours (the bug)')
  assert.deepEqual(drillTargets({ nodes: ARCH_SLATE.nodes, viewerId: 'ada', origin: serverOrigin({ absoluteUrl: `${ORIGIN}/` }) }), [COMPONENTS_SHARE_ID, SECRET_SHARE_ID])
  const glue = readFileSync(new URL('../web/app/server/learn/public-builder-meteor.js', import.meta.url), 'utf8')
  assert.match(glue, /const origin = \(\) => serverOrigin\(\{ baseUrl: Meteor\.settings\.public\?\.baseUrl, absoluteUrl: Meteor\.absoluteUrl\(\) \}\)/)
  assert.match(glue, /appOrigin: origin,/)
})

// posture 2026-12-11, edges B9: an exhibit's link (/canvas/<id>?note=<noteId>) opens the slate at that note.
test('a note link opens the slate at that note: selected, the camera flies to it, lit once', async () => {
  const at = noteOfLink(link(ARCH_SHARE_ID, 'gateway'), ORIGIN)
  assert.equal(noteFromSearch(new URL(link(ARCH_SHARE_ID, 'gateway')).searchParams), at.noteId)
  assert.equal(noteFromSearch('?note=abc-123&p=key'), 'abc-123')
  assert.equal(noteFromSearch('?note=%3Cscript%3E'), null, 'only a note id')
  assert.equal(noteFromSearch(''), null)
  const calls = []
  const v2 = {
    getNode: (id) => (id === 'gateway' ? { options: { id } } : null),
    selectNodes: (nodes) => calls.push(['select', nodes.map((n) => n.options.id)]),
    camera: { flyTo: async (target, opts) => { calls.push(['fly', target, opts]) } },
  }
  let lit = null
  assert.equal(focusNote(v2, 'gateway', { pulse: (id) => { lit = id } }), true)
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.deepEqual(calls, [['select', ['gateway']], ['fly', { nodeIds: ['gateway'], fill: NOTE_FOCUS_FILL }, { arc: 'direct', reduced: false }]])
  assert.equal(lit, 'gateway')
  calls.length = 0
  focusNote(v2, 'gateway', { reduced: true })
  assert.deepEqual(calls[1][2], { arc: 'cut', reduced: true }, 'reduced motion: a cut')
  assert.equal(focusNote(v2, 'gone'), false, 'a note no longer on the slate: the slate opens as usual')
  assert.equal(focusNote(null, 'gateway'), false)
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(canvas, /const askedNote = noteFromSearch\(searchparams\)/)
  assert.match(canvas, /focusNote\(slate\.current\?\.v2, askedNote, \{ reduced: reducedMotion\(\), pulse: \(noteId\) => pulseNote\(canvas, noteId\) \}\)/)
})

// this thread's own work in ms: what a server's other requests wait for, and no time a busy machine gives to other programs
const ownWork = () => { const { user, system } = process.threadCpuUsage(); return (user + system) / 1000 }
test('a large slate is read as a course source within its time', () => {
  // Frames, notes inside them, groups and lines, in a grid and in one column (every note's center on one line).
  for (const column of [false, true]) {
    const nodes = Array.from({ length: 20_000 }, (_, i) => {
      const frame = i % 25 === 0
      const x = column ? 100 : (i % 140) * 130
      const y = column ? i * 9 : Math.floor(i / 140) * 90
      return {
        options: { id: `n${i}`, text: `Note ${i}`, xPos: x, yPos: y, width: frame ? 600 : 120, height: frame ? 400 : 60, ...(i % 40 === 3 && { groupId: `g${i % 7}` }) },
        relationships: { associations: [{ parentId: `n${i}`, childId: `n${(i * 7919) % 20_000}`, label: '' }] },
      }
    })
    const started = ownWork()
    const source = slateCourseSource({ slate: { shareId: 'big', title: 'Big', nodes }, origin: ORIGIN })
    const took = ownWork() - started
    assert.equal(source.ok, true)
    assert.equal(source.notes.length, 240)
    assert.ok(took < 1500, `${column ? 'a column' : 'a grid'} of 20,000 notes took ${Math.round(took)} ms`)
  }
})

test('a slate past the course source limit is answered in plain words first; drill targets stop at their 16', async (t) => {
  // (nothing here waits: a pause would never end on this clock)
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const many = (n, link = (i) => i % 3 === 0 && `${ORIGIN}/canvas/C${i}`) => Array.from({ length: n }, (_, i) => ({
    options: { id: `n${i}`, text: `Note number ${i} says something useful about the system`, xPos: (i % 140) * 130, yPos: Math.floor(i / 140) * 90, width: 120, height: 60, ...(link(i) && { link: link(i) }) },
    relationships: { associations: [{ parentId: `n${i}`, childId: `n${(i * 7) % n}` }] },
  }))
  // 20,000 notes: read whole
  const w = slateWorld({ nodes: many(20_000) })
  let started = ownWork()
  const made = await w.builder.fromSlate(ada, { shareId: ARCH_SHARE_ID })
  assert.equal(made.stage, 'interview')
  assert.ok(ownWork() - started < 1500, `20,000 notes took ${Math.round(ownWork() - started)} ms`)
  // one more: the plain answer, and no linked slate is asked for
  const past = slateWorld({ nodes: many(20_001) })
  started = ownWork()
  await assert.rejects(past.builder.fromSlate(ada, { shareId: ARCH_SHARE_ID }), (e) => e.status === 422 && e.details?.reason === 'too_many_notes' && e.message === TOO_MANY_FOR_A_COURSE)
  assert.ok(ownWork() - started < 300)
  assert.deepEqual(past.reads, [ARCH_SHARE_ID])
  assert.equal((await past.store.find({}).toArray()).length, 0)
  assert.deepEqual(slateCourseSource({ slate: { shareId: 'big', title: 'Big', nodes: many(20_001) }, origin: ORIGIN }), { ok: false, reason: 'too_many_notes' })
  assert.match(TOO_MANY_FOR_A_COURSE, /^This slate has more than 20,000 notes, too many to make a course from\./)
  // drill targets: the first 16 different ones, found without walking the rest
  const targets = many(20_000, (i) => `${ORIGIN}/canvas/C${i}`)
  started = ownWork()
  assert.deepEqual(drillTargets({ nodes: targets, origin: ORIGIN }), Array.from({ length: 16 }, (_, i) => `C${i}`))
  assert.ok(ownWork() - started < 50)
  assert.deepEqual(drillTargets({ nodes: many(20_001), origin: ORIGIN }), [])
})
