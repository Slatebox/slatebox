// Drilling between stacked slates (owner 2026-12-03, Living architecture: "it would be cool if the slates stacked on
// each other, and we kept using the zoom effect for drilling in and out between the stacks? There is a navigation
// component right now in the upper left that is a breadcrumb - text alignment there could be better"):
//   - a note that opens another slate is drawn as a pile (its depth from what is inside), a web link's badge outlined;
//   - the camera zooms into the note and the next slate grows out of it, and back out the same way, with a veil
//     between the two canvases (no white loading screen) and no zoom under reduced motion;
//   - the breadcrumb's words sit centered, never "Slate" for a slate the session saw named, and the fit keeps
//     the notes out from under it.
// Run: node --test scripts/drill-zoom.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { DRILL_FRESH_MS, drillDirection, drillFor, noteIdsOf, screenBoxIn, screenBoxOf, solidColor } from '../web/app/imports/api/common/drill-zoom.mjs'
import { drillHint, linksAfterEdit, mergeTrail, stackDepth, stackFor, stepTrail, trailLabel } from '../web/app/imports/api/common/slate-links.mjs'
import { linkedSlates, slateHolds } from '../web/app/server/common/slate-trail.mjs'
import { labelPlace } from '../web/app/imports/api/common/drill-links.mjs'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'

const { catalogPreset } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/catalog')
const src = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

test('stackDepth: one card for a slate with nothing inside, more for more, the dot for one that will not open', () => {
  assert.equal(stackDepth(undefined), 2, 'before the server answers')
  assert.equal(stackDepth({ state: 'open' }), 2, 'not counted')
  assert.equal(stackDepth({ state: 'open', inside: 0 }), 1)
  assert.equal(stackDepth({ state: 'open', inside: 2 }), 2)
  assert.equal(stackDepth({ state: 'open', inside: 9 }), 3)
  for (const state of ['none', 'trash', 'deleted']) assert.equal(stackDepth({ state }), null, state)
})

test('stackFor: a pile only on a note that goes in, never on one that opens this slate or a slate above it', () => {
  const trail = [{ shareId: 'ctx' }, { shareId: 'con' }, { shareId: 'cmp' }]
  assert.equal(stackFor('mod', { state: 'open', inside: 0 }, trail), 1, 'a slate this one opens')
  assert.equal(stackFor('con', { state: 'open', inside: 4 }, trail), null, 'the legend card\'s Up: the slate above')
  assert.equal(stackFor('ctx', { state: 'open', inside: 4 }, trail), null, 'the top of the trail')
  assert.equal(stackFor('cmp', { state: 'open', inside: 4 }, trail), null, 'this slate itself')
  assert.equal(stackFor('mod', undefined, null), 2, 'no trail yet: as stackDepth')
  assert.equal(stackFor(null, { state: 'open' }, trail), null)
})

test('drillHint: the level and name, how many notes and slates are inside, in plain words', () => {
  assert.equal(drillHint({ state: 'open', name: 'API', level: 'Components', notes: 14, inside: 3 }), 'Components · API — 14 notes, 3 slates inside ›')
  assert.equal(drillHint({ state: 'open', name: 'Web app', notes: 1, inside: 1 }), 'Web app — 1 note, 1 slate inside ›')
  assert.equal(drillHint({ state: 'open', name: 'Leaf', notes: 6, inside: 0 }), 'Leaf — 6 notes ›')
  assert.equal(drillHint({ state: 'open', name: 'Safety check', notes: 0, inside: 0 }), 'Safety check ›', 'a slate with only a quiz is not "0 notes"')
  assert.equal(drillHint({ state: 'open', name: 'Hub', notes: 0, inside: 2 }), 'Hub — 2 slates inside ›')
  assert.equal(drillHint(undefined, 'App server'), 'App server ›', 'before the server answers: the note\'s words')
  assert.equal(drillHint({ state: 'none' }, 'Secret'), 'Deleted, or not shared with you', 'never the name of a slate the viewer cannot open')
  assert.equal(drillHint({ state: 'trash' }), 'This slate is in the trash.')
  assert.ok(!/\bAI\b/.test(drillHint({ state: 'open', name: 'x' })))
})

