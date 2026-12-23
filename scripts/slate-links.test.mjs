// Nested-slate navigation (2026-12-02): which note links open another slate in place, the slates a
// slate links to in note order, the session's trail, and the server's walk up `options.up` (cycles,
// the depth cap, and never naming a slate the viewer cannot open).
// Run: node --test scripts/slate-links.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CLOUD_ORIGINS, SHEET_SETTLE_MS, TRAIL_DEPTH, childLinksOf, linkOrigins, linkText, mergeTrail, slateLinkOf, stepTrail, trailFocusAllows, trailKey, trailLabel, trailName } from '../web/app/imports/api/common/slate-links.mjs'
import { linkedSlates, parentAllowed, walkTrail } from '../web/app/server/common/slate-trail.mjs'

const CLOUD = linkOrigins('https://app.slatebox.com')
const SELF = linkOrigins('https://slates.acme.example:8443')

test('linkOrigins: Cloud takes both Cloud origins, a self-hosted install only its own', () => {
  assert.deepEqual(CLOUD, [...CLOUD_ORIGINS])
  assert.deepEqual(linkOrigins('https://test.slatebox.com/canvas/x'), [...CLOUD_ORIGINS])
  assert.deepEqual(SELF, ['https://slates.acme.example:8443'])
  assert.deepEqual(linkOrigins(null), [])
  assert.deepEqual(linkOrigins('not a url'), [])
})

test('slateLinkOf: a note link to a slate of this install, or the engine\'s externalSlate', () => {
  const url = (data) => ({ show: true, type: 'url', data })
  assert.deepEqual(slateLinkOf(url('https://app.slatebox.com/canvas/04a0a3993e'), CLOUD), { shareId: '04a0a3993e' })
  // Cloud: a link drawn on test opens on prod as well (and the other way)
  assert.deepEqual(slateLinkOf(url('https://test.slatebox.com/canvas/abc123'), CLOUD), { shareId: 'abc123' })
  assert.deepEqual(slateLinkOf(url('https://app.slatebox.com/canvas/abc123/?x=1#n'), CLOUD), { shareId: 'abc123' })
  assert.deepEqual(slateLinkOf(url('/canvas/abc123'), CLOUD), { shareId: 'abc123' })
  assert.deepEqual(slateLinkOf('https://app.slatebox.com/canvas/abc123', CLOUD), { shareId: 'abc123' })
  // self-host: its own origin only; Cloud addresses are another site there
  assert.deepEqual(slateLinkOf(url('https://slates.acme.example:8443/canvas/abc123'), SELF), { shareId: 'abc123' })
  assert.equal(slateLinkOf(url('https://app.slatebox.com/canvas/abc123'), SELF), null)
  // foreign hosts, look-alikes, other paths, links turned off
  assert.equal(slateLinkOf(url('https://evil.example/canvas/abc123'), CLOUD), null)
  assert.equal(slateLinkOf(url('https://app.slatebox.com.evil.example/canvas/abc123'), CLOUD), null)
  assert.equal(slateLinkOf(url('http://app.slatebox.com/canvas/abc123'), CLOUD), null)
  assert.equal(slateLinkOf(url('https://app.slatebox.com/canvas/new'), CLOUD), null)
  assert.equal(slateLinkOf(url('https://app.slatebox.com/canvas/abc123/edit'), CLOUD), null)
  assert.equal(slateLinkOf(url('https://app.slatebox.com/p/abc123'), CLOUD), null, '/p/ is a project link, not a slate')
  assert.equal(slateLinkOf(url('https://github.com/Slatebox/slatebox'), CLOUD), null)
  assert.equal(slateLinkOf({ show: false, type: 'url', data: 'https://app.slatebox.com/canvas/abc123' }, CLOUD), null)
  assert.equal(slateLinkOf(url('javascript:alert(1)'), CLOUD), null)
  assert.equal(slateLinkOf(null, CLOUD), null)
  // the engine's own slate link
  assert.deepEqual(slateLinkOf({ show: true, type: 'externalSlate', data: 'abc123' }, CLOUD), { shareId: 'abc123' })
  assert.equal(slateLinkOf({ show: true, type: 'externalSlate', data: '../x' }, CLOUD), null)
  assert.equal(slateLinkOf({ show: true, type: 'currentSlate', data: 'abc123' }, CLOUD), null)
})

