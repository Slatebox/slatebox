// What a conversation preview draws on the canvas: every kind of draft the conversation makes
// becomes provisional notes in the places Keep would put them, and no saved note ever holds a
// line to a preview note.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { nativeCanvasDraft } from '../web/app/imports/api/common/native-canvas-conversation.mjs'
import { nativeSlateFromBrief } from '../web/app/imports/api/common/native-diagram-brief.mjs'
import { keptReply } from '../web/app/imports/api/common/chat-words.mjs'
import { canvasOfWrites, describeWrites } from '../web/app/server/exec/conversation.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { compile } from '../web/app/imports/api/common/infographics/compile.mjs'
import {
  PREVIEW_PAGE, PREVIEW_CAPTION, PREVIEW_CAPTION_TEXT, READABLE_ZOOM, besideExisting, drawingHeading, previewPlace, previewArtwork, previewCanvasOf, previewCaption, previewHeading, previewShown, previewView, previewWhole, previewCheck
} from '../web/app/imports/api/common/conversation-preview.mjs'

const req = 'pReViEw1234567890'
const existingOf = board => board.nodes.map(n => ({ id: n.options.id, x: n.options.xPos, y: n.options.yPos, width: n.options.width, height: n.options.height }))
const ids = art => art.notes.map(n => n.options.id)
const held = art => new Set(art.links.map(l => l.holderId))

function sound(art, existing) {
  const previews = new Set(ids(art))
  assert.ok(previews.size > 0)
  for (const id of previews) assert.match(id, /^preview-/)
  for (const note of art.notes) {
    if (note.overlay) continue
    assert.equal(note.options.borderStyle, 'dashed', 'a preview note is outlined as provisional')
  }
  for (const link of art.links) {
    // Every line is held by a preview note, so a saved note never carries one.
    assert.ok(previews.has(link.holderId), link.holderId)
    assert.equal(link.association.parentId, link.holderId)
    assert.equal(link.association.childId, link.targetId)
    assert.ok(previews.has(link.targetId) || existing.some(n => n.id === link.targetId), link.targetId)
    assert.match(link.association.id, /^preview-/)
  }
  assert.ok(art.bounds.width > 0 && art.bounds.height > 0)
}

test('typed steps that continue an existing note: the new note where Keep puts it, its line held by the preview', () => {
  const board = nativeSlateFromBrief('Welcome!')
  const draft = nativeCanvasDraft(board, 'Welcome! → Next step', req)
  const existing = existingOf(board)
  const art = previewArtwork(previewCanvasOf(draft), existing)
  sound(art, existing)
  const kept = draft.nodes.find(n => n.options.text === 'Next step')
  const shown = art.notes.find(n => n.options.id === 'preview-' + kept.options.id)
  assert.equal(shown.options.text, 'Next step')
  assert.deepEqual([shown.options.xPos, shown.options.yPos], [kept.options.xPos, kept.options.yPos])
  // The line from Welcome! to Next step is held by a see-through preview note over Welcome!, so it
  // leaves from Welcome!'s edge and keeps its arrow at Next step.
  const welcome = board.nodes[0].options
  assert.equal(art.links.length, 1)
  const [link] = art.links
  const over = art.notes.find(n => n.overlay)
  assert.equal(link.holderId, 'preview-over-' + welcome.id)
  assert.equal(over.options.id, link.holderId)
  assert.deepEqual([over.options.xPos, over.options.yPos, over.options.width, over.options.height], [welcome.xPos, welcome.yPos, welcome.width, welcome.height])
  assert.equal(over.options.opacity, 0)
  assert.equal(link.targetId, shown.options.id)
  assert.equal(link.association.showChildArrow, draft.links[0].association.showChildArrow)
  // The see-through note is not part of where the preview is shown.
  assert.deepEqual([art.bounds.x, art.bounds.y], [kept.options.xPos, kept.options.yPos])
})

test('pasted lines: several paths become several preview notes and every connection between them', () => {
  const board = nativeSlateFromBrief('Start')
  const draft = nativeCanvasDraft(board, 'Intake → Review\nReview → Send a reply\nIntake → Archive', req)
  const existing = existingOf(board)
  const art = previewArtwork(previewCanvasOf(draft), existing)
  sound(art, existing)
  assert.deepEqual(art.notes.map(n => n.options.text).sort(), ['Archive', 'Intake', 'Review', 'Send a reply'])
  assert.equal(art.links.length, draft.nodes.reduce((sum, n) => sum + n.relationships.associations.length, 0))
})

