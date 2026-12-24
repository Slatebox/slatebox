// The original sticky note (owner, 2026-12-23): "not a rounded rect, but looks like a sticky ... that should be found
// and restored - and when a user starts a new slate, that shape should be what is used by default ... it should be
// possible to deselect or not have a border at all". Its outline (common/sticky-shape.mjs), where it is used, a border's
// "None", and the same note in every picture of a slate.
//   node --import ./scripts/one-engine.mjs --test scripts/original-sticky-note.test.mjs
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { readZip } from '../web/app/server/diagram-import/zip.mjs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { createRequire } from 'node:module'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { STICKY_CURL, STICKY_OUTLINE, STICKY_SHAPE, isStickyShape, stickyOutlineOf, stickyPath, stickySize, stickySizeFor } from '../web/app/imports/api/common/sticky-shape.mjs'
import { stickyApply, stickyCanvas, stickyPackages, stickyPlan } from '../web/app/imports/api/common/sticky-plan.mjs'
import { lookRequest } from '../web/app/imports/api/common/look-requests.mjs'
import { isLineShape } from '../web/app/imports/api/common/drawn-line.mjs'
import { plainRequest } from '../web/app/imports/api/common/plain-requests.mjs'
import { growForWords, settleWords } from '../web/app/imports/api/client/stickyTyping.mjs'
import { alignPackage, BORDER_WIDTHS, NOTE_SHADOWS, borderChange, borderWidthsFor, isBorderless, moreRows, selectionStyle, stickyShapePackages } from '../web/app/imports/api/common/note-style.mjs'
import { noteAt, presetNoteStyle } from '../web/app/imports/ui/common/noteStyle.mjs'
import { wearNoteStyle } from '../web/app/imports/ui/common/newNote.mjs'
import { nativeBriefPlans, nativeBriefGraph, nativeSlateFromBrief } from '../web/app/imports/api/common/native-diagram-brief.mjs'
import { diagramPlans, parseMermaid } from '../web/app/imports/api/common/mermaid/index.mjs'
import { slateToMermaid } from '../web/app/imports/api/common/mermaid/export.mjs'
import { revealPlan } from '../web/app/imports/api/common/private-ideas.mjs'
import { slateViewModel } from '../web/app/server/mcp/slate-view.mjs'
import { slateSvg } from '../web/app/server/common/slate-export-svg.mjs'
import { drawnSlate } from '../web/app/server/actions/slate-view.mjs'
import { buildInfographicPptx } from '../web/app/server/infographics/export.mjs'
import { pictureOf } from '../web/app/imports/api/client/draw-page/picture.mjs'
import { slateSvg as signedSvg } from '../web/app/server/attestations/render.mjs'
import { presentationCard } from '../web/app/server/library/presentation-og.mjs'
import { workshopCardLook } from '../web/app/imports/api/common/workshop-look.mjs'

const getBounds = createRequire(new URL('../web/app/package.json', import.meta.url))('svg-path-bounds')

const root = fileURLToPath(new URL('../web/app/', import.meta.url))
const numbers = (d) => d.match(/-?\d+(?:\.\d+)?/g).map(Number)

/** Points along a path of M, L and C, close enough together to compare two outlines. */
function points(d) {
  const out = []
  let at = null
  for (const [, c, rest] of d.matchAll(/([MLC])([^MLCZ]*)/g)) {
    const n = numbers(rest)
    if (c === 'M') { at = n; out.push(at); continue }
    const [a, b, p] = c === 'L' ? [at, n, n] : [n.slice(0, 2), n.slice(2, 4), n.slice(4, 6)]
    for (let k = 1; k <= 60; k += 1) {
      const t = k / 60
      const m = 1 - t
      out.push([0, 1].map((i) => m ** 3 * at[i] + 3 * m * m * t * a[i] + 3 * m * t * t * b[i] + t ** 3 * p[i]))
    }
    at = p
  }
  return out
}

/** How far the lower left corner stands off the note's bottom, and how far along the bottom the curl reaches. */
function curl(width, height) {
  const d = stickyPath(width, height)
  const corner = numbers(d.split('C')[2]).slice(4, 6)
  const low = numbers(d.split('C')[1]).slice(4, 6)
  return { lift: height - corner[1], reach: low[0] }
}

// ── The shape ────────────────────────────────────────────────────────────────────────────────

test('the outline is the original sticky note: the same points, at the size of a new note', () => {
  // As the old templates store it (200 wide), fitted to a new note's box.
  const old = 'M 2.0 0.0 C 2.0 0.0 200.0 0.9 200.0 0.9 C 200.0 0.9 199.2 196.0 199.2 196.0 C 199.2 196.0 28.3 200.0 4.9 185.3 C 0.0 160.6 2.0 0.0 2.0 0.0 C 2.0 0.0 2.0 0.0 2.0 0.0'
  const drawn = points(old)
  const [l, r] = [Math.min, Math.max].map((f) => f(...drawn.map(([x]) => x)))
  const [t, b] = [Math.min, Math.max].map((f) => f(...drawn.map(([, y]) => y)))
  const was = drawn.map(([x, y]) => [((x - l) / (r - l)) * 160, ((y - t) / (b - t)) * 150])
  const { width, height } = stickySize(18)
  assert.deepEqual([width, height], [160, 150])
  for (const [x, y] of points(stickyPath(width, height))) {
    // (to the nearest stretch between two of its points)
    const off = Math.min(...was.slice(1).map(([bx, by], i) => {
      const [ax, ay] = was[i]
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)))
      return Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y)
    }))
    assert.ok(off < 0.3, `(${x.toFixed(1)}, ${y.toFixed(1)}) is ${off.toFixed(2)} from the original outline`)
  }
})