test('childLinksOf: one entry per slate, top to bottom then left to right, parents left out', () => {
  const note = (id, x, y, text, data) => ({ options: { id, xPos: x, yPos: y, text, link: data && { show: true, type: 'url', data } } })
  const nodes = [
    note('c', 400, 300, 'MongoDB\n[mongo]\nCollections ›', 'https://app.slatebox.com/canvas/data000001'),
    note('a', 495, 100, 'App server\n10 components ›', 'https://app.slatebox.com/canvas/app0000001'),
    note('b', 100, 100, 'Browser app\n9 components ›', 'https://app.slatebox.com/canvas/web0000001'),
    note('up', -400, 0, 'Up: System context: Slatebox ›', 'https://app.slatebox.com/canvas/ctx0000001'),
    note('gh', 0, 500, 'Outside agent server', 'https://github.com/Slatebox/slatebox'),
    note('again', 900, 600, 'App server again ›', 'https://app.slatebox.com/canvas/app0000001'),
    note('plain', 0, 0, 'No link'),
  ]
  const got = childLinksOf(nodes, CLOUD, { exclude: ['ctx0000001'] })
  assert.deepEqual(got.map((l) => l.noteId), ['b', 'a', 'c'])
  assert.deepEqual(got.map((l) => l.text), ['Browser app', 'App server', 'MongoDB'])
  assert.equal(childLinksOf(nodes, CLOUD).length, 4, 'without exclude the Up: row counts')
  assert.equal(linkText('Up: Containers: Slatebox ›'), 'Containers: Slatebox')
})

test('stepTrail and mergeTrail: in, up (lighting the note you came through), fresh, and the up chain', () => {
  let t = stepTrail([], 'slt1')
  assert.deepEqual(t, { stack: [{ shareId: 'slt1' }], pulse: null, dir: 'fresh' })
  t = stepTrail(t.stack, 'slt2', { fromLinks: [{ shareId: 'slt2', noteId: 'n-slatebox' }] })
  assert.equal(t.dir, 'in')
  t = stepTrail(t.stack, 'slt3', { fromLinks: [{ shareId: 'slt3', noteId: 'n-app' }] })
  assert.deepEqual(t.stack.map((e) => e.shareId), ['slt1', 'slt2', 'slt3'])
  const up = stepTrail(t.stack, 'slt2')
  assert.deepEqual(up, { stack: t.stack.slice(0, 2), pulse: 'n-app', dir: 'up' })
  assert.equal(stepTrail(up.stack, 'slt1').pulse, 'n-slatebox')
  // a slate the last one does not link to starts over (the server's up chain fills it in)
  assert.equal(stepTrail(t.stack, 'X', { fromLinks: [] }).dir, 'fresh')
  // a reload of the same slate keeps the trail
  assert.equal(stepTrail(t.stack, 'slt3').dir, 'same')
  // the depth is capped
  let deep = { stack: [{ shareId: 's0' }] }
  for (let i = 1; i < 12; i++) deep = stepTrail(deep.stack, `s${i}`, { fromLinks: [{ shareId: `s${i}`, noteId: `n${i}` }] })
  assert.equal(deep.stack.length, TRAIL_DEPTH + 1)

  const chain = [{ shareId: 'slt1', name: 'Slatebox', level: 'System context' }, { shareId: 'slt2', name: 'Containers — Slatebox', level: 'Containers' }, { shareId: 'slt3', name: 'App server', level: 'Components' }]
  // the session's trail when it reaches this slate, names from the server
  assert.deepEqual(mergeTrail(t.stack, chain, 'slt3').map((e) => [e.shareId, e.name, e.fromNote ?? null]), [['slt1', 'Slatebox', null], ['slt2', 'Containers — Slatebox', 'n-slatebox'], ['slt3', 'App server', 'n-app']])
  // a cold open: the up chain
  assert.deepEqual(mergeTrail([{ shareId: 'slt3' }], chain, 'slt3').map((e) => e.shareId), ['slt1', 'slt2', 'slt3'])
  assert.deepEqual(mergeTrail([], [], 'slt3'), [{ shareId: 'slt3' }])
  assert.equal(trailLabel({ name: 'Slatebox', level: 'Containers' }), 'Containers · Slatebox')
  assert.equal(trailLabel({ name: 'Containers — Slatebox', level: 'Containers' }), 'Containers — Slatebox')
})