test('a line between two notes already on the slate is held by a see-through preview note over the one it starts at', () => {
  const board = nativeSlateFromBrief('Alpha\nBeta')
  const draft = nativeCanvasDraft(board, 'Alpha → Beta', req)
  assert.equal(draft.nodes.length, 0)
  assert.equal(draft.links.length, 1)
  const existing = existingOf(board)
  const art = previewArtwork(previewCanvasOf(draft), existing)
  sound(art, existing)
  const alpha = board.nodes.find(n => n.options.text === 'Alpha').options
  const over = art.notes.find(n => n.overlay)
  assert.equal(over.options.id, 'preview-over-' + alpha.id)
  assert.deepEqual([over.options.xPos, over.options.yPos, over.options.width, over.options.height], [alpha.xPos, alpha.yPos, alpha.width, alpha.height])
  assert.equal(over.options.opacity, 0)
  assert.equal(art.links[0].targetId, board.nodes.find(n => n.options.text === 'Beta').options.id)
  assert.deepEqual([...held(art)], [over.options.id])
})

// Restated on purpose (combined release): an AI draft is no longer a graph handed to
// nativeCanvasDraft. On exec the model's program writes canvas operations, and the preview is what
// those writes add (canvasOfWrites). The checks are the same: drawn like typed steps, its three
// notes and both links, each note where Keep puts it.
test('an AI draft is previewed like typed steps', () => {
  const board = nativeSlateFromBrief('Welcome!')
  const operations = [
    { kind: 'add_nodes', count: 1, ids: ['a'], text: 'Plan', shape: 'rectangle', x: 600, y: 40, width: 220, height: 90 },
    { kind: 'add_nodes', count: 1, ids: ['b'], text: 'Build', shape: 'rectangle', x: 900, y: 40, width: 220, height: 90 },
    { kind: 'add_nodes', count: 1, ids: ['c'], text: 'Ship', shape: 'rectangle', x: 1200, y: 40, width: 220, height: 90 },
    { kind: 'connect_nodes', from: { ids: ['a'] }, to: { ids: ['b'] } },
    { kind: 'connect_nodes', from: { ids: ['b'] }, to: { ids: ['c'] } },
  ]
  const writes = [{ method: 'slates.applyOperations', input: { shareId: 'demo' }, body: { message: 'A plan for our launch', operations } }]
  const canvas = canvasOfWrites(board, writes, 'demo')
  const existing = existingOf(board)
  const art = previewArtwork(canvas, existing)
  sound(art, existing)
  assert.deepEqual(art.notes.map(n => n.options.text), ['Plan', 'Build', 'Ship'])
  assert.equal(art.links.length, 2)
  const kept = applyPlanToJSON(structuredClone(board), { message: 'A plan for our launch', operations }).slate.nodes.filter(n => ['a', 'b', 'c'].includes(n.options.id))
  for (const [i, node] of kept.entries()) assert.deepEqual([art.notes[i].options.xPos, art.notes[i].options.yPos], [node.options.xPos, node.options.yPos])
})

test('a workshop and an interactive route are previewed as their lanes, beside the drawing where they would be attached', () => {
  const board = nativeSlateFromBrief('Intake → Review')
  const existing = existingOf(board)
  for (const [message, labels] of [['Make a workshop with Now, Next and Later', ['Now', 'Next', 'Later']], ['Make this drawing interactive', ['Intake', 'Review']]]) {
    const draft = nativeCanvasDraft(board, message, req)
    const canvas = previewCanvasOf(draft)
    assert.ok(canvas.workshop)
    const art = previewArtwork(canvas, existing)
    sound(art, existing)
    for (const label of labels) assert.ok(art.notes.some(n => n.options.id.startsWith('preview-lane-') && n.options.text.includes(label)), label)
    const right = Math.max(...existing.map(n => n.x + n.width))
    assert.ok(art.bounds.x >= right, 'drawn past the right of the drawing')
    assert.deepEqual(besideExisting(existing), { x: Math.round(right + 80), y: Math.min(...existing.map(n => n.y)) })
  }
})

