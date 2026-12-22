// A course's cold load (course cold load, 2026-12-13). Lighthouse mobile put the quick run of AI literacy at work
// (/library/ai-literacy-at-work/play?run=quick) at LCP 10.1 s, TBT 2.5 s on TEST v2.34.0: the page held only the boot
// splash until the app, the player and engine chunks, five server calls and the whole course slate (489 notes, 24 boards,
// two long tasks of 1.4 and 1.6 s at 4x) had all arrived and been drawn. These tests hold the fixes:
//   1. the play route ships the first stop in its HTML (server/first-load/course-shell.mjs): the stop the player opens on
//      (the same shared functions), only its notes, framed as the player's camera frames it (the engine's cameraFor), the
//      words set larger than the engine's (so the server's paint stays the largest), the title alone for a session;
//   2. it is read only for a published course, kept per version (server/first-load/course-shell-read.mjs);
//   3. the app hands off from it once the first stop has landed, and nothing waits on it that need not: the enterprise
//      chunk waits for the hand-off, the presentation player's chunk and the item's read are not fetched ahead of the
//      course;
//   4. the presenter does not block on the full course: the course slate loads in slices, and only the first stop's
//      boards are drawn before its cut (the rest just before the camera goes to them, on demand, or while idle once the
//      learner has used the page).
// Run: node --import ./scripts/one-engine.mjs --test scripts/course-cold.test.mjs
import { courseSlateId } from '../web/app/server/learn/course-mark.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { Camera, cameraFor } from 'slateboxjs'
import 'slateboxjs/workshops/behaviour'
import { COURSE_FRAME, COURSE_SHELL, COURSE_SHELL_ID, courseShellFit, courseShellHead, courseShellHtml, courseShellSlug, courseShellStart, courseShellView } from '../web/app/server/first-load/course-shell.mjs'
import { SHELL_SLATE_FIELDS, createCourseShellReader, shellSearch } from '../web/app/server/first-load/course-shell-read.mjs'
import { compileCourse, forClient } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { courseSlateDoc } from '../web/app/server/learn/course-publish.mjs'
import { courseSlateBoards } from '../web/app/server/methods/presentationStepSlateRead.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { quickTour } from '../web/app/imports/api/common/learn/course-quick.mjs'
import { openingFirst } from '../web/app/imports/api/common/learn/course-opening.mjs'
import { askedStart } from '../web/app/imports/api/common/learn/course-play.mjs'
import { HAND_OFF_MS, handOffAfter, hasCourseShell, hasServerPage, markPageDrawn } from '../web/app/imports/api/client/page-drawn.mjs'
import { courseShellUp, whenPageDrawn } from '../web/app/imports/api/client/course-shell.mjs'
import { COURSE_QUIET_MS, afterFirstSlate } from '../web/app/imports/api/client/first-load.mjs'
import { SLICE_LOAD, eachInSlices, loadPresentedInSlices, mountLiveDeck } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { COURSE_SLATE_PARTS, courseShellSlate, joinCourseSlate, readCourseSlateAhead, readCourseSlatePieces, takeCourseSlateRead } from '../web/app/imports/api/client/course-shell.mjs'
import { COURSE_SLATE_PARTS_MAX, courseSlateCopy, courseSlatePart, readStepSlate } from '../web/app/server/methods/presentationStepSlateRead.mjs'
import { stopBoards } from '../web/app/imports/ui/components/presentations/learnMode.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms))

// The real course, compiled as it is published (one course slate, 48 stops, a quick run of 8, 24 boards).
const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-literacy-at-work')
const COMPILED = forClient(compileCourse(AI.script, { path: AI.steps }))
const SLATE = COMPILED.slates[0]
const TOUR = COMPILED.tour
const SCRIPT = AI.script
// the course slate as it is stored (course-publish.mjs), and its boards as the player reads them (stepSlate)
const DOC = courseSlateDoc(SLATE, { ids: { slateId: courseSlateId('builtin-course-ai-literacy-at-work', 7, SLATE.key), shareId: 'share1' }, itemId: 'builtin-course-ai-literacy-at-work', version: 7, now: 1, applyPlan: applyPlanToJSON, validate: validateWorkshop })
const BOARDS = courseSlateBoards(DOC)
const SLATE_JSON = { options: { containerStyle: DOC.options.containerStyle || { backgroundColor: SLATE.background } }, nodes: DOC.nodes }
const viewOf = (search, extra = {}) => courseShellView({ title: AI.title, minutes: 40, tour: TOUR, script: SCRIPT, slate: SLATE_JSON, boards: BOARDS, search, ...extra })

// ---- 1. the first stop in the HTML -------------------------------------------------------------------------------------

test('the shell is for a library item\'s player only', () => {
  assert.equal(courseShellSlug('/library/ai-literacy-at-work/play'), 'ai-literacy-at-work')
  for (const path of ['/library/ai-literacy-at-work', '/library/ai-literacy-at-work/play/x', '/library//play', '/canvas/abc', '/library/a b/play']) assert.equal(courseShellSlug(path), null, path)
})

