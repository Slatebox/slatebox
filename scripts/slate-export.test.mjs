// Export (gap W1.3, 2026-11-30): a slate as a PDF (one fitted page, or tiled at true size, on Letter
// or A4), a PNG at 1x, 2x or 4x, or an SVG, and a presentation as a PDF with a 16:9 page per step.
// People download them from Export in the slate menu (slate/SlateExport.jsx, slate/slatePdf.js);
// agents get the same pages through the one action contract: exports.slate (export_slate,
// GET /api/v1/slates/{shareId}/export, slatebox.exports.slate in exec) and exports.presentation
// (export_presentation). The page sums are one module (api/common/export-layout.mjs), the PDF path is
// one module (api/common/export-pdf.mjs, the grid sheet's too). Every export is free on every plan and
// carries no footer and no mark (owner, 2026-11-30: no "made with" on downloads).
import 'slateboxjs/workshops/behaviour'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { readZip } from '../web/app/server/diagram-import/zip.mjs'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { beforeEach, test } from 'node:test'
import express from 'express'
import { mountHttp } from '../web/app/server/actions/http.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildContract } from '../web/app/server/actions/contract.mjs'
import { buildClientManifest, renderExecTool, TOOL_ONLY_TOOLSETS } from '../web/app/server/actions/client-render.mjs'
import { boundActions, checkBinding } from '../web/app/server/actions/exec-binding.mjs'
import { resolveRef } from '../web/app/server/actions/schema.mjs'
import { createIdempotencyStore } from '../web/app/server/actions/idempotency.mjs'
import { principalFromToken, principalFromVisitor } from '../web/app/server/actions/principal.mjs'
import { createApiTokenService } from '../web/app/server/api-token-core.mjs'
import { createExportFiles, exportCanRead, EXPORT_FILE_TTL_MS, exportParentActive, hashTicket, MAX_LIVE_FILES, mountExportFiles } from '../web/app/server/actions/export-files.mjs'
import { diagramFile, makeSlateFile, pagesOfFile, runExport } from '../web/app/server/actions/slate-export.mjs'
import { infographicDrawing } from '../web/app/server/actions/infographics/export.mjs'
import { slatePicture } from '../web/app/server/common/slate-picture.mjs'
import { makeDeckFile, playedDeckOf } from '../web/app/server/actions/presentations.mjs'
import { slateViewModel, viewParentActive } from '../web/app/server/mcp/slate-view.mjs'
import { drawnSlate } from '../web/app/server/actions/slate-view.mjs'
import { renderSvgToPng, SvgRenderError } from '../web/app/server/common/render-svg.mjs'
import { layoutOf, pictureBounds, slateSvg, withLines } from '../web/app/server/common/slate-export-svg.mjs'
import { layoutNote, wrapWords } from '../web/app/server/common/note-words.mjs'
import { slateLineLayout } from 'slateboxjs/lines'
import { createExportLane, isSmallExport, drawableScale, exportDeckFile, exportSlateFile, exportTurns, ExportError, MAX_FILE_BYTES, MAX_PICTURE_PIXELS, PDF_PIXEL_BUDGET, withinPixelBudget } from '../web/app/server/common/slate-export.mjs'
import { picturesToPdf } from '../web/app/imports/api/common/export-pdf.mjs'
import {
  DECK_PAGE, exportFileName, fitPage, MARGIN_PT, MAX_TILES, PAPERS, pageSize, slatePages, SMALLER_TILES_NOTE, tilePages,
} from '../web/app/imports/api/common/export-layout.mjs'
import { slidePage } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { buildDeck } from '../web/app/imports/api/common/library-decks/kit.mjs'
import { memoryDriverCollection, memoryMeteorCollection } from './action-test-stores.mjs'

const webApp = createRequire(new URL('../web/app/package.json', import.meta.url))
const { PDFDocument } = webApp('pdf-lib')
const sharp = webApp('sharp')
const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const close = (a, b, eps = 0.01) => Math.abs(a - b) <= eps

const note = (id, text, x, y, extra = {}) => ({
  options: { id, text, xPos: x, yPos: y, width: 200, height: 100, vectorPath: 'rectangle', ...extra },
  relationships: { associations: [] },
})
const slateRow = () => ({
  _id: 'slate-1', shareId: 'Plan1', userId: 'owner', revision: 3, lastSaved: Date.UTC(2026, 10, 30),
  options: { name: 'Launch plan', isPrivate: true, containerStyle: { backgroundColor: '#fdfcf8' } },
  nodes: [
    { ...note('a', 'Plan the <launch> & ship', 0, 0, { backgroundColor: '#e2f0d9', borderColor: '#38761d' }), relationships: { associations: [{ id: 'a->b', parentId: 'a', childId: 'b', label: 'then' }] } },
    note('b', 'Ship it', 400, 0, { vectorPath: 'ellipse' }),
    note('c', 'Tell people', 400, 300, { vectorPath: 'diamond' }),
    note('pic', 'Photo', 0, 300, { image: 'https://files.example/p.png' }),
  ],
})

// ─── The page sums ─────────────────────────────────────────────────────

test('one fitted page: the whole slate, as large as the half-inch margins allow, centered, turned to its shape', () => {
  const wide = { x: -40, y: -40, width: 2000, height: 500 }
  const page = fitPage(wide, { paper: 'letter' })
  assert.deepEqual(page.size, [792, 612], 'a wide slate turns the page to landscape')
  assert.ok(close(page.place.width, 792 - 2 * MARGIN_PT))
  assert.ok(close(page.place.x, MARGIN_PT) && close(page.place.y, (612 - page.place.height) / 2))
  assert.deepEqual(page.frame, wide)
  assert.deepEqual(fitPage({ x: 0, y: 0, width: 300, height: 900 }, { paper: 'a4' }).size, [...PAPERS.a4])
  assert.deepEqual(pageSize('a4', 'landscape'), [841.89, 595.28])
  assert.throws(() => fitPage(null), RangeError)
})

test('tiled: true size (96 canvas px to the inch) in reading order; the fewer pages wins; never more than 48', () => {
  const box = { x: 0, y: 0, width: 1500, height: 900 }
  const { pages, rows, cols, trueSize } = tilePages(box, { paper: 'letter' })
  assert.equal(trueSize, true)
  // Letter landscape holds 720 × 540 pt = 960 × 720 canvas px: 2 × 2 pages (portrait would be 3 × 1... and taller).
  assert.equal(pages.length, rows * cols)
  assert.ok(pages.every((p) => close(p.place.width / p.frame.width, 0.75)), 'a canvas px is three quarters of a point')
  assert.deepEqual(pages.map((p) => [p.row, p.col]), [...Array(rows)].flatMap((_, r) => [...Array(cols)].map((__, c) => [r, c])))
  assert.ok(pages.every((p, i) => i === 0 || p.frame.x !== pages[i - 1].frame.x || p.frame.y !== pages[i - 1].frame.y))
  // The tiles cover the slate.
  const last = pages.at(-1).frame
  assert.ok(last.x + last.width >= box.width && last.y + last.height >= box.height)
  const huge = tilePages({ x: 0, y: 0, width: 40000, height: 30000 }, { paper: 'a4' })
  assert.ok(huge.pages.length <= MAX_TILES && huge.trueSize === false, 'a vast slate is drawn smaller rather than on hundreds of pages')
  // Restated (review, 2026-11-30): slatePages says whether tiles are true size ({ pages, trueSize }).
  assert.equal(slatePages(box, { layout: 'fit' }).pages.length, 1)
  assert.equal(slatePages(box, { layout: 'tiled' }).pages.length, pages.length)
  assert.equal(slatePages(box, { layout: 'tiled' }).trueSize, true)
  assert.equal(slatePages({ x: 0, y: 0, width: 40000, height: 30000 }, { layout: 'tiled', paper: 'a4' }).trueSize, false)
})

// Restated (2026-12-01, owner: a slide is the presenter's settled frame): the page is no longer a box
// grown to 16:9 by its fill, but where the player's camera comes to rest (presentation-slides.test.mjs
// holds it to the live player itself).
test('a presentation page is 16:9 and frames where the presenter\'s camera comes to rest, or the whole slate', () => {
  const page = slidePage({ box: { x: 100, y: 100, width: 400, height: 100 }, camera: { fill: 0.8 } })
  assert.ok(close(page.frame.width / page.frame.height, DECK_PAGE[0] / DECK_PAGE[1]))
  // A wide box fills 80% of the stage's width; the camera keeps it between the caption room (64 px)
  // and the controls' (70 px), so its centre sits 3 px (of 1080) above the frame's.
  assert.ok(close(page.frame.width, 500) && close(page.frame.x + page.frame.width / 2, 300))
  assert.ok(close(page.frame.y + page.frame.height / 2, 150 + (3 * 500) / 1920))
  const whole = slidePage({ box: null, camera: { fill: 0.86 } }, { x: 0, y: 0, width: 900, height: 900 })
  assert.ok(close(whole.frame.height, (1080 * 900) / ((1080 - 64 - 70) * 0.86)))
  assert.equal(slidePage({ box: null, camera: { fill: 1 } }, null), null)
})

test('a file is named after the slate and its address', () => {
  assert.equal(exportFileName('Q1 plan: hiring!', 'Ab_1', 'pdf'), 'q1_plan_hiring_Ab_1.pdf')
  assert.equal(exportFileName('', 'x', 'png', '4x'), 'slate_4x_x.png')
  assert.equal(exportFileName('../../etc/passwd', 'a/b', 'svg'), 'etc_passwd_ab.svg')
})

// ─── The picture (agents) ──────────────────────────────────────────────

test('the SVG draws every note and line, words as paths, people\'s text never as markup, nothing added', () => {
  const picture = slateViewModel(slateRow())
  const svg = slateSvg(picture)
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="-40 -40 680 480" width="680" height="480"/)
  // Restated (2026-12-21): the canvas's rectangle has square corners, and its border is drawn inside its box.
  assert.match(svg, /<rect x="0" y="0" width="200" height="100" fill="#e2f0d9"\/><svg x="0" y="0" width="200" height="100" viewBox="0 0 100 60" preserveAspectRatio="none"><rect x="0" y="0" width="100" height="60" fill="none" stroke="#38761d"/)
  assert.match(svg, /<ellipse /)
  assert.match(svg, /<polygon points="500,300 600,350 500,400 400,350"/)
  // The line between a and b on the canvas's own path (slateboxjs/lines): it leaves a's side and its
  // arrowhead's tip meets b's outline.
  const [drawn] = slateLineLayout(slateRow()).lines
  assert.ok(svg.includes(`<path d="${drawn.d}"`), 'the line between a and b, as the canvas draws it')
  assert.match(drawn.d, /^M200 50 C/)
  assert.ok(close(drawn.arrowEnd.tip[0], 400) && close(drawn.arrowEnd.tip[1], 50), 'the tip on b\'s outline')
  // One path per line of words (Plan the <launch> / & ship, Ship it, Tell people, Photo) and the label.
  assert.ok((svg.match(/<path d="M[\d.-]+ [\d.-]+/g) || []).length >= 5, 'the words are paths in the bundled face')
  assert.doesNotMatch(svg, /<text/, 'no word is left to a font the renderer lacks')
  assert.doesNotMatch(svg, /<launch>|<script|Made with|Slatebox<\//i)
  assert.match(svg, /<title>Launch plan<\/title>/)
  const hidden = slateSvg(picture, { hide: ['c', 'pic'] })
  assert.doesNotMatch(hidden, /<polygon points="500,300/)
  assert.deepEqual(pictureBounds(picture, new Set(['c', 'pic'])), { x: -40, y: -40, width: 680, height: 180 })
  assert.equal(pictureBounds({ nodes: [] }), null)
})

// Owner bug 2026-12-02: a picture of the Living architecture's Containers view drew its lines all under
// every note (a boundary hid the lines inside it) or over the boxes, straight through the App server box and
// the Keycloak octagon. The export, the agents' view and the presenter draw the canvas's lines now.
const containers = JSON.parse(readFileSync(new URL('./fixtures/present-lines/containers-slate.json', import.meta.url), 'utf8'))

/** In an exported SVG: lines painted over a note that is not a frame, and line segments through a box that is not one of their ends. */
function linesOverAndThrough(svg, slate) {
  const layout = slateLineLayout(slate)
  const under = new Set(layout.under)
  const unescape = (v) => v.replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  const order = [...svg.matchAll(/<g[^>]* data-note="([^"]+)"|<g[^>]* data-line="([^"]+)"/g)].map((m) => (m[1] ? { note: unescape(m[1]) } : { line: unescape(m[2]) }))
  let over = 0
  order.forEach((item, i) => {
    if (!item.line) return
    over += order.slice(0, i).filter((o) => o.note && !under.has(o.note)).length
  })
  const boxes = new Map(slate.nodes.map((n) => [n.options.id, n.options]))
  const linked = new Set(layout.lines.flatMap((l) => [l.from, l.to]))
  let through = 0
  for (const m of svg.matchAll(/<g[^>]* data-line="([^"]+)"><path d="([^"]+)"/g)) {
    const line = layout.lines.find((l) => l.id === unescape(m[1]))
    const nums = (m[2].match(/-?[\d.]+/g) || []).map(Number)
    const pts = []
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]])
    const ends = [boxes.get(line.from), boxes.get(line.to)]
    for (const [id, o] of boxes) {
      if (id === line.from || id === line.to || under.has(id)) continue
      if (o.groupId && ends.some((e) => e?.groupId === o.groupId) && !linked.has(id)) continue
      const x0 = o.xPos + 2, x1 = o.xPos + o.width - 2, y0 = o.yPos + 2, y1 = o.yPos + o.height - 2
      const crosses = pts.slice(1).some((b, i) => {
        const a = pts[i]
        const dx = b[0] - a[0], dy = b[1] - a[1]
        let t0 = 0, t1 = 1
        for (const [pp, qq] of [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dy, a[1] - y0], [dy, y1 - a[1]]]) {
          if (pp === 0) { if (qq <= 0) return false } else if (pp < 0) t0 = Math.max(t0, qq / pp); else t1 = Math.min(t1, qq / pp)
        }
        return t1 - t0 > 1e-6
      })
      if (crosses) through++
    }
  }
  return { lines: order.filter((o) => o.line).length, over, through }
}

test('the export draws the canvas\'s lines: over the boundaries, under every box, around the boxes in their way', () => {
  const picture = slateViewModel(containers)
  const svg = slateSvg(picture)
  const layout = slateLineLayout(containers)
  // the boundaries are painted under the lines; every box a line reaches over them
  assert.deepEqual(picture.nodes.filter((n) => n.under).map((n) => n.id), layout.under)
  assert.equal(layout.under.length, 2)
  for (const line of picture.lines) assert.equal(line.path.d, layout.lines.find((l) => l.id === line.id).d)
  assert.deepEqual(linesOverAndThrough(svg, containers), { lines: 12, over: 0, through: 0 })
})

