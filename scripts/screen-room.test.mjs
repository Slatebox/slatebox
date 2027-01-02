// ONE place says how much of the canvas is taken right now (web/app/imports/api/client/canvas-reserve.mjs): by its own tools, by
// what is docked over it, by a panel beside or under it, by the keyboard. On a phone things kept ending under the zoom bar, each time
// another one, because seven files kept a list of their own (2026-12-28): the third step of a new drawing, the line under a card being
// written, the zoom bar's own + in the strip over Ask Slatebox. Here: what the place says, that whoever moves the view asks it,
// and a guard that finds a list, a number or a fixed thing at the foot of the screen that takes no part.
// Run: node --import ./scripts/one-engine.mjs --test scripts/screen-room.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { canvasReserve, canvasSeen, onlyWhole, over, OVER } from '../web/app/imports/api/client/canvas-reserve.mjs'
import { cornerPlace } from '../web/app/imports/api/common/corner-model.mjs'
import { overlaps, toScreen } from '../web/app/imports/api/common/fit-clear.mjs'
import { previewPlace, READABLE_ZOOM, WHOLE_ZOOM } from '../web/app/imports/api/common/conversation-preview.mjs'

const APP = new URL('../web/app/', import.meta.url)
const read = (path) => readFileSync(new URL(path, APP), 'utf8')
const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height })

/** A window of this size with these boxes in it, by selector; vars: the page's own measures; keyboard: what it covers. */
function screen(t, { width, height, boxes = {}, vars = {}, keyboard = 0 }) {
  const before = { window: globalThis.window, document: globalThis.document }
  const els = Object.entries(boxes).map(([name, box]) => ({ name, isConnected: true, getBoundingClientRect: () => rect(...box), hidden: box.hidden }))
  globalThis.document = { documentElement: {}, querySelectorAll: (query) => els.filter((el) => query.split(', ').includes(OVER[el.name])) }
  globalThis.window = { innerWidth: width, innerHeight: height, document: globalThis.document, visualViewport: { height: height - keyboard, offsetTop: 0 },
    getComputedStyle: (el) => ({ visibility: el.hidden ? 'hidden' : 'visible', getPropertyValue: (name) => vars[name] ?? '' }) }
  t.after(() => { for (const [key, value] of Object.entries(before)) if (value === undefined) delete globalThis[key]; else globalThis[key] = value })
  return els
}

test('what is taken: every tool that can be seen, and what is docked; a hidden one and one that is not there take nothing', (t) => {
  const hidden = Object.assign([12, 620, 42, 82], { hidden: true })
  screen(t, { width: 390, height: 844, boxes: { zoom: [336, 574, 42, 202], undo: hidden, people: [66, 738, 48, 38] } })
  assert.deepEqual(canvasReserve.taken().map(({ left, top }) => [left, top]), [[336, 574], [66, 738]])
  const off = canvasReserve.add({ isConnected: true, getBoundingClientRect: () => rect(8, 500, 200, 40) })
  assert.equal(canvasReserve.taken().length, 3)
  assert.equal(canvasReserve.boxes().length, 1, 'what is docked, alone')
  off()
})

test('what a person sees of the canvas: less the panel beside it, the bar or Ask Slatebox under it, and the keyboard', (t) => {
  const canvas = { getBoundingClientRect: () => rect(0, 64, 390, 780) }
  screen(t, { width: 390, height: 844, vars: { '--sb-canvas-bottom': '74px', '--sb-canvas-right': '0px' } })
  assert.deepEqual(canvasSeen(canvas), { left: 0, right: 390, top: 64, bottom: 770 })
  screen(t, { width: 390, height: 844, vars: { '--sb-canvas-bottom': '74px' }, keyboard: 336 })
  assert.equal(canvasSeen(canvas).bottom, 508)
  screen(t, { width: 1440, height: 900, vars: { '--sb-canvas-right': '344px' } })
  assert.equal(canvasSeen({ getBoundingClientRect: () => rect(0, 64, 1440, 836) }).right, 1096)
  assert.equal(canvasSeen(null), null)
})