test('drillHint: a quiz, a poll, a course or a board is named, and nothing ever says 0 notes', () => {
  const say = (more) => drillHint({ state: 'open', name: 'Safety', inside: 0, notes: 0, ...more })
  assert.equal(say({ holds: 'quiz' }), 'Safety — a quiz ›')
  assert.equal(say({ holds: 'poll', notes: 2 }), 'Safety — a poll, 2 notes ›')
  assert.equal(say({ holds: 'course', notes: 40, inside: 3 }), 'Safety — a course, 3 slates inside ›')
  assert.equal(say({ holds: 'board', notes: 1 }), 'Safety — a board, 1 note ›')
  for (const more of [{}, { holds: null }, { holds: 'constructor' }]) assert.equal(say(more), 'Safety ›')
})

test('slateHolds: what a slate holds besides notes', () => {
  const board = (workshop) => ({ creative: { revision: 0, model: { version: 1, kind: 'workshop', workshop } } })
  const { workshop: quiz } = buildQuizBoard({ title: 'Safety', questions: [{ type: 'truefalse', prompt: 'Safe?', answer: false }] })
  assert.equal(slateHolds(board(quiz)), 'quiz')
  const known = { 'quick-poll': 'poll', 'confidence-scale': 'board', rank: 'board', pipeline: 'board', 'graded-sort': 'quiz', 'now-next-later': 'board' }
  for (const [id, holds] of Object.entries(known)) assert.equal(slateHolds(board(catalogPreset(id))), holds, id)
  assert.equal(slateHolds(board({ version: 1, title: 'Sprint', lanes: [], cards: [] })), 'board')
  assert.equal(slateHolds({ ...board({ lanes: [], cards: [] }), boards: { b2: { model: { kind: 'workshop', workshop: quiz } } } }), 'quiz', 'on any of its boards')
  assert.equal(slateHolds({ ...board(quiz), options: { learn: { itemId: 'i1' } } }), 'course')
  for (const slate of [{ nodes: [] }, {}, null, { creative: { model: { kind: 'drawing' } } }]) assert.equal(slateHolds(slate), null)
})

test('labelPlace: under the note past its line dots, else over it, else beside it, never as a button over another note', () => {
  const area = { left: 0, top: 0, right: 800, bottom: 600 }
  const size = { width: 150, height: 26 }
  const note = { left: 300, top: 200, right: 420, bottom: 260 }
  const at = (avoid = [], n = note) => labelPlace({ note: n, area, size, avoid })
  assert.deepEqual(at(), { left: 300, top: 284, clear: true })
  const under = { left: 280, top: 290, right: 500, bottom: 350 }
  assert.deepEqual(at([under]), { left: 300, top: 150, clear: true })
  const over = { left: 280, top: 100, right: 500, bottom: 170 }
  assert.deepEqual(at([under, over]), { left: 444, top: 200, clear: true })
  assert.deepEqual(at([under, over, { left: 440, top: 190, right: 700, bottom: 280 }]), { left: 126, top: 200, clear: true })
  assert.equal(at([{ left: 0, top: 0, right: 299, bottom: 600 }, { left: 421, top: 0, right: 800, bottom: 600 }, under, over]).clear, false)
  assert.equal(at([{ left: 100, top: 100, right: 700, bottom: 500 }]).clear, true, 'a frame round the note is not in the way')
  assert.deepEqual(at([{ left: 0, top: 310, right: 800, bottom: 354 }]), { left: 300, top: 150, clear: true }, 'never right against the note\'s bar')
  assert.deepEqual(at([], { left: 740, top: 540, right: 860, bottom: 590 }), { left: 646, top: 490, clear: true }, 'inside the canvas at its corner')
  // the dots: 12 px out from the middle of each edge, 18 px to press
  for (const spot of [at(), at([under]), at([under, over])]) {
    const box = { left: spot.left, top: spot.top, right: spot.left + size.width, bottom: spot.top + size.height }
    for (const [x, y] of [[360, 188], [432, 230], [360, 272], [288, 230]]) assert.ok(x + 9 <= box.left || x - 9 >= box.right || y + 9 <= box.top || y - 9 >= box.bottom, `${x},${y}`)
  }
})