test('SHEET_SETTLE_MS: longer than the tap\'s own mouse events, short enough that nobody notices', () => {
  assert.ok(SHEET_SETTLE_MS >= 100 && SHEET_SETTLE_MS <= 600)
})

test('trailKey: Enter opens, Alt+↑ goes up, nothing else', () => {
  assert.equal(trailKey({ key: 'Enter' }), 'open')
  assert.equal(trailKey({ key: 'Enter', metaKey: true }), 'open')
  assert.equal(trailKey({ key: 'Enter', shiftKey: true }), null)
  assert.equal(trailKey({ key: 'ArrowUp', altKey: true }), 'up')
  assert.equal(trailKey({ key: 'ArrowUp' }), null)
  assert.equal(trailKey({ key: 'Backspace' }), null)
  assert.equal(trailKey({ key: 'Enter', defaultPrevented: true }), null)
  // where the person edits, plain Enter types in the note (the engine's); Cmd/Ctrl+Enter opens
  assert.equal(trailKey({ key: 'Enter' }, { canEdit: true }), null)
  assert.equal(trailKey({ key: 'Enter', metaKey: true }, { canEdit: true }), 'open')
  assert.equal(trailKey({ key: 'Enter', ctrlKey: true }, { canEdit: true }), 'open')
  assert.equal(trailKey({ key: 'ArrowUp', altKey: true }, { canEdit: true }), 'up')
})

// A stand-in for an element: its tag, the selectors its ancestors match, its attributes.
const el = ({ tag = 'SPAN', within = [], attrs = [], editable = false } = {}) => ({
  tagName: tag, isContentEditable: editable,
  closest: (sel) => (sel.split(',').map((x) => x.trim()).some((x) => within.includes(x)) ? {} : null),
  hasAttribute: (a) => attrs.includes(a),
})
test('trailFocusAllows: the keys act from the canvas, the page and the trail, never from a field or a menu', () => {
  const inCanvas = el({ tag: 'g' })
  const canvas = { contains: (x) => x === inCanvas }
  const current = el({ within: ['[data-slate-trail]'], attrs: ['data-trail-current'] })
  const button = el({ tag: 'BUTTON', within: ['[data-slate-trail]'] })
  // the 2026-12-02 failure: after a step in, the focus sat in the trail and Alt+↑ did nothing
  assert.equal(trailFocusAllows('up', current, canvas), true)
  assert.equal(trailFocusAllows('open', current, canvas), true)
  // a trail button: Alt+↑ still goes up; Enter presses the button, never opens the selected note
  assert.equal(trailFocusAllows('up', button, canvas), true)
  assert.equal(trailFocusAllows('open', button, canvas), false)
  for (const what of ['up', 'open']) {
    assert.equal(trailFocusAllows(what, null, canvas), true)
    assert.equal(trailFocusAllows(what, el({ tag: 'BODY' }), canvas), true)
    assert.equal(trailFocusAllows(what, inCanvas, canvas), true)
    assert.equal(trailFocusAllows(what, el({ tag: 'DIV', editable: true }), canvas), false, 'a note\'s words')
    assert.equal(trailFocusAllows(what, el({ tag: 'INPUT' }), canvas), false)
    assert.equal(trailFocusAllows(what, el({ tag: 'TEXTAREA' }), canvas), false)
    assert.equal(trailFocusAllows(what, el({ tag: 'LI', within: ['[role="menu"]', '[data-slate-trail]'] }), canvas), false)
    assert.equal(trailFocusAllows(what, el({ tag: 'BUTTON', within: ['[role="dialog"]'] }), canvas), false)
    assert.equal(trailFocusAllows(what, el({ tag: 'g', within: ['.node-link-badge'] }), canvas), false)
    assert.equal(trailFocusAllows(what, el({ tag: 'BUTTON' }), canvas), false, 'elsewhere on the page')
  }
})