test('the caption that marks a preview sits above it and says what it is', () => {
  const caption = previewCaption({ x: 100, y: 300, width: 400, height: 200 })
  assert.equal(caption.options.id, PREVIEW_CAPTION)
  assert.equal(caption.options.text, PREVIEW_CAPTION_TEXT)
  assert.match(PREVIEW_CAPTION_TEXT, /^Preview/)
  // A proposal for a board already on the slate says it is a change, not something being added.
  assert.equal(previewCaption({ x: 100, y: 300, width: 400, height: 200 }, { change: true }).options.text, 'Proposed change · not kept yet')
  assert.ok(caption.options.yPos + caption.options.height <= 300)
})

test('a draft with nothing to draw is refused rather than shown empty', () => {
  assert.throws(() => previewArtwork({}, []), /nothing to show/)
})

// Where the canvas looks to show a preview: the whole of it when it fits at a size that can be
// read, otherwise its start (the caption and the first steps) at the smallest readable size, with
// the rest a pan away. Never a view zoomed out until the notes are specks.
const view = (x, y, width, height, zoom) => ({ x, y, width, height, zoom })
const inside = (box, v) => box.x >= v.x && box.y >= v.y && box.x + box.width <= v.x + v.width && box.y + box.height <= v.y + v.height

test('a preview already in view leaves the view alone; one just outside it is panned to, not zoomed', () => {
  assert.equal(previewView({ x: 100, y: 100, width: 300, height: 200 }, view(0, 0, 1000, 800, 1)), null)
  const next = previewView({ x: 900, y: 100, width: 300, height: 200 }, view(0, 0, 1000, 800, 1))
  assert.equal(next.width, 1000)
  assert.equal(next.height, 800)
  assert.ok(inside({ x: 900, y: 100, width: 300, height: 200 }, next))
})

test('a preview wider than the canvas is zoomed out only as far as it needs, and is centred', () => {
  const box = { x: 0, y: 0, width: 1400, height: 200 }
  const next = previewView(box, view(0, 0, 1000, 800, 1))
  assert.ok(inside(box, next))
  const zoom = 1000 / next.width
  assert.ok(zoom >= READABLE_ZOOM && zoom < 1, String(zoom))
  assert.equal(Math.round(next.width / next.height * 100), Math.round(1000 / 800 * 100), 'the canvas keeps its shape')
})

test('a preview too large to read whole shows its start at the smallest readable size, on a desktop and on a phone', () => {
  // 24 long steps in a row, as the largest typed brief makes, with the caption above the first.
  const box = { x: 40, y: -12, width: 24 * 260, height: 140 }
  for (const [width, height] of [[1096, 836], [390, 380]]) {
    const next = previewView(box, view(0, 0, width, height, 1))
    const zoom = width / next.width
    assert.equal(Math.round(zoom * 100), Math.round(READABLE_ZOOM * 100), 'never below a readable size')
    // The caption and the first step are in view, at the left of the canvas.
    assert.ok(next.x <= box.x && box.x - next.x <= 48, 'starts at the preview\'s first step')
    assert.ok(next.y <= box.y && box.y + 100 <= next.y + next.height)
  }
})

test('a person who has zoomed out further than readable is not zoomed in; the preview is centred at their zoom', () => {
  const box = { x: 0, y: 0, width: 3000, height: 200 }
  const next = previewView(box, view(0, 0, 4000, 3200, 0.25))
  assert.equal(next.width, 4000)
  assert.ok(inside(box, next))
})

// ui-fix (2026-11-20): on a phone a workshop's lanes are stacked, and a proposal for the last lane
// was framed by the board's top, below the fold. What the proposal changes is shown instead.
test('a proposal whose board cannot be read whole shows what it changes; one that can is shown whole', () => {
  const board = { x: 0, y: -52, width: 260, height: 1400 }
  const change = { x: 20, y: 1100, width: 220, height: 160 }
  // A phone: the stacked board is too tall to read whole, so the change is what is brought into view.
  const phone = view(0, 0, 650, 520, 0.6)
  assert.deepEqual(previewShown(board, change, phone), change)
  const next = previewView(previewShown(board, change, phone), phone)
  assert.ok(inside(change, next))
  // A desktop: the board fits at a readable size, so it is shown whole, caption and all.
  const wide = { x: 0, y: -52, width: 820, height: 420 }
  assert.deepEqual(previewShown(wide, { x: 560, y: 200, width: 220, height: 160 }, view(0, 0, 1096, 836, 1)), wide)
  // Nothing marked as changed: the board as before.
  assert.deepEqual(previewShown(board, null, phone), board)
  // The change with its lane's name when that can be read whole, else the change alone.
  const withLane = { x: 0, y: 1040, width: 260, height: 220 }, tall = { x: 0, y: 700, width: 260, height: 600 }
  assert.deepEqual(previewShown(board, [withLane, change], phone), withLane)
  assert.deepEqual(previewShown(board, [tall, change], phone), change)
})