test('linkedSlates: the counts the reader made ride along with an open slate only', async () => {
  const rows = { open1: { readable: true, name: 'Open', level: 'Components', notes: 14, inside: 3, holds: 'quiz' }, shut1: { readable: false, notes: 9, inside: 1, holds: 'quiz' }, odd01: { readable: true, name: 'Odd', notes: -1, inside: 1.5, holds: 'toString' } }
  const got = await linkedSlates(async (id) => rows[id] ?? null, ['open1', 'shut1', 'odd01'])
  assert.deepEqual(got, [
    { shareId: 'open1', state: 'open', name: 'Open', level: 'Components', notes: 14, inside: 3, holds: 'quiz' },
    { shareId: 'shut1', state: 'none' },
    { shareId: 'odd01', state: 'open', name: 'Odd', level: null },
  ])
})

test('drillDirection: up to a slate above, in to a slate this one opens, else no zoom', () => {
  const trail = [{ shareId: 'ctx' }, { shareId: 'con' }, { shareId: 'cmp' }]
  const links = [{ shareId: 'mod', noteId: 'n1' }]
  assert.equal(drillDirection(trail, links, 'ctx'), 'up')
  assert.equal(drillDirection(trail, links, 'con'), 'up')
  assert.equal(drillDirection(trail, links, 'mod'), 'in')
  assert.equal(drillDirection(trail, links, 'cmp'), 'fresh', 'the slate open now')
  assert.equal(drillDirection(trail, links, 'elsewhere'), 'fresh')
  assert.equal(drillDirection(null, null, 'x'), 'fresh')
})

test('drillFor: a step remembered for this slate, fresh when arriving, any age when going back up', () => {
  const now = 1_000_000
  const step = { from: 'ctx', to: 'con', noteId: 'n1', screen: { x: 1, y: 2, width: 3, height: 4 }, at: now - 1000 }
  assert.equal(drillFor(step, { here: 'con', now }), step)
  assert.equal(drillFor(step, { here: 'con', from: 'ctx', now }), step)
  assert.equal(drillFor(step, { here: 'con', from: 'other', now }), null)
  assert.equal(drillFor(step, { here: 'ctx', now }), null)
  const old = { ...step, at: now - DRILL_FRESH_MS - 1 }
  assert.equal(drillFor(old, { here: 'con', now }), null, 'a reload long after starts plain')
  assert.equal(drillFor(old, { here: 'con', from: 'ctx', now, maxAge: Infinity }), old, 'going up after a long stay still zooms back into the note')
  assert.equal(drillFor(null, { here: 'con' }), null)
})

test('screen boxes: the note on the canvas element, from the DOM or from the camera', () => {
  assert.deepEqual(screenBoxIn({ left: 100, top: 50 }, { left: 300, top: 150, width: 160, height: 80 }), { x: 200, y: 100, width: 160, height: 80 })
  assert.equal(screenBoxIn({ left: 0, top: 0 }, { left: 0, top: 0, width: 0, height: 10 }), null)
  // a 1000×600 view at scale 2 centered on (500, 300): a note at (500, 300) 50×20 shows at the middle, 100×40
  assert.deepEqual(screenBoxOf({ x: 500, y: 300, width: 50, height: 20 }, { cx: 500, cy: 300, scale: 2, dy: 0 }, { w: 1000, h: 600 }), { x: 500, y: 300, width: 100, height: 40 })
  assert.equal(screenBoxOf(null, { cx: 0, cy: 0, scale: 1 }, { w: 1, h: 1 }), null)
  assert.deepEqual(noteIdsOf({ nodes: { allNodes: [{ options: { id: 'a' } }, { options: {} }, { options: { id: 'b' } }] } }), ['a', 'b'])
  assert.deepEqual(noteIdsOf(null), [])
})

