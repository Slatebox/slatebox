// The canvas's bottom-left corner has one owner (owner, 2026-12-02: "the messages on the left are
// obscuring?"): Listen to a call (its bar, badge, Action items), the recipes' chips and the guest save
// card stack in one dock above Undo/Redo and who's here (CanvasCornerDock.jsx), the Pen stays above
// it, and the agents' resting pointers, tags and step lists sit above the bottom chrome.
// Run: node --test scripts/corner-dock.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { chromeFootInset, DOCK_BOTTOM, DOCK_FOOT_VAR, DOCK_LEFT_VAR, DOCK_MAX_WIDTH, DOCK_MOVE, DOCK_ORDER, DOCK_RIGHT_VAR, dockFoot, dockLeft, dockReserve, dockRightRoom, HUDDLE_TOP_VAR, startRoom, UNDO_RISE_VAR } from '../web/app/imports/api/common/corner-dock.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

// Restated (Team from a shared slate, 2026-12-10): the worked-together card sits between the guest's card and Bring a teammate.
// Restated (viewer-to-signup, 2026-12-13): a guest's Make this slate your own (on someone else's slate) right after the
// guest's own save card, which never shows on the same slate.
test('the dock\'s order: the guest card nearest Undo/Redo, then the viewer card, then the worked-together card, then Bring a teammate, then Listen, then an infographic\'s Facts and sources, then the recipe row (Synced chip + Kept up to date), then a board\'s status, then A teammate updated this slate', () => {
  // Restated (activation P5, 2026-12-14): Make your own slate on an untouched ready-made board, after the worked-together card.
  // Restated (owner's picture, 2026-12-24): a board's status joined the stack, at its top.
  // Restated (a slate an agent made opens readable, 2026-12-28): See the whole slate, over the chips that stay.
  // Restated (2026-12-27): "A teammate updated this slate" with Reload joined it above that; a card lay over its button.
  // Restated (the foot of a phone, 2026-12-28): "Try it with an example" joined it.
  assert.deepEqual(Object.entries(DOCK_ORDER).sort((a, b) => a[1] - b[1]).map(([name]) => name), ['joinerKeep', 'guestSave', 'viewerCopy', 'together', 'ownSlate', 'teammate', 'live', 'facts', 'recipes', 'source', 'starters', 'whole', 'board', 'newer'])
  assert.equal(new Set(Object.values(DOCK_ORDER)).size, 14)
})

test('dockReserve: from the canvas\'s foot to the dock\'s top, never under the Undo/Redo row', () => {
  assert.equal(dockReserve({ dockTop: 900 - 67, innerHeight: 900 }), 67)
  assert.equal(dockReserve({ dockTop: 600, innerHeight: 900 }), 300)
  assert.equal(dockReserve({ dockTop: 600, innerHeight: 900, canvasBottom: 40 }), 260)
  assert.equal(dockReserve({ dockTop: null, innerHeight: 900 }), 67, 'hidden')
  assert.equal(dockReserve({ dockTop: 0, innerHeight: 900 }), 67, 'display none measures 0')
  assert.equal(dockReserve({ dockTop: 'x', innerHeight: 900 }), 67)
})

test('chromeFootInset: the highest chrome top in the canvas\'s lower half, plus a margin, at most half the canvas', () => {
  const canvas = { top: 64, bottom: 864, left: 0, right: 1200 }
  const undo = { top: 805, bottom: 843, left: 16, right: 90 }
  const listen = { top: 760, bottom: 797, left: 16, right: 150 }
  assert.equal(chromeFootInset([], canvas), 0)
  assert.equal(chromeFootInset([undo], canvas), 864 - 805 + 8)
  assert.equal(chromeFootInset([undo, listen], canvas), 864 - 760 + 8)
  // a hidden element (0x0) and chrome in the top half (the header) do not count
  assert.equal(chromeFootInset([undo, { top: 0, bottom: 0, left: 0, right: 0 }, { top: 70, bottom: 110, left: 0, right: 200 }], canvas), 67)
  // a dock taller than half the canvas counts up to the middle only
  assert.equal(chromeFootInset([{ top: 200, bottom: 797, left: 16, right: 396 }], canvas), 400 + 8)
  assert.equal(chromeFootInset([undo], null), 0)
})