// Growth tick 25 (2026-12-02, prod, 1440 and 1920 wide): "Add three goals with an owner for each" on Goals & owners drew
// its three goals past the right of the board's frame, under Ask Slatebox. The frame was in view, so the view stayed put
// and the guest saw nothing change. What the proposal changes is part of what is brought into view.
test('cards a proposal adds past its board\'s frame are brought into view with it', () => {
  const frame = { x: 0, y: 0, width: 1000, height: 640 }
  const caption = previewCaption(frame, { change: true })
  const added = { x: 1010, y: 280, width: 560, height: 70 }
  const named = { x: 230, y: 160, width: 1340, height: 190 }
  const whole = previewWhole(frame, caption, [named, added])
  assert.ok(inside(added, whole) && inside(frame, whole), JSON.stringify(whole))
  assert.equal(whole.y, caption.options.yPos)
  // The canvas left of Ask Slatebox at 1440 wide (1096 px), at 100%: the frame alone needs no move; the whole does.
  const desk = view(-30, -80, 1096, 756, 1)
  assert.equal(previewView(previewWhole(frame, caption, null), desk), null)
  const next = previewView(previewShown(whole, [named, added], desk), desk)
  assert.ok(next && inside(added, next), JSON.stringify(next))
  assert.ok(1096 / next.width >= READABLE_ZOOM)
  // A change inside the frame changes nothing about what is shown; no focus, no caption: the frame.
  assert.deepEqual(previewWhole(frame, caption, { x: 40, y: 40, width: 100, height: 60 }), previewWhole(frame, caption, null))
  assert.deepEqual(previewWhole(frame, null, null), frame)
})

test('READABLE_ZOOM keeps a preview note\'s text legible', () => {
  assert.ok(READABLE_ZOOM >= 0.5 && READABLE_ZOOM < 1)
})

// 390 walks (kc3 x390-2, kc4 a390-1, 2026-12-06): on a phone Ask Slatebox sits under the canvas, which keeps a strip
// 243px tall at 390x844, and the welcome page opens at about 19%. A big drawing placed below the page (3060x2400) was
// framed by its top-left at 19%, so most of it lay past the strip's foot, behind the sheet: 2 of 13 notes in sight.
test('under the canvas, a preview too big for a zoomed-out phone is zoomed out until it is whole, never cut off behind the sheet', () => {
  const zoom = 390 / 2100
  const phone = view(-50, 1470, 2100, 243 / zoom, zoom)
  for (const box of [{ x: 0, y: 2270, width: 3060, height: 2455 }, { x: 2160, y: -52, width: 2581, height: 1647 }]) {
    const next = previewView(box, phone, { sheetUnder: true })
    assert.ok(next && inside(box, next), JSON.stringify({ box, next }))
    assert.ok(390 / next.width <= zoom + 1e-9, 'never zoomed in')
    assert.equal(Math.round(next.width / next.height * 100), Math.round(phone.width / phone.height * 100), 'the canvas keeps its shape')
  }
  // What fits at the person's zoom is only panned to, as before.
  const small = { x: 0, y: 2400, width: 340, height: 472 }
  const panned = previewView(small, phone, { sheetUnder: true })
  assert.equal(panned.width, phone.width)
  assert.ok(inside(small, panned))
})