test('one number for the foot: a panel, the keyboard or a bar across it counts, the columns in the corners do not', (t) => {
  const canvas = { getBoundingClientRect: () => rect(0, 64, 390, 706) }, vars = { '--sb-canvas-bottom': '74px' }
  const tools = { zoom: [336, 556, 42, 202], undo: [12, 660, 46, 98], people: [66, 720, 48, 38] }
  screen(t, { width: 390, height: 844, boxes: tools, vars })
  assert.equal(canvasReserve.foot(canvas), 0)
  const off = canvasReserve.add({ isConnected: true, getBoundingClientRect: () => rect(12, 540, 312, 104) })
  assert.equal(canvasReserve.foot(canvas), 230, 'a bar with Keep all and Discard all, over Undo and the faces')
  off()
  screen(t, { width: 390, height: 844, boxes: tools, vars, keyboard: 336 })
  assert.equal(canvasReserve.foot(canvas), 262)
  assert.equal(canvasReserve.foot(null), 0)
})

test('the engine is told that one number: at once, again only when it is another, and no more after the slate is gone', async (t) => {
  const { tellFoot } = await import('../web/app/imports/ui/common/useFootTaken.js')
  const canvas = { getBoundingClientRect: () => rect(0, 64, 390, 706) }, said = [], heard = new Map(), stopped = []
  screen(t, { width: 390, height: 844, vars: { '--sb-canvas-bottom': '74px' } })
  Object.assign(globalThis.window, { addEventListener: (name, run) => heard.set(name, run), removeEventListener: (name) => heard.delete(name) })
  globalThis.window.visualViewport = null
  const before = Object.fromEntries(['ResizeObserver', 'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame'].map((name) => [name, globalThis[name]]))
  t.after(() => { for (const [key, value] of Object.entries(before)) if (value === undefined) delete globalThis[key]; else globalThis[key] = value })
  let next = null
  Object.assign(globalThis, { ResizeObserver: class { observe() {} disconnect() { stopped.push('size') } }, MutationObserver: class { observe() {} disconnect() { stopped.push('panels') } }, requestAnimationFrame: (run) => { next = run; return 1 }, cancelAnimationFrame: () => { next = null } })
  const turn = () => { const run = next; next = null; run?.() }
  const stop = tellFoot({ setTakenBelow: (px) => said.push(px) }, canvas)
  assert.deepEqual(said, [0], 'a new slate starts anew')
  const off = canvasReserve.add({ isConnected: true, getBoundingClientRect: () => rect(12, 540, 312, 104) }); turn()
  assert.deepEqual(said, [0, 230])
  heard.get('resize')(); heard.get('resize')(); turn()
  assert.deepEqual(said, [0, 230], 'the same is not said twice')
  off(); turn()
  assert.deepEqual(said, [0, 230, 0])
  stop()
  assert.deepEqual([stopped.sort(), heard.size], [['panels', 'size'], 0])
  assert.doesNotThrow(() => tellFoot({}, canvas)(), 'an engine that does not take it')
  assert.match(read('imports/ui/pages/Canvas.jsx'), /useFootTaken\(boardLoaded && !creativeKind && !asEmbed \? slate\.current\?\.v2 : null, canvasRef\.current\)/)
})

test('a tool that does not stand whole in the strip over Ask Slatebox steps aside, and comes back with the room', () => {
  const tool = (top, height) => ({ marks: new Set(), getBoundingClientRect: () => rect(300, top, 42, height), toggleAttribute(name, on) { this.marks[on ? 'add' : 'delete'](name) } })
  const zoom = tool(40, 202), undo = tool(140, 98)
  let top = 64
  const canvas = { getBoundingClientRect: () => rect(0, top, 390, 250 - top), querySelectorAll: (query) => (assert.equal(query, over('zoom', 'undo')), [zoom, undo]) }
  onlyWhole(canvas)
  assert.deepEqual([zoom.marks.has('data-no-room'), undo.marks.has('data-no-room')], [true, false])
  top = 20
  onlyWhole(canvas)
  assert.equal(zoom.marks.has('data-no-room'), false)
  onlyWhole(null)
  // (the canvas's own styles: loaded with it, after main.css, some of whose rules they answer, and not with every page)
  assert.match(read('imports/ui/pages/Canvas.jsx'), /import '\.\.\/common\/main\.css'\nimport '\.\.\/common\/canvas-foot\.css'\n/)
  assert.match(read('imports/ui/common/canvas-foot.css'), /\[data-no-room\]\{visibility:hidden\}/)
  assert.match(read('imports/ui/pages/Canvas.jsx'), /'--sb-board-footer', [^\n]*\n\s*onlyWhole\(canvasBody\.current\)/)
  // Undo goes up and down over a note's tools while the canvas keeps its size: it is looked at again then too.
  assert.match(read('imports/ui/pages/Canvas.jsx'), /addEventListener\(CORNER_RAISED, place\)\n[^]{0,120}removeEventListener\(CORNER_RAISED, place\)/)
})