test('every corner item renders into the dock in its place; none keeps its own fixed offset on the canvas', () => {
  const items = {
    'enterprise/client/live/ListenButton.jsx': 'live',
    'enterprise/client/live/ListeningBar.jsx': 'live',
    'enterprise/client/recipes/CanvasRecipes.jsx': 'recipes',
    'web/app/imports/ui/components/GuestSaveNudge.jsx': 'guestSave',
    'web/app/imports/ui/components/TeammateNudge.jsx': 'teammate',
    'web/app/imports/ui/components/ViewerCopyCard.jsx': 'viewerCopy',
    'web/app/imports/ui/components/JoinerKeepCard.jsx': 'joinerKeep',
    'web/app/imports/ui/components/OwnSlateCard.jsx': 'ownSlate',
    'web/app/imports/ui/components/workshop/WorkshopChrome.jsx': 'board',
    'web/app/imports/ui/components/SeeWholeSlate.jsx': 'whole',
    'web/app/imports/ui/components/infographics/LazyFactsPanel.jsx': 'facts',
    'web/app/imports/ui/components/NewerSlate.jsx': 'newer',
  }
  for (const [path, order] of Object.entries(items)) {
    const source = read(path)
    assert.match(source, /import \{ (CORNER_CARD, )?CornerDockItem, DOCK_ORDER \} from '[^']*CanvasCornerDock'/, path)
    assert.match(source, new RegExp(`<CornerDockItem order=\\{DOCK_ORDER\\.${order}\\}`), path)
    // An item's own box never places itself: its fixed place is only the fallback where no dock shows.
    for (const line of source.split('\n').filter((l) => /position: 'fixed'/.test(l)))
      assert.ok(/^(export )?const (DOCK_)?PLACE =|fallback=\{\{ position: 'fixed'/.test(line.trim()), `${path}: ${line.trim()}`)
    assert.doesNotMatch(source, /sx=\{\{ \.\.\.(DOCK_)?PLACE/, path)
  }
  // The recipe row is one dock item (its fixed place only the fallback); its two chips sit in it side by
  // side, never dock items or fixed panels of their own.
  assert.match(read('enterprise/client/recipes/CanvasRecipes.jsx'), /<CornerDockItem order=\{DOCK_ORDER\.recipes\} fallback=\{DOCK_PLACE\}>\s*<Box ref=\{dock\} data-recipes-dock=""/)
  for (const path of ['enterprise/client/recipes/MaintainedNotes.jsx', 'enterprise/client/recipes/SyncedWithRepo.jsx']) {
    assert.doesNotMatch(read(path), /CornerDockItem|position: 'fixed'/, path)
  }
  // The chips the camera's fit keeps clear of register their own boxes, inside the dock
  assert.match(read('enterprise/client/live/ListenButton.jsx'), /<CornerDockItem order=\{DOCK_ORDER\.live\} fallback=\{PLACE\}>\s*<Box ref=\{reserve\} sx=\{\{ display:/)
  // ListenButton's bar, badge, Carry on and button, and the line in its place when it broke: every return path is a dock item
  assert.equal((read('enterprise/client/live/ListeningBar.jsx').match(/<CornerDockItem /g) || []).length, 3)
  assert.equal((read('enterprise/client/live/ListenButton.jsx').match(/<CornerDockItem /g) || []).length, 3)
})

// Owner, 2026-12-24, on a Pros and cons board: "Give Pros a limit of 2." placed itself at the canvas's left 12, bottom 60 and lay
// under Listen to a call, and it stayed there for good. The boxes themselves are measured in corner-stack.spec.mjs.
test('a board\'s status is in the stack, over the chips that stay; never empty, never there for good', async () => {
  const { BOARD_STATUS_PLACE } = await import('../web/app/imports/api/common/corner-dock.mjs')
  assert.ok(DOCK_ORDER.board > Math.max(...Object.entries(DOCK_ORDER).filter(([name]) => !['board', 'newer'].includes(name)).map(([, at]) => at)), 'it comes and goes: nothing under it moves')
  const chrome = read('web/app/imports/ui/components/workshop/WorkshopChrome.jsx')
  const status = chrome.split('export function WorkshopStatus')[1].split('export function WorkshopOutcomes')[0]
  assert.doesNotMatch(status, /position: 'absolute'|bottom:|left:/, 'no place of its own')
  // where the stack is away it keeps the same place: 16px, 8px above Undo/Redo and a huddle's tiles
  assert.equal(BOARD_STATUS_PLACE.left, 16)
  assert.equal(BOARD_STATUS_PLACE.bottom, 'max(67px, calc(var(--sb-undo-redo-rise, 0px) + 8px), calc(var(--sb-huddle-top, 0px) - var(--sb-canvas-bottom, 0px) + 8px))')
  assert.match(read('web/app/imports/ui/pages/Canvas.jsx'), /<WorkshopStatus board=[^\n]* dock=\{!\(narrow && conversationVisible\)\} /)
  // with the conversation open a proposal is said there: the strip is not drawn with nothing in it
  assert.match(status, /const previewing = board\.previewing && !conversationOpen\n\s*if \(!failure && !canJoin && !viewOnly && !saidSaving && !error && !previewing && !notice\) return null/)
  assert.match(read('web/app/imports/ui/components/workshop/useWorkshopOnCanvas.js'), /if \(!notice\?\.rule\) return undefined\s*const timer = setTimeout\(/)
})

test('the canvas mounts one dock above Undo/Redo and who\'s here; the Pen and the agents\' pointers keep clear of it', () => {
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.equal((canvas.match(/<CanvasCornerDock /g) || []).length, 1)
  // hidden only while a narrow window shows the chat's sheet; minimised, the sheet is gone and the dock is back
  assert.match(canvas, /<CanvasCornerDock hidden=\{narrow && Boolean\(conversationVisible\)\} designs=\{designHere\(\) \? \(\) => designsOnScreen\(slate\.current\?\.v2\) : null\} \/>/)
  assert.match(canvas, /const conversationVisible = \(canShowConversation \|\| askAfterSignIn\) && nativeChatOpen && !minimised/)
  const dock = read('web/app/imports/ui/components/CanvasCornerDock.jsx')
  // just above the Undo/Redo + who's-here row (21px + 38px + 8px), above any board footer, 8px above
  // Undo/Redo's top however tall it is (a phone's column), and 8px above a huddle's row of call tiles while
  // one shows; under popovers (1300)
  // Restated (corner, 2026-12-24): on what lies under it, measured (--sb-dock-foot: 8px over Undo/Redo, who's here, or a
  // visitor's Made with mark); until measured, the old row
  assert.equal(DOCK_BOTTOM, 'max(var(--sb-dock-foot, calc(var(--sb-canvas-bottom, 0px) + var(--sb-board-footer, 0px) + 67px)), calc(var(--sb-canvas-bottom, 0px) + var(--sb-board-footer, 0px) + var(--sb-undo-redo-rise, 0px) + 8px), calc(var(--sb-huddle-top, 0px) + 8px))')
  assert.match(dock, /bottom: DOCK_BOTTOM,/)
  assert.match(dock, /export const CORNER_CARD = Object\.freeze\(\{ position: 'fixed', left: 16, bottom: DOCK_BOTTOM, zIndex: 1250 \}\)/)
  assert.match(dock, /zIndex: 1200/)
  assert.match(dock, /flexDirection: 'column-reverse'/)
  assert.match(dock, /data-canvas-chrome=""/)
  assert.match(dock, /setCornerReserve\(`\$\{dockReserve\(/)
  // a dock that grows or moves tells the camera's fit: the chips it carries moved (useFitClear refits while the view is the fitted one)
  assert.match(dock, /window\.dispatchEvent\(new Event\(DOCK_RESIZED\)\)\s*(\/\/.*\s*)*canvasReserve\.changed\(\)/)
  const ink = read('web/app/imports/ui/components/ink/ink.css')
  assert.match(ink, /top: calc\(\(100% - var\(--sb-corner-reserve, 0px\)\) \/ 2\);/)
  assert.match(ink, /max-height: calc\(100% - var\(--sb-corner-reserve, 0px\) - 24px\)/)
  const presence = read('web/app/imports/ui/components/AgentPresenceListener.jsx')
  // (the names of the tools live in one place, canvas-reserve.mjs; what they stand for is in screen-room.test.mjs)
  assert.match(presence, /export const CANVAS_CHROME = over\('chrome', 'undo'\)/)
  assert.match(presence, /bottom: Math\.max\(svg\.bottom - seen\.bottom, chromeFootInset\(chrome, svg\)\)/)
  assert.match(presence, /window\.addEventListener\(DOCK_RESIZED, redraw\)/)
  assert.match(read('web/app/imports/ui/components/presence/CornerPresence.jsx'), /data-corner-presence="" data-canvas-chrome=""/)
  // nothing in the corner uses the old in-between layers any more
  for (const path of ['enterprise/client/live/ListenButton.jsx', 'enterprise/client/live/ListeningBar.jsx'])
    assert.doesNotMatch(read(path).replace(/^const PLACE = .*$/m, ''), /zIndex: 12(10|50)/, path)
})

test('a huddle\'s row of call tiles (over the canvas\'s foot, above Undo/Redo) keeps its top for the dock, which stacks above it; agents\' pointers keep clear of it too', () => {
  assert.equal(HUDDLE_TOP_VAR, '--sb-huddle-top')
  const huddle = read('web/app/imports/ui/components/huddle/CollaborationHuddle.jsx')
  assert.match(huddle, /import \{ DOCK_MOVE, HUDDLE_TOP_VAR \} from '[^']*corner-dock\.mjs'/)
  // (what is kept, and when the dock is told, is run in scripts/hidden-notice.test.mjs: huddleTop)
  assert.match(huddle, /root\.style\.removeProperty\(HUDDLE_TOP_VAR\)/)
  // the tiles' row is the measured one, and it counts as canvas chrome for the agents' pointers
  assert.match(huddle, /ref=\{setTiles\}[\s\S]{0,240}aria-label="Huddle"\s+data-canvas-chrome=""/)
  // the dock measures itself again when it moves without resizing
  const dock = read('web/app/imports/ui/components/CanvasCornerDock.jsx')
  assert.match(dock, /window\.addEventListener\(DOCK_MOVE, place\)/)
  assert.match(dock, /window\.removeEventListener\(DOCK_MOVE, place\)/)
  assert.equal(DOCK_MOVE, 'sb-corner-dock-move')
  // the strip it then covers is still capped at half the canvas
  const canvas = { top: 64, bottom: 864, left: 0, right: 1200 }
  const tiles = { top: 864 - 158, bottom: 864 - 68, left: 0, right: 1200 }
  const dockAbove = { top: 864 - 158 - 8 - 37, bottom: 864 - 158 - 8, left: 16, right: 150 }
  assert.equal(chromeFootInset([tiles, dockAbove], canvas), 158 + 8 + 37 + 8)
})

test('on a phone Undo/Redo is a column (two 40px buttons): the dock rests above its top, not on the row\'s 67px line', () => {
  assert.equal(UNDO_RISE_VAR, '--sb-undo-redo-rise')
  const undo = read('web/app/imports/ui/components/UndoRedoControls.jsx')
  assert.match(undo, /import \{ CORNER_RAISED, DOCK_MOVE, UNDO_RISE_VAR \} from '[^']*corner-dock\.mjs'/)
  // measured from the foot of the canvas's area (around the engine's element, whose own foot a reader's canvas may put lower,
  // under a cookie notice: laid out in reader-cookie-room.test.mjs), so the canvas's own moves do not stale it
  assert.match(undo, /const foot = element\?\.parentElement\?\.getBoundingClientRect\?\.\(\)\.bottom/)
  assert.match(undo, /Math\.max\(0, Math\.round\(foot - box\.top\)\)/)
  assert.match(undo, /root\.style\.setProperty\(UNDO_RISE_VAR, `\$\{rise\}px`\)/)
  assert.match(undo, /root\.style\.removeProperty\(UNDO_RISE_VAR\)/)
  // and the dock measures itself again when it changes (it moves without resizing)
  assert.ok((undo.match(/window\.dispatchEvent\(new Event\(DOCK_MOVE\)\)/g) || []).length >= 2)
})

test('the dock is as wide as its widest item, never a fixed 380px column that squeezes the recipe row past its reserved box', () => {
  const dock = read('web/app/imports/ui/components/CanvasCornerDock.jsx')
  assert.doesNotMatch(dock, /^\s*width: /m)
  // never past the canvas's right (Ask Slatebox beside it), nor under a phone's zoom column (viewer follow-ups 2026-12-13)
  assert.match(dock, /maxWidth: DOCK_MAX_WIDTH,/)
  assert.equal(DOCK_MAX_WIDTH, `calc(100vw - 16px - var(${DOCK_RIGHT_VAR}, calc(var(--sb-canvas-right, 0px) + 16px)))`)
  // Restated (corner, 2026-12-24): an item is never past the dock, and no wider than its own limit (the board's 420px)
  assert.match(dock, /'& > \[data-corner-dock-item\]': \{ pointerEvents: 'auto', maxWidth: 'min\(var\(--sb-dock-item-max, 100%\), 100%\)' \}/)
})

// growth-1213 TEST walk A (2026-12-13): on a 390px phone the viewer card (calc(100vw - 32px) wide, from the dock's 16px
// left) ran under the top of the engine's zoom column (12px from the canvas's right, 42px wide, + / 100% / - / fit, 12px
// off the foot). The dock now keeps clear of the column whenever it reaches up beside the dock.
const phoneZoom = (innerWidth, innerHeight, canvasRight = 0) => ({ left: innerWidth - canvasRight - 12 - 42, right: innerWidth - canvasRight - 12, top: innerHeight - 12 - 152, bottom: innerHeight - 12 })
/** The right edge of a dock item asking for `want` px, as DOCK_MAX_WIDTH clamps it (the dock's left is 16px). */
const itemRight = ({ innerWidth, room, want }) => 16 + Math.min(want, innerWidth - 16 - room)
test('dockRightRoom: a phone\'s zoom column beside the dock is never under a dock item (390, 360 and 412 px)', () => {
  assert.equal(DOCK_RIGHT_VAR, '--sb-dock-right-room')
  for (const [innerWidth, innerHeight] of [[390, 844], [360, 740], [412, 915]]) {
    const zoom = phoneZoom(innerWidth, innerHeight)
    // the dock rests 8px above a phone's Undo/Redo column (about 102px tall), so its bottom is about 110px off the foot
    const dockBottom = innerHeight - 110
    assert.ok(zoom.top < dockBottom, 'the column reaches up beside the dock')
    const room = dockRightRoom({ innerWidth, zoom, dockBottom })
    // the viewer card and the save card ask for the whole width less 32px on a phone
    const right = itemRight({ innerWidth, room, want: innerWidth - 32 })
    assert.ok(right + 8 <= zoom.left, `${innerWidth}px: the card ends at ${right}, the column starts at ${zoom.left}`)
    // and still a usable card: no narrower than 280px on a 360px phone
    assert.ok(right - 16 >= 280, `${innerWidth}px: ${right - 16}px wide`)
  }
  // the old width (no room kept) ran under it: the walk's finding, restated
  const zoom = phoneZoom(390, 844)
  assert.ok(itemRight({ innerWidth: 390, room: 16, want: 358 }) > zoom.left)
})

test('dockRightRoom: without a zoom column beside the dock, the room is the canvas\'s right + 16px, as before', () => {
  assert.equal(dockRightRoom({ innerWidth: 390 }), 16)
  assert.equal(dockRightRoom({ innerWidth: 1440, canvasRight: 420 }), 436, 'Ask Slatebox open beside the canvas')
  // hidden (display none measures 0 wide) or none drawn yet
  assert.equal(dockRightRoom({ innerWidth: 390, zoom: { left: 0, right: 0, top: 0, bottom: 0 }, dockBottom: 734 }), 16)
  assert.equal(dockRightRoom({ innerWidth: 390, zoom: null, dockBottom: 734 }), 16)
  // a wide screen's pill (beside the add button, 21px off the foot, about 34px tall) sits below the dock's 67px line
  const pill = { left: 1440 - 76 - 200, right: 1440 - 76, top: 900 - 21 - 34, bottom: 900 - 21 }
  assert.equal(dockRightRoom({ innerWidth: 1440, zoom: pill, dockBottom: 900 - 67 }), 16)
  // a narrow canvas beside Ask Slatebox (the column at the canvas's own right edge): clear of it, past the panel
  const beside = phoneZoom(1000, 800, 480)
  assert.equal(dockRightRoom({ innerWidth: 1000, canvasRight: 480, zoom: beside, dockBottom: 690 }), 1000 - beside.left + 8)
  assert.equal(dockRightRoom({ innerWidth: 'x', zoom: beside, dockBottom: 690 }), 16)
})

test('the dock measures the zoom column as it places itself, and again once the engine has drawn it', () => {
  const dock = read('web/app/imports/ui/components/CanvasCornerDock.jsx')
  assert.match(dock, /const zoom = document\.querySelector\(OVER\.zoom\)\?\.getBoundingClientRect\(\) \|\| null/)
  // Restated (corner, 2026-12-24): measured once, after the dock has moved to its foot and left edge
  assert.match(dock, /\n\s*const room = dockRightRoom\(\{ innerWidth: window\.innerWidth, canvasRight, zoom, dockBottom: box\.bottom \}\)\n/)
  assert.match(dock, /if \(node\.style\.getPropertyValue\(DOCK_RIGHT_VAR\) !== `\$\{room\}px`\) node\.style\.setProperty\(DOCK_RIGHT_VAR, `\$\{room\}px`\)/)
  assert.match(dock, /const later = setTimeout\(place, 1500\)/)
  assert.match(dock, /node\.style\.removeProperty\(DOCK_RIGHT_VAR\)/)
  // the engine's phone column: 12px off the canvas's right, 40px buttons (the geometry the tests above use)
  const css = read('web/app/imports/ui/common/main.css')
  assert.match(css, /@media\(min-width:600px\)\{#slateCanvas \.slatebox-zoom-slider\{left:auto!important;right:76px!important;bottom:21px!important\}\}/, 'only a tablet up moves it')
})

// Edges A13 (2026-12-13, kept from fix/polish-edges-1213 when both branches fixed the same overlap; the dock's measured
// room above won over a fixed phone constant): the save card fills no more than the dock gives it, as a card and as the
// one-tap button, so the dock's clamp reaches it.
test('the guest save card and its pill never ask for more than the dock gives them', () => {
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  assert.match(nudge, /maxWidth: phone \? 'min\(100%, calc\(100vw - 32px\)\)' : 320, boxShadow: 3/)
  // the wide card; on a phone the compact card (SaveCardPhone, phone-save-card 2026-12-17) asks the same clamp
  assert.match(nudge, /width: 320, maxWidth: 'min\(100%, calc\(100vw - 32px\)\)'/)
  assert.match(nudge, /if \(phone\) \{\n\s*return <CornerDockItem order=\{DOCK_ORDER\.guestSave\} growth="guestSave"[^\n]*>\n\s*<SaveCardPhone /)
  const phoneCard = read('web/app/imports/ui/components/SaveCardPhone.jsx')
  assert.match(phoneCard, /width: 'calc\(100vw - 32px\)', maxWidth: 'min\(100%, calc\(100vw - 32px\)\)'/)
})

// posture 2026-12-11, fun P2-7: at 390 two growth cards covered most of the canvas. A phone shows one at a time.
// Restated (2026-12-24): every screen does. This test kept two at once on a wide one, against the owner's rule of 2026-12-17
// (one card or popup at the foot at a time): at 1440 Make one of your own stood on top of Keep weekly board.
// Restated (viewer-to-signup, 2026-12-13): the viewer card is a growth card too, last, so it waits for any other.
// Restated (2026-12-24): one popup at the bottom at a time on every screen, so a wide one shows one growth card too.
test('at most one growth card shows, on a phone and on a wide screen (guest save, then together, then teammate, then the viewer card)', async () => {
  const { GROWTH_CARDS, visibleCards } = await import('../web/app/imports/api/common/corner-dock.mjs')
  // Restated (activation P5, 2026-12-14): Make your own slate last of all, so it waits for any other card on a phone.
  // Restated (2026-12-28): a new account's question is one of them, before Bring a teammate (they stood on each other on TEST).
  assert.deepEqual(GROWTH_CARDS, ['guestSave', 'joinerKeep', 'together', 'foundUs', 'teammate', 'viewerCopy', 'ownSlate'])
  assert.deepEqual(visibleCards({ phone: true, cards: ['ownSlate', 'guestSave'] }), ['guestSave'], 'the save card first on a phone')
  assert.deepEqual(visibleCards({ phone: true, cards: ['ownSlate'] }), ['ownSlate'])
  assert.deepEqual(visibleCards({ phone: true, cards: ['viewerCopy', 'together'] }), ['together'], 'the viewer card waits on a phone')
  assert.deepEqual(visibleCards({ phone: true, cards: ['viewerCopy', 'live'] }), ['viewerCopy', 'live'])
  // the joiner's keep card (shared-link sign-up 2026-12-13) comes right after the save card, before the others
  assert.deepEqual(visibleCards({ phone: true, cards: ['viewerCopy', 'together', 'joinerKeep'] }), ['joinerKeep'])
  const all = ['teammate', 'live', 'guestSave', 'together', 'recipes']
  const phone = visibleCards({ phone: true, cards: all })
  assert.equal(phone.filter((card) => GROWTH_CARDS.includes(card)).length, 1)
  assert.deepEqual(phone, ['live', 'guestSave', 'recipes'], 'the guest save card first; Listen and recipes are not growth cards')
  assert.deepEqual(visibleCards({ phone: true, cards: ['teammate', 'together'] }), ['together'])
  assert.deepEqual(visibleCards({ phone: true, cards: ['teammate'] }), ['teammate'], 'the next one shows once the first goes')
  assert.deepEqual(visibleCards({ cards: all }), phone, 'a wide screen too')
  assert.deepEqual(visibleCards({ phone: false, cards: all }), phone, 'the same on a wide screen')
  assert.deepEqual(visibleCards({ phone: true }), [])
  assert.deepEqual(visibleCards(), [])
  const dock = readFileSync(new URL('../web/app/imports/ui/components/CanvasCornerDock.jsx', import.meta.url), 'utf8')
  assert.match(dock, /const queued = Boolean\(growth\) && !visibleCards\(\{ cards: up \}\)\.includes\(growth\)/)
  // and the foot of the screen's turn (bottom-popups.mjs): a Pro offer first
  // and never over a design being worked on, nor holding the turn from a dock nobody can see (a phone's open conversation),
  // and back from behind another popup only once the person's hands are off
  assert.match(dock, /const turn = useBottomTurn\('saveCard', Boolean\(growth\) && !queued && !covered && !unseen\)\n\s*[\s\S]*?const waiting = queued \|\| covered \|\| \(Boolean\(growth\) && !turn\) \|\| held/)
  for (const [file, kind] of [['GuestSaveNudge.jsx', 'guestSave'], ['TeammateNudge.jsx', 'teammate'], ['TogetherCardDock.jsx', 'together'], ['OwnSlateCard.jsx', 'ownSlate']]) {
    const source = readFileSync(new URL(`../web/app/imports/ui/components/${file}`, import.meta.url), 'utf8')
    assert.match(source, new RegExp(`<CornerDockItem order=\\{DOCK_ORDER\\.${kind}\\} growth="${kind}"`), `${file} is a growth card`)
  }
})

// The start card of an empty slate and the slate's call (the check of 2026-12-23: "Add a note" lay under the call at
// 390, 768 and 1024 px). The boxes are the ones measured there.
test('the start card makes room for the call: over it, under it between the tools, or not at all', () => {
  const b = (left, top, right, bottom) => ({ left, top, right, bottom })
  assert.equal(startRoom({ box: b(0, 64, 1440, 900) }), null, 'no call')
  // a phone, one person, their line, circle and buttons: the card stands over them
  const phone = { box: b(0, 64, 390, 788), call: [b(16, 432, 322, 486), b(11, 497, 101, 612), b(16, 624, 262, 678)], tools: [b(12, 686, 54, 776), b(62, 738, 220, 776), b(336, 621, 378, 776)], foot: 72 }
  assert.deepEqual(startRoom(phone), { top: 12, bottom: 788 - 432 + 12 })
  // the chat open beside it at 1024, and under it at 768
  assert.deepEqual(startRoom({ box: b(0, 64, 680, 768), call: [b(16, 413, 421, 463), b(16, 481, 425, 640), b(16, 651, 377, 701)] }), { top: 12, bottom: 367 })
  assert.deepEqual(startRoom({ box: b(0, 64, 768, 610), call: [b(16, 254, 421, 304), b(16, 322, 425, 480), b(16, 492, 377, 542)] }), { top: 12, bottom: 368 })
  // a phone with the chat open: no room over the call, but its button fits under it, between Undo and the zoom
  const open = { box: b(0, 64, 390, 399), call: [b(16, 97, 322, 151), b(11, 164, 200, 224), b(16, 235, 262, 289)], tools: [b(12, 297, 54, 387), b(336, 231, 378, 387)], foot: 72 }
  assert.deepEqual(startRoom(open), { top: 289 - 64 + 12, bottom: 12 })
  // somebody's pill stands there: hidden, rather than under the call
  assert.deepEqual(startRoom({ ...open, tools: [...open.tools, b(62, 349, 220, 387)] }), { hidden: true })
  // a wide window: the call ends left of the card, or under it, and the card stays in the middle
  assert.equal(startRoom({ box: b(0, 64, 1440, 900), call: [b(16, 618, 430, 770), b(16, 782, 377, 832)] }), null)
  assert.equal(startRoom({ box: b(0, 64, 1440, 900), call: [b(16, 618, 430, 770), b(16, 782, 784, 832)] }), null)
  // whatever the answer, the room it leaves never touches a part of the call under the card
  for (let width = 320; width <= 1440; width += 40) for (let foot = 200; foot <= 900; foot += 50) for (const people of [1, 3, 9]) {
    const box = b(0, 64, width, 64 + foot)
    const call = [b(16, box.bottom - 118, Math.min(width - 60, 377), box.bottom - 68), b(16, box.bottom - 250, Math.min(width - 60, 16 + people * 138), box.bottom - 130)]
    const room = startRoom({ box, call })
    if (!room || room.hidden) continue
    const [top, bottom] = [box.top + room.top, box.bottom - room.bottom]
    assert.ok(bottom - top >= 60, `${width} x ${foot}`)
    for (const one of call) if (one.right > width / 2 - 220) assert.ok(one.top >= bottom || one.bottom <= top, `${width} x ${foot}, ${people} people`)
  }
})

// Owner's corner, 2026-12-24: a visitor by link (no Undo/Redo) saw the board's line at 16 and "Made with Slatebox" at 12,
// 27px apart. The stack stands 8px over what lies under it, at that thing's left edge.
test('dockFoot: 8px over the highest box under the dock\'s width; beside it does not count; never under the floor', () => {
  const dock = { left: 12, right: 432, top: 700, bottom: 760 }
  const mark = { left: 12, right: 190, top: 848, bottom: 876 } // a visitor's mark at bottom 12 of a 888 canvas foot
  assert.equal(dockFoot({ dock, below: [mark], innerHeight: 900, floor: 8 }), 60)
  const undo = { left: 16, right: 98, top: 841, bottom: 879 }
  assert.equal(dockFoot({ dock, below: [undo, null], innerHeight: 900, floor: 8 }), 67, 'the old row, measured')
  assert.equal(dockFoot({ dock, below: [undo, mark], innerHeight: 900, floor: 8 }), 67, 'the highest of them')
  assert.equal(dockFoot({ dock, below: [{ left: 440, right: 600, top: 500, bottom: 540 }], innerHeight: 900, floor: 8 }), 8, 'beside, not under')
  assert.equal(dockFoot({ dock, below: [{ left: 12, right: 12, top: 500, bottom: 500 }], innerHeight: 900, floor: 8 }), 8, 'an empty box')
  assert.equal(dockFoot({ dock, below: [mark], innerHeight: 900, floor: 80 }), 80, 'the floor')
  assert.equal(dockFoot({ dock: { left: 0, right: 0, top: 0, bottom: 0 }, below: [mark], innerHeight: 900, floor: 8 }), 8, 'hidden: nothing to stand on')
})

test('dockLeft: Undo/Redo\'s left edge, else the mark\'s, else the dock\'s own default', () => {
  assert.equal(dockLeft({ undo: { left: 16, right: 98, top: 1, bottom: 39 }, mark: { left: 12, right: 190, top: 1, bottom: 29 } }), 16)
  assert.equal(dockLeft({ undo: null, mark: { left: 12, right: 190, top: 1, bottom: 29 } }), 12)
  assert.equal(dockLeft({ undo: { left: 0, right: 0, top: 0, bottom: 0 }, mark: null }), null)
  assert.equal(dockLeft(), null)
})

test('the dock measures what it stands on and its left edge; an item is never wider than what it paints', () => {
  const dock = read('web/app/imports/ui/components/CanvasCornerDock.jsx')
  assert.equal(DOCK_FOOT_VAR, '--sb-dock-foot')
  assert.equal(DOCK_LEFT_VAR, '--sb-dock-left')
  assert.match(dock, /dockLeft\(\{ undo: cornerBox\(OVER\.undo\), mark: cornerMark\(\) \}\)/)
  assert.match(dock, /const below = \[cornerBox\(OVER\.undo\), cornerBox\(OVER\.people\), cornerMark\(\)\]/)
  assert.match(dock, /dockFoot\(\{ dock: node\.getBoundingClientRect\(\), below, innerHeight: window\.innerHeight, floor \}\)/)
  // it moves first and measures afterwards; the reserve and the room are read where it now is
  const place = dock.split('const place = () => {')[1].split('window.dispatchEvent(new Event(DOCK_RESIZED))')[0]
  const order = ['setProperty(DOCK_LEFT_VAR', 'setProperty(DOCK_FOOT_VAR', 'const box = node.getBoundingClientRect()', 'setCornerReserve(', 'setProperty(DOCK_RIGHT_VAR'].map((mark) => place.indexOf(mark))
  assert.ok(order.every((at) => at > 0), JSON.stringify(order))
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'left and foot set before the dock is measured')
  assert.equal((place.match(/node\.getBoundingClientRect\(\)/g) || []).length, 2, 'once for its width (to know what lies under it), once where it stands')
  // only the mark in the bottom-left corner, never a course player's centred one; nothing hidden or not yet placed
  assert.match(dock, /return marks\.find\(\(box\) => box\.left < window\.innerWidth \/ 3 && box\.bottom > window\.innerHeight \* 2 \/ 3\) \|\| null/)
  assert.match(dock, /if \(!element \|\| getComputedStyle\(element\)\.visibility === 'hidden'\) return null/)
  // who's here tells it when it shows, goes or changes size (a second person arrives under a visitor's line)
  const presence = read('web/app/imports/ui/components/presence/CornerPresence.jsx')
  assert.match(presence, /const moved = \(\) => window\.dispatchEvent\(new Event\(DOCK_MOVE\)\)\s*moved\(\)\s*const watch = typeof ResizeObserver === 'function' \? new ResizeObserver\(moved\) : null\s*watch\?\.observe\(pill\)\s*return \(\) => \{ watch\?\.disconnect\(\); moved\(\) \}\s*\}, \[pill, model\.hidden, narrow && chatOpen, placed\]\)\s*if \(!shareId\) return null/)
  assert.match(dock, /left: \{ xs: `var\(\$\{DOCK_LEFT_VAR\}, 12px\)`, sm: `var\(\$\{DOCK_LEFT_VAR\}, 16px\)` \}/)
  assert.match(dock, /'& > \[data-corner-dock-item\]': \{ pointerEvents: 'auto', maxWidth: 'min\(var\(--sb-dock-item-max, 100%\), 100%\)' \}/)
  assert.match(dock, /maxWidth && \{ '--sb-dock-item-max': maxWidth \}/)
  // the board's strip is at most 420px, and so is its item (it was 604px beside a 420px strip, and took the canvas's presses)
  const chrome = read('web/app/imports/ui/components/workshop/WorkshopChrome.jsx')
  assert.match(chrome, /maxWidth: 'min\(420px, 100%\)'/)
  assert.match(chrome, /<CornerDockItem order=\{DOCK_ORDER\.board\} fallback=\{BOARD_STATUS_PLACE\} maxWidth="420px">/)
  // the mark tells the dock when it comes, goes or moves
  const mark = read('web/app/imports/ui/components/MadeWithSlatebox.jsx')
  assert.equal((mark.match(/window\.dispatchEvent\(new Event\(DOCK_MOVE\)\)/g) || []).length, 2)
})

test('the reserve the dock covers reaches those that rest above it on their own element, never on <html>', async () => {
  const { CORNER_RESERVE_VAR, cornerReserve, cornerReserveStyle, onCornerReserve, setCornerReserve } = await import('../web/app/imports/api/common/corner-dock.mjs')
  assert.equal(CORNER_RESERVE_VAR, '--sb-corner-reserve')
  let told = 0
  const stop = onCornerReserve(() => { told += 1 })
  setCornerReserve('91px'); setCornerReserve('91px')
  assert.equal(cornerReserve(), '91px')
  assert.equal(told, 1, 'told once per change')
  assert.deepEqual(cornerReserveStyle(cornerReserve()), { '--sb-corner-reserve': '91px' })
  setCornerReserve(null)
  assert.deepEqual(cornerReserveStyle(cornerReserve()), {}, 'no dock: the reader keeps its own fallback')
  stop(); setCornerReserve('12px'); setCornerReserve(null)
  assert.equal(told, 2)
  const dock = read('web/app/imports/ui/components/CanvasCornerDock.jsx')
  assert.doesNotMatch(dock, /root\.style\.(setProperty|removeProperty)/, 'the dock writes nothing on <html>')
  assert.match(dock, /node\.style\.setProperty\(DOCK_RIGHT_VAR/)
  // the three that read it carry it themselves: the Pen, a room's badge stack and its alert, the architecture bar
  assert.match(read('web/app/imports/ui/components/ink/InkTools.jsx'), /className=\{'sb-ink sb-ink--open'[^>]*style=\{reserve\}/)
  const room = read('web/app/imports/ui/components/rooms/RoomChrome.jsx')
  assert.equal(room.match(/style=\{reserve\} sx=\{\{ position: 'fixed', left: 16, bottom: badgeBottom\(presenting, bar\.height\)/g)?.length, 2)
  assert.match(read('web/app/imports/ui/components/ArchitectureViewerBar.jsx'), /data-arch-viewer-bar="" style=\{reserve\}/)
})
