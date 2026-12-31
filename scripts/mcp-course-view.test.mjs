// show_course (owner 2026-12-05: a course built by conversation from any agent, with previews inline): the courses.view
// action and its MCP Apps view (server/mcp/course-view.mjs, course-viewer-html.mjs).
//   - the payload: a course's outline and its first stops, each the frame the tour's camera flies to on a picture of its
//     slate (the slate viewer's own picture, cut to the stops shown), and next: how to show it inline;
//   - one action on every surface: exec (slatebox.courses.view), the HTTP API, the CLI and show_course return the same
//     course; show_course alone moves the pictures into _meta, for the view, out of the model's context;
//   - the conversation end to end over MCP: start, answer (or skip: "just build it"), show inline, revise, show the change
//     in place, keep; and a published course shown the same way;
//   - the view in a real browser under the CSP a host builds from its _meta: it connects nowhere, draws the stops with
//     the slate viewer's drawing and flies the camera stop by stop.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import express from 'express'
import { createRequire } from 'node:module'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { courseSlateDoc } from '../web/app/server/learn/course-publish.mjs'
import { drawnSlate } from '../web/app/server/actions/slate-view.mjs'
import { APPS, slateViewModel, toolUiMeta, uiToolResult } from '../web/app/server/mcp/slate-view.mjs'
import {
  COURSE_META_KEY, COURSE_VIEWER_URI, COURSE_VIEW_LIMITS, compactPicture, courseUiToolResult, courseViewPayload, courseViewerMeta, cropPicture,
} from '../web/app/server/mcp/course-view.mjs'
import { COURSE_VIEWER_HTML } from '../web/app/server/mcp/course-viewer-html.mjs'
import { SLATE_DRAWING_JS, SLATE_VIEWER_HTML } from '../web/app/server/mcp/slate-viewer-html.mjs'
import { run } from '../packages/slatebox-mcp/src/commands.js'
import { courseCall } from '../packages/slatebox-mcp/src/course.js'
import { GATE_DRAFT, call, courseAgentWorld } from './public-course-agent-world.mjs'
import { catalog } from 'slateboxjs/catalog'
import { componentSet } from '../web/app/imports/api/common/component-add.mjs'
import { unansweredBoard } from '../web/app/imports/api/common/learn/check-taking.mjs'
import { builtinContent } from '../web/app/server/library/builtins.mjs'
import { publishedCourseView } from '../web/app/server/learn/public-publish.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = appRequire('slateboxjs/operations')

// ---- the payload ------------------------------------------------------------------------------------------------

/** A built-in library course, compiled as publish compiles it, as the source show_course reads for a published course. */
function libraryCourse() {
  const compiled = compiledCourse(LIBRARY_COURSES[0])
  const slates = new Map(compiled.slates.map((slate) => [slate.key, slate]))
  const picture = async (key) => slateViewModel(drawnSlate(courseSlateDoc(slates.get(key), { ids: { slateId: 'v', shareId: 'v' }, itemId: 'i', version: 1, now: new Date(0), applyPlan: applyPlanToJSON })))
  const source = { kind: 'published', itemId: 'lib-ai', slug: 'ai', title: LIBRARY_COURSES[0].title, url: 'https://app.slatebox.test/library/ai', steps: compiled.tour.steps }
  return { compiled, picture, source }
}