test('solidColor: the veil takes a note\'s plain fill, never a gradient or a see-through note', () => {
  assert.equal(solidColor('#fde68a'), '#fde68a')
  assert.equal(solidColor('rgb(1, 2, 3)'), 'rgb(1, 2, 3)')
  assert.equal(solidColor('white'), 'white')
  for (const v of ['', null, 'none', 'transparent', '#fff-#000', 'rgba(0, 0, 0, 0)', 'url(x)']) assert.equal(solidColor(v), null, String(v))
})

test('history: two levels in and back keep every name (the top slate is never a nameless "Slate")', () => {
  // The top slate opens on its own: the server names it; the session keeps that named entry (SlateTrail.jsx).
  let stack = stepTrail([], 'ctx').stack
  stack = mergeTrail(stack, [{ shareId: 'ctx', name: 'Slatebox/slatebox', level: 'System context' }], 'ctx')
  // In to the containers through note n1, whose own up chain names a different parent (a recipe re-run):
  let step = stepTrail(stack, 'con', { fromLinks: [{ shareId: 'con', noteId: 'n1' }] })
  assert.equal(step.dir, 'in')
  stack = mergeTrail(step.stack, [{ shareId: 'other', name: 'Old' }, { shareId: 'con', name: 'Slatebox', level: 'Containers' }], 'con')
  assert.equal(trailLabel(stack[0]), 'System context · Slatebox/slatebox', 'the slate above keeps its name')
  // In again to the API surface through note n2:
  step = stepTrail(stack, 'api', { fromLinks: [{ shareId: 'api', noteId: 'n2' }] })
  stack = mergeTrail(step.stack, [{ shareId: 'api', name: 'API surface — Slatebox/slatebox' }], 'api')
  assert.deepEqual(stack.map(trailLabel), ['System context · Slatebox/slatebox', 'Containers · Slatebox', 'API surface — Slatebox/slatebox'])
  assert.ok(!stack.map(trailLabel).includes('Slate'))
  // Back (Alt+↑, a crumb or the browser's Back): one level up lights the note the step left through, then the top.
  step = stepTrail(stack, 'con')
  assert.deepEqual({ dir: step.dir, pulse: step.pulse }, { dir: 'up', pulse: 'n2' })
  step = stepTrail(step.stack, 'ctx')
  assert.deepEqual({ dir: step.dir, pulse: step.pulse, names: step.stack.map(trailLabel) }, { dir: 'up', pulse: 'n1', names: ['System context · Slatebox/slatebox'] })
})

test('the breadcrumb: words centered in each item, the named trail saved, clear of the notes', () => {
  const trail = src('imports/ui/components/SlateTrail.jsx')
  assert.ok(trail.includes('writeSession(STACK_KEY, trail)'), 'the named trail is what the session keeps')
  assert.ok(!trail.includes('trail.length > 1 ? trail : step.stack'), 'never the nameless step at the top')
  const crumb = trail.match(/const crumb = \{[^\n]*\}/)?.[0] || ''
  assert.match(crumb, /display: 'inline-flex', alignItems: 'center'/, 'each item centers its words')
  assert.doesNotMatch(crumb, /inline-block|lineHeight: '28px'/, 'an inline-block\'s baseline sat the words high')
  // every <li> is a flex row (the current item and the folded "…" were not)
  for (const li of trail.match(/<li[^>]*>/g) || []) assert.match(li, /style=\{ITEM\}|key=\{e\.shareId\} style=\{ITEM\}/, li)
  assert.match(trail, /const ITEM = \{ display: 'flex', alignItems: 'center', minWidth: 0 \}/)
  assert.ok(trail.includes('const reserve = useCanvasReserve()') && trail.includes('ref={reserve}'), 'the fit keeps the notes out from under the trail')
})

