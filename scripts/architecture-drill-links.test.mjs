// Living architecture's drill links open their slate on one click or tap, and the slate's recipe chips
// never cover the diagram (owner 2026-12-02, prod slate "Containers — Slatebox": clicking "Up: System
// context: Slatebox ›" selected the legend card's 7 notes and showed "These 7 notes update automatically";
// the "Synced with … / Save to repo now" panel covered "Database startup job").
//   drill-links.mjs  which press opens which slate (the "… ›" line of a note linking to a slate of this app)
//   fit-clear.mjs    the camera's fit, clear of what is docked over the canvas
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-drill-links.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { drillLineOf, drillLineSpan, drillTarget, isClick, onDrillLine, slatePathOf, wholeNoteIsLink } from '../web/app/imports/api/common/drill-links.mjs'
import { clearView, contentOf, overlaps, sameView, toScreen } from '../web/app/imports/api/common/fit-clear.mjs'

// The docked boxes on the canvas taken together: clear of this box is clear of every one of them. (The fit itself
// treats each panel on its own, fit-clear.mjs; this is only the strict check the tests below hold it to.)
function coverOf(reserved, size) {
  const live = reserved.map((r) => {
    const x = Math.max(0, r.x)
    const y = Math.max(0, r.y)
    return { x, y, width: Math.min(size.w, r.x + r.width) - x, height: Math.min(size.h, r.y + r.height) - y }
  }).filter((r) => r.width > 0 && r.height > 0)
  if (!live.length) return null
  const x = Math.min(...live.map((r) => r.x))
  const y = Math.min(...live.map((r) => r.y))
  return { x, y, width: Math.max(...live.map((r) => r.x + r.width)) - x, height: Math.max(...live.map((r) => r.y + r.height)) - y }
}
import { buildModel } from '../web/app/imports/api/common/architecture/model.mjs'
import { rulesSpec } from '../web/app/imports/api/common/architecture/rules.mjs'
import { specViews } from '../enterprise/recipes/github-architecture/views.mjs'
import { specFolders } from '../enterprise/recipes/github-architecture/folders.mjs'
import { syncedChip } from '../enterprise/client/recipes/recipesModel.mjs'

const ORIGIN = 'https://app.slatebox.com'
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

// The engine's own fit (PanZoom.fit): 50 units of room, centred, never past 100%.
function engineFitOf(content, size, padding = 50) {
  let w = content.width + 2 * padding
  let h = content.height + 2 * padding
  if (w / h > size.w / size.h) h = w / (size.w / size.h)
  else w = h * (size.w / size.h)
  if (w < size.w) { w = size.w; h = size.h }
  return { x: content.x + content.width / 2 - w / 2, y: content.y + content.height / 2 - h / 2, width: w, height: h }
}

test('a link opens a slate here only when it is a slate of this app', () => {
  assert.equal(slatePathOf({ show: true, type: 'url', data: `${ORIGIN}/canvas/04a0a3993e` }, ORIGIN), '/canvas/04a0a3993e')
  assert.equal(slatePathOf(`${ORIGIN}/canvas/abc123?present=1#n`, ORIGIN), '/canvas/abc123?present=1#n')
  assert.equal(slatePathOf('/canvas/abc123/', ORIGIN), '/canvas/abc123', 'a path of this app')
  assert.equal(slatePathOf({ url: `${ORIGIN}/canvas/abc123` }, ORIGIN), '/canvas/abc123')
  assert.equal(slatePathOf(`https://test.slatebox.com/canvas/abc123`, ORIGIN), null, 'another site opens as the engine opens links')
  assert.equal(slatePathOf('https://github.com/acme/api/tree/main/src', ORIGIN), null)
  assert.equal(slatePathOf({ show: false, type: 'url', data: `${ORIGIN}/canvas/abc123` }, ORIGIN), null, 'a link turned off')
  assert.equal(slatePathOf({ show: true, type: 'externalSlate', data: 'abc123' }, ORIGIN), null)
  assert.equal(slatePathOf(`${ORIGIN}/canvas/new`, ORIGIN), null)
  assert.equal(slatePathOf(`${ORIGIN}/projects/p1`, ORIGIN), null)
  assert.equal(slatePathOf('javascript:alert(1)', ORIGIN), null)
  assert.equal(slatePathOf(null, ORIGIN), null)
})