// The checks of 2026-12-22: the line was the last of a reply that scrolls, so on a phone, or under a long menu, nobody saw
// it before Keep; and a slate with a board on it never said it. Where it stands on the screen: check-beside-keep.spec.mjs.
test('what to check on a drawing is said beside Keep, on a slate with a board too, and never where the reply scrolls', () => {
  const words = 'Check it before you use it: 612 555 0142 is not on it.'
  assert.equal(previewCheck({ warnings: [{ rule: 'removes', count: 1 }, { rule: 'design_check', words }] }), words)
  for (const none of [null, {}, { warnings: [] }, { warnings: [{ rule: 'removes', count: 1 }] }]) assert.equal(previewCheck(none), '')
  const read = (path) => readFileSync(new URL('../web/app/imports/ui/components/' + path, import.meta.url), 'utf8')
  const native = read('NativeCanvasConversation.jsx'), board = read('workshop/WorkshopConversation.jsx')
  assert.match(native, /const check = draft && !stale \? previewCheck\(draft\) : ''/)
  // Restated (chat that flows, 2026-12-26): Keep and Discard, and Yes and No, stand in one row under the talk, and the line is in it.
  assert.equal(native.match(/<KeepRow check=\{check\} /g).length, 1)
  assert.match(native, /<KeepRow check=\{check\} [^\n]*>\s*\{keys\}\s*<\/KeepRow>/)
  assert.match(native, /const keys = draft && \(removing \? <><Keep [^\n]*Yes, remove<\/Keep><Drop /)
  assert.match(native, /<PreviewBar [^\n]*check=\{check\} actions=\{keys\}/, 'over the canvas too, with Ask Slatebox closed')
  assert.match(native, /draft\.warnings\?\.filter\(w=>w\.rule!=='design_check'\)/)
  assert.match(board, /check: drawingStale \? '' : previewCheck\(drawing\)/)
  assert.match(board, /<PreviewBar [^\n]*check=\{waits\.check\}/)
  assert.match(board, /<KeepRow check=\{waits\.check\}/)
  assert.match(board, /warnings: \[previewCheck\(d\)\]\.filter\(Boolean\)/, 'and the voice says it')
  assert.match(board, /warnings: \[previewCheck\(d\)\]\.filter\(Boolean\)\.concat\(.*'words_lost'\)\.map\(warning => held\.ask\?\.wordsLostLine\(warning\) \?\? ''\)\)/, 'and the voice says it, and the words a preview takes away')
  // the row stays at the foot of what scrolls, over the reply
  assert.match(read('PreviewCard.jsx'), /position: 'sticky', bottom: 0,[^\n]*\n[^\n]*data-preview-check=""[^\n]*\n[^\n]*data-preview-charged=""[^\n]*\n[\s\S]{0,200}?data-keep-row=""/)
  // and so does that a preview was charged as it was shown
  for (const line of [/<KeepRow check=\{check\} charged=\{charged\} /, /<PreviewBar [^\n]* charged=\{charged\}/]) assert.match(native, line)
  for (const line of [/<KeepRow check=\{waits\.check\} charged=\{waits\.charged\} /, /<PreviewBar [^\n]*charged=\{waits\.charged\}/]) assert.match(board, line)
})

test('beside the canvas (a desktop) and at a readable zoom, a preview is framed exactly as before', () => {
  const big = { x: 0, y: 2270, width: 3060, height: 2455 }
  const desk = view(0, 0, 1096 / 0.19, 756 / 0.19, 0.19)
  assert.deepEqual(previewView(big, desk), previewView(big, desk, { sheetUnder: false }))
  // Beside the canvas, someone zoomed out past readable keeps their zoom; the preview's start is shown.
  assert.equal(previewView(big, desk).width, desk.width)
  // A phone at a readable zoom still shows the start of a long preview at READABLE_ZOOM, not specks.
  const box = { x: 40, y: -12, width: 24 * 260, height: 140 }
  assert.deepEqual(previewView(box, view(0, 0, 390, 380, 1), { sheetUnder: true }), previewView(box, view(0, 0, 390, 380, 1)))
})