// trail.get: the walk up options.up, as the caller sees each slate
const world = (rows) => async (id) => rows[id] ?? null

test('walkTrail: top first, stops at a cycle, the depth cap, and the first slate the caller cannot open (never named)', async () => {
  const rows = {
    slt1: { readable: true, name: 'Slatebox', level: 'System context' },
    slt2: { readable: true, name: 'Containers — Slatebox', level: 'Containers', up: { shareId: 'slt1' } },
    slt3: { readable: true, name: 'App server', level: 'Components', up: { shareId: 'slt2' } },
  }
  assert.deepEqual((await walkTrail(world(rows), 'slt3')).map((e) => e.shareId), ['slt1', 'slt2', 'slt3'])
  // a cycle
  const loop = { aaaa: { readable: true, name: 'A', up: { shareId: 'bbbb' } }, bbbb: { readable: true, name: 'B', up: { shareId: 'aaaa' } } }
  assert.deepEqual((await walkTrail(world(loop), 'aaaa')).map((e) => e.shareId), ['bbbb', 'aaaa'])
  // the depth cap
  const long = {}
  for (let i = 0; i < 20; i++) long[`s${i}aaa`] = { readable: true, name: `s${i}`, up: i ? { shareId: `s${i - 1}aaa` } : null }
  assert.equal((await walkTrail(world(long), 's19aaa')).length, TRAIL_DEPTH + 1)
  // a parent the caller cannot open: the trail stops below it, nothing of it is returned
  const secret = { pub0: { readable: true, name: 'Public top' }, sec1: { readable: false, name: 'Secret plans', up: { shareId: 'pub0' } }, min2: { readable: true, name: 'Mine', up: { shareId: 'sec1' } } }
  const got = await walkTrail(world(secret), 'min2')
  assert.deepEqual(got.map((e) => e.shareId), ['min2'])
  assert.ok(!JSON.stringify(got).includes('Secret'))
  // a slate the caller cannot open itself: nothing
  assert.deepEqual(await walkTrail(world(secret), 'sec1'), [])
  assert.deepEqual(await walkTrail(world(secret), '../etc'), [])
})

test('linkedSlates: open, not shared with you (no name), in the trash, deleted', async () => {
  const rows = { open1: { readable: true, name: 'Open', level: 'Components' }, shut1: { readable: false, name: 'Secret' }, bin01: { trash: true } }
  const got = await linkedSlates(world(rows), ['open1', 'shut1', 'bin01', 'gone1', 'open1', 'bad id!'])
  assert.deepEqual(got, [
    { shareId: 'open1', state: 'open', name: 'Open', level: 'Components' },
    { shareId: 'shut1', state: 'none' },
    { shareId: 'bin01', state: 'trash' },
    { shareId: 'gone1', state: 'deleted' },
  ])
})