test('the shell opens on the stop the player opens on: the quick run\'s warm-up, the course\'s, ?step=, never a recall', () => {
  // the player (CourseSlatePlayer) picks it so: the tour it plays, then askedStart, else the first stop
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  // (the tour with every badge check question held: course-play.mjs heldQuestions, the shell's too)
  assert.match(player, /const held = useMemo\(\(\) => heldQuestions\(state\.slates\.tour\), \[state\.slates\.tour\]\)/)
  assert.match(player, /quickTour\(held, state\.script\)/)
  assert.match(player, /openingFirst\(quickStops \|\| held, \{ from: quickStops \? held : null \}\)/)
  assert.match(player, /const at = askedStart\(tour, asked\)/)
  const played = (quick) => openingFirst(quick ? quickTour(TOUR, SCRIPT) : TOUR, { from: quick ? TOUR : null })
  const quick = courseShellStart({ tour: TOUR, script: SCRIPT, search: '?run=quick' })
  assert.equal(quick.stop.id, played(true).steps[0].id)
  assert.equal(quick.quick, true)
  const full = courseShellStart({ tour: TOUR, script: SCRIPT, search: '' })
  assert.equal(full.stop.id, played(false).steps[0].id)
  const some = played(false).steps[9]
  const asked = courseShellStart({ tour: TOUR, script: SCRIPT, search: `?step=${some.id}` })
  assert.equal(asked.stop.id, askedStart(played(false), some.id))
  assert.equal(asked.index, 9)
  assert.equal(asked.asked, true)
  assert.equal(courseShellStart({ tour: TOUR, script: SCRIPT, search: '?step=nowhere' }).index, 0)
  assert.equal(courseShellStart({ tour: TOUR, script: SCRIPT, search: '?recall=3' }), null)
})

test('the shell draws only the first stop\'s notes, framed on its box, words set larger than the engine sets them', () => {
  const view = viewOf('?run=quick')
  const stop = courseShellStart({ tour: TOUR, script: SCRIPT, search: '?run=quick' }).stop
  assert.equal(view.stopId, stop.id)
  assert.match(view.line, /^Stop 1 of \d+ · about 10 min$/)
  // a handful of notes, never the course's 489
  assert.ok(view.wide.notes.length > 0 && view.wide.notes.length <= COURSE_SHELL.maxNotes, `${view.wide.notes.length} notes`)
  assert.ok(view.wide.notes.length < DOC.nodes.length / 20)
  // the box framed is the stop's own, in the area's units
  assert.deepEqual([view.wide.box.width, view.wide.box.height], [stop.box.width, stop.box.height])
  // every note drawn is in (or just around) that box, at its place on the slate
  for (const note of view.wide.notes) {
    const x = note.x + view.wide.ox
    const y = note.y + view.wide.oy
    assert.ok(x < stop.box.x + stop.box.width * 1.1 && x + note.w > stop.box.x - stop.box.width * 0.1, `note at ${x}`)
    assert.ok(y < stop.box.y + stop.box.height * 1.1 && y + note.h > stop.box.y - stop.box.height * 0.1, `note at ${y}`)
  }
  // the prompt's words, set the course shell's textBias (2%) larger than the note's own size: the engine's paint is never
  // strictly larger, and the words stand where the engine's will (the hand-off is still: course-shell-handoff.test.mjs)
  const prompt = DOC.nodes.find((n) => n.options.id === `${stop.id}__prompt`)?.options
  assert.ok(prompt, 'the stop has its prompt note')
  const drawn = view.wide.notes.find((n) => n.text && prompt.text.startsWith(n.text.slice(0, 30)))
  assert.ok(drawn, 'its prompt is drawn')
  assert.ok(drawn.fontSize >= prompt.fontSize * 1.015 && drawn.fontSize <= prompt.fontSize * 1.03, `${drawn.fontSize} vs ${prompt.fontSize}`)
  // a phone plays the phone column (course-phone-play.mjs): the prompt where that puts it
  const phonePrompt = BOARDS.find((b) => b.stepId === stop.id)?.phone?.notes?.[`${stop.id}__prompt`]
  assert.ok(phonePrompt, 'the stop has a phone station')
  const p = view.phone.notes.find((n) => n.text === drawn.text)
  assert.equal(p.x + view.phone.ox, phonePrompt.x)
  assert.equal(p.w, phonePrompt.width)
  // the HTML: the shell's element, both areas, the bar's words, nothing of the slate's far notes
  const html = courseShellHtml(view)
  assert.ok(html.includes(`id="${COURSE_SHELL_ID}"`))
  assert.ok(html.includes('class="sb-cw sb-d"') && html.includes('class="sb-cw sb-p"'))
  assert.ok(html.includes(view.line))
  const far = DOC.nodes.find((n) => typeof n.options.text === 'string' && n.options.text.length > 30 && Math.abs((n.options.x ?? n.options.xPos) - stop.box.x) > 20000)
  assert.ok(far && !html.includes(far.options.text.slice(0, 30).replaceAll('&', '&amp;')), 'a far note is not in the page')
  assert.ok(html.length < 40000, `${html.length} bytes`)
  // its largest words' face is asked for from the head (font-display: block: one paint, in the course's face)
  assert.match(courseShellHead(view), /<link rel="preload" href="\/fonts\/[a-z-]+\/[a-z-]+-latin-[\w-]+-normal\.woff2" as="font"/)
  assert.match(html, /font-display:block/)
  assert.match(courseShellHead(view), /noindex/)
})

test('the shell frames the stop as the player\'s camera does (the engine\'s cameraFor, under the course bar)', () => {
  const view = viewOf('?run=quick')
  for (const [screen, area] of [[{ w: 412, h: 823 }, view.phone], [{ w: 390, h: 844 }, view.phone], [{ w: 1440, h: 900 }, view.wide], [{ w: 1024, h: 768 }, view.wide]]) {
    for (const bar of [0, 112, 150]) {
      const phone = screen.w < 600
      const top = Math.max(64, bar + view.extra + 12)
      const cam = cameraFor({ x: area.box.x, y: area.box.y, width: area.box.width, height: area.box.height }, screen, { fill: phone ? 0.96 : view.fill, top, bottom: 70, maxScale: 8 })
      const fit = courseShellFit(screen, area, { fill: view.fill, extra: view.extra, bar })
      assert.ok(Math.abs(fit.scale - cam.scale) < 1e-9, `${screen.w}: scale ${fit.scale} vs ${cam.scale}`)
      // the box's middle lands where the camera puts its centre (the screen's middle, moved by dy)
      assert.ok(Math.abs(fit.x + cam.cx * fit.scale - screen.w / 2) < 1e-6)
      assert.ok(Math.abs(fit.y + cam.cy * fit.scale - (screen.h / 2 + cam.dy)) < 1e-6)
    }
  }
  // the shell's guess at the bar is never more than the bar's own height (a larger guess would frame the stop smaller
  // than the player does, and the player's paint would become the largest): a guest's bar is 144 px on a phone, 152 wide
  assert.ok(COURSE_FRAME.bar <= 144)
})