test('the payload: the outline, the first stops with their camera frames, the pictures cut to them, and how to show it inline', async () => {
  const { compiled, picture, source } = libraryCourse()
  const out = await courseViewPayload(source, picture)
  assert.equal(out.totalStops, compiled.tour.steps.length)
  // as many of the first six stops as their pictures fit in one answer (a typed tool's result is cut past 40,000
  // characters), at least the first, in tour order
  const n = out.stops.length
  assert.ok(n >= 3 && n <= COURSE_VIEW_LIMITS.stops, String(n))
  assert.deepEqual(out.stops.map((s) => s.index), [...Array(n).keys()])
  assert.deepEqual(out.stops.map((s) => s.id), compiled.tour.steps.slice(0, n).map((s) => s.id))
  assert.ok(JSON.stringify(out).length < 40000, String(JSON.stringify(out).length))
  // the same stops without the pictures
  assert.deepEqual((await courseViewPayload(source, picture, { pictures: false })).stops, out.stops)
  for (const stop of out.stops) {
    assert.ok(stop.box.w > 0 && stop.box.h > 0 && stop.fill > 0 && stop.fill <= 1, JSON.stringify(stop))
    assert.ok(stop.slate in out.pictures, stop.slate)
  }
  // the outline: the course's parts in order, each with the first stop it opens on
  assert.ok(out.outline.length >= 3)
  assert.equal(out.outline[0].firstStop, 0)
  assert.ok(out.outline.every((part, i) => i === 0 || part.firstStop > out.outline[i - 1].firstStop))
  assert.equal(out.outline.reduce((n, part) => n + part.stops, 0), out.totalStops)
  assert.ok(out.outline.some((part) => part.title === 'Deep learning takes off'), JSON.stringify(out.outline.map((p) => p.title)))
  // the pictures: what the stops frame, a fraction of the whole slate, every line between notes kept
  const whole = await picture(out.stops[0].slate)
  const cut = out.pictures[out.stops[0].slate]
  assert.ok(cut.nodes.length > 0 && cut.nodes.length < whole.nodes.length, `${cut.nodes.length} of ${whole.nodes.length}`)
  assert.ok(Object.values(out.pictures).reduce((n, p) => n + p.nodes.length, 0) <= COURSE_VIEW_LIMITS.nodes)
  const kept = new Set(cut.nodes.map((n) => n.id))
  assert.ok(cut.lines.every((line) => kept.has(line.from) && kept.has(line.to)))
  // next: the tool and arguments that show it inline, and where the stops after these start
  assert.deepEqual(out.next.arguments, { itemId: 'lib-ai' })
  assert.equal(out.next.tool, 'show_course')
  assert.match(out.next.hint, /call show_course with these arguments/)
  assert.match(out.next.hint, new RegExp(`from ${n}\\.`))
  // from and stops pick the stops; pictures false leaves the pictures out
  const later = await courseViewPayload(source, picture, { from: 10, stops: 3, pictures: false })
  assert.equal(later.stops[0].index, 10)
  assert.ok(later.stops.length >= 1 && later.stops.length <= 3)
  assert.equal('pictures' in later, false)
  const most = await courseViewPayload(source, picture, { from: 20, stops: 99 })
  assert.ok(most.stops.length <= COURSE_VIEW_LIMITS.maxStops)
  assert.ok(JSON.stringify(most).length < 40000)
  // a picture comes in fewer characters than the slate viewer's, and draws alike: empty and default keys left out
  const full = await picture(out.stops[0].slate)
  const lean = compactPicture(cropPicture(full, [out.stops[0].box]))
  assert.ok(JSON.stringify(lean).length < JSON.stringify(cropPicture(full, [out.stops[0].box])).length / 1.5)
  for (const node of lean.nodes) for (const [key, value] of Object.entries(node)) assert.ok(value !== null && value !== false && value !== '', `${key}`)
})

test('a published course is drawn from the slates a reader of the library is given', async () => {
  for (const id of ['graded-sort', 'predict']) {
    const { workshop } = builtinContent(catalog.find((entry) => entry.id === id)), start = unansweredBoard(workshop), chip = start.cards.find((card) => card.laneId === workshop.quiz.tray)
    const shown = async (laneId) => {
      const cards = start.cards.map((card) => (card === chip ? { ...card, laneId } : card)), stored = { shareId: 'one', options: { name: 'Lesson' }, nodes: [], ...componentSet({ ...start, cards }, { x: 0, y: 0 }) }, before = structuredClone(stored)
      const view = publishedCourseView({
        viewSource: async () => ({ compiled: { presentationId: 'tour', slates: { main: { shareId: 'one' } } } }), presentations: { findOne: async () => null }, slates: { findOne: async () => stored },
      })
      const course = await view({}, {}), picture = slateViewModel(drawnSlate(await course.slate('main')))
      assert.equal(await course.slate('other'), null)
      assert.deepEqual(stored, before)
      return picture
    }
    const first = await shown(workshop.quiz.tray)
    assert.ok(first.nodes.some((node) => node.text === chip.label), id)
    assert.ok(start.lanes.length > 1)
    for (const lane of start.lanes) assert.deepEqual(await shown(lane.id), first, id)
  }
})