test('the drill line: the last line when it ends in ›; a one-line note is all link', () => {
  assert.equal(drillLineOf('Up: System context: Slatebox ›'), 'Up: System context: Slatebox ›')
  assert.equal(wholeNoteIsLink('Up: System context: Slatebox ›'), true)
  assert.equal(drillLineOf('App server\n[Meteor on Node]\n10 components ›'), '10 components ›')
  assert.equal(wholeNoteIsLink('App server\n[Meteor on Node]\n10 components ›'), false)
  assert.equal(drillLineOf('MongoDB\n[mongo]\nCollections ›\n'), 'Collections ›')
  assert.equal(drillLineOf('Containers: Slatebox'), null, 'the card\'s title is no link')
  assert.equal(wholeNoteIsLink('As of Slatebox/slatebox @ 2e062d9'), false)
  // drawn lines (one per wrapped line) back to the drill line
  assert.equal(drillLineSpan(['App server', '[Meteor on Node]', '10 components ›'], '10 components ›'), 1)
  assert.equal(drillLineSpan(['Outside services', '5 on System context', '›'], '5 on System context ›'), 2)
  assert.equal(drillLineSpan(['Outside services', '5 on System', 'context ›'], '5 on System context ›'), 2)
  assert.equal(drillLineSpan(['Outside services', 'Something else'], '5 on System context ›'), 0)
  assert.equal(drillLineSpan(['Outside', '5 on Sys… ›'], '5 on System context ›'), 1, 'cut short: the last line still is the link')
  assert.equal(onDrillLine({ x: 105, y: 52 }, [{ left: 60, top: 40, right: 140, bottom: 50 }], 6), true)
  assert.equal(onDrillLine({ x: 105, y: 20 }, [{ left: 60, top: 40, right: 140, bottom: 50 }], 6), false)
  assert.equal(isClick({ x: 10, y: 10 }, { x: 13, y: 14 }), true)
  assert.equal(isClick({ x: 10, y: 10 }, { x: 30, y: 10 }), false, 'a drag or a pan')
})

// A stand-in for the canvas: notes as the engine draws them (a group with data-node-id, one tspan a line).
function fakeCanvas(notes) {
  const el = (props) => ({ closest: () => null, ...props })
  const groups = new Map()
  for (const n of notes) {
    const rows = (n.drawn || []).map((t, k) => el({ textContent: t, getBoundingClientRect: () => ({ left: 20, right: 180, top: 100 + k * 20, bottom: 116 + k * 20 }) }))
    const group = el({ getAttribute: () => n.id, querySelectorAll: () => rows })
    groups.set(n.id, { group, rows })
  }
  const inside = (id) => {
    const { group } = groups.get(id)
    return el({ closest: (sel) => (sel === '[data-node-id]' ? group : null) })
  }
  const badge = (id) => {
    const { group } = groups.get(id)
    return el({ closest: (sel) => (sel === '[data-node-id]' ? group : sel === '.node-link-badge' ? {} : null) })
  }
  const v2 = { getNode: (id) => { const n = notes.find((x) => x.id === id); return n && { options: n.options, editor: n.editor } } }
  return { v2, inside, badge }
}

