// Canvas lazy panels (2026-12-15): the comments drawer and the presence corner load after the canvas
// (web/app/imports/ui/common/later-parts.mjs), and a comment note's address opens its thread (note-focus.mjs
// threadOfNote). The browser half is scripts/canvas-lazy-panels.spec.mjs; the chunk's contents are in
// scripts/client-lazy-modules.test.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { IDLE_TIMEOUT_MS, RETRY_MS, keepLoading, loadOnce, whenIdle } from '../web/app/imports/ui/common/later-parts.mjs'
import { threadOfNote } from '../web/app/imports/ui/common/note-focus.mjs'
import { SLATE_CHUNKS } from '../web/app/imports/api/client/first-load.mjs'
import { badgeNotes, commentCounts } from '../web/app/imports/api/common/comment-badges.mjs'
import { opensCanvasPage } from '../web/app/imports/ui/common/canvas-frame.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

test('loadOnce: one load shared by every caller, the module kept once it arrived', async () => {
  let calls = 0
  const mod = { CornerPresence: () => null }
  const load = loadOnce(() => { calls++; return Promise.resolve(mod) })
  assert.equal(load.loaded(), null, 'nothing before the first load')
  const [a, b] = await Promise.all([load(), load()])
  assert.equal(a, mod)
  assert.equal(b, mod)
  assert.equal(calls, 1, 'one import for both')
  assert.equal(load.loaded(), mod, 'a page that mounts again draws the part at once')
  assert.equal(await load(), mod)
  assert.equal(calls, 1)
})

test('loadOnce: a failed load is tried again next time, never cached', async () => {
  let calls = 0
  const load = loadOnce(() => { calls++; return calls === 1 ? Promise.reject(new Error('offline')) : Promise.resolve('drawer') })
  await assert.rejects(load(), /offline/)
  assert.equal(load.loaded(), null)
  assert.equal(await load(), 'drawer')
  assert.equal(calls, 2)
  // a load that throws before it returns a promise is a failure too, not a crash of the page
  const throws = loadOnce(() => { throw new Error('no chunk') })
  await assert.rejects(throws(), /no chunk/)
})

test('whenIdle: the browser\'s next idle moment, at most the timeout later; a timer where there is no requestIdleCallback', () => {
  const asked = []
  const cancelled = []
  const idleWin = { requestIdleCallback: (fn, opts) => { asked.push(opts); fn(); return 7 }, cancelIdleCallback: (h) => cancelled.push(h), setTimeout, clearTimeout }
  let ran = 0
  const cancel = whenIdle(idleWin, () => { ran++ })
  assert.equal(ran, 1)
  assert.deepEqual(asked, [{ timeout: IDLE_TIMEOUT_MS }])
  cancel()
  assert.deepEqual(cancelled, [7])

  const timers = []
  const cleared = []
  const safari = { setTimeout: (fn, ms) => { timers.push(ms); return 3 }, clearTimeout: (h) => cleared.push(h) }
  const stop = whenIdle(safari, () => {}, { fallback: 900 })
  assert.deepEqual(timers, [900])
  stop()
  assert.deepEqual(cleared, [3])
})

test('keepLoading: a part that failed to load asks again while it is on the page, and stops when it leaves', async () => {
  const flush = () => new Promise((resolve) => setImmediate(resolve))
  let calls = 0
  let online = false
  const load = loadOnce(() => { calls++; return online ? Promise.resolve({ CornerPresence: 'pill' }) : Promise.reject(new Error('offline')) })
  const timers = []
  const clock = { setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length }, clearTimeout: (h) => { timers[h - 1].cleared = true } }
  const got = []
  keepLoading(load, (mod) => got.push(mod), clock)
  await flush()
  assert.equal(calls, 1)
  assert.deepEqual(got, [])
  assert.equal(timers.length, 1, 'a failed load is asked again later, not only on a remount (the drawer and the corner never remount)')
  assert.equal(timers[0].ms, RETRY_MS)
  timers[0].fn()
  await flush()
  assert.equal(calls, 2)
  assert.equal(timers.length, 2, 'still offline: asked again later')
  online = true
  timers[1].fn()
  await flush()
  assert.equal(calls, 3)
  assert.deepEqual(got, [{ CornerPresence: 'pill' }], 'back online: the part shows without a reload')
  assert.equal(timers.length, 2, 'nothing more once it arrived')
  // a part that leaves the page stops asking
  online = false
  let tries = 0
  const gone = loadOnce(() => { tries++; return Promise.reject(new Error('offline')) })
  const stop = keepLoading(gone, () => assert.fail('a part that left never draws'), clock)
  await flush()
  stop()
  assert.equal(timers[2].cleared, true, 'its retry is cancelled')
  assert.equal(tries, 1)
  assert.match(read('imports/ui/common/LaterPart.jsx'), /useEffect\(\(\) => \(mod \? undefined : keepLoading\(load, \(arrived\) => setMod\(\(\) => arrived\)\)\), \[mod, load\]\)/)
})