// ─── A new drawing on a phone ──────────────────────────────────────────

/** A phone's canvas of `w` by `h` at 100%, its tools where the app has them (12 px in, the zoom bar 42 by 202). */
const phone = (w, h) => ({ size: { w, h }, view: { x: 0, y: 0, width: w, height: h, zoom: 1 }, bars: [{ x: w - 54, y: h - 214, width: 42, height: 202 }, { x: 12, y: h - 110, width: 46, height: 98 }].filter(({ y }) => y >= 2) })
const row = (n) => ({ x: 0, y: 0, width: n * 220 + (n - 1) * 93, height: 78 })
const PHONES = { '390 with Ask Slatebox open': [390, 403], '360 with it open': [360, 340], '320 with it open': [320, 180], '390': [390, 723], 'on its side': [844, 270] }
for (const [name, [w, h]] of Object.entries(PHONES)) test(`${name}: three steps in a row are all on the screen, none under a bar`, () => {
  const { size, view, bars } = phone(w, h), box = row(3)
  const next = previewPlace({ box, view, bars, center: true, sheetUnder: true }) ?? view, on = toScreen(box, next, size), zoom = size.w / next.width
  assert.ok(!bars.some((bar) => overlaps(on, bar)), JSON.stringify(on))
  if ((w - 16) / box.width >= WHOLE_ZOOM) assert.ok(on.x >= 0 && on.x + on.width <= w && on.y >= 0 && on.y + on.height <= h && zoom >= WHOLE_ZOOM, JSON.stringify({ on, zoom }))
  else assert.ok(on.x >= 0 && zoom >= READABLE_ZOOM - 1e-9, `too long for ${w}: its start, at a size that can be read (${JSON.stringify(on)})`)
})
test('320 with Ask Slatebox open and no room beside the bars: still all three steps, not two', () => {
  const { size, view, bars } = phone(320, 220), box = row(3), next = previewPlace({ box, view, bars, center: true, sheetUnder: true }), on = toScreen(box, next, size)
  assert.equal(bars.length, 2)
  assert.ok(on.x >= 0 && on.x + on.width <= 320 && on.y >= 0 && on.y + on.height <= 220, JSON.stringify(on))
  assert.ok(size.w / next.width < READABLE_ZOOM, 'so small that Ask Slatebox gives it the screen once it is kept (keptDrawing.mjs)')
})
test('a row too long for any phone shows its start, clear of the bars; a computer keeps its own rule', () => {
  const { size, view, bars } = phone(390, 403), box = row(7), next = previewPlace({ box, view, bars, center: true, sheetUnder: true }), on = toScreen(box, next, size)
  assert.ok(Math.abs(size.w / next.width - READABLE_ZOOM) < 1e-9 && on.x >= 0 && on.x < 60, JSON.stringify(on))
  assert.ok(!bars.some((bar) => overlaps(on, bar)))
  const desk = { x: 0, y: 0, width: 1040, height: 760, zoom: 1 }
  assert.ok(Math.abs(1040 / previewPlace({ box: row(7), view: desk, bars: [] }).width - READABLE_ZOOM) < 1e-9)
})

// ─── Whoever moves the view asks the one place ─────────────────────────────