test('the phone gives a canvas preview room: the sheet shrinks while it is shown, and the camera knows the sheet is under the canvas', () => {
  const read = (path) => readFileSync(new URL('../web/app/imports/ui/components/' + path, import.meta.url), 'utf8')
  const panel = read('ConversationPanel.jsx'), native = read('NativeCanvasConversation.jsx'), hook = read('useConversationPreview.js')
  assert.match(panel, /export const UNDER_CANVAS_SHARE = '57dvh'/)
  assert.match(panel, /export const UNDER_CANVAS_PREVIEW_SHARE = '38dvh'/)
  assert.match(panel, /previewRoom \? UNDER_CANVAS_PREVIEW_SHARE : UNDER_CANVAS_SHARE/)
  // Beside the canvas (1000px and wider) the panel is not capped at all: the desktop is unchanged.
  assert.match(panel, /\[wide\]:\{width:344,borderTop:0\}/) // Restated (chat that flows, 2026-12-26): only under the canvas is it given a height
  assert.match(panel, /\[under\]:inline \? \{\} : \{height:underHeight\('250px'\),\[small\]:\{height:underHeight\('210px'\)\},\[short\]:\{height:lowHeight\}\}/) // (a small phone and one held sideways have their own height)
  assert.match(native, /<ConversationPanel [^>]*previewRoom=\{!tray\.open && !last\?\.either && \(Boolean\(draft\?\.canvas && !stale\) \|\| roomKept\)\}/)
  assert.match(readFileSync(new URL('../web/app/imports/api/client/kept-view.mjs', import.meta.url), 'utf8'), /matchMedia\?\.\('\(max-width:999\.98px\)'\)/)
  assert.match(hook, /previewPlace\([^\n]*sheetUnder: sheetUnderCanvas\(\) \}\)/)
  assert.equal((hook.match(/camera\.show\(/g) || []).length, 2, 'a drawing and a board draft both')
})

test('designs are brought into view whole, however large; a drawing still never gets smaller than can be read', () => {
  const desk = view(0, 0, 1040, 760, 1), post = { x: 900, y: -40, width: 1100, height: 1440 }
  assert.ok(Math.abs(1040 / previewPlace({ box: post, view: desk }).width - READABLE_ZOOM) < 1e-9, 'a drawing: its start, at a size that can be read')
  for (const [box, on] of [[post, desk], [{ x: 0, y: 700, width: 5400, height: 2500 }, desk], [post, view(0, 0, 390, 300, 1)]]) {
    const next = previewPlace({ box, view: on, readable: 0 })
    assert.ok(inside(box, next), JSON.stringify({ box, next }))
  }
  assert.equal(previewPlace({ box: { x: 100, y: 100, width: 300, height: 420 }, view: desk, readable: 0 }), null, 'one that is there already moves nothing')
})

test('designs to choose from stand each in a thin dashed line, two pixels on the screen for a card and for a poster', () => {
  const row = (width, height) => [0, 1, 2].map((i) => ({ x: i * (width + 40), y: 0, width, height, name: `Number ${i + 1}` }))
  const lines = (designs) => previewArtwork({ nodes: designs.map((one, i) => ({ options: { id: `p${i}`, text: '', xPos: one.x, yPos: 0, width: one.width, height: one.height } })), designs }).notes.filter((note) => note.options.id.startsWith('preview-around')).map((note) => note.options)
  for (const { shape, borderStyle } of [...lines(row(320, 448)), ...lines(row(1080, 1350))]) assert.deepEqual([shape, borderStyle], ['roundedrectangle', 'dashed'], 'a plain rectangle stretches its line with it')
  assert.deepEqual(lines(row(320, 448)).map((o) => o.borderWidth), [2, 2, 2])
  const wide = lines(row(1080, 1350))
  assert.equal(wide.length, 3)
  // three posters across a window of 1080 pixels
  assert.ok(Math.abs(wide[0].borderWidth * (1080 / (3 * 1080 + 80)) - 2) < 0.5)
})

test('an infographic and a change to one are named, and both conversations list the words that change', () => {
  assert.equal(previewHeading({ provider: 'ai', relaid: 'Bread', labels: [], links: 0 }), 'A change to the infographic')
  assert.equal(previewHeading({ provider: 'ai', format: 'drawing', picker: {}, links: 0 }), 'An infographic', 'not a drawing with no connections')
  assert.equal(drawingHeading({ relaid: 'Bread', labels: ['x'] }), 'A change to the infographic')
  assert.equal(keptReply({ relaid: 'Bread', labels: ['x'] }), 'Laid out "Bread" again.')
  // both conversations: the slate's and a board's
  for (const file of ['NativeCanvasConversation.jsx', 'workshop/WorkshopConversation.jsx']) {
    const source = readFileSync(new URL('../web/app/imports/ui/components/' + file, import.meta.url), 'utf8')
    assert.match(source, /<PreviewChanges draft=/, file)
  }
})