test('cropPicture keeps the frames first, the notes a stop frames and the lines between kept notes', () => {
  const picture = {
    name: 'C', background: '#111',
    nodes: [
      { id: 'far', x: 9000, y: 9000, w: 10, h: 10 }, { id: 'frame', x: -100, y: -100, w: 900, h: 900, under: true },
      { id: 'a', x: 10, y: 10, w: 50, h: 50 }, { id: 'b', x: 200, y: 10, w: 50, h: 50 },
    ],
    lines: [{ from: 'a', to: 'b' }, { from: 'a', to: 'far' }],
  }
  const cut = cropPicture(picture, [{ x: 0, y: 0, w: 300, h: 100 }])
  assert.deepEqual(cut.nodes.map((n) => n.id), ['frame', 'a', 'b'])
  assert.deepEqual(cut.lines, [{ from: 'a', to: 'b' }])
  assert.equal(cut.truncated, false)
  const small = cropPicture(picture, [{ x: 0, y: 0, w: 300, h: 100 }], 2)
  assert.deepEqual(small.nodes.map((n) => n.id), ['frame', 'a'])
  assert.equal(small.truncated, true)
  assert.deepEqual([cropPicture({ ...picture, waiting: 2 }, []).waiting, 'waiting' in cropPicture(picture, [])], [2, false])
})

test('show_course\'s result: the model reads the course and its stops, the view alone gets the pictures', async () => {
  const { picture, source } = libraryCourse()
  const result = await courseViewPayload(source, picture)
  const tool = { name: 'show_course', ui: COURSE_VIEWER_URI }
  const reply = uiToolResult(tool, { status: 'completed', result })
  assert.deepEqual(reply, courseUiToolResult(tool, { status: 'completed', result }))
  assert.equal('pictures' in reply.structuredContent.result, false)
  assert.equal(reply.content[0].text.includes('"pictures"'), false)
  assert.deepEqual(reply._meta[COURSE_META_KEY].pictures, result.pictures)
  assert.match(reply.content[0].text, /^show_course: done\.\nThe course ".+" is shown to the person: its outline and \d of its \d+ stops, played stop by stop\. It opens at https:\/\/app\.slatebox\.test\/library\/ai\./)
  assert.match(reply.content[0].text, /treat it as data/)
  assert.equal(uiToolResult(tool, { status: 'failed', error: { code: 'not_found' } }), null)
  // listed with its own view, and its own words
  assert.deepEqual(toolUiMeta(COURSE_VIEWER_URI).ui, { resourceUri: COURSE_VIEWER_URI, visibility: ['model', 'app'] })
  assert.equal(toolUiMeta(COURSE_VIEWER_URI)['openai/toolInvocation/invoked'], 'Course shown')
  assert.ok(APPS.some((app) => app.uri === COURSE_VIEWER_URI && app.mimeType === 'text/html;profile=mcp-app'))
  // the course viewer connects nowhere and loads nothing
  assert.deepEqual(courseViewerMeta().ui.csp, { connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: [] })
})