test('parentAllowed: another slate the caller can open, never a loop', async () => {
  const rows = { slt1: { readable: true }, slt2: { readable: true, up: { shareId: 'slt1' } }, slt3: { readable: true, up: { shareId: 'slt2' } }, shut: { readable: false } }
  assert.equal(await parentAllowed(world(rows), 'slt3', 'slt2'), true)
  assert.equal(await parentAllowed(world(rows), 'slt3', null), true)
  assert.equal(await parentAllowed(world(rows), 'slt1', 'slt3'), false, 'L3 is below L1')
  assert.equal(await parentAllowed(world(rows), 'slt3', 'slt3'), false)
  assert.equal(await parentAllowed(world(rows), 'slt3', 'shut'), false)
  assert.equal(await parentAllowed(world(rows), 'slt3', 'nope0'), false)
})

test('the app: the server keeps up and level (a page\'s save never sets them), and the canvas follows slate links in place', () => {
  const kept = readFileSync(new URL('../web/app/imports/api/common/protected-options.mjs', import.meta.url), 'utf8')
  assert.match(kept, /'up', 'level'/)
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  for (const hook of ['onFollowLink', 'linkGlyph', 'linkLabel', 'linkHitRadius']) assert.ok(canvas.includes(`${hook}:`), hook)
  assert.match(canvas, /<SlateTrail /)
  const trail = readFileSync(new URL('../web/app/imports/ui/components/SlateTrail.jsx', import.meta.url), 'utf8')
  assert.ok(canvas.includes('trailFocusAllows(what, document.activeElement, canvasRef.current)'), 'the canvas asks trailFocusAllows')
  assert.ok(canvas.includes('trailFocused.current === arrival'), 'the focus moves once per arrival')
  assert.ok(canvas.includes("if (active?.closest?.('[data-slate-trail]')) active.blur?.()"), 'arriving, the canvas keeps the keyboard')
  assert.ok(!canvas.includes("querySelector('[data-trail-current]')?.focus"), 'the focus is never parked in the trail')
  assert.ok(trail.includes('data-trail-for={current.shareId}'), 'the trail names the slate it is for')
  // Alt+↑ while the trail is still the slate left: swallowed (the engine's arrows ignore Alt and would nudge a
  // selected note), never a step
  assert.match(canvas, /if \(t\.length < 2\) return\s+event\.preventDefault\(\)\s+event\.stopPropagation\(\)[\s\S]{0,260}!== \(slate\.current\?\.shareId \?\? id\)\) return\s+openSlateRef\.current\?\.\(t\[t\.length - 2\]\.shareId\)/)
  // the phone's sheet: the tap's own mouse events (on its backdrop, ~20 ms later) closed it at once
  assert.ok(canvas.includes('linkSheetAt.current = Date.now()') && canvas.includes('Date.now() - linkSheetAt.current >= SHEET_SETTLE_MS'), 'the sheet outlives the tap that opened it')
  for (const words of ['aria-label="Slate trail"', 'Not shared with you', 'This slate was deleted.', 'This slate is in the trash.', 'Linked slates (', 'Back to ', '(Alt+↑)', '>Open<']) assert.ok(trail.includes(words), words)
  assert.ok(!/\bAI\b/.test(trail), 'agent, not AI')
})

test("an untitled slate is named on the trail as its header names it, so a step into it is announced (drill-zoom.spec)", async () => {
  assert.equal(trailName({}), "Untitled slate")
  assert.equal(trailName({ name: "   " }), "Untitled slate")
  assert.equal(trailName(undefined), "Untitled slate")
  assert.equal(trailName({ name: " Payments " }), "Payments")
  assert.equal(trailName({ name: "x".repeat(200) }).length, 120)
  const rows = { topa: { readable: true, name: "" }, mida: { readable: true, name: "", up: { shareId: "topa" } } }
  const look = async (id) => rows[id] || null
  const chain = await walkTrail(look, "mida")
  assert.deepEqual(chain.map((e) => e.name), ["Untitled slate", "Untitled slate"])
  assert.notEqual(trailLabel(chain[0]), "Slate")
  // a linked slate keeps its raw name, so its note's words name it in "Linked slates"
  const links = await linkedSlates(look, ["topa"])
  assert.equal(links[0].name, "")
})