test('which press opens the slate: the Up row anywhere, a part only on its "… ›" line, the badge; nothing else', () => {
  const link = { show: true, type: 'url', data: `${ORIGIN}/canvas/ctx123` }
  const { v2, inside, badge } = fakeCanvas([
    { id: 'up', options: { text: 'Up: System context: Slatebox ›', link }, drawn: ['Up: System context:', 'Slatebox ›'] },
    { id: 'app', options: { text: 'App server\n[Meteor on Node]\n10 components ›', link }, drawn: ['App server', '[Meteor on Node]', '10 components ›'] },
    { id: 'title', options: { text: 'Containers: Slatebox' }, drawn: ['Containers: Slatebox'] },
    { id: 'gh', options: { text: 'Billing\nModules ›', link: 'https://github.com/acme/api/tree/main/src' }, drawn: ['Billing', 'Modules ›'] },
    { id: 'mine', options: { text: 'Plan\nnext steps', link }, drawn: ['Plan', 'next steps'] },
    { id: 'typing', options: { text: 'Up: Containers ›', link }, editor: { isInlineEditing: () => true }, drawn: ['Up: Containers ›'] },
  ])
  const at = { origin: ORIGIN }
  assert.equal(drillTarget(v2, inside('up'), { x: 5, y: 5 }, at), '/canvas/ctx123', 'the legend card\'s Up row: anywhere on it')
  // the part: its last line (y 140..156) opens; its name (y 100..116) is the note, as before
  assert.equal(drillTarget(v2, inside('app'), { x: 100, y: 148 }, at), '/canvas/ctx123')
  assert.equal(drillTarget(v2, inside('app'), { x: 100, y: 108 }, at), null, 'the rest of the box selects')
  assert.equal(drillTarget(v2, inside('app'), { x: 100, y: 128 }, { ...at, touch: true }), '/canvas/ctx123', 'a finger has more room')
  assert.equal(drillTarget(v2, badge('mine'), { x: 0, y: 0 }, at), '/canvas/ctx123', 'the ↗ badge of a slate link opens it here')
  assert.equal(drillTarget(v2, inside('mine'), { x: 100, y: 120 }, at), null, 'a note without "›" is a note')
  assert.equal(drillTarget(v2, inside('title'), { x: 100, y: 108 }, at), null)
  assert.equal(drillTarget(v2, inside('gh'), { x: 100, y: 128 }, at), null, 'GitHub links open as the engine opens them')
  assert.equal(drillTarget(v2, inside('typing'), { x: 100, y: 108 }, at), null, 'never while the words are being typed')
  assert.equal(drillTarget(v2, { closest: () => null }, { x: 0, y: 0 }, at), null, 'empty canvas')
  // viewing only: anywhere on a note linking to a slate opens it here (the engine opened a new tab)
  const view = { ...at, readOnly: true }
  assert.equal(drillTarget(v2, inside('app'), { x: 100, y: 108 }, view), '/canvas/ctx123')
  assert.equal(drillTarget(v2, inside('mine'), { x: 100, y: 120 }, view), '/canvas/ctx123')
  assert.equal(drillTarget(v2, inside('gh'), { x: 100, y: 128 }, view), null)
  assert.equal(drillTarget(v2, inside('title'), { x: 100, y: 108 }, view), null)
  // on a phone the rest of the note is the engine's (it follows the link through the host's sheet: one more
  // tap); the drill line, the Up row and the badge still open on one tap
  const phone = { ...view, sheet: true, touch: true }
  assert.equal(drillTarget(v2, inside('mine'), { x: 100, y: 120 }, phone), null)
  assert.equal(drillTarget(v2, inside('app'), { x: 100, y: 108 }, phone), null)
  assert.equal(drillTarget(v2, inside('app'), { x: 100, y: 148 }, phone), '/canvas/ctx123')
  assert.equal(drillTarget(v2, inside('up'), { x: 5, y: 5 }, phone), '/canvas/ctx123')
  assert.equal(drillTarget(v2, badge('mine'), { x: 0, y: 0 }, phone), '/canvas/ctx123')
})