// Restated (2026-12-21): the canvas never cuts words, so neither does the export (it ended a full note with "…").
test('words wrap to the note and none is cut: a note grows for its words, a long word shrinks to fit', () => {
  const laid = (text, w, h) => layoutOf({ id: 'n', x: 0, y: 0, w, h, text, fontSize: 20, alignX: 'middle', alignY: 'middle', shape: 'rectangle' })
  const grown = laid('one two three four five six seven', 100, 40)
  assert.equal(grown.lines.map((line) => line.text).join(' '), 'one two three four five six seven')
  assert.ok(grown.lines.length > 2 && grown.height > 40 && grown.shrink === null)
  const long = laid('Internationalization', 120, 60)
  assert.deepEqual(long.lines.map((line) => line.text), ['Internationalization'])
  assert.ok(long.shrink.scale < 1 && long.shrink.scale > 0.4)
  assert.ok(laid('https://example.com/a/very/long/address/that/goes/on/and/on/for/ever', 120, 60).lines.length > 2, 'an address breaks after its slashes')
})

// A flyer's headline 110 high on a slate drawn to scale: the canvas keeps the note at 120 and makes the words smaller (slateboxjs Node.sizeMeant).
test('a note whose size is meant keeps it in every file, and its words are made smaller', async () => {
  const slateOf = (space3d, more = {}) => ({ options: { name: 'Stall', ...(space3d && { space3d }) }, nodes: [note('sign', 'BAKE SALE', 0, 0, { width: 734, height: 120, fontFamily: 'Anton', fontSize: 110, borderWidth: 0, backgroundColor: '#1b4332', foregroundColor: '#ffffff', ...more })] })
  const drawnAt = async (slate) => { const [node] = (await slatePicture(slate)).nodes; return { height: node.h, smaller: (layoutOf(node).shrink?.scale ?? 1) < 1 } }
  const meant = { scale: slateOf({ mmPerUnit: 1 }), kind: slateOf(null, { solidKind: 'solid' }), thickness: slateOf(null, { solidThickness: 10 }), depth: slateOf(null, { solidDepth: 4 }), base: slateOf(null, { solidBase: 0 }) }
  for (const [why, slate] of Object.entries(meant)) assert.deepEqual(await drawnAt(slate), { height: 120, smaller: true }, why)
  // (any other note grows for its words, as on the canvas)
  const plain = await drawnAt(slateOf(null))
  assert.ok(plain.height > 150 && !plain.smaller, `${plain.height}`)
  // the files themselves: the note is 120 high in the SVG, the PNG and what is drawn for the PDF, and the plain one is higher
  const files = async (slate) => {
    const picture = await slatePicture(slate), drawn = [], render = (svg, ...rest) => { drawn.push(String(svg)); return renderSvgToPng(svg, ...rest) }
    const made = {}
    for (const format of ['svg', 'png', 'pdf']) made[format] = await exportSlateFile(picture, { format, scale: 1, render })
    const green = (svg) => Number(/#1b4332/i.test(svg) && /<rect[^>]*width="734"[^>]*height="([\d.]+)"/.exec(svg)?.[1])
    return { svg: green(Buffer.from(made.svg.bytes).toString()), png: made.png.height, pdf: green(drawn.at(-1)) }
  }
  const [kept, grown] = [await files(meant.scale), await files(slateOf(null))]
  assert.deepEqual([kept.svg, kept.pdf], [120, 120])
  assert.deepEqual([grown.svg, grown.pdf], [plain.height, plain.height])
  assert.equal(grown.png - kept.png, plain.height - 120)
})

const png1 = async () => new Uint8Array(await sharp({ create: { width: 4, height: 3, channels: 3, background: '#336699' } }).png().toBuffer())

test('the PDF path: pages sized in points, each picture where the page sums put it, the same bytes for the same pictures', async () => {
  const pictures = [
    { size: [612, 792], png: await png1(), place: { x: 36, y: 100, width: 540, height: 405 } },
    { size: [960, 540], png: await png1() },
  ]
  const date = new Date(Date.UTC(2026, 10, 30))
  const a = await picturesToPdf(pictures, { title: 'Launch plan', date })
  const b = await picturesToPdf(pictures, { title: 'Launch plan', date })
  assert.deepEqual(Buffer.from(a), Buffer.from(b), 'deterministic')
  const doc = await PDFDocument.load(a, { updateMetadata: false })
  assert.deepEqual(doc.getPages().map((p) => [p.getWidth(), p.getHeight()]), [[612, 792], [960, 540]])
  assert.equal(doc.getTitle(), 'Launch plan')
  assert.equal(doc.getProducer(), 'Slatebox')
  assert.doesNotMatch(Buffer.from(a).toString('latin1'), /Made with|pdf-lib \(https/)
})

test('a place that still waits for a photo is in every file without its words, and with its photo as it is', async () => {
  const WAITS = 'Put your photo here', at = (options, text) => ({ ...slateRow(), nodes: [note('place', text, 0, 0, { slot: 'picture', backgroundColor: '#48898c', ...options }), note('call', 'Call 555-0142', 400, 0)] })
  const svg = async (slate) => Buffer.from((await makeSlateFile(slate, { format: 'svg' })).bytes).toString()
  assert.equal(await svg(at({}, WAITS)), await svg(at({}, '')), 'the picture is that of a plain area')
  assert.notEqual(await svg(at({ slot: undefined }, WAITS)), await svg(at({ slot: undefined }, '')), 'a note that says the same keeps its words')
  for (const format of ['drawio', 'excalidraw']) {
    const out = Buffer.from(diagramFile(at({}, WAITS), format).bytes).toString()
    assert.ok(!out.includes(WAITS) && out.includes('555-0142'), format)
  }
  // (Mermaid is the slate's own source, which people write back)
  assert.ok(Buffer.from(diagramFile(at({}, WAITS), 'mermaid').bytes).toString().includes(WAITS))
  const slate = at({}, WAITS)
  await svg(slate)
  assert.equal(slate.nodes[0].options.text, WAITS, 'the slate itself is not touched')
})

test('a line that goes around the notes, and its label, are inside the picture; nothing else widens it', () => {
  const box = (id, x, y, w, h) => ({ id, x, y, w, h })
  const nodes = [box('a', 0, 0, 100, 60), box('b', 300, 0, 100, 60)]
  const plain = { x: -40, y: -40, width: 480, height: 140 }
  const line = (d, extra = {}) => ({ nodes, lines: [{ id: 'l', from: 'a', to: 'b', path: { d, start: null, end: null, labelAt: null }, ...extra }] })
  assert.deepEqual(withLines(plain, line('M50 0 L50 -20 L350 -20 L350 0')), plain, 'a line within the margin')
  assert.deepEqual(withLines(plain, line('M50 0 L50 -80.5 L350 -80.5 L350 0')), { x: -40, y: -97, width: 480, height: 197 })
  const label = line('M100 30 L300 30', { label: 'yes, approved', path: { d: 'M100 30 L300 30', labelAt: { x: -40, y: 30 } } })
  const wide = withLines(plain, label)
  assert.ok(wide.x < -80 && wide.x + wide.width === 440, `the label is inside: ${wide.x}`)
  assert.deepEqual(pictureBounds(line('M50 0 L50 -80 L350 -80 L350 0')), plain, 'a presentation keeps the presenter\'s frame')
})

test('a curve pinned to the far sides of its notes is inside the picture, which is no wider than the curve needs', () => {
  const note = (id, xPos, yPos, associations = []) => ({ options: { id, xPos, yPos, width: 160, height: 80, text: id }, relationships: { associations } })
  const line = { id: 'l', parentId: 'a', childId: 'b', lineType: 'bezier', lineCurviness: 1, showChildArrow: true }
  const drawn = (pins) => slateViewModel({ options: {}, nodes: [note('a', 0, 0, [{ ...line, ...pins }]), note('b', 700, 0)] })
  const pinned = drawn({ sourceAnchor: { x: 0, y: 0.5 }, targetAnchor: { x: 1, y: 0.5 } })
  const [notes, own] = [pictureBounds(pinned), pinned.lines[0].path.d]
  const all = withLines(notes, pinned)
  assert.match(own, /C/)
  // the curve's own reach, from the shape of a cubic
  const [x0, , x1, , x2, , x3] = own.match(/-?\d+(?:\.\d+)?/g).map(Number)
  const xs = Array.from({ length: 2001 }, (_, k) => k / 2000).map((t) => (1 - t) ** 3 * x0 + 3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t * t * x2 + t ** 3 * x3)
  const [left, right] = [Math.min(...xs), Math.max(...xs)]
  assert.ok(left < notes.x && right > notes.x + notes.width, 'it was cut off at the notes\' margin')
  assert.ok(Math.abs(all.x - (left - 16)) < 2 && Math.abs(all.x + all.width - (right + 16)) < 2, `${all.x} for ${left}`)
  assert.ok(all.x > Math.min(x1, x2), 'not as wide as its control points')
  assert.deepEqual(withLines(pictureBounds(drawn({})), drawn({})), pictureBounds(drawn({})), 'a line whose ends follow stays in the margin')
})

test('an SVG of a very large slate has all its notes up to 4,000; one too large with them is made as before', async () => {
  const { makeSlateFile } = await import('../web/app/server/actions/slate-export.mjs')
  const board = (count, words) => ({ shareId: 'Big', options: { name: 'Big' }, nodes: Array.from({ length: count }, (_, i) => ({ options: { id: `n${i}`, text: `${words} ${i}`, xPos: (i % 60) * 260, yPos: Math.floor(i / 60) * 130, width: 240, height: 110 } })) })
  const has = async (slate) => { const { bytes, warnings } = await makeSlateFile(slate, { format: 'svg', wide: true }); return { notes: new Set(Buffer.from(bytes).toString().match(/data-note="n\d+"/g)).size, bytes: bytes.length, warnings } }
  const all = await has(board(3000, 'Call the printer'))
  assert.deepEqual([all.notes, all.warnings], [3000, []])
  const most = await has(board(4200, 'Call'))
  assert.deepEqual([most.notes, most.warnings], [4000, ['Only the first 4000 notes are drawn.']])
  const large = board(4000, 'a b c d e f g h i j k l m n o p q r s t u v w x y z '.repeat(2).slice(0, 90))
  const long = (k) => Array.from({ length: 9000 }, (_, i) => `L${(i * 7 + k) % 100} ${(i * 13) % 100}`).join('')
  large.nodes.slice(0, 40).forEach(({ options }, k) => { options.svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M0 0${long(k)}" fill="#1a73e8"/></svg>` })
  const heavy = await has(large)
  assert.deepEqual([heavy.notes, heavy.warnings], [1500, ['Only the first 1500 notes are drawn.']])
  assert.ok(heavy.bytes <= 12 * 1024 * 1024)
})
test('a line that bows far out is drawn on every page of a tiled PDF it runs over', async () => {
  const note = (id, yPos, associations = []) => ({ options: { id, xPos: 0, yPos, width: 160, height: 80, text: id }, relationships: { associations } })
  const left = { x: 0, y: 0.5 }
  const picture = slateViewModel({ options: {}, nodes: [note('a', 0, [{ id: 'l', parentId: 'a', childId: 'b', lineType: 'bezier', showChildArrow: true, sourceAnchor: left, targetAnchor: left }]), note('b', 4800)] })
  const [x0, y0, x1, y1, x2, y2, x3, y3] = picture.lines[0].path.d.match(/-?\d+(?:\.\d+)?/g).map(Number)
  const along = Array.from({ length: 501 }, (_, k) => k / 500).map((t) => [[x0, x1, x2, x3], [y0, y1, y2, y3]].map(([p, q, u, v]) => (1 - t) ** 3 * p + 3 * (1 - t) ** 2 * t * q + 3 * (1 - t) * t * t * u + t ** 3 * v))
  const drawn = []
  // (the pages are the JPEGs; the others are looks at them for their words)
  const made = await exportSlateFile(picture, { format: 'pdf', layout: 'tiled', paper: 'a4', render: async (svg, { jpeg }) => { if (jpeg) drawn.push(svg); return { png: await png1() } } })
  let beyond = 0
  for (const svg of drawn) {
    const [x, y, w, h] = /viewBox="([^"]+)"/.exec(svg)[1].split(' ').map(Number)
    if (!along.some(([px, py]) => px > x && px < x + w && py > y && py < y + h)) continue
    assert.match(svg, /data-line="l"/, `the page at ${x}, ${y}`)
    if (x + w < -160) beyond += 1
  }
  assert.equal(drawn.length, made.pages)
  assert.ok(beyond > 0, 'some of it is on pages far from both notes')
})

test('a thick line and its arrowhead are inside the picture whole', () => {
  const nodes = [{ id: 'a', x: 0, y: 0, w: 100, h: 60 }, { id: 'b', x: 300, y: 0, w: 100, h: 60 }]
  const line = (width) => ({ nodes, lines: [{ id: 'l', from: 'a', to: 'b', width, path: { d: 'M50 0 L50 -80 L350 -80 L350 0', start: null, end: null, labelAt: null } }] })
  const top = (width) => withLines({ x: -40, y: -40, width: 480, height: 140 }, line(width)).y
  assert.equal(top(3), -96)
  assert.ok(top(60) <= -110, `half of 60 past the line's middle: ${top(60)}`)
})

test('agents\' files: PNG at 1x, 2x and 4x; PDF fitted and tiled on Letter and A4; SVG; the same bytes every time', async () => {
  const picture = slateViewModel(slateRow())
  const bounds = pictureBounds(picture)
  const opts = { name: 'Launch plan', shareId: 'Plan1', date: new Date(Date.UTC(2026, 10, 30)) }
  for (const scale of [1, 2, 4]) {
    const made = await exportSlateFile(picture, { ...opts, format: 'png', scale })
    const meta = await sharp(Buffer.from(made.bytes)).metadata()
    assert.deepEqual([meta.format, meta.width, meta.height], ['png', bounds.width * scale, bounds.height * scale], `${scale}x`)
    assert.equal(made.fileName, scale === 1 ? 'launch_plan_Plan1.png' : `launch_plan_${scale}x_Plan1.png`)
    assert.equal(made.mimeType, 'image/png')
  }
  assert.match(String((await exportSlateFile(picture, { ...opts, format: 'png' })).warnings), /1 note holds a picture/)
  const fit = await exportSlateFile(picture, { ...opts, format: 'pdf', layout: 'fit', paper: 'letter' })
  assert.equal(fit.pages, 1)
  assert.deepEqual([fit.width, fit.height], [792, 612])
  const again = await exportSlateFile(picture, { ...opts, format: 'pdf', layout: 'fit', paper: 'letter' })
  assert.deepEqual(Buffer.from(fit.bytes), Buffer.from(again.bytes), 'the same slate gives the same PDF')
  const tiled = await exportSlateFile({ ...picture, nodes: [...picture.nodes, { ...picture.nodes[1], id: 'far', x: 2400, y: 1500 }] }, { ...opts, format: 'pdf', layout: 'tiled', paper: 'a4' })
  const doc = await PDFDocument.load(tiled.bytes)
  assert.ok(doc.getPageCount() > 1 && doc.getPageCount() === tiled.pages)
  assert.ok(doc.getPages().every((p) => close(Math.min(p.getWidth(), p.getHeight()), 595.28) && close(Math.max(p.getWidth(), p.getHeight()), 841.89)))
  const svg = await exportSlateFile(picture, { ...opts, format: 'svg' })
  assert.match(new TextDecoder().decode(svg.bytes), /^<svg /)
  await assert.rejects(exportSlateFile({ nodes: [], lines: [] }, { format: 'pdf' }), (e) => e instanceof ExportError && e.status === 422 && e.code === 'empty')
})

test('a slate too large for 4x is drawn at the largest scale that fits and says so, like the browser; a page is never cut', async () => {
  const vast = { name: 'Vast', nodes: [{ ...slateViewModel(slateRow()).nodes[0], w: 4000, h: 3000 }], lines: [] }
  const bounds = pictureBounds(vast)
  assert.equal(drawableScale(bounds, 4), 1)
  assert.equal(drawableScale(bounds, 1), 1)
  assert.ok(drawableScale({ x: 0, y: 0, width: 20000, height: 20000 }, 2) < 1)
  let asked = null
  const render = async (svg) => {
    asked = /width="(?<w>[\d.]+)" height="(?<h>[\d.]+)"/.exec(svg).groups
    return { png: await png1(), width: +asked.w, height: +asked.h }
  }
  const made = await exportSlateFile(vast, { format: 'png', scale: 4, render })
  assert.equal(made.scale, 1)
  assert.deepEqual([+asked.w, +asked.h], [bounds.width, bounds.height])
  assert.match(made.warnings.join(' '), /too large for 4x: it is drawn at 1x/)
  assert.ok(bounds.width * bounds.height <= MAX_PICTURE_PIXELS)
})

test('a presentation\'s PDF: one 16:9 page per step, a step\'s hidden notes left off its page', async () => {
  const picture = slateViewModel(slateRow())
  let drawn = []
  const render = async (svg, o) => {
    drawn.push(svg)
    const { width, height } = /width="(?<width>[\d.]+)" height="(?<height>[\d.]+)"/.exec(svg).groups
    return { png: await sharp({ create: { width: Math.round(+width), height: Math.round(+height), channels: 3, background: '#fff' } }).png().toBuffer(), width: +width, height: +height, o }
  }
  const steps = [
    { box: { x: 0, y: 0, width: 200, height: 100 }, fill: 0.8, hide: ['c'] },
    { box: null, fill: 0.86, hide: [] },
  ]
  const made = await exportDeckFile(picture, steps, { name: 'Launch plan', shareId: 'Plan1', render })
  assert.equal(made.pages, 2)
  assert.equal(made.fileName, 'launch_plan_presentation_Plan1.pdf')
  assert.deepEqual([made.width, made.height], DECK_PAGE)
  assert.doesNotMatch(drawn[0], /<polygon points="500,300/, 'the hidden note is not on step 1')
  assert.match(drawn[1], /<polygon points="500,300/)
  const doc = await PDFDocument.load(made.bytes)
  assert.deepEqual(doc.getPages().map((p) => [p.getWidth(), p.getHeight()]), [DECK_PAGE, DECK_PAGE].map((s) => [...s]))
})

// ─── Through the one action contract ───────────────────────────────────

let world

function makeWorld() {
  const users = memoryMeteorCollection('user')
  users.docs.push({ _id: 'owner' }, { _id: 'reader' }, { _id: 'stranger' })
  const tokens = memoryMeteorCollection('token')
  const grants = memoryMeteorCollection('grant')
  const slates = [slateRow()]
  grants.docs.push({ slateId: 'slate-1', type: 'private', userId: 'reader', slateAccessPermissionId: 'READ' })
  const byShareId = (shareId) => slates.find((s) => s.shareId === shareId) ?? null
  const service = createApiTokenService({
    apiTokens: tokens,
    users,
    slates: { findOneAsync: async ({ shareId }) => byShareId(shareId) },
    slateAccess: grants,
    now: () => 5000,
  })
  const clock = 10_000
  const fileRows = memoryDriverCollection()
  // Wired the way mount.js wires it: the token still stands, and its person may still read the slate.
  const exportFiles = createExportFiles({
    collection: fileRows,
    now: () => clock,
    parentActive: exportParentActive({ tokenActive: viewParentActive({ apiTokens: tokens, users }), users }),
    canRead: async (userId, shareId) => (await service.authorizeTokenForSlate({ _id: null, userId, name: null }, shareId, false)).authorized,
  })
  const decks = new Map()
  const deps = {
    apiTokens: service,
    authorizeTokenForSlate: service.authorizeTokenForSlate,
    appOrigin: () => 'https://app.example',
    exportFiles,
    loadUser: (userId) => users.findOneAsync({ _id: userId }),
    latestPresentation: async (shareId, userId) => decks.get(`${shareId}:${userId}`) ?? null,
    publishedPresentation: async () => null,
    exportLane: createExportLane(),
  }
  const registry = createAppRegistry({ deps, now: () => 3000, idempotency: createIdempotencyStore({ collection: memoryDriverCollection(), now: () => 3000 }) })
  const mint = (scopes = ['slates:read'], userId = 'owner') => service.createApiToken({ userId, name: 'Agent', scopes })
  return { registry, service, mint, fileRows, decks, exportFiles, users, tokens, grants, slates, deps }
}

beforeEach(() => {
  world = makeWorld()
})

const localPath = (url) => new URL(url).pathname

test('export_slate: a token that may read the slate gets a download address; the file is the PDF, an attachment no browser runs', async (t) => {
  const call = await serveAllWith(t, world.registry)
  const { token } = await world.mint()
  const res = await call('/api/v1/slates/Plan1/export?format=pdf&layout=fit&paper=a4', token)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.format, 'pdf')
  assert.equal(res.body.fileName, 'launch_plan_Plan1.pdf')
  assert.equal(res.body.pages, 1)
  assert.match(res.body.url, /^https:\/\/app\.example\/exports\/[A-Za-z0-9_-]{43}\/launch_plan_Plan1\.pdf$/)
  assert.equal(res.body.expiresAt, 10_000 + EXPORT_FILE_TTL_MS)
  // The store keeps the ticket's hash, never the address.
  const ticket = localPath(res.body.url).split('/')[2]
  assert.ok(world.fileRows.docs.has(hashTicket(ticket)) && !JSON.stringify([...world.fileRows.docs.keys()]).includes(ticket))
  const file = await call(localPath(res.body.url))
  assert.equal(file.status, 200)
  assert.equal(file.body.subarray(0, 5).toString(), '%PDF-')
  assert.equal(file.body.length, res.body.size)
  assert.equal(file.headers.get('content-type'), 'application/pdf')
  assert.equal(file.headers.get('content-disposition'), 'attachment; filename="launch_plan_Plan1.pdf"')
  assert.equal(file.headers.get('x-content-type-options'), 'nosniff')
  assert.match(file.headers.get('content-security-policy'), /sandbox/)
  assert.equal(file.headers.get('cache-control'), 'no-store')
  // Another file name on the same ticket, or a made-up ticket: not found.
  assert.equal((await call(localPath(res.body.url).replace('.pdf', '.png'))).status, 404)
  assert.equal((await call('/exports/' + 'A'.repeat(43) + '/launch_plan_Plan1.pdf')).status, 404)
  const png = await call('/api/v1/slates/Plan1/export?format=png&scale=4', token)
  assert.equal(png.status, 200)
  assert.equal(png.body.width, 680 * 4)
  assert.match(png.body.warnings.join(' '), /picture/)
})

test('the download address works for 15 minutes, then is gone', async () => {
  let now = 0
  const rows = memoryDriverCollection()
  const files = createExportFiles({ collection: rows, now: () => now })
  const { ticket } = await files.put({ userId: 'owner', shareId: 'Plan1', fileName: 'a_Plan1.pdf', mimeType: 'application/pdf', bytes: new Uint8Array([1, 2, 3]) })
  now = EXPORT_FILE_TTL_MS - 1
  assert.deepEqual([...(await files.get(ticket, 'a_Plan1.pdf')).bytes], [1, 2, 3])
  now = EXPORT_FILE_TTL_MS
  assert.equal(await files.get(ticket, 'a_Plan1.pdf'), null)
  await assert.rejects(files.put({ userId: 'owner', shareId: 'Plan1', fileName: '../x.pdf', mimeType: 'application/pdf', bytes: new Uint8Array(1) }))
})

// Ask Slatebox's Download card is offered to whoever edits the slate; someone who edits by a link was refused (2026-12-27).
test('a person who edits by a link gets the file they are offered, until the link is off; a view link, a comment link and a token get nothing by it', async () => {
  const doors = new Map([['edit-key', 'EDIT'], ['comment-key', 'COMMENT'], ['view-key', 'READ']])
  const open = async (address, userId) => (userId === 'visitor' && doors.has(address) ? { slate: world.slates[0], canRead: true, canEdit: doors.get(address) === 'EDIT' } : null)
  const named = async (userId, shareId) => (await world.service.authorizeTokenForSlate({ _id: null, userId, name: null }, shareId, false)).authorized
  const files = createExportFiles({
    collection: world.fileRows, now: () => 10_000,
    canRead: exportCanRead({ named, edits: async (userId, address, shareId) => { const found = await open(address, userId); return found?.canEdit && found.slate.shareId === shareId } }),
  })
  const registry = createAppRegistry({ deps: { ...world.deps, exportFiles: files, resolveSlateForUser: open }, now: () => 3000, idempotency: createIdempotencyStore({ collection: memoryDriverCollection(), now: () => 3000 }) })
  const visitor = { kind: 'person', userId: 'visitor', scopes: ['slates:read'] }
  const ask = async (shareId, principal = visitor) => (await registry.run(principal, 'exports.slate', { shareId, format: 'drawio' })).body
  const taken = async (made) => files.get(new URL(made.url).pathname.split('/').at(-2), made.fileName)

  const made = await ask('edit-key')
  assert.equal(made.shareId, 'Plan1')
  assert.ok((await taken(made))?.bytes.length > 0, 'the button gives the file')
  for (const key of ['comment-key', 'view-key', 'no-such-key']) await assert.rejects(ask(key), /Slate not found or unavailable/, key)
  await assert.rejects(ask('edit-key', { kind: 'agent', tokenId: 't', userId: 'visitor', scopes: ['slates:read'] }), /Slate not found or unavailable/, 'a token carries no link')
  doors.set('edit-key', 'READ')
  assert.equal(await taken(made), null, 'the link only views now: its file is gone with it')
  doors.set('edit-key', 'EDIT')
  assert.ok(await taken(made))
  doors.clear()
  assert.equal(await taken(made), null, 'the link is off')
  // the owner's file never asks a link
  const own = await ask('Plan1', { kind: 'person', userId: 'owner', scopes: ['slates:read'] })
  assert.ok((await taken(own))?.bytes.length > 0)
})

test('mount.js gives the download door both rules, and every maker of a file asks the one that knows a link', () => {
  const read = (path) => readFileSync(new URL(`../web/app/server/actions/${path}`, import.meta.url), 'utf8')
  const mount = read('mount.js'), door = mount.slice(mount.indexOf('const exportFiles = createExportFiles('), mount.indexOf('const RateWindows'))
  assert.match(door, /canRead: exportCanRead\(\{\s+named:[^\n]*authorizeTokenForSlate[^\n]*\n\s+edits:[^\n]*resolvePresentationSlate\(address, userId, true\)[^\n]*canEdit/)
  for (const path of ['slate-export.mjs', 'slate-editable.mjs', 'presentations.mjs', 'infographics/export.mjs', 'solids/export.mjs', 'solids/picture.mjs']) {
    const source = read(path), makes = source.match(/await deliverExport\(/g).length
    assert.equal(source.match(/access\?\.cameBy\)/g)?.length, makes, `${path}: each file it keeps knows the address it was asked by`)
    assert.match(source, path.startsWith('solids/') ? /load: loadSlateForCaller\(false\),/ : /load: loadSlateForFile,/, path)
  }
})

test('export_presentation: the caller\'s latest deck as a 16:9 PDF; no deck is a clear not-found', async (t) => {
  const call = await serveAllWith(t, world.registry)
  const { token } = await world.mint()
  const none = await call('/api/v1/slates/Plan1/presentation/export', token)
  assert.equal(none.status, 404)
  assert.match(none.body.error.message, /no presentation yet/)
  world.decks.set('Plan1:owner', { _id: 'p1', name: 'Launch deck', viewpoints: [{ nodeIds: ['a'], narrative: 'Plan' }, { nodeIds: ['b', 'c'], narrative: 'Ship' }] })
  const res = await call('/api/v1/slates/Plan1/presentation/export', token)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.fileName, 'launch_deck_presentation_Plan1.pdf')
  assert.equal(res.body.pages, 2)
  assert.deepEqual([res.body.width, res.body.height], DECK_PAGE)
  const file = await call(localPath(res.body.url))
  const doc = await PDFDocument.load(file.body)
  assert.equal(doc.getPageCount(), 2)
})

for (const [id, path] of [['exports.slate', '/api/v1/slates/Plan1/export'], ['exports.presentation', '/api/v1/slates/Plan1/presentation/export']]) {
  test(`${id}: permission denied — no read of the slate, no slates:read scope, no token`, async (t) => {
    const call = await serveAllWith(t, world.registry)
    // An account the slate is not shared with learns nothing about it.
    const stranger = await world.mint(['slates:read'], 'stranger')
    const denied = await call(path, stranger.token)
    assert.ok([403, 404].includes(denied.status), `${denied.status}`)
    assert.match(denied.body.error.message, /Slate not found or unavailable/)
    // A token without slates:read.
    const writeOnly = await world.mint(['projects:read'], 'owner')
    const scoped = await call(path, writeOnly.token)
    assert.equal(scoped.status, 403)
    assert.equal(scoped.body.error.code, 'insufficient_scope')
    // No token at all.
    assert.equal((await call(path)).status, 401)
    await assert.rejects(world.registry.run(principalFromVisitor('203.0.113.9'), id, { shareId: 'Plan1' }), (e) => e.status === 401 || e.status === 403)
    // Nothing was kept for any refusal.
    assert.equal(world.fileRows.docs.size, 0)
  })
}

test('a reader the slate is shared with may export it: export is free for every reader, never gated', async (t) => {
  const call = await serveAllWith(t, world.registry)
  const reader = await world.mint(['slates:read'], 'reader')
  const res = await call('/api/v1/slates/Plan1/export?format=svg', reader.token)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  // No plan, credit or entitlement check anywhere on the export path; no footer or mark either.
  for (const path of ['server/actions/slate-export.mjs', 'server/common/slate-export.mjs', 'server/common/slate-export-svg.mjs', 'server/actions/export-files.mjs',
    'imports/api/common/export-layout.mjs', 'imports/api/common/export-pdf.mjs', 'imports/ui/components/slate/slatePdf.js', 'imports/ui/components/slate/SlateExport.jsx']) {
    const source = app(path).replace(/\/\/.*$/gm, '')
    assert.doesNotMatch(source, /isPro|proPlan|entitle|meter|credits?\b|upgrade|MadeWith|made with/i, path)
  }
})

// ─── The contract: a route, a typed tool, an exec method; bound at boot ─

test('both exports are reads with a GET route, a typed MCP tool and an exec method, tool-only (not lines of exec\'s description)', () => {
  const registry = world.registry
  const contract = buildContract(registry)
  const manifest = buildClientManifest(registry)
  const tools = renderExecTool(manifest)
  for (const [id, path, tool] of [['exports.slate', '/slates/{shareId}/export', 'export_slate'], ['exports.presentation', '/slates/{shareId}/presentation/export', 'export_presentation']]) {
    const action = registry.get(id)
    assert.equal(action.kind, 'read')
    assert.equal(action.toolset, 'exports')
    assert.deepEqual(action.mounts.http, { method: 'GET', path, operationId: action.mounts.http.operationId })
    assert.equal(action.scope, 'slates:read')
    assert.ok(JSON.stringify(contract).includes(path))
    assert.equal(action.tool.name, tool)
    assert.ok(manifest.methods.some((m) => m.name === id), `${id} is a client method`)
    assert.ok(tools.typed.some((t) => t.name === tool && t.method === id && t.annotations.readOnlyHint === true), `${tool} is a typed tool`)
    assert.doesNotMatch(tools.exec.description, new RegExp(id.replace('.', '\\.') + '\\('), `${id} is not a line of exec's description`)
  }
  assert.ok(TOOL_ONLY_TOOLSETS.includes('exports'))
})

test('boot binding: every bound action binds (writes declare idempotency), the exports among them', () => {
  const registry = createAppRegistry()
  const resolve = (schema) => resolveRef(schema, registry.components ?? {})
  const bound = checkBinding(registry, resolve).map((a) => a.id)
  for (const id of ['exports.slate', 'exports.presentation']) assert.ok(bound.includes(id), `${id} is bound`)
  for (const action of boundActions(registry).filter((a) => a.kind === 'write'))
    assert.ok(['optional', 'required'].includes(action.idempotency), `${action.id} declares idempotency`)
})

// ─── The browser's side ────────────────────────────────────────────────

test('people: Export has PNG at 1x, 2x and 4x, a PDF of the slate (one page or tiled, Letter or A4) and of the presentation', () => {
  const panel = app('imports/ui/components/slate/SlateExport.jsx')
  // Restated (2026-12-01): the cards live in ExportCards.jsx; the presentation PDF is the PDF button's menu.
  // Restated (2026-12-04): one row per file; the presentation PDF is the PDF row's More menu, the options
  // sit behind Options and are remembered (exportOptions.mjs).
  const cards = app('imports/ui/components/slate/ExportCards.jsx')
  assert.match(cards, /options=\{\[\[1, '1x'\], \[2, '2x'\], \[4, '4x'\]\]\}/)
  // Restated (2026-12-29): the PNG and the SVG wait for the slate's fonts first (drawNow: slateLetters.mjs lettersIn).
  assert.match(panel, /drawNow\('png', \{ scale, \.\.\.pictured, \.\.\.\(pngScale < 4 && \{ maxBytes: PNG_MAIL_BYTES \}\), wait: waiting\(\) \}, /)
  assert.match(cards, /\['fit', 'One page'\], \['tiled', 'Tiled, true size'\]/)
  assert.match(cards, /\['letter', 'Letter'\], \['a4', 'A4'\]/)
  assert.match(panel, /noteDownload\(slate\?\.shareId, 'pdf'\)/)
  assert.match(cards, /\{download\('PDF', \{ 'data-export-pdf': '' \}, onPdf\)\}/)
  assert.match(cards, /primary: 'Presentation PDF', secondary: 'One page per slide of this slate\\'s presentation'/)
  assert.match(panel, /onPdf=\{\(\) => downloadPdf\('slate'\)\}/)
  assert.match(panel, /onDeckPdf=\{\(\) => downloadPdf\('deck'\)\}/)
  const pdf = app('imports/ui/components/slate/slatePdf.js')
  // The engine's own drawing, framed per page, in the slate's own ink and faces (slatePicture.mjs); the one PDF path; the shared page sums.
  assert.match(pdf, /await slatePng\(engine, \{ frame, scale, asBinary: true/)
  // (the one PDF path: fileOf falls back to picturesToPdf's pictures alone, pageWords.mjs)
  assert.equal(pdf.match(/await words\.fileOf\(pictures, /g)?.length, 2)
  assert.match(app('imports/ui/components/design/pageWords.mjs'), /await pdfOfPages\(sheets, meta\)/)
  assert.match(pdf, /slatePages\(bounds, \{ layout, paper \}\)/)
  assert.match(pdf, /slidePage\(\{ box: step\.box, camera: step\.camera \|\| \{ fill: step\.fill \}, deep: step\.deep \}, bounds, \{ over \}\)/)
  assert.match(pdf, /for \(const \{ step, page, out, said, after \} of pages\)/)
  // The grid sheet's PDF takes the same path.
  const grid = app('imports/ui/components/workshop/gridPrint.js')
  assert.match(grid, /return picturesToPdf\(pagePictures, \{ title, date \}\)/)
  assert.doesNotMatch(grid, /PDFDocument/)
})

test('people: the browser\'s slate PDF frames the engine\'s picture per page (a stand-in engine)', async () => {
  const { slatePdfBytes, deckPdfBytes, drawableScale } = await import('../web/app/imports/ui/components/slate/slatePdf.js')
  const asked = []
  const tiny = await png1()
  const engine = {
    svg: () => '<svg viewBox="-40 -40 2000 600" width="2000" height="600"></svg>',
    png: async (opts) => { asked.push(opts); return new Blob([tiny]) },
    nodes: { allNodes: [{ id: 'a' }, { id: 'b' }] },
  }
  const fit = await slatePdfBytes(engine, { layout: 'fit', paper: 'letter', title: 'T' })
  assert.equal(fit.pages, 1)
  assert.deepEqual(asked[0].frame, { x: -40, y: -40, width: 2000, height: 600 })
  const tiled = await slatePdfBytes(engine, { layout: 'tiled', paper: 'a4' })
  assert.equal(tiled.pages, tilePages({ x: -40, y: -40, width: 2000, height: 600 }, { paper: 'a4' }).pages.length)
  asked.length = 0
  const deck = await deckPdfBytes(engine, [{ box: { x: 0, y: 0, width: 100, height: 100 }, fill: 0.5, hide: ['b'] }])
  assert.equal(deck.pages, 1)
  assert.deepEqual(asked[0].nodes.map((n) => n.id), ['a'])
  assert.equal((await PDFDocument.load(deck.bytes)).getPage(0).getWidth(), DECK_PAGE[0])
  await assert.rejects(deckPdfBytes(engine, []), /no presentation yet/)
  assert.equal(drawableScale({ x: 0, y: 0, width: 5000, height: 100 }, 4), 2)
  assert.equal(drawableScale({ x: 0, y: 0, width: 100, height: 100 }, 4), 4)
})

// The registry's routes and the download route, mounted the way the app mounts them.
async function serveAllWith(t, registry) {
  const server = express()
  mountHttp(server, registry, { express, authenticate: async (req) => principalFromToken(await world.service.authenticateApiRequest(req)) })
  mountExportFiles(server, world.exportFiles)
  const listening = server.listen(0, '127.0.0.1')
  await new Promise((resolve) => listening.once('listening', resolve))
  t.after(() => new Promise((resolve) => listening.close(resolve)))
  const base = `http://127.0.0.1:${listening.address().port}`
  return async (path, token, posted) => {
    const response = await fetch(base + path, { headers: { ...(token && { authorization: `Bearer ${token}` }), ...(posted && { 'content-type': 'application/json' }) }, ...(posted && { method: 'POST', body: JSON.stringify(posted) }) })
    const type = response.headers.get('content-type') || ''
    return { status: response.status, headers: response.headers, body: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()) }
  }
}

// ─── Review fixes (2026-11-30) ─────────────────────────────────────────

// A download address only works while the access that made it stands (permission parity with show_slate).
const exportAndFetch = async (call, token, path = '/api/v1/slates/Plan1/export?format=svg') => {
  const res = await call(path, token)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  const file = localPath(res.body.url)
  assert.equal((await call(file)).status, 200, 'the link works at first')
  return file
}

test('download link: revoking the token that asked turns a live link off (404)', async (t) => {
  const call = await serveAllWith(t, world.registry)
  const minted = await world.mint()
  const file = await exportAndFetch(call, minted.token)
  await world.service.revokeApiToken('owner', minted.id)
  const gone = await call(file)
  assert.equal(gone.status, 404)
  // (it may have been turned off long before its 15 minutes are over)
  assert.equal(gone.body.toString(), 'This download address no longer works. Export the slate again.\n')
})

test('download link: a turned-off account, or one signed out of single sign-on, turns its links off (404)', async (t) => {
  const call = await serveAllWith(t, world.registry)
  const { token } = await world.mint()
  const file = await exportAndFetch(call, token)
  const owner = world.users.docs.find((u) => u._id === 'owner')
  owner.isDisabled = true
  assert.equal((await call(file)).status, 404)
  delete owner.isDisabled
  assert.equal((await call(file)).status, 200)
  owner.services = { sso: { revokedAt: new Date(1) } }
  assert.equal((await call(file)).status, 404)
})

test('download link: a slate moved to the trash leaks nothing through a live link (404)', async (t) => {
  const call = await serveAllWith(t, world.registry)
  const { token } = await world.mint()
  const file = await exportAndFetch(call, token)
  world.slates.splice(0, 1)
  assert.equal((await call(file)).status, 404)
  // And a new export of it is refused like any slate the caller cannot open.
  const again = await call('/api/v1/slates/Plan1/export', token)
  assert.ok([403, 404].includes(again.status))
})

test('download link: taking the slate\'s share away from a reader turns their live link off (404)', async (t) => {
  const call = await serveAllWith(t, world.registry)
  const { token } = await world.mint(['slates:read'], 'reader')
  const file = await exportAndFetch(call, token)
  world.grants.docs.splice(world.grants.docs.findIndex((g) => g.userId === 'reader'), 1)
  assert.equal((await call(file)).status, 404)
})

test('download link: a stored file with no record of who made it fails closed', async () => {
  const rows = memoryDriverCollection()
  const files = createExportFiles({ collection: rows, now: () => 0 })
  const { ticket } = await files.put({ userId: 'owner', tokenId: 't1', shareId: 'Plan1', fileName: 'a_Plan1.pdf', mimeType: 'application/pdf', bytes: new Uint8Array(3) })
  assert.ok(await files.get(ticket, 'a_Plan1.pdf'))
  const row = rows.docs.get(hashTicket(ticket))
  delete row.tokenId
  assert.equal(await files.get(ticket, 'a_Plan1.pdf'), null)
})

test('stored files: at most 10 waiting per person, and 48 MB in all; the next is 429 with when to retry', async (t) => {
  const call = await serveAllWith(t, world.registry)
  const { token } = await world.mint()
  for (let i = 0; i < MAX_LIVE_FILES; i += 1) assert.equal((await call('/api/v1/slates/Plan1/export?format=svg', token)).status, 200)
  const over = await call('/api/v1/slates/Plan1/export?format=svg', token)
  assert.equal(over.status, 429)
  assert.equal(over.body.error.code, 'too_many_exports')
  assert.ok(Number(over.headers.get('retry-after')) > 0 || over.body.error.retryAfter > 0)
  assert.equal(world.fileRows.docs.size, MAX_LIVE_FILES)
  // Another person is not held back by it.
  const reader = await world.mint(['slates:read'], 'reader')
  assert.equal((await call('/api/v1/slates/Plan1/export?format=svg', reader.token)).status, 200)
  // Bytes: a file that would take a person past the total is refused too.
  let now = 0
  const files = createExportFiles({ collection: memoryDriverCollection(), now: () => now, maxBytes: 10 })
  await files.put({ userId: 'u', tokenId: 't', shareId: 'S', fileName: 'a_S.pdf', mimeType: 'application/pdf', bytes: new Uint8Array(8) })
  await assert.rejects(files.put({ userId: 'u', tokenId: 't', shareId: 'S', fileName: 'b_S.pdf', mimeType: 'application/pdf', bytes: new Uint8Array(8) }), (e) => e.status === 429)
  now = EXPORT_FILE_TTL_MS
  await files.put({ userId: 'u', tokenId: 't', shareId: 'S', fileName: 'b_S.pdf', mimeType: 'application/pdf', bytes: new Uint8Array(8) })
})

test('the hour\'s allowance of exports per person is counted where the app counts its others (429 past it)', async () => {
  const keys = []
  const deps = { exportQuota: { take: async (key, windows) => (keys.push([key, windows]), { allowed: false, retryAfter: 120 }) }, exportLane: createExportLane() }
  let drew = false
  await assert.rejects(runExport({ userId: 'owner', tokenId: 't' }, deps, async () => { drew = true }), (e) => e.status === 429 && e.code === 'rate_limited' && e.retryAfter === 120)
  assert.equal(drew, false, 'nothing is drawn past the allowance')
  assert.equal(keys[0][0], 'export:owner')
})

test('one export at a time per person (429), and exports never take every turn of the shared renderer', async () => {
  const lane = createExportLane({ maxRunning: 1, maxWaiting: 0 })
  let release
  const first = lane.run('owner', () => new Promise((resolve) => { release = resolve }))
  await assert.rejects(lane.run('owner', async () => 1), (e) => e instanceof ExportError && e.status === 429 && e.code === 'export_running')
  await assert.rejects(lane.run('reader', async () => 1), (e) => e instanceof ExportError && e.status === 503 && e.code === 'busy')
  release('done')
  assert.equal(await first, 'done')
  assert.equal(await lane.run('owner', async () => 2), 2)
  assert.equal(lane.running, 0)
  // A waiting export waits inside its budget, then gives up.
  const slowLane = createExportLane({ maxRunning: 1, maxWaiting: 2 })
  let hold
  const busy = slowLane.run('a', () => new Promise((resolve) => { hold = resolve }))
  await assert.rejects(slowLane.run('b', async () => 1, { budgetMs: 30 }), (e) => e.status === 503 && e.code === 'too_slow')
  hold()
  await busy
  assert.equal(slowLane.running, 0)
})

test('a small export goes beside a long one; of the long ones one runs at a time, and nobody waits behind a waiting one', async () => {
  const lane = createExportLane(), ran = [], ends = {}
  const go = (who, small) => lane.run(who, () => { ran.push(who); return new Promise((done) => { ends[who] = done }) }, { small })
  const turn = () => new Promise((done) => { setImmediate(done) })
  const all = [go('long 1', false), go('long 2', undefined), go('small 1', true), go('small 2', true)]
  await turn()
  assert.deepEqual(ran, ['long 1', 'small 1'], 'a long one waits for a long one, two run at most')
  ends['small 1'](); await turn()
  assert.deepEqual(ran.slice(2), ['small 2'])
  ends['small 2'](); await turn()
  assert.deepEqual([ran.length, lane.running], [3, 1], 'the free place is not for a second long one')
  ends['long 1'](); await turn()
  assert.deepEqual(ran.slice(3), ['long 2'])
  ends['long 2']()
  await Promise.all(all)
  assert.equal(lane.running, 0)
  // one that gave up waiting, or failed, leaves its place to others
  const kept = go('long 3', false)
  await assert.rejects(lane.run('long 4', async () => 1, { budgetMs: 20 }), (e) => e.code === 'too_slow')
  await assert.rejects(lane.run('small 3', async () => { throw new Error('no') }, { small: true }), /no/)
  ends['long 3'](); await kept
  assert.equal(await lane.run('long 5', async () => 5), 5)
  assert.equal(lane.running, 0)
})

test('small is a slate of few notes, few words and little stored in it; what is not known is not small', async () => {
  const slate = (count, options) => ({ nodes: Array.from({ length: count }, () => ({ options })) })
  const cases = [[slate(0), true], [slate(400, { text: 'Ship it' }), true], [slate(401, { text: '' }), false], [slate(1, { text: 'a'.repeat(60_001) }), false], [slate(2, { text: 'a'.repeat(30_001) }), false],
    [slate(1, { text: '', image: 'a'.repeat(300_001) }), false], [null, false], [{}, false]]
  for (const [i, [one, small]] of cases.entries()) assert.equal(isSmallExport(one), small, `case ${i}`)
  assert.deepEqual([isSmallExport(slate(3, { text: 'a' }), 12), isSmallExport(slate(3, { text: 'a' }), 13)], [true, false], 'a file of many pages')
  const asked = []
  const deps = { exportLane: { run: async (_who, _make, how) => { asked.push(how) } } }
  for (const how of [{ slate: slate(3, { text: 'a' }) }, { slate: slate(500, { text: 'a' }) }, undefined]) await runExport({ userId: 'owner' }, deps, () => {}, how)
  assert.deepEqual(asked, [{ small: true }, { small: false }, { small: false }])
})

test('a slate\'s own file asks as a small one; in tiles, as a presentation of many steps, or of a large slate, it does not', async (t) => {
  const asked = [], lane = createExportLane()
  world.deps.exportLane = { run: (who, make, how) => { asked.push(how.small); return lane.run(who, make, how) } }
  const call = await serveAllWith(t, world.registry), { token } = await world.mint()
  const deck = (steps) => world.decks.set('Plan1:owner', { name: 'Talk', viewpoints: Array.from({ length: steps }, (_, i) => ({ nodeIds: [slateRow().nodes[0].options.id], narrative: `Step ${i + 1}`, duration: 3000 })) })
  const ask = async (path) => { const { status, body } = await call(`/api/v1/slates/Plan1/${path}`, token); assert.equal(status, 200, JSON.stringify(body)) }
  await ask('export?format=png&scale=1')
  await ask('export?format=pdf&layout=tiled')
  deck(12); await ask('presentation/export?format=pdf')
  deck(13); await ask('presentation/export?format=pdf')
  world.slates[0].nodes[0].options.kept = 'a'.repeat(300_000)
  await ask('export?format=png&scale=1')
  assert.deepEqual(asked, [true, false, true, false, false])
  assert.match(app('server/actions/infographics/export.mjs'), /runExport\(principal, deps, [^\n]*\{ slate \}\)/)
  // what waits for Canva inside its turn, or may turn out to be a presentation, is no small one
  assert.match(app('server/actions/infographics/canva.mjs'), /runExport\(principal, deps, [^\n]*svg: input\.svg \}\)\)\n/)
  assert.match(app('server/actions/slate-canva.mjs'), /slate: format === 'graphic' \|\| recordOf\(slate\) \? slate : null,/)
})

test('a design\'s PDF counts by its pages; as a picture, or as the whole slate on one page, it is one', () => {
  const page = (i) => ({ options: { id: `p${i}`, text: '', xPos: i * 1000, yPos: 0, width: 816, height: 1056, page: { size: 'letter' } } })
  const design = { options: {}, nodes: Array.from({ length: 13 }, (_, i) => page(i)) }
  const was = process.env.SLATEBOX_DESIGN
  process.env.SLATEBOX_DESIGN = '1'
  try {
    const cases = [[{ format: 'pdf', layout: 'fit' }, 13], [{ format: 'pdf', layout: 'fit', whole: true }, 1], [{ format: 'png' }, 1], [{ format: 'pdf', layout: 'tiled' }, Infinity], [{ format: 'png', layout: 'tiled' }, 1]]
    assert.deepEqual(cases.map(([how]) => pagesOfFile(design, how)), cases.map(([, pages]) => pages))
    process.env.SLATEBOX_DESIGN = '0'
    assert.equal(pagesOfFile(design, { format: 'pdf', layout: 'fit' }), 1, 'no design studio here: the whole slate')
  } finally { if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was }
})

test('one time budget per export: a slow renderer stops a tiled PDF when the budget is spent, not page by page for minutes', async () => {
  const picture = slateViewModel(slateRow())
  const far = { ...picture, nodes: [...picture.nodes, { ...picture.nodes[1], id: 'far', x: 6000, y: 4000 }] }
  let calls = 0
  let clock = 0
  const asked = []
  const render = async (_svg, opts) => {
    calls += 1
    asked.push(opts)
    clock += 400 // each page takes 400 ms
    return { png: await png1() }
  }
  await assert.rejects(
    exportSlateFile(far, { format: 'pdf', layout: 'tiled', render, now: () => clock, deadline: 1000 }),
    (e) => e instanceof ExportError && e.status === 503 && e.code === 'too_slow'
  )
  assert.ok(calls <= 3, `stopped after ${calls} pages`)
  assert.ok(asked.every((o) => o.timeoutMs <= 1000 && o.waitMs <= 1000), 'no page may run or wait past the budget')
})

test('the renderer busy, failing or timing out midway through tiles: 503, and no more pages are drawn', async () => {
  const picture = slateViewModel(slateRow())
  const far = { ...picture, nodes: [...picture.nodes, { ...picture.nodes[1], id: 'far', x: 6000, y: 4000 }] }
  for (const code of ['busy', 'timeout', 'failed']) {
    let calls = 0
    const render = async () => {
      calls += 1
      if (calls >= 2) throw new SvgRenderError(code, 'no')
      return { png: await png1() }
    }
    // out of time, the page is tried once more at a smaller size, and then the slate is said to be too heavy
    await assert.rejects(exportSlateFile(far, { format: 'pdf', layout: 'tiled', render }), (e) => e.status === 503 && e.code === (code === 'timeout' ? 'too_slow' : 'busy'))
    assert.equal(calls, code === 'timeout' ? 3 : 2, code)
  }
})

test('past 12 MB a PDF stops at once (413), before drawing the rest of its pages', async () => {
  const picture = slateViewModel(slateRow())
  const far = { ...picture, nodes: [...picture.nodes, { ...picture.nodes[1], id: 'far', x: 6000, y: 4000 }] }
  let calls = 0
  const big = new Uint8Array(Math.ceil(MAX_FILE_BYTES / 2) + 1)
  big.set([0xff, 0xd8, 0xff])
  const render = async () => { calls += 1; return { png: big } }
  await assert.rejects(exportSlateFile(far, { format: 'pdf', layout: 'tiled', render }), (e) => e.status === 413 && e.code === 'too_large' && e.details.drawn === 2)
  assert.equal(calls, 2)
  // A single picture past 12 MB (a PNG) is 413 too.
  const huge = async () => ({ png: new Uint8Array(MAX_FILE_BYTES + 1), width: 1, height: 1 })
  await assert.rejects(exportSlateFile(picture, { format: 'png', scale: 1, render: huge }), (e) => e.status === 413)
})

test('a tile draws only the notes and lines that cross it; a PDF\'s pages stay inside one pixel budget, as JPEGs', async () => {
  const picture = slateViewModel(slateRow())
  const svg = slateSvg(picture, { frame: { x: 380, y: 280, width: 260, height: 160 } })
  assert.match(svg, /<polygon points="500,300 600,350 500,400 400,350"/, 'the note on the tile')
  assert.doesNotMatch(svg, /<rect x="0" y="0" width="200" height="100" rx="2" fill="#e2f0d9"/, 'a note off the tile is not drawn')
  assert.doesNotMatch(svg, /<path d="M200,50 C300,50/, 'a line off the tile is not drawn')
  // The whole slate still draws all of it.
  assert.match(slateSvg(picture), /fill="#e2f0d9"/)
  const pages = tilePages({ x: 0, y: 0, width: 40000, height: 30000 }, { paper: 'letter' }).pages
  const total = (ps) => ps.reduce((sum, p) => sum + p.frame.width * p.pixelScale * p.frame.height * p.pixelScale, 0)
  assert.ok(total(pages) > PDF_PIXEL_BUDGET)
  assert.ok(total(withinPixelBudget(pages)) <= PDF_PIXEL_BUDGET * 1.0001)
  const small = [fitPage({ x: 0, y: 0, width: 600, height: 400 })]
  assert.equal(withinPixelBudget(small), small)
  // The real renderer hands PDF pages back as JPEGs, which the PDF takes as they are (DCTDecode).
  const made = await exportSlateFile(picture, { format: 'pdf', layout: 'fit' })
  assert.match(Buffer.from(made.bytes).toString('latin1'), /\/DCTDecode/)
})

test('tiles drawn smaller than true size say so (warnings, and the dialog\'s note)', async () => {
  const picture = slateViewModel(slateRow())
  const vast = { ...picture, nodes: [...picture.nodes, { ...picture.nodes[1], id: 'far', x: 40000, y: 30000 }] }
  const render = async () => ({ png: await png1() })
  const made = await exportSlateFile(vast, { format: 'pdf', layout: 'tiled', render })
  assert.ok(made.pages <= MAX_TILES)
  assert.ok(made.warnings.includes(SMALLER_TILES_NOTE))
  assert.equal(SMALLER_TILES_NOTE, 'Too large for 48 pages at true size: saved smaller.')
  const fits = await exportSlateFile(picture, { format: 'pdf', layout: 'tiled', render })
  assert.ok(!fits.warnings.includes(SMALLER_TILES_NOTE))
})

test('a PNG\'s file name carries the scale drawn, never the scale asked', async () => {
  const vast = { name: 'Vast', nodes: [{ ...slateViewModel(slateRow()).nodes[0], w: 4000, h: 3000 }], lines: [] }
  const render = async () => ({ png: await png1(), width: 1, height: 1 })
  const made = await exportSlateFile(vast, { format: 'png', scale: 4, name: 'Launch plan', shareId: 'Plan1', render })
  assert.equal(made.scale, 1)
  assert.equal(made.fileName, 'launch_plan_Plan1.png')
  const mid = { name: 'Mid', nodes: [{ ...vast.nodes[0], w: 2500, h: 1490 }], lines: [] }
  const two = await exportSlateFile(mid, { format: 'png', scale: 4, name: 'Launch plan', shareId: 'Plan1', render })
  assert.equal(two.scale, 2)
  assert.equal(two.fileName, 'launch_plan_2x_Plan1.png')
  const tiny = await exportSlateFile({ name: 'T', nodes: [{ ...vast.nodes[0], w: 40000, h: 40000 }], lines: [] }, { format: 'png', scale: 2, shareId: 'Plan1', render })
  assert.ok(tiny.scale < 1)
  assert.equal(tiny.fileName, 'slate_Plan1.png')
})

test('a name with no ASCII letters falls back to "slate" and the download address still takes it', async () => {
  assert.equal(exportFileName('日本語の計画', 'Plan1', 'pdf'), 'slate_Plan1.pdf')
  assert.equal(exportFileName('🚀🚀', '', 'png', '2x'), 'slate_2x.png')
  const files = createExportFiles({ collection: memoryDriverCollection(), now: () => 0 })
  const { ticket } = await files.put({ userId: 'owner', tokenId: 't', shareId: 'Plan1', fileName: exportFileName('日本語', 'Plan1', 'pdf'), mimeType: 'application/pdf', bytes: new Uint8Array(2) })
  assert.ok(await files.get(ticket, 'slate_Plan1.pdf'))
})

test('the browser and the server pick the same deck: the newest with steps, never an empty newest one', async (t) => {
  const steps = [{ nodeIds: ['a'], narrative: 'Plan' }]
  const empty = { _id: 'new', name: 'Empty', viewpoints: [], version: 3 }
  const older = { _id: 'old', name: 'Older deck', viewpoints: steps, version: 2 }
  const deps = {
    latestPresentation: async (_s, _u, opts) => (opts?.withSteps ? older : empty),
    publishedPresentation: async () => null,
  }
  assert.equal((await playedDeckOf(deps, 'Plan1', { userId: 'owner' }, { userId: 'owner' }, { withSteps: true }))._id, 'old')
  assert.equal((await playedDeckOf(deps, 'Plan1', { userId: 'owner' }, { userId: 'owner' }))._id, 'new', 'presentations.get still reads the latest')
  // A store that ignores withSteps still never hands an empty deck to the export.
  const naive = { latestPresentation: async () => empty, publishedPresentation: async () => ({ ...older, _id: 'pub', userId: 'owner', isPublished: true }) }
  assert.equal((await playedDeckOf(naive, 'Plan1', { userId: 'owner' }, { userId: 'owner' }, { withSteps: true }))._id, 'pub')
  // Through the action: an empty newest deck exports the one with steps, not a 422.
  world.deps.latestPresentation = async (shareId, userId, opts) => (opts?.withSteps ? { ...older, name: 'Launch deck' } : empty)
  const call = await serveAllWith(t, world.registry)
  const { token } = await world.mint()
  const res = await call('/api/v1/slates/Plan1/presentation/export', token)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.pages, 1)
})

test('people: the browser caps a PNG by its area too, and an empty picture is said, never saved', async () => {
  const { drawableScale: browserScale, drawnDataUrl, MAX_PNG_PIXELS } = await import('../web/app/imports/ui/components/slate/slatePdf.js')
  // 3000 × 3000 at 4x is 12000 px a side (under 16k) but 144 million pixels: 2x (36 million) it is.
  assert.equal(browserScale({ x: 0, y: 0, width: 3000, height: 3000 }, 4), 2)
  const s = browserScale({ x: 0, y: 0, width: 12000, height: 12000 }, 1)
  assert.ok(s < 1 && 12000 * s * 12000 * s <= MAX_PNG_PIXELS)
  assert.equal(drawnDataUrl('data:,'), null)
  assert.equal(drawnDataUrl(''), null)
  assert.equal(drawnDataUrl(undefined), null)
  assert.ok(drawnDataUrl('data:image/png;base64,' + 'A'.repeat(64)))
  const panel = app('imports/ui/components/slate/SlateExport.jsx')
  assert.match(panel, /if \(!drawnDataUrl\(dataUrl\)\) \{\s*msg\('The PNG could not be drawn at this size\. Try a smaller size\.'\)/)
  assert.match(panel, /dl\.download = fileName\('png', Number\.isInteger\(scale\) && scale > 1 \? `\$\{scale\}x` : ''\)/, 'named for the scale drawn')
  assert.match(panel, /Saved it at \$\{scaleWord\(scale\)\}/)
  // The picture's promise reaches the dialog, so a failed picture ends the wait (slatePng always settles).
  assert.match(app('imports/ui/pages/Canvas.jsx'), /if \(type === 'png'\) return slatePng\(s, opts, cb\)/)
})

test('people: the dialog labels Paper, says how far a PDF is, and holds every download while one is made', () => {
  const panel = app('imports/ui/components/slate/SlateExport.jsx')
  // Restated (2026-12-01): the cards are ExportCards.jsx; a label names its choice for a screen reader.
  // Restated (2026-12-04): every Download is one helper and every menu one MenuButton, each waiting on busy
  // (the rendered dialog with busy has every button disabled: presentation-slides.test.mjs).
  const cards = app('imports/ui/components/slate/ExportCards.jsx')
  assert.match(cards, /<Choice label="Paper" disabled=\{busy\} value=\{paper\}/)
  assert.match(cards, /<Typography id=\{id\} variant="caption" component="div"[^>]*>\{label\}<\/Typography>\s*<ToggleButtonGroup[^>]*aria-labelledby=\{id\}/)
  assert.match(cards, /aria-busy=\{busy\}/)
  assert.match(panel, /setProgress\(`Making page \$\{n\} of \$\{total\}…`\)/)
  assert.match(cards, /role="status" aria-live="polite"/)
  assert.match(cards, /<Button variant=\{main \? 'contained' : 'outlined'\} color="secondary" size="small" disableElevation disabled=\{busy\}/)
  for (const marker of ['data-export-png', 'data-export-pdf'])
    assert.match(cards, new RegExp(`\\{download\\('[A-Za-z]+', \\{ '${marker}': ''`), marker)
  // Restated (2026-12-28): SVG and PowerPoint come in two kinds each, so their Download is a menu; it waits the same way.
  for (const marker of ['data-export-svg', 'data-export-pptx'])
    assert.match(cards, new RegExp(`<MenuButton busy=\\{busy\\}( main=\\{[^}]*\\})? label="Download [A-Za-z]+" menuLabel="[A-Za-z]+" attrs=\\{\\{ '${marker}': ''`), marker)
  assert.match(cards, /ref: anchor, disabled: busy, 'aria-haspopup': 'menu'/, 'the More and diagram menu buttons wait')
  assert.match(cards, /<MenuItem key=\{item\.key\} disabled=\{busy\}/, 'and so does each menu item')
  assert.equal((cards.match(/<Choice label="[^"]+" disabled=\{busy\}/g) || []).length, 3, 'the three options')
  assert.match(panel, /if \(made\.trueSize === false\) msg\(SMALLER_TILES_NOTE, `\$\{saved\} \$\{gray\}`\.trim\(\)\)/)
  // no propTypes or defaultProps (React 19 ignores both on a function component): defaults are parameters
  assert.doesNotMatch(panel, /SlateExport\.(propTypes|defaultProps)/)
})

test('people: a tiled browser PDF reports its pages as it goes and whether it is true size (a stand-in engine)', async () => {
  const { slatePdfBytes } = await import('../web/app/imports/ui/components/slate/slatePdf.js')
  const tiny = await png1()
  const engine = {
    svg: () => '<svg viewBox="0 0 40000 30000" width="40000" height="30000"></svg>',
    png: async () => new Blob([tiny]),
  }
  const seen = []
  const made = await slatePdfBytes(engine, { layout: 'tiled', paper: 'a4', onPage: (n, total) => seen.push([n, total]) })
  assert.equal(made.trueSize, false)
  assert.equal(seen.length, made.pages)
  assert.deepEqual(seen[0], [1, made.pages])
  const empty = { ...engine, png: async () => new Blob([]) }
  await assert.rejects(slatePdfBytes(empty, { layout: 'fit' }), /could not be drawn/)
})

// ─── Diagram files (gap W2.6, 2026-11-30) ──────────────────────────────
// export_slate also writes draw.io, Excalidraw and Mermaid files (imports/api/common/diagram-export),
// the formats Slatebox imports: kept under a download address like any export, and small enough
// ones in the answer too (text), for an agent to commit to a repository. Free for every reader.

test('export_slate writes a draw.io, Excalidraw or Mermaid file: an attachment to download, and its text in the answer', async (t) => {
  const call = await serveAllWith(t, world.registry)
  const { token } = await world.mint()
  const kinds = [
    ['drawio', 'launch_plan_Plan1.drawio', 'application/vnd.jgraph.mxfile', /^<mxfile host="Slatebox"/],
    ['excalidraw', 'launch_plan_Plan1.excalidraw', 'application/vnd.excalidraw+json', /^\{\n {2}"type": "excalidraw"/],
    ['mermaid', 'launch_plan_Plan1.mmd', 'text/plain; charset=utf-8', /flowchart LR\n/],
  ]
  for (const [format, fileName, type, head] of kinds) {
    const res = await call(`/api/v1/slates/Plan1/export?format=${format}`, token)
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.equal(res.body.format, format)
    assert.equal(res.body.fileName, fileName)
    assert.equal(res.body.notes, 4)
    assert.equal(res.body.lines, 1)
    assert.match(res.body.text, head)
    const file = await call(localPath(res.body.url))
    assert.equal(file.status, 200)
    // (the test's fetch reads a JSON type as JSON: the Excalidraw file comes back parsed)
    if (format === 'excalidraw') assert.deepEqual(file.body, JSON.parse(res.body.text), 'the file is the text')
    else {
      assert.equal(file.body.toString('utf8'), res.body.text, 'the file is the text')
      assert.equal(file.body.length, res.body.size)
    }
    assert.equal(Buffer.byteLength(res.body.text), res.body.size)
    assert.equal(file.headers.get('content-type'), type)
    assert.equal(file.headers.get('content-disposition'), `attachment; filename="${fileName}"`)
    assert.equal(file.headers.get('x-content-type-options'), 'nosniff')
    assert.match(file.headers.get('content-security-policy'), /sandbox/)
  }
  // What a drawing file leaves out is said.
  const drawio = await call('/api/v1/slates/Plan1/export?format=drawio', token)
  assert.match(drawio.body.warnings.join(' '), /picture/)
  // People's words are text in the file, never markup.
  assert.match(drawio.body.text, /value="Plan the &amp;lt;launch&amp;gt; &amp;amp; ship"/)
})

test('a diagram file never waits for the renderer\'s lane, still counts as an export, and an empty slate is a plain refusal', async (t) => {
  // The renderer's lane is full (every exporter refused): a diagram file is text and is written anyway.
  world.deps.exportLane = { run: async () => { throw new ExportError(503, 'busy', 'busy') } }
  const call = await serveAllWith(t, world.registry)
  const { token } = await world.mint()
  assert.equal((await call('/api/v1/slates/Plan1/export?format=excalidraw', token)).status, 200)
  assert.equal((await call('/api/v1/slates/Plan1/export?format=png', token)).status, 503, 'a picture still takes the lane')
  const keys = []
  const counted = { exportQuota: { take: async (key) => (keys.push(key), { allowed: false, retryAfter: 60 }) } }
  await assert.rejects(runExport({ userId: 'owner', tokenId: 't' }, counted, () => 'never', { drawn: false }), (e) => e.status === 429 && e.code === 'rate_limited')
  assert.deepEqual(keys, ['export:owner'])
  world.slates[0].nodes = []
  const empty = await call('/api/v1/slates/Plan1/export?format=drawio', token)
  assert.equal(empty.status, 422)
  assert.equal(empty.body.error.code, 'diagram_empty')
})

test('a reader the slate is shared with may download its diagram files; the format list is one enum everywhere', async (t) => {
  const call = await serveAllWith(t, world.registry)
  const { token } = await world.mint(['slates:read'], 'reader')
  assert.equal((await call('/api/v1/slates/Plan1/export?format=drawio', token)).status, 200)
  const action = world.registry.get('exports.slate')
  assert.deepEqual(action.input.properties.format.enum, ['pdf', 'png', 'svg', 'drawio', 'excalidraw', 'mermaid'])
  assert.match(action.tool.description, /draw\.io, Excalidraw or Mermaid file/)
  assert.deepEqual(world.registry.get('audit.recordDownload').input.properties.format.enum, ['png', 'svg', 'pdf', 'pptx', 'drawio', 'excalidraw', 'mermaid', 'mp4'])
})

test('people: Export saves a draw.io or an Excalidraw file of the slate as it is, written in the browser, and notes the download', () => {
  const panel = app('imports/ui/components/slate/SlateExport.jsx')
  assert.match(panel, /import \{ slateToDiagram \} from '..\/..\/..\/api\/common\/diagram-export\/index\.mjs'/)
  // Restated (2026-12-29): with the notes its boards draw, and without those a board still hides (scripts/export-board-files.test.mjs, hidden-answers.test.mjs).
  assert.match(panel, /slateToDiagram\(\{ \.\.\.notesForFile\(engine\(\)\), shareId: slate\?\.shareId \}, format\)/)
  assert.match(panel, /noteDownload\(slate\?\.shareId, format\)/)
  // Restated (2026-12-01): the buttons sit in the "Open in another tool" card (ExportCards.jsx).
  // Restated (2026-12-04): they are the Diagram tools row's one menu.
  assert.match(panel, /onDiagram=\{downloadDiagram\}/)
  const cards = app('imports/ui/components/slate/ExportCards.jsx')
  assert.match(cards, /Object\.freeze\(\{ key: 'drawio', primary: 'draw\.io file' \}\)/)
  assert.match(cards, /Object\.freeze\(\{ key: 'excalidraw', primary: 'Excalidraw file' \}\)/)
  assert.match(cards, /attrs: \{ \[`data-export-\$\{item\.key\}`\]: '' \},\n\s+run: item\.key === 'mermaid' \? onMermaid : \(\) => onDiagram\(item\.key\)/)
})

// ─── Long words and large slates ───────────────────────────────────────

const LONG_WORDS = {
  address: 'https://example.com/a/long/path-that-goes-on?with=many&parts=of-it&'.repeat(10).slice(0, 600),
  japanese: '長い文章がここにありますので折り返しが必要です'.repeat(30).slice(0, 600),
  letter: 'W'.repeat(600),
}

test('a line with letters that have no width of their own is the longest that fits, as ever', () => {
  // an accent alone is measured as one letter, after a letter as none
  const width = (t) => (/^\u0301+$/.test(t) ? t.length * 9 : t.replace(/\u0301/g, '').length * 9)
  assert.deepEqual(wrapWords('\u0301\u0301office', 10, width), ['\u0301\u0301o', 'f', 'f', 'i', 'c', 'e'])
  // (the two accents are one letter as people see them, so they stay together)
  assert.deepEqual(wrapWords('n \u0301\u0301', 10, width), ['n', '\u0301\u0301'])
})

test('a word far longer than its note is cut where the last letter fits, and little of it is measured', () => {
  for (const [name, word] of Object.entries(LONG_WORDS)) {
    for (const maxWidth of [1, 9, 84, 700]) {
      let measured = 0
      const wide = (t) => [...t].reduce((n, c) => n + (c > '⺀' ? 16 : 9), 0)
      const lines = wrapWords(word, maxWidth, (t) => { measured += t.length; return wide(t) })
      assert.equal(lines.join(''), word, `${name}: every letter is kept, in order`)
      lines.forEach((line, i) => {
        assert.ok(line.length === 1 || wide(line) <= maxWidth, `${name}: a line fits`)
        if (i < lines.length - 1) assert.ok(wide(line + lines[i + 1][0]) > maxWidth, `${name}: no line could take one letter more`)
      })
      assert.ok(measured < 100 * word.length, `${name} at ${maxWidth}: ${measured} letters measured for ${word.length}`)
    }
  }
})

// Restated (2026-12-22): a note's words are never cut short now (note-words.mjs), so there are no lines a note has no room for.
test('a long word and a long line of short words are measured little', () => {
  let measured = 0
  const width = (t) => { measured += t.length; return t.length * 9 }
  for (const [name, text] of Object.entries(LONG_WORDS)) {
    measured = 0
    const font = { width: (t) => width(t) / 16, space: 0.3, ascent: 0.9, descent: 0.2 }
    const laid = layoutNote({ id: 'n', x: 0, y: 0, w: 100, h: 60, text, fontSize: 16, alignX: 'middle', alignY: 'middle', shape: 'rectangle' }, () => font)
    assert.equal(laid.lines.map((line) => line.text).join(''), text, `${name}: every letter is kept, in order`)
    assert.ok(measured < 30 * text.length, `${name}: ${measured} letters measured for ${text.length}`)
  }
  measured = 0
  assert.deepEqual(wrapWords('a '.repeat(300), 1e6, width), ['a '.repeat(300).trim()])
  assert.ok(measured < 6000, `${measured} letters measured for one line of 599`)
})

test('no line of a note is ever left out of an export for how many there are', () => {
  // (restated 2026-12-22: nor for how small the note is, which grows for its words as it does on the canvas)
  const drawn = (text, options) => {
    const picture = slateViewModel({ ...slateRow(), nodes: [note('n', text, 0, 0, options)] })
    const { lines } = layoutOf(picture.nodes[0])
    assert.equal((slateSvg(picture).match(/<path /g) || []).length, lines.length, 'each line laid out is drawn')
    return lines.map((line) => line.text)
  }
  const letters = drawn(LONG_WORDS.letter, { width: 20, height: 20000, fontSize: 24 })
  assert.deepEqual([letters.length, letters.join('')], [600, LONG_WORDS.letter], 'a letter a line')
  assert.equal(drawn('a\n'.repeat(300), { width: 200, height: 9000 }).length, 300)
  assert.equal(drawn(LONG_WORDS.address, { width: 100, height: 60 }).join(''), LONG_WORDS.address)
})

const longSlate = (count, extra) => slateViewModel({
  ...slateRow(),
  nodes: Array.from({ length: count }, (_, i) => note(`n${i}`, LONG_WORDS.address, (i % 20) * 220, Math.floor(i / 20) * 120, extra)),
})

test('the pages of a file draw a note once, and each page is the picture it would be alone', async () => {
  // (raw: the looks for a page's words, slate-words.test.mjs)
  const made = async (count, options) => {
    const picture = longSlate(60), pages = []
    let read = 0, looks = 0
    for (const node of picture.nodes) {
      const { text } = node
      Object.defineProperty(node, 'text', { get: () => { read += 1; return text } })
    }
    const render = async (svg, { raw }) => { if (raw) { looks += 1; throw new Error('no looks here') } pages.push(svg); return { png: await png1() } }
    const steps = Array.from({ length: count }, (_, i) => ({ box: { x: (i % 12) * 100, y: 0, width: 900, height: 500 }, fill: 0.9, hide: i % 2 ? ['n0'] : [] }))
    await exportDeckFile(picture, steps, { render, ...options })
    // (the notes at the right edge are whole on no step's page: whole-notes.test.mjs has them on one more)
    assert.equal(pages.length, count + 1)
    return { pages, steps, read, looks }
  }
  const slides = await made(12, { format: 'pptx', buildPptx: async () => new Uint8Array(1) })
  assert.ok(slides.read <= 3 * 60, `${slides.read} looks at the words of 60 notes for 12 pages`)
  assert.equal(slides.looks, 0)
  // a PDF lays the words over its pages too: a few more looks at each note, however many pages show it
  const { pages, steps, read, looks } = await made(12), longer = await made(24)
  assert.ok(looks > 0)
  assert.ok(read <= 6 * 60, `${read} looks at the words of 60 notes for 12 pages`)
  assert.ok(longer.read <= 6 * 60, `${longer.read} looks at the words of 60 notes for 24 pages`)
  assert.deepEqual(slides.pages, pages)
  const alone = []
  // (drawn first, with nothing kept from another page; the other steps come along: which notes a page may show depends on them)
  for (const step of steps) { const own = []; await exportDeckFile(longSlate(60), [step, ...steps.filter((other) => other !== step)], { render: async (svg, { raw }) => { if (raw) throw new Error('no looks here'); own.push(svg); return { png: await png1() } } }); alone.push(own[0]) }
  const drawn = (svg) => svg.slice(svg.indexOf('<g>'))
  assert.deepEqual(pages.slice(0, -1).map(drawn), alone.map(drawn))
})

test('others are answered between the pages of a file too', async () => {
  const picture = longSlate(1)
  let clock = 0
  const pauses = []
  const real = performance.now
  performance.now = () => clock
  try {
    setImmediate(function count() { pauses.push(clock); if (pauses.length < 400) setImmediate(count) })
    const png = await png1()
    await exportDeckFile(picture, Array.from({ length: 10 }, () => ({ box: null, fill: 0.9 })), { render: async () => { clock += 15; return { png } } })
  } finally { performance.now = real }
  assert.ok(new Set(pauses.filter((at) => at > 0 && at < 150)).size >= 3, 'pages of 15 ms each, and others looked at every other page')
})

test('others are answered while a large slate is drawn, and the drawing is the one made at once', async () => {
  const picture = longSlate(400) // (200 are drawn within one turn by a machine that is warm)
  let answered = 0
  let over = false
  const others = () => { answered += 1; if (!over) setImmediate(others) }
  setImmediate(others)
  const made = await exportSlateFile(picture, { format: 'svg' }).finally(() => { over = true })
  assert.ok(answered > 1, `${answered} others answered`)
  assert.equal(Buffer.from(made.bytes).toString(), slateSvg(picture, { frame: pictureBounds(picture) }))
})

test('a drawing that takes longer than the export has stops there, in the export\'s own words', async () => {
  const picture = longSlate(200)
  let asked = 0
  let drawn = 0
  const opts = { now: () => (asked += 1), deadline: 40, render: async () => { drawn += 1; return { png: await png1() } } }
  for (const format of ['svg', 'png', 'pdf']) {
    asked = 0
    await assert.rejects(exportSlateFile(picture, { ...opts, format }), (e) => e instanceof ExportError && e.status === 503 && e.code === 'too_slow')
    assert.ok(asked < 60, `${format}: stopped at once`)
  }
  assert.equal(drawn, 0)
})

test('a drawing larger than any file handed out stops there, long before all of it is made', async () => {
  const picture = longSlate(1500, { width: 40, height: 20000, fontSize: 4 })
  let seen = 0
  picture.nodes.forEach((node) => { const { id } = node; Object.defineProperty(node, 'fill', { get: () => { seen += 1; return id && null } }) })
  await assert.rejects(exportSlateFile(picture, { format: 'svg' }), (e) => e instanceof ExportError && e.status === 413 && e.code === 'too_large')
  assert.ok(seen < 700, `${seen} looks at the notes' colors for 1,500 notes`)
})

test('an infographic and Save to Canva draw in turns too, until the export\'s own deadline', async () => {
  const picture = longSlate(3)
  assert.equal(await infographicDrawing({}, Infinity).slateSvg(picture, {}), slateSvg(picture))
  await assert.rejects(infographicDrawing({}, Date.now() - 1).slateSvg(picture, {}), (e) => e.code === 'too_slow')
  for (const file of ['infographics/export.mjs', 'infographics/canva.mjs'])
    assert.match(app(`server/actions/${file}`), /infographicDrawing\(deps, deadline, principal\.userId\)/, file)
  // (any other slate's file to Canva is the editable one: slate-editable.mjs)
  assert.match(app('server/actions/slate-canva.mjs'), /editablePptxOf\(slate, deps, \{ deadline, who: principal\.userId/)
  assert.match(app('server/actions/slate-editable.mjs'), /infographicDrawing\(deps, deadline, who\)/)
})

// ─── Emoji and other letters of several parts ──────────────────────────

test('a word is cut between letters as people see them, never inside one', () => {
  const width = (t) => t.length * 9
  assert.deepEqual(wrapWords('❤️❤️❤️', 10, width), ['❤️', '❤️', '❤️'])
  assert.deepEqual(wrapWords('ab👩‍👩‍👧‍👦cd', 20, width), ['ab', '👩‍👩‍👧‍👦', 'cd'])
  assert.deepEqual(wrapWords('3️⃣👍🏽', 10, width), ['3️⃣', '👍🏽'])
  assert.deepEqual(wrapWords('🚀🚀🚀🚀', 40, width), ['🚀🚀', '🚀🚀'])
  // one "letter" of hundreds of parts is taken apart: it can fill no line past the note
  const chain = wrapWords('👩' + '\u200D👩'.repeat(150), 40, width)
  assert.ok(chain.length > 50 && chain.every((line) => line.length <= 5))
})

test('one odd text never fails an export: a slate with it is drawn, all its other words too', async () => {
  const beside = note('beside', 'Ship it', 700, 0)
  const joined = (label) => [{ ...note('a', 'Plan', 0, 0), relationships: { associations: [{ id: 'l', parentId: 'a', childId: 'beside', label }] } }]
  const slates = {
    'the second half of an emoji as a word': [note('a', 'Done \uFE0F today', 0, 0)],
    'and as all of a note': [note('a', '\uFE0F', 0, 0)],
    'and as a label': joined('\uFE0F'),
    'a heart wider than its note': [note('a', '❤️', 0, 0, { width: 36, height: 140, fontSize: 48 })],
    'a keycap wider than its note': [note('a', '3️⃣', 0, 0, { width: 60, height: 300, fontSize: 90 })],
    'a letter no SVG may hold in an id': [note('a\u0001', 'Plan', 0, 0)],
  }
  const words = (svg) => svg.slice(svg.indexOf('data-note="beside"'))
  const expected = words(slateSvg(slateViewModel({ ...slateRow(), nodes: [beside] })))
  for (const [name, nodes] of Object.entries(slates)) {
    for (const format of ['svg', 'png', 'pdf']) {
      const made = await exportSlateFile(slateViewModel({ ...slateRow(), options: { name: 'a\u0001b' }, nodes: [...nodes, beside] }), { format, scale: 1 })
      assert.ok(made.bytes.length > 0, `${name}: ${format}`)
      if (format === 'svg') assert.equal(words(Buffer.from(made.bytes).toString()), expected, `${name}: the note beside it`)
    }
  }
})

// The fonts a note's words are drawn with (note-fonts.mjs) and a label's (presentationCard.mjs), both failing at one word.
async function withoutSecret(run) {
  const { Font } = webApp('opentype.js')
  const { openSync } = await import(new URL('../web/app/node_modules/fontkit/dist/module.mjs', import.meta.url))
  let shaper = openSync(webApp.resolve('@fontsource/roboto/files/roboto-latin-400-normal.woff'))
  while (!Object.hasOwn(shaper, 'layout')) shaper = Object.getPrototypeOf(shaper)
  const { getPath } = Font.prototype
  const { layout } = shaper
  const failing = (draw) => function (text, ...rest) { if (/Secret/.test(text)) throw new Error('no such glyph'); return draw.call(this, text, ...rest) }
  Font.prototype.getPath = failing(getPath)
  shaper.layout = failing(layout)
  try { return await run() } finally {
    Font.prototype.getPath = getPath
    shaper.layout = layout
  }
}

test('words the font code cannot draw are left out alone: the export says in which note, the log why, never the words', async (t) => {
  const said = []
  t.mock.method(console, 'warn', (...parts) => said.push(parts.join(' ')))
  const row = { ...slateRow(), nodes: [note('bad', 'Secret plan', 0, 0, {}), { ...note('fine', 'Ship it', 300, 0), relationships: { associations: [{ id: 'l', parentId: 'fine', childId: 'bad', label: 'Secret line' }] } }] }
  const steps = Array.from({ length: 3 }, () => ({ box: null, fill: 0.9 }))
  const render = async () => ({ png: await png1() })
  await withoutSecret(async () => {
    for (const make of [(p) => exportSlateFile(p, { format: 'svg' }), (p) => exportSlateFile(p, { format: 'png', render }), (p) => exportSlateFile(p, { render }), (p) => exportDeckFile(p, steps, { render })]) {
      for (const read of [slateViewModel, slatePicture]) {
        said.length = 0
        const picture = await read(row)
        const made = await make(picture)
        // (this renderer's one dot is no look at a page: its PDF has no words to select, and says that too)
        const alone = made.mimeType === 'application/pdf' ? ['The words in this PDF are part of the picture: they cannot be selected, searched or read aloud.'] : []
        assert.deepEqual(made.warnings, ['Some words could not be drawn and were left out, in 2 notes or lines (bad, l).', ...alone])
        assert.equal(said.length, 1, 'one line in the log for one export')
        assert.match(said[0], /"bad": no such glyph/)
        assert.doesNotMatch(said[0], /Secret/)
        assert.match(slateSvg(picture), /data-note="bad">.*<path d="M[^"]{50}/, 'its other word is drawn')
      }
    }
  })
  assert.deepEqual((await exportSlateFile(slateViewModel(slateRow()), { format: 'svg' })).warnings.filter((w) => /could not be drawn/.test(w)), [])
})

test('reading a slate and its drawings is part of the export\'s time: past it nothing more is read', async () => {
  const slate = { ...slateRow(), nodes: Array.from({ length: 300 }, (_, i) => note(`n${i}`, LONG_WORDS.address, (i % 20) * 220, Math.floor(i / 20) * 120)) }
  let asked = 0
  const pause = exportTurns({ deadline: 40, now: () => (asked += 1), pause: async () => {} })
  await assert.rejects(slatePicture(slate, undefined, { pause }), (e) => e instanceof ExportError && e.code === 'too_slow')
  assert.equal(asked, 40, 'stopped at once')
  await assert.rejects(makeSlateFile(slate, { format: 'svg', deadline: Date.now() - 1 }), (e) => e instanceof ExportError && e.code === 'too_slow')
  await assert.rejects(infographicDrawing({}, Date.now() - 1).picture(slate), (e) => e.code === 'too_slow')
  // a presentation's file too: a slate whose time is up is not read to its end first
  let read = 0
  const counted = { ...slate, nodes: slate.nodes.map((node) => ({ ...node, options: Object.defineProperty({ ...node.options }, 'svgContent', { enumerable: true, get: () => { read += 1; return undefined } }) })) }
  const deck = async (deadline) => {
    read = 0
    await makeDeckFile({}, { renderSvgToPng: async () => ({ png: await png1() }) }, counted, { _id: 'p1', name: 'Launch deck', viewpoints: [{ nodeIds: ['n0'], narrative: 'Plan' }] }, 'pdf', deadline)
  }
  await deck(Infinity)
  const whole = read
  await assert.rejects(deck(Date.now() - 1), (e) => e instanceof ExportError && e.code === 'too_slow')
  assert.ok(read <= whole - counted.nodes.length, `${read} of ${whole} looks at its notes`)
})

test('a text cut to its longest ends in a whole emoji or none', () => {
  const picture = slateViewModel({ ...slateRow(), nodes: [note('a', 'x'.repeat(599) + '🚀🚀', 0, 0), note('b', 'x'.repeat(598) + '🚀🚀', 0, 0), note('c', 'half \uD83D', 0, 0)] })
  assert.deepEqual(picture.nodes.map((n) => n.text), ['x'.repeat(599), 'x'.repeat(598) + '🚀', 'half \uD83D'])
})

// ─── A note's box, edge and words each have their own opacity ──────────
// On the canvas (engine Node.ts) `opacity` is the box's, with its edge; the words have `textOpacity`. A plain text note is a
// box of opacity 0 around its words.

const LIBRARY = new URL('../self-host/rootfs/opt/slatebox/library-snapshot/packages/', import.meta.url)
const libraryNotes = (name) => {
  const found = []
  const look = (value) => {
    if (!value || typeof value !== 'object') return
    if (Array.isArray(value.nodes) && value.nodes.some((n) => n?.options)) found.push(value)
    else Object.values(value).forEach(look)
  }
  look(JSON.parse(readFileSync(new URL(name, LIBRARY), 'utf8')).content)
  return found
}
/** The notes of a picture whose words are not in its SVG, or are there but see-through. */
const wordsMissing = (slate) => {
  const picture = slateViewModel(slate)
  const drawn = new Map(slateSvg(picture).split('<g').join('\n<g').split(/(?=\n<g[^>]* data-note=")/).slice(1).map((part) => [/ data-note="([^"]*)"/.exec(part)[1], part]))
  return picture.nodes.filter((n) => n.text.trim() && !/^[\s\u200b]*$/.test(n.text)).filter((n) => {
    const part = drawn.get(n.id)
    return !part || !/<path [^>]*d="M/.test(part) || /<g[^>]* opacity="0"/.test(part)
  }).map((n) => n.id)
}

test('every note with words has them in the picture: the library\'s infographics, a course, a presentation, and the engine\'s own text note', () => {
  const names = readdirSync(LIBRARY).filter((name) => name.endsWith('.json'))
  const infographics = names.filter((name) => name.startsWith('builtin-infographic-'))
  assert.ok(infographics.length >= 16)
  const { applyPlanToJSON } = webApp('slateboxjs/operations')
  const drawings = [...infographics, 'builtin-course-accessibility-for-product-teams.slatebox.json'].map((name) => [name, libraryNotes(name)])
  drawings.push(['a presentation', [buildDeck(CATALOG_DECKS[0], applyPlanToJSON).slate]])
  for (const [name, slates] of drawings) {
    assert.ok(slates.length, name)
    assert.ok(slates.some((slate) => slate.nodes.some((n) => n.options.opacity === 0 && n.options.text)), `${name} has plain text notes`)
    for (const slate of slates) assert.deepEqual(wordsMissing(slate), [], name)
  }
  const { slate } = applyPlanToJSON({ options: {}, nodes: [] }, { message: 'x', operations: [{ kind: 'add_nodes', count: 1, ids: ['t'], preset: 'text', text: 'A heading' }] }, { userMessage: 'x', requireMatches: true })
  assert.equal(slate.nodes[0].options.opacity, 0)
  assert.deepEqual(wordsMissing(slate), [])
})

test('the box, its edge and the words each fade by their own number', async () => {
  const ink = async (look) => {
    const { bytes } = await exportSlateFile(slateViewModel({ options: {}, nodes: [note('a', 'Read me', 0, 0, { backgroundColor: '#ff0000', borderColor: '#0000ff', borderWidth: 10, foregroundColor: '#000000', fontSize: 40, ...look })] }), { format: 'png', scale: 1 })
    const data = await sharp(bytes).flatten({ background: '#fff' }).raw().toBuffer()
    const seen = { box: 0, edge: 0, words: 0 }
    for (let i = 0; i < data.length; i += 3) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
      if (r > 240 && g < 15 && b < 15) seen.box += 1
      if (b > 240 && r < 15 && g < 15) seen.edge += 1
      if (r < 15 && g < 15 && b < 15) seen.words += 1
    }
    return Object.keys(seen).filter((part) => seen[part] > 50).join(' ')
  }
  assert.equal(await ink({}), 'box edge words')
  assert.equal(await ink({ opacity: 0 }), 'words')
  assert.equal(await ink({ opacity: 0, borderOpacity: 1 }), 'words', 'the edge goes with its box')
  assert.equal(await ink({ borderOpacity: 0 }), 'box words')
  assert.equal(await ink({ textOpacity: 0 }), 'box edge')
  assert.equal(await ink({ opacity: 0.5 }), 'words')
})

test('a zero-width space takes no room and is not drawn', () => {
  const drawn = (text) => slateSvg(slateViewModel({ options: {}, nodes: [note('a', text, 0, 0, { width: 400, height: 200, fontFamily: 'Fraunces' })] }))
  assert.equal(drawn('One\n\u200b\nTwo\ufeff'), drawn('One\n\nTwo'))
})

// Restated (2026-12-23): no words are cut for room now; the note grows for them, or they shrink, as on the canvas (note-words.mjs).
test('words that need more room than the box has are all drawn, and nothing is said of them', async () => {
  for (const text of ['HEEL HEEL', 'HEEL HEEL H', 'HEEL HEEL HEEL', 'far too many words for this box '.repeat(9)]) {
    const picture = await slatePicture({ options: {}, nodes: [note('a', text, 0, 0, { width: 200, height: 48, fontSize: 32, fontFamily: 'Roboto' })] })
    assert.equal(layoutOf(picture.nodes[0]).lines.map((line) => line.text).join(' '), text.trim())
    assert.deepEqual((await exportSlateFile(picture, { format: 'svg' })).warnings, [])
  }
})

test('a file says in one line what it does not show, with the slate\'s link, and nothing when all is there', async () => {
  const link = 'https://app.slatebox.test/canvas/Plan1'
  const picture = (nodes) => slatePicture({ options: {}, nodes })
  const said = async (nodes, more = {}) => (await exportSlateFile(await picture(nodes), { format: 'svg', link: { href: link }, ...more })).warnings.filter((w) => /does not show everything/.test(w))
  const art = (id, look) => note(id, '', 0, 0, { svgContent: 'not a drawing', ...look })
  const icon = note('i', '', 300, 0, { shape: 'custom', vectorPath: 'M0 0L100 30L36 100Z' })
  const long = note('l', 'word '.repeat(2100), 600, 0)
  assert.deepEqual(await said([note('a', 'Plan', 0, 0), icon, note('d', '', 0, 200, { svgContent: '<svg viewBox="0 0 9 9"><path d="M0 0h9v9z"/></svg>' })]), [], 'an outline of its own and a drawing are in the file')
  assert.deepEqual(await said([art('a')]), [`This file does not show everything on the slate: 1 drawing or icon is missing. Give people the slate's link with it: ${link}`])
  assert.deepEqual(await said([art('a'), art('b'), long]), [`This file does not show everything on the slate: 2 drawings or icons are missing, and 1 note has more words than fit. Give people the slate's link with it: ${link}`])
  assert.deepEqual(await said([long], { link: undefined }), ['This file does not show everything on the slate: 1 note has more words than fit. Give people the slate\'s link with it.'], 'past the most letters a note is drawn with')
  const render = async () => ({ png: await png1() })
  for (const format of ['png', 'pdf']) assert.equal((await said([art('a')], { format, scale: 1, render })).length, 1, format)
  const deck = await exportDeckFile(await picture([art('a')]), [{ box: null, fill: 0.9 }], { link: { href: link }, render })
  assert.equal(deck.warnings.filter((w) => w.endsWith(link)).length, 1)
  // a drawing the file took too long to draw with is one of them
  const drawing = note('d', '', 0, 200, { svgContent: '<svg viewBox="0 0 9 9"><path d="M0 0h9v9z"/></svg>' })
  const slow = async (svg) => { if (/<path d="M0 0h9v9z"/.test(svg)) throw new SvgRenderError('timeout', 'no'); return render() }
  assert.match((await said([note('a', 'Plan', 0, 0), drawing], { format: 'png', render: slow })).join(), /1 drawing or icon is missing/)
})

test('an agent whose file leaves drawings out is told so, with the slate\'s address; a presentation\'s file says it too', async (t) => {
  const call = await serveAllWith(t, world.registry)
  const { token } = await world.mint()
  world.decks.set('Plan1:owner', { _id: 'p1', name: 'Launch deck', viewpoints: [{ nodeIds: ['a'], narrative: 'Plan' }] })
  const said = async (path) => (await call(`/api/v1/slates/Plan1/${path}`, token)).body.warnings.filter((w) => /does not show everything/.test(w))
  const paths = ['export?format=svg', 'presentation/export']
  for (const path of paths) assert.deepEqual(await said(path), [])
  world.slates[0].nodes.push(note('art', '', 0, 120, { svgContent: 'not a drawing' }))
  for (const path of paths) assert.deepEqual(await said(path), ['This file does not show everything on the slate: 1 drawing or icon is missing. Give people the slate\'s link with it (only people with access can open it): https://app.example/canvas/Plan1'], path)
  for (const open of ['isPublic', 'isUnlisted']) {
    const { options } = world.slates[0]
    world.slates[0].options = { ...options, isPrivate: false, [open]: true }
    assert.match((await said(paths[0]))[0], /slate's link with it: https:/, `${open}: the link opens for whoever has it`)
    world.slates[0].options = options
  }
  world.slates[0].nodes.push(note('wordy', 'far too many words for one picture '.repeat(400), 300, 0))
  const made = await call('/api/v1/slates/Plan1/infographic/export', token, { format: 'svg' })
  assert.ok(made.body.warnings?.includes("This file does not show everything on the slate: 1 note has more words than fit. Give people the slate's link with it (only people with access can open it): https://app.example/canvas/Plan1"), JSON.stringify(made.body).slice(0, 600))
})

test('a note a board shows only once it is answered is in no picture or file before that, and the answer says so', async (t) => {
  const card = (id, laneId) => ({ id, label: id, laneId })
  const board = (at, rule = {}) => ({
    version: 1, title: 'Guess', lanes: [{ id: 'tray', label: 'Chips' }, { id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }], cards: [card('chip-1', at), card('chip-2', at)],
    quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q1', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip-1'] }, { qid: 'q2', prompt: 'And?', lanes: ['yes', 'no'], cards: ['chip-2'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'rule-1', kind: 'reveal', on: true, severity: 'warn', set: { by: 'person', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['b'], ...rule }] },
  })
  for (const at of ['tray', 'yes']) validateWorkshop(board(at)) // (a board this server cannot read hides them whatever was answered)
  const slate = (workshop, further) => ({ ...slateRow(), creative: { model: { kind: 'workshop', workshop } }, ...(further && { boards: { b2: { model: { kind: 'workshop', workshop: further }, origin: { x: 0, y: 5000 } } } }) })
  const shown = (row) => { const picture = slateViewModel(drawnSlate(row)); return [picture.nodes.some((n) => n.id === 'b'), picture.lines.some((l) => [l.from, l.to].includes('b')), picture.waiting] }
  assert.deepEqual(shown(slateRow()), [true, true, undefined])
  assert.deepEqual(shown(slate(board('tray'))), [false, false, 1], 'nobody has answered')
  assert.deepEqual(shown(slate({ ...board('yes'), cards: [card('chip-1', 'yes'), card('chip-2', 'tray')] })), [false, false, 1], 'half answered')
  assert.deepEqual(shown(slate(board('yes'))), [true, true, undefined], 'answered')
  assert.deepEqual(shown(slate(board('tray', { on: false }))), [true, true, undefined], 'the rule is off')
  assert.deepEqual(shown(slate(board('yes', { after: 'host' }))), [false, false, 1], 'the host has not said')
  assert.deepEqual(shown(slate(board('yes'), board('tray'))), [false, false, 1], 'a further board')
  const { creative: _none, ...onlyFurther } = slate(board('yes'), board('tray'))
  assert.deepEqual(shown(onlyFurther), [false, false, 1], 'a further board and no first one')

  const call = await serveAllWith(t, world.registry)
  const { token } = await world.mint()
  world.slates[0].creative = slate(board('tray')).creative
  const word = world.slates[0].nodes.find((n) => n.options.id === 'b').options.text
  for (const format of ['svg', 'png', 'drawio', 'excalidraw']) {
    const { body } = await call(`/api/v1/slates/Plan1/export?format=${format}`, token)
    assert.equal(body.warnings.filter((w) => w === "This file does not show everything on the slate: 1 note stays hidden until its board is answered. Give people the slate's link with it (only people with access can open it): https://app.example/canvas/Plan1").length, 1, format)
    if (['drawio', 'excalidraw'].includes(format)) assert.ok(!String((await call(localPath(body.url))).body).includes(word), format)
  }
  world.deps.readSlate = async (row) => ({ shareId: row.shareId, name: 'Plan', url: 'https://app.example/canvas/Plan1', revision: 1, nodeCount: row.nodes.length })
  world.deps.slateViews = { mint: async () => ({ token: 't', expiresAt: 1 }) }
  const view = await call('/api/v1/slates/Plan1/view', token)
  assert.ok(view.body.picture && !JSON.stringify(view.body.picture).includes(word), JSON.stringify(view.body).slice(0, 300))
  assert.equal(view.body.picture.waiting, 1)
  const held = (body) => (body.warnings ?? []).filter((w) => w === 'This text also holds notes a board still hides: 1 note stays hidden until its board is answered.').length
  const texts = [(await call('/api/v1/slates/Plan1/mermaid', token)).body, (await call('/api/v1/slates/Plan1/export?format=mermaid', token)).body]
  for (const body of texts) assert.equal(held(body), 1)
  assert.ok(texts[0].mermaid.includes(word), 'the text is the slate as it is')
  const pptx = (await call('/api/v1/slates/Plan1/infographic/export', token, { format: 'pptx' })).body
  assert.equal(pptx.warnings.filter((w) => /1 note stays hidden until its board is answered/.test(w)).length, 1)
  const slide = String([...readZip((await call(localPath(pptx.url))).body)].find(([name]) => name === 'ppt/slides/slide1.xml')[1]())
  assert.ok(slide.includes('Plan') && !slide.includes(word))
  world.slates[0].creative = slate(board('yes')).creative
  for (const path of ['mermaid', 'export?format=mermaid']) assert.equal(held((await call(`/api/v1/slates/Plan1/${path}`, token)).body), 0, 'answered')
})

test('a long word with no break is cut to the same lines with few measurements', () => {
  const word = 'https://example.com/' + 'wide-and-thin/'.repeat(200)
  let asked = 0
  const width = (text) => { asked += 1; return [...text].reduce((sum, ch) => sum + (ch === 'i' || ch === '/' ? 3 : 7), 0) }
  const lines = wrapWords(word, 200, width)
  assert.equal(lines.join(''), word)
  for (const [i, line] of lines.entries()) {
    assert.ok(width(line) <= 200)
    if (i < lines.length - 1) assert.ok(width(line + lines[i + 1][0]) > 200) // no line is shorter than it need be
  }
  assert.ok(asked < 3000, `${asked} measurements`)
})