test('a page laid out again is told by what becomes of its words: rewritten, gone and new, never a note put back as it was', () => {
  const n = (id, text) => ({ options: { id, text } })
  const board = { nodes: [n('a', 'Old title'), n('b', 'Kept'), n('c', 'Dropped'), n('d', ''), n('mine', 'My own')] }
  const add = (id, text) => ({ kind: 'add_nodes', ids: [id], text })
  const facts = [{ id: 'f1', display: '27 layers', status: 'unsourced', approved: true }, { id: 'f2', display: '9', status: 'sourced' }]
  const operations = [{ kind: 'delete_nodes', target: { ids: ['a', 'b', 'c', 'd'] } }, add('a', 'New title'), add('b', 'Kept'), add('e', 'Added'), add('f', ''),
    { kind: 'update_slate', changes: { infographic: { provenance: { content: { facts } } } } }]
  const write = { method: 'infographics.update', input: { shareId: 's', approve: ['f1', 'f2'] }, body: { title: 'Old title', operations } }
  assert.deepEqual(describeWrites(board, [write]), {
    labels: ['Lays out "Old title" again', 'Uses a number with no source: 27 layers', 'Added'], links: 0,
    changes: [{ id: 'a', before: 'Old title', after: 'New title' }], removed: [{ id: 'c', text: 'Dropped' }],
  })
  assert.deepEqual(describeWrites(board, [{ ...write, input: { shareId: 's' } }]).labels, ['Lays out "Old title" again', 'Added'], 'only what this one says yes to')
})

test('the lines of what is kept show at once: they are placed again once the preview, which they were placed among, is gone', () => {
  const hook = readFileSync(new URL('../web/app/imports/ui/components/useConversationPreview.js', import.meta.url), 'utf8')
  const away = hook.slice(hook.lastIndexOf('gone = true', hook.indexOf('leave()\n      engine.notifyNodeChanged')), hook.indexOf('leave()\n      engine.notifyNodeChanged'))
  assert.ok(away.indexOf('engine.nodes.remove(id)') > 0 && away.indexOf('engine.nodes.remove(id)') < away.indexOf('engine.keepLinesUnderNotes?.()'))
})

test('an infographic is previewed as it will look: its notes as they are, one dashed line around its page', () => {
  const { operations } = compile({ v: 1, lang: 'en', title: 'From cherry to cup', kicker: 'Coffee', keyMessage: 'How it is made', facts: [], sections: [
    { id: 'hero', kind: 'hero', data: { concept: 'coffee', mode: 'vector' } },
    { id: 's', kind: 'process', heading: 'Steps', data: { steps: [{ label: 'Pick' }, { label: 'Wash' }, { label: 'Roast' }] } }] }, { styleId: 'editorial', layout: 'stack', origin: { x: 0, y: 0 }, seed: 1 })
  const nodes = applyPlanToJSON({ options: { name: 'x' }, nodes: [] }, { message: 'm', operations }, { requireMatches: false }).slate.nodes
  const beside = { options: { id: 'n1', text: 'A plain note', xPos: 2000, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } }
  const art = previewArtwork({ nodes: [...nodes, beside], links: [] })
  const shown = new Map(art.notes.map((n) => [n.options.id, n.options]))
  for (const { options } of nodes) for (const key of ['opacity', 'borderWidth', 'borderColor', 'borderStyle', 'backgroundColor'])
    assert.deepEqual(shown.get('preview-' + options.id)[key], options[key], `${options.id} ${key}`)
  assert.equal(shown.get('preview-n1').borderStyle, 'dashed', 'a plain note in the same answer is outlined as ever')
  const line = art.notes[0] // behind the page it goes around
  assert.deepEqual([line.options.id, line.overlay, line.options.borderStyle, line.options.backgroundColor], [PREVIEW_PAGE, true, 'dashed', 'transparent'])
  assert.equal(line.options.shape, 'roundedRectangle', 'drawn at the page\'s own size: a plain rectangle\'s outline is stretched with it, many times too thick')
  assert.deepEqual([line.options.xPos, line.options.yPos, line.options.width, line.options.height], [-8, -8, 1096, 1366])
  assert.deepEqual(previewArtwork({ nodes: [beside], links: [] }).notes.map((n) => n.options.id), ['preview-n1'], 'no page, no line around it')
})