test('every slate link Living architecture draws is a drill line: crumbs are one line, boxes end in "… ›"', () => {
  const snap = JSON.parse(readFileSync(new URL('./fixtures/architecture/slatebox-main.facts.json', import.meta.url)))
  const model = buildModel({ repo: snap.repo, sha: snap.sha, facts: snap.facts, context: snap.context })
  const spec = rulesSpec(model, { context: snap.context })
  const views = specViews(spec, { ref: 'main', folders: specFolders(spec), collections: model.evidence.meteor.collections })
  let crumbs = 0
  let boxes = 0
  for (const v of views) {
    for (const n of v.graph?.nodes || []) {
      if (!n.link?.slate) continue
      boxes += 1
      assert.ok(drillLineOf(n.text), `${v.name}: ${JSON.stringify(n.text)} drills`)
    }
    for (const n of [...(v.notes || []), ...(v.legend || []), ...(v.graph?.notes || [])]) {
      if (!n?.link?.slate) continue
      crumbs += 1
      assert.ok(wholeNoteIsLink(n.text), `${v.name}: ${JSON.stringify(n.text)} is one line of link`)
    }
  }
  assert.ok(boxes > 3, `boxes that drill: ${boxes}`)
  assert.ok(crumbs > 3, `crumbs: ${crumbs}`)
})

test('the fit clear of the docked chips: moved only when they cover the diagram, the whole diagram shown, never past 100%', () => {
  const size = { w: 1440, h: 780 }
  // the prod slate: a diagram filling the canvas, the chips at the bottom left
  const content = { x: 10000, y: 10000, width: 2200, height: 1100 }
  const engineFit = engineFitOf(content, size)
  const chips = [{ x: 16, y: 520, width: 330, height: 40 }, { x: 16, y: 570, width: 120, height: 34 }]
  assert.ok(overlaps(toScreen(content, engineFit, size), coverOf(chips, size)), 'the engine\'s fit puts the diagram under them')
  const next = clearView({ content, view: engineFit, size, reserved: chips })
  assert.ok(next, 'fitted again')
  const shown = toScreen(content, next, size)
  assert.ok(!overlaps(shown, coverOf(chips, size)), 'clear of them')
  assert.ok(shown.x >= 0 && shown.y >= 0 && shown.x + shown.width <= size.w + 0.5 && shown.y + shown.height <= size.h + 0.5, 'the whole diagram in view')
  assert.ok(size.w / next.width <= 1, 'never past 100%')
  // already clear: the engine's fit stays
  assert.equal(clearView({ content: { x: 10600, y: 10000, width: 300, height: 200 }, view: { x: 10000, y: 10000, width: 1440, height: 780 }, size, reserved: chips }), null)
  // nothing docked, or docked off the canvas
  assert.equal(clearView({ content, view: engineFit, size, reserved: [] }), null)
  assert.equal(clearView({ content, view: engineFit, size, reserved: [{ x: -400, y: 0, width: 300, height: 40 }] }), null)
  // a phone: 390 wide, the chip at the bottom left; the diagram goes above it
  const phone = { w: 390, h: 700 }
  const pill = [{ x: 16, y: 470, width: 220, height: 34 }]
  const tall = { x: 10000, y: 10000, width: 2200, height: 2600 }
  const phoneFit = engineFitOf(tall, phone)
  assert.ok(overlaps(toScreen(tall, phoneFit, phone), coverOf(pill, phone)))
  const onPhone = clearView({ content: tall, view: phoneFit, size: phone, reserved: pill })
  const drawn = toScreen(tall, onPhone, phone)
  assert.ok(!overlaps(drawn, coverOf(pill, phone)))
  assert.ok(drawn.y >= 0 && drawn.y + drawn.height <= pill[0].y, 'above the chip')
  assert.ok(sameView({ x: 1, y: 2, width: 3, height: 4 }, { x: 1.2, y: 2, width: 3, height: 4 }))
  assert.equal(sameView({ x: 1, y: 2, width: 3, height: 4 }, { x: 9, y: 2, width: 3, height: 4 }), false)
  assert.deepEqual(contentOf([{ options: { x: 10, y: 20, width: 100, height: 50 } }, { options: { x: 200, y: 0, width: 10, height: 10 } }]), { x: 10, y: 0, width: 200, height: 70 })
})