test('wired: the fit somebody asks for, a drawing, a card being written, a note in 3D, a call, an added picture', () => {
  const fit = read('imports/ui/common/useFitClear.js')
  assert.match(fit, /tools && small \? canvasReserve\.taken\(\{ quiet \}\) : canvasReserve\.boxes\(\{ quiet \}\)/)
  // the view a slate opens at is the one the server painted: only a press on Fit to screen keeps clear of the tools (phone-opening-view.test.mjs)
  assert.match(fit, /if \(canvasReserve\.boxes\(\{ quiet: false \}\)\.length\) settle\(\)\n/)
  assert.match(fit, /else fitted = fitClear\(v2, canvas, asked, \{ quiet: false \}\)\n/)
  assert.match(read('imports/ui/components/workshop/laneAdd.mjs'), /canvasSeen\(host, page\.defaultView\)[^]{0,600}canvasReserve\.taken\(\)/)
  for (const path of ['components/solid/noteView.mjs', 'components/huddle/useWordsInSight.js', 'common/showAdded.mjs', 'components/AgentPresenceListener.jsx']) assert.match(read(`imports/ui/${path}`), /canvasSeen\(/, path)
})

test('the zoom bar does not rise by the cookie notice a second time on a page that ends over it', () => {
  const css = read('imports/ui/common/main.css')
  assert.match(css, /body:has\(\.sb-cookie\) \.sb-canvas-page\{[^}]*padding-bottom:/)
  assert.match(read('imports/ui/common/canvas-foot.css'), /\n:is\(\.sb-canvas-page,\.sb-workshop-page\) \.slatebox-zoom-slider\{--slatebox-zoom-offset:0px\}/)
})

// ─── The guard ─────────────────────────────────────────────────────────

const bare = (code) => code.replace(/\/\*[^]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1')
const FILES = globSync('imports/**/*.{js,jsx,mjs}', { cwd: APP }).filter((path) => !path.endsWith('canvas-reserve.mjs')).sort()

// These draw one of the tools or something in it; they measure nothing.
const DRAWS = { 'imports/ui/components/solid/SolidButton.jsx': 'the 3D button stands in the zoom bar', 'imports/ui/components/make/DoorCanvas.jsx': 'hides both behind the opening page', 'imports/ui/components/node/QuickNodeActions.jsx': 'the + itself' }
test('nobody keeps a list of the canvas\'s tools beside the one place', () => {
  const found = FILES.filter((path) => !DRAWS[path] && /['"`, ](?:\.sb-undo-redo|\.slatebox-zoom-slider|\.sb-add-dock|\[data-corner-presence\]|\[data-corner-dock-item\](?=[,'"`]))/.test(bare(read(path)).replace(/'& > \[data-corner-dock-item\][^']*'/g, '')))
  assert.deepEqual(found, [], 'ask canvas-reserve.mjs: over(\'undo\', \'zoom\') for their selector, canvasReserve.taken() for their boxes')
})

// What is fixed to the foot of the screen, and how it takes part. A new one: put it in the corner's dock (CornerDockItem), or give it a
// name in OVER, or register it (useCanvasReserve); then it is named here too.
const AT_THE_FOOT = {
  'imports/ui/components/CanvasCornerDock.jsx': 'OVER.dock: each card in it',
  'imports/ui/components/huddle/CollaborationHuddle.jsx': 'OVER.call: the call',
  'imports/ui/components/node/QuickNodeActions.jsx': 'OVER.add: the +',
  'imports/ui/components/node/AddCommentButton.jsx': 'OVER.add: in the place of the +, for who may comment and not edit',
  'imports/ui/components/ArchitectureViewerBar.jsx': 'stands over the corner row (architecture-public.mjs), on slates that are only read',
  // one at a time, over everything, until it is answered (bottom-popups.mjs), or not on a slate that is worked on
  'imports/ui/Main.jsx': 'the cookie notice: the page ends over it',
  'imports/ui/components/SignupTips.jsx': 'over the cookie notice, on pages without a canvas',
  'imports/ui/components/FoundUsCard.jsx': 'over the cookie notice, a turn of its own',
  'imports/ui/components/ViewerCopyCard.jsx': 'in an embed, which has none of the tools',
  'imports/ui/components/billing/pay/ProNudge.jsx': 'a turn of its own (proOffer)',
  'imports/ui/components/selfhost/MovedBanner.jsx': 'says that the whole server has moved',
  'imports/ui/common/PartStopped.jsx': 'a turn of its own; on a phone it stands under the header',
  'imports/ui/common/Register.jsx': 'a sheet over the page',
  'imports/ui/components/library/build/BuildBar.jsx': 'a sheet over the page',
  'imports/ui/voice/VoiceControl.jsx': 'in a room of a presentation or a course',
  'imports/ui/components/rooms/RoomChrome.jsx': 'in a room of a presentation or a course',
  'imports/ui/components/teams/ManageOrganization.jsx': 'on the page of a team',
  'imports/ui/components/learn/GuestStartAsk.jsx': 'a band under the header',
  'imports/ui/components/workshop/gridPrint.js': 'a frame nobody sees',
  'imports/api/common/made-with.mjs': 'the strip of an embed, which ends over it',
}
/** The objects of `code` that hold position: fixed and a bottom of their own. */
function fixedAtFoot(code) {
  let found = 0
  for (const { index } of code.matchAll(/position:\s*['"]?fixed/g)) {
    let from = index, depth = 0
    for (; from > 0; from -= 1) { if (code[from] === '}') depth += 1; else if (code[from] === '{') { if (!depth) break; depth -= 1 } }
    let to = from; depth = 0
    for (; to < code.length; to += 1) { if (code[to] === '{') depth += 1; else if (code[to] === '}') { depth -= 1; if (!depth) break } }
    let own = code.slice(from + 1, to)
    for (let i = 0; i < 6; i += 1) own = own.replace(/\{[^{}]*\}/g, '')
    if (/\bbottom:/.test(own)) found += 1
  }
  return found
}
test('what is fixed to the foot of the screen takes part: a new one is found here', () => {
  assert.equal(fixedAtFoot("const a = { sx: { position: 'fixed', left: 0, bottom: 8 } }"), 1)
  assert.equal(fixedAtFoot("const a = { position: 'fixed', inset: 0, '& p': { bottom: 8 } }"), 0)
  const found = FILES.filter((path) => fixedAtFoot(bare(read(path))) > 0)
  assert.deepEqual(found.filter((path) => !AT_THE_FOOT[path]), [], 'on a phone it would lie over the zoom bar or under it: see AT_THE_FOOT')
  assert.deepEqual(Object.keys(AT_THE_FOOT).filter((path) => !found.includes(path)), [], 'gone: take its line out here')
  for (const [path, how] of Object.entries(AT_THE_FOOT)) { const name = /^OVER\.(\w+)/.exec(how)?.[1]; if (name) assert.ok(OVER[name], `${path}: ${name} has a name in canvas-reserve.mjs`) }
})
test('every name is one selector, and a wrong name is not passed over', () => {
  assert.equal(over('undo', 'zoom'), '.sb-undo-redo, .slatebox-zoom-slider')
  assert.equal(over('chrome', 'undo'), '[data-canvas-chrome], .sb-undo-redo')
  assert.equal(OVER.people, '[data-corner-presence]')
  assert.equal(new Set(Object.values(OVER)).size, Object.keys(OVER).length)
  for (const path of FILES) for (const [, names] of bare(read(path)).matchAll(/\bover\(((?:'\w+'(?:, )?)+)\)/g)) for (const name of names.match(/\w+/g)) assert.ok(OVER[name], `${path}: ${name}`)
})

test('the smallest phone held sideways has its tools in one row along the foot too: standing up they had no room there', () => {
  const css = read('imports/ui/common/canvas-foot.css'), at = css.indexOf('@media(min-width:520px) and (max-width:599.95px) and (max-height:419.95px) and (pointer:coarse){')
  assert.ok(at > 0, 'a rule of its own')
  const rule = css.slice(at, css.indexOf('}}', at))
  assert.match(rule, /\.slatebox-zoom-slider\{[^}]*flex-direction:row!important/)
  assert.match(rule, /\.sb-undo-redo\{[^}]*flex-direction:row!important/)
  assert.match(rule, /button\{width:44px!important;height:44px!important\}/)
  assert.ok(rule.includes(`[data-corner-presence]{bottom:${cornerPlace(false).bottom.replaceAll(', ', ',')}!important}`), 'who is here stands on that row, as on a wider phone')
  assert.match(rule, /body\[data-talking\]/)
})