test('at every size it fills the note\'s box, and its curl keeps about its size: never stretched', () => {
  const usual = curl(160, 150)
  assert.ok(usual.lift > 6 && usual.lift < 12)
  for (const [w, h] of [[160, 150], [640, 150], [160, 700], [900, 600], [60, 56], [24, 24], [400, 60]]) {
    const [x0, y0, x1, y1] = getBounds(stickyPath(w, h))
    for (const [got, want] of [[x0, 0], [y0, 0], [x1, w], [y1, h]]) assert.ok(Math.abs(got - want) <= 0.7, `${w}x${h}: ${got} is not ${want}`)
    assert.ok(curl(w, h).lift <= h * 0.17 + 0.01, `${w}x${h}: the curl fits a small note`)
  }
  // Four times as wide or as tall: the curl is the same one.
  for (const [w, h] of [[640, 150], [160, 700]]) for (const what of ['lift', 'reach']) assert.ok(Math.abs(curl(w, h)[what] - usual[what]) < 0.01, `${w}x${h}: ${what}`)
  assert.ok(curl(900, 600).lift < usual.lift * 2, 'and a large note\'s is only a little larger')
})

test('a reader that has no such name still finds a shape it knows', () => {
  assert.deepEqual(STICKY_OUTLINE, { shape: 'stickynote', vectorPath: 'stickynote-curl', shapeHint: 'stickynote' })
  assert.equal(isStickyShape(STICKY_OUTLINE), true)
  assert.equal(isStickyShape({ shape: 'stickynote', vectorPath: 'stickynote' }), true)
  assert.equal(isStickyShape({ shape: 'roundedrectangle', vectorPath: 'roundedrectangle' }), false)
  assert.equal(isStickyShape({ shape: 'stickynote', vectorPath: 'M0 0L5 5Z' }), false, 'a note with a drawing of its own')
  // A note saved with the stretched outline keeps it.
  const wide = { shape: 'stickynote', vectorPath: 'stickynote', width: 640, height: 150 }
  assert.notEqual(stickyOutlineOf(wide), stickyPath(640, 150))
  assert.equal(stickyOutlineOf({ ...wide, vectorPath: STICKY_CURL }), stickyPath(640, 150))
  assert.equal(stickyOutlineOf({ shape: 'ellipse' }), null)
})