test('threadOfNote: a comment note\'s address opens its thread; any other note, or none, opens nothing', () => {
  const comment = { options: { id: 'c1', isComment: true } }
  const plain = { options: { id: 'n1' } }
  const slate = { nodes: { allNodes: [plain, comment] } }
  assert.equal(threadOfNote(slate, 'c1'), comment)
  assert.equal(threadOfNote(slate, 'n1'), null)
  assert.equal(threadOfNote(slate, 'gone'), null)
  assert.equal(threadOfNote(slate, null), null)
  assert.equal(threadOfNote(null, 'c1'), null)
})

test('the canvas page: presence asked for at mount and fetched with the canvas, the drawer when idle after drawing or on first open', () => {
  const canvas = read('imports/ui/pages/Canvas.jsx')
  // presence: its chunk is one of the slate's start chunks, and the page asks for it as it mounts
  assert.ok(SLATE_CHUNKS.includes('../imports/ui/components/presence/CanvasPresence'))
  assert.match(read('client/canvas-prefetch.js'), /'\.\.\/imports\/ui\/components\/presence\/CanvasPresence': \(\) => import\('\.\.\/imports\/ui\/components\/presence\/CanvasPresence'\)/)
  assert.match(canvas, /useEffect\(\(\) => \{ loadPresence\(\)\.catch\(/)
  const presence = read('imports/ui/components/presence/CanvasPresence.jsx')
  assert.match(presence, /export \{ default as AgentPresenceListener \} from '\.\.\/AgentPresenceListener'/)
  assert.match(presence, /export \{ default as CornerPresence \} from '\.\/CornerPresence'/)
  // the drawer: fetched when the browser is next idle once the slate is drawn; mounted once a thread is first opened
  assert.match(canvas, /useEffect\(\(\) => boardLoaded \? whenIdle\(window, \(\) => \{ loadComments\(\)\.catch\(/)
  assert.match(canvas, /if \(commentDrawerOpts\.open\) commentsAskedRef\.current = true/)
  assert.match(canvas, /\{commentsAsked && <LaterPart load=\{loadComments\} \{\.\.\.commentDrawerOpts\} \/>\}/)
  assert.doesNotMatch(canvas, /<CommentDrawer /)
  // the drawer, mounted with a thread to show, draws closed once so it still slides in
  assert.match(read('imports/ui/components/CommentDrawer.jsx'), /open=\{mounted && Boolean\(open\)\}/)
  // a comment note's address: its thread opens after the camera's flight is asked for
  assert.match(canvas, /const thread = threadOfNote\(slate\.current, askedNote\)\n\s+if \(thread\) openComments\(thread\)/)
})

test('a later part renders the arrived chunk\'s part alone, never the page around it', () => {
  const part = read('imports/ui/common/LaterPart.jsx')
  assert.match(part, /useState\(\(\) => load\.loaded\(\)\)/, 'a chunk already here draws in the first render')
  assert.match(part, /setMod\(\(\) => arrived\)/, 'its own state: the arrival renders this part only')
})

test('the hand-off: the drawn slate renders the canvas page once; the facilitation bars\' ref renders only their box', () => {
  const canvas = read('imports/ui/pages/Canvas.jsx')
  const page = canvas.slice(canvas.indexOf('export default function Canvas() {'))
  // A callback ref's setState runs in the commit of the drawn slate and re-renders its owner at once, in the same task:
  // the bars' element and top live in their own component, never in the page's state.
  assert.doesNotMatch(page, /useState\(null\)\s*\n\s*const facilitationTop|ref=\{setFacilitationBars\}/)
  assert.match(page, /<FacilitationBars>\n\s*<VotingBar /)
  const bars = canvas.slice(canvas.indexOf('function FacilitationBars({ children })'), canvas.indexOf('export default function Canvas() {'))
  assert.match(bars, /const \[facilitationBars, setFacilitationBars\] = React\.useState\(null\)/)
  assert.match(bars, /<Box ref=\{setFacilitationBars\} data-facilitation-bars=""/)
})

test('the app\'s frame takes the canvas\'s shape before the canvas page is first painted (no whole-page layout shift)', () => {
  const canvas = read('imports/ui/pages/Canvas.jsx')
  // Main.jsx drops the page padding and the main drawer and shows the canvas's toolbar on a slate's address from the first
  // paint (before the canvas page's chunk mounts), and on onCanvas, set in a layout effect, before the page's first paint.
  const main = read('imports/ui/Main.jsx')
  assert.match(main, /const canvasMounted = useAtomValue\(onCanvas\)/)
  assert.match(main, /const frameOnCanvas = canvasMounted \|\| opensCanvasPage\(location\.pathname\)/)
  // the drawer and the page's margins follow the frame; the canvas's toolbar still waits for the page to mount
  assert.match(main, /\{Meteor\.user\(\) && !embeddedSlate && !frameOnCanvas && \(/)
  assert.match(main, /open=\{\(mdmq \? isMainDrawerOpen : mobileNavOpen\) && !frameOnCanvas\}/)
  assert.match(main, /\{isOnCanvas \? <CanvasToolbar /)
  assert.match(main, /const isOnCanvas = canvasMounted\n/)
  for (const path of ['/canvas/abc123', '/canvas/abc123/n1', '/canvas/abc123/n1/embed']) assert.ok(opensCanvasPage(path), path)
  for (const path of ['/canvas', '/canvas/', '/canvas/new', '/canvas/new/', '/new', '/library/x', '/', '', null]) assert.ok(!opensCanvasPage(path), String(path))
  assert.match(canvas, /React\.useLayoutEffect\(\(\) => \{\n\s+if \(asEmbed\) setEmbeddedSlate\(true\)\n\s+setOnCanvas\(true\)\n\s+return \(\) => setOnCanvas\(false\)\n\s+\}, \[\]\)/)
  assert.equal(canvas.match(/setOnCanvas\(true\)/g).length, 1, 'set once, in the layout effect')
})

test('comment badges: on the engine node behind each of the page\'s notes, with the count; none on comment markers', () => {
  const engineNode = () => {
    const node = { badge: null }
    node.setCommentBadge = (count, kind) => { node.badge = { count, kind } }
    node.clearCommentBadge = () => { node.badge = null }
    return node
  }
  // the page's notes are v1 wrappers (compat-facade): options and .v2, no badge methods of their own
  const wrap = (id, extra = {}) => ({ options: { id, ...extra }, v2: engineNode() })
  const open = wrap('n1')
  const done = wrap('n2')
  const quiet = wrap('n3')
  const marker = wrap('c1', { isComment: true })
  quiet.v2.badge = { count: 1, kind: 'resolved' }
  const comments = [{ nodeId: 'n1', resolved: false }, { nodeId: 'n1', resolved: true }, { nodeId: 'n2', resolved: true }, { nodeId: 'c1', resolved: false }]
  badgeNotes([open, done, quiet, marker], comments)
  assert.deepEqual(open.v2.badge, { count: 2, kind: 'unresolved' })
  assert.deepEqual(done.v2.badge, { count: 1, kind: 'resolved' })
  assert.equal(quiet.v2.badge, null, 'a note whose comments went loses its badge')
  assert.equal(marker.v2.badge, null, 'a comment marker carries none')
  // an engine node passed directly works the same
  const bare = Object.assign(engineNode(), { options: { id: 'n1' } })
  badgeNotes([bare], comments)
  assert.deepEqual(bare.badge, { count: 2, kind: 'unresolved' })
  assert.deepEqual(commentCounts(comments).n1, { resolved: 1, unresolved: 1 })
  // (all of the page's comments, read in one place: Undo's sentence about them asks there too)
  const canvas = read('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /const slateComments = \(\) => Comments\.find\(\{\}\)\.fetch\(\)\n/)
  assert.match(canvas, /const comments = slateComments\(\)\n\s+badgeNotes\(slate\.current\.nodes\.allNodes, comments\)/)
})

test('nothing in the canvas\'s corners moves as later parts arrive: the pill waits for Undo and Redo, the closed dial takes no room', () => {
  const pill = read('imports/ui/components/presence/CornerPresence.jsx')
  // hidden (not moved) until Undo and Redo have written where they end, or 3 s
  assert.match(pill, /function useUndoRedoPlaced\(undoRedo\)/)
  assert.match(pill, /getPropertyValue\('--sb-undo-redo-end'\)/)
  assert.match(pill, /visibility: placed \? undefined : 'hidden'/)
  // wanted only once the slate is drawn, after the pill mounted: still waited for
  assert.match(pill, /const \[placed, setPlaced\] = useState\(read\)/)
  assert.match(pill, /const later = setTimeout\(\(\) => setPlaced\(true\), 3000\)/)
  // and the bar under the canvas, which comes with it, has its room measured in the same commit, not a frame later
  const canvas = read('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /React\.useLayoutEffect\(\(\) => \{ placeCorner\.current\?\.\(\) \}, \[narrow, overlayKind, canShowConversation, showHuddle, addInBar, showTools, Boolean\(phoneModeControl\), boardLoaded\]\)/)
  // the canvas says when Undo and Redo will show: the same condition that mounts them
  assert.match(canvas, /\{showTools && slate\.current && <React\.Suspense fallback=\{null\}><UndoRedoControls /)
  assert.match(canvas, /part="CornerPresence"[^\n]*\n[^\n]*undoRedo=\{Boolean\(showTools\)\} \/>/)
  // the + dial's closed actions (the boards row's pictures come later) never grow it upward
  assert.match(read('imports/ui/components/node/QuickNodeActions.jsx'), /'& \.MuiSpeedDial-actionsClosed': \{\n\s+height: 0,\n\s+paddingBottom: 0,\n\s+overflow: 'hidden',/)
})