test('the shell\'s script frames the area for the window before the first paint, and shows the title alone for a session', () => {
  const view = viewOf('?run=quick')
  const html = courseShellHtml(view)
  const run = ({ w, h, token = null, key = 'Meteor.loginToken' }) => {
    const dom = new JSDOM(`<!doctype html><html><head></head><body>${html}</body></html>`, { runScripts: 'dangerously', url: 'https://app.slatebox.test/library/ai-literacy-at-work/play?run=quick', beforeParse(win) {
      Object.defineProperty(win, 'innerWidth', { value: w, configurable: true })
      Object.defineProperty(win, 'innerHeight', { value: h, configurable: true })
      if (token) win.localStorage.setItem(key, token)
    } })
    return dom.window.document.getElementById(COURSE_SHELL_ID)
  }
  // a phone keeps the phone column's area, framed as courseShellFit frames it (jsdom lays nothing out: bar 0)
  const phone = run({ w: 412, h: 823 })
  assert.equal(phone.querySelector('.sb-d'), null)
  const fit = courseShellFit({ w: 412, h: 823 }, view.phone, { fill: view.fill, extra: view.extra, bar: 0 })
  assert.equal(phone.querySelector('.sb-p').style.transform.replace(/,\s*/g, ','), `translate(${fit.x}px,${fit.y}px) scale(${fit.scale})`)
  assert.notEqual(phone.className, 'sb-only')
  // a wide window keeps the wide area
  const wide = run({ w: 1440, h: 900 })
  assert.equal(wide.querySelector('.sb-p'), null)
  assert.ok(wide.querySelector('.sb-d').style.transform.includes('scale('))
  // someone with a session may be resuming elsewhere: the course's title alone
  const resuming = run({ w: 412, h: 823, token: 'abc' })
  assert.equal(resuming.className, 'sb-only')
  // a token kept under Meteor's key with a suffix (as new-shell.mjs reads it) is a session too
  assert.equal(run({ w: 412, h: 823, token: 'abc', key: 'Meteor.loginToken:/:/app' }).className, 'sb-only')
  // ...unless the address names the stop (the player opens there too)
  const askedHtml = courseShellHtml(viewOf(`?step=${view.stopId}`))
  assert.match(askedHtml, /var asked=true/)
  assert.match(html, /var asked=false/)
  // hidden once the app has drawn the page (page-drawn.mjs), never removed under React
  assert.match(html, /html\.sb-drawn #sb-course\{display:none\}/)
})

test('no stop, no slate or a recall: the course\'s title alone; nothing without a title', () => {
  assert.equal(courseShellHtml(courseShellView({ title: '' })), '')
  const only = courseShellView({ title: 'A <course>', tour: TOUR, script: SCRIPT, slate: SLATE_JSON, boards: BOARDS, search: '?recall=2' })
  const html = courseShellHtml(only)
  assert.match(html, /class="sb-only"/)
  assert.ok(html.includes('A &lt;course&gt;') && !html.includes('A <course>'))
  assert.ok(!html.includes('class="sb-cstage"'))
})

// ---- 2. read for a published course only, kept per version ------------------------------------------------------------

function reader(overrides = {}) {
  const calls = { item: 0, version: 0, deck: 0, slate: 0, fields: null }
  const item = { _id: 'builtin-course-ai-literacy-at-work', slug: AI.slug, kind: 'course', status: 'published', title: AI.title, publishedVersion: 7, ...overrides.item }
  const deps = {
    findItem: async (slug) => { calls.item += 1; return slug === item.slug ? item : null },
    findVersion: async () => { calls.version += 1; return { content: { kind: 'course', script: SCRIPT, course: { minutes: 40 } }, compiled: { presentationId: 'p1', slates: { [SLATE.key]: { shareId: 'share1' } } } } },
    findDeck: async () => { calls.deck += 1; return { deck: TOUR } },
    findSlate: async (shareId, fields) => { calls.slate += 1; calls.fields = fields; return shareId === 'share1' ? DOC : null },
    ...overrides.deps,
  }
  return { shells: createCourseShellReader(deps), calls }
}

test('the shell is read for a published course only, its version and slate kept, and only the fields it draws', async () => {
  const { shells, calls } = reader()
  const view = await shells.read(AI.slug, '?run=quick&utm_source=x')
  assert.equal(view.stopId, viewOf('?run=quick').stopId)
  assert.ok(view.wide.notes.length > 0)
  await shells.read(AI.slug, '?run=quick')
  await shells.read(AI.slug, '')
  assert.deepEqual([calls.item, calls.version, calls.deck, calls.slate], [3, 1, 1, 1], 'one item read a page view; the version, its tour and its slate once')
  // never a note's comments, artwork, links or rules
  for (const field of Object.keys(calls.fields)) assert.doesNotMatch(field, /comments|svgContent|link|rules|history|ownerId|userId/)
  assert.ok(SHELL_SLATE_FIELDS['nodes.options.text'] && !SHELL_SLATE_FIELDS.nodes)
  for (const item of [{ status: 'draft' }, { kind: 'presentation' }, { course: { reports: { hiddenAt: new Date() } } }, { publishedVersion: 0 }]) {
    assert.equal(await reader({ item }).shells.read(AI.slug, ''), null, JSON.stringify(item))
  }
  assert.equal(await shells.read('nope', ''), null)
  assert.equal(shellSearch(new URLSearchParams('run=quick&step=a&recall=2&x=1')), '?run=quick&step=a&recall=2')
})

test('the play route serves the shell before any other library page, under the player\'s title', () => {
  const startup = read('web/app/server/startup.js')
  const branch = startup.indexOf('const playSlug = courseShellSlug(pathname)')
  assert.ok(branch > 0 && branch < startup.indexOf('const librarySlug = librarySlugOf(pathname)'))
  assert.match(startup, /sink\.appendToHead\(courseShellHead\(view\)\)\s*\n(\s*\/\/.*\n)?\s*sink\.appendToBody\(courseShellHtml\(\{ \.\.\.view, slug: playSlug \}\)\)/)
  assert.match(startup, /findItem: \(slug, fields\) => LibraryItems\.findOneAsync\(\{ slug, status: 'published', kind: 'course' \}, \{ fields \}\)/)
})

// ---- 3. the hand-off, and nothing ahead of the course ------------------------------------------------------------------

function page({ shell = true, path = '/library/ai-literacy-at-work/play' } = {}) {
  const dom = new JSDOM(`<!doctype html><html><body>${shell ? `<main id="${COURSE_SHELL_ID}"></main>` : ''}</body></html>`, { url: `https://app.slatebox.test${path}` })
  return dom.window
}

test('the course shell is the server\'s page: the enterprise chunk waits for the hand-off, which waits for the first stop', async () => {
  const win = page()
  assert.equal(hasCourseShell(win.document), true)
  assert.equal(hasServerPage(win.document), true)
  assert.equal(courseShellUp(win.document), true)
  let ran = 0
  afterFirstSlate(win, () => { ran += 1 }, { every: 5, idleTimeout: 10, courseQuiet: 40 })
  await wait(40)
  assert.equal(ran, 0, 'the enterprise chunk waits while the course\'s first stop is the server\'s')
  const drawn = whenPageDrawn(win.document)
  markPageDrawn(win.document)
  await drawn
  assert.equal(courseShellUp(win.document), false)
  // (jsdom has no requestIdleCallback: afterFirstSlate's 200 ms timer stands in for the idle moment)
  for (let i = 0; i < 30 && !ran; i += 1) await wait(20)
  assert.equal(ran, 1, 'and comes once the player has drawn it')
  // by default it waits on after the stop is drawn, for the learner's first key or press (or COURSE_QUIET_MS)
  const quiet = page()
  let pressed = 0
  afterFirstSlate(quiet, () => { pressed += 1 }, { every: 5, idleTimeout: 10 })
  markPageDrawn(quiet.document)
  await wait(400)
  assert.equal(pressed, 0, 'drawn, but nobody has used the page yet')
  quiet.dispatchEvent(new quiet.Event('pointerdown'))
  assert.equal(pressed, 1, 'the first press brings it')
  assert.ok(COURSE_QUIET_MS >= 10000)
  // a player page without the shell (a presentation) is as it was: no wait
  const plain = page({ shell: false })
  let at = 0
  afterFirstSlate(plain, () => { at += 1 })
  assert.equal(at, 1)
  // the safety net gives a course longer than a page (a phone draws a course slate for long)
  const timers = []
  handOffAfter({ setTimeout: (fn, ms) => { timers.push(ms); return 1 }, clearTimeout() {}, document: page().document })
  handOffAfter({ setTimeout: (fn, ms) => { timers.push(ms); return 1 }, clearTimeout() {}, document: page({ shell: false }).document })
  assert.deepEqual(timers, [HAND_OFF_MS.course, HAND_OFF_MS.page])
})

test('the player hands off once its first stop has landed (or failed), and draws nothing over the shell meanwhile', () => {
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /if \(!event\.flying\) markPageDrawn\(\)/)
  assert.match(player, /if \(alive\) setFailed\(true\)\s*\n\s*\/\/[^\n]*\n\s*markPageDrawn\(\)/)
  assert.match(player, /\{!shellUp && \(<>\s*\n\s*\{!mounted && !failed && <PlayLoading/)
  const course = read('web/app/imports/ui/pages/CoursePlayer.jsx')
  assert.match(course, /return courseShellUp\(\) \? null : \(/)
  assert.match(course, /useEffect\(\(\) => \{ if \(failure\) markPageDrawn\(\) \}, \[failure\]\)/)
  // under the shell no item is read (its poster never shows): library demand's play comes from the enrollment, once drawn
  assert.match(course, /useEffect\(\(\) => \{\s*\n\s*if \(shell\) return undefined\s*\n[^\n]*\n\s*readLibraryItem\(slug\)/)
  assert.match(course, /if \(shell\) whenPageDrawn\(\)\.then\(\(\) => \{ if \(!gone\) reportLibraryDemand\('play', taken\.item\) \}\)/)
  const play = read('web/app/imports/ui/pages/LibraryPlay.jsx')
  // a course known from its shell: its player at once (no library.get first), never the presentation player's chunk
  assert.match(play, /const \[kind, setKind\] = useState\(shellCourse \? 'course' : null\)/)
  assert.match(play, /if \(!hasCourseShell\(\)\) loadPresent\(\)\.catch/)
  assert.match(play, /if \(!shellCourse\) read\(\)/)
  assert.doesNotMatch(play, /whenPageDrawn/, 'no item read after the hand-off either')
  // and reads the course slate the shell names while the player's chunk loads (course-shell.mjs)
  assert.match(play, /if \(shellCourse\) readCourseSlateAhead\(courseShellSlate\(\), \(shareId\) => readCourseSlatePieces\(\(input\) => Meteor\.callAsync\('presentations\.stepSlate', input\), shareId\)\)/)
  // the course player's chunk (the engine with it) is evaluated in slices
  assert.match(play, /slicedImport\(typeof module === 'undefined' \? null : module, '\.\/CoursePlayer', \(\) => import\('\.\/CoursePlayer'\)\)/)
})

// ---- 4. the presenter does not block on the full course ----------------------------------------------------------------

test('a course slate loads in slices of the engine\'s partial loads, settled once; a small one in one go', async () => {
  const calls = []
  let clock = 0
  const slate = {
    loadJSON: async (json, preserve, skipZoom, main, load) => { calls.push({ n: json.nodes.length, preserve, skipZoom, load, options: Boolean(json.options) }); clock += 3 },
    settleLoad: () => calls.push('settle'),
  }
  let pauses = 0
  const nodes = Array.from({ length: 300 }, (_, i) => ({ options: { id: `n${i}`, text: `${i}` }, relationships: { associations: i % 10 === 0 ? [{ parentId: `n${i}`, childId: `n${i + 1}` }] : [] } }))
  let holding = 0
  const heldDuring = []
  slate.holdUntilLoaded = (promise) => { holding += 1; promise.then(() => { holding -= 1 }); return promise }
  const load = slate.loadJSON
  slate.loadJSON = async (...args) => { heldDuring.push(holding); return load(...args) }
  const pieces = await loadPresentedInSlices(slate, { options: { containerStyle: {} }, nodes }, { pause: async () => { pauses += 1 }, now: () => clock })
  assert.ok(heldDuring.length > 100 && heldDuring.every((n) => n === 1), 'every piece loads inside one document-load hold')
  assert.ok(pieces > 100)
  assert.equal(calls.at(-1), 'settle')
  assert.equal(calls.filter((c) => c === 'settle').length, 1)
  const loads = calls.filter((c) => c !== 'settle')
  assert.ok(loads.every((c) => c.load.partial === true && c.skipZoom === true), 'every piece partial, the camera left alone')
  assert.equal(loads[0].preserve, false)
  assert.ok(loads.slice(1).every((c) => c.preserve === true))
  assert.equal(loads.filter((c) => c.options).length, 1, 'only the first piece carries the slate\'s options')
  assert.equal(loads.filter((c) => !c.load.linesOnly).reduce((n, c) => n + c.n, 0), 300, 'every note once')
  // the page gets the thread back every SLICE_LOAD.ms (here each piece is 3 ms: three pieces a slice)
  assert.ok(pauses >= Math.floor(pieces / Math.ceil(SLICE_LOAD.ms / 3)) - 1, `${pauses} pauses for ${pieces} pieces`)
  // a small slate, or an engine without settleLoad, loads as it always did
  const one = []
  await loadPresentedInSlices({ loadJSON: async (...args) => one.push(args), settleLoad() {} }, { nodes: nodes.slice(0, 10) }, { pause: async () => {} })
  await loadPresentedInSlices({ loadJSON: async (...args) => one.push(args) }, { nodes }, { pause: async () => {} })
  assert.equal(one.length, 2)
  assert.deepEqual(one.map((args) => args.slice(1)), [[false, true], [false, true]])
  // learn mode loads so; present mode as it always did
  const presenter = read('web/app/imports/ui/components/presentations/livePresenter.mjs')
  assert.match(presenter, /if \(learning\) await loadPresentedInSlices\(slate, presented, \{ pause: browserPause\(win0\)/)
  assert.match(presenter, /else await slate\.loadJSON\(presented, false, true\)/)
})

// The presenter on jsdom (as learn-mode.test.mjs): the real Camera over a recorded canvas, boards that say when drawn.
async function stage({ start = 0, size = { w: 1440, h: 900 }, log = null } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>')
  const win = dom.window
  const doc = win.document
  // (log: each task the presenter gives back, 'Y', and each board drawn, 'A')
  if (log) win.scheduler = { yield: () => { log.push('Y'); return Promise.resolve() } }
  const host = doc.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: size.w, configurable: true })
  Object.defineProperty(host, 'clientHeight', { value: size.h, configurable: true })
  let vb = { x: 0, y: 0, width: 1000, height: 1000 }
  const slate = {
    canvas: { viewbox(...args) { if (!args.length || args[0] == null) return { ...vb }; const [x, y, width, height] = args; vb = { x, y, width, height }; return this } },
    nodes: { allNodes: [], one: () => null },
    loadJSON: async () => {},
    disablePanZoom() {}, enablePanZoom() {}, effect() { return true }, destroy() {},
    // the engine's document-load hold (Slate holdUntilLoaded) and its one pass putting lines under the notes
    holdUntilLoaded(promise) { holds.n += 1; promise.then(() => { holds.n -= 1 }); return promise },
    keepLinesUnderNotes() { holds.kept.push(holds.n) },
  }
  const holds = { n: 0, kept: [], atAttach: [] }
  slate.camera = new Camera(slate)
  const Slatebox = { slate: function Facade() { this.init = async () => ({ v2: slate }) } }
  const drawn = []
  const updates = []
  const attach = (_slate, model, opts) => {
    holds.atAttach.push(holds.n)
    drawn.push(opts.scope)
    log?.push('A')
    return { model, opts, setReadOnly() {}, whenDrawn: async () => {}, pulse() {}, destroy() {}, update(view) { updates.push([opts.scope, view]) } }
  }
  const tour = { ...TOUR, steps: TOUR.steps.filter((s) => s.slate === SLATE.key) }
  const steps = []
  const player = await mountLiveDeck({
    host, Slatebox, slateJSON: { options: { containerStyle: { backgroundColor: SLATE.background } }, nodes: [] }, deck: tour, name: SLATE.title,
    onStep: (e) => steps.push({ ...e, drawnThen: [...drawn] }), mode: 'learn', start,
    // (log: 'S' as the learner part starts, reading the boards)
    learn: { boards: log ? () => { log.push('S'); return SLATE.boards } : SLATE.boards, attach, onAnswer: async () => true },
  })
  const scopeOf = (id) => SLATE.boards.find((b) => b.id === id)?.scope
  return { win, doc, host, player, drawn, steps, tour, scopeOf, holds, updates }
}

test('only the first stop\'s boards are drawn before its cut; the others before the camera goes to them, or when asked', async () => {
  const first = TOUR.steps.findIndex((s) => stopBoards(s).length > 0)
  const { player, drawn, steps, tour, scopeOf, holds, updates } = await stage({ start: first })
  const own = stopBoards(tour.steps[first]).map(scopeOf)
  for (const scope of own) assert.ok(drawn.includes(scope), 'the first stop\'s own board is drawn')
  assert.ok(drawn.length < SLATE.boards.length / 2, `${drawn.length} of ${SLATE.boards.length} boards drawn before the first cut`)
  // a stop further on: its board is drawn before the camera moves to it (each in a task of its own: prepare)
  const later = tour.steps.findIndex((s, i) => i > first + 3 && stopBoards(s).some((id) => !drawn.includes(scopeOf(id))))
  const target = stopBoards(tour.steps[later]).map(scopeOf)
  await player.goTo(later, { instant: true })
  const move = steps.find((e) => e.index === later && e.flying)
  assert.ok(move, 'the move was said')
  for (const scope of target) assert.ok(move.drawnThen.includes(scope), 'drawn before the camera moves')
  assert.equal(steps.at(-1).index, later)
  // asked for while not drawn (a learner's saved answer): what it is asked is kept, and done once it is drawn
  const ahead = tour.steps.findIndex((s, i) => i > later && stopBoards(s).some((id) => !drawn.includes(scopeOf(id))))
  const askedId = stopBoards(tour.steps[ahead]).find((id) => !drawn.includes(scopeOf(id)))
  const stand = player.board(askedId)
  assert.ok(stand?.pending, 'board(id) answers for a board not drawn yet')
  assert.ok(!drawn.includes(scopeOf(askedId)), 'and does not draw it there and then')
  stand.update({ saved: 'mine' })
  assert.ok(!updates.some(([scope]) => scope === scopeOf(askedId)), 'kept until it is drawn')
  await player.goTo(ahead, { instant: true })
  assert.ok(drawn.includes(scopeOf(askedId)), 'drawn before its stop')
  assert.deepEqual(updates.filter(([scope]) => scope === scopeOf(askedId)).map(([, view]) => view), [{ saved: 'mine' }], 'then what it was asked')
  assert.equal(player.board(askedId).pending, undefined, 'board(id) is the board once drawn')
  assert.equal(player.board('no-such-board'), null)
  // once the learner uses the page, the stops after the one on screen are drawn while it is idle; never before
  const fresh = await stage({ start: first })
  await fresh.player.goTo(first, { instant: true })
  const landed = fresh.drawn.length
  await wait(300)
  assert.equal(fresh.drawn.length, landed, 'nothing is drawn ahead before the learner uses the page')
  fresh.host.querySelector('.sbp-host').dispatchEvent(new fresh.win.Event('pointerdown', { bubbles: true }))
  for (let i = 0; i < 60 && fresh.drawn.length === landed; i += 1) await wait(20)
  assert.ok(fresh.drawn.length > landed, 'the next stops\' boards drawn once the learner has used the page')
  assert.equal(new Set(fresh.drawn).size, fresh.drawn.length)
  fresh.player.destroy()
  // never twice
  assert.equal(new Set(drawn).size, drawn.length)
  // each board drawn as one document load (no per-note pass over every line), then its lines put under once
  await wait(20)
  assert.ok(holds.atAttach.length && holds.atAttach.every((n) => n > 0), 'every board drawn inside a load hold')
  assert.ok(holds.kept.length >= holds.atAttach.length, 'the lines put under the notes once per board drawn')
  player.destroy()
})

test('a host that names no first stop has every board drawn at once, as before', async () => {
  const { player, drawn } = await stage({ start: null })
  assert.equal(drawn.length, new Set(SLATE.boards.map((b) => b.id)).size)
  player.destroy()
})

// ---- 5. course TBT pass (2026-12-14): no task of half a second after the course slate is in -----------------------------

/** A stop's region as the presenter reads it (its box, its beats' boxes, as much again around them). */
function regionOf(step) {
  const boxes = [step?.box, step?.narrow, ...(Array.isArray(step?.beats) ? step.beats.map((b) => b?.box) : [])]
    .filter((b) => b && [b.x, b.y, b.width, b.height].every(Number.isFinite) && b.width > 0 && b.height > 0)
  if (!boxes.length) return null
  const x0 = Math.min(...boxes.map((b) => b.x)); const y0 = Math.min(...boxes.map((b) => b.y))
  const x1 = Math.max(...boxes.map((b) => b.x + b.width)); const y1 = Math.max(...boxes.map((b) => b.y + b.height))
  const mx = (x1 - x0) / 2; const my = (y1 - y0) / 2
  return { x0: x0 - mx, y0: y0 - my, x1: x1 + mx, y1: y1 + my }
}
const inRegion = (r, o) => Boolean(r && o && o.x >= r.x0 && o.x <= r.x1 && o.y >= r.y0 && o.y <= r.y1)

test('the first cut draws its stop\'s own boards only; the rest of its region before the first move away', async () => {
  const tour = { ...TOUR, steps: TOUR.steps.filter((s) => s.slate === SLATE.key) }
  // a stop whose region holds a board that is not its own (a neighbor's, under the matte at its rest)
  const first = tour.steps.findIndex((step) => stopBoards(step).length > 0 && SLATE.boards.some((b) => !stopBoards(step).includes(b.id) && inRegion(regionOf(step), b.origin)))
  assert.ok(first >= 0, 'the course has such a stop')
  const own = new Set(stopBoards(tour.steps[first]))
  const neighbor = SLATE.boards.find((b) => !own.has(b.id) && inRegion(regionOf(tour.steps[first]), b.origin))
  const { player, drawn, steps, scopeOf } = await stage({ start: first })
  await player.goTo(first, { instant: true })
  assert.deepEqual(new Set(drawn), new Set([...own].map(scopeOf)), 'only the first stop\'s own boards at its cut')
  assert.ok(!drawn.includes(neighbor.scope))
  // the first move away: the region it leaves is drawn before the camera moves
  const next = first + 1
  await player.goTo(next, { instant: true })
  const move = steps.find((e) => e.index === next && e.flying)
  assert.ok(move.drawnThen.includes(neighbor.scope), 'the region the move leaves drawn before it')
  assert.equal(new Set(drawn).size, drawn.length, 'never twice')
  player.destroy()
})

test('every board is drawn in a task of its own: the first stop\'s and each move\'s, in the order the moves were asked', async () => {
  const log = []
  const first = TOUR.steps.findIndex((s) => stopBoards(s).length > 0)
  const { player, drawn, steps } = await stage({ start: first, log })
  await player.goTo(first, { instant: true })
  const later = TOUR.steps.findIndex((s, i) => i > first + 3 && stopBoards(s).length > 1)
  // two moves asked at once: they land in the order asked, each board of each drawn in a task of its own
  const one = player.goTo(later, { instant: true })
  const two = player.goTo(later + 1, { instant: true })
  await Promise.all([one, two])
  assert.ok(drawn.length >= 2)
  assert.equal(log[log.indexOf('S') - 1], 'Y', 'the learner part starts in a task of its own')
  assert.equal(log[log.indexOf('A') - 1], 'Y', 'the first board after the page had the thread back')
  assert.ok(log.indexOf('S') < log.indexOf('A'))
  for (let i = 1; i < log.length; i += 1) assert.ok(!(log[i] === 'A' && log[i - 1] === 'A'), `two boards in one task at ${i}: ${log.join('')}`)
  const landed = steps.filter((e) => !e.flying).map((e) => e.index)
  assert.ok(landed.indexOf(later) < landed.lastIndexOf(later + 1), 'the moves land in the order asked')
  assert.equal(steps.at(-1).index, later + 1)
  player.destroy()
})

test('a move whose boards are still being drawn is the one in hand at once: a second Next goes on from it', async () => {
  const first = TOUR.steps.findIndex((s) => stopBoards(s).length > 0)
  const { player, drawn, steps, scopeOf } = await stage({ start: first, log: [] })
  await player.goTo(first, { instant: true })
  // a stop further on with a board not drawn yet: its move waits for that board's own task
  const later = TOUR.steps.findIndex((s, i) => i > first + 3 && stopBoards(s).some((id) => !drawn.includes(scopeOf(id))))
  const moving = player.goTo(later, { instant: true })
  assert.equal(player.index(), later, 'the stop asked for is the current one as the move starts (as before boards were drawn in tasks)')
  // (a second Next pressed now reads index() and beat(): from the stop asked for, never the one being left)
  await moving
  assert.equal(player.index(), later)
  assert.ok(steps.some((e) => e.index === later && !e.flying), 'and the move lands')
  player.destroy()
})

test('the presenter yields between its own steps in learn mode: notes centred in slices, the learner in a task of its own', async () => {
  let clock = 0
  let pauses = 0
  const nodes = Array.from({ length: 40 }, () => ({ centerText() { clock += 3 } }))
  await eachInSlices(nodes, (node) => node.centerText(), { pause: async () => { pauses += 1 }, now: () => clock, budget: 8 })
  assert.ok(pauses >= 12, `${pauses} pauses for 40 notes of 3 ms`)
  // present mode (no pause): every note in one go, as before
  let n = 0
  await eachInSlices([1, 2, 3, 4, 5], () => { n += 1 })
  assert.equal(n, 5)
  const presenter = read('web/app/imports/ui/components/presentations/livePresenter.mjs')
  assert.match(presenter, /await eachInSlices\(inView, \(node\) => \{ try \{ node\.centerText\?\.\(\) \} catch \{[^}]*\} \}, \{ pause: learnPause, now: clock \}\)/)
  assert.match(presenter, /if \(learnPause\) await learnPause\(\)\s*\n\s*const learner = learning \? await mountLearner\(/)
  // the course player: the slate's text parsed, the presenter started and the first cut made, each in a task of its own
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const \{ json, boards \} = await joinCourseSlate\(answers, givePageBack\)/)
  assert.match(player, /await givePageBack\(\)\s*\n\s*if \(!alive\) return\s*\n\s*const ctl = await mountPresentation\(/)
  const after = player.slice(player.indexOf('presenter.current = ctl'))
  assert.ok(after.indexOf('await givePageBack()') < after.indexOf('courseRef.current.attach(ctl)'))
})

test('the course slate is read ahead from the shell\'s address, handed to the player once; a failed read is made again', async () => {
  const html = courseShellHtml(viewOf('', { shareId: 'share1' }))
  assert.match(html, /<main id="sb-course"[^>]* data-slate="share1"/)
  assert.doesNotMatch(courseShellHtml(viewOf('', { shareId: 'bad id"><x' })), /data-slate/)
  assert.doesNotMatch(courseShellHtml(viewOf('')), /data-slate/)
  const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`)
  assert.equal(courseShellSlate(dom.window.document), 'share1')
  assert.equal(courseShellSlate(new JSDOM('<!doctype html><body></body>').window.document), null)
  // the reader names the slate it drew
  const reader = createCourseShellReader({
    findItem: async () => ({ _id: 'i1', slug: 'ai-literacy-at-work', kind: 'course', status: 'published', title: AI.title, publishedVersion: 7 }),
    findVersion: async () => ({ content: { kind: 'course', script: SCRIPT, course: { minutes: 40 } }, compiled: { presentationId: 'p1', slates: { [SLATE.key]: { shareId: 'share1' } } } }),
    findDeck: async () => ({ deck: TOUR }),
    findSlate: async (shareId) => (shareId === 'share1' ? DOC : null),
  })
  assert.equal((await reader.read('ai-literacy-at-work', '')).slate, 'share1')
  // read once, handed over once
  const calls = []
  assert.equal(readCourseSlateAhead('share1', async (id) => { calls.push(id); return { slateJSON: '{}' } }), true)
  assert.equal(readCourseSlateAhead('share1', async () => { calls.push('again') }), false)
  assert.equal(readCourseSlateAhead(null, async () => {}), false)
  assert.equal(readCourseSlateAhead('a b', async () => {}), false)
  assert.deepEqual(await takeCourseSlateRead('share1'), { slateJSON: '{}' })
  assert.equal(takeCourseSlateRead('share1'), null)
  assert.deepEqual(calls, ['share1'])
  readCourseSlateAhead('share2', async () => { throw new Error('offline') })
  await assert.rejects(takeCourseSlateRead('share2'))
  // the player takes it, and reads again when it failed; the server lets the sign-in and enrollment past it
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const ahead = takeCourseSlateRead\(shareId\)\s*\n\s*const early = ahead \? await ahead\.catch\(\(\) => null\) : null\s*\n\s*const answers = early\?\.\[0\]\?\.slateJSON \? early : await readCourseSlatePieces\(\(input\) => Meteor\.callAsync\('presentations\.stepSlate', input\), shareId\)/)
  assert.match(read('web/app/server/methods/presentationStepSlate.js'), /check\(shareId, String\)[\s\S]{0,600}this\.unblock\(\)/)
})

test('a course slate is read in pieces of about the same size, each parsed in a task of its own, its notes joined in order', async () => {
  const deps = { findSlate: async (id) => (id === 'share1' ? DOC : null), canRead: async () => true }
  const whole = await readStepSlate(deps, { shareId: 'share1' })
  assert.equal(whole.part, undefined, 'no parts asked: the whole slate, as before')
  const calls = []
  const answers = await readCourseSlatePieces((input) => { calls.push(input); return readStepSlate(deps, input) }, 'share1')
  assert.deepEqual(calls.map((c) => [c.part, c.parts]), Array.from({ length: COURSE_SLATE_PARTS }, (_, i) => [i, COURSE_SLATE_PARTS]))
  assert.ok(answers[0].boards?.length && answers.slice(1).every((a) => !a.boards), 'the boards come with the first piece')
  const sizes = answers.map((a) => a.slateJSON.length)
  assert.ok(Math.max(...sizes) < whole.slateJSON.length / 2, `each piece well under the whole (${sizes} of ${whole.slateJSON.length})`)
  let pauses = 0
  const joined = await joinCourseSlate(answers, async () => { pauses += 1 })
  assert.deepEqual(joined.json, JSON.parse(whole.slateJSON), 'the pieces joined are the slate')
  assert.deepEqual(joined.boards, whole.boards)
  assert.equal(pauses, COURSE_SLATE_PARTS + 1, 'each piece parsed in a task of its own')
  // a server that answers whole whatever it is asked: its first answer is the slate, never four of it
  const old = await joinCourseSlate([whole, whole, whole, whole])
  assert.equal(old.json.nodes.length, JSON.parse(whole.slateJSON).nodes.length)
  await assert.rejects(joinCourseSlate([]))
  // only a course slate is cut; a piece that is not one is refused; too many pieces reads whole
  await assert.rejects(readStepSlate(deps, { shareId: 'share1', part: 4, parts: 4 }), /not a piece/)
  assert.equal((await readStepSlate(deps, { shareId: 'share1', part: 0, parts: COURSE_SLATE_PARTS_MAX + 1 })).part, undefined)
  const plain = await readStepSlate({ findSlate: async () => ({ shareId: 'p1', options: { name: 'Mine' }, nodes: [{ options: { id: 'n1', text: 'Hi' } }] }), canRead: async () => true }, { shareId: 'p1', part: 1, parts: 2 })
  assert.equal(plain.part, undefined)
  assert.equal(JSON.parse(plain.slateJSON).nodes.length, 1)
  // every note in exactly one piece, the options in the first only
  const copy = courseSlateCopy(DOC)
  const pieces = [0, 1, 2].map((k) => JSON.parse(courseSlatePart(copy, k, 3)))
  assert.ok(pieces[0].options && !pieces[1].options && !pieces[2].options)
  assert.deepEqual(pieces.flatMap((p) => p.nodes), JSON.parse(copy).nodes)
  // the method takes them
  const method = read('web/app/server/methods/presentationStepSlate.js')
  assert.match(method, /check\(part, Match\.Maybe\(Match\.Integer\)\)/)
  assert.match(method, /\{ userId: this\.userId, shareId, \.\.\.\(parts != null && \{ part: part \?\? 0, parts \}\) \}/)
})