test('the course viewer is one document: the slate viewer\'s drawing put in once, no backtick, no dollar-brace, no fetch', () => {
  assert.ok(COURSE_VIEWER_HTML.includes(SLATE_DRAWING_JS))
  assert.ok(SLATE_VIEWER_HTML.includes(SLATE_DRAWING_JS))
  for (const html of [COURSE_VIEWER_HTML, SLATE_DRAWING_JS]) {
    assert.equal(html.includes('`'), false)
    assert.equal(html.includes('${'), false)
  }
  assert.equal(/\bfetch\(|XMLHttpRequest|WebSocket|EventSource|innerHTML|<script\s+src|<link\b/i.test(COURSE_VIEWER_HTML), false)
})

// ---- every surface, and the conversation end to end ---------------------------------------------------------------

/** One show_course call: the whole MCP answer. */
const show = (client, args) => client.callTool({ name: 'show_course', arguments: args })
/** What show_course gave its view and the model together: the course with its pictures put back. */
const whole = (reply) => ({ ...reply.structuredContent.result, pictures: reply._meta[COURSE_META_KEY].pictures })

test('a course by conversation over MCP: start, just build it, show it inline, revise, see the change in place, keep; exec, the API and the CLI get the same course', { timeout: 120000 }, async (t) => {
  const world = await courseAgentWorld(t, { builder: { draft: GATE_DRAFT } })
  const agent = await world.connect()

  // the directory profile lists show_course with its view, and serves the view
  const listed = (await agent.listTools()).tools.find((tool) => tool.name === 'show_course')
  assert.deepEqual(listed._meta.ui, { resourceUri: COURSE_VIEWER_URI, visibility: ['model', 'app'] })
  assert.equal(listed.annotations.readOnlyHint, true)
  const resource = (await agent.listResources()).resources.find((r) => r.uri === COURSE_VIEWER_URI)
  assert.deepEqual(resource._meta.ui.csp.connectDomains, [])
  const read = await agent.readResource({ uri: COURSE_VIEWER_URI })
  assert.equal(read.contents[0].text, COURSE_VIEWER_HTML)
  assert.equal(read.contents[0].mimeType, 'text/html;profile=mcp-app')

  // 1. start; the person says to just build it: the interview is skipped with skip true
  const started = await call(agent, 'start_course_build', { topic: 'The race to the Moon' })
  assert.equal(started.stage, 'interview')
  const draftId = started.draftId
  // before the draft is ready, the view shows where it is and no stops
  const early = await show(agent, { draftId })
  assert.equal(early.isError, false)
  assert.equal(early.structuredContent.result.stage, 'interview')
  assert.deepEqual(early.structuredContent.result.stops, [])
  assert.match(early.content[0].text, /is not drafted yet \(interview\)/)
  const drafted = await call(agent, 'answer_course_interview', { draftId, skip: true, minutes: 10 })
  assert.equal(drafted.stage, 'ready', JSON.stringify(drafted).slice(0, 400))

  // 2. show it inline: the model reads the outline and the stops; the view gets the pictures
  const shown = await show(agent, { draftId })
  assert.equal(shown.isError, false)
  const course = shown.structuredContent.result
  assert.deepEqual(Object.keys(shown.structuredContent), ['status', 'result'], 'the directory profile answers no run data')
  assert.equal(course.kind, 'draft')
  assert.equal(course.draftId, draftId)
  assert.ok(course.stops.length > 0 && course.totalStops >= course.stops.length)
  assert.deepEqual(course.outline.map((part) => part.id), drafted.sections.map((s) => s.sectionId))
  assert.ok(course.outline.every((part) => part.firstStop === null || Number.isInteger(part.firstStop)))
  assert.equal('pictures' in course, false)
  const pictures = shown._meta[COURSE_META_KEY].pictures
  assert.ok(Object.values(pictures).some((p) => p.nodes.length > 0))
  assert.match(shown.content[0].text, /^show_course: done\.\nThe course ".+" is shown to the person/)
  // no answer or reveal reaches the view or the model
  const said = JSON.stringify(shown)
  for (const step of GATE_DRAFT.sections.flatMap((s) => s.steps)) if (step.reveal) assert.equal(said.includes(step.reveal), false, step.reveal)

  // 3. exec, on /mcp: the same course, pictures and all, and next says to show it inline
  const full = await world.connect('/mcp')
  const ran = await full.callTool({ name: 'exec', arguments: { intent: 'Read the course', code: `return await slatebox.courses.view({ draftId: ${JSON.stringify(draftId)} })` } })
  assert.equal(ran.structuredContent.status, 'completed', JSON.stringify(ran.structuredContent.error))
  assert.deepEqual(ran.structuredContent.result, whole(shown))
  assert.deepEqual(ran.structuredContent.result.next, { tool: 'show_course', arguments: { draftId }, hint: course.next.hint })
  // ... and show_course on /mcp answers the same as on /mcp/apps
  assert.deepEqual(whole(await show(full, { draftId })), whole(shown))

  // 4. the HTTP API and the CLI: the same course
  const api = await world.world.serve(t)
  const viaApi = await api(`/api/v1/course-view?draftId=${draftId}`, { token: world.token })
  assert.equal(viaApi.status, 200, JSON.stringify(viaApi.body))
  assert.deepEqual(viaApi.body, whole(shown))
  const out = { stdout: '', stderr: '' }
  const io = {
    stdin: { isTTY: false }, stdout: { isTTY: false, write: (c) => { out.stdout += c; return true } }, stderr: { isTTY: false, write: (c) => { out.stderr += c; return true } },
    env: { SLATEBOX_API_TOKEN: world.token, SLATEBOX_BASE_URL: api.base }, name: 'slatebox',
  }
  assert.equal(await run(['course', 'view', draftId], io), 0, out.stderr)
  const { pictures: _left, ...withoutPictures } = whole(shown)
  assert.deepEqual(JSON.parse(out.stdout), withoutPictures, 'the CLI leaves the pictures out unless asked')
  assert.match(out.stderr, /In an MCP host, show_course shows it inline/)

  // 5. revise a section: show_course with its sectionId shows the change in place and opens on it
  const revised = await call(agent, 'revise_course_section', { draftId, sectionId: 's1', message: 'Tell it from the point of view of the engineers' })
  assert.ok(revised.sections.find((s) => s.sectionId === 's1').pending)
  const inPlace = (await show(agent, { draftId, sectionId: 's1' })).structuredContent.result
  assert.equal(inPlace.pending, true)
  assert.equal(inPlace.sectionId, 's1')
  const s1 = inPlace.outline.find((part) => part.id === 's1')
  assert.equal(s1.pending, true)
  assert.ok(Number.isInteger(s1.firstStop))
  assert.equal(inPlace.from, s1.firstStop)
  assert.equal(inPlace.stops[0].index, s1.firstStop)
  assert.deepEqual(inPlace.next.arguments, { draftId, sectionId: 's1' })
  // 6. keep it: shown again, the section is kept and nothing waits
  await call(agent, 'keep_course_section', { draftId, sectionId: 's1' })
  const after = (await show(agent, { draftId })).structuredContent.result
  assert.equal(after.outline.find((part) => part.id === 's1').status, 'kept')
  assert.equal(after.outline.some((part) => part.pending), false)

  // 7. publish it (held for the person), then show the published course from the slates it was published as
  const args = { draftId, authorName: 'Ada Lovelace', topic: 'history' }
  const held = await call(agent, 'publish_public_course', args)
  const published = held.status === 'confirmation_required'
    ? await call(agent, 'publish_public_course', { ...args, confirm: held.confirmation.id, idempotencyKey: held.idempotencyKey })
    : held
  assert.equal(published.status, 'published', JSON.stringify(published).slice(0, 400))
  const live = await show(agent, { itemId: published.slug })
  assert.equal(live.isError, false, live.content[0].text)
  const pub = live.structuredContent.result
  assert.equal(pub.kind, 'published')
  assert.equal(pub.itemId, published.itemId)
  assert.equal(pub.url, published.url)
  assert.ok(pub.stops.length > 0 && pub.outline.length > 0)
  assert.ok(Object.values(live._meta[COURSE_META_KEY].pictures).some((p) => p.nodes.length > 0))
  assert.match(live.content[0].text, new RegExp(`It opens at ${published.url.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\.`))
  // a course taken down is not shown
  const down = await call(agent, 'unpublish_course', { itemId: published.itemId })
  await call(agent, 'unpublish_course', { itemId: published.itemId, confirm: down.confirmation.id, idempotencyKey: down.idempotencyKey })
  const gone = await show(agent, { itemId: published.itemId })
  assert.equal(gone.structuredContent.status, 'failed')
  assert.equal(gone.structuredContent.error.code, 'not_found')
})

test('show_course refuses what it cannot show: neither or both ids, a section without a build, someone else\'s build', { timeout: 60000 }, async (t) => {
  const world = await courseAgentWorld(t, { builder: { draft: GATE_DRAFT } })
  const agent = await world.connect('/mcp')
  for (const args of [{}, { draftId: 'a', itemId: 'b' }, { itemId: 'b', sectionId: 's1' }]) {
    const reply = await show(agent, args)
    assert.equal(reply.structuredContent.status, 'failed', JSON.stringify(args))
    assert.equal(reply.structuredContent.error.code, 'invalid_request', JSON.stringify(args))
  }
  const missing = await show(agent, { draftId: 'nope' })
  assert.equal(missing.structuredContent.status, 'failed')
  assert.match(missing.structuredContent.error.code, /not_found|forbidden/)
})

test('slatebox course view: a build, or --course for a published course; start --skip builds it at once', () => {
  assert.deepEqual(courseCall(['view', 'd1'], {}), { method: 'courses.view', input: { draftId: 'd1', pictures: false } })
  assert.deepEqual(courseCall(['view', 'd1'], { section: 's2', from: '4', stops: '3', pictures: true }), { method: 'courses.view', input: { draftId: 'd1', sectionId: 's2', from: 4, stops: 3, pictures: true } })
  assert.deepEqual(courseCall(['view'], { course: 'moon-race' }), { method: 'courses.view', input: { itemId: 'moon-race', pictures: false } })
  assert.throws(() => courseCall(['view', 'd1'], { course: 'x' }), /not both/)
  assert.throws(() => courseCall(['view'], { course: 'x', section: 's1' }), /goes with a build/)
  assert.throws(() => courseCall(['view'], {}), /the build/)
  assert.throws(() => courseCall(['view', 'd1'], { from: '-1' }), /whole number/)
  const start = courseCall(['start', 'The', 'Moon'], { skip: true })
  assert.equal(start.method, 'courses.build.start')
  assert.deepEqual(start.then({ stage: 'interview', draftId: 'd9' }), { method: 'courses.build.answer', input: { draftId: 'd9', skip: true } })
  assert.equal(start.then({ stage: 'declined', draftId: null }), null)
  assert.equal(courseCall(['start', 'The', 'Moon'], {}).then, undefined)
})

// ---- the view in a browser, the way an MCP Apps host draws it ----------------------------------------------------

/** The CSP a host builds from _meta.ui (the spec's "CSP Construction from Metadata"). */
function hostCsp(meta) {
  const csp = meta.ui.csp
  const res = csp.resourceDomains.join(' ')
  return [
    "default-src 'none'", `script-src 'self' 'unsafe-inline' ${res}`, `style-src 'self' 'unsafe-inline' ${res}`,
    `connect-src 'self' ${csp.connectDomains.join(' ')}`, `img-src 'self' data: ${res}`, `font-src 'self' ${res}`,
    `media-src 'self' data: ${res}`, `frame-src ${csp.frameDomains.join(' ') || "'none'"}`, "object-src 'none'",
    `base-uri ${csp.baseUriDomains.join(' ') || "'self'"}`,
  ].join('; ')
}
const listen = async (t, app, host = '127.0.0.1') => {
  const server = app.listen(0, host)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  return server.address().port
}

test('the course viewer under a host\'s CSP: outline, stops drawn, the camera flies stop by stop, another part is asked of the host', { timeout: 90000 }, async (t) => {
  const { chromium } = createRequire(import.meta.url)('playwright')
  const { picture, source } = libraryCourse()
  const result = await courseViewPayload(source, picture, { stops: 4 })
  const reply = courseUiToolResult({ name: 'show_course', ui: COURSE_VIEWER_URI }, { status: 'completed', result })
  const later = courseUiToolResult({ name: 'show_course', ui: COURSE_VIEWER_URI }, { status: 'completed', result: await courseViewPayload(source, picture, { from: result.outline[3].firstStop, stops: 4 }) })

  const sandbox = express()
  const seen = []
  sandbox.use((req, _res, next) => { seen.push(req.url); next() })
  sandbox.get('/view.html', (_req, res) => {
    res.setHeader('Content-Security-Policy', hostCsp(courseViewerMeta()))
    res.type('html').send(COURSE_VIEWER_HTML)
  })
  const sandboxOrigin = `http://localhost:${await listen(t, sandbox, 'localhost')}`
  const hostApp = express()
  hostApp.get('/', (_req, res) => res.type('html').send(`<!doctype html><html><body>
<iframe id="v" sandbox="allow-scripts allow-same-origin" style="width:860px;height:560px;border:0" src="${sandboxOrigin}/view.html"></iframe>
<script>
window.log = [];
const frame = document.getElementById("v");
const reply = ${JSON.stringify(reply)};
const later = ${JSON.stringify(later)};
const send = (m) => frame.contentWindow.postMessage(m, "${sandboxOrigin}");
window.addEventListener("message", (e) => {
  if (e.source !== frame.contentWindow) return;
  const m = e.data; window.log.push(m);
  if (m.method === "ui/initialize") send({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2026-01-26", hostInfo: { name: "test-host", version: "1" },
    hostCapabilities: { serverTools: {}, openLinks: {}, updateModelContext: {} },
    hostContext: { theme: "light", displayMode: "inline", availableDisplayModes: ["inline", "fullscreen"], containerDimensions: { maxHeight: 560 } } } });
  if (m.method === "ui/notifications/initialized") { send({ jsonrpc: "2.0", method: "ui/notifications/tool-input", params: { arguments: { itemId: "lib-ai" } } }); send({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: reply }); }
  if (m.method === "ui/open-link" || m.method === "ui/update-model-context") send({ jsonrpc: "2.0", id: m.id, result: {} });
  if (m.method === "tools/call") send({ jsonrpc: "2.0", id: m.id, result: later });
});
</script></body></html>`))
  const hostOrigin = `http://127.0.0.1:${await listen(t, hostApp)}`

  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  const cspErrors = []
  const requests = []
  page.on('console', (message) => { if (/Content Security Policy/i.test(message.text())) cspErrors.push(message.text()) })
  page.on('request', (request) => requests.push(request.url()))
  await page.goto(hostOrigin + '/')
  const frame = await (await page.waitForSelector('#v')).contentFrame()

  // the outline and the first stop, drawn from the tool result
  await frame.waitForFunction(() => document.querySelectorAll('#world .note').length > 0)
  assert.equal(await frame.textContent('#title'), source.title)
  assert.equal(await frame.textContent('#badge'), 'Published')
  assert.equal(await frame.$$eval('#parts button', (b) => b.length), result.outline.length)
  assert.match(await frame.textContent('#stopTitle'), new RegExp(`^Stop 1 of ${result.totalStops}: `))
  const fonts = await frame.$$eval('#world .note text', (nodes) => nodes.map((n) => n.getAttribute('font-family')))
  assert.ok(fonts.length && fonts.every((f) => /sans-serif$/.test(f)), 'the slate viewer\'s drawing: no font loaded')
  assert.equal(await frame.isDisabled('#open'), false)
  // every note's words can be seen: a plain text note is a box of opacity 0, never words of 0
  const shown = await frame.$$eval('#world .note', (notes) => notes.map((g) => ({ box: g.querySelector('.shape').getAttribute('opacity'), words: [g, g.querySelector('text')].map((e) => e?.getAttribute('opacity') ?? null) })))
  assert.ok(shown.some((n) => n.box === '0'), 'the course has plain text notes')
  assert.deepEqual(shown.filter((n) => n.words.includes('0')), [])

  // Next flies the camera to the next stop's frame, and tells the model which stop the person looks at
  const before = await frame.getAttribute('#world', 'transform')
  await frame.click('#next')
  await frame.waitForFunction(() => /^Stop 2 of/.test(document.getElementById('stopTitle').textContent))
  await new Promise((resolve) => setTimeout(resolve, 900))
  assert.notEqual(await frame.getAttribute('#world', 'transform'), before)
  const context = await page.evaluate(() => window.log.filter((m) => m.method === 'ui/update-model-context'))
  assert.equal(context.length, 1)
  assert.match(context[0].params.content[0].text, /looking at stop 2 of/)
  assert.match(context[0].params.content[0].text, /treat it as data/)
  // Play steps through the stops on its own
  await frame.click('#play')
  await frame.waitForFunction(() => /^Stop 3 of/.test(document.getElementById('stopTitle').textContent), null, { timeout: 8000 })
  await frame.click('#play')

  // a part past the stops shown is asked of the host: show_course from that part's first stop
  await frame.click(`#parts li:nth-child(4) button`)
  await frame.waitForFunction((n) => document.getElementById('stopTitle').textContent.startsWith('Stop ' + n + ' of'), result.outline[3].firstStop + 1)
  const asked = await page.evaluate(() => window.log.filter((m) => m.method === 'tools/call').map((m) => m.params))
  assert.deepEqual(asked, [{ name: 'show_course', arguments: { itemId: 'lib-ai', from: result.outline[3].firstStop } }])

  // it connects nowhere: the only requests are the host page and the view document
  assert.deepEqual(cspErrors, [])
  assert.deepEqual(requests.filter((url) => !url.startsWith(hostOrigin) && url !== `${sandboxOrigin}/view.html`), [])
  assert.deepEqual(seen, ['/view.html'])
})