test('the breadcrumb pill: opaque, and one line at narrow widths', () => {
  const trail = src('imports/ui/components/SlateTrail.jsx')
  assert.ok(!trail.includes("bgcolor: 'rgba(255,255,255,0.96)'") && trail.includes("bgcolor: '#ffffff', border"), 'no note words showing through the pill')
  assert.ok(trail.includes("fontWeight: 500, maxWidth: 'none', flexShrink: 0, whiteSpace: 'nowrap' }}>"), 'Linked slates never wraps out of the 32 px pill')
})

test('the canvas: piles, the zoom through the camera, the veil, reduced motion and the announcement', () => {
  const canvas = src('imports/ui/pages/Canvas.jsx')
  for (const hook of ['linkStack:', 'linkBadgeLook:']) assert.ok(canvas.includes(hook), hook)
  assert.ok(canvas.includes('stackFor(to.shareId, slateStatusRef.current.get(to.shareId), slateTrailRef.current)'), 'no pile on a note that goes up (the legend card)')
  assert.ok(canvas.includes('const to = trailOnRef.current && slateLinkOf('), 'piles only where linked slates open here')
  assert.ok(canvas.includes('.then(() => canvasReserve.changed(), () => {})'), 'landed, the fit clear of the trail looks again')
  assert.ok(canvas.includes("camera.drill({ kind, rest, ...input })"), 'leaving: the camera dives or shrinks back')
  assert.ok(canvas.includes("kind: 'enter'") && canvas.includes("kind: 'return'"), 'arriving: the camera grows out of the note, or pulls back from it')
  assert.ok(!canvas.includes("scale(1.6)") && !canvas.includes("scale(0.94)"), 'no CSS scaling of the whole canvas any more')
  assert.ok(src("imports/ui/common/drillVeil.js").includes("window.addEventListener('popstate', () => veilForPop(), true)") && canvas.includes('return noteBackFrom('), "the browser's Back raises the veil too")
  assert.ok(canvas.includes('raiseVeil(canvas, reduced ? backgroundOf(canvas) : color)'), 'reduced motion: a plain veil, no zoom')
  assert.ok(canvas.includes("lowerVeil(reduced ? 0 : 150)"), 'reduced motion: the veil goes at once')
  assert.ok(canvas.includes("${slateTrail.dir === 'up' ? 'Back to' : 'Opened'}"), 'going up is announced too')
  assert.ok(canvas.includes('<DrillHint '), 'the hint over a drill-in note')
  const veil = src('imports/ui/common/drillVeil.js')
  assert.ok(veil.includes('setTimeout(() => lowerVeil(0), VEIL_MAX_MS)'), 'the veil never stays')
  assert.ok(veil.includes("document.body.appendChild(el)"), 'the veil outlives the canvas that raised it')
  const hint = src('imports/ui/components/DrillHint.jsx')
  assert.ok(hint.includes("setAttribute('aria-describedby', TIP_ID)"), 'the focused pile is described by the label')
  assert.ok(hint.includes('<button id={TIP_ID} type="button"') && hint.includes('open(tip.shareId, { event, noteId: tip.noteId })'), 'the label is a button that opens the slate')
  assert.ok(hint.includes('if (!tip.opens) return <div id={TIP_ID} role="tooltip"'), 'and words only where it opens nothing')
  const server = src('server/methods/slate-trail.js')
  assert.ok(server.includes('notes: nodes.length, inside, holds: slateHolds(slate)'), 'the server tells what is inside a linked slate')
})