test('every page that opens a slate knows the outline (the engine is told once, never on the server)', () => {
  const files = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(dir, entry.name))
      else if (/\.(m?js|jsx)$/.test(entry.name)) files.push(join(dir, entry.name))
    }
  }
  walk(join(root, 'imports'))
  // (livePresenter.mjs is handed the engine by the page that shows it, LiveStage.jsx)
  const makes = files.filter((file) => /await new Slatebox\.slate\(|new Slate\(/.test(readFileSync(file, 'utf8')) && /slateboxjs/.test(readFileSync(file, 'utf8')) && !/livePresenter\.mjs$/.test(file))
  assert.ok(makes.length >= 7, `only ${makes.length} files open a slate?`)
  for (const file of makes) assert.match(readFileSync(file, 'utf8'), /api\/client\/stickyShape'|'\.\/stickyShape'/, relative(root, file))
  const server = []
  files.length = 0
  walk(join(root, 'server'))
  for (const file of files) if (/client\/stickyShape|registerShape\(/.test(readFileSync(file, 'utf8'))) server.push(relative(root, file))
  assert.deepEqual(server, [], 'the server\'s shape names are what agents are told')
})

// ── What makes it ────────────────────────────────────────────────────────────────────────────

test('a new slate\'s note is the sticky note: its outline, no border, the post-it shadow; a team\'s own fill stays a rounded note', () => {
  const note = noteAt(presetNoteStyle(null), { x: 0, y: 0 })
  assert.deepEqual([note.shape, note.vectorPath, note.shapeHint], [STICKY_SHAPE, STICKY_CURL, STICKY_SHAPE])
  assert.deepEqual([note.width, note.height, note.borderWidth, note.borderOpacity], [160, 150, 0, 0])
  assert.deepEqual(note.filters, { vect: 'postItNote' })
  const team = noteAt(presetNoteStyle({ categoryStyles: [{ backgroundColor: '#123456' }] }), { x: 0, y: 0 })
  assert.deepEqual([team.shape, team.width, team.height, team.filters], ['roundedrectangle', 160, 68, undefined])
})

test('a note the engine makes by itself (a line dropped on empty canvas) is the slate\'s note; one with a look is not touched', () => {
  const made = []
  const slate = { noteStyle: presetNoteStyle(null), v2: { addNode: (options) => { made.push(options); return options } } }
  wearNoteStyle(slate)
  slate.v2.addNode({ x: 100, y: 100, width: 160, height: 80, text: '' })
  assert.equal(made[0].vectorPath, STICKY_CURL)
  assert.deepEqual([made[0].x + made[0].width / 2, made[0].y + made[0].height / 2], [180, 140], 'centred where the line ended')
  const card = { x: 0, y: 0, width: 160, height: 80, text: '', shape: 'ellipse' }
  slate.v2.addNode(card)
  slate.v2.addNode({ ...card, shape: undefined, text: 'Hello' })
  assert.equal(made[1], card)
  assert.equal(made[2].vectorPath, undefined)
})

const sticky = (over = {}) => ({ kind: 'add_nodes', count: 1, ids: ['a'], text: 'Buy milk', x: 0, y: 0, ...over })
const planOf = (...operations) => ({ message: 'm', operations })

test('an agent\'s sticky note is that note, in either of its two names; anything it says itself is kept', () => {
  for (const op of [sticky({ preset: 'sticky' }), sticky({ shape: 'stickynote' })]) {
    const [made] = stickyPlan(planOf(op)).operations
    assert.deepEqual([made.shape, made.width, made.height], ['stickynote', 160, 150])
    assert.deepEqual(made.style, { backgroundColor: '#fdeea6', foregroundColor: '#1b1f1d', fontFamily: 'Manrope', fontSize: 18, effect: 'postItNote', borderWidth: 0, borderOpacity: 0 })
  }
  const asked = stickyPlan(planOf(sticky({ preset: 'sticky', width: 320, style: { backgroundColor: '#cfe3d6', borderWidth: 3, effect: null } }))).operations[0]
  assert.deepEqual([asked.width, asked.height], [320, 301])
  assert.deepEqual([asked.style.backgroundColor, asked.style.foregroundColor, asked.style.borderWidth, asked.style.borderOpacity, asked.style.effect], ['#cfe3d6', undefined, 3, undefined, null])
})

test('a card, a step, a connected copy and a plan with none are left as they are', () => {
  const plan = planOf(sticky(), sticky({ shape: 'roundedrectangle' }), sticky({ preset: 'text' }), sticky({ preset: 'sticky', shape: 'ellipse' }),
    sticky({ preset: 'sticky', placement: { direction: 'right', connect: true } }), { kind: 'update_nodes', target: { ids: ['a'] }, changes: { text: 'x' } })
  assert.equal(stickyPlan(plan), plan)
})

test('a plan\'s own places are kept: sticky notes it set close together do not run into each other', () => {
  const column = stickyPlan(planOf(...[0, 100, 190, 400].map((y, i) => sticky({ ids: ['n' + i], preset: 'sticky', y })))).operations
  assert.deepEqual(column.map((op) => op.height), [92, 82, 150, 150])
  const row = stickyPlan(planOf(sticky({ preset: 'sticky' }), sticky({ ids: ['b'], preset: 'sticky', x: 200, y: 90 }))).operations
  assert.deepEqual(row.map((op) => op.height), [150, 150], 'side by side, there is room')
})

test('what is stored and drawn keeps its curl at its size; a note that was there keeps its own outline', () => {
  const board = { options: {}, nodes: [{ options: { id: 'old', shape: 'stickynote', vectorPath: 'stickynote', xPos: 500, yPos: 0, width: 300, height: 90, text: 'Old' }, relationships: { associations: [] } },
    { options: { id: 'box', shape: 'rectangle', vectorPath: 'rectangle', xPos: 900, yPos: 0, width: 300, height: 90, text: 'Box' }, relationships: { associations: [] } }] }
  const plan = stickyPlan(planOf(sticky({ preset: 'sticky' }), { kind: 'update_nodes', target: { ids: ['box'] }, changes: { shape: 'stickynote' } }))
  const { slate } = stickyApply(applyPlanToJSON)(board, plan, { requireMatches: true })
  const outline = Object.fromEntries(slate.nodes.map((n) => [n.options.id, [n.options.shape, n.options.vectorPath]]))
  assert.deepEqual(outline, { old: ['stickynote', 'stickynote'], a: ['stickynote', STICKY_CURL], box: ['stickynote', STICKY_CURL] })
  const made = slate.nodes.find((n) => n.options.id === 'a').options
  assert.deepEqual([made.borderWidth, made.borderOpacity, made.filters?.vect, made.backgroundColor], [0, 0, 'postItNote', '#fdeea6'])
  // The same for an open canvas, which is sent packages.
  const sent = []
  const canvas = stickyCanvas({ id: 's', collab: { invoke: (p) => sent.push(p), send: (p) => sent.push(p) } })
  assert.equal(canvas.id, 's')
  canvas.collab.invoke({ type: 'onNodeAdded', data: { nodeOptions: { id: 'a', shape: 'stickynote', vectorPath: 'stickynote' } } })
  canvas.collab.send([{ type: 'onNodeShapeChanged', data: { id: 'a', shape: 'stickynote', vectorPath: 'stickynote' } }, { type: 'onNodeMoved', data: { id: 'a' } }])
  assert.equal(sent[0].data.nodeOptions.vectorPath, STICKY_CURL)
  assert.equal(sent[1][0].data.vectorPath, STICKY_CURL)
  assert.deepEqual(sent[1][1], { type: 'onNodeMoved', data: { id: 'a' } })
  const other = { type: 'onNodeAdded', data: { nodeOptions: { id: 'b', shape: 'ellipse', vectorPath: 'ellipse' } } }
  assert.deepEqual(stickyPackages(other), other)
})

test('a list becomes sticky notes side by side, each large enough for the longest; steps with arrows stay cards', () => {
  const list = nativeSlateFromBrief('Book the venue\nInvite speakers\nOrder lunch for everyone who said they are coming on the day').nodes.map((n) => n.options)
  assert.equal(list.length, 3)
  for (const o of list) {
    assert.deepEqual([o.shape, o.vectorPath, o.borderWidth, o.filters?.vect, o.backgroundColor], [STICKY_SHAPE, STICKY_CURL, 0, 'postItNote', '#fdeea6'])
    assert.deepEqual([o.width, o.height], [list[0].width, list[0].height])
  }
  for (const [i, a] of list.entries()) for (const b of list.slice(i + 1))
    assert.ok(a.xPos + a.width < b.xPos || b.xPos + b.width < a.xPos || a.yPos + a.height < b.yPos || b.yPos + b.height < a.yPos, 'no two touch')
  const steps = nativeSlateFromBrief('Book the venue -> Invite speakers -> Order lunch').nodes.map((n) => n.options)
  assert.equal(steps.some((o) => isStickyShape(o)), false)
  assert.equal(typeof nativeBriefPlans(nativeBriefGraph('One\nTwo')).plans[0].message, 'string')
  assert.ok(stickySizeFor('word '.repeat(60)).height > 200)
})

test('a mind map\'s ideas are the sticky note and are written back as the plain ideas they were; a rounded idea stays rounded', () => {
  const text = 'mindmap\n  Root\n    Alpha\n    (Beta)'
  const plans = diagramPlans(parseMermaid(text)).plans
  const slate = plans.reduce((s, plan) => stickyApply(applyPlanToJSON)(s, plan, { requireMatches: true }).slate, { options: { mindMapMode: true }, nodes: [] })
  const by = Object.fromEntries(slate.nodes.map((n) => [n.options.text, n.options]))
  assert.equal(by.Alpha.vectorPath, STICKY_CURL)
  assert.equal(isStickyShape(by.Beta), false)
  const back = slateToMermaid(slate)
  assert.doesNotMatch(String(back.mermaid ?? back.text ?? back), /stickynote/i)
})

test('private ideas are revealed as sticky notes', () => {
  const { operations } = revealPlan({ id: 'r', anonymous: true, ideas: [{ id: 'i1', by: 'u', text: 'Shorter meetings' }] }, { nodes: [] })
  assert.equal(operations[0].shape, 'stickynote')
  assert.deepEqual([operations[0].style.effect, operations[0].style.borderWidth, operations[0].style.borderOpacity], ['postItNote', 0, 0])
})

test('a board beside a sticky note keeps its rounded cards', () => {
  const look = workshopCardLook([{ options: { ...noteAt(presetNoteStyle(null), { x: 0, y: 0 }), text: 'Hi' } }])
  assert.ok(look.cornerRadius > 0)
})

// ── No border, no shadow ─────────────────────────────────────────────────────────────────────

test('a border\'s thickness starts with None, and None is what a note without one shows, hidden either way', () => {
  assert.deepEqual(BORDER_WIDTHS.map((w) => w.name), ['None', 'Thin', 'Medium', 'Thick'])
  for (const options of [{ borderWidth: 0 }, { borderWidth: 3, borderOpacity: 0 }, { borderWidth: 0, borderOpacity: 0 }]) {
    const style = selectionStyle([{ borderColor: '#333333', borderStyle: '-', ...options }])
    assert.equal(style.borderWidth.value, 'none')
    assert.deepEqual([style.border.value, style.borderStyle.value], [null, null], 'no line or color is drawn, and none is shown as chosen')
    assert.equal(isBorderless(options), true)
  }
  const drawn = selectionStyle([{ borderWidth: 3, borderColor: '#333333' }])
  assert.deepEqual([drawn.borderWidth.value, drawn.border.value, drawn.borderStyle.value], ['medium', '#333333', 'solid'])
  assert.equal(moreRows([{ borderWidth: 0 }], { phone: true }).find((r) => r.key === 'border').value, 'None')
})

const applied = (options, packages) => packages.reduce((o, p) => (p.type === 'onNodeBorderPropertiesChanged' ? { ...o, [p.data.prop]: p.data.val } : o), options)

test('one press brings a visible border back to a sticky note, whichever is pressed: thickness, line or color', () => {
  const note = { borderWidth: 0, borderOpacity: 0, borderColor: '#cccccc', backgroundColor: '#fdeea6' }
  for (const change of [{ width: 'thin' }, { width: 'thick' }, { style: 'dashed' }, { colour: '#4477aa' }]) {
    const next = applied(note, borderChange(note, change))
    assert.equal(isBorderless(next), false, JSON.stringify(change))
    assert.equal(next.borderOpacity, 1)
    assert.notEqual(next.borderColor, '#cccccc', 'a color that is seen on the note')
  }
  assert.equal(applied(note, borderChange(note, { colour: '#4477aa' })).borderColor, '#4477aa')
  assert.equal(applied(note, borderChange(note, { width: 'thick' })).borderWidth, 6)
  // A hidden border of a thickness comes back at that thickness, and None takes one away with nothing else changed.
  assert.equal(applied({ borderWidth: 3, borderOpacity: 0 }, borderChange({ borderWidth: 3, borderOpacity: 0 }, { style: 'dotted' })).borderWidth, 3)
  const had = { borderWidth: 3, borderColor: '#4477aa', borderStyle: '-', borderOpacity: 1 }
  assert.deepEqual(applied(had, borderChange(had, { width: 'none' })), { ...had, borderWidth: 0 })
})

test('the shadow can be taken off where the border is, and the sticky shape puts the shadow on a note that has none', () => {
  assert.deepEqual(NOTE_SHADOWS.map((s) => s.key), ['', 'postItNote', 'dropShadow'])
  assert.equal(selectionStyle([{ filters: { vect: 'postItNote' } }]).effect.value, 'postItNote')
  assert.equal(selectionStyle([{}]).effect.value, '')
  const types = (options) => stickyShapePackages(options).map((p) => p.type)
  assert.deepEqual(types({ width: 200, height: 100 }), ['onNodeShapeChanged', 'onNodeEffectChanged'])
  assert.deepEqual(types({ width: 200, height: 100, filters: { vect: 'blur' } }), ['onNodeShapeChanged'], 'an effect it wears stays')
  const { data } = stickyShapePackages({ width: 200, height: 100 })[0]
  assert.deepEqual([data.shape, data.vectorPath, data.width, data.height], [STICKY_SHAPE, STICKY_CURL, 200, 100])
})

const boardOf = (...ids) => ({ options: {}, nodes: ids.map((id) => ({ options: { id, text: id, borderWidth: 3 }, relationships: { associations: [] } })) })
const changesOf = (asked) => asked.plan.operations.map((op) => [op.target.ids, op.changes])

test('in the chat: no border, no shadow, for the selected notes, the only note or all of them', () => {
  const one = boardOf('a')
  const two = boardOf('a', 'b')
  for (const words of ['no border', 'Remove the border', 'please take the border off', 'without a border', 'get rid of its border.', 'make it without a border', 'can you remove the outline please', 'take the border off this note', 'I don’t want a border', 'set the border to none'])
    assert.deepEqual(changesOf(lookRequest(one, words)), [[['a'], { borderWidth: 0 }]], words)
  for (const words of ['take the shadow off', 'no shadow', 'remove the sticky note effect', 'turn off the shadow', 'remove the drop shadow'])
    assert.deepEqual(changesOf(lookRequest(one, words)), [[['a'], { effect: null }]], words)
  assert.deepEqual(changesOf(lookRequest(two, 'remove the border and the shadow', { kind: 'notes', ids: ['b'] })), [[['b'], { borderWidth: 0, effect: null }]])
  assert.deepEqual(changesOf(lookRequest(two, 'remove the borders')), [[['a', 'b'], { borderWidth: 0 }]])
  assert.deepEqual(changesOf(lookRequest(two, 'take the border off all the notes', { kind: 'notes', ids: ['b'] })), [[['a', 'b'], { borderWidth: 0 }]])
  assert.match(lookRequest(two, 'remove the border').problem, /Select the note first/)
  assert.match(lookRequest(boardOf(), 'no border').problem, /no notes/)
  const { slate } = applyPlanToJSON(one, lookRequest(one, 'no border').plan, { requireMatches: true })
  assert.equal(slate.nodes[0].options.borderWidth, 0)
})

test('in the chat: a question, "borderless", "border none" and a border named by its look are read too', () => {
  const one = boardOf('a')
  for (const words of ['can you remove the border?', 'Could you please take the border off ?', 'can we have no border?', 'make it borderless', 'Can you make this note borderless?', 'borderless', 'i want it borderless',
    'border none', 'Border: none', 'border off', 'the border to none', 'remove the black border', 'take the thick dashed border off', 'remove the dark gray outline please'])
    assert.deepEqual(changesOf(lookRequest(one, words) ?? assert.fail(words)), [[['a'], { borderWidth: 0 }]], words)
  assert.deepEqual(changesOf(lookRequest(one, 'shadow: none')), [[['a'], { effect: null }]])
  const two = boardOf('a', 'b')
  assert.deepEqual(changesOf(lookRequest(two, 'make all the notes borderless')), [[['a', 'b'], { borderWidth: 0 }]])
  assert.match(lookRequest(two, 'make it borderless').problem, /Select the note first/)
  // "The black borders" where the borders differ means some of the notes: left to the agent, never every border.
  assert.ok(lookRequest(two, 'remove the black borders').plan, 'all alike')
  two.nodes[1].options.borderColor = '#cc0000'
  assert.equal(lookRequest(two, 'remove the black borders'), null)
  assert.ok(lookRequest(two, 'remove the borders').plan)
  assert.equal(lookRequest(one, 'no thick border'), null, 'another border, not none')
})

// ── Line shapes ──────────────────────────────────────────────────────────────────────────────

const LINES = ['M2,12 L22,12', 'M0,30 L100,30', 'M 0 0 L 120 0', 'm0 0l120 0', 'M0 0H120', 'M0 0V80Z', 'M0,0L120,0L240,0', 'M1.5e1 3 L40 28']
const lineNote = (id, vectorPath = 'M 0 0 L 120 0') => ({ options: { id, vectorPath, shapeHint: 'line', borderWidth: 3, borderColor: '#333333' }, relationships: { associations: [] } })

test('a line shape is told by its outline, not by a name it once had', () => {
  for (const path of LINES) assert.equal(isLineShape({ vectorPath: path }), true, path)
  assert.equal(isLineShape({ shape: 'M2,12 L22,12', hint: 'line' }), true, 'a note given the shape')
  for (const path of ['M3 3h18v18H3z', 'M0 0L10 0L10 10', stickyPath(160, 150), 'M0 0C10 10 20 10 30 0', 'M0 0', 'M', 'rectangle', '', null]) assert.equal(isLineShape({ vectorPath: path }), false, String(path))
  assert.equal(isLineShape({ vectorPath: 'M3 3h18v18H3z', shapeHint: 'line' }), false, 'a line made a rectangle')
  assert.equal(isLineShape({ vectorPath: 'rectangle', shape: 'M0 0L9 0' }), false, 'the canvas draws the vectorPath')
  assert.equal(isLineShape(), false)
})

test('taking borders off leaves line shapes alone, in the chat and in the panel, which offers a line no None', () => {
  const board = boardOf('a', 'b')
  board.nodes.push(lineNote('l'))
  assert.deepEqual(changesOf(lookRequest(board, 'remove the borders')), [[['a', 'b'], { borderWidth: 0 }]])
  assert.deepEqual(changesOf(lookRequest(board, 'take the border off all the notes')), [[['a', 'b'], { borderWidth: 0 }]])
  assert.deepEqual(changesOf(lookRequest(board, 'no border', { kind: 'notes', ids: ['b', 'l'] })), [[['b'], { borderWidth: 0 }]])
  assert.match(lookRequest(board, 'no border', { kind: 'notes', ids: ['l'] }).problem, /A line is drawn by its border/)
  assert.deepEqual(changesOf(lookRequest(board, 'remove the borders and shadows')), [[['a', 'b'], { borderWidth: 0 }], [['a', 'b', 'l'], { effect: null }]])
  const { slate } = applyPlanToJSON(board, lookRequest(board, 'remove the borders and shadows').plan, { requireMatches: true })
  assert.deepEqual(slate.nodes.map((n) => n.options.borderWidth), [0, 0, 3])
  const alone = boardOf('a')
  alone.nodes.push(lineNote('l'))
  assert.deepEqual(changesOf(lookRequest(alone, 'remove the border')), [[['a'], { borderWidth: 0 }]], 'the only note with a border to take off')

  const line = lineNote('l').options
  assert.deepEqual(borderChange(line, { width: 'none' }), [])
  assert.equal(borderChange(line, { width: 'thick' })[0].data.val, 6)
  const names = (...notes) => borderWidthsFor(notes).map((w) => w.name)
  assert.deepEqual(names(line), ['Thin', 'Medium', 'Thick'])
  assert.deepEqual(names(line, { borderWidth: 1 }), ['None', 'Thin', 'Medium', 'Thick'], 'a note among them can lose its own')
  assert.deepEqual(names({ borderWidth: 1 }), ['None', 'Thin', 'Medium', 'Thick'])
  const bar = readFileSync(join(root, 'imports/ui/components/stylebar/NoteBar.jsx'), 'utf8')
  assert.equal(bar.match(/<ColourPanel/g).length, bar.match(/widths=\{borderWidthsFor\(options\)\}/g).length, 'the bar and the phone\'s sheet both ask')
})

test('an agent\'s own plan that takes borders off, or makes a line of a note without one, never makes a line vanish', () => {
  const board = boardOf('a')
  board.nodes.push(lineNote('l'))
  const off = (...changes) => ({ message: 'x', operations: changes.map((one) => ({ kind: 'update_nodes', target: { ids: ['a', 'l'] }, changes: one })) })
  const after = (plan, from = board) => Object.fromEntries(stickyApply(applyPlanToJSON)(structuredClone(from), plan, { requireMatches: true }).slate.nodes.map((n) => [n.options.id, [n.options.borderWidth, n.options.borderOpacity ?? 1]]))
  assert.deepEqual(after(off({ borderWidth: 0 })), { a: [0, 1], l: [3, 1] })
  assert.deepEqual(after(off({ borderOpacity: 0 })).l, [3, 1])
  assert.deepEqual(after(off({ borderWidth: 5 })).l, [5, 1], 'any border that shows is as asked')
  // The same for an open canvas, one package at a time, as the engine sends them.
  const live = new Map(board.nodes.map((n) => [n.options.id, { options: { ...n.options } }]))
  const seen = []
  const canvas = stickyCanvas({ v2: { getNode: (id) => live.get(id) }, collab: { invoke: ([p]) => { live.get(p.data.id).options[p.data.prop] = p.data.val }, send: (p) => seen.push(...p) } })
  const packages = ['a', 'l'].flatMap((id) => [['borderWidth', 0], ['borderOpacity', 0]].map(([prop, val]) => ({ type: 'onNodeBorderPropertiesChanged', data: { id, prop, val } })))
  for (const one of packages) canvas.collab.invoke([one])
  canvas.collab.send(packages)
  assert.deepEqual([live.get('a').options.borderWidth, live.get('l').options.borderWidth, live.get('l').options.borderOpacity], [0, 3, 1])
  assert.deepEqual(seen.map((p) => p.data.val), [0, 0, 3, 1], 'and the others on the slate are sent the same')
  // A sticky note (no border) given a line's outline gets one that shows, here and for the others.
  const path = 'M0,30 L100,30'
  const [shaped] = [stickyPackages([{ type: 'onNodeShapeChanged', data: { id: 's', shape: 'custom', vectorPath: path } }], () => ({ shape: 'stickynote', vectorPath: 'stickynote', borderWidth: 0, borderOpacity: 0 }))]
  assert.deepEqual(shaped.slice(1).map((p) => [p.data.prop, p.data.val]), [['borderWidth', 3], ['borderOpacity', 1]])
  assert.equal(stickyPackages({ type: 'onNodeAdded', data: { nodeOptions: { id: 'n', shape: 'custom', vectorPath: path, borderWidth: 0 } } }).data.nodeOptions.borderWidth, 3)
  assert.deepEqual(stickyPackages(packages), packages, 'a canvas that cannot be asked is sent what it was')
})

test('"drop shadow" alone names a shadow: it never takes one off, and is left to the agent', () => {
  const one = boardOf('a')
  for (const words of ['drop shadow', 'Drop shadow please', 'drop shadow on this note', 'drop shadow effect', 'drop  shadows'])
    assert.equal(lookRequest(one, words, { kind: 'notes', ids: ['a'] }), null, words)
  for (const words of ['drop the shadow', 'remove the drop shadow', 'no drop shadow', 'drop shadow off', 'turn off the drop shadow', 'drop its shadow'])
    assert.deepEqual(changesOf(lookRequest(one, words) ?? assert.fail(words)), [[['a'], { effect: null }]], words)
})

test('in the chat: words about something else are not taken for it, and a line request is still read first', () => {
  const two = boardOf('a', 'b')
  for (const words of ['draw a map with no border', 'Remove the border crossing step', 'add a note about shadow IT', 'why is there no border?', 'open borders', 'No border disputes in 2027', 'edge cases', 'is there no border?',
    'remove the edges', 'remove the frames', 'no edges', 'take the frame off', 'hide the edges?', 'borderless travel in Europe'])
    assert.equal(lookRequest(two, words), null, words)
  assert.equal(plainRequest(two, 'hello there'), null)
  assert.ok(plainRequest(two, 'connect a to b').plan.operations.some((op) => op.kind !== 'update_nodes'))
  assert.ok(plainRequest(two, 'remove the borders').plan)
})

// ── The same note in every picture ───────────────────────────────────────────────────────────

const slateOf = (options) => ({ options: { name: 'S' }, nodes: [
  { options: { id: 'n', text: 'Hello', xPos: 100, yPos: 100, ...options }, relationships: { associations: [{ id: 'l', parentId: 'n', childId: 'm' }] } },
  { options: { id: 'm', text: 'There', xPos: 600, yPos: 100, width: 100, height: 60, shape: 'rectangle' }, relationships: { associations: [] } },
] })
const noteOptions = () => { const { x: _x, y: _y, text: _text, ...rest } = noteAt(presetNoteStyle(null), { x: 0, y: 0 }); return rest }

test('the server\'s picture, the exports made from it and the phone\'s view draw the outline, with the shadow', () => {
  const view = slateViewModel(slateOf(noteOptions()))
  const note = view.nodes.find((n) => n.id === 'n')
  assert.deepEqual([note.shape, note.path, note.sticky, note.shadow], ['custom', stickyPath(160, 150), true, true])
  const picture = slateViewModel(drawnSlate(slateOf(noteOptions())))
  const svg = slateSvg(picture)
  assert.ok(svg.includes(`d="${stickyPath(160, 150)}"`))
  assert.match(svg, /fill="#000000"[^>]*opacity="0\.\d+"/, 'its shadow')
  assert.doesNotMatch(svg, /<filter|filter=/, 'drawn as shapes, which every program shows')
  const bare = slateSvg(slateViewModel(drawnSlate(slateOf({ ...noteOptions(), filters: undefined }))))
  assert.doesNotMatch(bare, /fill="#000000"[^>]*opacity="0\.\d+"/)
  // Any other note is as it was: no mark, no shadow.
  const plain = slateViewModel(slateOf({ width: 160, height: 68, shape: 'roundedrectangle', filters: { vect: 'postItNote' } })).nodes[0]
  assert.deepEqual([plain.shape, 'sticky' in plain, 'shadow' in plain], ['roundedrectangle', false, false])
})

test('a line ends on the sticky note\'s own edge in the server\'s pictures', () => {
  const { lines } = slateViewModel(slateOf(noteOptions()))
  const start = numbers(lines[0].path.d).slice(0, 2)
  assert.ok(start[0] > 255 && start[0] < 262, `the line leaves from the right side (${start})`)
})

test('words sent to the lower left stand clear of the curl, and go back when sent elsewhere', () => {
  const note = { ...noteOptions(), textXAlign: 'center', textYAlign: 'bottom' }
  const corner = alignPackage({ x: 'left' }, note).data
  assert.deepEqual(corner, { textXAlign: 'left', textOffset: { x: 2, y: -9 } })
  // The engine starts left words 5 in and shrinks a long one to the note's width less 12: with 5 kept at the right too.
  assert.ok(5 + corner.textOffset.x + (note.width - 12) <= note.width - 5, 'a long word ends inside the right edge')
  assert.deepEqual(alignPackage({ y: 'middle' }, { ...note, ...corner }).data, { textYAlign: 'middle', textOffset: { x: 0, y: 0 } })
  assert.equal(alignPackage({ x: 'left' }, { ...note, textOffset: { x: 0, y: 30 } }).data.textOffset, undefined, 'words someone placed stay where they are')
  assert.equal(alignPackage({ x: 'left' }, { textYAlign: 'bottom', shape: 'rounded' }).data.textOffset, undefined, 'only a sticky note has a curl')
})

test('the note grows as words are typed, and only what is drawn changes', () => {
  const sizes = []
  const node = { options: { ...noteOptions(), width: 160, height: 150 }, svgGroup: {}, setSize(width, height) { Object.assign(this.options, { width, height }); sizes.push(height) } }
  let words = 40
  const foreign = { setAttribute: (name, value) => { foreign[name] = value } }
  const box = { style: {}, parentNode: foreign, get offsetHeight() { return this.style.height === 'auto' ? words : 0 } }
  growForWords(node, box)
  assert.deepEqual(sizes, [], 'a few words leave it as it is')
  words = 212
  growForWords(node, box)
  assert.deepEqual([sizes.at(-1), node.options.height, box.style.height, foreign.height], [212, 150, '212px', '212'], 'drawn taller, its own height untouched')
  words = 180
  growForWords(node, box)
  assert.equal(sizes.at(-1), 180, 'and shorter again as words go')
  settleWords(box)
  assert.deepEqual([sizes.at(-1), node.options.height], [150, 150], 'as it was, for the engine to keep the words and fit it')
  settleWords(box)
  assert.equal(sizes.length, 3, 'once')
  const card = { options: { shape: 'rounded', width: 160, height: 68 }, setSize() { assert.fail('only a sticky note') } }
  growForWords(card, box)
})

test('a PowerPoint export holds the note as its own shape, with its shadow', async () => {
  const { bytes } = await buildInfographicPptx(slateOf(noteOptions()), null, null, { frame: { x: 0, y: 0, width: 800, height: 400 }, date: new Date(0) })
  const text = [...readZip(Buffer.from(bytes))].find(([name]) => name === 'ppt/slides/slide1.xml')[1]().toString()
  const shape = text.split('<p:sp>').find((part) => part.includes('<a:t>Hello'))
  assert.match(shape, /<a:custGeom>/)
  assert.match(shape, /<a:outerShdw[^>]*dir="5400000"/)
})

test('the /draw page\'s picture draws it at its own size', () => {
  const slate = slateOf(noteOptions())
  for (const { options: o } of slate.nodes) { o.xPos ??= 0; o.yPos ??= 0 }
  const [note] = pictureOf(slate).notes
  assert.equal(note.d, stickyPath(160, 150))
  assert.equal(note.shadow, 'postItNote')
})

test('a signed-off picture and a presentation\'s cover draw it too', () => {
  const { svg } = signedSvg(slateOf(noteOptions()))
  assert.ok(svg.includes(`d="${stickyPath(160, 150)}"`))
  const card = presentationCard({ title: 'T' }, { slate: slateOf(noteOptions()), deck: { deck: { steps: [] } } })
  assert.equal(card.shapes[0].d, stickyPath(160, 150))
})