test('the sync chip: short, the file and the commit; its details keep the full line', () => {
  assert.equal(syncedChip([{ repo: 'Slatebox/slatebox', path: 'docs/architecture/c4/containers/slatebox.mmd', commit: 'cd2fe5f0123' }]), 'Synced: slatebox.mmd @ cd2fe5f')
  assert.equal(syncedChip([{ repo: 'a/b', path: 'x.mmd' }, { repo: 'a/b', path: 'y.mmd' }]), 'Synced with 2 files')
  assert.equal(syncedChip([]), '')
  const synced = read('enterprise/client/recipes/SyncedWithRepo.jsx')
  assert.doesNotMatch(synced, /position: 'fixed'/, 'in the recipe row, not a panel of its own over the canvas')
  assert.match(synced, /aria-expanded=\{open\} aria-controls="synced-with-repo-panel"/)
  assert.match(synced, />Save to repo now</)
  const row = read('enterprise/client/recipes/CanvasRecipes.jsx')
  assert.match(row, /const dock = useCanvasReserve\(\)/)
  assert.match(row, /<Box ref=\{dock\} data-recipes-dock=""/)
  assert.match(row, /<SyncedWithRepo slate=\{props\.slate\} canEdit=\{props\.canEdit\} \/>\s*<MaintainedNotes slate=\{props\.slate\} \/>/)
  assert.doesNotMatch(read('enterprise/client/recipes/MaintainedNotes.jsx'), /position: 'fixed'/)
  // Listen to a call's box registers too; where it sits is the corner dock's (CanvasCornerDock), PLACE only its fallback
  assert.match(read('enterprise/client/live/ListenButton.jsx'), /<CornerDockItem order=\{DOCK_ORDER\.live\} fallback=\{PLACE\}>\s*<Box ref=\{reserve\} sx=\{\{ display:/)
})

test('the canvas takes drill presses before the engine, and every fit goes clear of the docked chips', () => {
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  // the drill press opens its slate the canvas's one way (openSlateRef: the trail steps in), the router otherwise
  // (on a phone, `phone`: the rest of a linked note goes to the engine and the host's sheet)
  assert.match(canvas, /useDrillLinks\(boardLoaded && !creativeKind && !asEmbed \? slate\.current : null, containerId, openDrillPath, phone\)/)
  assert.match(canvas, /const phone = useMediaQuery\('\(max-width:599\.95px\)'\)/)
  assert.match(canvas, /const openDrillPath = React\.useCallback\(\(path\) => \{[\s\S]{0,200}openSlateRef\.current\(shareId\)\s+else history\(path\)/)
  assert.match(canvas, /useFitClear\(boardLoaded && !creativeKind && !asEmbed \? slate\.current\?\.v2 : null, canvasRef\.current\)/)
  const hook = read('web/app/imports/ui/common/useDrillLinks.js')
  assert.match(hook, /\['pointerdown', onDown\]/)
  assert.match(hook, /readOnly: Boolean\(v2\.isReadOnly\?\.\(\)\), sheet \}/)
  assert.match(hook, /addEventListener\(name, handler, \{ capture: true, passive: false \}\)/)
  assert.match(hook, /event\.stopPropagation\(\)/)
  const fit = read('web/app/imports/ui/common/useFitClear.js')
  assert.match(fit, /v2\.fitToContent = fitClearOfPanels/)
  assert.match(fit, /if \(own\) v2\.fitToContent = own\s+else delete v2\.fitToContent/, 'put back as it was')
})