test('a drill-in note added to the top slate gives it a trail at once (no reload): linksAfterEdit + the canvas wiring', () => {
  const origins = ['https://test.slatebox.com']
  const link = (to) => ({ show: true, type: 'url', data: `https://test.slatebox.com/canvas/${to}` })
  const top = 'topSlate01'
  // the top slate as it loaded: no links yet, a trail of itself alone
  const loaded = linksAfterEdit({ notes: [{ id: 'n0', text: 'Synced from drill/test' }], origins, shareId: top, trail: [{ shareId: top }], current: [] })
  assert.deepEqual(loaded, { links: [], changed: false })
  // a drill-in note and a web link added: the trail now lists the linked slate (never the web page)
  const notes = [
    { id: 'n0', text: 'Synced from drill/test' },
    { id: 'n1', text: 'Containers ›', link: link('middleSl01'), y: 300, x: 300 },
    { id: 'n2', text: 'Source on GitHub', link: { show: true, type: 'url', data: 'https://github.com/Slatebox/slatebox' }, y: 300, x: 700 },
  ]
  const after = linksAfterEdit({ notes, origins, shareId: top, trail: [{ shareId: top }], current: loaded.links })
  assert.equal(after.changed, true)
  assert.deepEqual(after.links.map((l) => l.shareId), ['middleSl01'])
  // the same notes again: nothing to look up
  assert.equal(linksAfterEdit({ notes, origins, shareId: top, trail: [{ shareId: top }], current: after.links }).changed, false)
  // a link to a slate above on the trail is a parent, never a slate inside
  assert.deepEqual(linksAfterEdit({ notes: [{ id: 'u', link: link('parentSl01') }], origins, shareId: top, trail: [{ shareId: 'parentSl01' }, { shareId: top }] }).links, [])
  // the canvas calls the trail's notesChanged on edits that can change the links
  const canvas = src('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /const TRAIL_EDITS = new Set\(\[[^\]]*'onNodeAdded'[^\]]*'onNodeLinkAdded'/)
  assert.match(canvas, /if \(TRAIL_EDITS\.has\(pkg\.type\)\) slateTrailEditRef\.current\?\.\(\)/)
  assert.match(canvas, /slateTrailEditRef\.current = slateTrail\.notesChanged/)
  const trail = src('imports/ui/components/SlateTrail.jsx')
  assert.match(trail, /const notesChanged = React\.useCallback/)
  assert.match(trail, /linksAfterEdit\(\{ notes: notesOf\(v2\)/)
})

test("the browser's Back raises the veil: drillVeil's popstate listener for the page's life, the canvas only says where it leaves from", () => {
  const canvas = readFileSync(new URL("../web/app/imports/ui/pages/Canvas.jsx", import.meta.url), "utf8")
  const veil = readFileSync(new URL("../web/app/imports/ui/common/drillVeil.js", import.meta.url), "utf8")
  const routes = readFileSync(new URL("../web/app/imports/ui/SBRoutes.jsx", import.meta.url), "utf8")
  // a new Canvas per slate: the router's popstate unmounts it, so no popstate listener may live in it
  assert.ok(routes.includes("<Canvas key={id} />"), "the router mounts a Canvas per slate")
  assert.ok(!canvas.includes("'popstate'"), "no popstate listener owned by the Canvas")
  assert.ok(/return noteBackFrom\(\{ here: /.test(canvas), "the canvas says where Back leaves from, and its cleanup undoes it")
  assert.ok(/^if \(typeof window !== 'undefined' && window\.addEventListener\) window\.addEventListener\('popstate', \(\) => veilForPop\(\), true\)$/m.test(veil), "one module-level listener, never removed")
  assert.ok(!veil.includes("removeEventListener('popstate'"), "never removed")
})

test("backVeilFor: Back up the trail or in again to a linked slate takes the veil; to itself or off the trail does not", async () => {
  const { backVeilFor } = await import("../web/app/imports/api/common/drill-zoom.mjs")
  const top = { shareId: "top" }
  const mid = { shareId: "mid", fromNote: "n1" }
  // on the top slate after the crumb, Back goes in again to the middle slate it links to (drill-zoom.spec)
  assert.equal(backVeilFor({ here: "top", trail: [top], links: [{ shareId: "mid", noteId: "n1" }] }, "mid"), true)
  // on the middle slate, Back goes up to the top
  assert.equal(backVeilFor({ here: "mid", trail: [top, mid], links: [] }, "top"), true)
  assert.equal(backVeilFor({ here: "top", trail: [top], links: [] }, "elsewhere"), false)
  assert.equal(backVeilFor({ here: "top", trail: [top], links: [] }, "top"), false)
  assert.equal(backVeilFor(null, "mid"), false)
})
